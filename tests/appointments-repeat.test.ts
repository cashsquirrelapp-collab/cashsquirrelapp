// เตือนซ้ำ (owner, 2026-12-15: "ลูกค้ามีสอนพิเศษทุกวันเสาร์อาทิตย์ ... ต้องตั้งให้เขาได้ ตั้งซ้ำ", and "นับตามโควต้าเลย ได้ห้าครั้ง
// ก็คือจะตัด แล้วก็จะแนะนำการ์ดเติมโปร"): one appointment with its weekly days; each time is reminded and counted; past the
// month's count the rest are not sent and LINE says so once, with the plans.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { appointmentDays, cleanAppointment, daySchedule, occursOn, remindersInMonth, remindersOnDay, repeatWords, tidyAppointments, type Appointment } from '../shared/appointments.js';
import { timedReminderCount } from '../shared/jobReminders.js';
import { createToolbox, type Proposal, type ToolContext } from '../backend/src/ai/tools.js';
import { sendJobReminders, type JobReminderDependencies } from '../backend/src/handlers/send-job-reminders.js';
import { appointmentSetMessage } from '../backend/src/ai/lineAppointmentCard.js';
import { appointmentSavedText } from '../backend/src/ai/autoSave.js';
import type { LineMessage } from '../backend/src/services/line.js';

const env = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(env)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

// Monday 2026-12-14, 10:00 Bangkok.
const NOW = new Date('2026-12-14T03:00:00Z');
const weekend = (fields: Partial<Appointment> = {}) =>
  cleanAppointment({ id: 'apt-tutor001', title: 'สอนพิเศษน้องมิว', date: '2026-12-14', start: '10:00', remindBefore: 0, repeat: { days: [6, 0] }, ...fields }, NOW)!;

test('a weekly repeat: it starts on the first of its days, comes on each, says itself, and stays when its first day is old', () => {
  const a = weekend();
  assert.equal(a.date, '2026-12-19', 'the Saturday after the Monday it was set');
  assert.deepEqual(a.repeat, { days: [0, 6], until: null });
  assert.equal(repeatWords(a.repeat), 'ทุกวันเสาร์ อาทิตย์');
  assert.equal(repeatWords({ days: [1, 2, 3, 4, 5] }), 'ทุกวันจันทร์–ศุกร์');
  assert.equal(repeatWords({ days: [0, 1, 2, 3, 4, 5, 6] }), 'ทุกวัน');
  assert.equal(repeatWords({ days: [3], until: '2027-01-31' }), 'ทุกวันพุธ ถึง 2027-01-31');
  assert.deepEqual(appointmentDays(a, '2026-12-01', '2026-12-31'), ['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27']);
  assert.equal(occursOn(a, '2027-03-06'), true);
  assert.equal(occursOn(a, '2026-12-15'), false);
  assert.equal(occursOn(weekend({ repeat: { days: [6, 0], until: '2026-12-26' } }), '2026-12-27'), false, 'not after its end');
  assert.equal(daySchedule('2027-01-02', [], [a]).appointments[0]?.title, 'สอนพิเศษน้องมิว');
  // A reminder per time, its own id.
  const sunday = remindersOnDay(a, '2026-12-20');
  assert.deepEqual(sunday.map(time => [time.id, time.remindAt, time.remindTime]), [['apt-tutor001@2026-12-20', '2026-12-20', '10:00']]);
  const dayBefore = remindersOnDay(weekend({ remindBefore: 1440 }), '2026-12-25');
  assert.deepEqual(dayBefore.map(time => time.date), ['2026-12-26'], 'a day-before reminder of Saturday comes on Friday');
  assert.equal(remindersInMonth([a], '2026-12').length, 4);
  assert.equal(remindersInMonth([a], '2027-01').length, 10);
  assert.equal(remindersInMonth([weekend({ remindBefore: null })], '2026-12').length, 0, 'no reminder, nothing counted');
  // Every time counts; leaving the appointment out (the one being edited) leaves all its times out.
  assert.equal(timedReminderCount(remindersInMonth([a], '2026-12'), '2026-12'), 4);
  assert.equal(timedReminderCount(remindersInMonth([a], '2026-12'), '2026-12', a.id), 0);
  const old = { ...a, date: '2026-01-03' };
  assert.equal(tidyAppointments([old], '2026-12-14').length, 1, 'a repeat that still comes is kept');
  assert.equal(tidyAppointments([{ ...old, repeat: { days: [6], until: '2026-02-01' } }], '2026-12-14').length, 0);
});

