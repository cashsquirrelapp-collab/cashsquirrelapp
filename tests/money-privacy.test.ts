import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maskMoney } from '../frontend/src/moneyPrivacy';

test('every way an amount is written turns into dots', () => {
  for (const [said, seen] of [
    ['฿18,500', '฿••••'], ['฿ 500', '฿ ••••'], ['-฿1,250.50', '-฿••••'], ['฿-300', '฿-••••'], ['฿4.5K', '฿••••'], ['฿1.2M', '฿••••'], ['฿0', '฿••••'],
    ['500 บาท', '•••• บาท'], ['รับ 12,500บาท แล้ว', 'รับ ••••บาท แล้ว'], ['5 พันบาท', '••••บาท'], ['ราว 3 หมื่น', 'ราว ••••'], ['1.2 ล้าน', '••••'],
    ['500-800 บาท', '••••-•••• บาท'], ['ค่าตัว 15,000', 'ค่าตัว ••••'], ['12,500.00', '••••'], ['250.00', '••••'], ['42.9K', '••••'],
    ['THB 900', 'THB ••••'], ['900 baht', '•••• baht'], ['หนึ่งหมื่นสองพันบาทถ้วน', '••••บาทถ้วน'], ['ห้าร้อยบาทห้าสิบสตางค์', '••••บาท••••สตางค์'],
    ['Twelve Thousand Five Hundred Baht Only', '•••• Baht Only'], ['คงเหลือ ฿3,200 จาก ฿9,000', 'คงเหลือ ฿•••• จาก ฿••••'],
    ['5,000 งานถ่ายรูป', '•••• งานถ่ายรูป'],
  ]) assert.equal(maskMoney(said), seen, said);
});

test('what is not money is left as it is', () => {
  for (const said of ['16 ธ.ค. 2569', '09.30 น.', '14:30-16:00', '3 จาก 12 ชิ้น', '2 งาน', 'หัก ณ ที่จ่าย 3%', '1,200 โทเคน', 'โทเคนคงเหลือ 45,000', '2,400 แถว', 'INV-2569-0012',
    '081-234-5678', '123-4-56789-0', 'ตัดวิดีโอ 4K 60 วินาที', '2.5 MB', 'เวอร์ชัน 1.25', 'ผ้าสองพันธุ์', 'ยอดวิว 12,000', '฿••••', 'หนึ่งงาน']) assert.equal(maskMoney(said), said, said);
});

test('฿ and its figure in two pieces of text are one amount', () => {
  assert.equal(maskMoney('500', '฿'), '••••');
  assert.equal(maskMoney('500', '', ' บาท'), '••••');
  assert.equal(maskMoney('500', '', ' ชิ้น'), '500');
  assert.equal(maskMoney('12,000', '', ' วิว'), '12,000');
  assert.equal(maskMoney('0007', 'INV-2569-', '฿3,961'), '0007');
  assert.equal(maskMoney('ราคา 500฿ ต่อชิ้น'), 'ราคา ••••฿ ต่อชิ้น');
  assert.equal(maskMoney('500', '', '', true), '••••');
});
