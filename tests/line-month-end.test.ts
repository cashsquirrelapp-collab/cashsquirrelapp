import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Goal } from '../shared/types.ts';
import { applyMonthEndPlan, lastDayOfMonth, monthEndPlan, proportionalSplit } from '../shared/goalSplit.ts';
import { biggestSpending, buildMonthEndCard, handleMonthGoalTap, type MonthGoalDeps } from '../backend/src/services/lineMonthEnd.ts';
import { lineEventCommand } from '../backend/src/handlers/line-webhook.ts';
import { proportionalSplit as fromPage } from '../frontend/src/features/goals/SplitTab.tsx';

process.env.APP_URL = 'https://krarok.com';
const goal = (id: string, pct: number, current = 0, target = 100000, history: Goal['history'] = []): Goal =>
  ({ id, name: `เป้า ${id}`, type: 'save', target, current, deadline: '2027-12-31', emoji: '', icon: 'piggy', bg: '#FFF1E8', acc: '#C24A16', allocatedPercentage: pct, history } as Goal);
const summary = (received: number, variableExpense: number) => ({ received, variableExpense, fixedExpenseCalculated: 0 } as never);
const json = (message: unknown) => JSON.stringify(message);

test('the goals page and the month-end card split money with one rule', () => {
  assert.equal(fromPage, proportionalSplit);
  const plan = monthEndPlan([goal('a', 60), goal('b', 30)], 10000, '2026-11');
  assert.deepEqual(plan.allocations, { a: 6000, b: 3000 });
  assert.equal(plan.remainder, 1000);
  assert.equal(lastDayOfMonth('2026-11'), '2026-11-30');
  assert.equal(lastDayOfMonth('2028-02'), '2028-02-29');
});

test('the deposits count against the reported month, once', () => {
  const goals = [goal('a', 50), goal('b', 50)];
  const plan = monthEndPlan(goals, 8000, '2026-11');
  const changed = applyMonthEndPlan(goals, plan.allocations, '2026-11', new Date('2026-12-01T01:00:00Z'));
  assert.equal(changed.length, 2);
  assert.equal(changed[0].current, 4000);
  assert.deepEqual({ ...changed[0].history![0], createdAt: undefined }, { id: 'monthend-2026-11-a', type: 'deposit', amount: 4000, date: '2026-11-30',
    reason: 'จัดสรรกำไรสุทธิประจำเดือน', createdAt: undefined, deductedFromCash: true });
  const again = monthEndPlan(changed, 8000, '2026-11');
  assert.equal(again.done, true);
  assert.equal(again.total, 0);
  // Money moved on the goals page that month is not split a second time.
  const partly = monthEndPlan([goal('a', 100, 3000, 100000, [{ id: 't', type: 'deposit', amount: 3000, date: '2026-11-12', reason: 'x', deductedFromCash: true }])], 8000, '2026-11');
  assert.equal(partly.pool, 5000);
  assert.equal(partly.total, 5000);
});

test('profit: the card shows the split and asks, with แบ่งเข้าเป้าหมาย and ไม่ต้อง', () => {
  const card = json(buildMonthEndCard({ monthKey: '2026-11', monthLabel: 'พฤศจิกายน 2569', summary: summary(30000, 10000),
    goals: [goal('trip', 60), goal('cam', 40)], expenses: [], report: { label: 'ดาวน์โหลดไฟล์ Excel', uri: 'https://krarok.com/api/download-report?x=1' } }));
  assert.match(card, /เดือนนี้มีกำไร/);
  assert.match(card, /฿ 20,000/);
  assert.match(card, /เป้า trip · 60%/);
  assert.match(card, /฿ 12,000/);
  assert.match(card, /monthgoal:split:2026-11/);
  assert.match(card, /monthgoal:skip:2026-11/);
  assert.match(card, /ดาวน์โหลดไฟล์ Excel/);
});

test('profit without goals: a way to set one up instead of the question', () => {
  const card = json(buildMonthEndCard({ monthKey: '2026-11', monthLabel: 'พฤศจิกายน 2569', summary: summary(30000, 10000), goals: [], expenses: [], report: null }));
  assert.doesNotMatch(card, /monthgoal:/);
  assert.match(card, /ตั้งเป้าหมาย/);
  assert.match(card, /https:\/\/krarok\.com\/split/);
});