function tools(options: { tier?: 'free' | 'pro'; appointments?: Appointment[] } = {}) {
  const saved: Proposal[] = [];
  const context: ToolContext = {
    user: { user_id: 'owner', jobs: [], statuses: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, appointments: options.appointments ?? [] },
      notif_settings: { lineUserId: 'U1' } } as unknown as ToolContext['user'],
    proposals: { async save(proposal) { saved.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: 'line',
    reminderTier: async () => options.tier ?? 'pro',
  };
  return { run: (args: Record<string, unknown>) => createToolbox(context)({ id: 'c', name: 'propose_add_appointment', args }), saved };
}

test('เลขา: "สอนพิเศษทุกเสาร์อาทิตย์ 10 โมง" is one appointment that repeats; on Free it keeps its reminder and says the count', async () => {
  const { run, saved } = tools({ tier: 'free' });
  const out = await run({ title: 'สอนพิเศษน้องมิว', date: '2026-12-19', start: '10:00', repeat_days: ['sat', 'sun'] });
  assert.equal((out.result as { ok: boolean }).ok, true);
  const record = saved[0]!.record as { appointments: Appointment[] };
  assert.deepEqual(record.appointments[0]!.repeat, { days: [0, 6], until: null });
  assert.equal(record.appointments[0]!.remindBefore, 0, 'reminded at each time');
  const rows = Object.fromEntries(saved[0]!.changes.map(row => [row.label, row.value]));
  assert.match(rows['ซ้ำ']!, /ทุกวันเสาร์ อาทิตย์/);
  assert.ok(rows['เริ่ม']);
  assert.match(rows['เหลือโควต้าเตือน']!, /เดือนนี้เตือนได้อีก 5 จาก 5 ครั้ง \(นัดนี้ 4 ครั้ง\)/);
  const card = out.card as { appointment?: { repeat?: string } };
  assert.equal(card.appointment?.repeat, 'ทุกวันเสาร์ อาทิตย์');
  assert.equal(appointmentSavedText([{ repeat: 'ทุกวันเสาร์ อาทิตย์' }]), 'ตั้งเตือนซ้ำทุกวันเสาร์ อาทิตย์ให้แล้วครับ ถ้าต้องเปลี่ยนเวลา กดแก้ไขเวลาที่การ์ดได้เลย');
  const line = JSON.stringify(appointmentSetMessage([{ id: 'apt-tutor001', title: 'สอนพิเศษน้องมิว', date: '2026-12-19', start: '10:00', remindAt: '2026-12-19', remindTime: '10:00', repeat: 'ทุกวันเสาร์ อาทิตย์' }]));
  assert.match(line, /เตือนซ้ำ ทุกวันเสาร์ อาทิตย์/);
  // Once (no repeat_days) stays once; today's time already gone starts it at the next.
  const { run: again, saved: more } = tools();
  await again({ title: 'วิ่ง', date: '2026-12-14', start: '07:00', repeat_days: ['mon'] });
  assert.equal((more[0]!.record as { appointments: Appointment[] }).appointments[0]!.date, '2026-12-21', '07:00 this Monday has gone by');
});

function run(appointment: Appointment, nowIso: string, month: Map<string, { id: string; remindAt?: string | null; remindTime?: string | null }[]> = new Map()) {
  const sent: LineMessage[][] = [];
  const claims = new Set<string>();
  const d: JobReminderDependencies = {
    now: () => new Date(nowIso), cronSecret: () => 'x', jobsAt: async () => [],
    appointmentsAt: async () => [{ userId: 'u1', appointment }, { userId: 'u1', appointment }],
    accounts: async ids => new Map(ids.map(id => [id, { email: null, lineUserId: `L-${id}`, userName: 'มด' }])),
    plans: async () => new Map(), monthReminders: async () => month,
    person: async () => ({ createdAt: '2026-01-01T00:00:00Z', paused: false }),
    claim: async key => (claims.has(key) ? false : (claims.add(key), true)), release: async key => { claims.delete(key); },
    sendLine: async (_to, messages) => { sent.push(messages); return 'accepted'; },
  };
  return { d, sent };
}

test('the minute run reminds each time of one that repeats, once, even when it is read twice', async () => {
  const a = weekend();
  const { d, sent } = run(a, '2026-12-27T03:00:00Z'); // Sunday 10:00
  const result = await sendJobReminders(d);
  assert.equal(result.sent, 1);
  assert.match(String((sent[0]![0] as { text: string }).text), /ถึงเวลานัด สอนพิเศษน้องมิว แล้วนะครับ/);
  assert.equal((await sendJobReminders(d)).sent, 0, 'not twice');
  assert.equal((await sendJobReminders(run(a, '2026-12-28T03:00:00Z').d)).sent, 0, 'not on a Monday');
});

test('Free past its five: that time is not reminded, and LINE says so once a month with the plans card', async () => {
  const a = weekend();
  const month = new Map([['u1', remindersInMonth([a], '2027-01').map(time => ({ id: time.id, remindAt: time.remindAt, remindTime: time.remindTime }))]]);
  // The sixth time in January: Sunday the 17th.
  const { d, sent } = run(a, '2027-01-17T03:00:00Z', month);
  const result = await sendJobReminders(d);
  assert.equal(result.sent, 0);
  assert.equal(result.limitNotes, 1);
  assert.equal(sent.length, 1);
  assert.match(String((sent[0]![0] as { text: string }).text), /เดือนนี้เลขาเตือนใน LINE ครบ 5 ครั้งของบัญชีฟรีแล้วครับ สอนพิเศษน้องมิว เลยยังไม่ได้เตือน .*อัปเกรดเป็น Pro/);
  assert.equal(sent[0]![1]!.type, 'flex');
  assert.match(String((sent[0]![1] as { altText: string }).altText), /เดือนนี้เตือนใน LINE ครบโควต้าแล้ว/);
  // The fifth (Saturday the 16th) was still sent.
  assert.equal((await sendJobReminders(run(a, '2027-01-16T03:00:00Z', month).d)).sent, 1);
  // The note comes once a month.
  await sendJobReminders(d);
  assert.equal(sent.length, 1);
});
