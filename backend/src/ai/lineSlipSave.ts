import type { LineMessage } from '../services/line.js';
import { SLIP_CHECK_LABEL } from './slipCheck.js';
import { isChoiceCard } from './choices.js';
import { lineAppLink, lineDoneCard, type DoneKind } from '../services/lineCards.js';
import { attachFilesToRecords, attachFileToSaved, takeFilesForProposals } from '../services/lineFileLinks.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { confirmProposal, type ConfirmResult } from './service.js';
import { supabaseAssistantDb } from './supabaseDb.js';
import type { AssistantCard } from './types.js';

// Transfer slips sent in LINE are saved at once (owner, 2026-12-03, after showing another LINE bookkeeping bot: "ส่งไปปุ๊บ
// แล้วก็บันทึกทีเดียวได้เลย ถ้ามันผิดพลาดเขาอยากจะแก้ไขก็ให้เขากดแก้ไขเอา ... ถ้าส่งเป็นไฟล์ PDF ที่ ... ไม่ใช่สลิป มึงก็แค่ต้องถาม
// เพิ่ม"). Which card is a slip is not guessed from words: a card is saved at once only when the proposal behind it was
// prepared from a slip (its tool call carries the `slip` argument, slipProposal.ts) and records money (a new expense, money
// received, a new paid job). A slip the account already recorded keeps its card (สลิปซ้ำ), so nothing is saved twice
// without a tap. Every save goes through the same confirm as the ยืนยัน button, with every check the app runs.

// Owner, 2026-12-05, reversed the above: a slip waits for ยืนยัน like every other card ("อันไหนที่กูยังไม่กดยืนยันสลิปก็ห้ามยืนยัน
// ด้วย" → "ก.2"). Off: slip cards stay cards (a slip already recorded is still withdrawn and said once). The saving path stays
// for the day it is turned back on.
// Owner, 2026-12-07, on again, with a condition (after showing another LINE app answer a slip by quoting it with "บันทึกเรียบร้อย!"):
// "พยายามทำให้แม่นที่สุด แล้วก็บันทึกเลย ... จะถามก็ต่อเมื่อมันไม่ได้มีข้อมูลมากเพียงพอหรือไม่มั่นใจ ถ้ามั่นใจ 100% บันทึกเลยทันที".
// Sure means all of: the card came from a slip, the slip check found nothing wrong (SLIP_CHECK_LABEL), it is not a slip
// recorded before, and the card shows an amount and a date (enoughToSave). Anything less keeps its card and asks.
export const SAVE_SLIPS_AT_ONCE = true;

const UNKNOWN = /ไม่ทราบ|ไม่ระบุ|ไม่ชัด|อ่านไม่ออก|\?/;
const MONEY_OR_DATE = /จำนวน|ยอด|มูลค่า|รับ|วันที่/;
/** The card shows an amount in baht, and no amount or date on it is left unknown: otherwise the person is asked instead
 *  of a guess being saved. (Cards name their rows differently by kind, so the rule reads values, not one label.) */
export const enoughToSave = (card: { changes: { label: string; value?: string }[] }) =>
  card.changes.some(row => /฿\s?[1-9][\d,]*(\.\d+)?|฿\s?0\.\d*[1-9]/.test(String(row.value ?? '')))
  && !card.changes.some(row => MONEY_OR_DATE.test(row.label) && (!String(row.value ?? '').trim() || UNKNOWN.test(String(row.value))));

export const SLIP_SAVE_KINDS: ReadonlySet<string> = new Set(['add_expense', 'record_payment', 'add_job']);

type ConfirmCard = Extract<AssistantCard, { kind: 'confirm' }>;
export type SavedSlip = { card: ConfirmCard; done: ConfirmResult; attached: string | null };
type ProposalLook = { id: string; kind: string; status?: string; args?: Record<string, unknown> | null };

export interface SlipSaveDeps {
  /** The proposals behind these cards, in one read. */
  look?: (userId: string, ids: string[]) => Promise<ProposalLook[]>;
  confirm?: (userId: string, proposalId: string) => Promise<ConfirmResult>;
  take?: typeof takeFilesForProposals;
  /** Withdraws the card of a slip that was recorded before, so a typed ยืนยัน cannot save it twice. */
  cancel?: (userId: string, proposalId: string) => Promise<unknown>;
  /** The one file these cards were read from (a single picture or PDF): attached to the first saved record, with no lookup. */
  fileId?: string;
  attachOne?: typeof attachFileToSaved;
  attach?: typeof attachFilesToRecords;
  /** Tests: the saving path as if SAVE_SLIPS_AT_ONCE were on. */
  atOnce?: boolean;
}

