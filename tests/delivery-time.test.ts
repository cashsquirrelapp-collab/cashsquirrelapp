import test from 'node:test';
import assert from 'node:assert/strict';
import { DELIVERY_TIMES, deliveryAtMorning, deliveryTime, dueWindow, parseThaiClock } from '../shared/deliveryTime.js';
import { notificationPreferences } from '../shared/validation.js';
import { deliveryTimeRequest, handleDeliveryTimeText, type DeliveryTimeUser } from '../backend/src/services/lineDeliveryTime.js';
import { sendDeliveryReminders, type DeliveryAccount, type DeliveryDependencies } from '../backend/src/handlers/send-delivery-reminders.js';
import type { LineMessage } from '../backend/src/services/line.js';
import type { DeliveryOutcome } from '../backend/src/services/notificationOutcome.js';

// เวลาเตือนส่งงาน (owner, 2026-12-11: "อยากปรับได้อิสระโดยที่ไม่จำเป็นต้องแจ้ง 8 โมงเช้า ... สามารถบอกน้องใน LINE หรือจะ
// ปรับเวลาเองก็ได้"): the work due goes at the person's own time, the money due stays at 08:00.

test('times as people write them in Thai, rounded to the quarter hour the reminders run on', () => {
  const cases: [string, string | null][] = [
    ['19:00', '19:00'], ['19.30 น.', '19:30'], ['๑๙:๐๐', '19:00'], ['7:10', '07:15'], ['23:55', '00:00'],
    ['1 ทุ่ม', '19:00'], ['หนึ่งทุ่ม', '19:00'], ['สองทุ่มครึ่ง', '20:30'], ['ห้าทุ่ม', '23:00'], ['หกทุ่ม', '00:00'],
    ['6 โมงเย็น', '18:00'], ['หกโมงเย็น', '18:00'], ['บ่ายสาม', '15:00'], ['บ่าย 3 โมงครึ่ง', '15:30'], ['บ่ายโมง', '13:00'],
    ['7 โมงเช้า', '07:00'], ['เจ็ดโมง', '07:00'], ['10 โมง', '10:00'], ['4 โมง', '16:00'], ['สิบเอ็ดโมง', '11:00'],
    ['ตี 5', '05:00'], ['เที่ยง', '12:00'], ['เที่ยงคืน', '00:00'], ['เที่ยงครึ่ง', '12:30'], ['7pm', '19:00'], ['7 am', '07:00'],
    ['18 นาฬิกา', '18:00'], ['ตอน 21', '21:00'], ['บ่าย 2.30', '14:30'],
    ['เตือนส่งงานหน่อย', null], ['ตอนเย็น', null], ['งานตัดต่อ 3000', null],
  ];
  for (const [text, time] of cases) assert.equal(parseThaiClock(text), time, text);
});

test('unset or 08:00 goes with the 08:00 reminder; only quarter hours are kept', () => {
  assert.equal(DELIVERY_TIMES.length, 96);
  assert.equal(DELIVERY_TIMES[0], '00:00');
  assert.equal(DELIVERY_TIMES.at(-1), '23:45');
  assert.equal(deliveryTime({}), '08:00');
  assert.equal(deliveryTime({ deliveryReminderTime: '19:00' }), '19:00');
  assert.equal(deliveryTime({ deliveryReminderTime: '19:10' }), '08:00');
  assert.equal(deliveryAtMorning(undefined), true);
  assert.equal(deliveryAtMorning({ deliveryReminderTime: '08:00' }), true);
  assert.equal(deliveryAtMorning({ deliveryReminderTime: '06:45' }), false);
  assert.equal(notificationPreferences.safeParse({ deliveryReminderTime: '19:15' }).success, true);
  for (const bad of ['19:10', '24:00', '7:00', 'บ่ายสาม']) assert.equal(notificationPreferences.safeParse({ deliveryReminderTime: bad }).success, false, bad);
});

