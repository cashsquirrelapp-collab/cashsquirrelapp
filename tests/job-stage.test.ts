import assert from 'node:assert/strict';
import test from 'node:test';
import { asWorkStands, backToWork, closedWhole, finishedStage, finishedStageQuietly, jobsAsWorkStands } from '../shared/jobStage';
import { dueDay } from '../shared/deliveryDay.js';
import type { Job } from '../shared/types';
import { isAfterDelivery } from '../shared/workStages';
import { partAsJob } from '../shared/jobParts';
import { applyDelivered } from '../backend/src/services/lineDeliveryActions';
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

const STAGES = [{ id: 'st-1', label: 'Draft6' }, { id: 'st-2', label: 'กำลังทำ' }, { id: 'st-3', label: 'กำลังจัดส่ง' }];
// Owner, 2026-12-23, of a paid job at ส่งแล้ว 0/12 under ปิดงานแล้ว: "ทำไมกำลังทำ มันไม่ขึ้นโปรเจคกู".
const clips = (sent: number, total = 3) => Array.from({ length: total }, (_, at) => ({ id: `p${at}`, name: `คลิป ${at + 1}`, stage: 'st-1', ...(at < sent ? { sent: true, sentDate: '2026-12-10' } : {}) }));
const paid = (over = {}) => job({ received: 1000, pending: 0, status: 'done', paymentStatus: 'paid', isPosted: true, postDate: '2026-12-17', payDate: '2026-12-17', ...over }) as unknown as Job;

test('money received in full does not finish a job with pieces still to send, anywhere', () => {
  assert.deepEqual(finishedStage({ isPosted: false, parts: clips(2) }, '2026-12-17'), {});
  assert.deepEqual(finishedStageQuietly({ isPosted: false, parts: clips(0) }, '2026-12-17'), {});
  assert.deepEqual(finishedStage({ isPosted: false, parts: clips(3) }, '2026-12-17'), { isPosted: true, postDate: '2026-12-17' });
  const line = applyFullPayment(job({ parts: clips(1) }) as never, undefined, '2026-12-17', 'now');
  assert.ok('job' in line && line.job.isPosted === false && line.job.pending === 0);
});

test('a paid job saved as finished stands as work in progress until its pieces are out', () => {
  const shown = asWorkStands(paid({ parts: clips(0) }), STAGES);
  assert.equal(shown.isPosted, false);
  assert.deepEqual([shown.postDate, shown.sentBefore, dueDay(shown)], ['2026-12-17', '2026-12-17', ''], 'the day the money came is no deadline');
  const ahead = asWorkStands(paid({ parts: clips(0), postDate: '2026-12-28' }), STAGES);
  assert.deepEqual([ahead.sentBefore, dueDay(ahead)], [null, '2026-12-28'], 'a day after the payment is still the plan');
  assert.equal(jobMonthDate(shown), jobMonthDate(paid({ parts: clips(0) })), 'the money stays in its month');
  for (const same of [paid({ parts: clips(3) }), paid(), paid({ parts: clips(0), received: 400, pending: 600, paymentStatus: 'partial', status: 'partial' }), job({ parts: clips(0) }) as unknown as Job]) assert.equal(asWorkStands(same, STAGES), same);
  const list = [paid(), job() as unknown as Job];
  assert.equal(jobsAsWorkStands(list, STAGES), list);
});

