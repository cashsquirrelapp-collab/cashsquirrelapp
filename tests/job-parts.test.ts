import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Job, JobPart } from '../shared/types';
import { PARTS_MAX, PART_FILES_MAX, PART_NAME_MAX, PART_NOTE_MAX, addParts, editPart, movePart, partAsJob, partClosed, partNames, partStagePatch, partTickPatch, partsAllOut, partsOf, partsGroups, partsProgress, partsShown, pieceStageIdOf, withPartFields } from '../shared/jobParts';
import { PART_COLUMNS_MAX, PART_FIELDS_MAX, partColumnsOf, withColumn } from '../shared/jobColumns';
import { NO_STAGE, SENT_STAGE, stageIdOf } from '../shared/workStages';
import { validateChanges } from '../shared/validation';
import { canMoveJobEvent, jobMoveFor } from '../frontend/src/features/calendar/calendarMoves';

// งานย่อย (owner, 2026-12-19: "เขาเหมา 30 คลิป ... มันต้องแยกเป็นแต่ละโปรเจกต์ แต่ว่ามันเป็นเงินก้อนเดียวกัน"): the pieces of one job.

const job = (over: Partial<Job> = {}): Job => ({ id: 'lot', name: 'แพ็กเกจ', client: 'ลูกค้า ก', type: 'วิดีโอ', value: 30000, status: 'pending', received: 0, pending: 30000,
  creditTerm: 0, note: '', payDate: null, isPosted: false, ...over });
const clips = addParts([], { name: 'คลิป', count: 30 });
const save = (parts: unknown) => validateChanges([{ table: 'cashflow_jobs', id: 'lot', op: 'set', version: 1, data: { ...job(), parts } }] as never);

test('one name and a count make every piece, and later ones carry the numbers on', () => {
  assert.equal(clips.length, 30);
  assert.deepEqual([clips[0].name, clips[29].name], ['คลิป 1', 'คลิป 30']);
  assert.equal(new Set(clips.map(part => part.id)).size, 30);
  assert.deepEqual(partNames(clips, ' คลิป ', 2), ['คลิป 31', 'คลิป 32']);
  assert.deepEqual(partNames(clips, 'คลิป', 1), ['คลิป 31']);
  assert.deepEqual(partNames(clips, 'ปกยูทูบ', 1), ['ปกยูทูบ']);
  assert.deepEqual(partNames([], '  ', 3), []);
  assert.deepEqual(partNames([], 'คลิป', 0), []);
});

test('the pieces take days one after another, over the end of a month and a leap day', () => {
  assert.deepEqual(addParts([], { name: 'สอน', count: 3, first: '2028-02-28', every: 1 }).map(part => part.date), ['2028-02-28', '2028-02-29', '2028-03-01']);
  assert.deepEqual(addParts([], { name: 'ดูแลเพจ', count: 3, first: '2026-12-25', every: 7 }).map(part => part.date), ['2026-12-25', '2027-01-01', '2027-01-08']);
  assert.equal(addParts([], { name: 'รูป', count: 1 })[0].date, undefined);
  assert.equal(addParts([], { name: 'รูป', count: 1, stage: 'st-brief' })[0].stage, 'st-brief');
});

test('a job holds at most a hundred pieces', () => {
  assert.equal(addParts(clips, { name: 'รูป', count: 500 }).length, PARTS_MAX);
  assert.equal(addParts(addParts([], { name: 'ก', count: 100 }), { name: 'ข', count: 1 }).length, PARTS_MAX);
});

test('a piece is delivered and taken back alone; the job and its money do not change', () => {
  const parts = editPart(clips, clips[0].id, partStagePatch(clips[0], SENT_STAGE, '2026-12-19'));
  assert.deepEqual([parts[0].sent, parts[0].sentDate], [true, '2026-12-19']);
  assert.equal(stageIdOf(partAsJob(parts[0]), [{ id: 'st-d1', label: 'ดราฟ 1' }]), SENT_STAGE);
  assert.deepEqual(partsProgress(parts), { total: 30, sent: 1, next: null });
  const back = editPart(parts, parts[0].id, partTickPatch(parts[0], '2026-12-20'));
  assert.deepEqual([back[0].sent, back[0].sentDate, back[0].stage ?? null], [false, null, null]);
  assert.equal(partStagePatch(back[0], NO_STAGE, '2026-12-20').stage, null);
  assert.deepEqual([partAsJob(parts[0]).value, partAsJob(parts[0]).pending], [0, 0]);
});

