import type { AdminAnalyticsAccount, BillingPeriodCounts, BillingPeriodKey } from '../../../../shared/adminAnalytics';

// Shared by the computer/iPad panel (AdminBillingPeriods.tsx) and the phone admin page: which rounds to show and who pays
// in each. A month, 3 months and a year always show; 6 months (closed) and an admin's own end date only when someone has one.

const MAIN: BillingPeriodKey[] = ['month', 'quarter', 'year'];

export function shownBillingPeriods(counts: BillingPeriodCounts): BillingPeriodKey[] {
  const extra = (['halfYear', 'other'] as const).filter(key => counts[key].pro + counts[key].plus > 0);
  return [...MAIN, ...extra];
}

/** Soonest to end first, so the ones to watch for renewal come first. */
export function payersIn(accounts: AdminAnalyticsAccount[], period: BillingPeriodKey): AdminAnalyticsAccount[] {
  return accounts.filter(account => account.billingPeriod === period)
    .sort((a, b) => (a.currentPeriodEnd || '').localeCompare(b.currentPeriodEnd || '') || a.displayName.localeCompare(b.displayName));
}
