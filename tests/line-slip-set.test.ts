import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answerWithSet, gatherSlipSet, sendOverdueSlipSets, slipRows, slipSetOf, SLIP_SET_GRACE_MS, type SlipRow, type SlipSetDeps } from '../backend/src/services/lineSlipSet.js';
import type { SavedSlip } from '../backend/src/ai/lineSlipSave.js';
import type { LineMessage } from '../backend/src/services/line.js';
import type { AssistantCard } from '../backend/src/ai/types.js';
import { savedEntriesMessage } from '../backend/src/ai/lineEntrySaved.js';

process.env.APP_URL = 'https://krarok.com';
const USER = '0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d40';
const GROUP = 'gSet12345678';

const expenseSlip = (n: number, amount: string, day: string): SavedSlip => ({
  card: { kind: 'confirm', id: `p_${n}`, title: 'เพิ่มรายจ่าย', changes: [{ label: 'รายการ', value: `ร้านค้า ${n}` }, { label: 'จำนวนเงิน', value: amount }, { label: 'หมวดหมู่', value: 'อาหาร' }, { label: 'วันที่', value: '15 ธ.ค. 2569' }],
    edit: [{ field: 'amount', label: 'จำนวนเงิน (บาท)', type: 'money', value: amount.replace(/[฿,]/g, '') }, { field: 'category', label: 'หมวดหมู่', type: 'choice', value: 'อาหาร' }, { field: 'date', label: 'วันที่', type: 'date', value: day }] },
  done: { status: 'applied', kind: 'add_expense', recordId: `e${n}`, path: `/incomeExpense?expense=e${n}`, name: `ร้านค้า ${n}` }, attached: 'ร้านค้า',
});
const paymentSlip: SavedSlip = {
  card: { kind: 'confirm', id: 'p_9', title: 'บันทึกรับเงิน', changes: [{ label: 'งาน', value: 'ตัดต่อวิดีโอ' }, { label: 'ยอดรับ', value: '฿9,000.00' }] },
  done: { status: 'applied', kind: 'record_payment', jobId: 'j1', name: 'ตัดต่อวิดีโอ', client: 'ลูกค้าตัวอย่าง' }, attached: null,
};

/** An in-memory stand-in for the private notes and the claims table. */
function fakeStore() {
  const notes = new Map<string, Map<number, unknown>>();
  const claims = new Map<string, 'processing' | 'done'>();
  const pushed: { line: string; messages: LineMessage[] }[] = [];
  const deps: SlipSetDeps & Record<string, unknown> = {
    now: new Date('2026-12-16T05:00:00Z'),
    note: async (_user, set, note) => { const group = notes.get(set.groupId) ?? new Map(); group.set(set.index, note); notes.set(set.groupId, group); return new Map(group) as never; },
    drop: async (_user, groupId) => { notes.delete(groupId); },
    claim: async key => { const was = claims.get(key); if (!was) { claims.set(key, 'processing'); return 'claimed'; } return was === 'done' ? 'done' : 'busy'; },
    finish: async key => { claims.set(key, 'done'); },
    exists: async key => claims.has(key),
    saveGroup: async () => undefined,
  };
  return { notes, claims, pushed, deps };
}
const own = (text: string) => [{ type: 'text', text }] as LineMessage[];
const rows = (saved: SavedSlip[]) => slipRows(saved, '2026-12-16');

test('a set of pictures is read from LINE imageSet; one picture or a bad set is not a set', () => {
  assert.deepEqual(slipSetOf({ imageSet: { id: 'Set12345678', index: 2, total: 30 } }), { groupId: GROUP, index: 2, total: 30 });
  assert.equal(slipSetOf({}), null);
  assert.equal(slipSetOf({ imageSet: { id: 'Set12345678', index: 1, total: 1 } }), null);
  assert.equal(slipSetOf({ imageSet: { id: 'Set12345678', index: 1, total: 2 } }), null, 'two pictures answer one by one (owner: 3 บิลขึ้นไป)');
  assert.equal(slipSetOf({ imageSet: { id: 'Set12345678', index: 4, total: 3 } }), null);
  assert.equal(slipSetOf({ imageSet: { id: 'Set12345678', index: 1, total: 51 } }), null);
});

