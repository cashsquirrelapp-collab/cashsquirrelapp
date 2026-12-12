import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { AppointmentCardInfo, AssistantCard } from '../backend/src/ai/types';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-12 (a LINE chat where a student's "ส่งงานสุขะ 14 ธ.ค." was asked its price and client three times, then
// refused at 0 บาท): "ถ้าเขาไม่ได้บอกเวลาเอา 10 โมงเลย ... ถ้ามีการ์ดขึ้นมาเกี่ยวกับพวกเวลา ก็สามารถที่จะเข้าไปแก้ไขเรื่องเวลาได้
// ... ทำการ์ดเวลาตั้งเตือนขึ้นมาต่างหาก". Something with a day and no pay goes on the calendar at once, and LINE shows its own
// reminder card whose แก้ไขเวลา is LINE's date-and-time picker, saved by rules.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const info = (over: Partial<AppointmentCardInfo> = {}): AppointmentCardInfo => ({
  id: 'apt-abc12345', title: 'ส่งงานสุขะ เรื่องระบบสืบพันธุ์', date: '2026-12-14', start: '10:00', remindAt: '2026-12-14', remindTime: '10:00', ...over });

test('the reminder card: the time large, the day, when เลขา will remind, and แก้ไขเวลา as LINE\'s own picker', async () => {
  const { appointmentSetMessage } = await import('../backend/src/ai/lineAppointmentCard');
  const message = appointmentSetMessage([info({ timeSetForYou: true })]) as { type: string; altText: string; contents: Record<string, unknown> };
  const all = JSON.stringify(message);
  assert.equal(message.type, 'flex');
  assert.equal((message.contents as { type: string }).type, 'bubble');
  assert.match(message.altText, /^ตั้งเตือนแล้ว: ส่งงานสุขะ/);
  assert.match(all, /"text":"10:00 น\."/);
  assert.match(all, /จันทร์ 14 ธ\.ค\. 2569/);
  assert.match(all, /เลขาจะทักเตือนใน LINE ตอน 10:00 น\./);
  assert.match(all, /ไม่ได้ระบุเวลา เลยตั้ง 10:00 น\. ไว้ก่อน/);
  assert.match(all, /"type":"datetimepicker","label":"แก้ไขเวลา","data":"apt:time:apt-abc12345","mode":"datetime","initial":"2026-12-14T10:00"/);
  assert.match(all, /เปิดปฏิทิน/);
  assert.doesNotMatch(all, /ai:confirm|ราคา|ลูกค้า/, 'no confirm button, no price or client');
  // Without a reminder it says why; several sit side by side.
  const off = JSON.stringify(appointmentSetMessage([info({ remindAt: null, remindTime: null, noReminder: 'บัญชีฟรีเตือนได้เดือนละ 5 ครั้ง เดือนนี้ครบแล้ว' })]));
  assert.match(off, /ลงปฏิทินแล้ว/);
  assert.match(off, /ยังไม่ได้ตั้งเตือน: บัญชีฟรี/);
  const two = appointmentSetMessage([info(), info({ id: 'apt-def67890', title: 'ไลฟ์สด', date: '2026-12-15', start: '00:00', remindAt: '2026-12-15', remindTime: '00:00' })]) as { altText: string; contents: { type: string } };
  assert.equal(two.contents.type, 'carousel');
  assert.equal(two.altText, 'ตั้งเตือนแล้ว 2 รายการ');
});

test('the picker\'s answer becomes a command; anything else is ignored', async () => {
  const { lineEventCommand } = await import('../backend/src/handlers/line-webhook');
  const tap = (data: string, datetime?: string) => lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data, params: datetime ? { datetime } : {} } } as never);
  assert.equal(tap('apt:time:apt-abc12345', '2026-12-14T15:30'), 'เปลี่ยนเวลานัดเลขา apt-abc12345 2026-12-14T15:30');
  assert.equal(tap('apt:time:apt-abc12345'), null, 'no moment picked');
  assert.equal(tap('apt:time:apt-abc12345', 'tomorrow'), null);
  assert.equal(tap('apt:time:../x', '2026-12-14T15:30'), null);
});

