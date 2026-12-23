// Owner, 2026-12-23, of jobs taken up again that said "15 ธ.ค. · เลย 8 วัน": "มันเลยกำหนดส่งงานยังไงทั้งที่กูส่งแล้ว ... กูแค่ตั้งเตือนไว้ 15 ธันวาเฉยๆ ...
// มันแค่เป็นการแจ้งเตือนเฉยๆ". Late is only for work never sent, past a day given for sending it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayGiven, deliveryDayOf, dueDay, oldDelivery } from '../shared/deliveryDay.js';
import { onlyRemindsOn } from '../shared/reminderDay.js';
import { backToWork } from '../shared/jobStage.js';
import { findDeliveriesDue, type JobRow } from '../shared/dueJobs.js';
import { daySchedule } from '../shared/appointments.js';
import { deliveryEdit } from '../frontend/src/features/jobs/jobFieldEdits.js';
import { buildCalendarEvents } from '../frontend/src/features/calendar/calendarEvents.js';
import { daysToDeliver } from '../frontend/src/features/calendar/boardData.js';
import { isReminderDue } from '../frontend/src/utils.js';
import { jobMonthDate } from '../shared/monthlySummary.js';
import { weekPlan } from '../backend/src/ai/weekPlan.js';
import { createToolbox, type Proposal, type ToolContext } from '../backend/src/ai/tools.js';
import type { Job } from '../shared/types.js';

const TODAY = '2026-12-23', NOW = new Date('2026-12-23T03:00:00Z');
const job = (over: Partial<Job> = {}) => ({ id: 'j1', name: 'งาน 12 คลิป', client: 'ปล่อยจอย', type: 'ตัดต่อ', value: 5000, received: 0, pending: 5000, status: 'pending', paymentStatus: 'unpaid',
  creditTerm: 7, note: '', postDate: '2026-12-15', payDate: '2026-12-22', dueDate: '2026-12-22', isPosted: true, ...over }) as Job;
const again = (over: Partial<Job> = {}) => { const sent = job(over); return { ...sent, ...backToWork(sent, TODAY) } as Job; };

test('a job that already went out and is taken up again has no day it is late from, anywhere', () => {
  const back = again();
  assert.deepEqual([back.postDate, back.sentBefore, oldDelivery(back), deliveryDayOf(back), dueDay(back), daysToDeliver(back, TODAY)], ['2026-12-15', '2026-12-15', true, '', '', null]);
  assert.equal(jobMonthDate(back), jobMonthDate({ ...back, sentBefore: null }), 'its month does not move');
  assert.deepEqual(findDeliveriesDue([back as unknown as JobRow], new Date('2026-12-16T01:00:00Z')), [], 'no 08:00 reminder either');
  assert.deepEqual(daySchedule('2026-12-15', [back as never], []).deliveries, []);
  assert.ok(![...buildCalendarEvents([back], TODAY).values()].flat().some(event => event.kind === 'post'));
  assert.deepEqual(weekPlan({ user_id: 'u', jobs: [{ ...back, postDate: TODAY, sentBefore: TODAY }], invoices: [], settings: {} } as never, { now: NOW }).deliver, []);
});

test('work never sent is late past the day given for it, and a new day given after a delivery counts again, the same day too', () => {
  const open = job({ isPosted: false, postDate: '2026-12-20' });
  assert.deepEqual([dueDay(open), daysToDeliver(open, TODAY)], ['2026-12-20', -3]);
  assert.deepEqual(findDeliveriesDue([open as unknown as JobRow], NOW).map(item => item.diffDays), [-3]);
  const back = again();
  for (const day of ['2026-12-28', '2026-12-15']) {
    const patch = deliveryEdit(back, day)!;
    assert.deepEqual([patch.postDate, patch.sentBefore, dueDay({ ...back, ...patch })], [day, null, day]);
  }
  assert.equal(deliveryEdit(back, ''), null, 'there is no day to take off');
  assert.deepEqual(dayGiven(open), {}, 'nothing extra on a job that never went out');
  assert.ok(!('sentBefore' in deliveryEdit(open, '2026-12-30')!));
});

test('a delivery day still ahead stays the plan when the job is taken back, and pieces all ticked leave nothing late', () => {
  const back = again({ postDate: '2026-12-28' });
  assert.deepEqual([back.sentBefore, dueDay(back)], [null, '2026-12-28']);
  const out = job({ isPosted: false, postDate: '2026-12-20', parts: [{ id: 'p-1', name: 'คลิป 1', sent: true }, { id: 'p-2', name: 'คลิป 2', sent: true }] });
  assert.deepEqual([daysToDeliver(out, TODAY), deliveryDayOf(out)], [null, '2026-12-20']);
  assert.equal(daysToDeliver({ ...out, parts: [out.parts![0], { id: 'p-2', name: 'คลิป 2' }] }, TODAY), -3);
});