test('saved slips become rows: name, amount, day and category from their cards; 🗑 only for records the slip made', () => {
  const [expense, payment] = rows([expenseSlip(1, '฿1,250.50', '2026-12-14'), paymentSlip]);
  assert.deepEqual(expense, { kind: 'expense', name: 'ร้านค้า 1', amount: 1250.5, date: '2026-12-14', category: 'อาหาร', path: '/incomeExpense?expense=e1', ref: { table: 'expense', id: 'e1' } });
  assert.equal(payment.kind, 'income'); assert.equal(payment.amount, 9000); assert.equal(payment.date, '2026-12-16', 'no date field: today');
  assert.equal(payment.client, 'ลูกค้าตัวอย่าง');
  assert.equal(payment.ref, undefined, 'a payment on older work is never removed from here');
});

test('three receipts sent at once: the first two say nothing, the last answers once with one card of all three', async () => {
  const { deps, claims } = fakeStore();
  const set = (index: number) => ({ groupId: GROUP, index, total: 3 });
  const after = async () => undefined;
  const first = await gatherSlipSet('U1', USER, set(2), { rows: rows([expenseSlip(2, '฿200.00', '2026-12-16')]), quiet: true }, Object.assign(own('บันทึกเรียบร้อย'), { after }), deps);
  assert.deepEqual([...first], []);
  assert.equal((first as { after?: unknown }).after, after, 'its picture is still attached after the answer');
  assert.equal(claims.get(`slipwait:${USER}:${GROUP}`), 'processing', 'the wait the every-minute job watches');
  assert.deepEqual([...await gatherSlipSet('U1', USER, set(1), { rows: rows([expenseSlip(1, '฿100.00', '2026-12-16')]), quiet: true }, own('บันทึกเรียบร้อย'), deps)], []);
  const last = await gatherSlipSet('U1', USER, set(3), { rows: rows([expenseSlip(3, '฿300.00', '2026-12-15')]), quiet: true }, own('บันทึกเรียบร้อย'), deps);
  assert.equal(last.length, 1);
  const card = JSON.stringify(last[0]);
  assert.match(card, /บันทึกแล้ว 3 รายการ/);
  assert.ok(card.indexOf('ร้านค้า 1') < card.indexOf('ร้านค้า 2') && card.indexOf('ร้านค้า 2') < card.indexOf('ร้านค้า 3'), 'in the order they were sent');
  assert.match(card, /−฿600/); assert.match(card, /ai:del:g[0-9a-f]{24}:2/); assert.match(card, /เมื่อวาน/);
  assert.equal(claims.get(`slipwait:${USER}:${GROUP}`), 'done');
  assert.equal(claims.get(`slipset:${GROUP}`), 'done');
});

test('a picture that needs the person answers by itself and stays out of the card; none saved, no card', async () => {
  const { deps } = fakeStore();
  const set = (index: number) => ({ groupId: GROUP, index, total: 2 });
  const asked = await gatherSlipSet('U1', USER, set(1), { rows: [], quiet: false }, own('ขอให้ช่วยตรวจรายการนี้ก่อนบันทึกครับ'), deps);
  assert.match(JSON.stringify(asked), /ขอให้ช่วยตรวจ/);
  const last = await gatherSlipSet('U1', USER, set(2), { rows: rows([expenseSlip(2, '฿80.00', '2026-12-16')]), quiet: true }, own('บันทึกเรียบร้อย'), deps);
  assert.match(JSON.stringify(last), /บันทึกแล้ว 1 รายการ/);
  const other = fakeStore();
  await gatherSlipSet('U1', USER, set(1), { rows: [], quiet: false }, own('ไม่ใช่สลิป'), other.deps);
  assert.deepEqual([...await gatherSlipSet('U1', USER, set(2), { rows: [], quiet: false }, own('ไม่ใช่สลิปเหมือนกัน'), other.deps)].map(m => (m as { text: string }).text), ['ไม่ใช่สลิปเหมือนกัน']);
});

