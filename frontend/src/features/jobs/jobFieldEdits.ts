import type { Job } from '../../../../shared/types';
import { dayGiven, deliveryDayOf } from '../../../../shared/deliveryDay';
import { calculatePayDate } from '../../../../shared/calendar';
import { daysBetween } from '../../../../shared/filingCalendar';
import { extrasTotal } from '../../../../shared/jobExtras';
import { isValidWhtRate, jobNetReceivable, roundMoney, whtAmountFor } from '../../../../shared/wht';
import { leftToReceive, paymentOf } from '../calendar/boardData';

// One field of a job changed on the job's own page (owner, 2026-12-18: "เผื่อกูอยากแก้ยอด วันที่ส่ง แจ้งเตือน ให้กูสามารถกดแก้ได้
// ตรงในหน้านั้นเลย ทุกตรง"). Each gives what is saved, by the same sums the job form does (JobFormDrawer submit), so a job
// changed here and one changed in the form end up the same. Pure, so the money can be tested without a page.

export type MoneyProblem = 'value' | 'rate' | 'received' | 'installments' | 'extras';
export type MoneyEdit = { patch: Partial<Job>; problem?: undefined } | { problem: MoneyProblem; patch?: undefined };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const dayKey = (value: string | null | undefined): string => (DAY.test((value || '').slice(0, 10)) ? value!.slice(0, 10) : '');
/** The days a client has from the delivery to the day picked, within what a job can hold. */
const termBetween = (from: string, to: string) => Math.min(3650, Math.max(0, daysBetween(from, to)));
export const hasInstallments = (job: Pick<Job, 'installments'>): boolean => Boolean(job.installments?.length);

/** The job's value or its withholding rate. What is already received stays; a job paid in full stays paid in full. */
export function moneyEdit(job: Job, change: { value?: number; whtRate?: number }): MoneyEdit {
  const value = change.value ?? (job.value || 0), rate = change.whtRate ?? (job.whtRate || 0);
  if (!Number.isFinite(value) || value <= 0) return { problem: 'value' };
  if (!isValidWhtRate(rate)) return { problem: 'rate' };
  // The whole price holds the lines of คิดเงินเพิ่ม: it cannot be less than they are.
  if (change.value !== undefined && value < extrasTotal(job)) return { problem: 'extras' };
  // The instalments add up to the old amount: they are changed together, in the form.
  if (hasInstallments(job)) return { problem: 'installments' };
  const whtAmount = whtAmountFor(value, rate), net = roundMoney(value - whtAmount);
  const paid = paymentOf(job) === 'paid';
  if ((paid ? job.depositAmount || 0 : job.received || 0) > net) return { problem: 'received' };
  const received = paid ? net : job.received || 0;
  const paymentStatus = net > 0 && received >= net ? 'paid' : received > 0 ? 'partial' : 'unpaid';
  return { patch: {
    value, whtRate: rate, whtAmount, received, pending: Math.max(0, roundMoney(net - received)),
    // Only when the flag would disagree: a change of it is news (a LINE message).
    ...(job.paymentStatus && job.paymentStatus !== paymentStatus ? { paymentStatus } : {}),
  } };
}

/** The delivery day, or '' for none while the work is in progress. The due day follows it unless it was picked by hand. */
export function deliveryEdit(job: Job, date: string): Partial<Job> | null {
  const before = dayKey(job.postDate);
  if (date === deliveryDayOf(job) || (date ? !DAY.test(date) : job.isPosted !== false)) return null;
  const patch: Partial<Job> = { postDate: date, ...dayGiven(job) };
  if (hasInstallments(job) || paymentOf(job) === 'paid') return patch;
  const term = job.creditTerm ?? 0, due = dayKey(job.payDate);
  // Sent, with no pay day said (shared/payDay.ts): the day it was sent is put right, and the money still has none.
  if (!due && !term && before && job.isPosted !== false) return patch;
  if (!due || due === calculatePayDate(before, term, job.excludeHolidays ?? false)) {
    patch.payDate = patch.dueDate = calculatePayDate(date, term, job.excludeHolidays ?? false);
  } else if (date) {
    patch.creditTerm = termBetween(date, due);
    patch.excludeHolidays = false;
  }
  return patch;
}

/** The day the money is due, picked by hand: its credit term is then the days since the delivery. */
export function dueEdit(job: Job, date: string): Partial<Job> | null {
  if (!DAY.test(date) || date === dayKey(job.payDate) || hasInstallments(job) || paymentOf(job) === 'paid') return null;
  const post = dayKey(job.postDate);
  return { payDate: date, dueDate: date, ...(post ? { creditTerm: termBetween(post, date), excludeHolidays: false } : {}) };
}

/** The day the money arrived, on a job paid in full. */
export function paidDayEdit(job: Job, date: string): Partial<Job> | null {
  return DAY.test(date) && date !== dayKey(job.payDate) && !hasInstallments(job) && paymentOf(job) === 'paid' ? { payDate: date } : null;
}

/** All its money in on that day, the payment dialog's own fields; whether the work is delivered stays (owner, 2026-12-19: "ถึงจะรับเงินแล้ว บางอันก็ยังทำไม่เสร็จ"). */
export function paidEdit(job: Job, date: string): Partial<Job> | null {
  if (hasInstallments(job) || paymentOf(job) === 'paid') return null;
  return { status: 'done', paymentStatus: 'paid', received: jobNetReceivable(job), pending: 0, payDate: date, ...(job.isPosted === false ? { stageByHand: true } : {}) };
}

/** Money recorded by mistake taken back: nothing received, and the due day as the delivery and the credit term give it. Whether the work is delivered stays. */
export function unpaidEdit(job: Job): Partial<Job> | null {
  if (hasInstallments(job) || paymentOf(job) === 'unpaid') return null;
  const due = calculatePayDate(dayKey(job.postDate), job.creditTerm ?? 0, job.excludeHolidays ?? false) || null;
  return { status: 'pending', paymentStatus: 'unpaid', received: 0, pending: jobNetReceivable(job), depositDate: null, depositAmount: 0, payDate: due, dueDate: due };
}

/** The same fields as they were, for เลิกทำ. */
export function fieldsBefore(job: Job, patch: Partial<Job>): Partial<Job> {
  const before = Object.fromEntries((Object.keys(patch) as (keyof Job)[]).map(key => [key, job[key]])) as Partial<Job>;
  // Old jobs saved while in progress may carry nothing owed; putting that back would look like a payment.
  if ('pending' in before && (before.pending || 0) <= 0 && paymentOf(job) !== 'paid') {
    if ('value' in patch) before.pending = leftToReceive(job); else delete before.pending;
  }
  return before;
}
