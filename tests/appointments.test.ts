// นัดหมาย (owner, 2026-12-12): appointments on the calendar, เลขา's ว่างไหม, its appointment cards, the LINE reminder at the
// time and the month's count shared with the job reminders, and moving cards between days on the computer calendar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appointmentReminderLine, appointmentsOf, cleanAppointment, daySchedule, moveAppointment, tidyAppointments, type Appointment } from '../shared/appointments.js';
import { createToolbox, toolsFor, type Proposal, type ToolContext } from '../backend/src/ai/tools.js';
import { sendJobReminders, type JobReminderDependencies } from '../backend/src/handlers/send-job-reminders.js';
import { routeMessage } from '../backend/src/ai/router.js';
import { canMoveJobEvent, jobMoveFor } from '../frontend/src/features/calendar/calendarMoves.js';
import type { LineMessage } from '../backend/src/services/line.js';
import type { Job } from '../shared/types.js';

// 2026-12-12 10:00 Bangkok.
const NOW = new Date('2026-12-12T03:00:00Z');
const apt = (fields: Partial<Appointment>) => cleanAppointment({ title: 'ประชุมลูกค้า', date: '2026-12-15', ...fields }, NOW)!;

test('an appointment is cleaned: a time or all day, its reminder worked out from the start, all-day from 08:00', () => {
  const meeting = apt({ start: '14:00', end: '15:00', remindBefore: 30, place: 'สยาม' });
  assert.match(meeting.id, /^apt-/);
  assert.deepEqual([meeting.remindAt, meeting.remindTime], ['2026-12-15', '13:30']);
  const allDay = apt({ start: null, remindBefore: 1440 });
  assert.deepEqual([allDay.remindAt, allDay.remindTime], ['2026-12-14', '08:00'], 'a day before, counted from 08:00');
  assert.equal(apt({ start: '14:00', end: '13:00' }).end, null, 'an end before the start is dropped');
  assert.equal(apt({ start: '14:00' }).remindAt, null, 'no reminder unless asked');
  assert.equal(cleanAppointment({ title: ' ', date: '2026-12-15' }, NOW), null);
  assert.equal(cleanAppointment({ title: 'x', date: '2026-02-30' }, NOW), null);
});

test('the reminder is one spoken line without the clock of the moment it is sent', () => {
  assert.equal(appointmentReminderLine(apt({ start: '14:00', place: 'สยาม', remindBefore: 0 })), 'ถึงเวลานัด ประชุมลูกค้า ที่สยาม แล้วนะครับ');
  const soon = appointmentReminderLine(apt({ start: '14:00', remindBefore: 30 }));
  assert.match(soon, /^อีก 30 นาที มีนัด ประชุมลูกค้า/);
  assert.doesNotMatch(soon, /13:30/);
  assert.match(appointmentReminderLine(apt({ start: '14:00', remindBefore: 1440 })), /^พรุ่งนี้/);
});

test('moving an appointment moves its reminder; old ones are tidied away; odd saved shapes are ignored', () => {
  const moved = moveAppointment(apt({ start: '14:00', remindBefore: 30 }), '2026-12-20', NOW);
  assert.deepEqual([moved.date, moved.remindAt, moved.remindTime], ['2026-12-20', '2026-12-20', '13:30']);
  const tidy = tidyAppointments([apt({ date: '2026-01-01' }), apt({ date: '2026-12-01' })], '2026-12-12');
  assert.deepEqual(tidy.map(item => item.date), ['2026-12-01'], 'more than 120 days old goes');
  assert.equal(appointmentsOf({ appointments: [{ id: 1 }, null, apt({})] }).length, 1);
  assert.deepEqual(appointmentsOf(null), []);
});

const job = (fields: Partial<Job>): Job => ({ id: 'j1', name: 'คลิปรีวิว', value: 5000, received: 0, pending: 5000, client: 'แบรนด์ บี', type: 'x', status: 'pending',
  paymentStatus: 'unpaid', creditTerm: 7, note: '', postDate: '2026-12-16', payDate: '2026-12-23', dueDate: '2026-12-23', isPosted: false, ...fields } as Job);

test('ว่างไหม: a day with nothing is free, and the work due in the next days is named', () => {
  const day = daySchedule('2026-12-15', [job({})], [], 3);
  assert.equal(day.free, true);
  assert.deepEqual(day.soonAfter.map(item => [item.name, item.daysAfter]), [['คลิปรีวิว', 1]]);
  const busy = daySchedule('2026-12-16', [job({})], [apt({ date: '2026-12-16' })], 3);
  assert.equal(busy.free, false);
  assert.equal(busy.deliveries.length, 1);
  assert.equal(busy.appointments.length, 1);
  assert.equal(daySchedule('2026-12-16', [job({ isPosted: true })], [], 3).deliveries.length, 0, 'work already delivered does not make a day busy');
});

