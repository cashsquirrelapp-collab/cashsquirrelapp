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

/** A part of a whole as a percent, one decimal at most ("2.7%"); "0%" when there is nothing to divide by. The owner reads
 *  each round against everyone who pays and against everyone who signed up (2026-12-09: "75 คน มีคนสมัคร 1 คน คิดเป็นกี่
 *  เปอร์เซ็นต์ใน 75 คน"). */
export function percentOf(part: number, whole: number, locale = 'th-TH'): string {
  if (!whole || part <= 0) return '0%';
  return `${((part / whole) * 100).toLocaleString(locale, { maximumFractionDigits: 1 })}%`;
}
