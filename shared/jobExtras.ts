import type { Job, JobExtra, JobInstallment } from './types.js';
import type { WorkStage } from './workStages.js';
import { calculatePayDate } from './calendar.js';
import { jobNetReceivable, roundMoney, whtAmountFor } from './wht.js';

// คิดเงินเพิ่ม (owner, 2026-12-19: "บางทีกูมีเงื่อนไข สมมติกูเกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300 ... สามารถใส่ยอดเงินได้ด้วย ให้มันดูอิสระ
// มากกว่าเดิม"): lines of money on top of a job's own price, in the person's own words. A line is a price, how many times it
// was done, and how many of those the price of the job already holds; only what goes past them is money. With none held it is
// any amount at all (ค่าเดินทาง ฿500). Job.value stays the whole price, the lines in it, so the tax, the reports, the sheet
// and LINE need not know about them. A status can hold an amount too (WorkStage.charge): a job moved to it gets that line once.
// In a lot a line can count on each งานย่อย by itself (owner, same day: "เหมา 12 คลิป ... คลิป 1 มันเกินดราฟที่ 3 แล้ว มันอยู่ไหนอ่ะ มันไม่มีเลย"):
// the condition is given once, every piece has the included times of its own, and the money is still the job's.

export const EXTRAS_MAX = 30;
export const EXTRA_NAME_MAX = 60;
export const EXTRA_COUNT_MAX = 9999;
/** Times one piece can be counted, so a full lot of them stays a number a line can hold. */
export const PIECE_TIMES_MAX = 99;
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
  list.map(extra => (extra.id === id ? tally({ ...extra, ...change, ...(change.count === undefined ? {} : { count: whole(change.count) }) }) : extra));

// ---- Counted on each งานย่อย by itself ----
const some = (value: number) => Math.min(PIECE_TIMES_MAX, whole(value));
/** The line's own count follows its pieces: what is included, and every time past it on any of them. */
function tally(extra: JobExtra): JobExtra {
  if (!extra.each) return extra;
  const free = some(extra.free);
  return { ...extra, free, count: whole(free + Object.values(extra.each).reduce((sum, times) => sum + Math.max(0, times - free), 0)) };
}
export const pieceTimes = (extra: Pick<JobExtra, 'each'>, piece: string): number => extra.each?.[piece] ?? 0;
/** What one piece adds by one line: its own times past those included, or the amount of a status it came to. */
export const pieceAmount = (extra: JobExtra, piece: string): number =>
  (extra.each ? extraAmount({ ...extra, count: pieceTimes(extra, piece) }) : extra.from?.includes(piece) ? extra.price : 0);
export const pieceTotal = (job: Pick<Job, 'extras'> | null | undefined, piece: string): number => roundMoney(extrasOf(job).reduce((sum, extra) => sum + pieceAmount(extra, piece), 0));
/** The lines a piece's own page shows: every condition with times included, what was counted on it, and the statuses that added to it. */
export const pieceExtras = (job: Pick<Job, 'extras'> | null | undefined, piece: string): JobExtra[] =>
  extrasOf(job).filter(extra => (extra.each ? extra.free > 0 || pieceTimes(extra, piece) > 0 : Boolean(extra.from?.includes(piece))));
