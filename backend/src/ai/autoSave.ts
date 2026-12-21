import type { ProposalKind } from './proposals.js';
import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import type { AssistantCard, ChatTurn } from './types.js';

// Saving at once when the user says so (owner, 2026-10-28: "ถ้ากูพิมพ์ว่ามึงบันทึกให้หน่อยมันก็จะทำการบันทึกเลย ...
// บางคนเขาบันทึก 4-5 โปรเจกต์ ต้องมาไล่กดทีละโปรเจกต์", then "อะไรที่มันจะเยอะสามารถบอกน้องให้น้องจัดการได้ทั้งหมด").
// The cards are prepared exactly as before, with every check the app runs; when the user's own words ask to save,
// what is being recorded (new jobs, money received, expenses) is then saved without a tap on each card. Edits,
// documents and deletes keep their card (one go-ahead in the chat, or one tap, applies them). App chat only: LINE
// keeps its buttons.

/** Off since 2026-11-04 (owner: "ให้มีปุ่มแก้ไขก่อน แล้วค่อยกดบันทึกงาน ... เผื่อมันมีผิดพลาดบ้าง"): every card waits for the
 *  user, who can change it with แก้ไข and save it with บันทึกงาน, or save every waiting card at once by typing
 *  บันทึกทั้งหมด (the typed go-ahead). The rules below stay, so turning this back on is one line. */
export const SAVE_AT_ONCE = false;

// Money in and out is saved at once (owner, 2026-12-12: "เวลาที่บันทึกรายรับรายจ่ายอะกูอยากให้แบบมันบันทึกได้เลยไม่ต้องกดยืนยัน
// เพราะว่ามันจะหลายขั้นตอนเกินไป"), in the app's chat and in LINE: a new expense, money received on a job, and a new job that
// came in already paid (or รายรับอื่น). The card is prepared with every check as before and saved through the same confirm
// as the button; it then shows as saved with แก้ไข. A card that is not sure keeps its button: one of several jobs to pick
// from, a slip the check flagged or recorded before, an amount or date left unknown, or a turn where เลขา still asks.
// New unpaid jobs, edits, documents and deletes keep their card. A turn with files goes the slip way (lineSlipSave.ts).
export const MONEY_AT_ONCE = true;
export const MONEY_KINDS: ReadonlySet<ProposalKind> = new Set<ProposalKind>(['add_expense', 'record_payment', 'add_job']);

// Reminders on the calendar (owner, 2026-12-12, a LINE chat where a student's "ส่งงานสุขะ 14 ธ.ค." was asked its price and
// client three times, then refused at 0 บาท: "ทำการ์ดเวลาตั้งเตือนขึ้นมาต่างหาก"): a new appointment, or a change to one,
// is saved at once like money, through the same confirm as the button, and LINE shows its own reminder card with
// แก้ไขเวลา (lineAppointmentCard.ts). Deleting one keeps its card.
export const APPOINTMENT_AT_ONCE = true;

/** A saved-at-once appointment, in words: set, and when (the clock only when เลขา chose it, so the person knows). */
export function appointmentSavedText(saved: Array<{ timeSetForYou?: boolean; noReminder?: string; edited?: boolean; start?: string | null; repeat?: string }>): string {
  if (saved.length > 1) return `ลงตารางงานและตั้งเตือนให้แล้ว ${saved.length} รายการครับ ถ้าต้องเปลี่ยนเวลา กดแก้ไขเวลาที่การ์ดได้เลย`;
  const one = saved[0];
  if (!one) return '';
  if (one.noReminder) return `ลงตารางงานให้แล้วครับ แต่ยังไม่ได้ตั้งเตือน เพราะ${one.noReminder}`;
  if (one.edited) return 'เปลี่ยนให้แล้วครับ เลขาจะเตือนตามเวลาใหม่';
  if (one.repeat) return `ตั้งเตือนซ้ำ${one.repeat}ให้แล้วครับ ถ้าต้องเปลี่ยนเวลา กดแก้ไขเวลาที่การ์ดได้เลย`;
  if (one.timeSetForYou) return 'ตั้งเตือนให้แล้วครับ ไม่ได้บอกเวลาไว้ เลยตั้งเป็น 10 โมงเช้าก่อน ถ้าอยากเปลี่ยน กดแก้ไขเวลาที่การ์ดได้เลย';
  return 'ตั้งเตือนให้แล้วครับ ถ้าต้องเปลี่ยนเวลา กดแก้ไขเวลาที่การ์ดได้เลย';
}

