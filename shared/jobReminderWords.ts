// เลขา's words when a job's reminder time comes (owner, 2026-12-11: "ต้องตอบเป็นธรรมชาติสิ แบบถึงเวลาส่งงานแล้วนะครับ
// อย่าลืมส่งงานนะ"; later the same day: no clock in them, "ไม่ต้องรายงานเวลา"; then short, exactly what was asked). Spoken,
// not "label: value" lines. These words always go out as they are (฿0); backend/src/services/jobReminderWriter.ts may add
// a short joke after them.

import { reminderKindOf } from './jobReminders.js';

export interface ReminderWordsJob { name?: string; remindAt?: string | null; remindTime?: string | null; postDate?: string | null; isPosted?: boolean;
  remindKind?: string | null; remindNote?: string | null; pending?: number }

/** "18:00" → "6 โมงเย็น", "14:10" → "บ่าย 2 โมง 10 นาที", "20:30" → "2 ทุ่มครึ่ง", "01:00" → "ตี 1": the way people say it. */
export function thaiClock(time: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return time;
  let exact: string;
  let stem: string;
  if (hour === 0) exact = stem = 'เที่ยงคืน';
  else if (hour <= 5) exact = stem = `ตี ${hour}`;
  else if (hour <= 11) { exact = `${hour} โมงเช้า`; stem = `${hour} โมง`; }
  else if (hour === 12) exact = stem = 'เที่ยง';
  else if (hour === 13) exact = stem = 'บ่ายโมง';
  else if (hour <= 15) exact = stem = `บ่าย ${hour - 12} โมง`;
  else if (hour <= 18) { exact = `${hour - 12} โมงเย็น`; stem = `${hour - 12} โมง`; }
  else exact = stem = `${hour - 18} ทุ่ม`;
  if (minute === 0) return exact;
  if (minute === 30) return /\d$/.test(stem) ? `${stem} ครึ่ง` : `${stem}ครึ่ง`;
  return `${stem} ${minute} นาที`;
}

/** Days from the reminder day to the delivery date: 0 today, 1 tomorrow, below 0 already late. */
export function daysToDelivery(job: ReminderWordsJob): number | null {
  const day = job.remindAt?.slice(0, 10);
  const post = job.postDate?.slice(0, 10);
  if (!day || !post || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}-\d{2}$/.test(post)) return null;
  return Math.round((Date.parse(`${post}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
}

/** "วันนี้", "พรุ่งนี้", "อีก 3 วัน", "เลยมา 2 วัน": when the job is due, for เลขา's words. */
export function deliveryWords(days: number): string {
  if (days === 0) return 'วันนี้';
  if (days === 1) return 'พรุ่งนี้';
  return days > 1 ? `อีก ${days} วัน` : `เลยมา ${-days} วัน`;
}

const clip = (value: string, max = 80) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

const baht = (amount: number) => `฿${amount.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;

/** The person's words for an 'other' reminder, as said after "อย่าลืม" ("อย่าลืมโทรหาลูกค้า" → "โทรหาลูกค้า",
 *  "ถึงเวลาทิ้งขยะแล้ว" → "ทิ้งขยะ"). */
export function reminderNoteWords(note?: string | null): string {
  return (note ?? '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:ถึงเวลา|อย่าลืม|เตือน(?:ให้)?|ให้)\s*/, '')
    .replace(/\s*(?:แล้ว|ด้วย|นะ|ครับ|ค่ะ|คะ)+$/, '').slice(0, 80);
}

/** Thai runs into Thai with no space; a Latin letter or a digit at the seam gets one ("ส่งงาน Project A ให้ลูกค้า"). */
const LATIN_EDGE = /[A-Za-z0-9]/;
function joinWords(...parts: string[]): string {
  return parts.filter(Boolean).reduce((out, part) => (!out ? part
    : LATIN_EDGE.test(out[out.length - 1]) || LATIN_EDGE.test(part[0]) ? `${out} ${part}` : `${out}${part}`), '');
}

/** The job as said after a verb: "ตัดต่อคลิป" → "งานตัดต่อคลิป"; "งานตัดต่อ", "โปรเจกต์ A" stay as they are. */
export function jobPhrase(name?: string | null): string {
  const said = clip((name ?? '').replace(/\s+/g, ' ').trim(), 60);
  if (!said) return 'งานนี้';
  return /^(?:งาน|โปรเจ[กค]|project|job)/i.test(said) ? said : joinWords('งาน', said);
}

/** The reminder said plainly and short, exactly what it was set for, never the clock (owner, 2026-12-11: "ตั้งเวลาเตือนทิ้งขยะ
 *  ... 1 ทุ่ม มึงก็ต้องตอบมาว่า ... ถึงเวลาทิ้งขยะแล้วนะครับ ... ถึงเวลาส่งงานตัดต่อให้ลูกค้าแล้วนะครับ ... ต้องสั้นๆ อย่ายาว"):
 *  ส่งงาน, ตามเงิน (never ทวง) or the person's own words (shared/jobReminders.ts reminderKindOf). `withAmount` false: the
 *  line เลขา's writer is shown, without the money. */
export function plainReminderLine(job: ReminderWordsJob, withAmount = true): string {
  const kind = reminderKindOf(job);
  if (kind === 'payment') {
    const owed = withAmount && Number(job.pending) > 0 ? ` ยอดค้างรับ ${baht(Number(job.pending))}` : '';
    return `${joinWords('ถึงเวลาตามเงินค่า', jobPhrase(job.name), 'แล้วนะครับ')}${owed}`;
  }
  if (kind === 'other') {
    const said = reminderNoteWords(job.remindNote);
    return joinWords('ถึงเวลา', said || jobPhrase(job.name), 'แล้วนะครับ');
  }
  return joinWords('ถึงเวลาส่ง', jobPhrase(job.name), 'ให้ลูกค้าแล้วนะครับ');
}
