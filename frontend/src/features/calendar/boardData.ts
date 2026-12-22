import { fieldOf, fieldOrder, type JobColumn } from '../../../../shared/jobColumns';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, PAID_STAGE, SENT_STAGE, groupNamesOf, groupOrder, isGroup, ownStageOf, paidInFull, stageIdOf, type GroupNames, type WorkStage } from '../../../../shared/workStages';
import { jobNetReceivable } from '../../../../shared/wht';

// ตารางงาน as a board and as a table (owner, 2026-12-18, their Notion "Flow Board"): every job in the column of its
// สถานะงาน (shared/workStages.ts). Pure, so the order and the counts can be tested without a page.

export interface BoardColumn { id: string; label: string; tone?: number; charge?: number; jobs: Job[]; /** Delivered jobs left out of the column. */ hidden: number }

/** Delivered jobs shown in a column; the rest are in หน้างาน. */
export const SENT_SHOWN = 8;

const day = (value: string | null | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(value || '') ? value!.slice(0, 10) : '');
/** In progress: the nearest delivery first, jobs with no day last. */
const byDeadline = (a: Job, b: Job) => (day(a.postDate) || '9999').localeCompare(day(b.postDate) || '9999') || a.name.localeCompare(b.name, 'th');
/** Delivered: the latest first. */
const byDelivery = (a: Job, b: Job) => (day(b.postDate) || day(b.payDate)).localeCompare(day(a.postDate) || day(a.payDate)) || a.name.localeCompare(b.name, 'th');

/** Paid: the money that came last first, so one just received is in sight. */
const byPaid = (a: Job, b: Job) => (day(b.payDate) || day(b.postDate)).localeCompare(day(a.payDate) || day(a.postDate)) || byDelivery(a, b);

/** The columns in the person's own order (groupOrder); ยังไม่มีสถานะ only while it holds jobs, or is all there is. `pieces` hold no money, so they have no รับเงินแล้ว. */
export function buildBoard(jobs: readonly Job[], stages: readonly WorkStage[], names: GroupNames = groupNamesOf(null), order?: readonly string[] | null, pieces = false): BoardColumn[] {
  const sentShown = pieces ? Infinity : SENT_SHOWN;
  const groups = new Map<string, Job[]>([NO_STAGE, ...stages.map(stage => stage.id), SENT_STAGE, PAID_STAGE].map(id => [id, []]));
  for (const job of jobs) groups.get(stageIdOf(job, stages))!.push(job);
  // Work still to deliver first; of the delivered, the latest few.
  const column = (stage: WorkStage): BoardColumn => {
    const all = groups.get(stage.id)!, sent = all.filter(job => job.isPosted !== false).sort(stage.id === PAID_STAGE ? byPaid : byDelivery);
    return { ...stage, jobs: [...all.filter(job => job.isPosted === false).sort(byDeadline), ...sent.slice(0, sentShown)], hidden: Math.max(0, sent.length - sentShown) };
  };
  return groupOrder(stages, order).flatMap(id => (
    !isGroup(id) ? stages.filter(stage => stage.id === id).map(column)
      : (id === NO_STAGE && !groups.get(id)!.length && stages.length) || (id === PAID_STAGE && pieces) ? [] : [column({ id, label: names[id as keyof GroupNames] })]));
}
/** Where finished work goes, as a job can be put there: instalments are received one by one, on the job itself. */
export function endsOf(names: GroupNames, job: Pick<Job, 'installments' | 'pending' | 'received' | 'paymentStatus'>): WorkStage[] {
  return [{ id: SENT_STAGE, label: names.sent }, ...(job.installments?.length && !paidInFull(job) ? [] : [{ id: PAID_STAGE, label: names.paid }])];
}

/** The table's rows: work in progress by its day, then (when asked for) the delivered, latest first. */
export function tableJobs(jobs: readonly Job[], withSent: boolean): Job[] {
  const open = jobs.filter(job => job.isPosted === false).sort(byDeadline);
  return withSent ? [...open, ...jobs.filter(job => job.isPosted !== false).sort(byDelivery)] : open;
}

export interface TableFilter { id: string; count: number; stage?: WorkStage }
/** The table's groups to press: work in progress, the statuses in use, jobs in progress without one, the delivered, those of them in รับเงินแล้ว, everything. */
export function tableFilters(jobs: readonly Job[], stages: readonly WorkStage[], names: GroupNames = groupNamesOf(null)): TableFilter[] {
  const open = jobs.filter(job => job.isPosted === false).length;
  const inStage = new Map<string, number>();
  for (const job of jobs) inStage.set(stageIdOf(job, stages), (inStage.get(stageIdOf(job, stages)) ?? 0) + 1);
  return [
    { id: 'open', count: open },
    ...[...stages, ...(stages.length ? [{ id: NO_STAGE, label: names.none }] : [])].filter(stage => inStage.get(stage.id)).map(stage => ({ id: stage.id, count: inStage.get(stage.id)!, stage })),
    { id: 'delivered', count: jobs.length - open },
    ...(inStage.get(PAID_STAGE) ? [{ id: PAID_STAGE, count: inStage.get(PAID_STAGE)!, stage: { id: PAID_STAGE, label: names.paid } }] : []),
    { id: 'all', count: jobs.length },
  ];
}

