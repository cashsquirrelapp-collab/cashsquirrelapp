// Moving things between days on the computer calendar (owner, 2026-12-12: "โยกวันได้" like Notion). What may move and what
// a move changes, kept apart from the page so it can be tested:
//  - an appointment: its day (its LINE reminder moves with it, shared/appointments.ts moveAppointment);
//  - a job not delivered yet: its planned delivery, and its payment due day follows from the credit term as the job form
//    works it out;
//  - a piece of a job (งานย่อย) not delivered yet: its own day, and nothing on the job;
//  - money still to come on a job paid in one go: its due day (a client who asked to pay later).
// Money already received, a delivery that already happened and installment rows stay where they are.

import type { Job } from '../../../../shared/types';
import { dayGiven } from '../../../../shared/deliveryDay';
import { calculatePayDate } from '../../../../shared/calendar';
import { editPart, partsOf } from '../../../../shared/jobParts';
import type { CalendarDayEvent } from './calendarEvents';

/** Whether a job's event can be dragged to another day. */
export function canMoveJobEvent(event: Pick<CalendarDayEvent, 'kind' | 'partId'>, job: Job | undefined): boolean {
  if (!job) return false;
  if (event.partId) return partsOf(job).some(part => part.id === event.partId && !part.sent);
  if (event.kind === 'post') return job.isPosted === false;
  if (event.kind === 'paid') return false;
  return !(job.installments && job.installments.length) && job.paymentStatus !== 'paid';
}

/** What changes on the job when its event is dropped on `date`; null when nothing may or needs to change. */
export function jobMoveFor(event: Pick<CalendarDayEvent, 'kind' | 'date' | 'partId'>, job: Job | undefined, date: string): Partial<Job> | null {
  if (!job || !canMoveJobEvent(event, job) || event.date === date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (event.partId) return { parts: editPart(partsOf(job), event.partId, { date }) };
  if (event.kind === 'post') {
    const patch: Partial<Job> = { postDate: date, ...dayGiven(job) };
    // The due day follows the delivery only while it was the one the credit term gives (not a day typed by hand).
    const auto = job.payDate && job.postDate ? calculatePayDate(job.postDate, job.creditTerm ?? 0, job.excludeHolidays ?? false) : null;
    if (job.payDate && auto === job.payDate && !(job.installments && job.installments.length)) {
      const next = calculatePayDate(date, job.creditTerm ?? 0, job.excludeHolidays ?? false);
      patch.payDate = next;
      patch.dueDate = next;
    }
    // A job with no day at all until now gets its due day with it, as the job form gives one.
    if (!job.postDate && !job.payDate && !(job.installments && job.installments.length)) patch.payDate = patch.dueDate = calculatePayDate(date, job.creditTerm ?? 0, job.excludeHolidays ?? false);
    return patch;
  }
  return { payDate: date, dueDate: date };
}
