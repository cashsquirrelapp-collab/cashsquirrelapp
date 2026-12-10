// เวลาเตือนส่งงาน (owner, 2026-12-11: "อยากปรับได้อิสระโดยที่ไม่จำเป็นต้องแจ้ง 8 โมงเช้า แต่การ์ดใบอื่นๆ ... เป็น 8 โมงเช้า
// ก็ได้" and "สามารถบอกน้องใน LINE หรือจะปรับเวลาเองก็ได้"): the work due to clients is told at the time the person chose,
// on the quarter hour, Bangkok time; money due and เลขา's notes stay with the 08:00 reminder. Unset, or 08:00, is the
// 08:00 reminder as before. Shared by Settings, LINE, เลขา and the scheduled jobs so all agree.

export const MORNING_TIME = '08:00';
export const DELIVERY_TIME_PATTERN = /^([01]\d|2[0-3]):(00|15|30|45)$/;
const DAY = 24 * 60;

const pad = (value: number) => String(value).padStart(2, '0');
/** Minutes after midnight as HH:MM (wrapping round the day). */
export function clock(minutes: number): string {
  const inDay = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
}

/** Every time that can be chosen: the 96 quarter hours of the day. */
export const DELIVERY_TIMES: readonly string[] = Array.from({ length: DAY / 15 }, (_, index) => clock(index * 15));

/** The time the person chose, or 08:00 when they never chose one (or what is saved is not a quarter hour). */
export function deliveryTime(settings: { deliveryReminderTime?: unknown } | null | undefined): string {
  const time = settings?.deliveryReminderTime;
  return typeof time === 'string' && DELIVERY_TIME_PATTERN.test(time) ? time : MORNING_TIME;
}

/** The work due goes with the 08:00 reminder (the person never moved it, or chose 08:00). */
export function deliveryAtMorning(settings: { deliveryReminderTime?: unknown } | null | undefined): boolean {
  return deliveryTime(settings) === MORNING_TIME;
}

/** Minutes after midnight in Bangkok (UTC+7 all year). */
export function bangkokMinutes(now: Date): number {
  return (now.getUTCHours() * 60 + now.getUTCMinutes() + 7 * 60) % DAY;
}

/**
 * The chosen times a run at `now` sends for: this quarter hour and the three before it, so a run that starts late or has
 * more people than one run can send to is caught up by the next ones within the hour. Never before midnight (the day the
 * reminders are about has changed by then).
 */
export function dueWindow(now: Date): { from: string; to: string } {
  const quarter = Math.floor(bangkokMinutes(now) / 15) * 15;
  return { from: clock(Math.max(0, quarter - 45)), to: clock(quarter) };
}

export function inWindow(time: string, window: { from: string; to: string }): boolean {
  return time >= window.from && time <= window.to;
}

/** How a time is written to people: "19:00 น.". */
export const timeLabel = (time: string) => `${time} น.`;

const THAI_DIGITS = /[๐-๙]/g;
// Longest first, so สิบเอ็ด is not read as สิบ and a stray เอ็ด.
const NUMBER_WORDS: [RegExp, string][] = [
  [/สิบเอ็ด/g, '11'], [/สิบสอง/g, '12'], [/สิบ/g, '10'], [/หนึ่ง/g, '1'], [/สอง/g, '2'], [/สาม/g, '3'], [/สี่/g, '4'],
  [/ห้า/g, '5'], [/หก/g, '6'], [/เจ็ด/g, '7'], [/แปด/g, '8'], [/เก้า/g, '9'],
];

/** Rounded to the nearest quarter hour, as the reminders run. */
const quarter = (hour: number, minute: number) => clock(Math.round((hour * 60 + minute) / 15) * 15);

/**
 * A time of day in a message, as people write it in Thai or as digits: "19:00", "19.30 น.", "7 โมงเช้า", "บ่ายสาม",
 * "หกโมงเย็น", "1 ทุ่ม", "สองทุ่มครึ่ง", "ตี 5", "เที่ยง", "7pm". Rounded to the nearest quarter hour; null when the
 * message has no time in it. A plain "N โมง" is the morning from 6 to 11 and the afternoon from 1 to 5.
 */
export function parseThaiClock(input: string): string | null {
  let text = input.normalize('NFC').toLowerCase().replace(THAI_DIGITS, digit => String(digit.charCodeAt(0) - 0x0e50));
  for (const [word, digits] of NUMBER_WORDS) text = text.replace(word, digits);
  const half = /ครึ่ง/.test(text) ? 30 : 0;

  for (const match of text.matchAll(/(\d{1,2})\s*[:.]\s*(\d{2})(?!\d)\s*(am|pm|a\.m\.|p\.m\.)?/g)) {
    let hour = Number(match[1]);
    const minute = Number(match[2]), meridiem = match[3]?.[0];
    if (hour > 23 || minute > 59) continue;
    if ((meridiem === 'p' || /บ่าย|เย็น|ทุ่ม/.test(text.slice(Math.max(0, (match.index ?? 0) - 6), match.index))) && hour < 12) hour += 12;
    if (meridiem === 'a' && hour === 12) hour = 0;
    return quarter(hour, minute);
  }
  if (/เที่ยงคืน/.test(text)) return quarter(0, half);
  if (/เที่ยง/.test(text)) return quarter(12, half);
  let found = /บ่าย\s*(\d{1,2})?\s*(โมง)?/.exec(text);
  if (found && (found[1] || found[2])) {
    const hour = Number(found[1] || 1);
    if (hour >= 1 && hour <= 6) return quarter(12 + hour, half);
  }
  found = /(\d{1,2})\s*โมง\s*เย็น/.exec(text);
  if (found && Number(found[1]) >= 1 && Number(found[1]) <= 6) return quarter(12 + Number(found[1]), half);
  found = /(\d{1,2})\s*ทุ่ม/.exec(text);
  if (found && Number(found[1]) >= 1 && Number(found[1]) <= 6) return quarter(18 + Number(found[1]), half);
  found = /ตี\s*(\d{1,2})(?!\d)/.exec(text);
  if (found && Number(found[1]) >= 1 && Number(found[1]) <= 5) return quarter(Number(found[1]), half);
  found = /(\d{1,2})\s*โมง\s*เช้า/.exec(text);
  if (found && Number(found[1]) >= 1 && Number(found[1]) <= 12) return quarter(Number(found[1]), half);
  found = /(\d{1,2})\s*โมง/.exec(text);
  if (found) {
    const hour = Number(found[1]);
    if (hour >= 1 && hour <= 5) return quarter(12 + hour, half);
    if (hour >= 6 && hour <= 12) return quarter(hour, half);
  }
  found = /(\d{1,2})\s*นาฬิกา/.exec(text);
  if (found && Number(found[1]) <= 23) return quarter(Number(found[1]), half);
  found = /(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)/.exec(text);
  if (found && Number(found[1]) >= 1 && Number(found[1]) <= 12) {
    const hour = Number(found[1]) % 12 + (found[2][0] === 'p' ? 12 : 0);
    return quarter(hour, half);
  }
  found = /(?:ตอน|เวลา|เป็น)\s*(\d{1,2})(?![\d:.])/.exec(text);
  if (found && Number(found[1]) <= 23) return quarter(Number(found[1]), half);
  return null;
}