function fixture(options: { tier?: 'free' | 'plus' | 'pro'; appointments?: Appointment[]; jobs?: Record<string, unknown>[]; lineUserId?: string | null } = {}) {
  const saved: Proposal[] = [];
  const context: ToolContext = {
    user: { user_id: 'owner', jobs: options.jobs ?? [job({}) as unknown as Record<string, unknown>], statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }],
      settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, appointments: options.appointments ?? [] },
      notif_settings: options.lineUserId === null ? {} : { lineUserId: 'U1' } } as unknown as ToolContext['user'],
    proposals: { async save(proposal) { saved.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: 'app',
    reminderTier: async () => options.tier ?? 'pro',
  };
  const run = (name: string, args: Record<string, unknown>) => createToolbox(context)({ id: 'call', name, args });
  return { run, saved };
}
const result = (reply: { result: unknown }) => reply.result as Record<string, any>;

test('check_schedule answers from jobs and appointments, on both routes', async () => {
  assert.ok(toolsFor('chat').some(tool => tool.name === 'check_schedule'));
  assert.ok(!toolsFor('chat').some(tool => tool.name === 'propose_add_appointment'), 'the light route only reads');
  assert.ok(toolsFor('action').some(tool => tool.name === 'propose_add_appointment'));
  const { run } = fixture({ appointments: [apt({ date: '2026-12-29', start: '10:00' })] });
  const free = result(await run('check_schedule', { date: '2026-12-15' }));
  assert.equal(free.free, true);
  assert.equal(free.work_due_soon_after[0].name, 'คลิปรีวิว');
  const busy = result(await run('check_schedule', { date: '2026-12-29' }));
  assert.equal(busy.free, false);
  assert.match(busy.appointments[0].appointment_id, /^apt-/);
  const range = result(await run('check_schedule', { date: '2026-12-14', end_date: '2026-12-31' }));
  assert.deepEqual(range.days.map((day: { date: string }) => day.date), ['2026-12-16', '2026-12-23', '2026-12-29']);
  assert.equal(result(await run('check_schedule', { date: '29/12' })).ok, false);
});

test('เพิ่มนัด prepares one settings card that keeps every other setting; nothing is saved before it is confirmed', async () => {
  const { run, saved } = fixture();
  const reply = result(await run('propose_add_appointment', { title: 'ประชุมลูกค้าแบรนด์เอ', date: '2026-12-15', start: '14:00', place: 'สยาม', remind_before_minutes: 30 }));
  assert.equal(reply.ok, true);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].kind, 'edit_settings');
  assert.equal(saved[0].title, 'เพิ่มนัด 1 นัด');
  const record = saved[0].record as { monthlyExpense: number; appointments: Appointment[] };
  assert.equal(record.monthlyExpense, 0, 'other settings stay');
  assert.equal(record.appointments[0].remindTime, '13:30');
  assert.deepEqual(saved[0].changes.map(change => change.label), ['นัด', 'วัน', 'เวลา', 'สถานที่', 'เตือนใน LINE']);
  assert.match(String(reply.reminder_will_say), /อีก 30 นาที/);
});

test('a new appointment is always reminded: at its time, 10:00 when no time was said; -1 only when told not to (owner, 2026-12-12)', async () => {
  const added = async (args: Record<string, unknown>) => {
    const f = fixture();
    const reply = result(await f.run('propose_add_appointment', { title: 'x', ...args }));
    return { reply, saved: (f.saved[0]?.record as { appointments: Appointment[] } | undefined)?.appointments.find(item => item.title === 'x'), changes: f.saved[0]?.changes };
  };
  const timed = await added({ date: '2026-12-15', start: '14:00' });
  assert.deepEqual([timed.saved?.remindBefore, timed.saved?.remindAt, timed.saved?.remindTime], [0, '2026-12-15', '14:00']);
  assert.equal(timed.changes?.find(change => change.label === 'เตือนใน LINE')?.value, 'ตรงเวลานัด');
  // No time said (owner, 2026-12-12: "ถ้าเขาไม่ได้บอกเวลาเอา 10 โมงเลย"): set at 10:00 and reminded then.
  const untimed = await added({ date: '2026-12-15' });
  assert.deepEqual([untimed.saved?.start, untimed.saved?.remindAt, untimed.saved?.remindTime], ['10:00', '2026-12-15', '10:00']);
  assert.match(String(untimed.reply.time_set_for_you), /10:00/);
  assert.equal(untimed.changes?.find(change => change.label === 'เวลา')?.value, '10:00 น. (ไม่ได้ระบุเวลา ตั้งให้ก่อน)');
  const told = await added({ date: '2026-12-15', start: '14:00', remind_before_minutes: -1 });
  assert.equal(told.saved?.remindTime, null);
  // 10:00 Bangkok now: one written down afterwards is kept, without a reminder, instead of refused.
  const past = await added({ date: '2026-12-12', start: '09:00' });
  assert.equal(past.reply.ok, true);
  assert.equal(past.saved?.remindTime, null);
  assert.match(String(past.reply.reminder_not_set), /ถึงเวลานัดแล้ว/);
});

