import assert from 'node:assert/strict';
import test from 'node:test';
import type { Job, JobExtra } from '../shared/types.js';
import { addExtra, basePrice, editExtra, extraAmount, extraItems, extrasEdit, extrasTotal, stageExtras, termsUsed, tidyTerms } from '../shared/jobExtras.js';
import { editStage, tidyStages, workStagesOf } from '../shared/workStages.js';
import { getJobPaymentEntries } from '../shared/installmentPayments.js';
import { validateChanges } from '../shared/validation.js';
import { fieldsBefore, moneyEdit } from '../frontend/src/features/jobs/jobFieldEdits.js';
import { paymentOf } from '../frontend/src/features/calendar/boardData.js';

const TODAY = '2026-12-19';
const job = (over: Partial<Job> = {}): Job => ({ id: 'j1', name: 'งานตัวอย่าง', value: 5000, received: 0, pending: 5000, client: 'ร้านตัวอย่าง', type: 'งานอื่น', status: 'pending', creditTerm: 0, isPosted: false, postDate: '2026-12-25', payDate: '2026-12-25', note: '', ...over }) as Job;
const drafts = (count: number, over: Partial<JobExtra> = {}): JobExtra => ({ id: 'ex-aaaa', name: 'ดราฟ', price: 300, free: 4, count, ...over });
const saved = (from: Job, extras: JobExtra[]): Job => { const edit = extrasEdit(from, extras, TODAY); assert.ok(edit.patch, edit.problem); return { ...from, ...edit.patch }; };
const ok = (value: Job) => validateChanges([{ table: 'cashflow_jobs', id: value.id, op: 'set', version: 1, data: value }] as never);

test('past the 4th draft each draft is 300, and up to it nothing is', () => {
  assert.deepEqual([3, 4, 5, 6].map(count => extraAmount(drafts(count))), [0, 0, 300, 600]);
  const condition = extrasEdit(job(), [drafts(0)], TODAY);
  assert.deepEqual(condition.patch, { extras: [drafts(0)] }, 'a condition not reached changes no money');
  const sixth = saved(job(), [drafts(6)]);
  assert.deepEqual([sixth.value, sixth.pending, basePrice(sixth), extrasTotal(sixth)], [5600, 5600, 5000, 600]);
  const back = saved(sixth, [drafts(4)]);
  assert.deepEqual([back.value, back.pending], [5000, 5000]);
});

test('any amount at all is a line of its own, and what is typed is tidied', () => {
  assert.deepEqual(tidyTerms({ name: '  ค่า  เดินทาง ', price: 500.005, count: 1 }), { name: 'ค่า เดินทาง', price: 500.01, free: 0, count: 1 });
  assert.equal(tidyTerms({ name: 'ค่าเดินทาง', price: 0 }), null);
  assert.equal(tidyTerms({ name: ' ', price: 300 }), null);
  const list = addExtra(addExtra([], { name: 'ค่าเดินทาง', price: 500, free: 0, count: 1 }), { name: 'ดราฟ', price: 300, free: 4, count: 5 });
  assert.equal(extrasTotal({ extras: list }), 800);
  assert.equal(editExtra(list, list[0].id, { count: -3 })[0].count, 0);
});

test('withholding follows the whole price, and what was received stays', () => {
  const part = saved(job({ whtRate: 3, whtAmount: 150, received: 2000, pending: 2850, paymentStatus: 'partial', status: 'partial', depositDate: '2026-12-01', depositAmount: 2000 }), [drafts(6)]);
  assert.deepEqual([part.value, part.whtAmount, part.received, part.pending, part.paymentStatus], [5600, 168, 2000, 3432, 'partial']);
});

const paid = job({ received: 5000, pending: 0, status: 'done', paymentStatus: 'paid', payDate: '2026-12-10', isPosted: true, postDate: '2026-12-05', creditTerm: 7 });
test('a job paid in full is owed the new part, the money received staying on its day, and is paid again when it is taken off', () => {
  const owed = saved(paid, [drafts(5)]);
  assert.deepEqual([owed.value, owed.received, owed.pending, owed.status, owed.paymentStatus], [5300, 5000, 300, 'partial', 'partial']);
  assert.equal(owed.payDate, '2026-12-26', 'the credit term counts from the day it was added');
  assert.deepEqual(getJobPaymentEntries(owed).map(row => [row.amount, row.date]), [[5000, '2026-12-10']]);
  assert.equal(paymentOf(owed), 'partial');
  const settled = saved(owed, [drafts(4)]);
  assert.deepEqual([settled.value, settled.received, settled.pending, settled.status, settled.paymentStatus, settled.payDate], [5000, 5000, 0, 'done', 'paid', '2026-12-10']);
  assert.deepEqual(getJobPaymentEntries(settled).map(row => [row.amount, row.date]), [[5000, '2026-12-10']]);
  const undone = { ...owed, ...fieldsBefore(paid, extrasEdit(paid, [drafts(5)], TODAY).patch!) };
  assert.deepEqual([undone.value, undone.received, undone.pending, undone.payDate, undone.extras], [5000, 5000, 0, '2026-12-10', undefined]);
});

test('a deposit and the rest keep their two days when a part is added after both', () => {
  const owed = saved({ ...paid, depositDate: '2026-11-20', depositAmount: 2000 }, [drafts(5)]);
  assert.deepEqual(getJobPaymentEntries(owed).map(row => [row.amount, row.date]), [[2000, '2026-11-20'], [3000, '2026-12-10']]);
  assert.deepEqual([owed.received, owed.pending, owed.installments!.reduce((sum, row) => sum + row.amount, 0)], [5000, 300, 5300]);
  ok(owed);
});

