import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatSlipMessages, saveSlipCards, savedSlipMessages } from '../backend/src/ai/lineSlipSave.js';
import type { AssistantCard } from '../backend/src/ai/types.js';

process.env.APP_URL = 'https://krarok.com';
const P = (n: number) => `p_0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4${n}`;
const card = (n: number, title: string, rows: [string, string][]): AssistantCard => ({ kind: 'confirm', id: P(n), title, changes: rows.map(([label, value]) => ({ label, value })) });
const expense = card(1, 'เพิ่มรายจ่าย', [['รายการ', 'แกร็บแท็กซี่'], ['จำนวนเงิน', '฿82.00'], ['หมวดหมู่', 'เดินทาง'], ['วันที่', '2026-11-27']]);
const payment = card(2, 'บันทึกรับเงิน', [['งาน', 'ตัดต่อวิดีโอ'], ['ยอดรับ', '฿9,000.00'], ['วันที่รับเงิน', '2026-11-28']]);
const receipt = card(3, 'เพิ่มรายจ่าย', [['รายการ', 'ใบเสร็จร้านค้า'], ['จำนวนเงิน', '฿500.00']]);
const repeat = card(4, 'เพิ่มรายจ่าย', [['สลิปซ้ำ', 'สลิปนี้บันทึกไว้แล้ว'], ['รายการ', 'ค่าเน็ต'], ['จำนวนเงิน', '฿28.89']]);
const edit = card(5, 'แก้ไขงาน', [['งาน', 'งานเดิม']]);
const slip = { slip: { own_side: 'sender', reference: 'A108f8ac' } };
const looks = [
  { id: P(1), kind: 'add_expense', status: 'pending', args: slip }, { id: P(2), kind: 'record_payment', status: 'pending', args: { slip: { own_side: 'receiver', reference: 'X1' } } },
  { id: P(3), kind: 'add_expense', status: 'pending', args: { name: 'ใบเสร็จร้านค้า' } }, { id: P(4), kind: 'add_expense', status: 'pending', args: slip },
  { id: P(5), kind: 'edit_job', status: 'pending', args: slip },
];

test('slips are saved at once; a receipt and an edit keep their cards; a slip recorded before is withdrawn and said shortly', async () => {
  const confirmed: string[] = [];
  const cancelled: string[] = [];
  const out = await saveSlipCards('u1', [expense, payment, receipt, repeat, edit, { kind: 'attach', id: 'a1' } as unknown as AssistantCard], { atOnce: true,
    look: async (_user, ids) => { assert.deepEqual(ids, [P(1), P(2), P(3), P(5)], 'a slip already recorded is not even looked up'); return looks.filter(row => ids.includes(row.id)); },
    confirm: async (_user, id) => { confirmed.push(id); return id === P(1) ? { status: 'applied', kind: 'add_expense', recordId: 'e1', path: '/incomeExpense?expense=e1', name: 'แกร็บแท็กซี่' } : { status: 'applied', kind: 'record_payment', jobId: 'j1', path: '/jobs?job=j1', name: 'ตัดต่อวิดีโอ', client: 'ลูกค้าตัวอย่าง' }; },
    cancel: async (_user, id) => { cancelled.push(id); },
    take: async () => new Map([[P(1), 'f1']]), attach: async (_user, items) => items.map(() => 'แกร็บแท็กซี่'),
  });
  assert.deepEqual(confirmed, [P(1), P(2)]);
  assert.deepEqual(out.saved.map(item => item.attached), ['แกร็บแท็กซี่', null]);
  assert.deepEqual(out.rest.map(item => (item as { id: string }).id), [P(3), P(5), 'a1']);
  assert.deepEqual(cancelled, [P(4)], 'so a typed ยืนยัน cannot save it twice');
  const again = JSON.stringify(repeatSlipMessages(out.repeats));
  assert.match(again, /สลิปนี้บันทึกไว้แล้ว/); assert.match(again, /ค่าเน็ต/); assert.match(again, /ไม่ได้บันทึกซ้ำ/);
  assert.doesNotMatch(again, /ยืนยัน/);
  const messages = savedSlipMessages(out.saved);
  assert.equal(messages.length, 2);
  assert.match((messages[0] as { text: string }).text, /บันทึกเรียบร้อย 2 รายการ/);
  const text = JSON.stringify(messages[1]);
  assert.match(text, /"carousel"/);
  assert.match(text, /บันทึกรายจ่ายแล้ว/); assert.match(text, /บันทึกรับเงินแล้ว/);
  assert.match(text, /฿82\.00 · เดินทาง/); assert.match(text, /"label":"แก้ไข"/);
  assert.match(text, /krarok\.com\/incomeExpense\?expense=e1/); assert.match(text, /ตัดต่อวิดีโอ · ลูกค้าตัวอย่าง/);
});

