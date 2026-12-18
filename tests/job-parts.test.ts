import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Job, JobPart } from '../shared/types';
import { PARTS_MAX, PART_FILES_MAX, PART_NAME_MAX, PART_NOTE_MAX, addParts, editPart, movePart, partAsJob, partNames, partStagePatch, partsOf, partsGroups, partsProgress, partsShown } from '../shared/jobParts';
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
  const parts = editPart(clips, clips[0].id, partStagePatch(SENT_STAGE, '2026-12-19'));
  assert.deepEqual([parts[0].sent, parts[0].sentDate], [true, '2026-12-19']);
  assert.equal(stageIdOf(partAsJob(parts[0]), [{ id: 'st-d1', label: 'ดราฟ 1' }]), SENT_STAGE);
  assert.deepEqual(partsProgress(parts), { total: 30, sent: 1, next: null });
  const back = editPart(parts, parts[0].id, partStagePatch('st-d1', '2026-12-20'));
  assert.deepEqual([back[0].sent, back[0].sentDate, back[0].stage], [false, null, 'st-d1']);
  assert.equal(stageIdOf(partAsJob(back[0]), [{ id: 'st-d1', label: 'ดราฟ 1' }]), 'st-d1');
  assert.equal(editPart(back, back[0].id, partStagePatch(NO_STAGE, '2026-12-20'))[0].stage, null);
  assert.deepEqual([partAsJob(parts[0]).value, partAsJob(parts[0]).pending], [0, 0]);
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
  assert.deepEqual([partsShown(18), partsShown(12), partsShown(3)], [10, 12, 3]);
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
  assert.throws(() => save([...full, { id: 'p-x', name: 'เกิน' }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก' }, { id: 'p-1', name: 'ข' }]));
  assert.throws(() => save([{ id: 'p-1', name: '' }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก', date: '19/12/2026' }]));
  assert.throws(() => save([{ id: 'p-1', name: 'ก', value: 500 }])); // money is the job's, never a piece's
  assert.deepEqual(partsOf(null), []);
});
