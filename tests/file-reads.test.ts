import assert from 'node:assert/strict';
import test from 'node:test';
import { fileReadsOf, fileReadsRefusal, tierOfPlanInfo } from '../backend/src/ai/fileReads.ts';

const NOW = new Date('2026-12-15T05:00:00Z');

test('bills and Excel files are counted per Bangkok month; a new month starts again', () => {
  assert.deepEqual(fileReadsOf({ fileReads: { month: '2026-12', bills: 4, excel: 1 } }, NOW), { month: '2026-12', bills: 4, excel: 1, files: [] });
  assert.deepEqual(fileReadsOf({ fileReads: { month: '2026-11', bills: 9, excel: 1 } }, NOW), { month: '2026-12', bills: 0, excel: 0 });
  assert.deepEqual(fileReadsOf(undefined, NOW), { month: '2026-12', bills: 0, excel: 0 });
});

test('which plan เลขา\'s plan record stands for', () => {
  assert.equal(tierOfPlanInfo({ plan: 'trial', free: true }), 'free');
  assert.equal(tierOfPlanInfo({ plan: 'trial', signup: true }), 'free');
  assert.equal(tierOfPlanInfo({ plan: 'lapsed' }), 'free');
  assert.equal(tierOfPlanInfo({ plan: 'pro', tier: 'plus' }), 'plus');
  assert.equal(tierOfPlanInfo({ plan: 'pro' }), 'pro');
  assert.equal(tierOfPlanInfo({ plan: 'trial' }), 'pro');
});

test('Free reads 10 bills a month, Plus 50; past it the answer says what the next plan gives, in bills not tokens', () => {
  const used = (bills: number) => ({ month: '2026-12', bills, excel: 0 });
  assert.equal(fileReadsRefusal('free', used(9), { bills: 1, excel: 0 }), null);
  const full = fileReadsRefusal('free', used(10), { bills: 1, excel: 0 })!;
  assert.match(full, /ครบ 10 ใบแล้ว อัปเกรดเป็น Plus เพื่อส่งได้ 50 ใบต่อเดือน หรือ Pro ส่งได้ไม่จำกัด/);
  assert.doesNotMatch(full, /โทเคน/);
  assert.match(fileReadsRefusal('free', used(8), { bills: 3, excel: 0 })!, /ได้อีก 2 ใบ แต่ส่งมา 3 ไฟล์/);
  assert.equal(fileReadsRefusal('plus', used(49), { bills: 1, excel: 0 }), null);
  assert.match(fileReadsRefusal('plus', used(50), { bills: 1, excel: 0 })!, /อัปเกรดเป็น Pro เพื่อส่งได้ไม่จำกัด/);
  // Pro: no number shown, only the fair-use ceiling no real business meets.
  assert.equal(fileReadsRefusal('pro', used(299), { bills: 1, excel: 0 }), null);
  assert.ok(fileReadsRefusal('pro', used(300), { bills: 1, excel: 0 }));
});

test('Excel files: Free 1, Plus 5, Pro 20 a month', () => {
  const used = (excel: number) => ({ month: '2026-12', bills: 0, excel });
  assert.equal(fileReadsRefusal('free', used(0), { bills: 0, excel: 1 }), null);
  assert.match(fileReadsRefusal('free', used(1), { bills: 0, excel: 1 })!, /นำเข้าไฟล์ Excel ครบ 1 ไฟล์แล้ว อัปเกรดเป็น Plus เพื่อนำเข้าได้ 5 ไฟล์ต่อเดือน/);
  assert.equal(fileReadsRefusal('plus', used(4), { bills: 0, excel: 1 }), null);
  assert.equal(fileReadsRefusal('pro', used(19), { bills: 0, excel: 1 }), null);
  assert.ok(fileReadsRefusal('pro', used(20), { bills: 0, excel: 1 }));
});
