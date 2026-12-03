import assert from 'node:assert/strict';
import test from 'node:test';
import { presetAnswer } from '../backend/src/ai/presetAnswers.ts';
import { presetRecordCall } from '../backend/src/ai/presetRecord.ts';

test('what-can-you-do questions get the short hand-written list', () => {
  for (const q of ['ทำอะไรได้บ้าง', 'เลขาช่วยอะไรได้บ้างครับ', 'แอปนี้มีฟีเจอร์อะไรบ้าง']) {
    const answer = presetAnswer(q, 'app');
    assert.ok(answer && !answer.feature, q);
    assert.match(answer!.text, /ออกใบเสนอราคา/);
    assert.doesNotMatch(answer!.text, /Pro\/ทดลองใช้|…/);
  }
});

test('how-to questions about one page answer from that page, with the steps asked about first', () => {
  assert.equal(presetAnswer('หน้าภาพรวมคืออะไร', 'app')?.feature?.id, 'dashboard');
  assert.equal(presetAnswer('บันทึกงานบันทึกยังไง', 'app')?.feature?.id, 'jobs');
  assert.equal(presetAnswer('คลังเอกสารไว้ทำอะไร', 'app')?.feature?.id, 'vault');
  const excel = presetAnswer('ส่งออก excel ยังไง', 'app');
  assert.match(excel!.text.split('วิธีใช้')[1].split('\n')[1], /ส่งออก/);
  assert.match(presetAnswer('เชื่อม LINE ยังไง', 'line')!.text, /krarok\.com/);
});

test('questions about the account, records, hellos and tax still go to เลขา', () => {
  for (const q of ['เดือนนี้มีรายได้เท่าไร', 'งานไหนยังไม่จ่าย', 'บันทึกงานตัดต่อ 3000', 'สวัสดี', 'ภาษีคำนวณยังไง', 'ช่วยสรุปงานของฉันหน่อย'])
    assert.equal(presetAnswer(q, 'app'), null, q);
});

test('one clear record becomes เลขา\'s own tool call with the LINE defaults', () => {
  assert.deepEqual(presetRecordCall('บันทึกงานตัดต่อ 3000', '2026-12-03')?.args,
    { name: 'ตัดต่อ', value: 3000, client: 'ไม่ระบุ', wht_rate: 0, delivered: false, payment_status: 'unpaid', credit_term_days: 0, start_date: '2026-12-03' });
  const coffee = presetRecordCall('เมื่อวาน ค่ากาแฟ 60', '2026-12-03');
  assert.equal(coffee?.name, 'propose_add_expense');
  assert.deepEqual(coffee?.args, { name: 'ค่ากาแฟ', amount: 60, category: 'อาหาร/รับรองลูกค้า', date: '2026-12-02' });
});

test('unclear records, instalments and questions are left to เลขา', () => {
  for (const q of ['งานตัดต่อ 3000 แบ่ง 3 งวด', 'ค่ากาแฟเท่าไร', 'บันทึกงาน', 'รายจ่ายเดือนนี้', 'ค่าเช่า 5000 ลดหย่อนได้ไหม', 'ค่ากาแฟ 60\nค่าน้ำมัน 500'])
    assert.equal(presetRecordCall(q, '2026-12-03'), null, q);
});
