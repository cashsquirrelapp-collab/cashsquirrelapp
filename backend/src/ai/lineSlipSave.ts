import type { LineMessage } from '../services/line.js';
import { lineAppLink, lineDoneCard, type DoneKind } from '../services/lineCards.js';
import { attachFilesToRecords, takeFilesForProposals } from '../services/lineFileLinks.js';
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

export const SLIP_SAVE_KINDS: ReadonlySet<string> = new Set(['add_expense', 'record_payment', 'add_job']);

type ConfirmCard = Extract<AssistantCard, { kind: 'confirm' }>;
export type SavedSlip = { card: ConfirmCard; done: ConfirmResult; attached: string | null };
type ProposalLook = { id: string; kind: string; status?: string; args?: Record<string, unknown> | null };

export interface SlipSaveDeps {
  /** The proposals behind these cards, in one read. */
  look?: (userId: string, ids: string[]) => Promise<ProposalLook[]>;
  confirm?: (userId: string, proposalId: string) => Promise<ConfirmResult>;
  take?: typeof takeFilesForProposals;
  /** The one file these cards were read from (a single picture or PDF): attached to the first saved record, with no lookup. */
  fileId?: string;
  attach?: typeof attachFilesToRecords;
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
export async function saveSlipCards(userId: string, cards: AssistantCard[], deps: SlipSaveDeps = {}): Promise<{ saved: SavedSlip[]; rest: AssistantCard[]; after?: () => Promise<void> }> {
  const confirms = cards.filter((card): card is ConfirmCard => card.kind === 'confirm' && !card.changes.some(row => row.label === 'สลิปซ้ำ'));
  if (!confirms.length) return { saved: [], rest: cards };
  let looks: ProposalLook[] = [];
  try { looks = await (deps.look ?? lookProposals)(userId, confirms.map(card => card.id)); }
  catch { console.error('line-slips: proposals not read'); return { saved: [], rest: cards }; }
  const eligible = new Set(looks.filter(row => SLIP_SAVE_KINDS.has(row.kind) && (row.status === undefined || row.status === 'pending') && fromSlip(row.args)).map(row => row.id));
  const done: { card: ConfirmCard; done: ConfirmResult }[] = [];
  for (const card of confirms) {
    if (!eligible.has(card.id)) continue;
    try { done.push({ card, done: await (deps.confirm ?? ((id, proposal) => confirmProposal(supabaseAssistantDb, id, proposal, { channel: 'line' })))(userId, card.id) }); }
    catch { console.error('line-slips: a slip was not saved, its card stays'); }
  }
  // Each picture onto the record made from it; the save never depends on this.
  const attachedTo = new Map<string, string | null>();
  // One file (a single picture): the answer goes out first and the file is attached after it, so the person always hears
  // that the slip was saved even when the server's limit on calls for one message is near.
  if (done.length && deps.fileId) {
    const item = { fileId: deps.fileId, done: done[0].done as { kind: string; jobId?: string; recordId?: string } };
    const after = async () => { try { await (deps.attach ?? attachFilesToRecords)(userId, [item]); } catch { console.error('line-slips: the picture was not attached'); } };
    const ids = new Set(done.map(entry => entry.card.id));
    return { saved: done.map(entry => ({ ...entry, attached: null })), rest: cards.filter(card => !(card.kind === 'confirm' && ids.has(card.id))), after };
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
  return { saved: done.map(item => ({ ...item, attached: attachedTo.get(item.card.id) ?? null })), rest: cards.filter(card => !(card.kind === 'confirm' && savedIds.has(card.id))) };
}

const NAME_LABELS = new Set(['งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ']);
const kindOf = (kind: string): DoneKind => kind === 'add_expense' ? 'expense' : kind === 'record_payment' ? 'income' : 'job';
const WORDS: Record<DoneKind, string> = { expense: 'บันทึกรายจ่ายแล้ว', income: 'บันทึกรับเงินแล้ว', job: 'บันทึกงานแล้ว', document: 'บันทึกแล้ว', cancelled: 'ยกเลิกแล้ว' };

/** "บันทึกเรียบร้อย" and one card per saved slip, side by side, each with แก้ไข opening that record in the app. */
export function savedSlipMessages(saved: SavedSlip[]): LineMessage[] {
  if (!saved.length) return [];
  const bubbles = saved.slice(0, 12).map(({ card, done, attached }) => {
    const kind = kindOf(done.kind);
    const nameRow = card.changes.find(row => NAME_LABELS.has(row.label));
    const name = done.name || nameRow?.value || card.title;
    const lines = card.changes.filter(row => row !== nameRow && row.value && row.value !== '—' && row.label !== 'หมายเหตุ').slice(0, 4).map(row => `${row.label}: ${row.value}`);
    const message = lineDoneCard({
      kind, status: WORDS[kind], altText: `${WORDS[kind]}: ${name}`,
      rows: [{ name: done.client ? `${name} · ${done.client}` : name, lines: [...lines, attached ? `แนบสลิปกับ ${attached} แล้ว` : 'เก็บสลิปไว้ในคลังเอกสารแล้ว'] }],
      footer: lineAppLink(done.path || '/incomeExpense', 'แก้ไข'),
    }) as Extract<LineMessage, { type: 'flex' }>;
    return message.contents;
  });
  const count = saved.length;
  const head: LineMessage = { type: 'text', text: count > 1 ? `บันทึกเรียบร้อย ${count} รายการ ✅\nผิดตรงไหนกด “แก้ไข” ใต้รายการนั้นได้เลยครับ` : 'บันทึกเรียบร้อย ✅\nผิดตรงไหนกด “แก้ไข” ได้เลยครับ' };
  const cards: LineMessage = bubbles.length === 1
    ? { type: 'flex', altText: `บันทึกแล้ว ${count} รายการ`, contents: bubbles[0] }
    : { type: 'flex', altText: `บันทึกแล้ว ${count} รายการ`, contents: { type: 'carousel', contents: bubbles } };
  return [head, cards];
}