// A new job typed in LINE is saved at once too (owner, 2026-12-17: "ลองพิมพ์งานที่รับมาสักงาน เช่น ตัดต่อคลิป 2,000 ส่งศุกร์
// แล้วให้กระรอกจดและตั้งเตือนให้ทันที"), paid or not, with its delivery-day reminder set by itself (tools.ts propose_add_job).
// The app's chat keeps the card for an unpaid job.
export const LINE_JOB_AT_ONCE = true;

/** Saved at once in this channel: money in or out, and in LINE a new job (a card that is not sure still waits, see service.ts). */
export function savesAtOnce(kind: ProposalKind | undefined, record: Record<string, unknown> | null | undefined, channel: 'app' | 'line' | undefined): boolean {
  return recordsMoney(kind, record) || (LINE_JOB_AT_ONCE && channel === 'line' && kind === 'add_job');
}

/** The proposal records money in or out: an expense, a payment, or a new job already paid (or รายรับอื่น). */
export function recordsMoney(kind: ProposalKind | undefined, record: Record<string, unknown> | null | undefined): boolean {
  if (!kind || !MONEY_KINDS.has(kind)) return false;
  if (kind !== 'add_job') return true;
  return Number(record?.received) > 0 || record?.type === OTHER_INCOME_TYPE;
}

const UNKNOWN = /ไม่ทราบ|ไม่ระบุ|ไม่ชัด|อ่านไม่ออก|\?/;
const MONEY_OR_DATE = /จำนวน|ยอด|มูลค่า|รับ|วันที่/;
/** The card shows an amount in baht, and no amount or date on it is left unknown: otherwise the person is asked instead
 *  of a guess being saved. (Cards name their rows differently by kind, so the rule reads values, not one label.) */
export const enoughToSave = (card: { changes: { label: string; value?: string }[] }) =>
  card.changes.some(row => /฿\s?[1-9][\d,]*(\.\d+)?|฿\s?0\.\d*[1-9]/.test(String(row.value ?? '')))
  && !card.changes.some(row => MONEY_OR_DATE.test(row.label) && (!String(row.value ?? '').trim() || UNKNOWN.test(String(row.value))));

/** What เลขา says after money was saved at once; each card opens its record to change it (แก้ไข in LINE). */
export function moneySavedText(saved: number, waiting: number, reminded = 0): string {
  const head = reminded && saved === 1 ? 'บันทึกงานและตั้งเตือนวันส่งงานใน LINE ให้แล้วครับ'
    : saved === 1 ? 'บันทึกให้แล้วครับ' : `บันทึกให้แล้ว ${saved} รายการครับ${reminded ? ` ตั้งเตือนวันส่งงานใน LINE ให้แล้ว ${reminded} งาน` : ''}`;
  return [`${head} ถ้าต้องแก้ไข กดที่การ์ดได้เลย`, waiting ? 'ส่วนรายการอื่นยังรอให้กดยืนยันบนการ์ดครับ' : ''].filter(Boolean).join(' ');
}

// LINE shows a saved record's card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"): the words saying it was saved
// (moneySavedText above, batchEntries.ts entrySummary) are left out there; what still waits or could not be saved stays.
const SAVED_WORDS = /^(?:บันทึกงานและตั้งเตือนวันส่งงานใน LINE ให้แล้วครับ|บันทึกให้แล้ว(?: \d+ รายการ)?ครับ(?: ตั้งเตือนวันส่งงานใน LINE ให้แล้ว \d+ งาน)?)(?: ถ้าต้องแก้ไข กดที่การ์ดได้เลย)?[ \t]*/;
export const withoutSavedWords = (text: string) => text.split('\n').map(line => line.replace(SAVED_WORDS, '')).filter(line => line.trim()).join('\n');

