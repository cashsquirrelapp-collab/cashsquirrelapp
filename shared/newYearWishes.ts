import { isTalkMode, learnedStyle, readLearned } from './talkStyle.js';

// คำอวยพรปีใหม่รายคน (owner, 2026-12-31: "ทำคำอวยพรปีใหม่แล้วก็ส่งให้กับทุกๆคน ... ให้มันเข้ากับสไตล์ทุกๆคนแล้วก็เรียกชื่อของทุกคนด้วย"):
// the New Year greeting (shared/festivals.ts) by the person's own name, in the way they talk (shared/talkStyle.ts) and with a
// wish for their line of work (the answers in settings.onboarding). Written by rules from words read beforehand, so nothing
// goes out that nobody has seen and it costs nothing. Every one stays a message เลขา sends first: polite (ครับ), คุณ for
// everyone, never 🐿️, no plans or links; one 🎉 only for people who use emoji themselves.

export interface WishPerson {
  /** Picks one of the wordings, so people who know each other rarely get the same one. */
  id: string;
  name?: unknown;
  talkMode?: unknown;
  talkLearned?: unknown;
  /** settings.onboarding as stored. */
  onboarding?: unknown;
}
export type WishTone = 'polite' | 'warm' | 'casual' | 'playful';

const PLAIN = 'งานดี ๆ เข้ามาไม่ขาด ลูกค้าน่ารัก เงินโอนตรงเวลา';
/** What follows "ขอให้ปีหน้า", by occupation, then by kind of work. */
const BY_OCCUPATION: Readonly<Record<string, string>> = {
  content_creator: 'ยอดวิวพุ่ง สปอนเซอร์เข้าไม่ขาด',
  video_graphic: 'ไม่มีไฟล์ชื่อ final_final งานผ่านตั้งแต่ดราฟต์แรก',
  developer_digital: 'ระบบนิ่ง บั๊กน้อย ลูกค้าบรีฟชัดตั้งแต่แรก',
  marketing: 'แคมเปญปังทุกตัว ลูกค้าอนุมัติไว',
  photo_video: 'แสงสวยทุกกอง คิวงานแน่น ลูกค้าเลือกรูปไว',
  teacher_coach: 'ลูกศิษย์น่ารัก คลาสเต็มทุกรอบ',
  trade_owner: 'ขายดีทุกวัน ลูกค้าประจำเพิ่มขึ้นเรื่อย ๆ',
  accounting: 'ตัวเลขลงตัวทุกงบ ปิดเดือนได้ตรงเวลา',
  real_estate: 'เจอลูกค้าที่ใช่ ปิดดีลได้ไว',
  event: 'ทุกงานราบรื่น ฝนไม่ตกวันจัดงาน',
  construction: 'งานเดินตามแผน ลูกค้าจ่ายตรงงวด',
};
const BY_WORK: Readonly<Record<string, string>> = {
  business_owner: 'กิจการโต ทีมแข็งแรง ลูกค้าดี ๆ เข้ามาไม่ขาด',
  accounting_office: BY_OCCUPATION.accounting!,
  employee: 'งานราบรื่น ทีมน่ารัก โบนัสงาม ๆ',
  student: 'เรียนราบรื่น เกรดสวย มีเวลาพักเยอะ ๆ',
};

export function workWish(onboarding: unknown): string {
  const record = onboarding && typeof onboarding === 'object' ? onboarding as { occupations?: unknown; work_type?: unknown } : {};
  const first = Array.isArray(record.occupations) ? record.occupations.find(item => typeof item === 'string' && Object.hasOwn(BY_OCCUPATION, item)) as string | undefined : undefined;
  return (first && BY_OCCUPATION[first]) || (typeof record.work_type === 'string' && Object.hasOwn(BY_WORK, record.work_type) && BY_WORK[record.work_type]) || PLAIN;
}

// Names come from sign-up or from LINE, where people write anything: emoji, fancy letters, a shop's name, a sentence.
const SHOP = /^(?:ร้าน|บริษัท|บจก|หจก|ห้าง|สำนักงาน|โรงเรียน|ทีม|เพจ|กลุ่ม|the\s)|คาเฟ่|สตูดิโอ|สตูดิ|ช็อป|(?:^|\s)(?:studio|shop|cafe|café|store|official|production|media|house|design|co|ltd|team|group|channel)(?:$|[\s.])/iu;
/** Already an address of its own: "คุณพี่ต้น" and "คุณครูแอน" are not said. */
const TITLED = /^(?:พี่|น้อง|ครู(?!ซ)|อาจารย์|หมอ(?!ก)|โค้ช|ป้า|ลุง|เจ๊|เฮีย|ช่าง)/u;
const NOT_A_NAME = /ผู้ใช้|unknown|account|user|test|admin|ทดสอบ|ไม่(?:มี|ระบุ|บอก)|อย่า|กู|มึง|เหี้ย|สัส|ควย|หี|เย็ด|แม่ง|กระรอก|krarok|เลขา|แฟน|โสด/iu;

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
  if (words.length > 1) name = name.replace(/^(?:นาย|นางสาว|น\.\s?ส\.|นาง|mr\.?|mrs\.?|ms\.?|miss)\s*(?=\S{2})/iu, '');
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

