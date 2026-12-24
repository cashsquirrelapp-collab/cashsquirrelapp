import type { Expense, Job } from '../../../../shared/types';
import { getJobPaymentEntries, getJobPendingEntries } from '../../../../shared/installmentPayments';
import { payDayOf } from '../../../../shared/payDay';
import { T } from '../../i18n/tr';
import { categoryLabel } from '../incomeExpense/categoryLabel';

// Everything the รายงาน page shows, computed from jobs only. Income means money actually received
// (payment entries), counted in the month it arrived -- the same rule the in-depth analysis used.

export type ReportPeriod = '3' | '6' | '12' | 'all';

export interface Bucket {
  key: string;
  received: number;
  count: number;
}

export interface MonthRow {
  monthKey: string;
  received: number;
  /** Jobs that received at least one payment that month. */
  paidJobs: number;
}

export interface Report {
  totalReceived: number;
  jobCount: number;
  clientCount: number;
  avgPerJob: number;
  avgPerClient: number;
  byClient: Bucket[];
  byType: Bucket[];
  months: MonthRow[];
  /** Share of income from the top client, 0-1 (0 when nothing was received). */
  concentration: number;
  /** null for "ทั้งหมด" -- there is no earlier period to call a client "new" against. */
  retention: { newClients: number; newRevenue: number; repeatClients: number; repeatRevenue: number } | null;
  unnamedClientJobs: number;
}

export const UNNAMED_CLIENT = T("ไม่ระบุลูกค้า");
export const UNTYPED = T("ยังไม่ระบุ");
export const clientKey = (job: Job) => (job.client || '').trim() || UNNAMED_CLIENT;
export const typeKey = (job: Job) => (job.type || '').trim() || UNTYPED;

const monthKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const toDate = (key: string) => new Date(`${key}T00:00:00`);

/** Start of the period (inclusive), or null for all time. "3 เดือน" = this month and the two before. */
export function periodStart(period: ReportPeriod, now = new Date()): string | null {
  if (period === 'all') return null;
  const d = new Date(now.getFullYear(), now.getMonth() - (Number(period) - 1), 1);
  return `${monthKeyOf(d)}-01`;
}

export function buildReport(jobs: Job[], period: ReportPeriod, now = new Date()): Report {
  const start = periodStart(period, now);
  const inPeriod = (date: string | null | undefined) => Boolean(date) && (!start || (date as string) >= start);
  const receivedIn = (job: Job) => getJobPaymentEntries(job).filter(e => inPeriod(e.date)).reduce((s, e) => s + e.amount, 0);

  // A job belongs to the period when anything about it happened then: delivered, paid or due.
  const periodJobs = jobs.filter(job => {
    const dates = [job.postDate || job.payDate, ...getJobPaymentEntries(job).map(e => e.date), ...getJobPendingEntries(job).map(e => e.dueDate)]
      .filter(Boolean) as string[];
    return !start || dates.some(d => d >= start);
  });

  const group = (keyFn: (job: Job) => string) => {
    const map = new Map<string, Bucket>();
    for (const job of periodJobs) {
      const key = keyFn(job);
      const b = map.get(key) || { key, received: 0, count: 0 };
      b.received += receivedIn(job);
      b.count += 1;
      map.set(key, b);
    }
    return [...map.values()].sort((a, b) => b.received - a.received || b.count - a.count || a.key.localeCompare(b.key, 'th'));
  };
  const byClient = group(clientKey);
  const byType = group(typeKey);
  const totalReceived = byClient.reduce((s, b) => s + b.received, 0);

  // Months: every month of a fixed period (gaps show as ฿0); for all time, first to last payment.
  const monthMap = new Map<string, MonthRow>();
  for (const job of periodJobs) {
    const paidMonths = new Set<string>();
    for (const e of getJobPaymentEntries(job)) {
      if (!inPeriod(e.date)) continue;
      const key = (e.date as string).slice(0, 7);
      const row = monthMap.get(key) || { monthKey: key, received: 0, paidJobs: 0 };
      row.received += e.amount;
      if (!paidMonths.has(key)) { row.paidJobs += 1; paidMonths.add(key); }
      monthMap.set(key, row);
    }
  }
  const keys = [...monthMap.keys()].sort();
  const first = start ? start.slice(0, 7) : keys[0];
  const last = start ? monthKeyOf(now) : keys[keys.length - 1];
  const months: MonthRow[] = [];
  if (first && last) {
    for (let d = toDate(`${first}-01`); monthKeyOf(d) <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const key = monthKeyOf(d);
      months.push(monthMap.get(key) || { monthKey: key, received: 0, paidJobs: 0 });
    }
  }

  let retention: Report['retention'] = null;
  if (start) {
    const firstSeen = new Map<string, string>();
    for (const job of jobs) {
      const date = job.postDate || job.payDate;
      if (!date) continue;
      const key = clientKey(job);
      if (!firstSeen.has(key) || date < (firstSeen.get(key) as string)) firstSeen.set(key, date);
    }
    const counted = new Set<string>();
    retention = { newClients: 0, newRevenue: 0, repeatClients: 0, repeatRevenue: 0 };
    for (const job of periodJobs) {
      const key = clientKey(job);
      const seen = firstSeen.get(key);
      const isNew = !seen || seen >= start;
      if (isNew) retention.newRevenue += receivedIn(job); else retention.repeatRevenue += receivedIn(job);
      if (!counted.has(key)) {
        counted.add(key);
        if (isNew) retention.newClients += 1; else retention.repeatClients += 1;
      }
    }
  }

  const topNamed = byClient.find(b => b.key !== UNNAMED_CLIENT);
  return {
    totalReceived,
    jobCount: periodJobs.length,
    clientCount: byClient.length,
    avgPerJob: periodJobs.length ? totalReceived / periodJobs.length : 0,
    avgPerClient: byClient.length ? totalReceived / byClient.length : 0,
    byClient,
    byType,
    months,
    concentration: topNamed && totalReceived > 0 ? topNamed.received / totalReceived : 0,
    retention,
    unnamedClientJobs: periodJobs.filter(job => !(job.client || '').trim()).length,
  };
}

