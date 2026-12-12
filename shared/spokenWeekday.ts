// "วันจันทร์" said on a Sunday is tomorrow, not the day after (owner, 2026-12-13, a LINE screenshot: "มีไปออกงานวันจันทร์
// บ่ายสอง" on Sun 13 Dec was set for Tue 15 Dec: "กูบอกว่าวันจันทร์ทำไมมันเตือนให้กูวันอังคาร"). The model counts weekdays
// badly, so the day a message names by its weekday is worked out here, by rules, and wins over the model's.

const NAMES: readonly RegExp[] = [/อาทิตย์/, /จันทร์/, /อังคาร/, /พุธ/, /พฤหัส(?:บดี)?/, /ศุกร์/, /เสาร์/];
// Sunday only as วันอาทิตย์: a bare อาทิตย์ is also "week" (อาทิตย์หน้า = next week).
const WEEKDAY = /(?:วัน)?(จันทร์|อังคาร|พุธ|พฤหัส(?:บดี)?|ศุกร์|เสาร์)(นี้|หน้า|ที่จะถึง)?|วัน(อาทิตย์)(นี้|หน้า|ที่จะถึง)?/gu;
// Another way of naming the day in the same message: then the weekday is not the only clue and nothing is changed.
const OTHER_DAY = /พรุ่งนี้|มะรืน|วันนี้|คืนนี้|เย็นนี้|บ่ายนี้|เช้านี้|วันที่\s*\d|\d{1,2}\s*(?:ม\.?ค|ก\.?พ|มี\.?ค|เม\.?ย|พ\.?ค|มิ\.?ย|ก\.?ค|ส\.?ค|ก\.?ย|ต\.?ค|พ\.?ย|ธ\.?ค)|\d{1,2}\/\d{1,2}|\d{4}-\d{2}-\d{2}|ทุก(?:วัน|สัปดาห์|อาทิตย์)|ที่แล้ว|เมื่อ/;

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The one future day the text names by its weekday ("วันจันทร์", "ศุกร์นี้", "อังคารหน้า"), from today (YYYY-MM-DD,
 *  Bangkok); null when it names none, more than one, or names the day another way too. The same weekday as today means
 *  today with นี้, else a week on; หน้า means the week after this one (weeks run Monday to Sunday). */
export function spokenWeekdayDate(text: string, today: string): string | null {
  const said = text.normalize('NFC');
  if (OTHER_DAY.test(said)) return null;
  const found = [...said.matchAll(WEEKDAY)];
  const days = new Set(found.map(match => NAMES.findIndex(name => name.test(match[1] ?? match[3]))));
  if (days.size !== 1) return null;
  const target = [...days][0];
  const suffix = found.map(match => match[2] ?? match[4]).find(Boolean);
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  let ahead = (target - now + 7) % 7;
  if (ahead === 0 && suffix !== 'นี้') ahead = 7;
  if (suffix === 'หน้า') {
    const toSunday = (7 - now) % 7; // days left in this Monday-to-Sunday week
    if (ahead <= toSunday) ahead += 7;
  }
  return addDays(today, ahead);
}
