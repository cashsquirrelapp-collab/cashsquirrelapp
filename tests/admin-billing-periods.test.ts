import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billingPeriodsOf, type PeriodAccount, type PeriodCycleRow, type PeriodOrderRow } from '../backend/src/services/adminBillingPeriods.js';
import { payersIn, percentOf, shownBillingPeriods } from '../frontend/src/features/groups/adminBillingPeriodList.js';
import type { AdminAnalyticsAccount } from '../shared/adminAnalytics.js';

// Paying members by round (owner, 2026-12-09: "ใครจ่ายรายปีกี่คน จ่ายรายเดือนกี่คน จ่าย 3 เดือนกี่คน").

const now = Date.parse('2026-12-09T12:00:00Z');
const later = (days: number) => new Date(now + days * 86_400_000).toISOString();
const earlier = (days: number) => new Date(now - days * 86_400_000).toISOString();
const order = (user_id: string, period: string, paidDaysAgo: number, endsInDays: number, extra: Partial<PeriodOrderRow> = {}): PeriodOrderRow => ({
  user_id, period, status: 'paid', livemode: true, paid_at: earlier(paidDaysAgo), entitled_until: later(endsInDays), ...extra,
});
const cycle = (user_id: string, period: string, extra: Partial<PeriodCycleRow> = {}): PeriodCycleRow => ({
  user_id, refunded: false, period_start: earlier(5), period_end: later(25), cashflow_prepaid_orders: { livemode: true, period }, ...extra,
});
const paid = (userId: string, planStatus: 'pro' | 'plus' = 'pro', plan = `${planStatus}_prepaid`): PeriodAccount => ({ userId, planStatus, plan });

test('each paying member is counted once, in the round of the order that covers today', () => {
  const { byUser, counts } = billingPeriodsOf([
    paid('month-qr'), paid('quarter-plus', 'plus'), paid('year-pro'), paid('card-month'), paid('card-year', 'plus'),
  ], [
    order('month-qr', 'month', 3, 27),
    order('quarter-plus', 'quarter', 10, 80),
    order('year-pro', 'year', 30, 335),
  ], [
    cycle('card-month', 'month'),
    cycle('card-year', 'year'),
  ], now);
  assert.equal(byUser.get('month-qr'), 'month');
  assert.equal(byUser.get('quarter-plus'), 'quarter');
  assert.equal(byUser.get('year-pro'), 'year');
  assert.equal(byUser.get('card-month'), 'month');
  assert.equal(byUser.get('card-year'), 'year');
  assert.deepEqual(counts.month, { pro: 2, plus: 0 });
  assert.deepEqual(counts.quarter, { pro: 0, plus: 1 });
  assert.deepEqual(counts.year, { pro: 1, plus: 1 });
  assert.deepEqual(counts.other, { pro: 0, plus: 0 });
});

test('a later purchase wins over an earlier one still running, and ended, refunded or test orders do not count', () => {
  const { byUser } = billingPeriodsOf([paid('upgraded'), paid('only-old'), paid('refunded'), paid('test-mode')], [
    order('upgraded', 'month', 20, 10),
    order('upgraded', 'year', 2, 360),
    order('only-old', 'year', 400, -35),
    order('refunded', 'year', 5, 360, { status: 'refunded' }),
    order('test-mode', 'quarter', 5, 85, { livemode: false }),
  ], [
    cycle('only-old', 'quarter', { period_start: earlier(100), period_end: earlier(10) }),
    cycle('refunded', 'month', { refunded: true }),
  ], now);
  assert.equal(byUser.get('upgraded'), 'year');
  assert.equal(byUser.get('only-old'), 'other');
  assert.equal(byUser.get('refunded'), 'other');
  assert.equal(byUser.get('test-mode'), 'other');
});

test('the old Stripe monthly subscription is a month; an end date set by an admin is other; free and granted are left out', () => {
  const { byUser, counts } = billingPeriodsOf([
    paid('old-stripe', 'pro', 'pro_monthly'), paid('old-plus', 'plus', 'plus_monthly'), paid('manual', 'pro', 'pro_manual'),
    { userId: 'granted', planStatus: 'admin', plan: 'admin_grant' }, { userId: 'free', planStatus: 'free', plan: null },
    { userId: 'trial', planStatus: 'trial', plan: null },
  ], [order('free', 'year', 400, -35)], [], now);
  assert.equal(byUser.get('old-stripe'), 'month');
  assert.equal(byUser.get('old-plus'), 'month');
  assert.equal(byUser.get('manual'), 'other');
  assert.equal(byUser.has('granted'), false);
  assert.equal(byUser.has('free'), false);
  assert.equal(byUser.has('trial'), false);
  assert.deepEqual(counts.month, { pro: 1, plus: 1 });
  assert.deepEqual(counts.other, { pro: 1, plus: 0 });
});

test('the page always shows a month, 3 months and a year, and 6 months or an admin date only when someone has one', () => {
  const none = { pro: 0, plus: 0 };
  assert.deepEqual(shownBillingPeriods({ month: none, quarter: none, halfYear: none, year: none, other: none }), ['month', 'quarter', 'year']);
  assert.deepEqual(shownBillingPeriods({ month: none, quarter: none, halfYear: { pro: 1, plus: 0 }, year: none, other: { pro: 0, plus: 2 } }),
    ['month', 'quarter', 'year', 'halfYear', 'other']);
  const account = (userId: string, billingPeriod: AdminAnalyticsAccount['billingPeriod'], currentPeriodEnd: string) =>
    ({ userId, displayName: userId, billingPeriod, currentPeriodEnd }) as AdminAnalyticsAccount;
  const people = payersIn([account('b', 'year', later(200)), account('a', 'year', later(20)), account('c', 'month', later(5))], 'year');
  assert.deepEqual(people.map(item => item.userId), ['a', 'b']);
});

test('each round reads as a percent of everyone who pays and of everyone who signed up', () => {
  assert.equal(percentOf(1, 75), '1.3%');
  assert.equal(percentOf(2, 75), '2.7%');
  assert.equal(percentOf(2, 5), '40%');
  assert.equal(percentOf(5, 5), '100%');
  assert.equal(percentOf(0, 75), '0%');
  assert.equal(percentOf(3, 0), '0%');
});
