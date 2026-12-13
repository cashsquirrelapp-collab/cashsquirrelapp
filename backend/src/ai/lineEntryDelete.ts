import { lineAppLink, lineDoneCard } from '../services/lineCards.js';
import type { DeletedRecordRow } from '../../../shared/sheetRow.js';
import type { LineMessage } from '../services/line.js';
import type { UserRow } from '../services/lineAssistant.js';
import { cardGroupOf, dropCardGroup, saveCardGroup } from '../services/lineFileLinks.js';
import { proposalBaseVersion } from './proposals.js';
import { createToolbox } from './tools.js';
import { confirmProposal, type AssistantDb } from './service.js';
import { supabaseAssistantDb } from './supabaseDb.js';
import { saveEntries } from './entrySave.js';

// 🗑 and ลบทั้งหมด on the card of pasted records (lineEntrySaved.ts, owner 2026-12-13: "มีดินสอแก้ไขแล้วก็ช่องลบ ...
// ด้านล่างก็เป็นลบทั้งหมด"). Then the same day: "ถ้ากูกดในการ์ดว่าลบออกหรือยกเลิกรายการ ... มันควรยกเลิกให้กูเลย" and "ควรที่จะ
// ลบออกจาก ... ในชีทด้วย": a tap deletes at once, from the app and from the sheet. It goes through เลขา's own delete cards
// (propose_delete_expense / propose_delete_job) and confirmProposal, with every check they make, in runs of their own
// (entrySave.ts); each record's sheet row (written when it was saved, entrySave.ts writeRoundToSheet) goes too, checked by
// name and amount first (services/sheetWrite.ts deleteSheetRows). Only records this paste made are kept here; a payment on
// older work has no 🗑, so its job is never removed. ไม่ลบ / ลบ stay for the cards that asked before.

/** One record of the paste, kept with the card for a day (lineFileLinks.ts card groups). */
export interface SavedRecordRef { kind: 'saved_record'; table: 'expense' | 'job'; id: string; name: string; amount: number; at: number; sheetRow?: { fileId: string; tab: string; row: number } }
export const DELETE_COMMAND = /^(ลบ|ยืนยันลบ|ไม่ลบ)รายการเลขา (g[A-Za-z0-9]{6,40}) (\d{1,2}|all)$/;

const baht = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const refsOf = (cards: unknown[]): SavedRecordRef[] => cards.filter((card): card is SavedRecordRef => Boolean(card) && (card as SavedRecordRef).kind === 'saved_record');

export interface DeleteDeps { db?: AssistantDb; now?: Date; save?: typeof saveCardGroup; drop?: typeof dropCardGroup;
  saveMany?: (ids: string[]) => Promise<Map<string, unknown>>;
  deleteRows?: (userId: string, rows: DeletedRecordRow[]) => Promise<{ deleted: number } | null> }

export async function lineDeleteSaved(user: UserRow, command: { action: 'yes' | 'no'; groupId: string; which: string }, deps: DeleteDeps = {}): Promise<LineMessage[]> {
  const group = cardGroupOf(user.notif_settings, command.groupId, deps.now);
  const refs = group ? refsOf(group.cards) : [];
  const chosen = command.which === 'all' ? refs : refs.filter(ref => String(ref.at) === command.which);
  if (!chosen.length) return [{ type: 'text', text: 'รายการนี้ลบไปแล้ว หรือการ์ดหมดเวลาแล้วครับ ลบหรือแก้ไขได้ในแอป' }];
  if (command.action === 'no') return [{ type: 'text', text: chosen.length > 1 ? 'ไม่ได้ลบครับ ทุกรายการยังอยู่ครบ' : `ไม่ได้ลบครับ ${chosen[0].name} ยังอยู่` }];

  const db = deps.db ?? supabaseAssistantDb;
  const { user: account, versions, absentRecords } = await db.loadAccount(user.user_id);
  if (account.user_id !== user.user_id) return [{ type: 'text', text: 'ลบไม่สำเร็จ ลองใหม่อีกครั้งนะครับ' }];
  const proposals = { save: (proposal: Parameters<AssistantDb['saveProposal']>[0]) => db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }) };
  const run = createToolbox({ user: account, proposals, memory: { remember: async () => undefined }, channel: 'line', now: deps.now });
  const ready: { ref: SavedRecordRef; proposalId: string }[] = [];
  const gone: SavedRecordRef[] = [];
  for (const ref of chosen) {
    const outcome = ref.table === 'expense'
      ? await run({ id: `line-delete-${ref.at}`, name: 'propose_delete_expense', args: { expense_id: ref.id } })
      : await run({ id: `line-delete-${ref.at}`, name: 'propose_delete_job', args: { job_id: ref.id } });
    // Not found: removed in the app meanwhile, so it is gone already.
    if (outcome.card?.kind === 'confirm') ready.push({ ref, proposalId: outcome.card.id }); else gone.push(ref);
  }
  const done = ready.length ? await (deps.saveMany ?? (ids => saveEntries(ids, { userId: user.user_id, channel: 'line', confirm: id => confirmProposal(db, user.user_id, id, { channel: 'line' }) })))(ready.map(item => item.proposalId)) : new Map();
  const deleted = [...gone, ...ready.filter(item => done.has(item.proposalId)).map(item => item.ref)];
  const failed = ready.filter(item => !done.has(item.proposalId)).map(item => item.ref);
  // Their rows in the sheet too: only records deleted in the app, each row checked by its name and amount before it goes.
  const rows = deleted.flatMap(ref => (ref.sheetRow ? [{ kind: ref.table, ...ref.sheetRow, name: ref.name, amount: ref.amount }] : []));
  const sheet = rows.length ? await (deps.deleteRows ?? (async (userId, items) => (await import('../services/sheetWrite.js')).deleteSheetRows(userId, items)))(user.user_id, rows).catch(() => null) : null;
  const left = refs.filter(ref => !deleted.includes(ref));
  if (left.length) await (deps.save ?? saveCardGroup)(user.user_id, command.groupId, { ...group!, cards: left }, deps.now).catch(() => undefined);
  else await (deps.drop ?? dropCardGroup)(user.user_id, command.groupId).catch(() => undefined);
  const lines = [...deleted.map(ref => ({ name: ref.name, lines: [`ลบแล้ว · ${baht(ref.amount)}`] })), ...failed.map(ref => ({ name: ref.name, lines: ['ยังลบไม่สำเร็จ'], bad: true }))];
  const sheetNote = sheet?.deleted ? `ลบออกจากแอปและชีตแล้ว (${sheet.deleted} แถว)` : rows.length ? 'ลบออกจากแอปแล้ว ส่วนในชีตหาแถวไม่เจอ ลบในชีตเองได้เลย' : 'ลบออกจากแอปแล้ว';
  return [lineDoneCard({ kind: 'cancelled', status: failed.length ? `ลบแล้ว ${deleted.length} จาก ${chosen.length} รายการ` : `ลบแล้ว ${deleted.length} รายการ`,
    altText: `ลบแล้ว ${deleted.length} รายการ`, rows: lines.slice(0, 10), ...(lines.length > 10 ? { more: `และอีก ${lines.length - 10} รายการ` } : {}),
    note: failed.length ? 'กดลบอีกครั้ง หรือลบในแอปได้เลย' : sheetNote, footer: lineAppLink('/incomeExpense', 'เปิดในแอป') })];
}
