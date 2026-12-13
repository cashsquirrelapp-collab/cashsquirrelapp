import test from 'node:test';
import assert from 'node:assert/strict';
import { billReadCeiling, PRO_BILL_READS_FAIR_USE, spaceLabel, PLAN_LIMITS, isPaidTier, paidTierOfPlan, planTierOf, tierAtLeast } from '../shared/plans.js';
import { PLUS_PRICE, netAfterCardFee } from '../shared/proPricing.js';
import { VAULT_FREE_FILES } from '../shared/vault.js';
import { PLAN_COMPARE, PLAN_PITCH, pitchText } from '../shared/planPitch.js';
import { TIMED_REMINDER_LIMITS } from '../shared/jobReminders.js';

// Free / Plus / Pro (owner, 2026-11-15): what each plan gives, and which plan an account has, decided in one place.
const NOW = Date.parse('2026-11-20T05:00:00Z');
const later = new Date(NOW + 10 * 86400_000).toISOString();
const earlier = new Date(NOW - 86400_000).toISOString();

test('what each plan gives is what the owner agreed', () => {
  // 2026-12-03: plans told in things people recognise (bills, documents, space, Excel files), never tokens.
  assert.deepEqual(PLAN_LIMITS.free, { tokens: null, billReadsPerMonth: 10, pdfPagesPerFile: 5, documentsPerMonth: 10, vaultBytes: 100 * 1024 * 1024, vaultFiles: 1000, timedRemindersPerMonth: 5,
    excelImportsPerMonth: 1, sheets: true, brandDocuments: false, dailyReminders: false, proReminders: false, taxReminder: false, taxPage: false, proPages: false });
  assert.deepEqual(PLAN_LIMITS.plus, { tokens: 650, billReadsPerMonth: 50, pdfPagesPerFile: 10, documentsPerMonth: null, vaultBytes: 1024 * 1024 * 1024, vaultFiles: 1000, timedRemindersPerMonth: 20,
    excelImportsPerMonth: 5, sheets: true, brandDocuments: true, dailyReminders: true, proReminders: true, taxReminder: false, taxPage: false, proPages: false });
  assert.equal(PLAN_LIMITS.pro.tokens, 1650);
  assert.equal(PLAN_LIMITS.pro.billReadsPerMonth, null);
  assert.equal(PLAN_LIMITS.pro.pdfPagesPerFile, 20);
  assert.equal(billReadCeiling('pro'), PRO_BILL_READS_FAIR_USE);
  assert.equal(PLAN_LIMITS.pro.documentsPerMonth, null);
  // LINE reminders at a time picked (owner, 2026-12-11: "ฟรีเตือนได้แค่ 5 ครั้ง ... โปรเตือนได้ไม่จำกัด ... พลัสเตือนได้ 20 ครั้ง").
  assert.equal(PLAN_LIMITS.pro.timedRemindersPerMonth, null);
  assert.equal(spaceLabel(PLAN_LIMITS.pro.vaultBytes), '5 GB');
  assert.equal(spaceLabel(PLAN_LIMITS.free.vaultBytes), '100 MB');
  assert.ok(PLAN_LIMITS.pro.dailyReminders && PLAN_LIMITS.pro.proReminders && PLAN_LIMITS.pro.proPages && PLAN_LIMITS.pro.taxPage);
  // Pro only; back on with the new tax page (owner, 2026-12-06: "เปิดเตือนกลับ").
  assert.equal(PLAN_LIMITS.pro.taxReminder, true);
  // ฿99 a month for the owner after the card fee: ฿115 charged.
  assert.deepEqual(PLUS_PRICE, { price: 99, fee: 16, total: 115, months: 1 });
  assert.ok(netAfterCardFee(PLUS_PRICE.total) >= PLUS_PRICE.price);
});

