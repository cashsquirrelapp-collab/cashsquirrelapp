import type { Job } from '../../../../shared/types';
import { deliveryDayOf } from '../../../../shared/deliveryDay';
import { getJobPaymentEntries, getJobPendingEntries } from '../../../../shared/installmentPayments';
import { partsOf } from '../../../../shared/jobParts';
import { installmentLabel, formatCurrency } from '../../utils';

import { tr } from '../../i18n/tr';
export type CalendarEventKind = 'post' | 'creditTerm' | 'dueSoon' | 'paid' | 'overdue';

export interface CalendarDayEvent {
  id: string;
  date: string;
  jobId: string;
  /** The piece of the job it is about (งานย่อย, shared/jobParts.ts). */
  partId?: string;
  jobName: string;
  client: string;
  amount: number;
  kind: CalendarEventKind;
  label: string;
}

const eventPriority: Record<CalendarEventKind, number> = {
  post: 0,
  creditTerm: 1,
  paid: 2,
  dueSoon: 3,
  overdue: 4,
};

const dateKey = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const key = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
};

const addDays = (key: string, days: number): string => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

const paymentLabel = (label: string, kind: 'installment' | 'single', who: string, amount: number) => {
  const action = label === 'รับมัดจำ'
    ? tr("รับมัดจำ")
    : kind === 'installment' && label
      ? tr("รับเงิน {0}", installmentLabel(label))
      : tr("รับเงิน");
  return `${action} ${who} ${formatCurrency(amount)}`;
};

const dueLabel = (kind: Exclude<CalendarEventKind, 'post' | 'paid'>, jobName: string, part: string) => {
  const subject = part ? `${jobName} · ${part}` : jobName;
  if (kind === 'overdue') return tr("เกินกำหนดชำระ {0}", subject);
  if (kind === 'dueSoon') return tr("ใกล้ครบกำหนดชำระ {0}", subject);
  return tr("ครบกำหนดชำระ {0}", subject);
};

/**
 * Builds the date-indexed events shared by the full calendar and dashboard mini calendar.
 * Receipt events come from actual payment records (deposit/full/installment), while due events
 * come from outstanding entries. Their amounts are the net cash amounts stored on the job, not
 * the gross contract value.
 */
export function buildCalendarEvents(jobs: Job[], todayKey: string): Map<string, CalendarDayEvent[]> {
  const events = new Map<string, CalendarDayEvent[]>();
  const dueSoonCutoff = addDays(todayKey, 7);
  const push = (event: CalendarDayEvent) => {
    const list = events.get(event.date) || [];
    list.push(event);
    events.set(event.date, list);
  };

  for (const job of jobs) {
    const postDate = dateKey(deliveryDayOf(job));
    if (postDate) {
      push({
        id: `post:${job.id}`,
        date: postDate,
        jobId: job.id,
        jobName: job.name,
        client: job.client || '',
        amount: job.value,
        kind: 'post',
        label: tr("ส่งงาน · {0}", job.name),
      });
    }

    // งานย่อย still to deliver, each on its own day and with no money: the job's amount is on the job's own events.
    if (job.isPosted === false) for (const part of partsOf(job)) {
      const partDate = part.sent ? null : dateKey(part.date);
      if (!partDate) continue;
      const jobName = `${part.name} · ${job.name}`;
      push({ id: `post:${job.id}:${part.id}`, date: partDate, jobId: job.id, partId: part.id, jobName, client: job.client || '', amount: 0, kind: 'post', label: tr("ส่งงาน · {0}", jobName) });
    }

    for (const entry of getJobPaymentEntries(job)) {
      const receivedDate = dateKey(entry.date);
      if (!receivedDate) continue;
      push({
        id: `paid:${job.id}:${entry.id}`,
        date: receivedDate,
        jobId: job.id,
        jobName: job.name,
        client: job.client || '',
        amount: entry.amount,
        kind: 'paid',
        label: paymentLabel(entry.label, entry.kind, entry.client || entry.jobName, entry.amount),
      });
    }

    // Work that has not been delivered yet has no collectible receivable, even if a draft due
    // date happens to be present. Its eventual receipt still appears above when money was logged.
    if (job.isPosted === false) continue;
    for (const entry of getJobPendingEntries(job)) {
      const dueDate = dateKey(entry.dueDate);
      if (!dueDate) continue;
      const kind: Exclude<CalendarEventKind, 'post' | 'paid'> = dueDate < todayKey
        ? 'overdue'
        : dueDate <= dueSoonCutoff
          ? 'dueSoon'
          : 'creditTerm';
      const part = entry.kind === 'installment' ? installmentLabel(entry.label) : '';
      push({
        id: `due:${job.id}:${entry.id}`,
        date: dueDate,
        jobId: job.id,
        jobName: job.name,
        client: job.client || '',
        amount: entry.amount,
        kind,
        label: dueLabel(kind, job.name, part),
      });
    }
  }

  return events;
}

/** One mini-calendar cell can show one color; financial urgency wins deterministically. */
export function primaryCalendarEvent(events: CalendarDayEvent[]): CalendarDayEvent | undefined {
  return events.reduce<CalendarDayEvent | undefined>((current, event) => (
    !current || eventPriority[event.kind] > eventPriority[current.kind] ? event : current
  ), undefined);
}
