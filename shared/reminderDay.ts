import { spokenWeekdayDate } from './spokenWeekday.js';

// "เตือนงาน 12 คลิป วันที่ 15 ธ.ค." gives a day to be reminded on, not a day the work is due (owner, 2026-12-23: "กูแค่ตั้งเตือนไว้ 15 ธันวาเฉยๆ
// มึงก็คิดว่าอันนี้แล้วเหรอเลยกำหนดเหรอ"). The model is told so (prompt.ts); this catches the plain case it still writes as the delivery day.

const REMIND = /เตือน|remind/i;
/** Any word of sending or a deadline: then the day may well be the delivery's, and the model's reading stands. */
const DUE = /ส่ง|กำหนด|เดดไลน์|เดตไลน์|ดิว|ภายใน|ให้เสร็จ|ให้ทัน|deadline|\bdue\b|deliver|submit/i;
const MONTHS = ['ม\\.?ค|มกรา', 'ก\\.?พ|กุมภา', 'มี\\.?ค|มีนา', 'เม\\.?ย|เมษา', 'พ\\.?ค|พฤษภา', 'มิ\\.?ย|มิถุนา', 'ก\\.?ค|กรกฎา', 'ส\\.?ค|สิงหา', 'ก\\.?ย|กันยา', 'ต\\.?ค|ตุลา', 'พ\\.?ย|พฤศจิกา', 'ธ\\.?ค|ธันวา'];
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Whether the message itself names `day` and only as the day to be reminded on. */
export function onlyRemindsOn(text: string, day: string, today: string): boolean {
  const said = text.normalize('NFC');
  if (!REMIND.test(said) || DUE.test(said) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = Number(day.slice(8)), month = MONTHS[Number(day.slice(5, 7)) - 1];
  return new RegExp(`วันที่\\s*0?${date}(?!\\d)|(?<!\\d)0?${date}\\s*(?:${month}|/\\s*0?${Number(day.slice(5, 7))}(?!\\d))`).test(said)
    || (/พรุ่งนี้/.test(said) && day === addDays(today, 1)) || (/มะรืน/.test(said) && day === addDays(today, 2)) || (/วันนี้/.test(said) && day === today)
    || spokenWeekdayDate(said, today) === day;
}