test('the subscription row names the plan: plus_* is Plus, every other paid plan is Pro', () => {
  assert.equal(paidTierOfPlan('plus_prepaid'), 'plus');
  assert.equal(paidTierOfPlan('plus_monthly'), 'plus');
  for (const plan of ['pro_prepaid', 'pro_monthly', 'admin_grant', 'manual', null, undefined]) assert.equal(paidTierOfPlan(plan), 'pro', String(plan));
  assert.ok(isPaidTier('plus') && isPaidTier('pro') && !isPaidTier('free') && !isPaidTier('PLUS'));
});

test('which plan an account has now', () => {
  assert.equal(planTierOf({ sub: null, now: NOW }), 'free');
  assert.equal(planTierOf({ sub: { status: 'active', plan: 'plus_prepaid', current_period_end: later }, now: NOW }), 'plus');
  assert.equal(planTierOf({ sub: { status: 'active', plan: 'plus_monthly', current_period_end: later }, now: NOW }), 'plus');
  assert.equal(planTierOf({ sub: { status: 'active', plan: 'pro_prepaid', current_period_end: later }, now: NOW }), 'pro');
  // Ended, unpaid or taken away: Free.
  assert.equal(planTierOf({ sub: { status: 'active', plan: 'plus_prepaid', current_period_end: earlier }, now: NOW }), 'free');
  assert.equal(planTierOf({ sub: { status: 'past_due', plan: 'plus_monthly', current_period_end: later }, now: NOW }), 'free');
  assert.equal(planTierOf({ sub: { status: 'canceled', plan: 'admin_revoked', current_period_end: later }, trial: true, now: NOW }), 'free');
  // An owner's grant needs no end date; a trial and the staging owner are Pro, as before.
  assert.equal(planTierOf({ sub: { status: 'active', plan: 'admin_grant', current_period_end: null }, now: NOW }), 'pro');
  assert.equal(planTierOf({ sub: { status: 'active', plan: 'plus_prepaid', current_period_end: later }, trial: true, now: NOW }), 'pro');
  assert.equal(planTierOf({ sub: null, owner: true, now: NOW }), 'pro');
});

test('Pro reaches everything Plus has; Plus does not reach Pro', () => {
  assert.ok(tierAtLeast('pro', 'plus') && tierAtLeast('pro', 'pro') && tierAtLeast('plus', 'plus'));
  assert.ok(!tierAtLeast('plus', 'pro') && !tierAtLeast('free', 'plus'));
});

test('every plan card says how many LINE reminders at a set time it gives: Free 5, Plus 20, Pro no limit (owner, 2026-12-11)', () => {
  assert.deepEqual(TIMED_REMINDER_LIMITS, { free: 5, plus: 20, pro: null }, 'the limit the reminders keep is the one the cards tell');
  const row = PLAN_COMPARE.find(each => each.label === 'ตั้งเตือนใน LINE');
  assert.deepEqual(row?.values, { free: '5 ครั้ง', plus: '20 ครั้ง', pro: 'ไม่จำกัด' });
  assert.equal(PLAN_COMPARE[0], row, 'the reminders lead the card (owner, 2026-12-13)');
  assert.deepEqual(PLAN_COMPARE.find(each => each.label === 'ลงปฏิทินและนัดหมาย')?.values, { free: 'ไม่จำกัด', plus: 'ไม่จำกัด', pro: 'ไม่จำกัด' });
  assert.ok(PLAN_COMPARE.every(each => each.label.length <= 22), 'every label fits one line');
  assert.ok(PLAN_PITCH.free.lines.map(pitchText).includes('ตั้งเตือนใน LINE ตามเวลาที่เลือก 5 ครั้ง/เดือน'));
  assert.ok(PLAN_PITCH.plus.lines.map(pitchText).includes('ตั้งเตือนใน LINE ตามเวลาที่เลือก 20 ครั้ง/เดือน'));
  assert.ok(PLAN_PITCH.pro.lines.map(pitchText).includes('ตั้งเตือนใน LINE ตามเวลาที่เลือกไม่จำกัด'));
});
