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
    { name: 'ตัดต่อ', value: 3000, client: 'ไม่ระบุ', wht_rate: 0, delivered: true, delivery_date: '2026-12-03', payment_status: 'unpaid', credit_term_days: 0, pay_day_unsaid: true, start_date: '2026-12-03' });
  const coffee = presetRecordCall('เมื่อวาน ค่ากาแฟ 60', '2026-12-03');
  assert.equal(coffee?.name, 'propose_add_expense');
  assert.deepEqual(coffee?.args, { name: 'ค่ากาแฟ', amount: 60, category: 'อาหาร', date: '2026-12-02' });
});

test('unclear records, instalments and questions are left to เลขา', () => {
  for (const q of ['งานตัดต่อ 3000 แบ่ง 3 งวด', 'ค่ากาแฟเท่าไร', 'บันทึกงาน', 'รายจ่ายเดือนนี้', 'ค่าเช่า 5000 ลดหย่อนได้ไหม', 'ค่ากาแฟ 60\nค่าน้ำมัน 500'])
    assert.equal(presetRecordCall(q, '2026-12-03'), null, q);
});

import { matchPayment } from '../backend/src/ai/presetRecord.ts';

const OPEN = [
  { id: 'a', name: 'แก้ไขดราฟต์ 4 คลิป (PCOS)', client: 'ปล่อยจอย', pending: 600 },
  { id: 'b', name: 'ตัดต่อวิดีโอรีวิว', client: 'ร้านเอ', pending: 3000 },
  { id: 'c', name: 'ออกแบบโลโก้', client: 'ร้านบี', pending: 3000 },
];

test('money from a client: the one job owed that amount, or the one named, becomes the payment card with no model', () => {
  const owner = matchPayment('ยอด 600 ลูกค้าชำระละนะ', OPEN, '2026-12-03');
  assert.ok(owner && 'call' in owner);
  assert.deepEqual(owner.call.args, { job_id: 'a', mode: 'full', date: '2026-12-03' });
  const named = matchPayment('ร้านเอจ่ายแล้ว 3000', OPEN, '2026-12-03');
  assert.ok(named && 'call' in named && named.job.id === 'b');
  const part = matchPayment('ร้านบีโอนมา 1000', OPEN, '2026-12-03');
  assert.ok(part && 'call' in part);
  assert.deepEqual(part.call.args, { job_id: 'c', mode: 'partial', amount: 1000, date: '2026-12-03' });
});

test('two jobs owed the same amount are listed back; expenses, questions and unknown amounts go to เลขา', () => {
  const both = matchPayment('ได้รับเงิน 3000', OPEN, '2026-12-03');
  assert.ok(both && 'choices' in both);
  assert.deepEqual(both.choices.map(job => job.id), ['b', 'c']);
  for (const q of ['จ่ายค่าน้ำ 600', 'ลูกค้าชำระหรือยัง 600', 'ยอด 999 ลูกค้าชำระแล้ว', 'ร้านเอโอนมา 5000'])
    assert.equal(matchPayment(q, OPEN, '2026-12-03'), null, q);
});

test('a new job, a reminder, or a name of no job here is never money for a job owed the same amount (owner, 2026-12-11)', () => {
  const owedThousand = [...OPEN, { id: 'd', name: 'ตัดต่อคลิปรีวิวสินค้า', client: 'สตูดิโอใบเตย', pending: 1000 }];
  for (const said of ['บันทึกงานออกอีเว้น 1000 บาท ชำระวันนี้ แจ้งเตือนด้วยตี 03:20', 'บันทึกงานอีเว้น 1000 ชำระแล้ว', 'เพิ่มงานถ่ายรูป 1000 จ่ายแล้ว',
    'งานใหม่ 1000 โอนมาแล้ว', 'อีเว้นจ่ายแล้ว 1000', 'ลูกค้าชำระ 1000 เตือนพรุ่งนี้ด้วย'])
    assert.equal(matchPayment(said, owedThousand, '2026-12-11'), null, said);
  // Still found: the job's own name spelt another way, and no name at all with the one amount owed.
  const spelt = matchPayment('ตัดต่อคลิปรีวิวสินค้าโอนมาแล้ว 1000', owedThousand, '2026-12-11');
  assert.ok(spelt && 'call' in spelt && spelt.job.id === 'd');
  const plain = matchPayment('ลูกค้าโอนมาให้แล้ว 1000 วันนี้', owedThousand, '2026-12-11');
  assert.ok(plain && 'call' in plain && plain.job.id === 'd');
});