test('a save that fails leaves its card; nothing to save says nothing', async () => {
  const out = await saveSlipCards('u1', [expense], { atOnce: true, look: async () => [looks[0]], confirm: async () => { throw new Error('stale'); }, take: async () => new Map(), attach: async () => [] });
  assert.equal(out.saved.length, 0);
  assert.deepEqual(out.rest, [expense]);
  assert.deepEqual(savedSlipMessages([]), []);
  const unread = await saveSlipCards('u1', [expense], { atOnce: true, look: async () => { throw new Error('db'); } });
  assert.deepEqual(unread, { saved: [], rest: [expense], repeats: [] });
});

test('one slip is one card, not a carousel', async () => {
  const out = await saveSlipCards('u1', [expense], { atOnce: true, look: async () => [looks[0]], confirm: async () => ({ status: 'applied', kind: 'add_expense', recordId: 'e1', path: '/incomeExpense?expense=e1', name: 'แกร็บแท็กซี่' }), take: async () => new Map(), attach: async () => [] });
  const messages = savedSlipMessages(out.saved);
  assert.equal(messages.length, 1, 'one short card, no extra words');
  assert.doesNotMatch(JSON.stringify(messages[0]), /carousel/);
  assert.match(JSON.stringify(messages[0]), /บันทึกรายจ่ายแล้ว/);
});

test('one file: saved and its picture attached in one call, before the answer, and the card says so', async () => {
  const attached: string[] = [];
  const out = await saveSlipCards('u1', [{ ...expense, fromSlip: true } as unknown as AssistantCard], { atOnce: true, fileId: 'f9',
    look: async () => { throw new Error('a card from the short slip read needs no lookup'); },
    confirm: async () => ({ status: 'applied', kind: 'add_expense', recordId: 'e1', path: '/incomeExpense?expense=e1', name: 'แกร็บแท็กซี่' }),
    take: async () => { throw new Error('no lookup for one file'); },
    attachOne: async (_user, fileId, done) => { attached.push(`${fileId}>${done.recordId}>${done.name}`); return true; } });
  assert.equal(out.saved.length, 1);
  assert.deepEqual(attached, ['f9>e1>แกร็บแท็กซี่']);
  assert.equal(out.after, undefined);
  assert.match(JSON.stringify(savedSlipMessages(out.saved)), /แนบรูปสลิปกับรายการนี้แล้ว/);
  const failed = await saveSlipCards('u1', [{ ...expense, fromSlip: true } as unknown as AssistantCard], { atOnce: true, fileId: 'f9',
    confirm: async () => ({ status: 'applied', kind: 'add_expense', recordId: 'e1', name: 'แกร็บแท็กซี่' }), attachOne: async () => false });
  assert.equal(failed.saved.length, 1, 'the save never depends on the picture');
  assert.doesNotMatch(JSON.stringify(savedSlipMessages(failed.saved)), /แนบรูปสลิป/);
});

// Owner, 2026-12-05 ("ก.2"): a slip waits for ยืนยัน; nothing is saved without a tap, a repeated slip is still withdrawn.
test('on by default again (owner, 2026-12-07): a sure slip is saved; one whose amount or date is unknown, or flagged, waits', async () => {
  const { SAVE_SLIPS_AT_ONCE, enoughToSave } = await import('../backend/src/ai/lineSlipSave');
  assert.equal(SAVE_SLIPS_AT_ONCE, true);
  const sure = { ...expense, id: 'p_1', fromSlip: true } as unknown as AssistantCard;
  const noDate = { kind: 'confirm', id: 'p_3', title: 'บันทึกรายจ่าย', changes: [{ label: 'จำนวนเงิน', value: 'อ่านไม่ออก' }, { label: 'วันที่', value: '2026-11-27' }], fromSlip: true } as unknown as AssistantCard;
  const unknownDate = { kind: 'confirm', id: 'p_4', title: 'บันทึกรายจ่าย', changes: [{ label: 'จำนวนเงิน', value: '฿120.00' }, { label: 'วันที่', value: 'ไม่ทราบ' }], fromSlip: true } as unknown as AssistantCard;
  const flagged = { kind: 'confirm', id: 'p_5', title: 'บันทึกรายจ่าย', changes: [...(expense as { changes: unknown[] }).changes, { label: 'ตรวจสลิป', value: 'QR ไม่ตรง' }], fromSlip: true } as unknown as AssistantCard;
  const repeat = { kind: 'confirm', id: 'p_2', title: 'บันทึกรายจ่าย', changes: [{ label: 'สลิปซ้ำ', after: 'มีแล้ว' }] } as unknown as AssistantCard;
  const confirmed: string[] = []; const cancelled: string[] = [];
  const out = await saveSlipCards('u1', [sure, noDate, unknownDate, flagged, repeat], { confirm: async (_u, id) => { confirmed.push(id); return { status: 'applied', kind: 'add_expense', recordId: 'e1', name: 'แกร็บแท็กซี่' } as never; }, cancel: async (_u, id) => { cancelled.push(id); }, take: async () => new Map(), attach: async () => [] });
  assert.equal(enoughToSave(noDate as never), false);
  assert.deepEqual(confirmed, ['p_1'], 'only the sure one is saved by itself');
  assert.deepEqual(out.rest.map(item => (item as { id?: string }).id), ['p_3', 'p_4', 'p_5']);
  assert.deepEqual(cancelled, ['p_2']);
});