async function lookProposals(userId: string, ids: string[]): Promise<ProposalLook[]> {
  if (!ids.length) return [];
  const { data, error } = await getSupabaseAdmin().from('cashflow_ai_proposals').select('id,kind,status,args').eq('user_id', userId).in('id', ids);
  if (error || !data) return [];
  return data as ProposalLook[];
}

const fromSlip = (args: unknown) => {
  const slip = args && typeof args === 'object' ? (args as Record<string, unknown>).slip : null;
  return Boolean(slip && typeof slip === 'object' && Object.values(slip as Record<string, unknown>).some(value => typeof value === 'string' && value.trim()));
};

/** Saves the slip cards of an answer; the cards left (not slips, duplicates, failures) are returned to show as before. */
export async function saveSlipCards(userId: string, allCards: AssistantCard[], deps: SlipSaveDeps = {}): Promise<{ saved: SavedSlip[]; rest: AssistantCard[]; repeats: ConfirmCard[]; after?: () => Promise<void> }> {
  // A slip recorded before (owner, 2026-12-03, a screenshot: three bubbles of words and a card asking to confirm it again):
  // its card is withdrawn and said in one short card instead (repeatSlipMessages).
  const repeats = allCards.filter((card): card is ConfirmCard => card.kind === 'confirm' && card.changes.some(row => row.label === 'สลิปซ้ำ'));
  for (const card of repeats) await (deps.cancel ?? ((id, proposal) => supabaseAssistantDb.cancelProposal(id, proposal)))(userId, card.id).catch(() => console.error('line-slips: a repeated slip card was not withdrawn'));
  const cards = allCards.filter(card => !repeats.includes(card as ConfirmCard));
  const confirms = cards.filter((card): card is ConfirmCard => card.kind === 'confirm');
  if (!confirms.length || !(deps.atOnce ?? SAVE_SLIPS_AT_ONCE)) return { saved: [], rest: cards, repeats };
  // A card the short slip read made (slipFast.ts) is a new expense from a slip by construction: no lookup for it.
  const known = confirms.filter(card => (card as { fromSlip?: boolean }).fromSlip === true);
  const unknown = confirms.filter(card => !known.includes(card));
  let looks: ProposalLook[] = [];
  if (unknown.length) {
    try { looks = await (deps.look ?? lookProposals)(userId, unknown.map(card => card.id)); }
    catch { console.error('line-slips: proposals not read'); if (!known.length) return { saved: [], rest: cards, repeats }; }
  }
  // A slip the first check found something wrong with (slipCheck.ts) is never saved by itself: its card waits for the person.
  const flagged = new Set(confirms.filter(card => card.changes.some(row => row.label === SLIP_CHECK_LABEL)).map(card => card.id));
  const eligible = new Set([...known.map(card => card.id), ...looks.filter(row => SLIP_SAVE_KINDS.has(row.kind) && (row.status === undefined || row.status === 'pending') && fromSlip(row.args)).map(row => row.id)]);
  const done: { card: ConfirmCard; done: ConfirmResult }[] = [];
  for (const card of confirms) {
    // One of several jobs a money-in slip may pay (choices.ts): the person picks; never saved by itself.
    if (!eligible.has(card.id) || flagged.has(card.id) || isChoiceCard(card) || !enoughToSave(card)) continue;
    try { done.push({ card, done: await (deps.confirm ?? ((id, proposal) => confirmProposal(supabaseAssistantDb, id, proposal, { channel: 'line' })))(userId, card.id) }); }
    catch { console.error('line-slips: a slip was not saved, its card stays'); }
  }
  // Each picture onto the record made from it; the save never depends on this.
  const attachedTo = new Map<string, string | null>();
  // One file (a single picture): attached to its record right here, in one call, before the answer (owner, 2026-12-03:
  // "เวลาบันทึกสลิปต้องบันทึกภาพสลิปเอาไว้ ... ต้องแนบสลิปอัตโนมัติ อันนี้มันไม่แนบ"; attached after the answer, it was the
  // first thing lost when the server's call limit ran out).
  if (done.length && deps.fileId) {
    let attached = false;
    try { attached = await (deps.attachOne ?? attachFileToSaved)(userId, deps.fileId, done[0].done); }
    catch { console.error('line-slips: the picture was not attached'); }
    if (!attached) console.error('line-slips: the picture was not attached to its record');
    const ids = new Set(done.map(entry => entry.card.id));
    return { saved: done.map((entry, at) => ({ ...entry, attached: at === 0 && attached ? (entry.done.name ?? 'รายการนี้') : null })), rest: cards.filter(card => !(card.kind === 'confirm' && ids.has(card.id))), repeats };
  }
  if (done.length) {
    try {
      const files = await (deps.take ?? takeFilesForProposals)(userId, done.map(item => item.card.id));
      const items = done.flatMap(item => files.get(item.card.id) ? [{ id: item.card.id, fileId: files.get(item.card.id)!, done: item.done as { kind: string; jobId?: string; recordId?: string } }] : []);
      if (items.length) {
        const names = await (deps.attach ?? attachFilesToRecords)(userId, items.map(({ fileId, done: result }) => ({ fileId, done: result })));
        items.forEach((item, at) => attachedTo.set(item.id, names[at] ?? null));
      }
    } catch (error) { console.error('line-slips: pictures not attached', { type: error instanceof Error ? error.name : 'unknown' }); }
  }
  const savedIds = new Set(done.map(item => item.card.id));
  return { saved: done.map(item => ({ ...item, attached: attachedTo.get(item.card.id) ?? null })), rest: cards.filter(card => !(card.kind === 'confirm' && savedIds.has(card.id))), repeats };
}