test('loss: how much, said plainly, and where most of the money went', () => {
  const expenses = [{ amount: 9000, date: '2026-11-03', category: 'อุปกรณ์' }, { amount: 4000, date: '2026-11-05', category: 'อาหาร' }, { amount: 2000, date: '2026-11-09', category: 'อาหาร' }];
  assert.deepEqual(biggestSpending(expenses), { category: 'อุปกรณ์', amount: 9000 });
  const card = json(buildMonthEndCard({ monthKey: '2026-11', monthLabel: 'พฤศจิกายน 2569', summary: summary(10000, 15000), goals: [goal('a', 50)], expenses, report: null }));
  assert.match(card, /เดือนนี้ขาดทุน/);
  assert.match(card, /−฿ 5,000/);
  assert.match(card, /จ่ายมากที่สุด · อุปกรณ์/);
  assert.doesNotMatch(card, /monthgoal:/);
});

function deps(goals: Goal[], saved: Goal[][] = []): MonthGoalDeps {
  return {
    linked: async () => 'user-1',
    load: async () => ({ user: { goals, jobs: [{ id: 'j', name: 'งาน', value: 20000, received: 20000, payDate: '2026-11-10', installments: [{ id: 'i1', label: 'งวด 1', amount: 20000, dueDate: '2026-11-10', paidAt: '2026-11-10', status: 'paid' }] }], expenses: [], settings: {} },
      versions: Object.fromEntries(goals.map(g => [`cashflow_goals:${g.id}`, 3])) }),
    save: async (_user, changed) => { saved.push(changed); return true; },
    now: () => new Date('2026-12-01T02:00:00Z'),
  };
}

test('แบ่งเข้าเป้าหมาย saves the split once; ไม่ต้อง saves nothing', async () => {
  const saved: Goal[][] = [];
  const done = json(await handleMonthGoalTap('U1', 'monthgoal:split:2026-11', deps([goal('a', 50), goal('b', 25)], saved)));
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].map(g => g.current), [10000, 5000]);
  assert.match(done, /แบ่งกำไรเข้าเป้าหมายแล้ว/);
  assert.match(done, /คงเหลือ ไม่แบ่ง/);
  const twice = json(await handleMonthGoalTap('U1', 'monthgoal:split:2026-11', deps(saved[0].concat(goal('b0', 0)), saved)));
  assert.equal(saved.length, 1);
  assert.match(twice, /แบ่งเข้าเป้าหมายไปแล้ว/);
  const skip = json(await handleMonthGoalTap('U1', 'monthgoal:skip:2026-11', deps([goal('a', 50)], saved)));
  assert.equal(saved.length, 1);
  assert.match(skip, /ยังไม่แบ่งเข้าเป้าหมาย/);
  // A month that has not ended is never split.
  assert.equal(await handleMonthGoalTap('U1', 'monthgoal:split:2026-12', deps([goal('a', 50)], saved)), null);
  assert.equal(await handleMonthGoalTap('U1', 'something else', deps([goal('a', 50)], saved)), null);
});

test('the webhook passes the taps through, and only Pro gets the new card', () => {
  const tap = (data: string) => lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data } } as never);
  assert.equal(tap('monthgoal:split:2026-11'), 'monthgoal:split:2026-11');
  assert.equal(tap('monthgoal:skip:2026-11'), 'monthgoal:skip:2026-11');
  const job = readFileSync(new URL('../backend/src/handlers/send-monthly-report.ts', import.meta.url), 'utf8');
  assert.match(job, /tier === 'pro'\s*\?\s*buildMonthEndCard/);
  assert.match(job, /PLAN_LIMITS\[tier\]\.proReminders/);
});

test('emails: the 08:00 reminder goes by email only to accounts without LINE, and no welcome email is sent', () => {
  const digest = readFileSync(new URL('../backend/src/handlers/send-overdue-digest.ts', import.meta.url), 'utf8');
  assert.match(digest, /recipient && !notifSettings\.lineUserId && \(attentionJobs\.length \|\| deliveries\.length\)/);
  const gmail = readFileSync(new URL('../backend/src/services/gmail.ts', import.meta.url), 'utf8');
  const auth = readFileSync(new URL('../backend/src/handlers/auth.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(gmail + auth, /SignupWelcome|ยินดีต้อนรับสู่(?:กระรอกตุนเงิน| Krarok)/);
  // Confirmation and security emails stay.
  assert.match(gmail, /sendSignupConfirmationEmail/);
  assert.match(auth, /รหัสยืนยันการเข้าสู่ระบบ/);
});