const row = (id: string, amount: number, status: 'paid' | 'pending', day: string) => ({ id, label: id, amount, dueDate: day, paidAt: status === 'paid' ? day : null, status });
test('instalments: more goes on the last one to come, or on one of its own, and they always add up', () => {
  const split = job({ status: 'installment', received: 2000, pending: 3000, paymentStatus: 'partial', installments: [row('a', 2000, 'paid', '2026-12-01'), row('b', 1500, 'pending', '2026-12-20'), row('c', 1500, 'pending', '2027-01-20')] });
  const more = saved(split, [drafts(6)]);
  assert.deepEqual(more.installments!.map(item => item.amount), [2000, 1500, 2100]);
  assert.deepEqual([more.value, more.pending, more.payDate], [5600, 3600, '2026-12-20']);
  assert.deepEqual(saved(more, []).installments!.map(item => item.amount), [2000, 1500, 1500]);
  const all = job({ status: 'installment', received: 5000, pending: 0, paymentStatus: 'paid', installments: [row('a', 5000, 'paid', '2026-12-01')] });
  const extra = saved(all, [drafts(5)]);
  assert.deepEqual(extra.installments!.map(item => [item.amount, item.status]), [[5000, 'paid'], [300, 'pending']]);
  assert.deepEqual([extra.received, extra.pending, extra.paymentStatus], [5000, 300, 'partial']);
  const gone = saved(extra, []);
  assert.deepEqual([gone.installments!.length, gone.pending, gone.paymentStatus], [1, 0, 'paid']);
  ok(extra);
});

test('what is already received is never taken off, and the value is not typed under its extra lines', () => {
  const part = saved(job({ value: 300, pending: 300 }), [drafts(10)]);
  const deposit: Job = { ...part, received: 1500, pending: 600, paymentStatus: 'partial', depositDate: TODAY, depositAmount: 1500 };
  assert.equal(extrasEdit(deposit, [], TODAY).problem, 'received');
  assert.equal(moneyEdit(part, { value: 1000 }).problem, 'extras');
  const typed = { ...part, ...moneyEdit(part, { value: 3000 }).patch };
  assert.equal(basePrice(typed), 1200);
});

test('an old job in progress saved with nothing owed is owed its real price once its change is undone', () => {
  const old = job({ pending: 0 }), patch = extrasEdit(old, [drafts(5)], TODAY).patch!;
  assert.equal(patch.pending, 5300);
  assert.equal(fieldsBefore(old, patch).pending, 5000);
});

test('a status may hold an amount: a job gets it once, each piece once, and none is there until the person types it', () => {
  const stages = tidyStages([{ id: 'st-d5', label: 'ดราฟ 5', tone: 2, charge: 300 }, { id: 'st-d4', label: 'ดราฟ 4', tone: 1 }]);
  assert.equal(stages[1].charge, undefined);
  assert.equal(stageExtras(job(), stages[1]), null);
  const first = stageExtras(job(), stages[0])!;
  assert.deepEqual(first.map(({ id, ...rest }) => (void id, rest)), [{ name: 'ดราฟ 5', price: 300, count: 1, free: 0, stage: 'st-d5', from: ['job'] }]);
  const held = saved(job(), first);
  assert.equal(held.value, 5300);
  assert.equal(stageExtras(held, stages[0]), null, 'moved out and back: not again');
  const piece = stageExtras(held, stages[0], 'p-00000001')!;
  assert.deepEqual([piece.length, piece[0].count, piece[0].from], [1, 2, ['job', 'p-00000001']]);
  assert.equal(stageExtras({ extras: piece }, stages[0], 'p-00000001'), null);
  ok({ ...held, extras: piece });
  // Renaming or recolouring keeps the amount; 0 takes it away.
  assert.equal(editStage(stages, 'st-d5', { label: 'ดราฟเกิน', tone: 3 })[0].charge, 300);
  assert.equal('charge' in editStage(stages, 'st-d5', { charge: 0 })[0], false);
  assert.equal(workStagesOf({ workStages: editStage(stages, 'st-d4', { charge: 150 }) })[1].charge, 150);
});

test('a document tells the extra lines apart, and the lines add up to the job', () => {
  const held = saved(job(), [drafts(6), { id: 'ex-bbbb', name: 'ค่าเดินทาง', price: 500, free: 0, count: 1 }, drafts(2, { id: 'ex-cccc', name: 'แก้ปก' })]);
  const items = extraItems(held);
  assert.deepEqual(items.map(item => [item.description, item.quantity, item.price]), [['ดราฟ', 2, 300], ['ค่าเดินทาง', 1, 500]]);
  assert.equal(basePrice(held) + items.reduce((sum, item) => sum + item.quantity * item.price, 0), held.value);
});

test('a condition used on another job is offered once, the job\'s own and a status\'s left out', () => {
  const others = [{ id: 'a', extras: [drafts(6), drafts(1, { id: 'ex-dddd', name: 'ดราฟ 5', stage: 'st-d5', free: 0 })] }, { id: 'b', extras: [drafts(2, { price: 250 }), { id: 'ex-e', name: 'ค่าเดินทาง', price: 500, free: 0, count: 1 }] }];
  assert.deepEqual(termsUsed(others, { id: 'c' }), [{ name: 'ดราฟ', price: 300, free: 4 }, { name: 'ค่าเดินทาง', price: 500, free: 0 }]);
  assert.deepEqual(termsUsed(others, { id: 'c', extras: [drafts(1)] }).map(item => item.name), ['ค่าเดินทาง']);
});

test('the server takes the lines as they are and nothing else', () => {
  ok(saved(job(), [drafts(6)]));
  assert.throws(() => ok({ ...job(), extras: [{ ...drafts(1), price: -5 }] }));
  assert.throws(() => ok({ ...job(), extras: [{ ...drafts(1), note: 'x' } as never] }));
});
