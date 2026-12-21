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
  // The card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"), in the expense's own colours.
  assert.deepEqual(answer.messages.map(message => message.type), ['flex']);
  assert.match(all, /บันทึกรายจ่ายแล้ว/);
  assert.match(all, /"text":"ค่ากาแฟ"/);
  assert.match(all, /"text":"รายจ่าย".*"text":"อาหารและเครื่องดื่ม".*"text":"−฿60"/);
  assert.match(all, /แก้ไข/);
  assert.ok(!all.includes('ai:confirm:'), 'no confirm button');
  assert.equal(answer.proposalIds, undefined, 'nothing waits');
  assert.match(answer.text, /\[บันทึกแล้ว: บันทึกรายจ่ายแล้ว · ค่ากาแฟ · expense_id=e-1\]/);
  assert.ok(!answer.text.includes('การ์ดรอยืนยัน'));
});

test('LINE: two saved at once are one list card, no carousel; a card that still waits keeps its ยืนยัน', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const waiting: AssistantCard = { kind: 'confirm', id: 'p_00000009-0000-4000-8000-000000000000', title: 'เพิ่มงาน', changes: [{ label: 'งาน', value: 'ตัดต่อคลิป' }, { label: 'มูลค่างาน', value: '฿ 3,000' }] };
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ค่ากาแฟ 60 ค่าข้าว 60 แล้วก็งานตัดต่อ 3000', [],
    deps([expenseCard('p_00000001-0000-4000-8000-000000000000'), expenseCard('p_00000002-0000-4000-8000-000000000000'), waiting])))!;
  const all = JSON.stringify(answer.messages);
  // Owner, 2026-12-17: "ถ้าเป็นรายการยาวๆ แนะนำให้ทำการ์ดเดียว".
  assert.ok(!all.includes('"type":"carousel"'));
  assert.match(all, /บันทึกแล้ว 2 รายการ/);
  assert.ok(all.includes(`ai:confirm:${(waiting as { id: string }).id}`));
  assert.deepEqual(answer.proposalIds, [(waiting as { id: string }).id]);
  assert.ok(!all.includes('ยืนยันทั้งหมด'), 'one card left: no confirm-all');
});

test('LINE: a new job is saved at once, paid or not; the app keeps the card for an unpaid one', async () => {
  // Owner, 2026-12-17: "ลองพิมพ์งานที่รับมาสักงาน เช่น ตัดต่อคลิป 2,000 ส่งศุกร์ แล้วให้กระรอกจดและตั้งเตือนให้ทันที".
  const { savesAtOnce, moneySavedText } = await import('../backend/src/ai/autoSave');
  assert.equal(savesAtOnce('add_job', { received: 0, type: 'ตัดต่อ' }, 'line'), true);
  assert.equal(savesAtOnce('add_job', { received: 0, type: 'ตัดต่อ' }, 'app'), false);
  assert.equal(savesAtOnce('add_expense', {}, 'app'), true);
  assert.equal(savesAtOnce('edit_job', { received: 0 }, 'line'), false);
  assert.equal(moneySavedText(1, 0, 1), 'บันทึกงานและตั้งเตือนวันส่งงานใน LINE ให้แล้วครับ ถ้าต้องแก้ไข กดที่การ์ดได้เลย');
  assert.match(moneySavedText(2, 0, 2), /บันทึกให้แล้ว 2 รายการครับ ตั้งเตือนวันส่งงานใน LINE ให้แล้ว 2 งาน/);
});

