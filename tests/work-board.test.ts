import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_STAGE, SENT_STAGE, STAGES_MAX, newStageId, nextTone, ownStageOf, stageBefore, stageIdOf, stagePatch, stageTone, tidyStages, withStage, workStagesOf, type WorkStage } from '../shared/workStages';
import { briefLinks, buildBoard, daysToDeliver, leftToReceive, linkWords, paymentOf, tableJobs } from '../frontend/src/features/calendar/boardData';
import { jobFiles } from '../shared/vaultStatus';
import { safeLineDestination } from '../shared/lineDestination';
import { validateChanges } from '../shared/validation';
import type { Job } from '../shared/types';
import type { VaultFile } from '../shared/vault';

// ตารางงาน as a board, a table and a job's page (owner, 2026-12-18: "ดราฟไหน ดราฟ2 ดราฟ3 ดราฟ4 approve แล้วหรือยัง").

const job = (over: Partial<Job>): Job => ({ id: 'a', name: 'ตัดต่อวิดีโอ', client: 'ลูกค้า ก', type: 'วิดีโอ', value: 1000, status: 'pending', received: 0, pending: 1000,
  creditTerm: 0, note: '', postDate: '', payDate: '', isPosted: false, whtRate: 0, ...over } as Job);
// What a person who edits video might have added; another trade has its own words.
const stages: WorkStage[] = [{ id: 'st-brief', label: 'รับบรีฟ', tone: 0 }, { id: 'st-d1', label: 'ดราฟ 1', tone: 1 }, { id: 'st-d2', label: 'ดราฟ 2', tone: 2 }, { id: 'st-ok', label: 'Approve', tone: 3 }];

test('an account starts with no statuses of its own (owner: "เริ่มจากที่ไม่มีอะไรก่อน"); what it adds is what it has', () => {
  assert.deepEqual(workStagesOf(undefined), []);
  assert.deepEqual(workStagesOf({}), []);
  assert.deepEqual(workStagesOf({ workStages: stages }), stages);
});

test('a typed name becomes a status and stays; the same name again is the same status, whatever its letters and spaces', () => {
  const first = withStage([], '  รอ   ลูกค้าตรวจ ')!;
  assert.deepEqual([first.stage.label, first.stage.tone, first.stages.length], ['รอ ลูกค้าตรวจ', 0, 1]);
  const second = withStage(first.stages, 'Final Approve')!;
  assert.deepEqual(second.stages.map(stage => stage.label), ['รอ ลูกค้าตรวจ', 'Final Approve']);
  assert.notEqual(second.stage.tone, first.stage.tone);
  const again = withStage(second.stages, 'final  approve')!;
  assert.equal(again.stage.id, second.stage.id);
  assert.equal(again.stages, second.stages);
});

test('nothing to add: no words, or a full list; any words of their own are fine', () => {
  assert.equal(withStage([], '   '), null);
  assert.equal(withStage([], 'กำลังจัดส่ง')!.stage.label, 'กำลังจัดส่ง');
  const full = tidyStages(Array.from({ length: 40 }, (_, at) => ({ id: `s${at}`, label: `ขั้น ${at}` })));
  assert.equal(full.length, STAGES_MAX);
  assert.equal(withStage(full, 'อีกอัน'), null);
  assert.equal(withStage(full, 'ขั้น 3')!.stage.id, 's3');
});

test('a saved list is always usable: no repeats, no empty names, none of the app\'s own ids, a colour for each', () => {
  const tidy = tidyStages([{ id: 'x', label: '  ดราฟ   1 ' }, { id: 'x', label: 'ซ้ำ' }, { id: 'sent', label: 'ของระบบ' }, { id: 'none', label: 'ของระบบ' }, { id: 'y', label: '   ' }, { id: '__proto__', label: 'ไม่ได้' }, { id: 'z', label: 'ก', tone: 99 }]);
  assert.deepEqual(tidy, [{ id: 'x', label: 'ดราฟ 1', tone: 0 }, { id: 'z', label: 'ก', tone: 1 }]);
  assert.deepEqual(tidyStages([]), []);
});

test('colours: the least used next, kept when the order changes; the app\'s two have their own', () => {
  assert.equal(nextTone(stages), 4);
  assert.equal(nextTone([0, 1, 2, 3, 4, 5, 0].map((tone, at) => ({ id: `s${at}`, label: 'ก', tone }))), 1);
  assert.deepEqual(tidyStages([...stages].reverse()).map(stage => stage.tone), [3, 2, 1, 0]);
  assert.deepEqual([stageTone(stages[2]), stageTone({ id: NO_STAGE }), stageTone({ id: SENT_STAGE }), stageTone({ id: 'st-x' })], ['t2', 'none', 'sent', 't0']);
});