test('a run sends for its own quarter hour and catches up the three before it, never across midnight', () => {
  // 19:00 Bangkok = 12:00 UTC.
  assert.deepEqual(dueWindow(new Date('2026-12-11T12:00:20Z')), { from: '18:15', to: '19:00' });
  assert.deepEqual(dueWindow(new Date('2026-12-11T12:20:00Z')), { from: '18:30', to: '19:15' });
  assert.deepEqual(dueWindow(new Date('2026-12-11T17:15:00Z')), { from: '00:00', to: '00:15' });
});

test('LINE: only messages about the delivery reminder\'s time are read; one job, turning it off and long messages go to เลขา', () => {
  assert.deepEqual(deliveryTimeRequest('เตือนส่งงานตอน 1 ทุ่ม'), { kind: 'set', time: '19:00' });
  assert.deepEqual(deliveryTimeRequest('ตั้งเวลาแจ้งเตือนส่งงาน 19:30'), { kind: 'set', time: '19:30' });
  assert.deepEqual(deliveryTimeRequest('อยากให้แจ้งเตือนงานที่ต้องส่งตอนหกโมงเช้า'), { kind: 'set', time: '06:00' });
  assert.deepEqual(deliveryTimeRequest('ไม่ต้องเตือนส่งงานตอน 8 โมง เปลี่ยนเป็นบ่ายสอง'), { kind: 'set', time: '14:00' });
  assert.deepEqual(deliveryTimeRequest('เตือนส่งงานกี่โมง'), { kind: 'ask' });
  assert.deepEqual(deliveryTimeRequest('อยากเปลี่ยนเวลาเตือนส่งงาน'), { kind: 'ask' });
  for (const other of ['ไม่ต้องเตือนส่งงานแล้ว', 'ปิดเตือนส่งงานตอน 8 โมง', 'เตือนส่งงานโลโก้ให้ลูกค้า A พรุ่งนี้ตอนบ่ายสาม', 'เตือนส่งงานวันที่ 15 ตอน 10 โมง',
    'งานตัดต่อ 3000', 'ค่ากาแฟ 60', 'ส่งงานแล้ว', `เตือนส่งงานตอน 1 ทุ่ม ${'ก'.repeat(80)}`]) assert.equal(deliveryTimeRequest(other), null, other);
});

const text = (message: LineMessage | null) => (message && message.type === 'text' ? message.text : '');

test('LINE: the time is saved where the app keeps it, turned on, and said back as lines; the money stays at 08:00', async () => {
  const saved: [string, string][] = [];
  const deps = { allowed: async () => true, save: async (userId: string, time: string) => { saved.push([userId, time]); } };
  const user: DeliveryTimeUser = { user_id: 'u1', notif_settings: { dailyDigestEnabled: true } };
  const reply = await handleDeliveryTimeText(user, 'เตือนส่งงานตอน 1 ทุ่ม', deps);
  assert.deepEqual(saved, [['u1', '19:00']]);
  assert.equal(text(reply), 'ตั้งเวลาเตือนส่งงานแล้วครับ\nเตือนส่งงาน: ทุกวัน 19:00 น.\nเตือนรับเงิน: ทุกวัน 08:00 น. เหมือนเดิม');
  assert.equal(user.notif_settings?.deliveryReminderTime, '19:00');

  // Off before: turned on with the time. 08:00 goes with the money reminder.
  const off: DeliveryTimeUser = { user_id: 'u2', notif_settings: { dailyDigestEnabled: true, deliveryReminderEnabled: false } };
  assert.equal(text(await handleDeliveryTimeText(off, 'เตือนส่งงาน 8 โมงเช้า', deps)), 'เปิดการเตือนส่งงานและตั้งเวลาแล้วครับ\nเตือนส่งงาน: ทุกวัน 08:00 น. พร้อมการเตือนรับเงิน');

  // Asked: the current time and taps for common times; nothing saved.
  saved.length = 0;
  const asked = await handleDeliveryTimeText(user, 'เตือนส่งงานกี่โมง', deps);
  assert.equal(saved.length, 0);
  assert.match(text(asked), /^ตอนนี้เลขาเตือนงานที่ต้องส่งทุกวันครับ\nเตือนส่งงาน: 19:00 น\./);
  assert.deepEqual((asked as { quickReply?: { items: { action: { text: string } }[] } }).quickReply?.items.map(item => item.action.text),
    ['เตือนส่งงานตอน 07:00', 'เตือนส่งงานตอน 08:00', 'เตือนส่งงานตอน 12:00', 'เตือนส่งงานตอน 17:00', 'เตือนส่งงานตอน 19:00', 'เตือนส่งงานตอน 21:00']);

  // A plan without the daily reminders is told so, honestly.
  assert.match(text(await handleDeliveryTimeText({ user_id: 'u3' }, 'เตือนส่งงานตอนบ่ายสาม', { ...deps, allowed: async () => false })), /ใช้ได้ในแพ็กเกจ Plus และ Pro ครับ$/);
  // A failed save says so; a message about something else is not answered here.
  assert.match(text(await handleDeliveryTimeText(user, 'เตือนส่งงานตอนบ่ายสาม', { ...deps, save: async () => { throw new Error('down'); } })), /^ตั้งเวลาไม่สำเร็จครับ/);
  assert.equal(await handleDeliveryTimeText(user, 'ค่ากาแฟ 60', deps), null);
});

