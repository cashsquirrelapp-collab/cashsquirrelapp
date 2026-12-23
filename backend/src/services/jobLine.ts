import { addDays, parseThaiDate } from './lineJobQuestions.js';
import { COMPANY, splitClientWork } from './lineDocumentDraft.js';

// The day a job is to be sent, as people type it with the job (owner, 2026-12-23, two LINE messages: "รับงานถ่ายเมนูคาเฟ่ 6,000 ส่ง
// 8 ม.ค." was saved at ฿8, and five jobs on five lines, each with its ส่ง day, were saved as expenses). "ส่ง" with a day right
// after it is a day still to come, never the amount and never the day the record happened. Shared by one job typed alone
// (lineQuickDraft.ts) and by a list of them (ai/batchEntries.ts). What is not plain here is left to เลขา, who reads it as a person would.

const MONTH = '(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม|(?:ม\\.?ค|ก\\.?พ|มี\\.?ค|เม\\.?ย|พ\\.?ค|มิ\\.?ย|ก\\.?ค|ส\\.?ค|ก\\.?ย|ต\\.?ค|พ\\.?ย|ธ\\.?ค)(?![ก-๛])\\.?)';
const WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส(?:บดี)?', 'ศุกร์', 'เสาร์'];
const ANY_WEEKDAY = `(?:${WEEKDAYS.join('|')})`;
const DAY = [
  '\\d{4}-\\d{2}-\\d{2}',
  `(?:วันที่\\s*)?\\d{1,2}\\s*${MONTH}(?:\\s*(?:25|20)\\d{2}(?!\\d))?`,
  '(?:วันที่\\s*)?\\d{1,2}\\/\\d{1,2}(?:\\/(?:\\d{4}|\\d{2}))?(?!\\d)',
  'วันที่\\s*\\d{1,2}(?!\\d)(?:\\s*เดือน(?:หน้า|นี้))?',
  '(?:วันนี้|พรุ่งนี้|มะรืน(?:นี้)?)',
  'อีก\\s*\\d{1,3}\\s*(?:วัน|สัปดาห์|อาทิตย์|เดือน)',
  '(?:สิ้น|ปลาย|ต้น)เดือน(?:หน้า|นี้)?',
  `(?:วัน)?${ANY_WEEKDAY}(?:\\s*(?:นี้|หน้า|ที่จะถึง(?:นี้)?))?(?![ก-๛])`,
].join('|');
const LEAD = '(?:กำหนดส่ง(?:งาน|มอบ(?:งาน)?)?|(?:นัด|ต้อง|จะ)ส่ง(?:งาน)?|ส่งมอบ(?:งาน)?|ส่งงาน|(?<!ค่า|ค่าจัด|จัด|ขน|รับ|ไป|นำ|เลื่อน)ส่ง|เดดไลน์|เดตไลน์|deadline)';
const DELIVER = new RegExp(`${LEAD}\\s*(?:คือ|[:：]|ภายใน|ก่อน|ไม่เกิน)?\\s*(${DAY})`, 'iu');

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
const nextMonth = (day: string): string | null => {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};

/** The day still to come that these words name; null when they could mean another ("อาทิตย์หน้า", a day already past). */
function comingDay(words: string, today: string): string | null {
  const text = words.replace(/\s+/g, ' ').trim();
  const weekday = new RegExp(`^(วัน)?(${WEEKDAYS.join('|')})\\s*(นี้|หน้า|ที่จะถึง(?:นี้)?)?$`, 'u').exec(text);
  if (weekday) {
    // "อาทิตย์นี้", "อาทิตย์หน้า" without วัน is a week, not a Sunday.
    if (weekday[2] === 'อาทิตย์' && !weekday[1]) return null;
    const index = WEEKDAYS.findIndex(name => new RegExp(`^${name}$`, 'u').test(weekday[2]));
    const now = new Date(`${today}T00:00:00Z`).getUTCDay();
    const ahead = (index - now + 7) % 7;
    // "ศุกร์" said on a Friday: today or the next one.
    if (!ahead) return null;
    if (weekday[3] !== 'หน้า') return addDays(today, ahead);
    // "ศุกร์หน้า" is the one of next week while this week's (Monday to Sunday) is still to come; past it, people mean either.
    const left = (7 - now) % 7;
    return ahead <= left ? addDays(today, ahead + 7) : null;
  }
  const inMonth = /^วันที่\s*(\d{1,2})(?:\s*เดือน(หน้า|นี้))?$/u.exec(text);
  if (inMonth) {
    const day = parseThaiDate(inMonth[1], today);
    if (!day) return null;
    if (inMonth[2] === 'หน้า') return nextMonth(day);
    return day >= today ? day : inMonth[2] ? null : nextMonth(day);
  }
  if (/^ต้นเดือน(?:นี้)?$/u.test(text)) return null;
  const day = parseThaiDate(text, today);
  if (!day) return null;
  if (day >= today) return day;
  // "8 ม.ค." typed in December is next January; "8 ธ.ค." typed on the 23rd may be work already sent.
  const yearSaid = /\d{4}-|(?:25|20)\d{2}$|\/\d{2,4}$/u.test(text) && !/^(?:วันที่\s*)?\d{1,2}\/\d{1,2}$/u.test(text);
  if (yearSaid || dayNumber(today) - dayNumber(day) < 180) return null;
  return parseThaiDate(`${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}/${Number(day.slice(0, 4)) + 1}`, today);
}

/** "ส่ง 8 ม.ค.", "กำหนดส่งวันที่ 14", "ส่งงานศุกร์นี้": the day, and the words without it. `day` null: said, but not plainly one day. */
export function takeDelivery(text: string, today: string): { day: string | null; rest: string } | null {
  const said = DELIVER.exec(text);
  if (!said) return null;
  const rest = `${text.slice(0, said.index)} ${text.slice(said.index + said[0].length)}`.replace(/\s+/g, ' ').trim();
  return { day: comingDay(said[1], today), rest };
}

