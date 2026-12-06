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

test('a 50 ทวิ answered as one paragraph is written as a sentence and one line per fact, from the job card (owner, 2026-12-06)', async () => {
  const { wht50FactText } = await import('../backend/src/ai/factLines');
  const cards: any[] = [
    { kind: 'confirm', id: 'p1', title: 'เพิ่มงานใหม่ 1 งาน', changes: [
      { label: 'งาน', value: 'ค่าบริการ' }, { label: 'ลูกค้า', value: 'บริษัท ครากร กรุ๊ป จำกัด' }, { label: 'มูลค่า', value: '฿1,500' },
      { label: 'สถานะงาน', value: 'ส่งงานแล้ว 29 ก.ค. 2569' }, { label: 'การชำระ', value: 'จ่ายครบแล้ว 29 ก.ค. 2569' }, { label: 'หัก ณ ที่จ่าย', value: '3% (฿45)' }] },
    { kind: 'attach', id: 'a1', fileKind: 'wht50', fileName: 'x.pdf' }];
  assert.equal(wht50FactText('50 ทวิจาก บริษัท ครากร กรุ๊ป จำกัด: ค่าบริการ ฿1,500 หัก 3% ฿45 วันที่ 29 ก.ค. 2569 การ์ดงานพร้อมตรวจแล้ว', cards),
    'ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) จากบริษัท ครากร กรุ๊ป จำกัด\n\n- ค่าบริการ: ฿1,500\n- ภาษีหัก ณ ที่จ่าย (3%): ฿45\n- วันที่: 29 กรกฎาคม 2569\n\nตรวจสอบข้อมูลก่อนบันทึก');
  // Already listed, or no 50 ทวิ in this turn: left as written.
  const listed = 'ไฟล์นี้คือ 50 ทวิ\n\n- ค่าบริการ: ฿1,500\n- ภาษี: ฿45';
  assert.equal(wht50FactText(listed, cards), listed);
  assert.equal(wht50FactText('ค่าบริการ ฿1,500 หัก 3%', [cards[0]]), 'ค่าบริการ ฿1,500 หัก 3%');
});