// 19:00 Bangkok on 11 Dec 2569 is 12:00 UTC.
const AT_19 = new Date('2026-12-11T12:00:00Z');
const dueToday = { id: 'j1', name: 'ตัดต่อวิดีโอ', client: 'ลูกค้า A', value: 3000, isPosted: false, postDate: '2026-12-11', pending: 0 } as never;
const account = (userId: string, notif: DeliveryAccount['notif'], jobs = [dueToday]): DeliveryAccount => ({ userId, email: `${userId}@example.invalid`, jobs, notif });

function fakes(accounts: DeliveryAccount[], options: { line?: DeliveryOutcome[]; allowed?: boolean; now?: Date } = {}) {
  const calls = { window: [] as string[], claims: [] as string[], released: [] as string[], line: [] as { user: string; buttons: boolean }[], email: [] as string[], marked: [] as string[] };
  const line = [...(options.line ?? [])];
  const deps: DeliveryDependencies = {
    now: () => options.now ?? AT_19,
    cronSecret: () => 'secret',
    accountsAt: async (from, to) => { calls.window.push(`${from}-${to}`); return accounts; },
    plans: async ids => new Map(ids.map(id => [id, options.allowed === false ? { status: 'canceled', plan: null, current_period_end: null } : { status: 'active', plan: 'plus_monthly', current_period_end: '2027-01-01T00:00:00Z' }])),
    person: async () => ({ createdAt: '2026-01-01T00:00:00Z', paused: false }),
    claim: async key => { calls.claims.push(key); return true; },
    release: async key => { calls.released.push(key); },
    sendLine: async (email, messages, lineUserId) => {
      calls.line.push({ user: lineUserId, buttons: JSON.stringify(messages).includes('deliver:') });
      return line.shift() ?? 'accepted';
    },
    sendEmail: async to => { calls.email.push(to); return 'accepted'; },
    mark: async (userId, day) => { calls.marked.push(`${userId}:${day}`); },
  };
  return { deps, calls };
}