const NAMES_A_DAY = new RegExp(`\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s*${MONTH}|(?<!\\d)\\d{1,2}\\/\\d{1,2}(?!\\d)|วัน${ANY_WEEKDAY}|(?:^|\\s|ส่ง)${ANY_WEEKDAY}(?:\\s*(?:นี้|หน้า))?(?=\\s|$)|(?:สิ้น|ปลาย|ต้น)เดือน|ส่ง(?:งาน)?\\s*\\d`, 'u');
/** The words still name a day, or a number right after ส่ง: what it is for is not for a rule to say. */
export const namesADay = (text: string) => NAMES_A_DAY.test(text);
/** "14:00", "บ่ายสอง", "10 โมง": a time, which goes with the reminder. */
export const namesATime = (text: string) => /(?<![\d,.])\d{1,2}[:.]\d{2}(?!\d)\s*(?:น\.?|am|pm)|(?<![\d,.])\d{1,2}:\d{2}(?!\d)|โมง|ทุ่ม|ตี\s*\d|บ่าย(?:นี้|\s*\d|สอง|สาม|สี่)|เที่ยง/iu.test(text);

/** Everyday words that begin work someone is paid for; not "ถ่ายเอกสาร" or a wedding one goes to. */
const WORK_START = /^(?:(?:ถ่าย(?!เอกสาร|รูปติดบัตร|พาสปอร์ต)|ตัดต่อ|ออกแบบ|รีวิว|เขียน|แปล|สอน|ไลฟ์|โพสต์|พากย์|ลงเสียง|วาด|ดูแลเพจ|พิธีกร)|ทำ\s*(?:คลิป|วิดีโอ|วีดีโอ|โลโก้|เว็บ|กราฟิก|คอนเทนต์|แบนเนอร์|โปสเตอร์|พรีเซนต์|สไลด์|อาร์ตเวิร์ก|เพลง)|งาน(?!แต่ง|ศพ|บุญ|บวช|วันเกิด|เลี้ยง|เดือน|ที่|ทั้งหมด|ค้าง|รอ|ล่าสุด|วันนี้|นี้|ของ|ใน|เก่า|สรุป))/u;
export const startsAsWork = (text: string) => WORK_START.test(text);
/** A line above a list that says the lines under it are jobs: "งานใหม่ 5 งาน", "รับงานมาครับ", "ฝากลงงานหน่อย". */
export const headsJobs = (text: string) => /งาน|โปรเจ็?ก|โปรเจค/u.test(text) && !/จ่าย|ค่าใช้|รายรับ|รายได้|ซื้อ|งาน(?:แต่ง|ศพ|บุญ|บวช|เลี้ยง)/u.test(text);

/** The kind of work its own words say plainly, as เลขา would write it; anything else is left unsaid. */
export function workTypeOf(name: string): string | undefined {
  if (/^ตัดต่อ/u.test(name)) return 'ตัดต่อวิดีโอ';
  if (/^ถ่าย(?:ทำ)?\s*(?:วิดีโอ|วีดีโอ|คลิป|หนัง|โฆษณา)/u.test(name)) return 'ถ่ายวิดีโอ';
  if (/^(?:ถ่าย(?!เอกสาร|ทอด|ทำ)|รูป|ภาพถ่าย|อัลบั้ม(?!\s*เพลง))/u.test(name)) return 'ถ่ายภาพ';
  if (/^(?:ออกแบบ|ทำ)?\s*(?:โลโก้|กราฟิก|แบนเนอร์|โปสเตอร์)/u.test(name)) return 'ออกแบบกราฟิก';
  return undefined;
}

/** A brand said after the work ("ถ่ายสินค้าสบู่ แบรนด์สบู่ละมุน"): who it is for. */
const BRAND = /^(\S.*?)\s+(แบรนด์(?!ดิ้ง)\S.*)$/u;
const FOR_WHOM = /(?:^|\s)ให้\s*(?!คำ|บริการ|เช่า|ยืม|ความ|ข้อมูล|การ|หน่อย|ด้วย|เสร็จ|ทัน|ครบ)(?:ลูกค้า\s*(?:ชื่อ|คือ)?\s*)?([^\d฿]+?)(?=\s*(?:฿|\d|เครดิต|หัก|มัดจำ|ยอด|ราคา|มูลค่า|ค่าจ้าง)|\s+(?:งาน|ค่า)|$)/u;
/**
 * The job and who it is for. `said` is the line before its amount was taken out, so a client of several words ends where the
 * amount begins ("ให้ Cafe De Flore 6,000"); `rest` is what is left of it for the job's name.
 */
export function jobWords(said: string, rest: string): { name: string; client: string } {
  const whom = FOR_WHOM.exec(said);
  const client = whom?.[1].trim() ?? '';
  if (client && rest.includes(client)) {
    const name = rest.replace(new RegExp(`(?:^|\\s)ให้\\s*(?:ลูกค้า\\s*(?:ชื่อ|คือ)?\\s*)?${client.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u'), ' ').replace(/\s+/g, ' ').trim();
    if (name) return { name, client };
  }
  if (/ให้|ลูกค้า|สำหรับ/u.test(rest) || rest.split(' ').slice(1).some(word => COMPANY.test(word))) {
    const split = splitClientWork(rest);
    if (split.work) return { name: split.work, client: split.client };
  }
  const brand = BRAND.exec(rest);
  if (brand) return { name: brand[1], client: brand[2] };
  return { name: rest, client: '' };
}
