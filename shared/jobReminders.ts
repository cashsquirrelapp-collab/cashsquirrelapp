// เตือนงานตามวันและเวลา (owner, 2026-12-11, a LINE card for "แจ้งเตือนกูประมาณ 15:30" that showed only the date: "ในการ์ด
// ไม่มีเวลาบอก"). A job's reminder date (remindAt) can carry a time (remindTime, any minute, Bangkok; "แจ้งเตือน 2:10"): at that
// time on that day เลขา sends a LINE message (backend handlers/send-job-reminders.ts). A date alone is still only the
// app's own nudge on รอรับเงิน, as before. Every account has it, counted by the reminders' month (owner, 2026-12-11):
// Free two ("แบบฟรีตั้งเตือนได้แค่ 2 ครั้ง"; five from the same evening: "ฟรีจำกัดแค่ 5 ครั้ง"), Plus twenty ("ไม่เกิน 20 ครั้งหรือเท่าไหร่ดี"), Pro and the trial no limit
// ("โปรก็สามารถตั้งได้ไม่จำกัด").

import { PLAN_LIMITS, type PlanTier } from './plans.js';
import { bangkokMinutes, clock } from './deliveryTime.js';

/** 'HH:MM', any minute of the day. */
export const REMIND_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The reminder times a run sends: this minute and the 45 before it (a busy minute's are sent by the next), never before
 *  00:00. Bangkok. */
export function minuteWindow(now: Date): { from: string; to: string } {
  const minute = bangkokMinutes(now);
  return { from: clock(Math.max(0, minute - 45)), to: clock(minute) };
}

/** Timed reminders a month, by plan (null: no limit): shared/plans.ts, so the plan cards say the same. */
export const TIMED_REMINDER_LIMITS: Readonly<Record<PlanTier, number | null>> = {
  free: PLAN_LIMITS.free.timedRemindersPerMonth, plus: PLAN_LIMITS.plus.timedRemindersPerMonth, pro: PLAN_LIMITS.pro.timedRemindersPerMonth,
};

/** How many timed reminders are left in the month: what the others use, and this one once it has a day and a time there. */
export function remindersLeft(limit: number, usedByOthers: number, thisOneCounts: boolean): number {
  return Math.max(0, limit - usedByOthers - (thisOneCounts ? 1 : 0));
}

export interface TimedReminderJob { id: string; remindAt?: string | null; remindTime?: string | null }

/** What the reminder is about (owner, 2026-12-11: "ตั้งได้ว่าจะเตือนให้ส่งงาน หรือ…", three to choose from): sending the work,
 *  the client's payment, or something else in the person's own words (remindNote). */
/** A new job with a delivery day is reminded that day at this time without being asked (owner, 2026-12-13: "เวลาที่กูยืนยันงาน
 *  ไปสักงานหนึ่ง มึงควรแจ้งกูไปเบสิกเลย ... ถ้าไม่ตั้งก็เตือนในวันที่ต้องส่งงานจริงๆ เป็นเวลา 9 โมง"); the person can move it by
 *  telling เลขา or from the reminder card. */
export const DELIVERY_REMIND_TIME = '09:00';
export const REMINDER_KINDS = ['deliver', 'payment', 'other'] as const;
export type ReminderKind = typeof REMINDER_KINDS[number];
export const REMIND_NOTE_MAX = 80;
export interface ReminderKindJob { remindKind?: string | null; isPosted?: boolean; pending?: number }

/** The kind chosen, or for a reminder set before there was a choice: the work while it is not delivered, then its money. */
export function reminderKindOf(job: ReminderKindJob): ReminderKind {
  if ((REMINDER_KINDS as readonly string[]).includes(String(job.remindKind))) return job.remindKind as ReminderKind;
  if (job.isPosted === false) return 'deliver';
  return Number(job.pending) > 0 ? 'payment' : 'other';
}

/** "ส่งงาน", "ลูกค้าชำระเงิน", or the person's own words: what the card and the form call it. */
export function reminderKindWords(kind: ReminderKind, note?: string | null): string {
  if (kind === 'deliver') return 'ส่งงาน';
  if (kind === 'payment') return 'ลูกค้าชำระเงิน';
  return note?.trim() || 'เรื่องอื่น';
}

const timed = (job: TimedReminderJob, month: string) => Boolean(job.remindTime) && typeof job.remindAt === 'string' && job.remindAt.startsWith(month);

/** How many timed reminders the account has in this month (YYYY-MM), leaving one job out (the one being changed). */
export function timedReminderCount(jobs: readonly TimedReminderJob[], month: string, exceptJobId?: string): number {
  // The times of an appointment that repeats are `apt-…@day`: leaving the appointment out leaves them all out.
  return jobs.filter(job => job.id !== exceptJobId && !(exceptJobId && job.id.startsWith(`${exceptJobId}@`)) && timed(job, month)).length;
}

/** The timed reminders a month sends on a plan with a limit: the first ones by date and time, as many as it allows. */
export function sendableReminders(jobs: readonly TimedReminderJob[], month: string, limit: number): Set<string> {
  return new Set(jobs.filter(job => timed(job, month))
    .sort((a, b) => `${a.remindAt} ${a.remindTime} ${a.id}`.localeCompare(`${b.remindAt} ${b.remindTime} ${b.id}`))
    .slice(0, limit).map(job => job.id));
}