/** Jobs behind one client or job-type bucket for the selected period. */
export function jobsInBucket(jobs: Job[], period: ReportPeriod, dimension: 'client' | 'type', key: string, now = new Date()): Job[] {
  const start = periodStart(period, now);
  const keyFn = dimension === 'client' ? clientKey : typeKey;
  return jobs.filter(job => keyFn(job) === key && (!start || [job.postDate || job.payDate, ...getJobPaymentEntries(job).map(e => e.date), ...getJobPendingEntries(job).map(e => e.dueDate)]
    .some(d => d && d >= start)));
}

// ---- หมวดหมู่: where the money of one month or one year went, and where it came from ----
// Owner, 2026-12-22: "อยากให้มันสามารถรายงานรายจ่ายได้ด้วย จะจำแนกออกเป็นหมวดหมู่…สิ้นปีหรือสิ้นเดือนก็จะได้สรุปให้ผู้ใช้ทุกคนได้เห็นว่า…ใช้จ่ายไปกับ
// หมวดหมู่ไหนบ้างเยอะมากที่สุด รายรับได้มาจากไหนเยอะมากที่สุด". Income is money received in that month or year (the payment entries,
// the rule above), by the job's type; expenses by their category.

export const UNCATEGORIZED = T("ไม่ระบุหมวด");

export interface CategoryReport {
  income: number;
  expense: number;
  expenseCount: number;
  incomeBy: Bucket[];
  expenseBy: Bucket[];
}

/** `scope` is a month ('2026-12') or a year ('2026'). Buckets are largest first. */
export function buildCategoryReport(jobs: readonly Job[], expenses: readonly Expense[], scope: string): CategoryReport {
  const inScope = (date: string | null | undefined) => typeof date === 'string' && date.startsWith(scope);
  const add = (map: Map<string, Bucket>, key: string, amount: number) => {
    const bucket = map.get(key) || { key, received: 0, count: 0 };
    bucket.received += amount;
    bucket.count += 1;
    map.set(key, bucket);
  };
  const sorted = (map: Map<string, Bucket>) => [...map.values()].sort((a, b) => b.received - a.received || b.count - a.count || a.key.localeCompare(b.key, 'th'));
  const income = new Map<string, Bucket>();
  for (const job of jobs) {
    const got = getJobPaymentEntries(job).filter(entry => inScope(entry.date)).reduce((sum, entry) => sum + entry.amount, 0);
    if (got > 0) add(income, typeKey(job), got);
  }
  const spent = new Map<string, Bucket>();
  let expenseCount = 0;
  for (const expense of expenses) {
    if (!inScope(expense.date) || !(expense.amount > 0)) continue;
    add(spent, categoryLabel((expense.category || '').trim()) || UNCATEGORIZED, expense.amount);
    expenseCount += 1;
  }
  const incomeBy = sorted(income), expenseBy = sorted(spent);
  return {
    income: incomeBy.reduce((sum, bucket) => sum + bucket.received, 0),
    expense: expenseBy.reduce((sum, bucket) => sum + bucket.received, 0),
    expenseCount, incomeBy, expenseBy,
  };
}

