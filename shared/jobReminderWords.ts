// เลขา's words when a job's reminder time comes (owner, 2026-12-11: "ต้องตอบเป็นธรรมชาติสิ แบบถึงเวลาส่งงานแล้วนะครับ
// อย่าลืมส่งงานนะ"; later the same day: no clock in them, "ไม่ต้องรายงานเวลา"). Spoken, not "label: value" lines. These are the
// words without a model (฿0); backend/src/services/jobReminderWriter.ts has เลขา write them with a joke that fits the job,
// and falls back to these.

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

/** The person's words for an 'other' reminder, as said after "อย่าลืม" ("อย่าลืมโทรหาลูกค้า" → "โทรหาลูกค้า"). */
export function reminderNoteWords(note?: string | null): string {
  return (note ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:อย่าลืม|เตือน(?:ให้)?|ให้)\s*/, '').replace(/\s*(?:ด้วย|นะ|ครับ|ค่ะ)+$/, '').slice(0, 80);
}

/** The reminder said plainly, without the clock (owner, 2026-12-11: "ไม่ต้องรายงานเวลา ... ตั้ง 4:06 ก็แค่แจ้งเตือน ณ 4:06 ว่า
 *  ถึงเวลาที่จะต้องส่งงานลูกค้าแล้วนะครับ หรือถึงเวลาที่จะต้องชำระ หรือไปทำอะไรแล้วนะครับ"): ถึงเวลา… what it is about
 *  (shared/jobReminders.ts reminderKindOf). */
export function plainReminderLine(job: ReminderWordsJob): string {
  const name = `“${clip(job.name?.trim() || 'งานนี้')}”`;
  const kind = reminderKindOf(job);
  if (kind === 'payment') {
    const owed = Number(job.pending) > 0 ? ` ยอดค้างรับ ${baht(Number(job.pending))}` : '';
    return `ถึงเวลาที่ลูกค้าต้องชำระค่างาน ${name} แล้วนะครับ${owed}`;
  }
  if (kind === 'other') {
    const said = reminderNoteWords(job.remindNote);
    return said ? `ถึงเวลา${said}แล้วนะครับ (งาน ${name})` : `ถึงเวลาที่ให้เตือนงาน ${name} แล้วนะครับ`;
  }
  return `ถึงเวลาส่งงาน ${name} ให้ลูกค้าแล้วนะครับ`;
}
