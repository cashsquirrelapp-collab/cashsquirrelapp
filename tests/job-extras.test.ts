import assert from 'node:assert/strict';
import test from 'node:test';
import type { Job, JobExtra } from '../shared/types.js';
import { addExtra, addPieceExtra, basePrice, countEach, countPiece, dropPieces, editExtra, extraAmount, extraItems, extrasEdit, extrasTotal, pieceAmount, pieceExtras, pieceTimes, pieceTotal, stageExtras, termsUsed, tidyTerms, withoutPiece } from '../shared/jobExtras.js';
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

// Owner, 2026-12-19: "กูเหมา 12 คลิปใช่ไหม ... คลิป 1 คลิป 2 คลิป 3 ไม่มีในการคิดเงินเพิ่มนะ สมมุติมันเกินดราฟที่ 3 แล้ว มันอยู่ไหนอ่ะ".
const clips = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `p-${index + 1}`, name: `คลิป ${index + 1}` }));
const lot = (over: Partial<Job> = {}) => job({ value: 60000, pending: 60000, parts: clips(12), ...over });
const condition = { name: 'ดราฟ', price: 300, free: 3, count: 0 };

test('in a lot one condition holds for every clip, each with its own count, and the money is the job\'s', () => {
  const first = addPieceExtra([], { ...condition, count: 5 }, ['p-1']), id = first[0].id;
  let held = saved(lot(), first);
  assert.deepEqual([held.value, held.pending, basePrice(held), pieceTotal(held, 'p-1'), pieceTotal(held, 'p-2')], [60600, 60600, 60000, 600, 0]);
  // clip 2 already has the condition, at nothing done
  assert.deepEqual(pieceExtras(held, 'p-2').map(extra => [extra.id, pieceTimes(extra, 'p-2')]), [[id, 0]]);
  held = saved(held, countPiece(held.extras!, id, 'p-2', 3));
  assert.equal(held.value, 60600, 'three on clip 2 are its own free ones, not spent by clip 1');
  held = saved(held, countPiece(held.extras!, id, 'p-2', 4));
  assert.deepEqual([held.value, pieceTotal(held, 'p-2'), extrasTotal(held)], [60900, 300, 900]);
  ok(held);
  // the same condition put on a third clip is the same line, not a second one
  const third = addPieceExtra(held.extras!, { ...condition, count: 4 }, ['p-3']);
  assert.deepEqual([third.length, third[0].each], [1, { 'p-1': 5, 'p-2': 4, 'p-3': 4 }]);
  // a new price holds for every clip
  assert.equal(saved(held, editExtra(held.extras!, id, { price: 500 })).value, 61500);
  assert.equal(saved(held, countPiece(held.extras!, id, 'p-1', 0)).value, 60300);
  assert.deepEqual(saved(held, editExtra(held.extras!, id, { free: 5 })).value, 60000);
});

test('an amount alone goes on the clip it is for, and is not shown on the others', () => {
  const travel = { name: 'ค่าเดินทาง', price: 500, free: 0, count: 1 }, held = saved(lot(), addPieceExtra([], travel, ['p-4']));
  assert.deepEqual([held.value, pieceExtras(held, 'p-4').length, pieceExtras(held, 'p-5').length], [60500, 1, 0]);
  assert.deepEqual(addPieceExtra(held.extras!, travel, ['p-4'])[0].each, { 'p-4': 2 }, 'given again: one more');
  const two = saved(held, addPieceExtra(held.extras!, travel, ['p-5']));
  assert.deepEqual(saved(two, dropPieces(two.extras!, ['p-4'], two.extras![0].id)).extras![0].each, { 'p-5': 1 });
  assert.deepEqual(dropPieces(held.extras!, ['p-4'], held.extras![0].id), [], 'the last one takes the line with it');
});

test('a condition first counted on the whole job can count clip by clip, and back, without losing what was done', () => {
  const held = saved(lot(), [drafts(6)]);
  const each = countEach(held.extras!, 'ex-aaaa', true, 'p-1');
  assert.deepEqual([each[0].each, extrasTotal({ extras: each })], [{ 'p-1': 6 }, 600]);
  const more = countPiece(each, 'ex-aaaa', 'p-2', 2), back = countEach(more, 'ex-aaaa', false)[0];
  assert.deepEqual([back.count, 'each' in back], [8, false]);
});

test('a clip deleted takes its money with it; a paid one leaves what was received', () => {
  const held = saved(lot(), countPiece(addPieceExtra([], { ...condition, count: 5 }, ['p-1']), '', 'p-1', 0));
  const gone = { ...held, ...withoutPiece(held, 'p-1', TODAY) };
  assert.deepEqual([gone.parts!.length, gone.value, gone.extras![0].each, gone.extras![0].free], [11, 60000, {}, 3], 'the condition stays for the others');
  assert.deepEqual(Object.keys(withoutPiece(held, 'p-2', TODAY)), ['parts'], 'nothing counted there: no money is touched');
  const part = { ...held, received: 60600, pending: 0, paymentStatus: 'partial' as const, status: 'partial', depositDate: TODAY, depositAmount: 60600 };
  assert.deepEqual(withoutPiece(part, 'p-1', TODAY).value ?? 60600, 60600);
  ok(gone);
});

test('a status that adds an amount shows on the clip it was added for, and comes off it alone', () => {
  const [stage] = tidyStages([{ id: 'st-d5', label: 'ดราฟ 5', tone: 2, charge: 300 }]);
  const one = stageExtras(lot(), stage, 'p-1')!, two = stageExtras({ extras: one }, stage, 'p-2')!;
  assert.deepEqual([pieceAmount(two[0], 'p-1'), pieceAmount(two[0], 'p-3'), pieceExtras({ extras: two }, 'p-2').length], [300, 0, 1]);
  const left = dropPieces(two, ['p-1'], two[0].id);
  assert.deepEqual([left[0].count, left[0].from], [1, ['p-2']]);
  assert.deepEqual(dropPieces(left, ['p-2'], two[0].id), []);
});

test('an invoice says which clips were charged, and still adds up to the job', () => {
  let extras = addPieceExtra([], { ...condition, count: 5 }, ['p-1']);
  extras = countPiece(extras, extras[0].id, 'p-4', 4);
  const held = saved(lot(), extras), items = extraItems(held);
  assert.deepEqual(items.map(item => [item.description, item.quantity, item.price]), [['ดราฟ (คลิป 1 ×2, คลิป 4)', 3, 300]]);
  assert.equal(basePrice(held) + items.reduce((sum, item) => sum + item.quantity * item.price, 0), held.value);
  const many = clips(40).reduce((all, part) => countPiece(all, all[0].id, part.id, 4), addPieceExtra([], condition, []));
  assert.match(extraItems({ extras: many, parts: clips(40) })[0].description, /คลิป 12 \+28\)$/);
});

test('a full lot of pieces, each counted to the most, is still a number the server takes', () => {
  const full = Array.from({ length: 100 }, (_, index) => `p-${index + 1}`).reduce((all, id) => countPiece(all, all[0].id, id, 500), addPieceExtra([], { ...condition, free: 0, price: 1 }, []));
  assert.equal(full[0].count, 9900);
  ok({ ...job(), extras: full });
  assert.throws(() => ok({ ...job(), extras: [{ ...full[0], each: { 'P 1': 2 } }] }));
  assert.throws(() => ok({ ...job(), extras: [{ ...full[0], each: { 'p-1': 2.5 } }] }));
});
