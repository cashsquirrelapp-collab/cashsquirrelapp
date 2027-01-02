import { BILLING_PERIOD_KEYS, type AccountPlanStatus, type BillingPeriodCounts, type BillingPeriodKey } from '../../../shared/adminAnalytics.js';
import { LICENCE_PERIOD } from '../../../shared/salesSystem.js';

// Which round each paying member pays in (owner, 2026-12-09: "ทำระบบรู้ว่าใครจ่ายแบบรายปีกี่คน จ่ายรายเดือนกี่คน จ่าย 3 เดือน
// กี่คน"). Read from the orders the app already keeps; nothing new is stored:
// 1. a card that renews by itself: the cycle running today, and the period of the order it belongs to;
// 2. a one-time payment (QR or card): the paid order whose time covers today, the latest bought first;
// 3. the old Stripe monthly subscription (plan pro_monthly / plus_monthly): a month;
// 4. anything else that is paid ('other'): an end date an admin set by hand.

export type PeriodOrderRow = {
  user_id: string; status: string; livemode: boolean;
  period?: string | null; paid_at?: string | null; entitled_until?: string | null;
};
export type PeriodCycleRow = {
  user_id: string; refunded: boolean;
  period_start?: string | null; period_end?: string | null;
  cashflow_prepaid_orders: { livemode: boolean; period?: string | null };
};
export type PeriodAccount = { userId: string; planStatus: AccountPlanStatus; plan: string | null };

const ORDER_PERIODS = new Set<string>(['month', 'quarter', 'halfYear', 'year']);
const orderPeriod = (value: string | null | undefined): BillingPeriodKey | null => (value && ORDER_PERIODS.has(value) ? value as BillingPeriodKey : null);
const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

function groupByUser<T extends { user_id: string }>(rows: T[]): Map<string, T[]> {
  const byUser = new Map<string, T[]>();
  for (const row of rows) {
    const bucket = byUser.get(row.user_id);
    if (bucket) bucket.push(row); else byUser.set(row.user_id, [row]);
  }
  return byUser;
}

export function billingPeriodsOf(accounts: PeriodAccount[], orders: PeriodOrderRow[], cycles: PeriodCycleRow[], now: number): {
  byUser: Map<string, BillingPeriodKey>; counts: BillingPeriodCounts;
} {
  const counts = Object.fromEntries(BILLING_PERIOD_KEYS.map(key => [key, { pro: 0, plus: 0 }])) as BillingPeriodCounts;
  const byUser = new Map<string, BillingPeriodKey>();
  const cyclesByUser = groupByUser(cycles.filter(cycle => cycle.cashflow_prepaid_orders?.livemode === true && !cycle.refunded
    && time(cycle.period_end) > now && !(time(cycle.period_start) > now)));
  // ซื้อขาด ('once', shared/salesSystem.ts) is no round of a plan: a Pro member who also has it is counted by the plan.
  const ordersByUser = groupByUser(orders.filter(order => order.livemode && order.status === 'paid' && order.period !== LICENCE_PERIOD && time(order.entitled_until) > now));
  for (const account of accounts) {
    if (account.planStatus !== 'pro' && account.planStatus !== 'plus') continue;
    const cycle = (cyclesByUser.get(account.userId) ?? []).sort((a, b) => time(b.period_end) - time(a.period_end))[0];
    const order = (ordersByUser.get(account.userId) ?? []).sort((a, b) => (time(b.paid_at) || 0) - (time(a.paid_at) || 0))[0];
    const period = orderPeriod(cycle?.cashflow_prepaid_orders.period) ?? orderPeriod(order?.period)
      ?? (account.plan === 'pro_monthly' || account.plan === 'plus_monthly' ? 'month' : 'other');
    byUser.set(account.userId, period);
    counts[period][account.planStatus] += 1;
  }
  return { byUser, counts };
}