test('where a job is: its own status, or the group of jobs without one, in progress or delivered', () => {
  assert.equal(stageIdOf(job({ workStage: 'st-d2' }), stages), 'st-d2');
  assert.equal(stageIdOf(job({}), stages), NO_STAGE);
  assert.equal(stageIdOf(job({ workStage: 'gone' }), stages), NO_STAGE);
  assert.equal(stageIdOf(job({ isPosted: undefined }), stages), SENT_STAGE);
  // Left from before the delivery it is not shown; chosen after it (กำลังจัดส่ง) it is.
  assert.equal(stageIdOf(job({ workStage: 'st-d2', isPosted: true }), stages), SENT_STAGE);
  assert.equal(stageIdOf(job({ workStage: 'st-d2', workStageSent: true, isPosted: true }), stages), 'st-d2');
  assert.equal(ownStageOf(job({ workStage: 'st-d2' }), stages)!.label, 'ดราฟ 2');
  assert.equal(ownStageOf(job({}), stages), null);
  assert.equal(ownStageOf(job({ isPosted: true }), stages), null);
});

test('a status changes itself alone, never the delivery or the money; เลิกทำ has the old values', () => {
  assert.deepEqual(stagePatch(job({}), 'st-d1'), { workStage: 'st-d1', workStageSent: false });
  assert.deepEqual(stagePatch(job({ isPosted: true }), 'st-d1'), { workStage: 'st-d1', workStageSent: true });
  assert.deepEqual(stagePatch(job({ workStage: 'st-d1' }), NO_STAGE), { workStage: null, workStageSent: false });
  assert.deepEqual(stageBefore(job({ workStage: 'st-d1' })), { workStage: 'st-d1', workStageSent: false });
  assert.deepEqual(stageBefore(job({ isPosted: true })), { workStage: null, workStageSent: false });
});

test('a new id is never one in use', () => {
  const picks = [0, 0, 0.5];
  assert.notEqual(newStageId([{ id: 'st-000000', label: 'ก' }], () => picks.shift() ?? 0.9), 'st-000000');
});

test('the board: jobs without a status first, a column per status in order, the nearest delivery first, the latest delivered jobs with the rest counted', () => {
  const sent = Array.from({ length: 11 }, (_, at) => job({ id: `s${at}`, name: `ส่ง ${at}`, isPosted: true, postDate: `2026-11-${String(at + 10)}` }));
  const board = buildBoard([job({ id: 'b', name: 'ไม่มีวัน', workStage: 'st-d1' }), job({ id: 'c', name: 'ทีหลัง', workStage: 'st-d1', postDate: '2026-12-25' }),
    job({ id: 'd', name: 'ก่อน', workStage: 'st-d1', postDate: '2026-12-19' }), job({ id: 'e', workStage: 'ที่ลบไปแล้ว' }), ...sent], stages);
  assert.deepEqual(board.map(column => column.id), [NO_STAGE, ...stages.map(stage => stage.id), SENT_STAGE]);
  assert.deepEqual(board.find(column => column.id === 'st-d1')!.jobs.map(item => item.id), ['d', 'c', 'b']);
  assert.deepEqual(board[0].jobs.map(item => item.id), ['e']);
  const last = board.at(-1)!;
  assert.deepEqual([last.jobs.length, last.hidden, last.jobs[0].id], [8, 3, 's10']);
  // Delivered jobs with a status of their own come after the work still to do, the latest few with the rest counted.
  const shipped = Array.from({ length: 10 }, (_, at) => job({ id: `p${at}`, name: `ส่ง ${at}`, isPosted: true, workStage: 'st-ok', workStageSent: true, postDate: `2026-11-${String(at + 10)}` }));
  const own = buildBoard([...shipped, job({ id: 'todo', workStage: 'st-ok' })], stages).find(column => column.id === 'st-ok')!;
  assert.deepEqual([own.jobs.length, own.hidden, own.jobs[0].id, own.jobs[1].id], [9, 2, 'todo', 'p9']);
  // With statuses and nothing waiting for one, the first column is the person's own.
  assert.equal(buildBoard(sent, stages)[0].id, 'st-brief');
  // Nothing added yet: every job in progress is still on the board.
  assert.deepEqual(buildBoard([job({ id: 'a' })], []).map(column => [column.id, column.jobs.length]), [[NO_STAGE, 1], [SENT_STAGE, 0]]);
});