test('แก้ไขเวลา: the new time comes back as the card, said as changed; a refusal is one plain line', async () => {
  const { lineAppointmentTimeCommand } = await import('../backend/src/ai/lineAppointmentCard');
  const user = { user_id: 'u1' } as UserRow;
  const asked: unknown[] = [];
  const moved = await lineAppointmentTimeCommand(user, { id: 'apt-abc12345', date: '2026-12-14', time: '15:30' }, {
    move: async (...args) => { asked.push(args.slice(1)); return info({ start: '15:30', remindTime: '15:30', timeSetForYou: true }); } });
  assert.deepEqual(asked, [['apt-abc12345', '2026-12-14', '15:30']]);
  const all = JSON.stringify(moved);
  assert.match(all, /เปลี่ยนเวลาแล้ว/);
  assert.match(all, /"text":"15:30 น\."/);
  assert.doesNotMatch(all, /ไม่ได้ระบุเวลา/, 'the time is the person\'s own now');
  const refused = await lineAppointmentTimeCommand(user, { id: 'apt-abc12345', date: '2026-12-01', time: '09:00' }, { move: async () => ({ error: 'เวลานี้ผ่านไปแล้วครับ' }) });
  assert.deepEqual(refused, { type: 'text', text: 'เวลานี้ผ่านไปแล้วครับ' });
});

test('LINE: an appointment saved at once shows the reminder card, not a money slip, and the history says it was set', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const card = { kind: 'confirm', id: 'p_00000001-0000-4000-8000-000000000000', title: 'เพิ่มนัด 1 นัด',
    changes: [{ label: 'นัด', value: 'ส่งงานสุขะ' }, { label: 'วัน', value: 'จันทร์ 14 ธ.ค. 2569' }, { label: 'เวลา', value: '10:00 น.' }],
    status: 'applied', path: '/calendar', saved: { kind: 'appointment', name: 'ส่งงานสุขะ', ref: null }, appointment: info({ title: 'ส่งงานสุขะ', timeSetForYou: true }) } as AssistantCard;
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ส่งงานสุขะ 14 ธ.ค.', [], {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' }, db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }), rateLimit: async () => undefined, consented: async () => true,
    run: (async () => ({ text: 'ตั้งเตือนให้แล้วครับ', cards: [card], route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async () => 'Abcdefghijklmnopqrstuv', saveGroup: async () => undefined,
  }))!;
  const all = JSON.stringify(answer.messages);
  assert.equal(answer.messages[0].type, 'text');
  assert.match(all, /apt:time:apt-abc12345/);
  assert.doesNotMatch(all, /บันทึกรายรับแล้ว|ai:confirm/);
  assert.equal(answer.proposalIds, undefined, 'nothing waits');
  assert.match(answer.text, /ตั้งเตือนแล้ว · ส่งงานสุขะ/);
});

test('what เลขา says after saving one: the 10 o\'clock it chose, a missing reminder and its reason, a change', async () => {
  const { appointmentSavedText } = await import('../backend/src/ai/autoSave');
  assert.match(appointmentSavedText([{ timeSetForYou: true }]), /ไม่ได้บอกเวลาไว้ เลยตั้งเป็น 10 โมงเช้าก่อน ถ้าอยากเปลี่ยน กดแก้ไขเวลาที่การ์ดได้เลย/);
  assert.equal(appointmentSavedText([{}]), 'ตั้งเตือนให้แล้วครับ ถ้าต้องเปลี่ยนเวลา กดแก้ไขเวลาที่การ์ดได้เลย');
  assert.match(appointmentSavedText([{ noReminder: 'บัญชียังไม่ได้เชื่อม LINE' }]), /ลงปฏิทินให้แล้วครับ แต่ยังไม่ได้ตั้งเตือน เพราะบัญชียังไม่ได้เชื่อม LINE/);
  assert.match(appointmentSavedText([{}, {}]), /2 รายการ/);
  assert.match(appointmentSavedText([{ edited: true }]), /เปลี่ยนให้แล้ว/);
});

test('ตั้งเตือน… goes straight to the route that can write it', async () => {
  const { routeMessage } = await import('../backend/src/ai/router');
  const { decideRoute } = await import('../backend/src/ai/routingPolicy');
  assert.equal(routeMessage({ text: 'ตั้งเตือนส่งงานสุขะวันที่ 14 ให้หน่อย' }), 'action');
  assert.equal(decideRoute({ text: 'ตั้งเตือนส่งงานสุขะวันที่ 14 ให้หน่อย' }).tools, 'action');
  assert.equal(decideRoute({ text: 'ตั้งเตือนยังไง' }).tools, 'chat', 'a how-to question stays on chat');
});
