import { isTalkMode, learnedStyle, readLearned } from './talkStyle.js';

// คำอวยพรปีใหม่รายคน (owner, 2026-12-31: "ทำคำอวยพรปีใหม่แล้วก็ส่งให้กับทุกๆคน ... ให้มันเข้ากับสไตล์ทุกๆคนแล้วก็เรียกชื่อของทุกคนด้วย"):
// the New Year greeting (shared/festivals.ts) by the person's own name, ending in the way they talk (shared/talkStyle.ts). Written
// by rules from words read beforehand, so nothing goes out that nobody has seen and it costs nothing. Every one stays a message
// เลขา sends first: polite (ครับ), คุณ for everyone, never 🐿️, no plans or links; one 🎉 only for people who use emoji themselves.

export interface WishPerson {
  name?: unknown;
  talkMode?: unknown;
  talkLearned?: unknown;
}
export type WishTone = 'polite' | 'warm' | 'casual' | 'playful';

/** The wish itself, the same for everyone (owner, 2026-12-31: "อวยพรเบสิกเลย ... สุขภาพร่างกาย หน้าที่การงาน ... อนาคตที่สดใส เป็นที่รักของทุกคน"). */
const WISH = 'สุขภาพร่างกายแข็งแรง หน้าที่การงานก้าวหน้า มีอนาคตที่สดใส และเป็นที่รักของทุกคน';

// Names come from sign-up or from LINE, where people write anything: emoji, fancy letters, a shop's name, a sentence.
const SHOP = /^(?:ร้าน|บริษัท|บจก|หจก|ห้าง|สำนักงาน|โรงเรียน|ทีม(?=.)|เพจ|กลุ่ม|the\s)|คาเฟ่|สตูดิโอ|สตูดิ|ช็อป|(?:^|\s)(?:studio|shop|cafe|café|store|official|production|media|house|design|co|ltd|team|group|channel)(?:$|[\s.])/iu;
/** Already an address of its own: "คุณพี่ต้น" and "คุณครูแอน" are not said. */
const TITLED = /^(?:พี่|น้อง|ครู(?!ซ)|อาจารย์|หมอ(?!ก)|โค้ช|ป้า(?!ง)|ลุง|เจ๊|เฮีย|ช่าง)/u;
const NOT_A_NAME = /ผู้ใช้|unknown|account|user|test|admin|ทดสอบ|ไม่(?:มี|ระบุ|บอก)|อย่า|กู(?!ล)|มึง|เหี้ย|สัส|ควย|หี(?!บ)|เย็ด|แม่ง|กระรอก|krarok|เลขา|แฟน|โสด(?!า)/iu;

/** How the person is addressed ("คุณฝน", "พี่ต้น", "ร้านบ้านสวน"), or null when what is kept is not clearly a name. */
export function wishAddress(value: unknown): string | null {
  const raw = typeof value === 'string' ? value : '';
  if (!raw || raw.length > 60 || raw.includes('@') || /\d{3,}/.test(raw)) return null;
  // Fancy letters (𝓕𝓮𝓻𝓷) back to plain ones; Thai is left as typed (NFKC would take ำ apart).
  const plain = raw.replace(/[^\u0E00-\u0E7F]+/gu, part => part.normalize('NFKC'));
  let name = plain.replace(/[^\p{L}\p{M}\s'’.&-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s.'’&-]+|[\s'’&-]+$/gu, '').trim();
  if (!name || NOT_A_NAME.test(name)) return null;
  // One script Krarok's readers read: a name in another one is better left out than printed wrong.
  if (/[^\p{Script=Thai}\p{Script=Latin}\s'’.&-]/u.test(name.replace(/\p{M}/gu, ''))) return null;
  if (SHOP.test(name)) return name.length <= 30 ? name : null;
  const words = name.split(' ');
  if (words.length > 1) name = name.replace(/^(?:(?:นาย(?!น์)|นางสาว|น\.\s?ส\.|นาง(?!ฟ้า))\s*|(?:mr|mrs|ms|miss|dr|khun|ceo|cto|cfo|coo|founder|boss)[.\s]\s*)(?=\S{2})/iu, '');
  else if (/^(?:mr|mrs|ms|miss|dr|ceo|cto|cfo|coo|founder|boss)\.?$/iu.test(name)) return null;
  name = name.replace(/^คุณ\s*(?=[\p{L}])/u, '');
  if (TITLED.test(name)) {
    const [first, second] = name.split(' ');
    const said = second && /^(?:พี่|น้อง|ครู|อาจารย์|หมอ|โค้ช|ป้า|ลุง|เจ๊|เฮีย|ช่าง)$/u.test(first!) ? `${first}${second}` : first!;
    return [...said.replace(/\p{M}/gu, '')].length <= 14 ? said : null;
  }
  const first = name.split(' ')[0]!.replace(/[.&]+$/u, ''), letters = [...first.replace(/\p{M}/gu, '')].length;
  if (letters < 2 || letters > 14 || /[ก-ฮ]/u.test(first) && /[a-z]/iu.test(first)) return null;
  return `คุณ${/^[a-z]/iu.test(first) ? ' ' : ''}${first}`;
}

/** Someone who chose a way of talking gets it; otherwise the way they type, once known; until then polite and warm. */
export function wishTone(person: Pick<WishPerson, 'talkMode' | 'talkLearned'>): WishTone {
  if (isTalkMode(person.talkMode) && person.talkMode !== 'auto') return person.talkMode;
  const learned = readLearned(person.talkLearned), style = learnedStyle(learned);
  if (!style) return 'warm';
  if (style === 'polite') return 'polite';
  return learned.laugh >= 0.2 ? 'playful' : 'casual';
}

/** How it ends, by the way the person talks. */
const ENDING: Readonly<Record<WishTone, string>> = {
  polite: ' คิดหวังสิ่งใดขอให้สมปรารถนาทุกประการครับ',
  warm: ' มีแต่เรื่องดี ๆ เข้ามาตลอดปีนะครับ',
  casual: ' มีความสุขมาก ๆ นะครับ',
  playful: ' เฮง ๆ รวย ๆ ตลอดปีเลยนะครับ',
};

/** The person's own New Year message; `eve`: sent on 31 December for the year about to begin. `year` is said in LINE ("2027"), not
 *  on the card, which shows its own. */
export function newYearWish(person: WishPerson, eve: boolean, year?: string): string {
  const who = wishAddress(person.name), tone = wishTone(person), learned = readLearned(person.talkLearned);
  const text = `สวัสดีปีใหม่${year ? ` ${year} ` : ''}${eve ? 'ล่วงหน้า' : ''}ครับ${who ? ` ${who}` : ''}\nขอให้${eve ? 'ปีหน้า' : 'ปีนี้'}${WISH}${ENDING[tone]}`;
  return learnedStyle(learned) !== null && learned.emoji >= 0.35 && person.talkMode !== 'polite' ? `${text} 🎉` : text;
}
