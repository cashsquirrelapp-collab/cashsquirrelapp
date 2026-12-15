// Several appointments in one message (owner, 2026-12-15, a LINE chat: "วันนี้มีสอนพิเศษ สี่ทุ่ม ... ออกกำลังกายเที่ยงคืน ...
// ประชุมอีก 10 โมงเช้าของพรุ่งนี้" got one saved, one card left waiting, one missing): each card is put on the calendar as
// it is when confirmed, so every one of them saves; LINE shows them as one list in time order.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { APPOINTMENT_CHANGE_KEY, appointmentsOf, cleanAppointment, type Appointment } from '../shared/appointments.js';
import { createToolbox, type Proposal, type ToolContext } from '../backend/src/ai/tools.js';
import { confirmProposal, type AssistantDb, type StoredProposal } from '../backend/src/ai/service.js';
import { appointmentSetMessage } from '../backend/src/ai/lineAppointmentCard.js';
import type { AppointmentCardInfo } from '../backend/src/ai/types.js';

const env = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(env)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

// 2026-12-15 21:20 Bangkok.
const NOW = new Date('2026-12-15T14:20:00Z');
const KEY = 'cashflow_documents:settings';

function account(appointments: Appointment[] = []) {
  const state = { settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, theme: 'kept', appointments } as Record<string, unknown>, version: 4 };
  const stored = new Map<string, StoredProposal>();
  const user = () => ({ user_id: 'owner', jobs: [], statuses: [], settings: state.settings, notif_settings: { lineUserId: 'U1' } });
  // One message (a turn): the account as it was loaded then, and the version its cards were prepared from.
  const turn = () => {
    const loaded = state.version;
    const context: ToolContext = {
      user: user() as unknown as ToolContext['user'], now: NOW, channel: 'line', memory: { async remember() {} },
      reminderTier: async () => 'pro',
      proposals: { async save(proposal: Proposal) { stored.set(proposal.id, { ...proposal, baseVersion: loaded }); } },
    };
    return (args: Record<string, unknown>) => createToolbox(context)({ id: 'call', name: 'propose_add_appointment', args });
  };
  const base: Partial<AssistantDb> = {
    async claimProposal(_userId, id) { const found = stored.get(id) ?? null; stored.delete(id); return found; },
    async finishProposal() {},
    async loadAccount() { return { user: user() as never, versions: { [KEY]: state.version } }; },
    async applyChanges(_userId, changes) {
      const [change] = changes as { version: number; data: Record<string, unknown> }[];
      if (change.version !== state.version) return false;
      state.settings = change.data; state.version += 1;
      return true;
    },
    async memories() { return []; },
  };
  const db = new Proxy(base, { get: (target, name) => (target as Record<string | symbol, unknown>)[name] }) as AssistantDb;
  return { state, db, turn };
}

test('three appointments from one message are all saved, in any order, and every other setting stays', async () => {
  const kept = cleanAppointment({ title: 'ส่งงานลูกค้า', date: '2026-12-20', start: '09:00' }, NOW)!;
  const { state, db, turn } = account([kept]);
  const run = turn();
  const cards = [];
  for (const args of [
    { title: 'สอนพิเศษ', date: '2026-12-15', start: '22:00' },
    { title: 'ออกกำลังกาย', date: '2026-12-16', start: '00:00' },
    { title: 'ประชุม', date: '2026-12-16', start: '10:00' },
  ]) cards.push((await run(args)).card as { id: string });
  assert.equal(cards.length, 3);
  // The last one first, then the others: each was prepared from the calendar as it was before any was saved.
  for (const card of [cards[2], cards[0], cards[1]]) assert.equal((await confirmProposal(db, 'owner', card!.id, { channel: 'line' })).status, 'applied');
  const titles = appointmentsOf(state.settings).map(item => item.title);
  assert.deepEqual(titles, ['สอนพิเศษ', 'ออกกำลังกาย', 'ประชุม', 'ส่งงานลูกค้า']);
  assert.equal(state.settings.theme, 'kept');
  assert.ok(!(APPOINTMENT_CHANGE_KEY in state.settings), 'the card\'s marker is never saved');
  assert.equal(state.version, 7);
});

test('a card for an appointment deleted since keeps the delete; a lone card saves exactly as before', async () => {
  const gone = cleanAppointment({ title: 'นัดเก่า', date: '2026-12-18', start: '09:00' }, NOW)!;
  const { state, db, turn } = account([gone]);
  const add = (await turn()({ title: 'ถ่ายงาน', date: '2026-12-17', start: '13:00' })).card as { id: string };
  state.settings = { ...state.settings, appointments: [] };
  state.version += 1;
  await confirmProposal(db, 'owner', add.id, { channel: 'line' });
  assert.deepEqual(appointmentsOf(state.settings).map(item => item.title), ['ถ่ายงาน'], 'the appointment deleted elsewhere is not brought back');
  const one = (await turn()({ title: 'โทรหาลูกค้า', date: '2026-12-19', start: '11:00' })).card as { id: string };
  await confirmProposal(db, 'owner', one.id, { channel: 'app' });
  assert.deepEqual(appointmentsOf(state.settings).map(item => item.title), ['ถ่ายงาน', 'โทรหาลูกค้า']);
});

const info = (over: Partial<AppointmentCardInfo>): AppointmentCardInfo => ({
  id: 'apt-abc12345', title: 'สอนพิเศษ', date: '2026-12-15', start: '22:00', remindAt: '2026-12-15', remindTime: '22:00', ...over });

test('LINE: several saved at once are one list card, under each day in time order, each with its own แก้ไขเวลา', () => {
  const message = appointmentSetMessage([
    info({ id: 'apt-meet0001', title: 'ประชุม', date: '2026-12-16', start: '10:00', remindAt: '2026-12-16', remindTime: '10:00' }),
    info({}),
    info({ id: 'apt-run00001', title: 'ออกกำลังกาย', date: '2026-12-16', start: '00:00', remindAt: '2026-12-16', remindTime: '00:00' }),
  ]) as { altText: string; contents: { type: string } };
  assert.equal(message.contents.type, 'bubble', 'one card, nothing to swipe');
  assert.equal(message.altText, 'ตั้งเตือนแล้ว 3 รายการ');
  const all = JSON.stringify(message.contents);
  assert.match(all, /ตั้งเตือนแล้ว 3 รายการ/);
  const order = ['อ. 15 ธ.ค.', 'สอนพิเศษ', 'พ. 16 ธ.ค.', 'ออกกำลังกาย', 'ประชุม'].map(word => all.indexOf(word));
  assert.ok(order.every(index => index >= 0), 'every day and item is there');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'days, then times, in order');
  assert.equal(all.match(/"type":"datetimepicker"/g)?.length, 3);
  for (const id of ['apt-abc12345', 'apt-meet0001', 'apt-run00001']) assert.ok(all.includes(`apt:time:${id}`));
  assert.match(all, /เปิดตารางงาน/);
  const partly = JSON.stringify(appointmentSetMessage([info({}), info({ id: 'apt-x0000001', remindAt: null, remindTime: null, noReminder: 'บัญชียังไม่ได้เชื่อม LINE' })]));
  assert.match(partly, /ลงตารางงานแล้ว 2 รายการ/);
  assert.match(partly, /ยังไม่ได้ตั้งเตือน: บัญชียังไม่ได้เชื่อม LINE/);
});