test('the calendar is never limited: without LINE or past the month\'s count an appointment is saved without its reminder (owner, 2026-12-12)', async () => {
  const noLine = fixture({ lineUserId: null });
  const unlinked = result(await noLine.run('propose_add_appointment', { title: 'x', date: '2026-12-15', start: '14:00', remind_before_minutes: 30 }));
  assert.equal(unlinked.ok, true);
  assert.match(String(unlinked.reminder_not_set), /LINE/);
  assert.equal((noLine.saved[0].record as { appointments: Appointment[] }).appointments[0].remindTime, null);
  assert.match(String(result(await fixture().run('propose_add_appointment', { title: 'x', date: '2026-12-12', start: '10:10', remind_before_minutes: 30 })).error), /ผ่านไปแล้ว/);
  const timedJobs = Array.from({ length: 3 }, (_, i) => ({ ...job({ id: `t${i}` }), remindAt: '2026-12-20', remindTime: '09:00' }) as unknown as Record<string, unknown>);
  const appointments = [apt({ date: '2026-12-21', start: '10:00', remindBefore: 0 }), apt({ date: '2026-12-22', start: '10:00', remindBefore: 0 })];
  const full = fixture({ tier: 'free', jobs: timedJobs, appointments });
  const over = result(await full.run('propose_add_appointment', { title: 'x', date: '2026-12-15', start: '14:00', remind_before_minutes: 30 }));
  assert.equal(over.ok, true, 'still saved');
  assert.equal(full.saved[0].changes.find(change => change.label === 'เตือนใน LINE')?.value, 'ไม่เตือน (บัญชีฟรีเตือนได้เดือนละ 5 ครั้ง เดือนนี้ครบแล้ว)');
  const saved = (full.saved[0].record as { appointments: Appointment[] }).appointments.find(item => item.title === 'x')!;
  assert.deepEqual([saved.remindBefore, saved.remindAt, saved.remindTime], [null, null, null]);
  const roomy = fixture({ tier: 'plus', jobs: timedJobs, appointments });
  await roomy.run('propose_add_appointment', { title: 'x', date: '2026-12-15', start: '14:00', remind_before_minutes: 30 });
  assert.equal(roomy.saved[0].changes.find(change => change.label === 'เหลือโควต้าเตือน')?.value, '14 จาก 20 ครั้ง');
  const job5 = fixture({ tier: 'free', jobs: [...timedJobs, job({ id: 'j1' }) as unknown as Record<string, unknown>], appointments });
  assert.match(String(result(await job5.run('propose_edit_job', { job_id: 'j1', remind_date: '2026-12-25', remind_time: '09:00' })).error), /เดือนละ 5 ครั้ง/, 'a job reminder counts the appointments too');
});

test('edit and delete need an appointment of the account; editing keeps what was not asked', async () => {
  const existing = apt({ start: '14:00', place: 'สยาม' });
  const { run, saved } = fixture({ appointments: [existing] });
  assert.equal(result(await run('propose_edit_appointment', { appointment_id: 'apt-nothere1' })).ok, false);
  assert.equal(result(await run('propose_edit_appointment', { appointment_id: existing.id, date: '2026-12-18' })).ok, true);
  const edited = (saved[0].record as { appointments: Appointment[] }).appointments;
  assert.equal(edited.length, 1);
  assert.deepEqual([edited[0].date, edited[0].start, edited[0].place], ['2026-12-18', '14:00', 'สยาม']);
  assert.equal(saved[0].title, 'แก้ไขนัด');
  await run('propose_delete_appointment', { appointment_id: existing.id });
  assert.equal(saved[1].title, 'ลบนัด');
  assert.deepEqual((saved[1].record as { appointments: Appointment[] }).appointments, []);
});

test('นัด messages go to the action route; a question about whether one can stays on chat', () => {
  assert.equal(routeMessage({ text: 'นัดประชุมลูกค้าพรุ่งนี้บ่ายสองเตือนก่อนครึ่งชั่วโมง' }), 'action');
  assert.equal(routeMessage({ text: 'จดนัดหาหมอวันที่ 20' }), 'action');
  assert.equal(routeMessage({ text: 'วันที่ 29 ว่างไหม' }), 'chat');
});

