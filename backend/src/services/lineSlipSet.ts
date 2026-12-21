import { randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { savedEntriesMessage, type SavedEntryRow, type SetExtras, type WaitingEntries } from '../ai/lineEntrySaved.js';
import type { AssistantCard } from '../ai/types.js';
import type { SavedRecordRef } from '../ai/lineEntryDelete.js';
import type { SavedSlip } from '../ai/lineSlipSave.js';
import { groupIdFor, saveCardGroup } from './lineFileLinks.js';
import { sendLineMessagesOutcome, type LineMessage } from './line.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';

// Many receipts sent at once, one card for them all (owner, 2026-12-16: "ทำการ์ดสรุปใบเดียวตอนส่งใบเสร็จหลายใบด้วย").
// LINE sends each picture of a set as an event of its own; each is still read in a run of its own (so 30 fit the
// server's call limit), and a slip saved at once stays quiet instead of answering with a card of its own. The picture
// that completes the set answers once for all of them with the saved-records card (lineEntrySaved.ts, the same card a
// paste of many records gets: each record, its amount and day, ✏️ and 🗑, ลบทั้งหมด). A picture that needs the person
// (a question, a job to pick, a slip recorded before, not money) answers on its own as before, and is left out of the card.
// Then the same night, with screenshots of a slip the check doubted answering with its own big card: "เวลาเอาใบสลิปลงเยอะๆ
// ไม่ควรต้องขึ้นแบบนี้ มันควรที่จะขึ้นบันทึกการ์ดหลายรายการอันเดียว ถ้าหากมี 3 บิลขึ้นไป แต่ถ้าเป็นบัญชีเดียวกันขึ้นตรวจอ่ะถูกละ
// ไม่ควรบันทึก อันนี้ดี": sets of three or more (two or more since 2026-12-21), and a slip whose card waits for ยืนยัน joins
// the same card under รอยืนยัน (ยืนยันที่รอ, the card's one button). Since 2026-12-21 a transfer between the person's own
// accounts, a slip recorded before and a picture that is not money say nothing at all; a job to pick still answers by itself.
// Never silent (owner, 2026-12-16: "ห้ามอ่านแล้วไม่ตอบ"): if the set is not complete a minute after its first quiet
// picture (a run that died), the every-minute job sends the card of what was saved (sendOverdueSlipSets); a picture
// that finishes after that answers on its own.
// One card only (owner, 2026-12-21, a LINE screenshot of seven slips: three "สลิปนี้บันทึกไว้แล้ว" cards came before the
// set's card, "ไม่ยอมทำเป็นการ์ดรวม ... ช้าด้วย ... บันทึกอะไรก็ไม่รู้แทนที่จะขึ้นแค่การ์ดเดียว"): a slip recorded before, a
// picture that is not money and one that could not be read now wait for the set's card too, and are said on it
// (lineEntrySaved.ts SetExtras). What still answers by itself needs the person: a job to pick, a ใบ 50 ทวิ, a work file,
// a document to keep, a limit.

/** LINE's own most in one set is far below this; a larger number is not a set we trust. */
export const SLIP_SET_MAX = 50;
/** One picture answers by itself with its own card; two or more sent together get one card (owner, 2026-12-21: "ถ้าบันทึกสลิป
 *  แค่รายการเดียวอ่ะคือต้องเป็นแบบการ์ดแบบเดิม แต่ถ้า 2 อันขึ้นอ่ะจะต้องนับรวมเป็นการ์ดเดียว"; was three or more since 12-16). */
export const SLIP_SET_MIN = 2;
const NOTE_PREFIX = 'lineSlipSet:';
const NOTE_TTL_MS = 24 * 60 * 60_000;
/** The lease cashflow_claim_webhook gives a claim (database/migrations/001_core.sql). */
export const CLAIM_LEASE_MS = 90_000;
/** How long after its first quiet picture an incomplete set waits before the every-minute job sends what was saved. A picture
 *  runs at most about 30 s once LINE has its answer (the Worker's background time), and the pictures of a set arrive within
 *  seconds of each other: a set still incomplete after this has a picture that will never answer (was two minutes). */
export const SLIP_SET_WAIT_MS = 60_000;
const WAIT_PREFIX = 'slipwait:';
const summaryKey = (groupId: string) => `slipset:${groupId}`;
const cronKey = (groupId: string) => `slipcron:${groupId}`;

export interface SlipSet { groupId: string; index: number; total: number }
/** A picture of several sent at once, or null. */
export function slipSetOf(event: { imageSet?: { id?: string; index?: number; total?: number } }): SlipSet | null {
  const groupId = groupIdFor(event.imageSet?.id);
  const index = Number(event.imageSet?.index), total = Number(event.imageSet?.total);
  if (!groupId || !Number.isInteger(index) || !Number.isInteger(total) || total < SLIP_SET_MIN || total > SLIP_SET_MAX || index < 1 || index > total) return null;
  return { groupId, index, total };
}

/** One saved record for the card; `ref` lets 🗑 remove it (an expense or a job this slip made, never a payment on older work). */
export interface SlipRow extends Omit<SavedEntryRow, 'deletable'> { ref?: { table: 'expense' | 'job'; id: string } }
type ConfirmCard = Extract<AssistantCard, { kind: 'confirm' }>;
/** A slip the account recorded before, as the set's card says it. */
export type RepeatRow = SetExtras['repeats'][number];
/** A picture that saved nothing and needs nothing: not about money, or not read (nothing read, too large, a breakdown). */
/** Why a picture of a set saved nothing: not money, not read, or nothing to save (a slip recorded before, money moved between
 *  the person's own accounts). Only `unread` is said on the card (owner, 2026-12-21). */
export type SkipKind = 'notMoney' | 'unread' | 'nothing';
/** What one picture of a set did: the records it saved; `quiet` when the set's card can say all of it (records, slips recorded
 *  before, `skipped`); `pending`, its cards waiting for ยืนยัน, and `pendingOnly` when those (and saved records) are all it
 *  has to say, so the set's card can carry them too. */
export interface SlipPart { rows: SlipRow[]; quiet: boolean; pending?: ConfirmCard[]; pendingOnly?: boolean; repeats?: RepeatRow[]; skipped?: SkipKind }
interface Note { rows: SlipRow[]; at: string; line: string; pending?: ConfirmCard[]; repeats?: RepeatRow[]; skipped?: SkipKind }

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const NAME_LABELS = ['งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ'];
const money = (text: string | undefined) => {
  const found = /([\d,]+(?:\.\d+)?)/.exec(String(text ?? '').replace(/฿\s?/, ''));
  const value = found ? Number(found[1].replace(/,/g, '')) : NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
};

/** The saved slips of one picture as rows of the card: name, signed amount, day and category from the card that saved them. */
export function slipRows(saved: SavedSlip[], today = todayInBangkok()): SlipRow[] {
  return saved.flatMap(({ card, done }) => {
    const shown = (...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
    const field = (type: string) => card.edit?.find(item => item.type === type && item.value)?.value;
    const amount = money(card.changes.find(item => /฿\s?\d/.test(item.value) && /จำนวนเงิน|ยอด/.test(item.label))?.value) ?? money(field('money'));
    if (amount === null) return [];
    const day = field('date');
    const expense = done.kind === 'add_expense';
    const ref = expense && done.recordId ? { table: 'expense' as const, id: done.recordId } : done.kind === 'add_job' && done.jobId ? { table: 'job' as const, id: done.jobId } : undefined;
    const category = card.edit?.find(item => item.field === 'category')?.value || shown('หมวดหมู่') || null;
    return [{ kind: expense ? 'expense' : 'income', name: done.name || shown(...NAME_LABELS) || card.title, amount, date: day && ISO_DAY.test(day) ? day : today,
      category, ...(done.client ? { client: done.client } : {}), ...(done.path ? { path: done.path } : {}), ...(ref ? { ref } : {}) } satisfies SlipRow];
  });
}

/** Slips recorded before (lineSlipSave.ts repeats) as the set's card lists them: name, amount, money in or out. */
export function repeatRows(repeats: ConfirmCard[]): RepeatRow[] {
  return repeats.map(card => {
    const shown = (...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
    return { name: shown(...NAME_LABELS) || card.title, amount: money(card.changes.find(item => /฿\s?\d/.test(item.value) && /จำนวนเงิน|ยอด/.test(item.label))?.value), expense: /รายจ่าย/.test(card.title) };
  });
}

async function readNotes(userId: string, groupId: string, now: Date): Promise<{ notes: Map<number, Note>; stale: string[] }> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('data').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const value = (data as { data?: unknown } | null)?.data;
  const notes = new Map<number, Note>();
  const stale: string[] = [];
  for (const [key, entry] of Object.entries(value && typeof value === 'object' ? value as Record<string, unknown> : {})) {
    if (!key.startsWith(NOTE_PREFIX)) continue;
    const note = entry as Note | null;
    if (!note || typeof note.at !== 'string' || !Array.isArray(note.rows) || now.getTime() - Date.parse(note.at) >= NOTE_TTL_MS) { stale.push(key); continue; }
    const [, set, at] = key.slice(NOTE_PREFIX.length).match(/^([^:]+):(\d{1,2})$/) ?? [];
    if (set === groupId) notes.set(Number(at), note);
  }
  return { notes, stale };
}

/** Notes one picture of a set; returns every picture of the set noted so far, and drops notes a day old. */
export async function noteSlipPart(userId: string, set: SlipSet, note: Note, now = new Date()): Promise<Map<number, Note>> {
  await patchPrivate(userId, { [`${NOTE_PREFIX}${set.groupId}:${set.index}`]: note });
  const { notes, stale } = await readNotes(userId, set.groupId, now);
  if (stale.length) await patchPrivate(userId, {}, stale).catch(() => undefined);
  return notes;
}

const dropNotes = (userId: string, groupId: string, indexes: number[]) => patchPrivate(userId, {}, indexes.map(at => `${NOTE_PREFIX}${groupId}:${at}`));

async function claim(key: string): Promise<'claimed' | 'busy' | 'done'> {
  const { data, error } = await getSupabaseAdmin().rpc('cashflow_claim_webhook', { p_key: key });
  if (error) throw error;
  return data === 'claimed' ? 'claimed' : data === 'done' ? 'done' : 'busy';
}
async function finish(key: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from('cashflow_webhook_events').update({ status: 'done' }).eq('key', key);
  if (error) throw error;
}
async function exists(key: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_webhook_events').select('key').eq('key', key).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export interface SlipSetDeps {
  note?: typeof noteSlipPart; drop?: typeof dropNotes; claim?: typeof claim; finish?: typeof finish; exists?: typeof exists;
  saveGroup?: typeof saveCardGroup; now?: Date;
}

/** A waiting card's line on the set's card: its name, amount and what the slip check doubted. */
export function waitingItem(card: ConfirmCard): WaitingEntries['items'][number] {
  const shown = (...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
  const amount = card.changes.find(item => /฿\s?\d/.test(item.value) && /จำนวนเงิน|ยอด|มูลค่า/.test(item.label))?.value ?? card.changes.find(item => /฿\s?\d/.test(item.value))?.value ?? '—';
  const note = shown('ตรวจสลิป');
  return { name: shown(...NAME_LABELS) || card.title, amount, expense: /รายจ่าย/.test(card.title), ...(note ? { note } : {}) };
}

const newGroup = () => `g${randomBytes(12).toString('hex')}`;
/** The one card for the set: its saved records, kept a day for 🗑 and ลบทั้งหมด (lineEntryDelete.ts) as a paste's card is,
 *  and the records waiting for ยืนยัน, kept as a card group with their pictures (ยืนยันที่รอ attaches them, ยกเลิก drops them). */
export async function slipSetCard(userId: string, rows: SlipRow[], deps: SlipSetDeps = {}, pending: ConfirmCard[] = [], extras?: SetExtras): Promise<LineMessage> {
  const save = deps.saveGroup ?? saveCardGroup;
  const refs = rows.flatMap((row, at): SavedRecordRef[] => (row.ref ? [{ kind: 'saved_record', table: row.ref.table, id: row.ref.id, name: row.name, amount: row.amount, at }] : []));
  const groupId = newGroup();
  const kept = refs.length ? await save(userId, groupId, { cards: refs, files: 0 }).then(() => true, () => false) : false;
  const entries = rows.map(({ ref, ...row }): SavedEntryRow => ({ ...row, deletable: kept && Boolean(ref) }));
  const waitGroup = newGroup();
  // Kept or not said: a waiting record the card cannot confirm would be a button that does nothing.
  if (pending.length) await save(userId, waitGroup, { cards: pending, files: pending.length });
  const waiting = pending.length ? { groupId: waitGroup, items: pending.map(waitingItem) } : undefined;
  return savedEntriesMessage(entries, todayInBangkok(deps.now), kept ? groupId : undefined, waiting, extras);
}

const ordered = (notes: Map<number, Note>) => [...notes.entries()].sort((a, b) => a[0] - b[0]).map(([, note]) => note);
const orderedRows = (notes: Map<number, Note>) => ordered(notes).flatMap(note => note.rows);
const orderedPending = (notes: Map<number, Note>) => ordered(notes).flatMap(note => (Array.isArray(note.pending) ? note.pending : []));
/** The pictures that saved nothing, for the card: the slips recorded before, then the others by their place in the set. */
const extrasOf = (notes: Map<number, Note>): SetExtras => {
  const placed = [...notes.entries()].sort((a, b) => a[0] - b[0]);
  return { repeats: placed.flatMap(([, note]) => (Array.isArray(note.repeats) ? note.repeats : [])),
    notMoney: placed.flatMap(([at, note]) => (note.skipped === 'notMoney' ? [at] : [])), unread: placed.flatMap(([at, note]) => (note.skipped === 'unread' ? [at] : [])) };
};
// Owner, 2026-12-21, second ask: "รายการไหนที่มันซ้ำหรือรายการที่โอนให้กู ... ไม่ต้องนับ ... ไม่ต้องไปบอกไปเตือนอะไร ... กูต้องการแค่การ์ด
// มันเด้งขึ้นมาว่าบันทึกแล้วจบ": the card is for what was saved, what waits and a picture not read; a set with none of them gets
// one short line, so the wait line said before is not left without an answer.
const anything = (rows: SlipRow[], pending: ConfirmCard[], extras: SetExtras) => Boolean(rows.length || pending.length || extras.unread.length);
export const NOTHING_NEW_TEXT = 'ไม่มีรายการใหม่ต้องบันทึกครับ';
const nothingNew: LineMessage = { type: 'text', text: NOTHING_NEW_TEXT };
/** Every picture noted so far waited for the card (none answered by itself, as a job to pick does). */
const allHeld = (notes: Map<number, Note>) => [...notes.values()].every(note => note.rows.length || note.pending?.length || note.repeats?.length || note.skipped);
/** What the set says when it is complete: its card, the short line, or nothing when a picture already answered by itself. */
const setAnswer = async (userId: string, notes: Map<number, Note>, deps: SlipSetDeps): Promise<LineMessage[]> => {
  const rows = orderedRows(notes), pending = orderedPending(notes), extras = extrasOf(notes);
  if (anything(rows, pending, extras)) return [await slipSetCard(userId, rows, deps, pending, extras)];
  return allHeld(notes) ? [nothingNew] : [];
};
/** Keeps what runs after the answer (a saved slip's picture attached to its record) on whatever is sent instead. */
const carry = (from: LineMessage[], messages: LineMessage[]): LineMessage[] => {
  const after = (from as { after?: unknown }).after;
  return after ? Object.assign(messages, { after }) : messages;
};

/**
 * One picture of a set, after it was read and its answer made (`own`). Returns what this picture's event sends: nothing
 * while the set is incomplete and its slip was saved at once; the set's card from the picture that completes it; its
 * own answer in every other case, and whenever anything here fails.
 */
export async function gatherSlipSet(lineUserId: string, userId: string, set: SlipSet, part: SlipPart, own: LineMessage[], deps: SlipSetDeps = {}): Promise<LineMessage[]> {
  const now = deps.now ?? new Date();
  const isThere = deps.exists ?? exists;
  // Held for the set's card: saved records only, or saved and waiting ones with nothing else to say.
  const holds = part.quiet || Boolean(part.pendingOnly && part.pending?.length);
  const notes = await (deps.note ?? noteSlipPart)(userId, set, { rows: holds ? part.rows : [], at: now.toISOString(), line: lineUserId, ...(holds && part.pending?.length ? { pending: part.pending } : {}),
    ...(holds && part.repeats?.length ? { repeats: part.repeats } : {}), ...(holds && part.skipped ? { skipped: part.skipped } : {}) }, now);
  if (notes.size < set.total) {
    // The every-minute job already sent the card without this one: it answers by itself.
    if (!holds || await isThere(cronKey(set.groupId))) return own;
    // The first quiet picture starts the wait the every-minute job watches; the others find it held.
    await (deps.claim ?? claim)(`${WAIT_PREFIX}${userId}:${set.groupId}`);
    return carry(own, []);
  }
  const claimed = await (deps.claim ?? claim)(summaryKey(set.groupId));
  if (claimed !== 'claimed') {
    // Another picture completing the set at the same moment answers for this one too, unless the every-minute job sent it.
    if (await isThere(cronKey(set.groupId))) return own;
    return holds ? carry(own, []) : own;
  }
  const card = await setAnswer(userId, notes, deps);
  // Not marked done before the card is made: if this run dies, the claim runs out and the every-minute job sends it.
  const done = deps.finish ?? finish;
  await Promise.all([done(summaryKey(set.groupId)), done(`${WAIT_PREFIX}${userId}:${set.groupId}`)]).catch(() => console.error('line-slipset: a claim was not finished'));
  await (deps.drop ?? dropNotes)(userId, set.groupId, [...notes.keys()]).catch(() => console.error('line-slipset: notes not dropped'));
  return carry(own, [...(holds ? [] : own.slice(0, 5 - card.length)), ...card]);
}

/** handleLineFileMessage's answer (lineVaultChat.ts): its account and, when it saved slips quietly, their rows. */
type FileAnswer = LineMessage[] & { userId?: string; slipPart?: SlipPart };
/** The webhook's step for a picture: a set's picture goes through gatherSlipSet, anything else is sent as it is. */
export async function answerWithSet(lineUserId: string, event: { imageSet?: { id?: string; index?: number; total?: number } }, answer: LineMessage[], deps: SlipSetDeps = {}): Promise<LineMessage[]> {
  const set = slipSetOf(event);
  const { userId, slipPart } = answer as FileAnswer;
  if (!set || !userId) return answer;
  try { return await gatherSlipSet(lineUserId, userId, set, slipPart ?? { rows: [], quiet: false }, answer, deps); }
  catch (error) {
    console.error('line-slipset: the set was not gathered', { type: error instanceof Error ? error.name : 'unknown' });
    return answer;
  }
}

export interface OverdueDeps extends SlipSetDeps {
  overdue?: (before: string) => Promise<string[]>;
  read?: typeof readNotes;
  push?: typeof sendLineMessagesOutcome;
}
async function overdueKeys(before: string): Promise<string[]> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_webhook_events').select('key')
    .eq('status', 'processing').like('key', `${WAIT_PREFIX}%`).lt('lease_until', before).limit(10);
  if (error) throw error;
  return ((data ?? []) as { key: string }[]).map(row => row.key);
}

/**
 * The every-minute job (send-job-reminders.ts): a set whose first quiet picture waited SLIP_SET_WAIT_MS without the set
 * completing gets its card pushed now, from what was saved. Returns how many were sent.
 */
export async function sendOverdueSlipSets(deps: OverdueDeps = {}): Promise<number> {
  const now = deps.now ?? new Date();
  // The wait key's lease ends CLAIM_LEASE_MS after it was claimed: claimed SLIP_SET_WAIT_MS ago or more.
  const keys = await (deps.overdue ?? overdueKeys)(new Date(now.getTime() + CLAIM_LEASE_MS - SLIP_SET_WAIT_MS).toISOString());
  const done = deps.finish ?? finish;
  let sent = 0;
  for (const key of keys) {
    const [, userId, groupId] = /^slipwait:([0-9a-f-]{36}):(g[A-Za-z0-9]{6,40})$/.exec(key) ?? [];
    if (!userId || !groupId) { await done(key).catch(() => undefined); continue; }
    try {
      const claimed = await (deps.claim ?? claim)(summaryKey(groupId));
      if (claimed === 'busy') continue;
      if (claimed === 'done') { await done(key); continue; }
      // Marked before the notes are read: a picture finishing from here on answers by itself (gatherSlipSet).
      await (deps.claim ?? claim)(cronKey(groupId));
      const { notes } = await (deps.read ?? readNotes)(userId, groupId, now);
      const line = [...notes.values()].find(note => typeof note.line === 'string' && note.line)?.line;
      const answer = line ? await setAnswer(userId, notes, deps) : [];
      if (line && answer.length) {
        const outcome = await (deps.push ?? sendLineMessagesOutcome)(line, answer);
        // Refused: tried again next minute. Unknown (sent, no answer back): not sent twice.
        if (outcome === 'rejected') throw new Error('push refused');
        sent += 1;
      }
      await Promise.all([done(summaryKey(groupId)), done(cronKey(groupId)), done(key)]);
      await (deps.drop ?? dropNotes)(userId, groupId, [...notes.keys()]).catch(() => undefined);
    } catch (error) {
      // Left as it is: the claim runs out and the next minute tries again.
      console.error('line-slipset: an overdue set was not sent', { type: error instanceof Error ? error.message.slice(0, 40) : 'unknown' });
    }
  }
  return sent;
}