test('the table: work in progress only, the delivered ones after it when asked for', () => {
  const jobs = [job({ id: 'x', isPosted: true, postDate: '2026-12-01' }), job({ id: 'y', postDate: '2026-12-20' }), job({ id: 'z', postDate: '2026-12-19' })];
  assert.deepEqual(tableJobs(jobs, false).map(item => item.id), ['z', 'y']);
  assert.deepEqual(tableJobs(jobs, true).map(item => item.id), ['z', 'y', 'x']);
});

test('money on a card: paid, part or nothing; what is left after a delivery comes from the job, not an old pending of 0', () => {
  assert.equal(paymentOf(job({ received: 1000, pending: 0 })), 'paid');
  assert.equal(paymentOf(job({ received: 300, pending: 700 })), 'partial');
  assert.equal(paymentOf(job({ received: 0, pending: 0 })), 'unpaid');
  assert.equal(leftToReceive(job({ received: 0, pending: 0 })), 1000);
  assert.equal(leftToReceive(job({ received: 1000, pending: 0 })), 0);
});

test('days to the delivery, only while it is not delivered', () => {
  assert.equal(daysToDeliver(job({ postDate: '2026-12-16' }), '2026-12-18'), -2);
  assert.equal(daysToDeliver(job({ postDate: '2026-12-19' }), '2026-12-18'), 1);
  assert.equal(daysToDeliver(job({ postDate: '2026-12-16', isPosted: true }), '2026-12-18'), null);
  assert.equal(daysToDeliver(job({}), '2026-12-18'), null);
});

test('links in a brief: web addresses only, without the sentence\'s own marks, each once; never a script or a sign-in address', () => {
  assert.deepEqual(briefLinks('ไฟล์ดิบ https://drive.google.com/file/d/1aB/view, และ (https://example.com/a). ซ้ำ https://example.com/a javascript:alert(1) https://me:pw@evil.test/x'),
    ['https://drive.google.com/file/d/1aB/view', 'https://example.com/a']);
  assert.deepEqual(briefLinks(''), []);
  assert.equal(linkWords('https://www.example.com/'), 'example.com');
  assert.ok(linkWords(`https://example.com/${'a'.repeat(90)}`).length <= 46);
});

test('the files of a job: work files, contracts and certificates, the newest first; never an expense slip', () => {
  const file = (id: string, kind: string, jobId: string | null, createdAt: string) => ({ id, kind, jobId, createdAt } as unknown as VaultFile);
  const files = [file('1', 'other', 'a', '2026-12-01T00:00:00Z'), file('2', 'contract', 'a', '2026-12-03T00:00:00Z'), file('3', 'expense', 'a', '2026-12-04T00:00:00Z'), file('4', 'other', 'b', '2026-12-05T00:00:00Z')];
  assert.deepEqual(jobFiles({ id: 'a' }, files).map(item => item.id), ['2', '1']);
});

test('a LINE link may open one job on ตารางงาน, and one of its views; nothing else passes', () => {
  // Every link from LINE also says where it came from.
  const query = (path: string) => { const url = new URL(safeLineDestination(path)!, 'https://krarok.test'); url.searchParams.delete('from'); return `${url.pathname}${url.search}`; };
  assert.equal(query('/calendar?job=job-1'), '/calendar?job=job-1');
  assert.equal(query('/calendar?view=board&next=https://evil.test'), '/calendar?view=board');
  assert.equal(query('/calendar?job=../x&view=<b>'), '/calendar');
});

test('saving: a job\'s status and the account\'s own list pass the server\'s check; one that is not words does not', () => {
  const change = (table: string, id: string, data: unknown) => [{ table, id, op: 'set', version: 1, data }];
  assert.equal((validateChanges(change('cashflow_jobs', 'a', job({ workStage: 'st-d2' })))[0].data as Job).workStage, 'st-d2');
  const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, workStages: [{ id: 'st-1a2b3c', label: 'รอเสียงพากย์', tone: 4 }] };
  assert.deepEqual((validateChanges(change('cashflow_documents', 'settings', settings))[0].data as typeof settings).workStages, settings.workStages);
  assert.throws(() => validateChanges(change('cashflow_jobs', 'a', { ...job({}), workStage: { id: 1 } })));
});
