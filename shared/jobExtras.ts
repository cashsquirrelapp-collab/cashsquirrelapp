import type { Job, JobExtra, JobInstallment } from './types.js';
import type { WorkStage } from './workStages.js';
import { calculatePayDate } from './calendar.js';
import { jobNetReceivable, roundMoney, whtAmountFor } from './wht.js';

// คิดเงินเพิ่ม (owner, 2026-12-19: "บางทีกูมีเงื่อนไข สมมติกูเกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300 ... สามารถใส่ยอดเงินได้ด้วย ให้มันดูอิสระ
// มากกว่าเดิม"): lines of money on top of a job's own price, in the person's own words. A line is a price, how many times it
// was done, and how many of those the price of the job already holds; only what goes past them is money. With none held it is
// any amount at all (ค่าเดินทาง ฿500). Job.value stays the whole price, the lines in it, so the tax, the reports, the sheet
// and LINE need not know about them. A status can hold an amount too (WorkStage.charge): a job moved to it gets that line once.

export const EXTRAS_MAX = 30;
export const EXTRA_NAME_MAX = 60;
export const EXTRA_COUNT_MAX = 9999;
export const EXTRA_ID = /^ex-[a-z0-9]{4,20}$/;
/** `from` of a line a status added: the job itself, beside the ids of its งานย่อย. */
export const FROM_JOB = 'job';

export const extrasOf = (job: Pick<Job, 'extras'> | null | undefined): JobExtra[] => (Array.isArray(job?.extras) ? job.extras : []);
/** The times that are money: past those the price already holds. */
export const extraTimes = (extra: Pick<JobExtra, 'count' | 'free'>): number => Math.max(0, extra.count - extra.free);
export const extraAmount = (extra: Pick<JobExtra, 'price' | 'count' | 'free'>): number => roundMoney(extra.price * extraTimes(extra));
export const extrasTotal = (job: Pick<Job, 'extras'> | null | undefined): number => roundMoney(extrasOf(job).reduce((sum, extra) => sum + extraAmount(extra), 0));
/** The job's own price, without the lines. */
export const basePrice = (job: Pick<Job, 'value' | 'extras'>): number => roundMoney((job.value || 0) - extrasTotal(job));

export interface ExtraTerms { name: string; price: number; free: number; count: number }
const whole = (value: unknown) => Math.min(EXTRA_COUNT_MAX, Math.max(0, Math.trunc(Number(value)) || 0));
/** What was typed, as it is kept; null without a name or a price. */
export function tidyTerms(typed: Partial<ExtraTerms>): ExtraTerms | null {
  const name = String(typed.name ?? '').replace(/\s+/g, ' ').trim().slice(0, EXTRA_NAME_MAX).trim(), price = roundMoney(Number(typed.price) || 0);
  return name && price > 0 && price <= 1e12 ? { name, price, free: whole(typed.free), count: whole(typed.count) } : null;
}

