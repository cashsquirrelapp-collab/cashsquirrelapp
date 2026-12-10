// เตือนงานตามวันและเวลา (owner, 2026-12-11, a LINE card for "แจ้งเตือนกูประมาณ 15:30" that showed only the date: "ในการ์ด
// ไม่มีเวลาบอก"). A job's reminder date (remindAt) can carry a time (remindTime, on the quarter hour, Bangkok): at that
// time on that day เลขา sends a LINE message (backend handlers/send-job-reminders.ts). A date alone is still only the
// app's own nudge on รอรับเงิน, as before. Every account has it, counted by the reminders' month (owner, 2026-12-11):
// Free two ("แบบฟรีตั้งเตือนได้แค่ 2 ครั้ง"), Plus twenty ("ไม่เกิน 20 ครั้งหรือเท่าไหร่ดี"), Pro and the trial no limit
// ("โปรก็สามารถตั้งได้ไม่จำกัด").

import type { PlanTier } from './plans.js';

/** Timed reminders a month, by plan (null: no limit). */
export const TIMED_REMINDER_LIMITS: Readonly<Record<PlanTier, number | null>> = { free: 2, plus: 20, pro: null };

export interface TimedReminderJob { id: string; remindAt?: string | null; remindTime?: string | null }

const timed = (job: TimedReminderJob, month: string) => Boolean(job.remindTime) && typeof job.remindAt === 'string' && job.remindAt.startsWith(month);

/** How many timed reminders the account has in this month (YYYY-MM), leaving one job out (the one being changed). */
export function timedReminderCount(jobs: readonly TimedReminderJob[], month: string, exceptJobId?: string): number {
  return jobs.filter(job => job.id !== exceptJobId && timed(job, month)).length;
}

/** The timed reminders a month sends on a plan with a limit: the first ones by date and time, as many as it allows. */
export function sendableReminders(jobs: readonly TimedReminderJob[], month: string, limit: number): Set<string> {
  return new Set(jobs.filter(job => timed(job, month))
    .sort((a, b) => `${a.remindAt} ${a.remindTime} ${a.id}`.localeCompare(`${b.remindAt} ${b.remindTime} ${b.id}`))
    .slice(0, limit).map(job => job.id));
}