test('the slowest picture asked a question: its answer and the card go together', async () => {
  const { deps } = fakeStore();
  await gatherSlipSet('U1', USER, { groupId: GROUP, index: 1, total: 2 }, { rows: rows([expenseSlip(1, '฿50.00', '2026-12-16')]), quiet: true }, own('บันทึกเรียบร้อย'), deps);
  const last = await gatherSlipSet('U1', USER, { groupId: GROUP, index: 2, total: 2 }, { rows: [], quiet: false }, own('เลือกงานที่รับเงินนี้ครับ'), deps);
  assert.equal(last.length, 2);
  assert.equal((last[0] as { text: string }).text, 'เลือกงานที่รับเงินนี้ครับ');
  assert.match(JSON.stringify(last[1]), /บันทึกแล้ว 1 รายการ/);
});

test('anything failing on the way: the picture answers by itself; a single picture is never held', async () => {
  const answer = Object.assign(own('บันทึกเรียบร้อย'), { userId: USER, slipPart: { rows: [] as SlipRow[], quiet: true } });
  const broken = await answerWithSet('U1', { imageSet: { id: 'Set12345678', index: 1, total: 3 } }, answer, { note: async () => { throw new Error('db down'); } });
  assert.equal(broken, answer);
  assert.equal(await answerWithSet('U1', {}, answer, { note: async () => { throw new Error('never called'); } }), answer);
});

test('a set that never completes: two minutes after the first quiet picture the every-minute job pushes the card of what was saved', async () => {
  const { deps, claims, notes, pushed } = fakeStore();
  await gatherSlipSet('U1', USER, { groupId: GROUP, index: 1, total: 3 }, { rows: rows([expenseSlip(1, '฿120.00', '2026-12-16')]), quiet: true }, own('บันทึกเรียบร้อย'), deps);
  const read = async () => ({ notes: new Map(notes.get(GROUP) ?? []) as never, stale: [] });
  let asked = '';
  const sent = await sendOverdueSlipSets({ ...deps, read, overdue: async before => { asked = before; return [`slipwait:${USER}:${GROUP}`]; },
    push: async (line, messages) => { pushed.push({ line, messages }); return 'accepted'; } });
  assert.equal(sent, 1);
  assert.equal(Date.parse(asked), Date.parse('2026-12-16T05:00:00Z') - SLIP_SET_GRACE_MS);
  assert.equal(pushed[0].line, 'U1');
  assert.match(JSON.stringify(pushed[0].messages), /บันทึกแล้ว 1 รายการ/);
  assert.equal(claims.get(`slipwait:${USER}:${GROUP}`), 'done');
  // The late picture finds the card already sent and answers by itself.
  const late = await gatherSlipSet('U1', USER, { groupId: GROUP, index: 2, total: 3 }, { rows: rows([expenseSlip(2, '฿60.00', '2026-12-16')]), quiet: true }, own('บันทึกเรียบร้อย'), deps);
  assert.deepEqual(late.map(m => (m as { text: string }).text), ['บันทึกเรียบร้อย']);
});

test('the every-minute job leaves a set being answered right now, and tries a refused push again later', async () => {
  const { deps, claims, notes } = fakeStore();
  claims.set(`slipset:${GROUP}`, 'processing');
  const read = async () => ({ notes: new Map(notes.get(GROUP) ?? []) as never, stale: [] });
  assert.equal(await sendOverdueSlipSets({ ...deps, read, overdue: async () => [`slipwait:${USER}:${GROUP}`], push: async () => { throw new Error('not called'); } }), 0);
  const second = fakeStore();
  await gatherSlipSet('U1', USER, { groupId: GROUP, index: 1, total: 2 }, { rows: rows([expenseSlip(1, '฿10.00', '2026-12-16')]), quiet: true }, own('x'), second.deps);
  const readSecond = async () => ({ notes: new Map(second.notes.get(GROUP) ?? []) as never, stale: [] });
  assert.equal(await sendOverdueSlipSets({ ...second.deps, read: readSecond, overdue: async () => [`slipwait:${USER}:${GROUP}`], push: async () => 'rejected' }), 0);
  assert.equal(second.claims.get(`slipwait:${USER}:${GROUP}`), 'processing', 'still waiting for the next minute');
});