// Owner, 2026-12-22: "รวมตั๋วเตือนส่งงานเข้าการ์ดงานเลย": the reminder is a line of the job's card, its แก้ไขเวลาเตือน the ticket's picker.
test('LINE: a job saved at once shows เพิ่มงานแล้ว with where it stands and its reminder with แก้ไขเวลา, in one card', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const job = { kind: 'confirm', id: 'p_00000003-0000-4000-8000-000000000000', title: 'เพิ่มงานใหม่ 1 งาน',
    changes: [{ label: 'งาน', value: 'ตัดต่อคลิป' }, { label: 'ลูกค้า', value: 'ไม่ระบุ' }, { label: 'มูลค่า', value: '฿2,000' }, { label: 'สถานะงาน', value: 'กำลังทำ · จะส่ง 18 ธ.ค. 2569' },
      { label: 'การชำระ', value: 'ยังไม่จ่าย' }, { label: 'เตือนส่งงานใน LINE', value: '18 ธ.ค. 2569 09:00 (ตั้งให้อัตโนมัติ)' }],
    status: 'applied', path: '/jobs?job=j-1', saved: { kind: 'add_job', name: 'ตัดต่อคลิป', ref: 'job_id=j-1' },
    appointment: { id: 'j-1', jobId: 'j-1', title: 'ตัดต่อคลิป', date: '2026-12-18', start: '09:00', remindAt: '2026-12-18', remindTime: '09:00', about: 'ส่งงาน' } } as AssistantCard;
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ตัดต่อคลิป 2,000 ส่งศุกร์', [],
    deps([job], 'บันทึกงานและตั้งเตือนวันส่งงานใน LINE ให้แล้วครับ ถ้าต้องแก้ไข กดที่การ์ดได้เลย')))!;
  const all = JSON.stringify(answer.messages);
  assert.equal(answer.messages.length, 1, 'the job card with its reminder, no words above it (owner, 2026-12-22)');
  assert.match(JSON.stringify(answer.messages[0]), /เพิ่มงานแล้ว/);
  assert.match(JSON.stringify(answer.messages[0]), /กำลังทำ · จะส่ง 18 ธ.ค. 2569/);
  assert.match(JSON.stringify(answer.messages[0]), /"text":"เตือนส่งงาน".*"text":"ศ\. 18 ธ\.ค\. 09:00 น\."/);
  assert.match(JSON.stringify(answer.messages[0]), /"label":"แก้ไขเวลาเตือน","data":"jrem:time:j-1"/);
  assert.ok(!all.includes('ai:confirm:'), 'nothing to confirm');
  assert.equal(answer.proposalIds, undefined);
});

test('LINE: many records waiting are one line and one list card with ยืนยันทั้งหมด, never a card a record', async () => {
  // Owner, 2026-12-17: a Grab activity page of fifteen rows was a carousel over LINE's 50 KB and the reply was refused.
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const waiting = Array.from({ length: 15 }, (_, at) => ({ kind: 'confirm', id: `p_${String(at + 1).padStart(8, '0')}-0000-4000-8000-000000000000`, title: 'เพิ่มรายจ่าย',
    changes: [{ label: 'รายการ', value: `ค่าเดินทาง Grab เที่ยวที่ ${at + 1} จากหอพักไปมหาวิทยาลัย` }, { label: 'จำนวนเงิน', value: '฿ 40' }, { label: 'หมวด', value: 'เดินทาง' }] })) as AssistantCard[];
  let kept = 0;
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, '(รูป)', [],
    { ...deps(waiting, 'เตรียมรายจ่ายค่าเดินทางไว้ 15 รายการครับ\nตรวจแล้วกดยืนยันทั้งหมดได้เลย\n- Grab ฿40'), saveGroup: async (_u: string, _g: string, group: { cards: unknown[] }) => { kept = group.cards.length; } } as never))!;
  const all = JSON.stringify(answer.messages);
  assert.ok(!all.includes('"type":"carousel"'));
  assert.equal(answer.messages.length, 2, 'one line, one card');
  assert.equal(answer.messages[0].type, 'text');
  assert.ok(!(answer.messages[0] as { text: string }).text.includes('\n'), 'one line');
  assert.match(all, /ยืนยันทั้งหมด/);
  assert.match(all, /เที่ยวที่ 15/);
  assert.equal(kept, 15);
  assert.ok(Buffer.byteLength(all) < 30_000);
});

test('LINE: a carousel is measured the way LINE counts it, Thai as escaped characters', async () => {
  const { shapeLineReply } = await import('../backend/src/ai/lineFormat');
  const cards = Array.from({ length: 12 }, (_, at) => ({ kind: 'confirm', id: `p_${String(at + 1).padStart(8, '0')}-0000-4000-8000-000000000000`, title: 'เพิ่มรายจ่าย',
    changes: Array.from({ length: 8 }, (_, row) => ({ label: `หัวข้อภาษาไทยยาวๆ ${row}`, value: 'ข้อความภาษาไทยที่ยาวมากพอสมควรสำหรับการทดสอบขนาดของการ์ด' })) })) as AssistantCard[];
  for (const message of shapeLineReply('', cards).messages) {
    const json = JSON.stringify((message as { contents?: unknown }).contents ?? message);
    const lineBytes = [...json].reduce((sum, char) => sum + (char.charCodeAt(0) < 128 ? 1 : 6), 0);
    assert.ok(lineBytes <= 50_000, `a message LINE counts at ${lineBytes} bytes`);
  }
});
