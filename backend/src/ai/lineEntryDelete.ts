import { LINE_CARD_COLORS, lineAppLink, lineCard, lineDoneCard } from '../services/lineCards.js';
import type { LineMessage } from '../services/line.js';
import type { UserRow } from '../services/lineAssistant.js';
import { cardGroupOf, dropCardGroup, saveCardGroup } from '../services/lineFileLinks.js';
import { proposalBaseVersion } from './proposals.js';
import { createToolbox } from './tools.js';
import { confirmProposal, type AssistantDb } from './service.js';
import { supabaseAssistantDb } from './supabaseDb.js';
import { saveEntries } from './entrySave.js';

// 🗑 and ลบทั้งหมด on the card of pasted records (lineEntrySaved.ts, owner 2026-12-13: "มีดินสอแก้ไขแล้วก็ช่องลบ ...
// ด้านล่างก็เป็นลบทั้งหมด"). A tap only asks: what goes and ไม่ลบ / ลบ, because a deleted record does not come back. The
// yes goes through เลขา's own delete cards (propose_delete_expense / propose_delete_job) and confirmProposal, with every
// check they make, in runs of their own (entrySave.ts). Only records this paste made are kept here; a payment on older work
// has no 🗑, so its job is never removed.

const C = LINE_CARD_COLORS;
/** One record of the paste, kept with the card for a day (lineFileLinks.ts card groups). */
export interface SavedRecordRef { kind: 'saved_record'; table: 'expense' | 'job'; id: string; name: string; amount: number; at: number }
export const DELETE_COMMAND = /^(ลบ|ยืนยันลบ|ไม่ลบ)รายการเลขา (g[A-Za-z0-9]{6,40}) (\d{1,2}|all)$/;

const baht = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const refsOf = (cards: unknown[]): SavedRecordRef[] => cards.filter((card): card is SavedRecordRef => Boolean(card) && (card as SavedRecordRef).kind === 'saved_record');

export interface DeleteDeps { db?: AssistantDb; now?: Date; save?: typeof saveCardGroup; drop?: typeof dropCardGroup;
  saveMany?: (ids: string[]) => Promise<Map<string, unknown>> }

export async function lineDeleteSaved(user: UserRow, command: { action: 'ask' | 'yes' | 'no'; groupId: string; which: string }, deps: DeleteDeps = {}): Promise<LineMessage[]> {
  const group = cardGroupOf(user.notif_settings, command.groupId, deps.now);
  const refs = group ? refsOf(group.cards) : [];
  const chosen = command.which === 'all' ? refs : refs.filter(ref => String(ref.at) === command.which);
  if (!chosen.length) return [{ type: 'text', text: 'รายการนี้ลบไปแล้ว หรือการ์ดหมดเวลาแล้วครับ ลบหรือแก้ไขได้ในแอป' }];
  if (command.action === 'no') return [{ type: 'text', text: chosen.length > 1 ? 'ไม่ได้ลบครับ ทุกรายการยังอยู่ครบ' : `ไม่ได้ลบครับ ${chosen[0].name} ยังอยู่` }];
  if (command.action === 'ask') return [askCard(command.groupId, command.which, chosen)];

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
  const left = refs.filter(ref => !deleted.includes(ref));
  if (left.length) await (deps.save ?? saveCardGroup)(user.user_id, command.groupId, { ...group!, cards: left }, deps.now).catch(() => undefined);
  else await (deps.drop ?? dropCardGroup)(user.user_id, command.groupId).catch(() => undefined);
  const rows = [...deleted.map(ref => ({ name: ref.name, lines: [`ลบแล้ว · ${baht(ref.amount)}`] })), ...failed.map(ref => ({ name: ref.name, lines: ['ยังลบไม่สำเร็จ'], bad: true }))];
  return [lineDoneCard({ kind: 'cancelled', status: failed.length ? `ลบแล้ว ${deleted.length} จาก ${chosen.length} รายการ` : `ลบแล้ว ${deleted.length} รายการ`,
    altText: `ลบแล้ว ${deleted.length} รายการ`, rows: rows.slice(0, 10), ...(rows.length > 10 ? { more: `และอีก ${rows.length - 10} รายการ` } : {}),
    ...(failed.length ? { note: 'กดลบอีกครั้ง หรือลบในแอปได้เลย' } : {}), footer: lineAppLink('/incomeExpense', 'เปิดในแอป') })];
}

/** What goes, and ไม่ลบ / ลบ. */
function askCard(groupId: string, which: string, chosen: SavedRecordRef[]): LineMessage {
  const total = chosen.reduce((sum, ref) => sum + ref.amount, 0);
  const shown = chosen.slice(0, 8);
  const message = lineCard({
    title: chosen.length > 1 ? `ลบ ${chosen.length} รายการ` : `ลบ ${chosen[0].name}`.slice(0, 60), tag: 'รอยืนยัน', character: 'review', compact: true,
    altText: `ลบ ${chosen.map(ref => ref.name).join(', ')} ไหมครับ`.slice(0, 400),
    metric: { label: 'ยอดที่จะลบ', value: baht(total) },
    body: [
      ...shown.map(ref => ({ type: 'box', layout: 'horizontal', spacing: 'md', margin: 'md', contents: [
        { type: 'text', text: ref.name.slice(0, 60), size: 'sm', color: C.text, flex: 1, wrap: true },
        { type: 'text', text: baht(ref.amount), size: 'sm', color: C.muted, flex: 0, align: 'end' },
      ] })),
      ...(chosen.length > shown.length ? [{ type: 'text', text: `และอีก ${chosen.length - shown.length} รายการ`, size: 'xs', color: C.muted, margin: 'md' }] : []),
    ],
    note: 'ลบแล้วกู้คืนไม่ได้',
  }) as LineMessage & { contents: Record<string, unknown> };
  const button = (label: string, verb: string, primary: boolean) => ({ type: 'button', style: primary ? 'primary' : 'secondary', height: 'sm',
    color: primary ? C.negative : C.subtle, flex: 1, action: { type: 'postback', label, data: `ai:${verb}:${groupId}:${which}`, displayText: label } });
  message.contents.footer = { type: 'box', layout: 'horizontal', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
    button('ไม่ลบ', 'delno', false), button(chosen.length > 1 ? `ลบ ${chosen.length} รายการ` : 'ลบ', 'delyes', true),
  ] };
  return message;
}
