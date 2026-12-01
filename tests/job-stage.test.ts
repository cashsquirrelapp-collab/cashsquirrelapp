import assert from 'node:assert/strict';
import test from 'node:test';
import { finishedStage, finishedStageQuietly } from '../shared/jobStage';
import { jobMonthDate } from '../shared/monthlySummary';
import { applyFullPayment } from '../backend/src/services/lineDuePayments';

// Owner, 2026-12-01: "กดรับเงินแล้วแต่ยังสถานะกำลังทำ ... ถ้าได้เงินแล้วก็ต้องขึ้นรับเงินทั้งหมด".
test('money received in full finishes a job in progress; a delivered job is left as it is', () => {
  assert.deepEqual(finishedStage({ isPosted: false, postDate: '2026-11-30' }, '2026-12-01'), { isPosted: true, postDate: '2026-11-30' });
  assert.deepEqual(finishedStage({ isPosted: false }, '2026-12-01'), { isPosted: true, postDate: '2026-12-01' });
  assert.deepEqual(finishedStage({ isPosted: true, postDate: '2026-11-30' }, '2026-12-01'), {});
  assert.deepEqual(finishedStageQuietly({ isPosted: false, postDate: '2026-12-20' }, '2026-12-01'), {}, 'LINE and the sheet keep a delivery day still ahead');
});

const job = (over = {}) => ({ id: 'j', name: 'งาน', client: '', type: '', value: 1000, received: 0, pending: 1000, status: 'pending', paymentStatus: 'unpaid', creditTerm: 0,
  note: '', postDate: '2026-11-30', payDate: '2026-12-07', isPosted: false, ...over });

test('LINE ได้รับแล้ว finishes the job, the last instalment too', () => {
  const full = applyFullPayment(job() as never, undefined, '2026-12-01', 'now');
  assert.ok('job' in full && full.job.isPosted === true && full.job.payDate === '2026-12-01');
  const rows = [{ id: 'a', label: 'งวด 1', amount: 400, status: 'paid', paidAt: '2026-11-01' }, { id: 'b', label: 'งวด 2', amount: 600, status: 'pending', dueDate: '2026-12-01' }];
  const last = applyFullPayment(job({ status: 'installment', installments: rows, received: 400, pending: 600 }) as never, 'b', '2026-12-01', 'now');
  assert.ok('job' in last && last.full && last.job.isPosted === true);
});

test('a job paid in full counts in the month the money came, whatever its stage', () => {
  assert.equal(jobMonthDate(job({ received: 1000, pending: 0, status: 'done', payDate: '2026-12-01' }) as never), '2026-12-01');
  assert.equal(jobMonthDate(job() as never), '2026-11-30', 'still by its delivery day while unpaid');
  assert.equal(jobMonthDate(job({ pending: 0, payDate: '2026-12-01' }) as never), '2026-11-30', 'an old in-progress record with pending 0 and nothing received');
});
