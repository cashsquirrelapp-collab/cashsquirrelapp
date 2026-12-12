import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { AssistantCard } from '../backend/src/ai/types';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-12: "เวลาที่บันทึกรายรับรายจ่ายอะกูอยากให้แบบมันบันทึกได้เลยไม่ต้องกดยืนยัน เพราะว่ามันจะหลายขั้นตอนเกินไป".
// Money in and out that เลขา prepares is saved at once; the card shows it saved with แก้ไข. New unpaid jobs, edits and
// anything not sure keep their card.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

test('which records are money: an expense, a payment, a new job already paid or other income; never an unpaid job or an edit', async () => {
  const { recordsMoney, enoughToSave, moneySavedText } = await import('../backend/src/ai/autoSave');
  assert.equal(recordsMoney('add_expense', {}), true);
  assert.equal(recordsMoney('record_payment', null), true);
  assert.equal(recordsMoney('add_job', { received: 3000 }), true);
  assert.equal(recordsMoney('add_job', { type: 'รายรับอื่น', received: 0 }), true);
  assert.equal(recordsMoney('add_job', { received: 0, type: 'ตัดต่อ' }), false);
  assert.equal(recordsMoney('edit_job', { received: 3000 }), false);
  assert.equal(recordsMoney('edit_expense' as never, {}), false);
  assert.equal(recordsMoney(undefined, {}), false);
  assert.equal(enoughToSave({ changes: [{ label: 'จำนวนเงิน', value: '฿ 60' }, { label: 'วันที่', value: '12 ธ.ค. 2569' }] }), true);
  assert.equal(enoughToSave({ changes: [{ label: 'จำนวนเงิน', value: 'ไม่ระบุ' }] }), false);
  assert.equal(moneySavedText(1, 0), 'บันทึกให้แล้วครับ ถ้าต้องแก้ไข กดที่การ์ดได้เลย');
  assert.match(moneySavedText(2, 1), /บันทึกให้แล้ว 2 รายการครับ.*ยังรอให้กดยืนยัน/);
});

const expenseCard = (id: string): AssistantCard => ({ kind: 'confirm', id, title: 'เพิ่มรายจ่าย',
  changes: [{ label: 'รายการ', value: 'ค่ากาแฟ' }, { label: 'จำนวนเงิน', value: '฿ 60' }, { label: 'หมวดหมู่', value: 'อาหารและเครื่องดื่ม' }, { label: 'วันที่', value: '12 ธ.ค. 2569' }],
  status: 'applied', path: '/incomeExpense?expense=e-1', saved: { kind: 'add_expense', name: 'ค่ากาแฟ', ref: 'expense_id=e-1' } } as AssistantCard);

function deps(cards: AssistantCard[], text = 'บันทึกให้แล้วครับ ถ้าต้องแก้ไข กดที่การ์ดได้เลย') {
  return {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' },
    db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }),
    rateLimit: async () => undefined,
    consented: async () => true,
    run: (async () => ({ text, cards, route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async () => 'Abcdefghijklmnopqrstuv',
    saveGroup: async () => undefined,
  };
}

test('LINE: money saved at once is a slim done slip with แก้ไข, no ยืนยัน, and the history says it was saved', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const card = expenseCard('p_00000001-0000-4000-8000-000000000000');
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ค่ากาแฟ 60', [], deps([card])))!;
  const all = JSON.stringify(answer.messages);
  assert.equal(answer.messages[0].type, 'text');
  assert.match(all, /บันทึกรายจ่ายแล้ว/);
  assert.match(all, /ค่ากาแฟ/);
  assert.match(all, /฿ 60 · อาหารและเครื่องดื่ม/);
  assert.match(all, /แก้ไข/);
  assert.ok(!all.includes('ai:confirm:'), 'no confirm button');
  assert.equal(answer.proposalIds, undefined, 'nothing waits');
  assert.match(answer.text, /\[บันทึกแล้ว: บันทึกรายจ่ายแล้ว · ค่ากาแฟ · expense_id=e-1\]/);
  assert.ok(!answer.text.includes('การ์ดรอยืนยัน'));
});

test('LINE: two saved at once sit side by side; a card that still waits keeps its ยืนยัน', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const waiting: AssistantCard = { kind: 'confirm', id: 'p_00000009-0000-4000-8000-000000000000', title: 'เพิ่มงาน', changes: [{ label: 'งาน', value: 'ตัดต่อคลิป' }, { label: 'มูลค่างาน', value: '฿ 3,000' }] };
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ค่ากาแฟ 60 ค่าข้าว 60 แล้วก็งานตัดต่อ 3000', [],
    deps([expenseCard('p_00000001-0000-4000-8000-000000000000'), expenseCard('p_00000002-0000-4000-8000-000000000000'), waiting])))!;
  const all = JSON.stringify(answer.messages);
  assert.match(all, /"type":"carousel"/);
  assert.ok(all.includes(`ai:confirm:${(waiting as { id: string }).id}`));
  assert.deepEqual(answer.proposalIds, [(waiting as { id: string }).id]);
  assert.ok(!all.includes('ยืนยันทั้งหมด'), 'one card left: no confirm-all');
});
