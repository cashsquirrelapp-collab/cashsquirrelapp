import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLineQuickDraft } from '../backend/src/services/lineQuickDraft';
import { answerExpenseQuestion, everydayName } from '../backend/src/services/lineJobQuestions';
import { lineAssistantReply } from '../backend/src/ai/lineFormat';
import { cleanAnswerText } from '../backend/src/ai/moneyChart';

// The owner's LINE conversation, 2026-12-06: "กระเพราะ 50 บาท" was chatted about, "รายจ่าย" gave an empty card,
// "กระเพราะไง" became the name, the card mark showed as text, and the card's date read 2026-12-06.

test('a thing bought and its price is an expense card at once; misspelt กะเพรา is written the usual way', () => {
  for (const said of ['กระเพราะ 50 บาท', 'กะเพรา 50 บาท', 'กระเพรา 50']) {
    assert.deepEqual(parseLineQuickDraft(said, { today: '2026-12-06' }),
      { intent: 'add_expense', expenseName: 'กะเพรา', expenseAmount: 50, expenseCategory: 'อาหาร/รับรองลูกค้า', freshDraft: true }, said);
  }
  assert.equal(parseLineQuickDraft('แท็กซี่ 120')?.expenseCategory, 'ค่าเดินทาง/น้ำมัน');
  // A job about food is not spending: it goes to เลขา as before.
  for (const job of ['รีวิวร้านอาหาร 3000', 'ถ่ายเมนูกาแฟ 5000', 'ออกแบบโลโก้ 5000']) assert.equal(parseLineQuickDraft(job), null, job);
});

test('answers to the expense questions: particles go, name and price together answer both', () => {
  assert.equal(everydayName('กระเพราะไง'), 'กะเพรา');
  assert.deepEqual(answerExpenseQuestion('name', 'กระเพราะไง', {}), { name: 'กะเพรา' });
  assert.deepEqual(answerExpenseQuestion('amount', 'กระเพรา 50 บาท', { name: 'กระเพราะไง' }), { name: 'กะเพรา', amount: 50 });
  assert.deepEqual(answerExpenseQuestion('amount', '50', { name: 'กะเพรา' }), { amount: 50 });
});

test('the card mark from history is never sent as text', () => {
  assert.equal(cleanAnswerText('เตรียมการ์ดไว้แล้วครับ\n[การ์ดรอยืนยัน: เพิ่มรายจ่าย]', []), 'เตรียมการ์ดไว้แล้วครับ');
});

test('a waiting card reads its date the Thai way and leaves empty rows off', () => {
  const [card] = lineAssistantReply('', [{ kind: 'confirm', id: 'p_0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d01', title: 'เพิ่มรายจ่าย',
    changes: [{ label: 'จำนวนเงิน', value: '฿50' }, { label: 'รายการ', value: 'ค่ากะเพรา' }, { label: 'หมวดหมู่', value: 'ค่าอาหาร' }, { label: 'วันที่', value: '2026-12-06' }, { label: 'หมายเหตุ', value: '—' }] }] as any) as any[];
  const text = JSON.stringify(card);
  assert.ok(text.includes('6 ธ.ค. 2569'));
  assert.ok(!text.includes('2026-12-06'));
  assert.ok(!text.includes('หมายเหตุ'));
});