test('wired in: the file handler says its account and quiet slips, the webhook gathers sets and pushes when a late reply fails, the every-minute job checks', () => {
  const vault = readFileSync('backend/src/services/lineVaultChat.ts', 'utf8');
  assert.match(vault, /\{ userId: access\.user\.user_id \}/);
  assert.match(vault, /const quiet = done\.length > 0 && !left\.length && !repeats\.length;/);
  const hook = readFileSync('backend/src/handlers/line-webhook.ts', 'utf8');
  assert.match(hook, /answerWithSet\(lineUserId, vaultFile, messages\)/);
  assert.match(hook, /sendLineMessagesOutcome\(lineUserId, messages\.slice\(0, 5\)\)/);
  assert.match(readFileSync('backend/src/handlers/send-job-reminders.ts', 'utf8'), /sendOverdueSlipSets\(\)/);
});

const doubted = { kind: 'confirm', id: 'p_w1', title: 'บันทึกรายจ่าย', changes: [{ label: 'รายการ', value: 'เอไอเอสแพ็กเกจเสริม' }, { label: 'จำนวนเงิน', value: '฿28.89' },
  { label: 'ตรวจสลิป', value: 'ไม่พบ QR ตรวจสอบของธนาคารบนสลิปนี้ ตรวจยอดในแอปธนาคารก่อนยืนยัน' }, { label: 'วันที่', value: '9 ธ.ค. 2569' }] } as Extract<AssistantCard, { kind: 'confirm' }>;

test('owner\'s screenshots: a slip the check doubted joins the set\'s one card under รอยืนยัน; the own-account transfer still answers by itself', async () => {
  const { deps } = fakeStore();
  const groups: { cards: unknown[]; files: number }[] = [];
  deps.saveGroup = async (_user, _group, group) => { groups.push(group); };
  const set = (index: number) => ({ groupId: GROUP, index, total: 3 });
  const saved = await gatherSlipSet('U1', USER, set(1), { rows: rows([expenseSlip(1, '฿150.00', '2026-12-16')]), quiet: true }, own('บันทึกเรียบร้อย'), deps);
  assert.deepEqual([...saved], []);
  const transfer = await gatherSlipSet('U1', USER, set(2), { rows: [], quiet: false }, own('สลิปนี้โอน ฿300 จากบัญชีกรุงไทยของพี่ไปบัญชีกสิกรของพี่เอง'), deps);
  assert.match(JSON.stringify(transfer), /บัญชีกสิกรของพี่เอง/, 'อันนี้ดี: said on its own, not saved');
  const last = await gatherSlipSet('U1', USER, set(3), { rows: [], quiet: false, pending: [doubted], pendingOnly: true }, own('ขอให้ช่วยตรวจรายการนี้ก่อนบันทึกครับ'), deps);
  assert.equal(last.length, 1, 'no big card of its own, no "ขอให้ช่วยตรวจ" line');
  const card = JSON.stringify(last[0]);
  assert.match(card, /แกร็บ|ร้านค้า 1/); assert.match(card, /รอยืนยัน/); assert.match(card, /เอไอเอสแพ็กเกจเสริม/); assert.match(card, /ไม่พบ QR ตรวจสอบ/);
  assert.match(card, /ai:confirmall:g[0-9a-f]{24}/); assert.match(card, /ai:showall:g[0-9a-f]{24}/); assert.match(card, /ยืนยันที่รอ 1 รายการ/);
  assert.match(card, /บันทึกแล้ว 1 รายการ.*รอยืนยัน 1 รายการ/);
  const waitGroup = groups.find(group => group.cards.some(item => (item as { id?: string }).id === 'p_w1'));
  assert.equal(waitGroup?.files, 1, 'its picture is attached on ยืนยัน and dropped on ยกเลิก');
});

test('a waiting card with anything else to say (a job to pick, a slip recorded before) keeps its own answer', async () => {
  const { deps } = fakeStore();
  const set = (index: number) => ({ groupId: GROUP, index, total: 3 });
  const kept = await gatherSlipSet('U1', USER, set(1), { rows: [], quiet: false, pending: [doubted], pendingOnly: false }, own('เลือกงานที่รับเงินนี้ครับ'), deps);
  assert.match(JSON.stringify(kept), /เลือกงาน/);
});