test('at 19:00 the work due goes to whoever chose 19:00, once, as the morning reminder\'s messages with their buttons', async () => {
  const { deps, calls } = fakes([
    account('chose19', { deliveryReminderTime: '19:00', dailyDigestEnabled: true, lineUserId: 'Uline19', userName: 'ปาร์ค' }),
    account('morning', { deliveryReminderTime: '08:00', dailyDigestEnabled: true, lineUserId: 'Umorning' }),
    account('off', { deliveryReminderTime: '19:00', deliveryReminderEnabled: false, lineUserId: 'Uoff' }),
    account('told', { deliveryReminderTime: '19:00', dailyDigestEnabled: true, lineUserId: 'Utold', lastDeliveryReminderDate: '2026-12-11' }),
    account('nothing', { deliveryReminderTime: '19:00', dailyDigestEnabled: true, lineUserId: 'Unothing' }, []),
    account('noLine', { deliveryReminderTime: '18:45', deliveryReminderEnabled: true }),
  ]);
  const result = await sendDeliveryReminders(deps);
  assert.deepEqual(calls.window, ['18:15-19:00']);
  assert.deepEqual(calls.line, [{ user: 'Uline19', buttons: true }]);
  assert.deepEqual(calls.email, ['noLine@example.invalid']);
  assert.deepEqual(calls.claims, ['delivery:noLine:2026-12-11', 'delivery:chose19:2026-12-11']);
  assert.deepEqual(calls.marked, ['noLine:2026-12-11', 'chose19:2026-12-11']);
  assert.equal(result.sent, 2);
  assert.equal(result.failed + result.uncertain + result.markerFailed, 0);
});

test('a plan without the daily reminders gets nothing; LINE refusing the buttons gets the words; failures are counted', async () => {
  const chose = account('a', { deliveryReminderTime: '19:00', deliveryReminderEnabled: true, lineUserId: 'Ua' });
  let run = fakes([chose], { allowed: false });
  assert.equal((await sendDeliveryReminders(run.deps)).skipped, 1);
  assert.deepEqual(run.calls.claims, []);

  run = fakes([chose], { line: ['rejected', 'accepted'] });
  assert.equal((await sendDeliveryReminders(run.deps)).sent, 1);
  assert.deepEqual(run.calls.line.map(call => call.buttons), [true, false]);

  run = fakes([chose], { line: ['rejected', 'rejected'] });
  const refused = await sendDeliveryReminders(run.deps);
  assert.equal(refused.failed, 1);
  assert.deepEqual(run.calls.released, ['delivery:a:2026-12-11'], 'never sent: a later run may try again');

  run = fakes([chose], { line: ['unknown'] });
  const unsure = await sendDeliveryReminders(run.deps);
  assert.equal(unsure.uncertain, 1);
  assert.deepEqual(run.calls.released, [], 'it may have arrived: the claim stays, so it never comes twice');
});

test('a busy run sends what fits and leaves the rest to the next quarter hours; 19:00 is not sent at 20:00', async () => {
  const many = Array.from({ length: 12 }, (_, index) => account(`p${index}`, { deliveryReminderTime: '19:00', deliveryReminderEnabled: true, lineUserId: `U${index}` }));
  const { deps, calls } = fakes(many);
  const result = await sendDeliveryReminders(deps);
  assert.equal(result.sent + result.left, 12);
  assert.ok(result.left > 0 && calls.line.length === result.sent);
  // The run at 20:00 reads 19:15–20:00 only.
  const later = fakes(many, { now: new Date('2026-12-11T13:00:00Z') });
  await sendDeliveryReminders(later.deps);
  assert.deepEqual(later.calls.window, ['19:15-20:00']);
  assert.equal(later.calls.line.length, 0);
});

// 2026-12-11: "แจ้งเตือน 2:10 วันนี้" is one job's reminder (เลขา's card), never the daily delivery time.
test('one job’s words today never change the daily delivery time', () => {
  for (const text of ['เตือนส่งงานนี้ตอน 14:10 วันนี้', 'เตือนส่งงานวันนี้ 2:10', 'งานนี้แจ้งเตือนส่งงานตอนเย็นนี้ 6 โมง', 'เตือนกำหนดส่งคืนนี้ 3 ทุ่ม'])
    assert.equal(deliveryTimeRequest(text), null, text);
  assert.equal(deliveryTimeRequest('เตือนส่งงานตอน 1 ทุ่ม')?.kind, 'set');
});