test('a job taken back before the day was kept: the switch itself says so, only for days up to then', () => {
  assert.equal(dueDay(job({ isPosted: false, stageByHand: true })), '');
  assert.equal(dueDay(job({ isPosted: false, stageByHand: true, postDate: '2026-12-29' })), '2026-12-29');
  assert.equal(dueDay(job({ isPosted: false, stageByHand: true, sentBefore: null })), '2026-12-15');
});

test('a message that only asks to be reminded on a day gives no delivery day', () => {
  const reads: [string, string, boolean][] = [
    ['ตั้งเตือนงาน 12 คลิป วันที่ 15 ธันวา', '2026-12-15', true], ['เตือนงานนี้ 15 ธ.ค. หน่อย', '2026-12-15', true], ['พรุ่งนี้เตือนงานปล่อยจอยด้วย', '2026-12-24', true],
    ['เตือนงานโลโก้ 28/12', '2026-12-28', true], ['เตือนงานโลโก้วันศุกร์', '2026-12-25', true],
    ['ส่งงานวันที่ 28 ธ.ค. เตือนด้วย', '2026-12-28', false], ['งานโลโก้ เดดไลน์ 28 ธ.ค. เตือนก่อนวันนึง', '2026-12-28', false],
    ['เตือนด้วยตอน 9 โมง', '2027-01-09', false], ['เตือนด้วยนะ', '2026-12-28', false], ['งานโลโก้ 28 ธ.ค.', '2026-12-28', false], ['เตือนงานนี้วันที่ 15', '2027-01-05', false],
  ];
  for (const [text, day, only] of reads) assert.equal(onlyRemindsOn(text, day, TODAY), only, text);
});

function fixture(text: string, jobs: Job[] = []) {
  const saved: Proposal[] = [];
  const context = { user: { user_id: 'owner', jobs, statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], settings: {}, notif_settings: { lineUserId: 'U1' } },
    proposals: { async save(proposal: Proposal) { saved.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: 'line', requestText: text, reminderTier: async () => 'pro' } as unknown as ToolContext;
  return { saved, run: (name: string, args: Record<string, unknown>) => createToolbox(context)({ id: 'call', name, args }) };
}

test('เลขา: a reminder asked for sets the reminder and no deadline; a delivery day said stays one', async () => {
  const add = { name: 'งานโลโก้', value: 5000, client: 'ร้านกาแฟ', delivered: false, delivery_date: '2026-12-28', payment_status: 'unpaid', credit_term_days: 0, wht_rate: 0 };
  const only = fixture('งานโลโก้ ร้านกาแฟ 5,000 เตือนวันที่ 28 ธ.ค.');
  assert.equal(((await only.run('propose_add_job', { ...add })).result as { ok: boolean }).ok, true);
  let record = only.saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([record.postDate || '', record.remindAt, dueDay(record)], ['', '2026-12-28', '']);
  const due = fixture('งานโลโก้ ร้านกาแฟ 5,000 ส่งวันที่ 28 ธ.ค. เตือนด้วย');
  await due.run('propose_add_job', { ...add });
  record = due.saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([record.postDate, record.remindAt, dueDay(record)], ['2026-12-28', '2026-12-28', '2026-12-28']);
  const edit = fixture('ตั้งเตือนงาน 12 คลิป วันที่ 28 ธันวา', [job({ isPosted: false, postDate: '' })]);
  await edit.run('propose_edit_job', { job_id: 'j1', delivery_date: '2026-12-28', remind_date: '2026-12-28' });
  record = edit.saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([record.postDate || '', record.remindAt], ['', '2026-12-28']);
});

test('เลขา: told that a delivered job is in progress again, the old day is no deadline until a new one is given', async () => {
  const f = fixture('งาน 12 คลิป ยังทำอยู่', [job()]);
  await f.run('propose_edit_job', { job_id: 'j1', delivered: false });
  const back = f.saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([back.isPosted, back.sentBefore, dueDay(back)], [false, '2026-12-15', '']);
  const next = fixture('งาน 12 คลิป ส่งใหม่วันที่ 30', [back]);
  await next.run('propose_edit_job', { job_id: 'j1', delivery_date: '2026-12-30' });
  assert.equal(dueDay(next.saved.at(-1)!.record as unknown as Job), '2026-12-30');
});

test('a reminder to send the work, or about something else, is never told as money to follow up', () => {
  const ring = (remindKind: Job['remindKind']) => isReminderDue(job({ isPosted: false, remindAt: '2026-12-15', remindTime: '09:00', remindKind }), TODAY);
  assert.deepEqual([ring('deliver'), ring('other'), ring('payment'), ring(null), ring(undefined)], [false, false, true, true, true]);
});
