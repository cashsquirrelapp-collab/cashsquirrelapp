import type { Job } from './types.js';
import { getJobPaymentEntries, getJobScheduledPendingEntries } from './installmentPayments.js';
import { jobWhtAmount, roundMoney } from './wht.js';

export interface JobRow {
  id: string;
  name: string;
  type?: string;
  client?: string;
  value: number;
  received: number;
  pending?: number;
  status?: string;
  creditTerm?: number;
  startDate?: string;
  postDate?: string;
  payDate: string | null;
  dueDate?: string | null;
  whtRate?: number;
  whtAmount?: number;
  note?: string;
  isPosted?: boolean;
  paymentStatus?: string;
  depositDate?: string | null;
  depositAmount?: number;
  installments?: Array<{
    id: string;
    label: string;
    amount: number;
    dueDate: string | null;
    paidAt: string | null;
    status: 'pending' | 'paid';
  }>;
}

export interface ExpenseRow {
  name?: string;
  category?: string;
  amount: number;
  date: string;
  note?: string;
}

export interface GoalRow {
  allocatedPercentage?: number;
  history?: Array<{
    type: 'deposit' | 'withdraw';
    amount: number;
    date: string;
    deductedFromCash?: boolean;
  }>;
}

export interface FixedItemRow {
  name: string;
  amount: number;
}

export interface SettingsRow {
  monthlyExpense?: number;
  fixedExpenseItems?: FixedItemRow[];
  monthlyRevenueGoal?: number;
  savingsPercentage?: number;
}

export interface MonthlySummary {
  income: number;
  received: number;
  /** All dated expenses, including recurring bills already recorded as paid. */
  variableExpense: number;
  cashGoalDeductions: number;
  /** Configured recurring costs not already covered by a dated payment; included in profit. */
  fixedExpenseCalculated: number;
  /** Profit after subtracting cash-funded savings; not the net profit shown on the dashboard. */
  netFlow: number;
  receivedAfterVariableExpense: number;
  actualSavings: number;
}

/** The app's monthly profit includes recurring costs, but never savings allocations. */
export function monthlyProfitSummary(s: Pick<MonthlySummary, 'received' | 'variableExpense' | 'fixedExpenseCalculated'>) {
  const totalExpense = roundMoney(s.fixedExpenseCalculated + s.variableExpense);
  return { received: roundMoney(s.received), totalExpense, netProfit: roundMoney(s.received - totalExpense) };
}

// Bangkok is UTC+7 with no DST; a fixed offset is enough to get "today" right locally.
export function nowInBangkok(): Date {
  const now = new Date();
  return new Date(now.getTime() + 7 * 60 * 60 * 1000);
}