/** `by` is also the id of a column the person made (shared/jobColumns.ts). */
export interface TableSort { by: 'name' | 'stage' | 'post' | 'client' | 'value' | 'payment' | (string & {}); down: boolean }
/** The table's rows: the chosen group, the words looked for (name or client), and the column pressed; nothing to sort by stays last. */
export function tableRows(jobs: readonly Job[], stages: readonly WorkStage[], { filter, query = '', sort = null, columns = [] }: { filter: string; query?: string; sort?: TableSort | null; columns?: readonly JobColumn[] }): Job[] {
  const low = query.trim().toLowerCase();
  const rows = tableJobs(jobs, true)
    .filter(job => (filter === 'all' ? true : filter === 'open' ? job.isPosted === false : filter === 'delivered' ? job.isPosted !== false : stageIdOf(job, stages) === filter))
    .filter(job => !low || `${job.name} ${job.client || ''} ${columns.map(column => (column.kind === 'text' ? fieldOf(job, column) ?? '' : '')).join(' ')}`.toLowerCase().includes(low));
  if (!sort) return rows;
  const place = (job: Job) => { const own = ownStageOf(job, stages); return own ? stages.findIndex(stage => stage.id === own.id) : null; };
  const own = columns.find(column => column.id === sort.by);
  const value = (job: Job): string | number | null => (own ? fieldOrder(job, own) : sort.by === 'name' ? job.name : sort.by === 'client' ? job.client || null : sort.by === 'post' ? day(job.postDate) || null
    : sort.by === 'value' ? job.value || 0 : sort.by === 'payment' ? ['unpaid', 'partial', 'paid'].indexOf(paymentOf(job)) : place(job));
  return rows.map((job, at) => ({ job, at, value: value(job) })).sort((a, b) => {
    if (a.value === null || b.value === null) return a.value === b.value ? a.at - b.at : a.value === null ? 1 : -1;
    const order = typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : String(a.value).localeCompare(String(b.value), 'th');
    return (sort.down ? -order : order) || a.at - b.at;
  }).map(item => item.job);
}

export type JobPayment = 'paid' | 'partial' | 'unpaid';
/** How the money of a job stands, the way the job's own page says it. */
export function paymentOf(job: Job): JobPayment {
  if (paidInFull(job)) return 'paid';
  return (job.received || 0) > 0 ? 'partial' : 'unpaid';
}
/** What is still to come once the work is delivered (JobsTab's own rule: old jobs saved in progress may carry pending 0). */
export function leftToReceive(job: Job): number {
  return paymentOf(job) === 'paid' ? 0 : Math.max(0, jobNetReceivable(job) - (job.received || 0));
}

/** The day a job's money comes next: the first instalment still to come, or the job's own day; once all of it is in, the day it came. '' with none. */
export function nextPayDay(job: Job): string {
  // Only a day the person gave: a delivery day never stands in for one.
  const next = paymentOf(job) === 'paid' ? '' : (job.installments ?? []).filter(part => part.status !== 'paid').map(part => day(part.dueDate)).filter(Boolean).sort()[0];
  if (next) return next;
  return day(job.payDate) || day(job.dueDate) || (job.installments ?? []).map(part => day(part.paidAt)).filter(Boolean).sort().at(-1) || '';
}

/** Days from today to the delivery day; null with no day, or once delivered. */
export function daysToDeliver(job: Job, todayKey: string): number | null {
  const key = day(job.postDate);
  if (!key || job.isPosted !== false) return null;
  return Math.round((Date.parse(`${key}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000);
}

const LINK = /https?:\/\/[^\s<>"'，、]+/gi;
export interface BriefPart { text: string; href?: string }
/** A brief cut at its links, every letter kept, so each link is pressed right where it was written (work files are often a Drive link). */
export function briefParts(note: string): BriefPart[] {
  const parts: BriefPart[] = [];
  let from = 0;
  for (const match of note.matchAll(LINK)) {
    const text = match[0].replace(/[).,;:!?\]}]+$/, '');
    let url: URL;
    try { url = new URL(text); } catch { continue; } // not a link after all
    if (url.username || url.password) continue;
    if (match.index > from) parts.push({ text: note.slice(from, match.index) });
    parts.push({ text, href: url.href });
    from = match.index + text.length;
  }
  if (from < note.length) parts.push({ text: note.slice(from) });
  return parts;
}