const stages = [{ id: 'st-d1', label: 'ดราฟ 1' }, { id: 'st-d2', label: 'ดราฟ 2' }];
const change = (part: JobPart, patch: Partial<JobPart>): JobPart => ({ ...part, ...patch });
test('ticking a piece as sent only writes it down: its status and its day stay, and no status takes the tick off', () => {
  const draft: JobPart = { id: 'a', name: 'คลิป 1', stage: 'st-d1', date: '2026-12-22' };
  const ticked = change(draft, partTickPatch(draft, '2026-12-21'));
  assert.deepEqual([ticked.sent, ticked.sentDate, ticked.stage, ticked.date, partClosed(ticked)], [true, '2026-12-21', 'st-d1', '2026-12-22', false]);
  assert.equal(pieceStageIdOf(partAsJob(ticked), stages), 'st-d1');
  assert.deepEqual([partAsJob(ticked).isPosted, partAsJob(ticked).postDate], [true, '2026-12-21']);
  // The client asks for another round: the status moves, what was sent and when is still there.
  const next = change(ticked, partStagePatch(ticked, 'st-d2', '2026-12-23'));
  assert.deepEqual([next.sent, next.sentDate, next.stage], [true, '2026-12-21', 'st-d2']);
  // Passed: under ส่งงานแล้ว, on the day it was sent, and out of there by unticking, where it was before.
  const closed = change(next, partStagePatch(next, SENT_STAGE, '2026-12-24'));
  assert.deepEqual([partClosed(closed), closed.sentDate, pieceStageIdOf(partAsJob(closed), stages)], [true, '2026-12-21', SENT_STAGE]);
  const open = change(closed, partTickPatch(closed, '2026-12-25'));
  assert.deepEqual([open.sent, open.sentDate, pieceStageIdOf(partAsJob(open), stages)], [false, null, 'st-d2']);
  // One without a status stays without one; one kept before ticks were apart still stands under ส่งงานแล้ว.
  assert.equal(pieceStageIdOf(partAsJob(change({ id: 'b', name: 'ข' }, partTickPatch({}, '2026-12-21'))), stages), NO_STAGE);
  assert.equal(pieceStageIdOf(partAsJob({ id: 'c', name: 'ค', stage: 'st-d1', sent: true, sentDate: '2026-12-19' }), stages), SENT_STAGE);
});

test('the job is offered to move on only when every piece is out and none waits under a status of its own', () => {
  const a: JobPart = { id: 'a', name: 'ก', sent: true }, waiting: JobPart = { id: 'b', name: 'ข', sent: true, stageSent: true, stage: 'st-d1' };
  assert.equal(partsAllOut([a, waiting]), false);
  assert.equal(partsAllOut([a, { ...waiting, stage: null }]), true);
  assert.equal(partsAllOut([a, { id: 'c', name: 'ค' }]), false);
  assert.equal(partsAllOut([]), false);
});

test('what a piece holds in the person\'s columns is changed one at a time on the piece as it is now', () => {
  const drawn: JobPart = { id: 'a', name: 'ก', fields: { 'cf-aaaaaa': 'มิ้นท์' } };
  const now: JobPart = { ...drawn, fields: { ...drawn.fields, 'cf-bbbbbb': true } }; // ticked a moment before
  assert.deepEqual(withPartFields(now, drawn.fields, { 'cf-aaaaaa': 'บอส' }).fields, { 'cf-aaaaaa': 'บอส', 'cf-bbbbbb': true });
  assert.deepEqual(withPartFields(now, drawn.fields, {}).fields, { 'cf-bbbbbb': true });
  const many = Object.fromEntries(Array.from({ length: PART_FIELDS_MAX }, (_, at) => [`cf-old${String(at).padStart(3, '0')}`, at]));
  const kept = withPartFields({ ...drawn, fields: many }, many, { ...many, 'cf-aaaaaa': 'ใหม่' }).fields!;
  assert.deepEqual([Object.keys(kept).length, kept['cf-aaaaaa'], 'cf-old000' in kept], [PART_FIELDS_MAX, 'ใหม่', false]);
});

test('the columns of งานย่อย are the person\'s own, without formulas, and only so many', () => {
  assert.deepEqual(partColumnsOf({}), []);
  let list = withColumn([], 'คนทำ', 'choice')!;
  for (let at = 0; at < 9; at++) list = withColumn(list, `ช่อง ${at}`, at % 2 ? 'check' : 'text')!;
  assert.equal(partColumnsOf({ partColumns: list }).length, PART_COLUMNS_MAX);
  assert.deepEqual(partColumnsOf({ partColumns: [{ id: 'cf-sum000', label: 'กำไร', kind: 'formula' }, list[0]] }).map(column => column.label), ['คนทำ']);
  const settings = (partColumns: unknown) => validateChanges([{ table: 'cashflow_documents', id: 'settings', op: 'set', version: 1, data: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, partColumns } }] as never);
  assert.doesNotThrow(() => settings(list.slice(0, PART_COLUMNS_MAX)));
  assert.throws(() => settings(list));
  assert.throws(() => settings([{ id: 'cf-sum000', label: 'กำไร', kind: 'formula' }]));
  assert.throws(() => settings([list[0], list[0]]));
});

test('the next piece is the nearest day not delivered, wherever it stands in the list', () => {
  const parts: JobPart[] = [{ id: 'a', name: 'ก', date: '2026-12-30' }, { id: 'b', name: 'ข', date: '2026-12-10', sent: true }, { id: 'c', name: 'ค', date: '2026-12-21' }, { id: 'd', name: 'ง' }];
  assert.equal(partsProgress(parts).next?.id, 'c');
});