interface Say { hello: string; who: string; year: string; work: string; night: boolean }
type Wording = (say: Say) => string;
const WORDS: Readonly<Record<WishTone, readonly Wording[]>> = {
  polite: [
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอให้${year}${work} สุขภาพแข็งแรง และมีวันหยุดให้ได้พักอย่างเต็มที่ ขอบคุณที่ให้เลขาได้ช่วยดูแลงานนะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอขอบคุณที่ไว้ใจให้เลขาช่วยดูแลงานครับ ขอให้${year}${work} และมีแต่เรื่องดี ๆ เข้ามาตลอดปีนะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอให้${year}เป็นปีที่ดี ${work} สุขภาพกายใจแข็งแรง เดินทางไปไหนก็ปลอดภัยนะครับ`,
  ],
  warm: [
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอให้${year}${work} แข็งแรง และได้พักเต็มที่ในวันที่ควรได้พักนะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nที่ผ่านมาเก่งมากแล้วครับ ขอให้${year}${work} แล้วก็มีเรื่องให้ยิ้มได้ทุกวันนะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอให้${year}ใจดีกับเรามากขึ้น ${work} เหนื่อยเมื่อไรก็ได้พักนะครับ`,
  ],
  casual: [
    ({ hello, who, year, work, night }) => `${hello}ครับ${who}\n${night ? 'คืนนี้พักก่อน งานเก็บไว้ปีหน้าค่อยว่ากัน ' : 'วันนี้พักก่อน งานค่อยว่ากันพรุ่งนี้ '}ขอให้${year}${work}นะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nปีที่ผ่านมาลุยมาเยอะเลย ขอให้${year}${work} แล้วก็ได้เที่ยวบ่อย ๆ นะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\n${year}ขอให้${work} ตื่นมาแล้วอยากทำงานทุกวัน หรืออย่างน้อยก็เกือบทุกวันนะครับ`,
  ],
  playful: [
    ({ hello, who, year, work, night }) => `${hello}ครับ${who}\n${night ? 'คืนนี้นับถอยหลังให้สนุก ส่วนเรื่องนับเงินเดี๋ยวปีหน้าเลขานับให้เอง 555 ' : 'เมื่อคืนนับถอยหลังกันไปแล้ว ส่วนเรื่องนับเงินทั้งปีนี้เดี๋ยวเลขานับให้เอง 555 '}ขอให้${year}${work}นะครับ`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอให้${year}${work} ส่วนเรื่องปวดหัวขอให้หลงทาง หาเราไม่เจอเลยนะครับ 555`,
    ({ hello, who, year, work }) => `${hello}ครับ${who}\nขอให้${year}${work} มีข่าวดีดังกว่าเสียงพลุ แล้วก็ได้นอนเต็มอิ่มกว่าปีที่ผ่านมานะครับ 555`,
  ],
};

const pick = (text: string, count: number) => { let sum = 7; for (const char of text) sum = (sum * 31 + char.codePointAt(0)!) % 1_000_003; return sum % count; };

/** The person's own New Year message; `eve`: sent on 31 December for the year about to begin. */
export function newYearWish(person: WishPerson, year: number, eve: boolean): string {
  const who = wishAddress(person.name), tone = wishTone(person), learned = readLearned(person.talkLearned);
  const known = learnedStyle(learned) !== null;
  const say: Say = { hello: eve ? 'สวัสดีปีใหม่ล่วงหน้า' : 'สวัสดีปีใหม่', who: who ? ` ${who}` : '', year: eve ? 'ปีหน้า' : 'ปีนี้', work: workWish(person.onboarding), night: eve };
  const words = WORDS[tone];
  // Someone who writes in short lines gets a short one.
  const text = known && learned.short >= 0.6 && tone !== 'playful' ? `${say.hello}ครับ${say.who}\nขอให้${say.year}${say.work}นะครับ` : words[pick(`${person.id}:${year}`, words.length)]!(say);
  return known && learned.emoji >= 0.35 && person.talkMode !== 'polite' ? `${text} 🎉` : text;
}