/** A month ('2026-12') or a year ('2026') moved by `by`. */
export function shiftScope(scope: string, by: number): string {
  if (scope.length === 4) return String(Number(scope) + by);
  const [year, month] = scope.split('-').map(Number);
  const date = new Date(year, month - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export interface CategoryTrend {
  /** The months the bars stand for, oldest first: the six months up to a month, or the twelve months of a year. */
  months: string[];
  income: number[];
  expense: number[];
  /** Each category's (or job type's) amount in every month of `months`, keyed as in CategoryReport's buckets. */
  expenseSeries: Map<string, number[]>;
  incomeSeries: Map<string, number[]>;
  /** The month or year before `scope`, for "compared with last month / last year". */
  previous: CategoryReport;
}

/**
 * The computer's หมวดหมู่ (owner's pick, 2026-12-22, formal design 3): how income and spending moved over the last six months
 * (a year: its twelve months), and each category over the same months, beside the month or year before for comparison.
 */
export function buildCategoryTrend(jobs: readonly Job[], expenses: readonly Expense[], scope: string): CategoryTrend {
  const months = scope.length === 4
    ? Array.from({ length: 12 }, (_, index) => `${scope}-${String(index + 1).padStart(2, '0')}`)
    : Array.from({ length: 6 }, (_, index) => shiftScope(scope, index - 5));
  const reports = months.map(month => buildCategoryReport(jobs, expenses, month));
  const series = (pick: (report: CategoryReport) => Bucket[]) => {
    const map = new Map<string, number[]>();
    reports.forEach((report, index) => {
      for (const bucket of pick(report)) {
        const row = map.get(bucket.key) ?? months.map(() => 0);
        row[index] = bucket.received;
        map.set(bucket.key, row);
      }
    });
    return map;
  };
  return {
    months,
    income: reports.map(report => report.income),
    expense: reports.map(report => report.expense),
    expenseSeries: series(report => report.expenseBy),
    incomeSeries: series(report => report.incomeBy),
    previous: buildCategoryReport(jobs, expenses, shiftScope(scope, -1)),
  };
}

/** The two categories that grew most against the period before (for เลขากระรอก's one-line note), largest rise first. */
export function biggestRises(now: readonly Bucket[], before: readonly Bucket[], limit = 2): { key: string; by: number }[] {
  const earlier = new Map(before.map(bucket => [bucket.key, bucket.received]));
  return now.map(bucket => ({ key: bucket.key, by: bucket.received - (earlier.get(bucket.key) ?? 0) }))
    .filter(rise => rise.by > 0)
    .sort((a, b) => b.by - a.by || a.key.localeCompare(b.key, 'th'))
    .slice(0, limit);
}

// ---- Credit term: when the money still owed is due ----

export type AgingKey = 'overdue' | 'today' | 'within7' | 'within14' | 'within30' | 'later' | 'undated';

export const AGING_LABELS: Record<AgingKey, string> = {
  overdue: T("เกินกำหนด"),
  today: T("ครบกำหนดวันนี้"),
  within7: T("ภายใน 7 วัน"),
  within14: T("ภายใน 14 วัน"),
  within30: T("ภายใน 30 วัน"),
  later: T("มากกว่า 30 วัน"),
  undated: T("ยังไม่ระบุวันรับเงิน"),
};

export interface AgingBucket { key: AgingKey; amount: number; count: number }

/**
 * Outstanding money (delivered jobs with something unpaid -- the same set as เงินที่ยังไม่ได้รับ)
 * by due date. Each unpaid installment counts on its own due date. The five main buckets always
 * show; "later" and "undated" only when they hold money, so every baht owed is accounted for.
 */
export function creditAging(jobs: Job[], today: string): { buckets: AgingBucket[]; total: number; count: number } {
  const order: AgingKey[] = ['overdue', 'today', 'within7', 'within14', 'within30', 'later', 'undated'];
  const map = new Map<AgingKey, AgingBucket>(order.map(key => [key, { key, amount: 0, count: 0 }]));
  const dayMs = 86_400_000;
  let count = 0;
  for (const job of jobs) {
    if (!(job.pending > 0) || job.isPosted === false) continue;
    count += 1;
    for (const entry of getJobPendingEntries(job)) {
      const due = entry.dueDate || payDayOf(job);
      let key: AgingKey = 'undated';
      if (due) {
        const days = Math.round((toDate(due).getTime() - toDate(today).getTime()) / dayMs);
        key = days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 7 ? 'within7' : days <= 14 ? 'within14' : days <= 30 ? 'within30' : 'later';
      }
      const b = map.get(key) as AgingBucket;
      b.amount += entry.amount;
      b.count += 1;
    }
  }
  const buckets = order.map(key => map.get(key) as AgingBucket).filter(b => (b.key !== 'later' && b.key !== 'undated') || b.amount > 0);
  return { buckets, total: buckets.reduce((s, b) => s + b.amount, 0), count };
}
