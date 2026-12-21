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
      { intent: 'add_expense', expenseName: 'กะเพรา', expenseAmount: 50, expenseCategory: 'อาหาร', freshDraft: true }, said);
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
  // Nor the mark of a record already saved (2026-12-09).
  assert.equal(cleanAnswerText('บันทึกไว้แล้วครับ\n[บันทึกแล้ว: บันทึกรับเงินครบ · งาน ก]', []), 'บันทึกไว้แล้วครับ');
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

test('a 50 ทวิ for a job that already exists (file card only) is listed from the answer\'s own words (owner, 2026-12-06, third time)', async () => {
  const { wht50FactText } = await import('../backend/src/ai/factLines');
  const { shapeLineReply } = await import('../backend/src/ai/lineFormat');
  const attach: any[] = [{ kind: 'attach', id: 'a1', fileKind: 'wht50', fileName: 'x.pdf' }];
  const listed = 'ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) จากบริษัท ครากร กรุ๊ป จำกัด\n\n- ค่าบริการ: ฿1,500\n- ภาษีหัก ณ ที่จ่าย (3%): ฿45\n- วันที่: 29 กรกฎาคม 2569\n\nตรวจสอบข้อมูลก่อนบันทึก';
  assert.equal(wht50FactText('ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) จากบริษัท ครากร กรุ๊ป จำกัด ค่าบริการ ฿1,500 หักภาษี 3% เป็นเงิน ฿45 ลงวันที่ 29 กรกฎาคม 2569 ตรงกับงานที่จ่ายแล้ว ตรวจสอบข้อมูลก่อนบันทึก', attach), listed);
  assert.equal(wht50FactText('50 ทวิจาก บริษัท ครากร กรุ๊ป จำกัด: ค่าบริการ ฿1,500 หัก 3% ฿45 วันที่ 29 ก.ค. 2569 เตรียมการ์ดแนบไว้แล้วครับ', attach), listed);
  // A person as the payer, the tax in brackets, no date.
  assert.equal(wht50FactText('ใบ 50 ทวิ จากนายสมชาย ใจดี ค่าจ้าง 10,000 บาท หัก ณ ที่จ่าย 3% (300 บาท) แนบกับงานให้แล้ว', attach),
    'ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) จากนายสมชาย ใจดี\n\n- ค่าจ้าง: ฿10,000\n- ภาษีหัก ณ ที่จ่าย (3%): ฿300\n\nตรวจสอบข้อมูลก่อนบันทึก');
  // No card made, but the message came with the file.
  assert.equal(wht50FactText('50 ทวิจาก บริษัท ครากร กรุ๊ป จำกัด: ค่าบริการ ฿1,500 หัก 3% ฿45 วันที่ 29 ก.ค. 2569', [], true), listed);
  // Not about a certificate, or no file in this turn: left alone.
  assert.equal(wht50FactText('เก็บไฟล์นี้ไว้ให้แล้วครับ', attach), 'เก็บไฟล์นี้ไว้ให้แล้วครับ');
  assert.equal(wht50FactText('หัก 3% จาก ฿1,500 คือ ฿45 ครับ', []), 'หัก 3% จาก ฿1,500 คือ ฿45 ครับ');
  // In LINE: one bubble with the lines, then the next step.
  const { messages } = shapeLineReply(listed, attach) as any;
  assert.match(messages[0].text, /\n\n• ค่าบริการ: ฿1,500\n• ภาษีหัก ณ ที่จ่าย \(3%\): ฿45\n• วันที่: 29 กรกฎาคม 2569/);
});

test('an expense answer: one figure or name + figure; two figures or money coming in are left to เลขา (owner, 2026-12-21)', () => {
  assert.deepEqual(answerExpenseQuestion('amount', 'กะเพรา 50 บาท', { name: 'ค่าอาหาร' } as any), { name: 'กะเพรา', amount: 50 });
  assert.deepEqual(answerExpenseQuestion('amount', '1,200.50', { name: 'ค่าไฟ' } as any), { amount: 1200.5 });
  assert.equal(answerExpenseQuestion('amount', 'ตัดต่อวิดีโอ 700 เข้าวันที่ 4', { name: 'ค่ากาแฟ' } as any), null);
  assert.equal(answerExpenseQuestion('name', 'ตัดต่อวิดีโอ 700 เข้าวันที่ 4', {} as any), null);
  assert.equal(answerExpenseQuestion('amount', 'เงินเข้า 700', { name: 'ค่ากาแฟ' } as any), null);
});