test('the card with only waiting records: no saved total, its count in the alt text', () => {
  const message = savedEntriesMessage([], '2026-12-16', undefined, { groupId: 'gWait123456', items: [{ name: 'ค่าเน็ต', amount: '฿28.89', expense: true, note: 'ไม่พบ QR' }] }) as { altText: string };
  assert.equal(message.altText, 'รอยืนยัน 1 รายการ');
  const text = JSON.stringify(message);
  assert.doesNotMatch(text, /รวม 0 รายการ/); assert.doesNotMatch(text, /ลบทั้งหมด/);
  assert.match(text, /−฿28\.89/); assert.match(text, /ai:confirmall:gWait123456/);
});

test('wired in: the picture handler offers its waiting cards for the set\'s card', () => {
  const vault = readFileSync('backend/src/services/lineVaultChat.ts', 'utf8');
  assert.equal((vault.match(/pendingOnly:/g) ?? []).length, 2);
});

test('many pictures at once: the first says at once they are being saved; the card then lists all thirty', async () => {
  // Owner, 2026-12-17: "ถ้าสมมติมันเยอะ … เอาข้อความหนึ่งทักไปก่อน ว่ารอสักครู่ เรากำลังบันทึกข้อมูลให้ แล้วพอมันบันทึกได้ มึงก็ค่อย
  // ส่งการ์ดแจ้งเตือนมา 30 ฉบับเป็นการ์ดเดียว".
  const { slipSetAck } = await import('../backend/src/services/lineSlipSet');
  const claimed = new Set<string>();
  const deps = { claim: async (key: string) => (claimed.has(key) ? 'done' as const : (claimed.add(key), 'claimed' as const)), finish: async () => undefined };
  const set = (index: number, total: number) => ({ imageSet: { id: 'set-abc-123', index, total } });
  const first = await slipSetAck(set(2, 30), deps);
  assert.match(JSON.stringify(first), /ได้รับรูปแล้ว 30 รูปครับ รอสักครู่/);
  assert.equal(await slipSetAck(set(1, 30), deps), null, 'said once per set');
  assert.equal(await slipSetAck({ imageSet: { id: 'set-small', index: 1, total: 3 } }, deps), null, 'a few pictures: the card alone');
  assert.equal(await slipSetAck({}, deps), null);

  const { savedEntriesMessage } = await import('../backend/src/ai/lineEntrySaved');
  const rows = Array.from({ length: 30 }, (_, at) => ({ kind: 'expense' as const, name: `ร้านค้าตัวอย่างสาขาที่ ${at + 1} ซื้อของใช้ในบ้าน`, amount: 100 + at, date: '2026-12-17', category: 'ของใช้ส่วนตัว', path: `/incomeExpense?expense=e${at}`, deletable: true }));
  const card = savedEntriesMessage(rows, '2026-12-17', 'gabcdef0123456789abcdef01');
  const json = JSON.stringify(card);
  for (const at of [1, 15, 30]) assert.ok(json.includes(`สาขาที่ ${at} `), `row ${at}`);
  assert.ok(!json.includes('ดูในแอป",') || !/อีก \d+ รายการ ดูในแอป/.test(json), 'nothing left out');
  assert.match(json, /รวม 30 รายการ/);
  assert.match(json, /ลบทั้งหมด/);
  const lineBytes = [...JSON.stringify((card as { contents: unknown }).contents)].reduce((sum, char) => sum + (char.charCodeAt(0) < 128 ? 1 : 6), 0);
  assert.ok(lineBytes <= 30_000, `one bubble as LINE counts it: ${lineBytes}`);
  // Ten or fewer keep the full rows with ✏️ and 🗑.
  assert.match(JSON.stringify(savedEntriesMessage(rows.slice(0, 5), '2026-12-17', 'gabcdef0123456789abcdef01')), /ai:del:gabcdef0123456789abcdef01:0/);

  const fs = await import('node:fs');
  const webhook = fs.readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  assert.match(webhook, /slipSetAck\(vaultFile\)/);
  assert.match(webhook, /messages\.length && acked/);
});
