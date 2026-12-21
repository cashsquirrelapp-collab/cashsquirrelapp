import test from 'node:test';
import assert from 'node:assert/strict';
import { savedMoneyMessage } from '../backend/src/ai/lineBridge';
import { savedAtOnce } from '../backend/src/services/lineNudges';

// Owner, 2026-12-21: "อยากให้…ได้เห็นข้อมูลว่าโอเคเข้าวันที่เท่าไหร่ลูกค้าชื่ออะไร…ถ้าไม่มีตรงลูกค้าก็ให้ขีดว่าไม่มีชื่อลูกค้า…ขึ้นมาเป็นการ์ดเลย",
// then "ถ้า…บันทึกงานเยอะๆหลายๆงานก็เอาเป็นข้อมูลย่อๆก็ได้เหมือนรายจ่าย".
const job = (name: string, client: string, rows: [string, string][]) => ({ kind: 'confirm', title: 'เพิ่มงานใหม่ 1 งาน', path: '/jobs?job=x',
  saved: { kind: 'add_job', name, ...(client ? { client } : {}) },
  changes: [{ label: 'งาน', value: name }, { label: 'ลูกค้า', value: client || 'ไม่ระบุ' }, ...rows.map(([label, value]) => ({ label, value }))] }) as any;
const edit = job('ตัดต่อวิดีโอ', '', [['มูลค่า', '฿700'], ['สถานะงาน', 'กำลังทำ'], ['การชำระ', 'ยังไม่จ่าย'], ['ครบกำหนดรับเงิน', '23 ธ.ค. 2569 (เครดิต 0 วัน)'], ['หัก ณ ที่จ่าย', 'ไม่มี']]);
const photo = job('ถ่ายรูปสินค้า', 'ร้านตัวอย่าง', [['มูลค่า', '฿5,000'], ['สถานะงาน', 'กำลังทำ · จะส่ง 26 ธ.ค. 2569'], ['การชำระ', 'ยังไม่จ่าย'], ['ครบกำหนดรับเงิน', '25 ม.ค. 2570 (เครดิต 30 วัน)'], ['หัก ณ ที่จ่าย', '3% (฿150)'], ['รับจริง', '฿4,850']]);
const logo = job('ออกแบบโลโก้', 'คุณเอ ตัวอย่าง', [['มูลค่า', '฿3,500'], ['สถานะงาน', 'ส่งงานแล้ว 21 ธ.ค. 2569'], ['การชำระ', 'จ่ายครบแล้ว 21 ธ.ค. 2569'], ['หัก ณ ที่จ่าย', 'ไม่มี']]);
const texts = (message: any): string[] => JSON.stringify(message.contents).match(/"text":"[^"]*"/g)!.map(item => item.slice(8, -1));

test('one saved job: a card with the client (or ไม่มีชื่อลูกค้า), value, pay day and status', () => {
  const card = savedMoneyMessage([edit]) as any;
  assert.equal(card.contents.type, 'bubble');
  const words = texts(card);
  for (const word of ['เพิ่มงานแล้ว', 'ตัดต่อวิดีโอ', 'ลูกค้า', 'ไม่มีชื่อลูกค้า', 'มูลค่า', '฿700', 'วันรับเงิน', '23 ธ.ค. 2569', 'สถานะงาน', 'กำลังทำ']) assert.ok(words.includes(word), word);
  assert.ok(!words.some(word => /เครดิต 0 วัน/.test(word)));
  assert.match(card.altText, /^เพิ่มงานแล้ว: ตัดต่อวิดีโอ · ไม่มีชื่อลูกค้า · ฿700 · รับเงิน 23 ธ.ค. 2569$/);
  assert.equal(savedAtOnce([card]), true);

  const named = texts(savedMoneyMessage([photo]));
  for (const word of ['ร้านตัวอย่าง', '฿5,000', 'หัก ณ ที่จ่าย', '3% (฿150)', 'รับจริง', '฿4,850', '25 ม.ค. 2570 (เครดิต 30 วัน)', 'กำลังทำ · จะส่ง 26 ธ.ค. 2569']) assert.ok(named.includes(word), word);
  assert.ok(!named.includes('ไม่มีชื่อลูกค้า'));
  const paid = texts(savedMoneyMessage([logo]));
  assert.ok(paid.includes('รับเงินแล้ว') && paid.includes('21 ธ.ค. 2569'));
});

test('several saved jobs: one card, each job short like an expense (value · client, then when the money comes)', () => {
  const card = savedMoneyMessage([edit, photo, logo]) as any;
  assert.equal(card.contents.type, 'bubble');
  const words = texts(card);
  for (const word of ['บันทึกแล้ว 3 รายการ', '1. ตัดต่อวิดีโอ', '฿700 · ไม่มีชื่อลูกค้า', 'รับเงิน 23 ธ.ค. 2569', '฿5,000 · ร้านตัวอย่าง', 'รับเงินแล้ว 21 ธ.ค. 2569']) assert.ok(words.includes(word), word);
  assert.ok(!words.includes('วันรับเงิน'), 'no label rows in the short list');
});
