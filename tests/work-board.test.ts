import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TONE_COLORS } from '../backend/src/ai/lineBoardCard';
import { NO_STAGE, NO_STAGE_LABEL, PAID_LABEL, PAID_STAGE, SENT_LABEL, SENT_STAGE, TONE_HUES, groupNamesOf, groupOrder, renameGroup, reorderGroups, STAGES_MAX, STAGE_TONES, TONE_ORDER, editStage, newStageId, nextTone, ownStageOf, shiftStage, stageBefore, stageIdOf, stagePatch, stageTone, tidyStages, withStage, workStagesOf, type WorkStage } from '../shared/workStages';
import { deliveryEdit, dueEdit, fieldsBefore, moneyEdit, paidDayEdit, paidEdit } from '../frontend/src/features/jobs/jobFieldEdits';
import { briefParts, buildBoard, daysToDeliver, endsOf, leftToReceive, nextPayDay, paymentOf, tableOrder } from '../frontend/src/features/calendar/boardData';
import { autoPictures, cardPictures, photoFor } from '../frontend/src/features/calendar/cardPicture';
import { keepPhotos } from '../shared/jobPicture';
import { BOARD_COVERS } from '../shared/boardLook';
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
  assert.deepEqual([first.stage.label, first.stage.tone, first.stages.length], ['รอ ลูกค้าตรวจ', TONE_ORDER[0], 1]);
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
  const tidy = tidyStages([{ id: 'x', label: '  ดราฟ   1 ' }, { id: 'x', label: 'ซ้ำ' }, { id: 'sent', label: 'ของระบบ' }, { id: 'none', label: 'ของระบบ' }, { id: 'paid', label: 'ของระบบ' }, { id: 'y', label: '   ' }, { id: '__proto__', label: 'ไม่ได้' }, { id: 'z', label: 'ก', tone: 99 }]);
  assert.deepEqual(tidy, [{ id: 'x', label: 'ดราฟ 1', tone: TONE_ORDER[0] }, { id: 'z', label: 'ก', tone: TONE_ORDER[1] }]);
  assert.deepEqual(tidyStages([]), []);
});

test('colours: the least used next, kept when the order changes; the app\'s own groups have theirs', () => {
  assert.deepEqual([...TONE_ORDER].sort((a, b) => a - b), Array.from({ length: STAGE_TONES }, (_, tone) => tone));
  assert.equal(nextTone(stages), 7);
  // A full list never has a colour twice: the twelve soft ones first, then the stronger shades.
  const full = Array.from({ length: STAGES_MAX }, (_, at) => `สถานะ ${at}`).reduce<readonly WorkStage[]>((list, label) => withStage(list, label)!.stages, []);
  assert.equal(new Set(full.map(stage => stage.tone)).size, STAGES_MAX);
  assert.ok(full.slice(0, TONE_HUES).every(stage => stage.tone! < TONE_HUES));
  assert.deepEqual(tidyStages([...stages].reverse()).map(stage => stage.tone), [3, 2, 1, 0]);
  assert.deepEqual([stageTone(stages[2]), stageTone({ id: NO_STAGE }), stageTone({ id: SENT_STAGE }), stageTone({ id: PAID_STAGE }), stageTone({ id: 'st-x' })], ['t2', 'none', 'sent', 'paid', 't0']);
});