const newId = (list: readonly JobExtra[], random: () => number) => {
  for (;;) {
    const id = `ex-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
    if (!list.some(extra => extra.id === id)) return id;
  }
};
export function addExtra(list: readonly JobExtra[], terms: ExtraTerms, random: () => number = Math.random): JobExtra[] {
  return list.length >= EXTRAS_MAX ? [...list] : [...list, { id: newId(list, random), ...terms }];
}
export const editExtra = (list: readonly JobExtra[], id: string, change: Partial<ExtraTerms>): JobExtra[] =>
  list.map(extra => (extra.id === id ? { ...extra, ...change, ...(change.count === undefined ? {} : { count: whole(change.count) }) } : extra));

/** The conditions used before on any job, the latest first, to be put on another at one press. A status's own line is not one: the status adds it. */
export function termsUsed(jobs: readonly Pick<Job, 'id' | 'extras'>[], job: Pick<Job, 'id' | 'extras'>, most = 4): Pick<JobExtra, 'name' | 'price' | 'free'>[] {
  const here = new Set(extrasOf(job).map(extra => extra.name.toLowerCase())), found = new Map<string, Pick<JobExtra, 'name' | 'price' | 'free'>>();
  for (const other of jobs) for (const { name, price, free, stage } of other.id === job.id ? [] : extrasOf(other)) {
    const key = name.toLowerCase();
    if (!stage && !here.has(key) && !found.has(key)) found.set(key, { name, price, free });
  }
  return [...found.values()].slice(0, most);
}

/** The lines after a job, or one piece of it (`from`, the piece's id), comes to a status that holds an amount. Null when nothing is added: no amount, or counted before. */
export function stageExtras(job: Pick<Job, 'extras'>, stage: WorkStage | null | undefined, from: string = FROM_JOB, random: () => number = Math.random): JobExtra[] | null {
  if (!stage?.charge) return null;
  const list = extrasOf(job), there = list.find(extra => extra.stage === stage.id);
  if (there) return there.from?.includes(from) ? null : list.map(extra => (extra === there ? { ...extra, count: whole(extra.count + 1), from: [...(extra.from ?? []), from] } : extra));
  return list.length >= EXTRAS_MAX ? null : [...list, { id: newId(list, random), name: stage.label, price: stage.charge, count: 1, free: 0, stage: stage.id, from: [from] }];
}

export type ExtrasEdit = { patch: Partial<Job>; problem?: undefined } | { problem: 'received'; patch?: undefined };

/**
 * The job with these lines: its price moved by what they add, and what is still owed with it. Money received stays received:
 * a job paid in full is owed the new part, and comes back to paid when the part is taken off again. `today` starts the credit
 * term of a part added after everything was paid.
 */
export function extrasEdit(job: Job, extras: readonly JobExtra[], today: string): ExtrasEdit {
  const kept = { extras: [...extras] }, value = roundMoney(basePrice(job) + extrasTotal(kept));
  // A condition not reached yet changes no money.
  if (value === roundMoney(job.value || 0)) return { patch: kept };
  const whtAmount = whtAmountFor(value, job.whtRate || 0), net = roundMoney(value - whtAmount), received = job.received || 0;
  const money = { ...kept, value, whtAmount }, pending = roundMoney(net - received);
  const said = (paymentStatus: NonNullable<Job['paymentStatus']>) => (job.paymentStatus && job.paymentStatus !== paymentStatus ? { paymentStatus } : {});
  if (job.installments?.length) {
    const rows = movedInstalments(job.installments, roundMoney(net - jobNetReceivable(job)));
    if (!rows || pending < 0) return { problem: 'received' };
    const due = rows.filter(row => row.status !== 'paid' && row.dueDate).map(row => row.dueDate as string).sort()[0] ?? null;
    return { patch: { ...money, installments: rows, pending, payDate: due, ...said(pending <= 0 && net > 0 ? 'paid' : received > 0 ? 'partial' : 'unpaid') } };
  }
  const paid = (job.pending || 0) <= 0 && (received > 0 || job.paymentStatus === 'paid');
  if (paid && pending > 0 && received > 0) {
    const due = calculatePayDate(today, job.creditTerm ?? 0, job.excludeHolidays ?? false) || null, paidOn = job.payDate || job.dueDate || job.depositDate || null;
    const deposit = job.depositDate ? Math.min(job.depositAmount ?? received, received) : 0;
    // A deposit and the rest, on two days, then a part still to come: only instalments hold all three on their own days.
    if (deposit > 0 && deposit < received && job.depositDate !== paidOn) return { patch: { ...money, status: 'installment', paymentStatus: 'partial', pending, payDate: due, installments: [
      { id: 'ex-1', label: 'มัดจำ', amount: deposit, dueDate: job.depositDate!, paidAt: job.depositDate!, status: 'paid' },
      { id: 'ex-2', label: 'ส่วนที่เหลือ', amount: roundMoney(received - deposit), dueDate: paidOn, paidAt: paidOn, status: 'paid' },
      { id: 'ex-3', label: EXTRA_ROW, amount: pending, dueDate: due, paidAt: null, status: 'pending' },
    ] } };
    return { patch: { ...money, status: 'partial', paymentStatus: 'partial', pending, depositDate: paidOn, depositAmount: received, payDate: due, dueDate: due } };
  }
  // Typed off a job that stays paid, as its price is (jobFieldEdits.ts moneyEdit): received is the whole price again, never under its deposit.
  if (paid) return (job.depositAmount || 0) > net ? { problem: 'received' } : { patch: { ...money, received: net, pending: 0 } };
  if (pending < 0) return { problem: 'received' };
  if (pending === 0 && received > 0) {
    // What was owed came off: paid again, all of it on the day it was received.
    const one = !job.depositDate || (job.depositAmount ?? received) >= received;
    return { patch: { ...money, pending: 0, status: 'done', paymentStatus: 'paid', ...(one && job.depositDate ? { payDate: job.depositDate, dueDate: job.depositDate, depositDate: null, depositAmount: 0 } : {}) } };
  }
  return { patch: { ...money, pending, ...said(received > 0 ? 'partial' : 'unpaid') } };
}

/** The instalment made for money added after every one was paid. */
const EXTRA_ROW = 'คิดเงินเพิ่ม';
/** More goes on the last instalment still to come, or on one of its own; less comes off the last ones. Null when they do not hold that much. */
function movedInstalments(rows: readonly JobInstallment[], by: number): JobInstallment[] | null {
  const next = rows.map(row => ({ ...row }));
  if (by >= 0) {
    const last = [...next].reverse().find(row => row.status !== 'paid');
    if (last) last.amount = roundMoney(last.amount + by);
    else if (by > 0) next.push({ id: `extra-${next.length + 1}`, label: EXTRA_ROW, amount: by, dueDate: null, paidAt: null, status: 'pending' });
    return next;
  }
  let left = -by;
  for (const row of [...next].reverse()) {
    if (row.status === 'paid' || left <= 0) continue;
    const take = Math.min(row.amount, left);
    row.amount = roundMoney(row.amount - take);
    left = roundMoney(left - take);
  }
  return left > 0 ? null : next.filter(row => row.amount > 0);
}

/** The lines of a document made from the job: its own price, then each line that is money, as many times as it was done past those included. */
export function extraItems(job: Pick<Job, 'extras'>): { id: string; description: string; quantity: number; price: number }[] {
  return extrasOf(job).filter(extra => extraTimes(extra) > 0).map(extra => ({ id: extra.id, description: extra.name, quantity: extraTimes(extra), price: extra.price }));
}