// Owner, 2026-12-23, of clips ticked ส่งแล้ว when the job was closed: "พวกสถานะคลิปต่างๆ ที่กูยังไม่ได้ติ๊ก มึงอย่าติ๊กดิ".
test('the whole job said to be delivered ticks no piece; it is closed, and stays so when it is paid, until it is taken up again', () => {
  assert.deepEqual([closedWhole({ parts: clips(1) }), closedWhole({ parts: clips(3) }), closedWhole({})], [{ sentWhole: true }, {}, {}]);
  const before = clips(1), sent = applyDelivered(job({ parts: before }) as never, '2026-12-17T03:00:00.000Z');
  assert.ok(!('error' in sent) && sent.isPosted === true);
  assert.deepEqual(sent.parts, before);
  assert.equal(asWorkStands(sent as unknown as Job, STAGES), sent, 'delivered with money owed');
  const settled = applyFullPayment(sent as never, undefined, '2026-12-20', 'now');
  assert.ok('job' in settled);
  const closed = settled.job as unknown as Job;
  assert.deepEqual([asWorkStands(closed, STAGES).isPosted, closed.parts], [true, before]);
  assert.deepEqual(finishedStage({ isPosted: false, parts: before, ...closedWhole({ parts: before }) }, '2026-12-17'), { isPosted: true, postDate: '2026-12-17' }, 'เสร็จแล้ว chosen in the payment window');
  // Taken up again, the pieces say how the work goes once more.
  const again = asWorkStands({ ...closed, ...backToWork(closed) }, STAGES);
  assert.deepEqual([again.isPosted, again.sentWhole, again.parts], [false, false, before]);
  assert.equal(asWorkStands({ ...closed, isPosted: false }, STAGES).sentWhole, false, 'left on by any other way back to work');
  assert.equal(asWorkStands({ ...closed, workStage: 'st-1', workStageSent: true }, STAGES).isPosted, false, 'a status of the work chosen after it');
});

test('a piece not ticked is late only while its job is open', () => {
  const piece = { id: 'p', name: 'คลิป 1', date: '2026-12-20' };
  assert.deepEqual([dueDay(partAsJob(piece)), dueDay(partAsJob(piece, true)), partAsJob(piece, true).isPosted], ['2026-12-20', '', false]);
});

// Owner, 2026-12-23, of paid jobs at กำลังทำ and Draft6 under ปิดงานแล้ว: "ปรับสถานะกลับมาเป็นกำลังทำ มันไม่เด้งเข้าในหมวดกำลังทำเลย".
test('a delivered job set back to a status of the work is work in progress, paid or not; its money and its month stay', () => {
  for (const stage of ['st-1', 'st-2']) {
    const saved = paid({ workStage: stage, workStageSent: true, postDate: '2026-12-15', parts: clips(3) }), shown = asWorkStands(saved, STAGES);
    assert.deepEqual([shown.isPosted, shown.workStage, shown.workStageSent, shown.postDate, shown.received, shown.pending], [false, stage, false, '2026-12-15', 1000, 0]);
    assert.equal(jobMonthDate(shown), jobMonthDate(saved));
    assert.deepEqual([shown.sentBefore, dueDay(shown)], ['2026-12-15', ''], 'the day it went out is not the day it is late from');
  }
  const owed = asWorkStands(job({ isPosted: true, workStage: 'st-1', workStageSent: true }) as unknown as Job, STAGES);
  assert.deepEqual([owed.isPosted, owed.pending], [false, 1000]);
});

test('a status about after the delivery, one left from before it, or one no longer in the list leaves the job delivered', () => {
  for (const over of [{ workStage: 'st-3', workStageSent: true }, { workStage: 'st-1' }, { workStage: 'gone', workStageSent: true }]) { const same = paid(over); assert.equal(asWorkStands(same, STAGES), same); }
  for (const label of ['กำลังจัดส่ง', 'จัดส่งแล้ว', 'เสร็จแล้ว', 'งานเสร็จสมบูรณ์', 'จบงาน', 'ปิดงาน', 'ส่งแล้ว', 'รอวางบิล', 'รอโอน', 'รอลูกค้าโอนแล้ว', 'โพสต์แล้ว', 'Done', 'Completed', 'Posted']) assert.equal(isAfterDelivery({ label }), true, label);
  for (const label of ['กำลังทำ', 'Draft6', 'ดราฟ 3', 'รับบรีฟ', 'Approve', 'แก้งาน', 'ถ่ายเสร็จ', 'ยังไม่เสร็จ', 'ใกล้เสร็จ', 'รอจัดส่ง', 'รอลูกค้าตรวจ', 'ส่งดราฟแล้ว', 'รอโพสต์', 'Post production']) assert.equal(isAfterDelivery({ label }), false, label);
});

test('back in progress and delivered again, the status it was at does not take it up a second time', () => {
  const working = asWorkStands(job({ workStage: 'st-1', workStageSent: true }) as unknown as Job, STAGES);
  assert.equal(working.workStageSent, false);
  const sent = applyDelivered(working as never, '2026-12-17T03:00:00.000Z');
  assert.ok(!('error' in sent));
  assert.equal(asWorkStands(sent as unknown as Job, STAGES).isPosted, true);
});
