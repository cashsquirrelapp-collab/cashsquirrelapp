import type { LineMessage } from './line.js';

// The first and only thing asked of someone new in LINE (owner, 2026-12-23: "ถ้าอันแรกให้ตั้งชื่อพออันเดียว ... ถามอันแรก"):
// what เลขา should call them. Read with no model call. When it is not clearly a name it is a message like any other: taking
// "สรุปเดือนนี้" for a name is worse than missing one, and a name can be changed in the chat or in the app at any time.

export const ASK_NAME_TEXT = 'ให้เลขาเรียกคุณว่าอะไรดีครับ พิมพ์ชื่อมาในแชทนี้ได้เลย';
/** Sent by the one button under the question: the name LINE already shows. */
export const USE_LINE_NAME = 'ใช้ชื่อใน LINE';

export const askName = (text = ASK_NAME_TEXT): LineMessage => ({ type: 'text', text,
  quickReply: { items: [{ type: 'action', action: { type: 'message', label: USE_LINE_NAME, text: USE_LINE_NAME } }] } });

export const metText = (name: string | null): string => `ยินดีที่ได้รู้จักครับ${name ? ` คุณ${name}` : ''}\nมีอะไรให้เลขาช่วย พิมพ์บอกในแชทนี้ได้เลย`;

const POLITE = '(?:นะ)?(?:ครับผม|ครับ|คับ|ค่ะ|คะ|ค่า|ฮะ|จ้า|จ้ะ)';
const HELLO = '(?:สวัสดี|หวัดดี|ฮัลโหล|hello|hi|hey)';
const GREETING = new RegExp(`^(?:${HELLO}|ดี|ทดสอบ|เทสต์?|test|เริ่ม|start|โอเค|ok|ขอบคุณ)?\\s*(?:${POLITE})?[\\s.!~]*$`, 'i');
export const isGreeting = (words: string): boolean => GREETING.test(words.trim());

// What a request in Thai opens with, and what a question ends with. Common nicknames that open the same way are let through:
// แก้ม, แก้ว, ขอบฟ้า, ใบเตย, มีน, เดือน.
const REQUEST = /^(?:บันทึก|จด|สรุป|ดู|ขอ(?!บฟ้า|งขวัญ)|ช่วย|อยาก|ต้องการ|เตือน|ตั้ง|ทำ|สร้าง|ออก|เพิ่ม|ลบ|ล้าง|แก้(?![มว])|เปลี่ยน|ส่ง|เปิด|ปิด|จ่าย|ซื้อ|ขาย|โอน|รับ|ได้|ค่า|เช็[คก]|ค้นหา|หา(?!ญ)|วัน(?=นี้|ที่|จันทร์|พุธ|ศุกร์)|พรุ่งนี้|เมื่อ|เดือน(?!$)|ปีนี้|มี(?=งาน|บัญชี|อะไร|เงิน|นัด|ใคร)|ใช้|สอน|แพ็ก|ราคา|เมนู|งาน|เงิน|ราย(?=รับ|จ่าย|ได้|การ|งาน)|ภาษี|ปฏิทิน|ตาราง|นัด|เชื่อม|ยกเลิก|สมัคร|ใบ(?=เสนอ|แจ้ง|เสร็จ|วาง|กำกับ|หัก)|สลิป|เอกสาร|บิล|ลูกค้า|คิวอาร์|qr|ไม่|ทำไม|คือ|นี่|เรียก(?=เก็บ|เงิน)|รอ(?=รับ|เงิน)|ติดต่อ|แจ้ง|แชท|คุย|พูด|เลขา|กระรอก|krarok)/i;
const QUESTION = /[?？]|.(?:ไหม|มั้ย|มั๊ย|ไง|อะไร|ไร|เท่าไหร่|เท่าไร|บ้าง|หรอ|เหรอ|หรือเปล่า|ไหน|ใคร|หน่อย|ด้วย|ให้ที|แล้ว)$/;

/** The name in an answer to the question, or null when it is not clearly one. */
export function givenName(words: string): string | null {
  let name = words.replace(/\s+/g, ' ').trim();
  if (!name || name.length > 60 || isGreeting(name)) return null;
  name = name.replace(new RegExp(`^${HELLO}\\s*(?:${POLITE})?(?:\\s+|(?=(?:ผม|หนู|เรา|ฉัน|ดิฉัน)?ชื่อ))`, 'i'), '');
  const said = name.replace(/^(?:(?:ผม|หนู|เรา|ฉัน|ดิฉัน|พี่|กู)?\s*ชื่อ(?:เล่น)?(?:ว่า|คือ)?|(?:ให้)?เรียก(?:ผม|หนู|เรา|ฉัน|ดิฉัน|พี่|กู)?ว่า|(?:ให้)?เรียก(?:ผม|หนู|เรา|ฉัน|ดิฉัน|กู)|เรียก(?=\s)|my name is|call me|i['’]?m(?=\s))\s*/i, '');
  const told = said !== name;
  name = said.replace(new RegExp(`\\s*(?:ก็ได้|ได้เลย)?\\s*(?:${POLITE})?[\\s.!~]*$`), '').replace(/^คุณ\s*(?=[ก-ฮเแโใไA-Za-z])/, '').trim();
  // A name has letters, no numbers (an amount is a record) and is short.
  if (name.length < 2 || name.length > 30 || name.split(' ').length > (told ? 3 : 2) || /\d/.test(name) || !/^[\p{L}\p{M}][\p{L}\p{M} .'’_-]*$/u.test(name)) return null;
  return QUESTION.test(name) || (!told && REQUEST.test(name)) ? null : name;
}
