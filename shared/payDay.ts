import { calculatePayDate } from './calendar.js';
import type { Job } from './types.js';

/**
 * The day a job's money is due, or null when nobody has said one. A job saved in a word is sent the day it is typed (owner,
 * 2026-12-24) and its money has no day yet: the day it was sent is not a day the client agreed to pay, so it never makes the
 * job late. Work not sent yet, and one paid in instalments, keep their delivery day as before.
 */
export function payDayOf(job: Pick<Job, 'payDate' | 'postDate'> & Partial<Pick<Job, 'dueDate' | 'isPosted' | 'creditTerm' | 'excludeHolidays' | 'installments'>>): string | null {
  const set = job.payDate || job.dueDate;
  if (set) return set;
  if (job.isPosted === false || job.installments?.length) return job.postDate || null;
  return (job.creditTerm ?? 0) > 0 ? calculatePayDate(job.postDate, job.creditTerm!, job.excludeHolidays ?? false) || null : null;
}
