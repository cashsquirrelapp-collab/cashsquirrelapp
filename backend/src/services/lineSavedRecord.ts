import { guessExpenseCategory } from '../../../shared/expenseCategory.js';

// A word about the record LINE has just saved (owner, 2026-12-10, screenshots: a slip of ฿35 was saved as อาหาร, then
// "อันนี้กูไปตลาดมาจ่ายค่าอาหารไป" was read as a new expense with no amount and asked "จ่ายไปเท่าไหร่ล่ะเพื่อน", then
// "ตามที่เห้น" and "นี่ไง" quoting the slip were answered "ในรูปมันไม่มีตัวเลข": "เหมือนจะยังจำอันเก่าไม่ได้").
// The last answer in LINE's short history names that record by its id (crossChannel.ts savedMark / repeatMark); a message
// pointing back at it is about it, never a new record.

export type SavedRef = { kind: 'expense' | 'job'; id: string };

const MARK = /\[(?:บันทึกแล้ว|บันทึกไว้ก่อนแล้ว):[^\]]*?(expense_id|job_id)=([\w-]{1,128})\]/g;

/** The one record the last answer in the short history saved, or found saved before; null when it saved none or several. */
export function justSavedRecord(history: { role: string; text: string }[] | undefined): SavedRef | null {
  const last = history?.at(-1);
  if (!last || last.role !== 'assistant' || typeof last.text !== 'string') return null;
  const found = [...last.text.matchAll(MARK)].map(match => ({ kind: match[1] === 'job_id' ? 'job' as const : 'expense' as const, id: match[2] }));
  return new Set(found.map(ref => `${ref.kind}:${ref.id}`)).size === 1 ? found[0] : null;
}

// "อันนี้", "รายการนี้", "สลิปเมื่อกี้", "ที่เพิ่งส่ง": the thing just sent. "ตามที่เห็น", "ตามสลิป", "นี่ไง": what the slip shows.
const SEES_SLIP = /ตามที่เห็น|ตามที่เห้น|ตามรูป|ตามสลิป|ในรูป|ในสลิป|ดูในรูป|ดูจากรูป|ดูจากสลิป|^นี่\s*(?:ไง|แหละ|ไงล่ะ)?\s*$|^(?:อัน|ตัว)?นี้\s*(?:ไง|แหละ)\s*$/u;
const POINTS_BACK = /(?:อัน|ตัว|รายการ|สลิป|บิล|ใบ)\s*(?:นี้|นั้น|เมื่อกี้|เมื่อกี๊|ล่าสุด|ที่ส่ง|ที่เพิ่งส่ง)|เมื่อกี้|เมื่อกี๊|ที่เพิ่งส่ง|ที่ส่งไป|^นี่\s*(?:คือ|เป็น|ค่า)/u;

/** The message says what the slip shows ("ตามที่เห็น", "นี่ไง") and nothing more. */
export const seesSlip = (text: string) => SEES_SLIP.test(text.normalize('NFC').trim());
/** The message points back at what was just sent ("อันนี้…", "สลิปเมื่อกี้…", "ตามที่เห็น"). */
export const pointsBack = (text: string) => { const said = text.normalize('NFC').trim(); return POINTS_BACK.test(said) || SEES_SLIP.test(said); };

const POINTING_WORDS = new RegExp(`${POINTS_BACK.source}|${SEES_SLIP.source}`, 'gu');
/** What the message says about it, with the pointing words taken out ("อันนี้เป็นค่าก๋วยเตี๋ยวนะ" → "เป็นค่าก๋วยเตี๋ยวนะ"). */
export const saidAboutIt = (text: string) => text.normalize('NFC').replace(POINTING_WORDS, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
/** The category the message gives it by rules, or null when it names none a rule knows. */
export const categorySaid = (text: string) => guessExpenseCategory(saidAboutIt(text));