const NAME_LABELS = ['งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ'];
const kindOf = (kind: string): DoneKind => kind === 'add_expense' ? 'expense' : kind === 'record_payment' ? 'income' : 'job';
const WORDS: Record<DoneKind, string> = { expense: 'บันทึกรายจ่ายแล้ว', income: 'บันทึกรับเงินแล้ว', job: 'บันทึกงานแล้ว', document: 'บันทึกแล้ว', goal: 'บันทึกแล้ว', cancelled: 'ยกเลิกแล้ว' };

/** One short card per saved slip (owner, 2026-12-03: "น้องตอบแบบข้อความเยอะจนเกินไป"): what was saved, its name, the amount
 *  and category on one line, the date and account on the next, and แก้ไข opening that record in the app. One slip is the
 *  card alone; several are side by side under one line that counts them. */
export function savedSlipMessages(saved: SavedSlip[]): LineMessage[] {
  if (!saved.length) return [];
  const cards = saved.slice(0, 12).map(({ card, done, attached }) => {
    const kind = kindOf(done.kind);
    const row = (...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
    const name = done.name || row(...NAME_LABELS) || card.title;
    const message = lineDoneCard({
      kind, status: WORDS[kind], altText: `${WORDS[kind]}: ${name} ${row('จำนวนเงิน', 'ยอดรับ', 'ยอดเงิน') ?? ''}`.trim(),
      rows: [{ name: done.client ? `${name} · ${done.client}` : name, lines: [
        [row('จำนวนเงิน', 'ยอดรับ', 'ยอดเงิน'), row('หมวดหมู่')].filter(Boolean).join(' · '),
        [row('วันที่', 'วันที่รับเงิน'), row('บัญชี')].filter(Boolean).join(' · '),
        attached ? 'แนบรูปสลิปกับรายการนี้แล้ว' : null,
      ] }],
      // No ดูใบรับรองแทนใบเสร็จ: the slip itself is kept with the record (owner, 2026-12-07), so none is made.
      footer: lineAppLink(done.path || '/incomeExpense', 'แก้ไข'),
    }) as Extract<LineMessage, { type: 'flex' }>;
    return message;
  });
  const count = saved.length;
  if (cards.length === 1) return [cards[0]];
  const bubbles = cards.map(message => message.contents);
  return [{ type: 'text', text: `บันทึกเรียบร้อย ${count} รายการ ✅` }, { type: 'flex', altText: `บันทึกแล้ว ${count} รายการ`, contents: { type: 'carousel', contents: bubbles } }];
}

/** A slip that was recorded before: one short card saying so, nothing to confirm. */
export function repeatSlipMessages(repeats: ConfirmCard[]): LineMessage[] {
  return repeats.slice(0, 3).map(card => {
    const row = (...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
    const expense = /รายจ่าย/.test(card.title);
    const name = row(...NAME_LABELS) || card.title;
    return lineDoneCard({
      kind: expense ? 'expense' : 'income', status: 'สลิปนี้บันทึกไว้แล้ว', altText: `สลิปนี้บันทึกไว้แล้ว: ${name}`,
      rows: [{ name, lines: [[row('จำนวนเงิน', 'ยอดรับ', 'ยอดเงิน'), row('วันที่', 'วันที่รับเงิน')].filter(Boolean).join(' · '), 'ไม่ได้บันทึกซ้ำ'] }],
      footer: lineAppLink(expense ? '/incomeExpense' : '/jobs', 'เปิดดู'),
    });
  });
}
