import test from 'node:test';
import assert from 'node:assert/strict';
import type { Job } from '../shared/types';
import { buildReport, creditAging, jobsInBucket, periodStart } from '../frontend/src/features/report/reportData';

const job = (fields: Partial<Job>): Job => ({
  id: Math.random().toString(36).slice(2), name: 'งาน', type: 'Sponsored Post', client: 'A', value: 1000, received: 1000, pending: 0,
  status: 'paid', creditTerm: 0, payDate: null, note: '', startDate: '2026-01-01', ...fields,
});
const now = new Date(2026, 9, 2); // 2 Oct 2026

test('period start covers this month and the months before it', () => {
  assert.equal(periodStart('3', now), '2026-08-01');
  assert.equal(periodStart('12', now), '2025-11-01');
  assert.equal(periodStart('all', now), null);
});

test('income counts money received inside the period, ranked by client and type', () => {
  const jobs = [
    job({ client: 'DD', received: 3000, value: 3000, payDate: '2026-09-10', postDate: '2026-09-01' }),
    job({ client: 'DD', type: 'Video', received: 2000, value: 2000, payDate: '2026-10-01', postDate: '2026-09-20' }),
    job({ client: 'Skin', received: 1500, value: 1500, payDate: '2026-08-05', postDate: '2026-08-01' }),
    job({ client: 'Old', received: 9000, value: 9000, payDate: '2026-02-01', postDate: '2026-01-20' }),
  ];
  const r = buildReport(jobs, '3', now);
  assert.equal(r.totalReceived, 6500);
  assert.equal(r.jobCount, 3);
  assert.deepEqual(r.byClient.map(b => [b.key, b.received]), [['DD', 5000], ['Skin', 1500]]);
  assert.deepEqual(r.byType.map(b => [b.key, b.received, b.count]), [['Sponsored Post', 4500, 2], ['Video', 2000, 1]]);
  assert.deepEqual(r.months.map(m => [m.monthKey, m.received, m.paidJobs]), [['2026-08', 1500, 1], ['2026-09', 3000, 1], ['2026-10', 2000, 1]]);
  assert.ok(Math.abs(r.concentration - 5000 / 6500) < 1e-9);
  // Skin and DD both first appeared inside the period; nobody is a returning client here.
  assert.deepEqual(r.retention, { newClients: 2, newRevenue: 6500, repeatClients: 0, repeatRevenue: 0 });
  assert.equal(jobsInBucket(jobs, '3', 'client', 'DD', now).length, 2);
});

test('a client seen before the period counts as returning; all-time has no new/returning split', () => {
  const jobs = [
    job({ client: 'Old', received: 9000, payDate: '2026-02-01', postDate: '2026-01-20' }),
    job({ client: 'Old', received: 4000, payDate: '2026-09-15', postDate: '2026-09-10' }),
  ];
  assert.deepEqual(buildReport(jobs, '3', now).retention, { newClients: 0, newRevenue: 0, repeatClients: 1, repeatRevenue: 4000 });
  const all = buildReport(jobs, 'all', now);
  assert.equal(all.retention, null);
  assert.equal(all.months[0].monthKey, '2026-02');
  assert.equal(all.months.at(-1)?.monthKey, '2026-09');
});

test('an empty period reports zeros without dividing by zero', () => {
  const r = buildReport([], '6', now);
  assert.deepEqual([r.totalReceived, r.avgPerJob, r.avgPerClient, r.concentration, r.byClient.length], [0, 0, 0, 0, 0]);
  assert.equal(r.months.length, 6);
});

test('credit aging buckets money owed by due date and accounts for every baht', () => {
  const owed = (payDate: string | null, pending: number, extra: Partial<Job> = {}) =>
    job({ received: 0, pending, value: pending, payDate, postDate: payDate ?? undefined, status: 'pending', ...extra });
  const jobs = [
    owed('2026-09-20', 8000), owed('2026-10-02', 2500), owed('2026-10-08', 6000),
    owed('2026-10-15', 4500), owed('2026-10-30', 12000), owed('2026-12-01', 1000),
    owed('2026-10-05', 999, { isPosted: false }), // not delivered yet: not a receivable
  ];
  const a = creditAging(jobs, '2026-10-02');
  assert.deepEqual(a.buckets.map(b => [b.key, b.amount]), [
    ['overdue', 8000], ['today', 2500], ['within7', 6000], ['within14', 4500], ['within30', 12000], ['later', 1000],
  ]);
  assert.deepEqual([a.total, a.count], [34000, 6]);
});

// Owner, 2026-12-22: "อยากให้มันสามารถรายงานรายจ่ายได้ด้วย จะจำแนกออกเป็นหมวดหมู่…สิ้นปีหรือสิ้นเดือน…ใช้จ่ายไปกับหมวดหมู่ไหนบ้างเยอะมากที่สุด
// รายรับได้มาจากไหนเยอะมากที่สุด".
test('หมวดหมู่: one month or one year, expenses by category and income by job type, largest first', async () => {
  const { buildCategoryReport, shiftScope, UNCATEGORIZED } = await import('../frontend/src/features/report/reportData');
  const job = (id: string, type: string, entries: [string, number][]) => ({ id, name: id, type, client: 'ลูกค้า', value: entries.reduce((s, [, a]) => s + a, 0), received: 0, pending: 0,
    status: 'partial', installments: entries.map(([paidAt, amount], i) => ({ id: `${id}${i}`, label: `งวด ${i + 1}`, amount, status: 'paid', paidAt })) }) as any;
  const jobs = [job('a', 'ตัดต่อวิดีโอ', [['2026-12-03', 3000], ['2026-11-20', 1000]]), job('b', 'ถ่ายภาพ', [['2026-12-10', 5000]]), job('c', '', [['2026-12-15', 500]])];
  const spend = (category: string, amount: number, date: string) => ({ id: `${category}${date}`, name: 'x', category, amount, date }) as any;
  const expenses = [spend('อาหาร', 120, '2026-12-01'), spend('อาหาร', 80, '2026-12-20'), spend('Travel', 300, '2026-12-05'), spend('', 50, '2026-12-06'),
    spend('อาหาร', 999, '2026-11-30'), spend('ค่าอุปกรณ์/ซอฟต์แวร์', 0, '2026-12-07')];

  const dec = buildCategoryReport(jobs, expenses, '2026-12');
  assert.equal(dec.expense, 550);
  assert.equal(dec.expenseCount, 4);
  assert.deepEqual(dec.expenseBy.map(b => [b.key, b.received, b.count]), [['ค่าเดินทาง/น้ำมัน', 300, 1], ['อาหาร', 200, 2], [UNCATEGORIZED, 50, 1]]);
  assert.equal(dec.income, 8500);
  assert.deepEqual(dec.incomeBy.map(b => [b.key, b.received]), [['ถ่ายภาพ', 5000], ['ตัดต่อวิดีโอ', 3000], ['ยังไม่ระบุ', 500]]);

  const year = buildCategoryReport(jobs, expenses, '2026');
  assert.equal(year.expense, 1549);
  assert.equal(year.income, 9500);
  assert.equal(year.expenseBy[0].key, 'อาหาร');

  assert.equal(shiftScope('2026-01', -1), '2025-12');
  assert.equal(shiftScope('2026-12', 1), '2027-01');
  assert.equal(shiftScope('2026', -1), '2025');
});
