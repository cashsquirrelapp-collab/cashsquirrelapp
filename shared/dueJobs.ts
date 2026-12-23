// Which jobs need attention today: overdue, due today, or due within the next 2 days. One rule for the LINE 08:00
// reminder (backend/src/services/lineReminders.ts), the app's notifications thread and the briefing (shared/briefing.ts),
// so all three say the same thing. Moved here unchanged from lineReminders.ts (2026-10-25).

import { dueDay } from './deliveryDay.js';

export interface JobRow {
  id: string;
  name: string;
  client: string;
  status: string;
  pending: number;
  paymentStatus?: string;
  dueDate?: string | null;
  payDate: string | null;
  followUpCount?: number;
  lastFollowUpDate?: string;
  /** Still being worked on when false (กำลังทำ); postDate is then the day the work is due to the client (วันส่งงาน). */
  isPosted?: boolean;
  postDate?: string;
  sentBefore?: string | null;
  stageByHand?: boolean;
  parts?: readonly { sent?: boolean }[];
  value?: number;
  installments?: Array<{
    id: string;
    label: string;
    amount: number;
    dueDate: string | null;
    paidAt: string | null;
    status: 'pending' | 'paid';
  }>;
}

// Bangkok is UTC+7 with no DST; a fixed offset is enough to get "today" right locally.
export function todayInBangkok(now = new Date()): string {
  const bangkok = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return bangkok.toISOString().split('T')[0];
}

// How many days until (positive) or since (negative) the job's due date. 0 = due today.
function diffDaysFromToday(target: string, today: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) return Number.NaN;
  const parsed = new Date(target + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== target) return Number.NaN;
  return (parsed.getTime() - Date.parse(today + 'T00:00:00Z')) / 86400000;
}

export interface JobWithDiff extends JobRow {
  diffDays: number;
}

// Overdue jobs, jobs due today, and jobs due within the next 2 days -- catching it a day or two
// early is far more useful than only finding out once it's already overdue.
//
// Trust the recorded `pending` field as-is, same as Dashboard/Summary/Timeline -- don't also gate
// on status behavior or paymentStatus, or a job whose paid flag and pending amount have drifted
// out of sync silently skips the digest instead of surfacing as money still owed.
export function findJobsNeedingAttention(jobs: JobRow[], now = new Date()): JobWithDiff[] {
  const today = todayInBangkok(now);
  return jobs
    .flatMap((j) => {
      if (j.installments?.length) {
        return j.installments.flatMap((row) => {
          if (row.status === 'paid' || row.amount <= 0 || !row.dueDate) return [];
          const diffDays = diffDaysFromToday(row.dueDate, today);
          if (!Number.isFinite(diffDays) || diffDays > 2) return [];
          return [{
            ...j,
            id: `${j.id}:${row.id}`,
            name: `${j.name} • ${row.label}`,
            pending: row.amount,
            dueDate: row.dueDate,
            payDate: row.dueDate,
            diffDays,
          }];
        });
      }
      const targetDateStr = j.dueDate || j.payDate;
      if (j.pending <= 0 || !targetDateStr) return [];

      const diffDays = diffDaysFromToday(targetDateStr, today);
      if (!Number.isFinite(diffDays) || diffDays > 2) return [];
      return [{ ...j, diffDays }];
    })
    .filter((j): j is JobWithDiff => !!j);
}

/** A job still to be delivered, with how many days are left until its delivery date (negative: late). */
export interface DeliveryDue { id: string; name: string; client: string; value: number; postDate: string; diffDays: number }

/** How late a delivery can be and still be reminded: past this the job was most likely delivered and never marked so. */
export const DELIVERY_LATE_DAYS = 7;

/**
 * The work to deliver (owner, 2026-11-15: "แจ้งเตือนเดดไลน์ในการส่งงาน"): jobs still being worked on (isPosted false) whose
 * delivery date is today or up to DELIVERY_LATE_DAYS late; never days ahead (owner, 2026-12-13), nor work that already went out
 * (deliveryDay.ts). The latest delivery first.
 */
export function findDeliveriesDue(jobs: JobRow[], now = new Date()): DeliveryDue[] {
  const today = todayInBangkok(now);
  return jobs
    .flatMap((j) => {
      if (!j.postDate || !dueDay(j)) return [];
      const diffDays = diffDaysFromToday(j.postDate, today);
      // Owner, 2026-12-13: what nobody asked to hear about days ahead is reminded on its deadline ("ให้แจ้งเตือนวันนั้นเลย
      // ก็คือวันที่เป็นเดดไลน์"); a reminder the person set for an earlier day is their own job reminder.
      if (!Number.isFinite(diffDays) || diffDays > 0 || diffDays < -DELIVERY_LATE_DAYS) return [];
      // Its own timed reminder to deliver today (shared/jobReminders.ts, 09:00 by default) says it then: not twice.
      const timed = j as { remindAt?: string | null; remindTime?: string | null; remindKind?: string | null };
      if (diffDays === 0 && timed.remindKind === 'deliver' && timed.remindTime && timed.remindAt?.slice(0, 10) === today) return [];
      return [{ id: j.id, name: j.name, client: j.client, value: Number(j.value) || 0, postDate: j.postDate, diffDays }];
    })
    .sort((a, b) => a.diffDays - b.diffDays || a.name.localeCompare(b.name, 'th'));
}

/** Money reminded without being asked (08:00 LINE and email, phone notifications): due today or late, never days ahead
 *  (owner, 2026-12-13: "อย่าให้แจ้งเตือนก่อนล่วงหน้า ... เปลี่ยนให้ไปตั้งวันที่ต้องชำระ"). Asking เลขา still shows what is coming. */
export function paymentsToRemind<T extends { diffDays: number }>(jobs: T[]): T[] {
  return jobs.filter(job => job.diffDays <= 0);
}