export function currentMonthKey(): string {
  const bkk = nowInBangkok();
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function previousMonthKey(): string {
  const bkk = nowInBangkok();
  const d = new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function dateKeyInMonth(dateStr: string | undefined | null, monthKey: string): boolean {
  return !!dateStr && dateStr.substring(0, 7) === monthKey;
}

// Ticking "รายจ่ายประจำทุกเดือน" on a logged expense also adds it as a fixed item, so a dated
// expense named like a fixed item is that bill's actual payment for the month: its fixed line is
// skipped instead of counting the same bill twice.
/**
 * YYYY-MM of the account's earliest dated record (job start/delivery/payment or expense), or
 * null when there is none. Fixed monthly costs only count from this month on: months before
 * the account existed must not show rent or subscriptions as spent.
 */
export function firstActivityMonth(
  jobs: Job[],
  expenses: { date?: string | null }[],
): string | null {
  const dates = [
    ...jobs.flatMap(job => [job.startDate, job.postDate, ...getJobPaymentEntries(job).map(entry => entry.date)]),
    ...expenses.map(expense => expense.date),
  ].filter((date): date is string => typeof date === 'string' && /^\d{4}-\d{2}/.test(date)).sort();
  return dates[0]?.slice(0, 7) ?? null;
}

/**
 * Every account used to start with a fixed monthly cost of 12,000 ฿ it never set (sampleData before 2026-10-31). The owner
 * (2026-10-31): "ค่าใช้จ่ายที่ตั้งให้อัตโนมัติทุกบัญชี 12,000 ลบออกเลย ให้เหลือ 0 ... ผู้ใช้อยากเซตเองก็ให้เขาไปเซตเอง".
 * Costs a person sets are always items (Settings, เลขากระรอก), so 12,000 with no items is that old default: it counts as 0.
 */
export const OLD_DEFAULT_MONTHLY_EXPENSE = 12000;
export function ownMonthlyExpense(monthlyExpense: number | undefined, fixedItems: FixedItemRow[] | undefined): number {
  if (fixedItems?.length) return monthlyExpense || 0;
  return monthlyExpense === OLD_DEFAULT_MONTHLY_EXPENSE ? 0 : monthlyExpense || 0;
}

export function fixedExpenseForMonth(
  monthlyExpense: number | undefined,
  fixedItems: FixedItemRow[] | undefined,
  monthExpenseNames: Array<string | undefined>,
): number {
  if (!fixedItems?.length) return ownMonthlyExpense(monthlyExpense, fixedItems);
  const logged = new Set(monthExpenseNames.map((name) => (name || '').trim().toLowerCase()).filter(Boolean));
  return fixedItems.reduce((sum, item) => (logged.has(item.name.trim().toLowerCase()) ? sum : sum + (item.amount || 0)), 0);
}

export interface WorkValueBreakdown {
  /** Net of withholding tax: what these jobs pay out, so it lines up with the received/pending cards. */
  value: number;
  /** Contract value before withholding tax. */
  grossValue: number;
  count: number;
  /** Net money received this month from these jobs -- same entries as the "รับเงินจริง" card. */
  received: number;
  /** Net money due this month -- same entries as the "รอรับเงิน" card. */
  pending: number;
  /** Withholding tax deducted automatically: grossValue - value. */
  wht: number;
  /** Rest of these jobs' value that was received earlier or falls due in another month. */
  otherMonths: number;
}

// "มูลค่างานเดือนนี้": value after withholding tax of every job the งาน page lists under that month (jobMonthDate) -- the same entries the dashboard's received and pending cards count (pending
// includes scheduled WIP jobs). An installment job counts at its full value in each month it
// has a payment or due date in, not just that month's installment. value always equals
// received + pending + otherMonths so the banner can show where the number comes from.
/**
 * The date a job is listed under on the งาน page's month filter (frontend jobs/jobSort.ts uses it): work in progress by its
 * delivery date (else start date) until the money is all in (then the day it came, owner 2026-12-01: ฿1,000 received in
 * December while มูลค่างานเดือนนี้ said ฿0), delivered work by its payment date (the day the money came once paid), else delivery or
 * start date.
 */
export const jobMonthDate = (job: Job): string =>
  job.isPosted === false && !(job.received > 0 && job.pending <= 0 && job.payDate) ? job.postDate || job.startDate || ''
    : job.payDate || job.postDate || job.startDate || '';

export interface WorkValueRow {
  jobId: string;
  name: string;
  client: string;
  grossValue: number;
  wht: number;
  value: number;
  received: number;
  pending: number;
  otherMonths: number;
}

export function workValueRowsForMonth(jobs: Job[], monthKey: string): WorkValueRow[] {
  const rows: WorkValueRow[] = [];
  for (const job of jobs) {
    const paidThisMonth = getJobPaymentEntries(job).filter((entry) => dateKeyInMonth(entry.date, monthKey));
    const dueThisMonth = getJobScheduledPendingEntries(job).filter((entry) => dateKeyInMonth(entry.dueDate, monthKey));
    // Owner, 2026-11-25 ("12,000 ควรเป็นโปรเจกต์รวมของเดือนนี้", picked "นับตามเดือนของงาน"): a job counts in the month the
    // งาน page lists it under เดือนนี้ (jobMonthDate), once. A job paid in instalments counts in every month it has an
    // instalment paid or due, as before.
    const inMonth = job.installments?.length
      ? paidThisMonth.length > 0 || dueThisMonth.length > 0
      : dateKeyInMonth(jobMonthDate(job), monthKey);
    if (!inMonth) continue;
    const grossValue = job.value || 0;
    const wht = jobWhtAmount(job);
    const value = roundMoney(grossValue - wht);
    const received = paidThisMonth.reduce((sum, entry) => sum + entry.amount, 0);
    const pending = dueThisMonth.reduce((sum, entry) => sum + entry.amount, 0);
    rows.push({ jobId: job.id, name: job.name, client: job.client || '', grossValue, wht, value, received, pending, otherMonths: value - received - pending });
  }
  return rows;
}

export function workValueForMonth(jobs: Job[], monthKey: string): WorkValueBreakdown {
  return workValueRowsForMonth(jobs, monthKey).reduce<WorkValueBreakdown>((acc, row) => ({
    value: acc.value + row.value,
    grossValue: acc.grossValue + row.grossValue,
    count: acc.count + 1,
    received: acc.received + row.received,
    pending: acc.pending + row.pending,
    wht: acc.wht + row.wht,
    otherMonths: acc.otherMonths + row.otherMonths,
  }), { value: 0, grossValue: 0, count: 0, received: 0, pending: 0, wht: 0, otherMonths: 0 });
}

export function jobsInMonth(jobs: JobRow[], monthKey: string): JobRow[] {
  return jobs.filter((job) =>
    getJobPaymentEntries(job as Job).some(entry => dateKeyInMonth(entry.date, monthKey))
    || getJobScheduledPendingEntries(job as Job).some(entry => dateKeyInMonth(entry.dueDate, monthKey))
  );
}

export function expensesInMonth(expenses: ExpenseRow[], monthKey: string): ExpenseRow[] {
  return expenses.filter((e) => dateKeyInMonth(e.date, monthKey));
}

// Shared by the dashboard and LINE. Income uses the same dated payment entries as the app;
// recurring costs are included from the account's first active month and counted only once.
export function computeMonthlySummary(
  jobs: JobRow[],
  expenses: ExpenseRow[],
  goals: GoalRow[],
  settings: SettingsRow,
  monthKey: string
): MonthlySummary {
  const totalAllocatedPct = goals.reduce((sum, g) => sum + (g.allocatedPercentage || 0), 0);
  const savingsPct = totalAllocatedPct > 0 ? totalAllocatedPct : (settings.savingsPercentage || 40);

  const paymentJobs = jobs as Job[];
  const received = paymentJobs.flatMap(getJobPaymentEntries)
    .reduce((sum, entry) => dateKeyInMonth(entry.date, monthKey) ? sum + entry.amount : sum, 0);
  const pending = paymentJobs.flatMap(getJobScheduledPendingEntries)
    .reduce((sum, entry) => dateKeyInMonth(entry.dueDate, monthKey) ? sum + entry.amount : sum, 0);
  // This is the Dashboard's contract-value definition for the selected month. Using the gross
  // job value here drifted as soon as installment due/paid dates crossed month boundaries.
  const income = received + pending;

  const monthExpenses = expenses.filter((e) => dateKeyInMonth(e.date, monthKey));
  const variableExpense = monthExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  const cashGoalDeductions = goals.reduce((sum, goal) => sum + (goal.history || []).reduce((goalSum, tx) => (
    tx.type === 'deposit' && tx.deductedFromCash && dateKeyInMonth(tx.date, monthKey)
      ? goalSum + (tx.amount || 0)
      : goalSum
  ), 0), 0);

  const fixedCostsFrom = firstActivityMonth(paymentJobs, expenses) ?? currentMonthKey();
  const fixedExpenseCalculated = monthKey >= fixedCostsFrom
    ? fixedExpenseForMonth(settings.monthlyExpense, settings.fixedExpenseItems, monthExpenses.map((e) => e.name))
    : 0;
  const { netProfit } = monthlyProfitSummary({ received, variableExpense, fixedExpenseCalculated });
  const netFlow = roundMoney(netProfit - cashGoalDeductions);
  // Cash actually left in hand: money received minus money already spent on logged variable
  // expenses this month. fixedExpense is excluded here since it's a recurring budget line
  // (already reflected in netFlow's warning), not a dated transaction that's left the wallet yet.
  const receivedAfterVariableExpense = Math.max(0, received - variableExpense - cashGoalDeductions);
  const actualSavings = Math.round(receivedAfterVariableExpense * (savingsPct / 100));

  return { income, received, variableExpense, cashGoalDeductions, fixedExpenseCalculated, netFlow, receivedAfterVariableExpense, actualSavings };
}

export function formatCurrency(n: number): string {
  // The space after ฿ isn't just cosmetic -- LINE's Flex renderer visually collides the Thai
  // Baht glyph with an immediately-following digit (no space) into an overlapping mess, as seen
  // live in production notification cards. A space keeps the two glyphs apart everywhere this
  // is used (LINE messages, monthly report emails).
  return `฿ ${Math.round(n).toLocaleString('th-TH')}`;
}