function deps(appointments: { userId: string; appointment: Appointment }[], month = new Map()) {
  const sent: { to: string; messages: LineMessage[] }[] = [];
  const claims = new Set<string>();
  const d: JobReminderDependencies = {
    now: () => new Date('2026-12-15T06:30:00Z'), // 13:30 Bangkok
    cronSecret: () => 'x',
    jobsAt: async () => [],
    appointmentsAt: async () => appointments,
    accounts: async ids => new Map(ids.map(id => [id, { email: null, lineUserId: `L-${id}`, userName: 'มด' }])),
    plans: async () => new Map(),
    monthReminders: async () => month,
    person: async () => ({ createdAt: '2026-01-01T00:00:00Z', paused: false }),
    claim: async key => (claims.has(key) ? false : (claims.add(key), true)),
    release: async key => { claims.delete(key); },
    sendLine: async (to, messages) => { sent.push({ to, messages }); return 'accepted'; },
  };
  return { d, sent };
}

test('the minute run sends an appointment reminder once, as a spoken line', async () => {
  const meeting = apt({ start: '14:00', remindBefore: 30, place: 'สยาม' });
  const later = apt({ id: 'apt-later01', date: '2026-12-15', start: '17:00', remindBefore: 30 });
  const { d, sent } = deps([{ userId: 'u1', appointment: meeting }, { userId: 'u1', appointment: later }]);
  const first = await sendJobReminders(d);
  assert.equal(first.sent, 1, 'only the one due now');
  assert.equal(sent[0].to, 'L-u1');
  assert.equal(sent[0].messages[0].type, 'text');
  assert.match(String((sent[0].messages[0] as { text: string }).text), /อีก 30 นาที มีนัด ประชุมลูกค้า ที่สยาม/);
  assert.equal((await sendJobReminders(d)).sent, 0, 'not twice');
});

test('a Free account past its five a month (jobs and appointments together) gets no more appointment reminders', async () => {
  const meeting = apt({ start: '14:00', remindBefore: 30 });
  const earlier = Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, remindAt: '2026-12-02', remindTime: '09:00' }));
  const { d, sent } = deps([{ userId: 'u1', appointment: meeting }], new Map([['u1', [...earlier, { id: meeting.id, remindAt: meeting.remindAt, remindTime: meeting.remindTime }]]]));
  const result = await sendJobReminders(d);
  assert.equal(result.sent, 0);
  // Not reminded; LINE says so once with the plans (owner, 2026-12-15; appointments-repeat.test.ts).
  assert.equal(sent.length, 1);
  assert.equal(result.limitNotes, 1);
});

test('calendar moves: a planned delivery drags its due day along; money received and delivered work stay', () => {
  const planned = job({ creditTerm: 7, postDate: '2026-12-16', payDate: '2026-12-23' });
  assert.deepEqual(jobMoveFor({ kind: 'post', date: '2026-12-16' }, planned, '2026-12-18'), { postDate: '2026-12-18', payDate: '2026-12-25', dueDate: '2026-12-25' });
  const handDue = job({ creditTerm: 7, postDate: '2026-12-16', payDate: '2026-12-31' });
  assert.deepEqual(jobMoveFor({ kind: 'post', date: '2026-12-16' }, handDue, '2026-12-18'), { postDate: '2026-12-18' }, 'a due day typed by hand stays');
  assert.equal(canMoveJobEvent({ kind: 'post' }, job({ isPosted: true })), false);
  assert.equal(canMoveJobEvent({ kind: 'paid' }, planned), false);
  assert.deepEqual(jobMoveFor({ kind: 'overdue', date: '2026-12-09' }, job({ isPosted: true }), '2026-12-20'), { payDate: '2026-12-20', dueDate: '2026-12-20' });
  assert.equal(canMoveJobEvent({ kind: 'creditTerm' }, job({ installments: [{ id: 'i1' }] } as Partial<Job>)), false);
  assert.equal(jobMoveFor({ kind: 'post', date: '2026-12-16' }, planned, '2026-12-16'), null);
  // A job with no day until now (ตารางงาน's table) gets its due day with the first one, by its credit term.
  assert.deepEqual(jobMoveFor({ kind: 'post', date: '' }, job({ isPosted: false, postDate: '', payDate: '', creditTerm: 0, excludeHolidays: false }), '2026-12-18'), { postDate: '2026-12-18', payDate: '2026-12-18', dueDate: '2026-12-18' });
});

test('a failed appointment read never stops the job reminders', async () => {
  const { d } = deps([]);
  d.appointmentsAt = async () => { throw new Error('down'); };
  d.jobsAt = async () => [{ userId: 'u1', job: { id: 'j', name: 'งาน j', isPosted: true, remindAt: '2026-12-15', remindTime: '13:30', remindKind: 'other', remindNote: 'โทรหาลูกค้า' } }];
  const realError = console.error;
  console.error = () => {};
  try { assert.equal((await sendJobReminders(d)).sent, 1); } finally { console.error = realError; }
});