/** Recording, saved at once when the user says so; everything else waits for one go-ahead. */
export const AUTO_SAVE_KINDS: ReadonlySet<ProposalKind> = new Set<ProposalKind>(['add_job', 'record_payment', 'add_expense']);

// "บันทึกให้หน่อย", "บันทึกเลย", "บันทึกทั้ง 5 โปรเจกต์เลย", "เซฟให้ด้วย", "ลงให้เลย", "เพิ่มงานให้หน่อย", "ไม่ต้องรอยืนยัน".
const SAVE_WORD = /(?:บันทึก|เซฟ|\bsave\b)[^\n]{0,24}?(?:ให้|เลย|หน่อย|ด้วย|ทั้งหมด|ทั้ง\s*\d+|ทีนึง|now)/i;
const ADD_WORD = /(?:ลง|เพิ่ม)(?:งาน|โปรเจกต์|โปรเจ็กต์|โปรเจค|ทั้งหมด)?\s*(?:ให้)?\s*(?:เลย|หน่อย|ได้เลย|ด้วย)/;
const SKIP_CHECK = /ไม่ต้อง(?:รอ|ถาม|ยืนยัน|กด)/;
// "ยังไม่ต้องบันทึก", "อย่าเพิ่งบันทึก", "ขอดูก่อน": the cards wait.
const HOLD = /(?:ยังไม่|อย่าเพิ่ง|ไม่ต้อง|ห้าม|ไม่)\s*(?:บันทึก|เซฟ|ลง|เพิ่ม|save)|(?:ขอ|ให้|จะ)?(?:ดู|ตรวจ|เช็ก|เช็ค)ก่อน|don'?t\s+save/i;

/** The user's own words ask to save now (and do not ask to hold). */
export function asksToSave(text: string): boolean {
  const said = text.normalize('NFC');
  if (HOLD.test(said)) return false;
  return SAVE_WORD.test(said) || ADD_WORD.test(said) || SKIP_CHECK.test(said);
}

const ASKED = /\?|ไหม|มั้ย|หรือเปล่า|อะไร|เท่าไร|เท่าไหร่|เมื่อไร|เมื่อไหร่|ยังไง|อย่างไร|ไหน|กี่/;

/**
 * Save now for this message: the message says so, or it answers เลขา's question right after a message that said so
 * ("บันทึกให้หน่อย" → "ลูกค้าชื่ออะไรครับ?" → "บริษัท เอ"). Only the turn just before counts.
 */
export function wantsSaveNow(text: string, history: ChatTurn[] = []): boolean {
  if (HOLD.test(text.normalize('NFC'))) return false;
  if (asksToSave(text)) return true;
  const lastBot = [...history].reverse().find(turn => turn.role === 'assistant');
  const lastUser = [...history].reverse().find(turn => turn.role === 'user');
  const order = history.lastIndexOf(lastBot as ChatTurn) > history.lastIndexOf(lastUser as ChatTurn);
  return Boolean(lastBot && lastUser && order && ASKED.test(lastBot.text) && asksToSave(lastUser.text));
}

export type AutoSaveOutcome = { saved: number; failed: number; waiting: number };

/** What เลขา says after saving at once; the cards show what was saved and open each record. */
export function autoSaveText({ saved, failed, waiting }: AutoSaveOutcome): string {
  const parts = [`บันทึกให้แล้ว ${saved} รายการครับ กดปุ่มบนการ์ดเพื่อเปิดดูหรือแก้ไขรายละเอียดได้เลย`];
  if (failed) parts.push(`อีก ${failed} รายการยังบันทึกไม่ได้ ตรวจรายละเอียดบนการ์ดแล้วกดยืนยันได้เลยครับ`);
  if (waiting) parts.push(`ส่วนรายการอื่นยังรอให้กดยืนยันบนการ์ดครับ`);
  return parts.join(' ');
}

/** The confirm cards of this reply that may be saved at once, by the kind each proposal was prepared as. */
export function autoSaveCards(cards: AssistantCard[] | undefined, kinds: Map<string, ProposalKind>) {
  const confirm = (cards ?? []).filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
  const save = confirm.filter(card => AUTO_SAVE_KINDS.has(kinds.get(card.id) as ProposalKind));
  return { save, others: confirm.length - save.length };
}