export const countPiece = (list: readonly JobExtra[], id: string, piece: string, times: number): JobExtra[] => list.map(extra => {
  if (extra.id !== id || !extra.each) return extra;
  const { [piece]: _, ...others } = extra.each;
  return tally({ ...extra, each: some(times) ? { ...others, [piece]: some(times) } : others });
});
/** A line that counts piece by piece, or the job as a whole. Back to the whole keeps all the times done; the other way they go on `piece`, or are counted again. */
export const countEach = (list: readonly JobExtra[], id: string, each: boolean, piece?: string): JobExtra[] => list.map(extra => {
  if (extra.id !== id || Boolean(extra.each) === each) return extra;
  if (each) return tally({ ...extra, each: piece && some(extra.count) ? { [piece]: some(extra.count) } : {} });
  const { each: pieces, ...rest } = extra;
  return { ...rest, count: whole(Object.values(pieces ?? {}).reduce((sum, times) => sum + times, 0)) };
});
/** Put on one piece: on the line of the same name, price and included times when the job has one, so a condition is never there twice. `pieces` empty: the condition alone. */
export function addPieceExtra(list: readonly JobExtra[], terms: ExtraTerms, pieces: readonly string[], random: () => number = Math.random): JobExtra[] {
  const free = some(terms.free), same = list.find(extra => extra.each && extra.name.toLowerCase() === terms.name.toLowerCase() && extra.price === terms.price && extra.free === free);
  if (!same && list.length >= EXTRAS_MAX) return [...list];
  // Times done are typed as the whole so far when some are included; an amount given again is one more of it.
  const now = (piece: string) => (!same ? terms.count : free ? Math.max(pieceTimes(same, piece), terms.count) : pieceTimes(same, piece) + terms.count);
  const line: JobExtra = same ?? { id: newId(list, random), ...terms, free, each: {} };
  return pieces.reduce((all, piece) => countPiece(all, line.id, piece, now(piece)), same ? [...list] : [...list, tally(line)]);
}
/** The lines without what these pieces added: for a piece taken out of the job, or one amount taken off it (`only`). A condition with times included stays for the others. */
export function dropPieces(list: readonly JobExtra[], gone: readonly string[], only?: string): JobExtra[] {
  return list.flatMap(extra => {
    if (only && extra.id !== only) return [extra];
    if (extra.each) {
      if (!gone.some(piece => piece in extra.each!)) return [extra];
      const next = gone.reduce((all, piece) => countPiece(all, extra.id, piece, 0), [extra])[0];
      return next.free || Object.keys(next.each!).length ? [next] : [];
    }
    const from = extra.from?.filter(piece => !gone.includes(piece)), less = (extra.from?.length ?? 0) - (from?.length ?? 0);
    if (!less) return [extra];
    return extra.count > less ? [{ ...extra, from, count: extra.count - less }] : [];
  });
}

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

/** The job without one of its pieces, and without the money that piece added; money already received for it stays, with its line. */
export function withoutPiece(job: Job, piece: string, today: string): Partial<Job> {
  const parts = (job.parts ?? []).filter(part => part.id !== piece), extras = dropPieces(extrasOf(job), [piece]);
  const same = extras.length === extrasOf(job).length && extras.every((extra, index) => extra === extrasOf(job)[index]);
  return { parts, ...(same ? {} : extrasEdit(job, extras, today).patch) };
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

/** "คลิป 1 ×2, คลิป 4": the pieces a line charges for and how many times, as the client will ask; the first ones of a long list. */
export function chargedPieces(job: Pick<Job, 'parts'>, extra: JobExtra, most = 12): { names: string[]; more: number } {
  const all = (job.parts ?? []).flatMap(part => {
    const times = extra.each ? extraTimes({ count: pieceTimes(extra, part.id), free: extra.free }) : extra.from?.includes(part.id) ? 1 : 0;
    return times ? [times > 1 ? `${part.name} ×${times}` : part.name] : [];
  });
  return { names: all.slice(0, most), more: Math.max(0, all.length - most) };
}

/** The lines of a document made from the job: its own price, then each line that is money, as many times as it was done past those included, with the pieces it is for. */
export function extraItems(job: Pick<Job, 'extras' | 'parts'>): { id: string; description: string; quantity: number; price: number }[] {
  return extrasOf(job).filter(extra => extraTimes(extra) > 0).map(extra => {
    const { names, more } = chargedPieces(job, extra);
    return { id: extra.id, description: names.length ? `${extra.name} (${names.join(', ')}${more ? ` +${more}` : ''})` : extra.name, quantity: extraTimes(extra), price: extra.price };
  });
}
