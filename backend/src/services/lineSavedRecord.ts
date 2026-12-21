import { guessExpenseCategory } from '../../../shared/expenseCategory.js';

// A word about the record LINE has just saved (owner, 2026-12-10, screenshots: a slip of ฿35 was saved as อาหาร, then
// "อันนี้กูไปตลาดมาจ่ายค่าอาหารไป" was read as a new expense with no amount and asked "จ่ายไปเท่าไหร่ล่ะเพื่อน", then
// "ตามที่เห้น" and "นี่ไง" quoting the slip were answered "ในรูปมันไม่มีตัวเลข": "เหมือนจะยังจำอันเก่าไม่ได้").
// The last answer in LINE's short history names that record by its id (crossChannel.ts savedMark / repeatMark); a message
// pointing back at it is about it, never a new record.

export type SavedRef = { kind: 'expense' | 'job'; id: string };

const MARK = /\[(?:บันทึกแล้ว|บันทึกไว้ก่อนแล้ว):[^\]]*?(expense_id|job_id)=([\w-]{1,128})\]/g;
const WAITING = /\[การ์ดรอยืนยัน: [^\]]*\]/;
const SAVED = /\[(?:บันทึกแล้ว|บันทึกไว้ก่อนแล้ว):/;

// A card shown and still waiting (owner, 2026-12-10, a screenshot: a slip with no bank QR left its card waiting, then
// "อันนี้ค่าไรรู้ป่าว" was answered "รูปปลิวซะงั้น ... เลขาไม่เห็นรูป"). LINE's mark of it carries what it says (crossChannel.ts
// waitingMark): "[การ์ดรอยืนยัน: เพิ่มรายจ่าย · รายการ: … · จำนวนเงิน: ฿28.89 · หมวดหมู่: … · card_id=…]".
export type WaitingCard = { id: string; title: string; facts: Record<string, string>; mark: string };

/** The one card the last answer in the short history left waiting, or null when it left none, several, or saved one too. */
export function justWaitingCard(history: { role: string; text: string }[] | undefined): WaitingCard | null {
  const last = history?.at(-1);
  if (!last || last.role !== 'assistant' || typeof last.text !== 'string' || SAVED.test(last.text)) return null;
  const marks = [...last.text.matchAll(new RegExp(WAITING.source, 'g'))].map(match => match[0]);
  if (marks.length !== 1) return null;
  const [title, ...parts] = marks[0].slice('[การ์ดรอยืนยัน: '.length, -1).split(' · ');
  const id = parts.find(part => part.startsWith('card_id='))?.slice('card_id='.length);
  if (!id || !/^[\w-]{1,128}$/.test(id)) return null;
  const facts: Record<string, string> = {};
  for (const part of parts) { const at = part.indexOf(': '); if (at > 0) facts[part.slice(0, at)] = part.slice(at + 2); }
  return { id, title, facts, mark: marks[0] };
}

/** The one record the last answer in the short history saved, or found saved before; null when it saved none or several. */
export function justSavedRecord(history: { role: string; text: string }[] | undefined): SavedRef | null {
  const last = history?.at(-1);
  // A card left waiting beside it makes "อันนี้" either one: not settled here.
  if (!last || last.role !== 'assistant' || typeof last.text !== 'string' || WAITING.test(last.text)) return null;
  const found = [...last.text.matchAll(MARK)].map(match => ({ kind: match[1] === 'job_id' ? 'job' as const : 'expense' as const, id: match[2] }));
  return new Set(found.map(ref => `${ref.kind}:${ref.id}`)).size === 1 ? found[0] : null;
}

// "อันนี้", "รายการนี้", "สลิปเมื่อกี้", "ที่เพิ่งส่ง": the thing just sent. "ตามที่เห็น", "ตามสลิป", "นี่ไง": what the slip shows.
const SEES_SLIP = /ตามที่เห็น|ตามที่เห้น|ตามรูป|ตามสลิป|ในรูป|ในสลิป|ดูในรูป|ดูจากรูป|ดูจากสลิป|^นี่\s*(?:ไง|แหละ|ไงล่ะ)?\s*$|^(?:อัน|ตัว)?นี้\s*(?:ไง|แหละ)\s*$/u;
const POINTS_BACK = /(?:อัน|ตัว|รายการ|สลิป|บิล|ใบ)\s*(?:นี้|นั้น|เมื่อกี้|เมื่อกี๊|ล่าสุด|ที่ส่ง|ที่เพิ่งส่ง)|เมื่อกี้|เมื่อกี๊|ที่เพิ่งส่ง|ที่ส่งไป|^นี่\s*(?:คือ|เป็น|ค่า)|^(?:เปลี่ยน|แก้|ย้าย)(?:เป็น|ไป)?\s*หมวด|^เปลี่ยนเป็น/u;
// A question about it, never a word of what it was (owner, 2026-12-10: "ยังความจำไม่ได้นะ"; "อันนี้ค่าอะไร" had been read as
// naming a category, and the light guess set one). Answered with its figures; nothing is changed.
const ASKING = /อะไร|ค่าไร|ไร\s*(?:นะ|วะ|อะ|ครับ|คะ|ล่ะ)?\s*$|ไหม|มั้ย|ป่าว|เปล่า|เท่าไหร่|เท่าไร|กี่บาท|ยังไง|อย่างไร|ยัง\s*$|รึยัง|หรือยัง|จำได้|\?|？/u;
// Words of another subject: "เดือนนี้ใช้ไปเท่าไหร่" is not about the slip.
const OTHER_TOPIC = /เดือน|วันนี้|เมื่อวาน|สัปดาห์|อาทิตย์|ปีนี้|ทั้งหมด|สรุป|ภาษี|รายรับ|รายได้|งาน|ลูกค้า|ค้าง|เป้า|เอกสาร|ใบเสนอ|ใบแจ้ง|ใบเสร็จ|ใบกำกับ/u;

// Words of money coming in (owner, 2026-12-21, a LINE screenshot: "ตัดต่อวิดีโอ 700 เข้าวันที่ 4" was taken as the answer to an
// expense's question, then "เมื่อกี้คือรายรับ" was not understood). Such a message is never an expense's answer and never a
// category for the expense just saved: เลขา reads it.
const MONEY_IN = /รายรับ|รายได้|เงินเข้า|โอนเข้า|เข้าบัญชี|เข้าวันที่|ได้เงิน|รับเงิน|ลูกค้าโอน|ลูกค้าจ่าย/u;
/** The message says money came in, or will ("เข้าวันที่ 4", "เมื่อกี้คือรายรับ"). */
export const saysMoneyIn = (text: string) => MONEY_IN.test(text.normalize('NFC'));

/** The message asks something ("อันนี้ค่าอะไร", "เท่าไหร่", "บันทึกยัง"). */
export const asksAboutIt = (text: string) => ASKING.test(text.normalize('NFC').trim());
/** A short question just after a record, with no pointing word and no other subject: "ค่าอะไร", "เท่าไหร่", "บันทึกยัง". */
export const shortQuestion = (text: string) => {
  const said = text.normalize('NFC').trim();
  return said.length <= 20 && ASKING.test(said) && !OTHER_TOPIC.test(said) && !/[\d๐-๙]/u.test(said);
};
/** The message says what the slip shows ("ตามที่เห็น", "นี่ไง") and nothing more. */
export const seesSlip = (text: string) => SEES_SLIP.test(text.normalize('NFC').trim());
/** The message points back at what was just sent ("อันนี้…", "สลิปเมื่อกี้…", "ตามที่เห็น"). */
export const pointsBack = (text: string) => { const said = text.normalize('NFC').trim(); return POINTS_BACK.test(said) || SEES_SLIP.test(said); };

const POINTING_WORDS = new RegExp(`${POINTS_BACK.source}|${SEES_SLIP.source}`, 'gu');
/** What the message says about it, with the pointing words taken out ("อันนี้เป็นค่าก๋วยเตี๋ยวนะ" → "เป็นค่าก๋วยเตี๋ยวนะ"). */
export const saidAboutIt = (text: string) => text.normalize('NFC').replace(POINTING_WORDS, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
/** The category the message gives it by rules, or null when it names none a rule knows. */
export const categorySaid = (text: string) => guessExpenseCategory(saidAboutIt(text));