// Owner, 2026-12-19: "สีเฉด อยากให้มันหลายกว่านี้ ให้มันเยอะกว่านี้".
test('48 colours: no two alike, the words readable on every one in light and dark, and LINE\'s card has the same', () => {
  const css = readFileSync(new URL('../frontend/src/features/calendar/stageTones.css', import.meta.url), 'utf8');
  const read = (dark: boolean) => Array.from({ length: STAGE_TONES }, (_, tone) => {
    const rule = css.split('\n').find(line => line.startsWith(`${dark ? '.dark ' : ''}.wb-tone.is-t${tone} {`)) ?? '';
    const of = (name: string) => rule.match(new RegExp(`--tone-${name}: (#[0-9A-F]{6})`))?.[1] ?? '';
    return { bg: of('bg'), text: of('text'), wash: of('wash') || of('bg'), ink: of('ink') || of('text') };
  });
  const light = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(part => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
  const contrast = (one: string, other: string) => { const [a, b] = [light(one), light(other)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
  for (const dark of [false, true]) {
    const tones = read(dark);
    assert.equal(new Set(tones.map(tone => tone.bg)).size, STAGE_TONES);
    for (const [at, tone] of tones.entries()) {
      assert.ok(contrast(tone.bg, tone.text) >= 4.5, `${dark ? 'dark ' : ''}t${at}`);
      assert.ok(contrast(tone.wash, tone.ink) >= 4.5, `${dark ? 'dark ' : ''}t${at} on its column`);
    }
  }
  assert.deepEqual(TONE_COLORS.map(tone => [...tone]), read(false).map(tone => [tone.bg, tone.text]));
});

test('one status changed where it is seen: its name, its colour, its place; never a name another one has', () => {
  assert.deepEqual(editStage(stages, 'st-d1', { label: '  ดราฟ   แรก ', tone: 8 })[1], { id: 'st-d1', label: 'ดราฟ แรก', tone: 8 });
  assert.equal(editStage(stages, 'st-d1', { label: 'approve' })[1].label, 'ดราฟ 1');
  assert.equal(editStage(stages, 'st-d1', { label: '   ' })[1].label, 'ดราฟ 1');
  assert.equal(editStage(stages, 'st-d1', { tone: 47 })[1].tone, 47);
  assert.equal(editStage(stages, 'st-d1', { tone: 48 })[1].tone, 1);
  assert.deepEqual(shiftStage(stages, 'st-d1', -1).map(stage => stage.id), ['st-d1', 'st-brief', 'st-d2', 'st-ok']);
  assert.deepEqual(shiftStage(stages, 'st-ok', 1), stages);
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

// Owner, 2026-12-19: "ถึงจะรับเงินแล้ว บางอันก็ยังทำไม่เสร็จ", "สถานะส่งงาน รับเงินแล้ว มันต้องมีสถานะต่างหาก".
test('money alone moves no job: paid for and still worked on it stays where it is; delivered and paid it is in รับเงินแล้ว', () => {
  const paid = { received: 1000, pending: 0, paymentStatus: 'paid' as const };
  assert.equal(stageIdOf(job({ ...paid, workStage: 'st-d2' }), stages), 'st-d2');
  assert.equal(stageIdOf(job(paid), stages), NO_STAGE);
  assert.equal(stageIdOf(job({ ...paid, isPosted: true, workStage: 'st-d2', workStageSent: true }), stages), 'st-d2');
  assert.equal(stageIdOf(job({ ...paid, isPosted: true }), stages), PAID_STAGE);
  assert.equal(stageIdOf(job({ isPosted: true, received: 400, pending: 600, paymentStatus: 'partial' }), stages), SENT_STAGE);
  // A piece of a job holds no money: delivered is all it can be.
  assert.equal(stageIdOf({ isPosted: true }, stages), SENT_STAGE);
  // Recorded at once, today: the money alone, net of the tax, and เลิกทำ has what was there before.
  const open = job({ value: 1000, whtRate: 3, whtAmount: 30, pending: 970, payDate: '2026-12-31', workStage: 'st-d2' }), patch = paidEdit(open, '2026-12-19')!;
  assert.deepEqual(patch, { status: 'done', paymentStatus: 'paid', received: 970, pending: 0, payDate: '2026-12-19', stageByHand: true });
  assert.equal(stageIdOf({ ...open, ...patch }, stages), 'st-d2');
  assert.deepEqual(fieldsBefore(open, patch), { status: 'pending', paymentStatus: undefined, received: 0, pending: 970, payDate: '2026-12-31', stageByHand: undefined });
  assert.equal('isPosted' in patch, false);
  assert.equal(paidEdit(job(paid), '2026-12-19'), null);
  const split = job({ installments: [{ id: 'i1', label: 'งวด 1', amount: 1000, status: 'pending' }] as never });
  assert.equal(paidEdit(split, '2026-12-19'), null);
  // Finished work goes to one of the two ends; instalments are received on the job itself.
  const names = groupNamesOf({ stageNames: { paid: 'ปิดงาน' } });
  assert.deepEqual(endsOf(names, job({})), [{ id: SENT_STAGE, label: SENT_LABEL }, { id: PAID_STAGE, label: 'ปิดงาน' }]);
  assert.deepEqual(endsOf(names, split).map(end => end.id), [SENT_STAGE]);
});

test('รับเงินแล้ว on the board: the money that came last first; none for the pieces of a job', () => {
  const done = (id: string, payDate: string, postDate: string) => job({ id, isPosted: true, received: 1000, pending: 0, paymentStatus: 'paid', payDate, postDate });
  const board = buildBoard([done('old', '2026-12-19', '2026-08-01'), done('new', '2026-12-10', '2026-12-09'), job({ id: 'wait', isPosted: true })], stages);
  assert.deepEqual(board.slice(-2).map(column => [column.id, column.jobs.map(item => item.id)]), [[SENT_STAGE, ['wait']], [PAID_STAGE, ['old', 'new']]]);
  assert.equal(buildBoard([job({})], stages, undefined, undefined, true).some(column => column.id === PAID_STAGE), false);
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
  assert.deepEqual(board.map(column => column.id), [NO_STAGE, ...stages.map(stage => stage.id), SENT_STAGE, PAID_STAGE]);
  assert.deepEqual(board.find(column => column.id === 'st-d1')!.jobs.map(item => item.id), ['d', 'c', 'b']);
  assert.deepEqual(board[0].jobs.map(item => item.id), ['e']);
  const last = board.at(-2)!;
  assert.deepEqual([last.jobs.length, last.hidden, last.jobs[0].id], [8, 3, 's10']);
  // Delivered jobs with a status of their own come after the work still to do, the latest few with the rest counted.
  const shipped = Array.from({ length: 10 }, (_, at) => job({ id: `p${at}`, name: `ส่ง ${at}`, isPosted: true, workStage: 'st-ok', workStageSent: true, postDate: `2026-11-${String(at + 10)}` }));
  const own = buildBoard([...shipped, job({ id: 'todo', workStage: 'st-ok' })], stages).find(column => column.id === 'st-ok')!;
  assert.deepEqual([own.jobs.length, own.hidden, own.jobs[0].id, own.jobs[1].id], [9, 2, 'todo', 'p9']);
  // With statuses and nothing waiting for one, the first column is the person's own.
  assert.equal(buildBoard(sent, stages)[0].id, 'st-brief');
  // Nothing added yet: every job in progress is still on the board.
  assert.deepEqual(buildBoard([job({ id: 'a' })], []).map(column => [column.id, column.jobs.length]), [[NO_STAGE, 1], [SENT_STAGE, 0], [PAID_STAGE, 0]]);
});

test('columns stand where they are dragged (owner: "โยกได้หมดเลย"): the app\'s own among the person\'s, before or after any', () => {
  const ids = stages.map(stage => stage.id);
  assert.deepEqual(groupOrder(stages), [NO_STAGE, ...ids, SENT_STAGE, PAID_STAGE]);
  // An order kept from before there was a รับเงินแล้ว has it right after ส่งงานแล้ว, wherever that was.
  assert.deepEqual(groupOrder(stages, [NO_STAGE, ...ids, SENT_STAGE]), [NO_STAGE, ...ids, SENT_STAGE, PAID_STAGE]);
  assert.deepEqual(groupOrder(stages, [SENT_STAGE, ...ids, NO_STAGE]), [SENT_STAGE, PAID_STAGE, ...ids, NO_STAGE]);
  // รับบรีฟ in front of ยังไม่มีสถานะ, then ส่งงานแล้ว first of all.
  const one = reorderGroups(stages, undefined, ['st-brief', NO_STAGE, 'st-d1', 'st-d2', 'st-ok', SENT_STAGE, PAID_STAGE]);
  assert.deepEqual(one, { stages, order: ['st-brief', NO_STAGE, 'st-d1', 'st-d2', 'st-ok', SENT_STAGE, PAID_STAGE] });
  const two = reorderGroups(one.stages, one.order, [SENT_STAGE, 'st-d2', 'st-brief', NO_STAGE, PAID_STAGE, 'st-d1', 'st-ok']);
  assert.deepEqual([two.stages.map(stage => stage.id), two.order], [['st-d2', 'st-brief', 'st-d1', 'st-ok'], [SENT_STAGE, 'st-d2', 'st-brief', NO_STAGE, PAID_STAGE, 'st-d1', 'st-ok']]);
  assert.deepEqual(buildBoard([job({ id: 'a' })], two.stages, undefined, two.order).map(column => column.id), two.order);
  // ยังไม่มีสถานะ is off the board while it is empty: it keeps its place when the others move.
  assert.deepEqual(reorderGroups(stages, one.order, ['st-d1', 'st-brief', 'st-d2', 'st-ok', SENT_STAGE, PAID_STAGE]).order, ['st-d1', NO_STAGE, 'st-brief', 'st-d2', 'st-ok', SENT_STAGE, PAID_STAGE]);
  // A status added later comes last of the person's own, before ส่งงานแล้ว and รับเงินแล้ว while those are; one taken out leaves no gap.
  const more = [...stages, { id: 'st-new', label: 'ส่งไฟล์', tone: 5 }];
  assert.deepEqual(groupOrder(more, one.order).slice(-3), ['st-new', SENT_STAGE, PAID_STAGE]);
  assert.equal(groupOrder(more, two.order).at(-1), 'st-new');
  assert.deepEqual(groupOrder(stages.slice(1), one.order), [NO_STAGE, 'st-d1', 'st-d2', 'st-ok', SENT_STAGE, PAID_STAGE].sort((a, b) => one.order.indexOf(a) - one.order.indexOf(b)));
  // Something odd in the saved order changes nothing.
  assert.deepEqual(groupOrder(stages, ['ไม่รู้จัก', SENT_STAGE, SENT_STAGE]), [NO_STAGE, ...ids, SENT_STAGE, PAID_STAGE]);
});

test('the table: work still to do by its day, then the money still to come by its due day, then the closed, the latest first', () => {
  const jobs = [job({ id: 'closed-old', isPosted: true, received: 1000, pending: 0, payDate: '2026-11-01' }), job({ id: 'due-late', isPosted: true, pending: 1000, payDate: '2026-12-30' }), job({ id: 'no-day' }),
    job({ id: 'y', postDate: '2026-12-20' }), job({ id: 'due-soon', isPosted: true, pending: 1000, payDate: '2026-12-05' }), job({ id: 'z', postDate: '2026-12-19' }), job({ id: 'closed-new', isPosted: true, received: 1000, pending: 0, payDate: '2026-12-10' })];
  assert.deepEqual(tableOrder(jobs, stages).map(item => item.id), ['z', 'y', 'no-day', 'due-soon', 'due-late', 'closed-new', 'closed-old']);
  // The list it is given is left as it was.
  assert.equal(jobs[0].id, 'closed-old');
});

test('the table sorted by a column: what has no value last either way', () => {
  const jobs = [job({ id: 'a', name: 'คลิป', client: 'ร้านกาแฟ', value: 900, postDate: '2026-12-20', workStage: 'st-ok' }), job({ id: 'b', name: 'โลโก้', client: '', value: 5000, workStage: 'st-brief' }),
    job({ id: 'c', name: 'ภาพนิ่ง', client: 'แบรนด์ บี', value: 1200, postDate: '2026-12-19', received: 1200, pending: 0 })];
  const ids = (by: string, down = false) => tableOrder(jobs, stages, { by, down }).map(item => item.id);
  assert.deepEqual([ids('value'), ids('value', true)], [['a', 'c', 'b'], ['b', 'c', 'a']]);
  assert.deepEqual([ids('post'), ids('post', true)], [['c', 'a', 'b'], ['a', 'c', 'b']]);
  assert.deepEqual([ids('stage'), ids('stage', true)], [['b', 'a', 'c'], ['a', 'b', 'c']]);
  assert.equal(ids('client').at(-1), 'b');
  assert.equal(ids('payment').at(-1), 'c');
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

test('links in a brief: web addresses only, where they stand, without the sentence\'s own marks; never a script or a sign-in address', () => {
  const note = 'ไฟล์ดิบ https://drive.google.com/file/d/1aB/view, และ (https://example.com/a).\njavascript:alert(1) https://me:pw@evil.test/x จบ';
  const parts = briefParts(note);
  assert.deepEqual(parts.filter(part => part.href).map(part => part.href), ['https://drive.google.com/file/d/1aB/view', 'https://example.com/a']);
  assert.equal(parts.map(part => part.text).join(''), note); // drawn over the box letter for letter
  assert.deepEqual(briefParts(''), []);
  assert.deepEqual(briefParts('ไม่มีลิงก์'), [{ text: 'ไม่มีลิงก์' }]);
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
  const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, workStages: [{ id: 'st-1a2b3c', label: 'รอเสียงพากย์', tone: 47 }] };
  assert.deepEqual((validateChanges(change('cashflow_documents', 'settings', settings))[0].data as typeof settings).workStages, settings.workStages);
  // What a job's own page saves, and the names given to the board's own groups.
  const was = job({ value: 10000, pending: 10000, creditTerm: 30, postDate: '2026-12-01', payDate: '2026-12-31' });
  for (const patch of [moneyEdit(was, { value: 15000, whtRate: 1.5 }).patch, deliveryEdit(was, '2026-12-10'), deliveryEdit(was, ''), dueEdit(was, '2099-01-15')]) {
    assert.doesNotThrow(() => validateChanges(change('cashflow_jobs', 'a', { ...was, ...patch })));
  }
  assert.deepEqual((validateChanges(change('cashflow_documents', 'settings', { ...settings, stageNames: { sent: 'ปิดงานแล้ว', paid: 'เงินเข้าแล้ว' } }))[0].data as { stageNames: unknown }).stageNames, { sent: 'ปิดงานแล้ว', paid: 'เงินเข้าแล้ว' });
  assert.throws(() => validateChanges(change('cashflow_documents', 'settings', { ...settings, stageNames: { sent: '' } })));
  // Where the columns stand is kept with them.
  assert.deepEqual((validateChanges(change('cashflow_documents', 'settings', { ...settings, stageOrder: ['sent', 'none'] }))[0].data as { stageOrder: unknown }).stageOrder, ['sent', 'none']);
  assert.throws(() => validateChanges(change('cashflow_documents', 'settings', { ...settings, stageOrder: [''] })));
  assert.throws(() => validateChanges(change('cashflow_documents', 'settings', { ...settings, workStages: [{ id: 'st-1a2b3c', label: 'ก', tone: 48 }] })));
  assert.throws(() => validateChanges(change('cashflow_jobs', 'a', { ...job({}), workStage: { id: 1 } })));
  assert.throws(() => validateChanges(change('cashflow_documents', 'settings', { ...settings, workStages: [{ id: 'st-1a2b3c', label: 'ก', tone: 48 }] })));
  assert.throws(() => validateChanges(change('cashflow_jobs', 'a', { ...job({}), workStage: { id: 1 } })));
});

// A job's fields changed on its own page (owner, 2026-12-18: "แก้ยอด วันที่ส่ง แจ้งเตือน ให้กูสามารถกดแก้ได้ตรงในหน้านั้นเลย").
const field = (over: Partial<Job>) => job({ value: 10000, received: 0, pending: 10000, paymentStatus: 'unpaid', creditTerm: 30, postDate: '2026-12-01', payDate: '2026-12-31', ...over });

test('a new value works out the tax, what is received and what is still to come, as the form does', () => {
  assert.deepEqual(moneyEdit(field({}), { value: 12000 }).patch, { value: 12000, whtRate: 0, whtAmount: 0, received: 0, pending: 12000 });
  assert.deepEqual(moneyEdit(field({ whtRate: 3, whtAmount: 300, pending: 9700 }), { value: 20000 }).patch, { value: 20000, whtRate: 3, whtAmount: 600, received: 0, pending: 19400 });
  assert.deepEqual(moneyEdit(field({}), { whtRate: 3 }).patch, { value: 10000, whtRate: 3, whtAmount: 300, received: 0, pending: 9700 });
  // A deposit stays as it came in.
  const part = field({ status: 'partial', paymentStatus: 'partial', received: 4000, pending: 6000, depositAmount: 4000 });
  assert.deepEqual(moneyEdit(part, { value: 9000 }).patch, { value: 9000, whtRate: 0, whtAmount: 0, received: 4000, pending: 5000 });
  assert.equal(moneyEdit(part, { value: 4000 }).patch!.paymentStatus, 'paid');
  assert.equal(moneyEdit(part, { value: 3999 }).problem, 'received');
  // Paid in full stays paid in full.
  const paid = field({ status: 'done', paymentStatus: 'paid', received: 10000, pending: 0 });
  assert.deepEqual(moneyEdit(paid, { value: 12500.5 }).patch, { value: 12500.5, whtRate: 0, whtAmount: 0, received: 12500.5, pending: 0 });
  assert.equal(moneyEdit({ ...paid, depositAmount: 5000 }, { value: 4000 }).problem, 'received');
});

test('a value that cannot be is never saved: nothing, below zero, a rate past 100, or one that instalments add up to', () => {
  for (const value of [0, -5, NaN, Infinity]) assert.equal(moneyEdit(field({}), { value }).problem, 'value');
  for (const whtRate of [-1, 101, 1.234, NaN]) assert.equal(moneyEdit(field({}), { whtRate }).problem, 'rate');
  assert.equal(moneyEdit(field({ installments: [{ id: 'i', label: 'งวดที่ 1', amount: 10000, status: 'pending' }] as never }), { value: 5000 }).problem, 'installments');
});

test('the due day follows a new delivery day, unless it was picked by hand; a payment already in stays on its day', () => {
  assert.deepEqual(deliveryEdit(field({}), '2026-12-10'), { postDate: '2026-12-10', payDate: '2027-01-09', dueDate: '2027-01-09' });
  assert.deepEqual(deliveryEdit(field({ payDate: '2027-01-20' }), '2026-12-10'), { postDate: '2026-12-10', creditTerm: 41, excludeHolidays: false });
  assert.deepEqual(deliveryEdit(field({ status: 'done', paymentStatus: 'paid', received: 10000, pending: 0, payDate: '2026-12-05' }), '2026-12-10'), { postDate: '2026-12-10' });
  // Delivered work has a day; work in progress may lose it.
  assert.deepEqual(deliveryEdit(field({ isPosted: true }), '2026-12-10'), { postDate: '2026-12-10', payDate: '2027-01-09', dueDate: '2027-01-09' });
  assert.equal(deliveryEdit(field({ isPosted: true }), ''), null);
  assert.deepEqual(deliveryEdit(field({}), ''), { postDate: '', payDate: null, dueDate: null });
  assert.equal(deliveryEdit(field({}), '2026-12-01'), null);
  assert.equal(deliveryEdit(field({}), '10/12/2026'), null);
});

test('a due day picked by hand gives the credit term; only a paid job has the day it was paid', () => {
  assert.deepEqual(dueEdit(field({}), '2027-01-15'), { payDate: '2027-01-15', dueDate: '2027-01-15', creditTerm: 45, excludeHolidays: false });
  assert.deepEqual(dueEdit(field({ postDate: '' }), '2027-01-15'), { payDate: '2027-01-15', dueDate: '2027-01-15' });
  assert.equal(dueEdit(field({}), '2099-01-15')!.creditTerm, 3650);
  const paid = field({ status: 'done', paymentStatus: 'paid', received: 10000, pending: 0 });
  assert.equal(dueEdit(paid, '2027-01-15'), null);
  assert.deepEqual(paidDayEdit(paid, '2026-12-30'), { payDate: '2026-12-30' });
  assert.equal(paidDayEdit(field({}), '2026-12-30'), null);
});

test('เลิกทำ puts the same fields back, and never turns an old job with nothing owed into a payment', () => {
  const was = field({});
  assert.deepEqual(fieldsBefore(was, { value: 1, pending: 1 }), { value: 10000, pending: 10000 });
  // With the price put back, what is owed is worked out from it: left out, it would keep the sum of the price taken back.
  assert.deepEqual(fieldsBefore(field({ pending: 0, paymentStatus: undefined }), { value: 1, pending: 1 }), { value: 10000, pending: 10000 });
  assert.deepEqual(fieldsBefore(field({ pending: 0, paymentStatus: undefined }), { pending: 1 }), {});
});

test('ยังไม่มีสถานะ and ส่งงานแล้ว take the person\'s own names; what they hold stays', () => {
  assert.deepEqual(groupNamesOf({}), { none: NO_STAGE_LABEL, sent: SENT_LABEL, paid: PAID_LABEL });
  assert.deepEqual([renameGroup(undefined, PAID_STAGE, 'เงินเข้าแล้ว'), renameGroup({ paid: 'เงินเข้าแล้ว' }, PAID_STAGE, PAID_LABEL)], [{ paid: 'เงินเข้าแล้ว' }, {}]);
  const named = renameGroup(undefined, SENT_STAGE, '  ปิดงาน   แล้ว ');
  assert.deepEqual(named, { sent: 'ปิดงาน แล้ว' });
  assert.deepEqual(renameGroup(named, NO_STAGE, 'งานใหม่'), { sent: 'ปิดงาน แล้ว', none: 'งานใหม่' });
  assert.deepEqual(renameGroup(named, SENT_STAGE, ''), {});
  assert.deepEqual(renameGroup(named, SENT_STAGE, SENT_LABEL), {});
  const board = buildBoard([job({ id: 'a' }), job({ id: 'b', isPosted: true })], stages, groupNamesOf({ stageNames: { none: 'งานใหม่', sent: 'ปิดงานแล้ว' } }));
  assert.deepEqual([board[0], board.at(-2)!].map(column => [column.id, column.label, column.jobs.map(item => item.id)]), [[NO_STAGE, 'งานใหม่', ['a']], [SENT_STAGE, 'ปิดงานแล้ว', ['b']]]);
});

// Owner, 2026-12-22, of what the eye meets on a card after the job's name: "รองลงมาก็อาจจะเป็นวันรับเงิน".
test('a card says the day the money comes: the next instalment, or the job\'s own day, never its delivery day', () => {
  const part = (id: string, dueDate: string | null, paidAt: string | null = null) => ({ id, label: id, amount: 500, dueDate, paidAt, status: paidAt ? 'paid' : 'pending' }) as const;
  assert.equal(nextPayDay(job({ payDate: '2026-12-29', postDate: '2026-12-23' })), '2026-12-29');
  assert.equal(nextPayDay(job({ payDate: '', postDate: '2026-12-23' })), '', 'a delivery day is not a pay day');
  assert.equal(nextPayDay(job({ payDate: '2027-01-30', installments: [part('i1', '2026-12-10', '2026-12-10'), part('i3', '2027-01-30'), part('i2', '2027-01-05')] })), '2027-01-05');
  assert.equal(nextPayDay(job({ payDate: '2026-12-14', status: 'done', paymentStatus: 'paid', received: 1000, pending: 0 })), '2026-12-14', 'paid: the day it came');
});

// Owner, 2026-12-23, of six looks for the card: "ที่ 5", the one with a photograph.
test('a card\'s photograph suits what the job is called, is the same every time, and is not the one beside it', () => {
  const named = (id: string, name: string, day: number, type = '') => job({ id, name, type, startDate: `2026-12-${String(day).padStart(2, '0')}` });
  const jobs = [named('a', 'ถ่ายภาพสินค้า', 1), named('b', 'ภาพงานอีเวนต์', 2), named('c', 'ตัดต่อวิดีโอ', 3), named('d', 'คลิปเปิดร้าน', 4), named('e', 'วิดีโอสัมภาษณ์', 5), named('f', 'ซื้อของ', 6), named('g', 'คลิปสั้น', 7)];
  const pictures = cardPictures(jobs);
  assert.equal(pictures.get('a'), 'camera');
  assert.equal(new Set(jobs.slice(0, 6).map(one => pictures.get(one.id))).size, 6, 'six in a row, six pictures');
  assert.deepEqual([...cardPictures([...jobs].reverse())].sort(), [...pictures].sort(), 'the order on the screen changes nothing');
  assert.deepEqual([...cardPictures(jobs.slice(0, 5))], [...pictures].slice(0, 5), 'a new job leaves the others their pictures');
  const twelve = Array.from({ length: 12 }, (_, at) => named(`v${at}`, 'คลิปรีวิว', at + 1));
  assert.equal(new Set(cardPictures(twelve).values()).size, 12, 'twelve jobs of one kind, no picture twice');
  for (const one of cardPictures(Array.from({ length: 200 }, (_, at) => named(`n${at}`, 'งาน', 1 + at % 28))).values()) assert.ok(BOARD_COVERS.includes(one));
  assert.ok(['filmset', 'camera'].includes(cardPictures([named('t', '', 1, 'Video Production')]).get('t')!), 'a job with no telling name goes by its kind');
  // Chosen by the person: worn by that job alone, whatever its name; one the app does not know is as none.
  const dressed = cardPictures(jobs.map(one => (one.id === 'c' ? { ...one, cover: 'sandbar' } : one.id === 'd' ? { ...one, cover: 'nothing' } : one)));
  assert.deepEqual([...dressed].sort(), [...new Map([...pictures, ['c', 'sandbar'] as const])].sort());
  // None is forced (owner, 2026-12-23): one job without, the others as they were; or none by itself, and only what was chosen stays.
  const bare = cardPictures(jobs.map(one => (one.id === 'c' ? { ...one, cover: 'none' } : one)));
  assert.equal(bare.has('c'), false);
  assert.deepEqual([...bare].sort(), [...pictures].filter(([id]) => id !== 'c').sort());
  assert.deepEqual([...cardPictures(jobs.map(one => (one.id === 'c' ? { ...one, cover: 'sandbar' } : one)), false)], [['c', 'sandbar']]);
  assert.equal(autoPictures({ boardLook: { noPictures: true } }), false);
  assert.equal(autoPictures({}), true);
});

// Owner, 2026-12-23: "เรื่องปกอ่ะ กูเซ็ตค่าไหนไว้ ควรเป็นแบบนั้นนะ". A picture changed by itself when another job was added, deleted, renamed or moved.
test('a job keeps its picture whatever is done to the others, and the ones on the screen today are kept as they are', () => {
  const at = (id: string, name: string, day: string) => job({ id, name, type: '', startDate: day });
  const jobs = Array.from({ length: 40 }, (_, i) => at(`j${String(i * 37 % 40).padStart(2, '0')}`, ['ตัดต่อคลิป', 'แก้ดราฟ 4', 'ถ่ายภาพสินค้า', 'ORN'][i % 4], `2026-${String(1 + i % 12).padStart(2, '0')}-${String(1 + i * 5 % 28).padStart(2, '0')}`));
  const today = cardPictures(jobs), same = (list: typeof jobs, but = '') => { const now = cardPictures(list); for (const one of list) if (one.id !== but && today.has(one.id)) assert.equal(now.get(one.id), today.get(one.id), one.id); };
  const fresh = at('new', 'ตัดต่อคลิปเปิดร้าน', '2026-01-02');
  const added = keepPhotos(jobs, [fresh, ...jobs]);
  same(added);
  assert.equal(cardPictures(added).get('new'), photoFor(jobs, fresh), 'the form shows the picture the job is going to have');
  same(keepPhotos(jobs, jobs.slice(3)));
  same(keepPhotos(jobs, jobs.map((one, i) => (i === 5 ? { ...one, startDate: '2026-12-30' } : one))));
  same(keepPhotos(jobs, jobs.map((one, i) => (i === 7 ? { ...one, name: 'ถ่ายภาพงานแต่ง' } : one))));
  // Kept once, they stand by themselves: read back in any order, with others gone or come in from LINE, nothing is worked out again.
  assert.ok(added.every(one => one.photo));
  same(added.filter((_, i) => i % 3 === 0).reverse());
  assert.equal(keepPhotos(added, added), added);
  // A job LINE saved, with its own already, moves none of those not kept yet.
  same([...jobs, { ...at('line', 'ตัดต่อคลิป', '2026-01-01'), photo: photoFor(jobs, at('line', 'ตัดต่อคลิป', '2026-01-01')) }]);
  // What the person chose stands over it, on that job alone, and taking it off gives back the one it had.
  const chosen = keepPhotos(added, added.map(one => (one.id === 'j05' ? { ...one, cover: 'surfers' } : one)));
  assert.equal(cardPictures(chosen).get('j05'), 'surfers');
  same(chosen, 'j05');
  same(keepPhotos(chosen, chosen.map(one => ({ ...one, cover: null }))));
  // Several at once (a file, a list pasted) are unlike each other.
  const many = keepPhotos([], Array.from({ length: 12 }, (_, i) => at(`m${i}`, 'คลิปรีวิว', '2026-12-01')));
  assert.equal(new Set(many.map(one => one.photo)).size, 12);
  // A picture the app does not have is as none.
  assert.ok(BOARD_COVERS.includes(cardPictures([{ ...fresh, photo: 'castle' }]).get('new')!));
});