test('pieces are put in any order, and a name left empty keeps the old one', () => {
  const ids = (parts: JobPart[]) => parts.map(part => part.name).slice(0, 4);
  assert.deepEqual(ids(movePart(clips, clips[2].id, 0)), ['คลิป 3', 'คลิป 1', 'คลิป 2', 'คลิป 4']);
  assert.deepEqual(ids(movePart(clips, clips[0].id, 2)), ['คลิป 2', 'คลิป 3', 'คลิป 1', 'คลิป 4']);
  assert.equal(movePart(clips, clips[0].id, 99).at(-1)!.name, 'คลิป 1');
  assert.deepEqual(movePart(clips, 'gone', 0), clips);
  assert.equal(editPart(clips, clips[0].id, { name: '   ' })[0].name, 'คลิป 1');
  assert.equal(editPart(clips, clips[0].id, { name: ' คลิป  เปิดตัว ' })[0].name, 'คลิป เปิดตัว');
});

test('the list has what is still to do, then what was out when it was opened; one ticked off now stays in its place', () => {
  const sent = (count: number) => clips.map((part, index) => ({ ...part, sent: index < count }));
  const settled = new Set(clips.slice(0, 12).map(part => part.id));
  const { todo, done } = partsGroups(sent(13), settled);
  assert.deepEqual([todo.length, done.length, todo[0].name], [18, 12, 'คลิป 13']);
  // One of the delivered taken back to work is work to do again, in its own place.
  assert.equal(partsGroups(sent(11), settled).todo[0].name, 'คลิป 12');
  assert.deepEqual([18, 12, 3].map(count => partsShown(clips.slice(0, count))), [10, 12, 3]);
  // Only ticked, it is still in the list, and takes no room from the ten still to send.
  const ticked = clips.map((part, index) => (index < 4 ? { ...part, sent: true, stageSent: true } : part));
  assert.equal(partsGroups(ticked, new Set(clips.map(part => part.id))).todo.length, 30);
  assert.equal(partsShown(ticked), 14);
  assert.equal(partsShown(clips.map(part => ({ ...part, sent: true, stageSent: true }))), 10);
});

test('a piece dragged to another day on the calendar moves alone', () => {
  const lot = job({ postDate: '2026-12-31', payDate: '2027-01-07', parts: [{ id: 'a', name: 'ก', date: '2026-12-20' }, { id: 'b', name: 'ข', date: '2026-12-21', sent: true }] });
  const event = { kind: 'post' as const, date: '2026-12-20', partId: 'a' };
  assert.deepEqual(jobMoveFor(event, lot, '2026-12-22'), { parts: [{ id: 'a', name: 'ก', date: '2026-12-22' }, lot.parts![1]] });
  assert.equal(jobMoveFor(event, lot, '2026-12-20'), null);
  assert.equal(canMoveJobEvent({ kind: 'post', partId: 'b' }, lot), false);
  assert.equal(canMoveJobEvent({ kind: 'post', partId: 'gone' }, lot), false);
});

test('a full job is still one request, and what is not a piece is refused', () => {
  const full = addParts([], { name: 'ก'.repeat(PART_NAME_MAX), count: PARTS_MAX, first: '2026-12-19', every: 1, stage: 'st-brief' })
    .map(part => ({ ...part, note: 'ก'.repeat(PART_NOTE_MAX), files: Array.from({ length: PART_FILES_MAX }, () => '11111111-1111-4111-8111-111111111111') }));
  assert.doesNotThrow(() => save(full));
  assert.ok(Buffer.byteLength(JSON.stringify({ ...job({ note: 'ก'.repeat(10000) }), parts: full })) < 900 * 1024);
  assert.doesNotThrow(() => save([{ id: 'p-1', name: 'คลิป 1', stage: null, date: null, sent: false, sentDate: null, note: '' }]));
  // The person's columns filled to the end too: still well inside what one save may carry (router.ts, 4 MB).
  const held = Object.fromEntries(Array.from({ length: PART_FIELDS_MAX }, (_, at) => [`cf-col${String(at).padStart(3, '0')}`, 'ก'.repeat(500)]));
  const wide = full.map(part => ({ ...part, sent: true, stageSent: true, sentDate: '2026-12-20', fields: held }));
  assert.doesNotThrow(() => save(wide));
  assert.ok(Buffer.byteLength(JSON.stringify({ ...job({ note: 'ก'.repeat(10000) }), parts: wide })) < 3.5 * 1024 * 1024);
  assert.throws(() => save([{ id: 'p-1', name: 'ก', fields: { ...held, 'cf-onemore': 'x' } }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก', fields: { price: 500 } }]));
  assert.throws(() => save([...full, { id: 'p-x', name: 'เกิน' }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก' }, { id: 'p-1', name: 'ข' }]));
  assert.throws(() => save([{ id: 'p-1', name: '' }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก', date: '19/12/2026' }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก', value: 500 }])); // money is the job's, never a piece's
  assert.deepEqual(partsOf(null), []);
});
