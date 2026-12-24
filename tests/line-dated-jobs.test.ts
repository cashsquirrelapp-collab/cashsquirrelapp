import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEntries, unsureEntries } from '../backend/src/ai/batchEntries';
import { handedOverPaste } from '../backend/src/ai/batchTurn';
import { parseLineJobRequest, parseLineQuickDraft } from '../backend/src/services/lineQuickDraft';
import { takeDelivery } from '../backend/src/services/jobLine';

// Owner, 2026-12-23: "พิมพ์หลายงานหลายบรรทัดในข้อความเดียว ระบบบันทึกเป็นรายจ่ายแทนที่จะเป็นงาน", "พิมพ์ รับงานถ่ายเมนูคาเฟ่ 6,000 ส่ง 8 ม.ค.
// ระบบอ่านยอดเป็น ฿8", then "ให้รวมไว้เป็นการ์ดเดียว ถ้าเป็นงานเดียวก็เป็นการ์ดเดียวตามเดิม".
process.env.APP_URL ||= 'https://krarok.example';
const TODAY = '2026-12-23', NOW = new Date('2026-12-23T03:00:00Z');
const one = (text: string) => parseLineQuickDraft(text, { today: TODAY }) ?? parseLineJobRequest(text, TODAY);
const rows = (text: string) => parseEntries(text, TODAY)!;

test('one job with its sending day: the amount is the amount, the day is still to come', () => {
  for (const text of ['รับงานถ่ายเมนูคาเฟ่ 6,000 ส่ง 8 ม.ค.', 'รับงานถ่ายเมนูคาเฟ่ 6,000 บาท ส่ง 8 ม.ค.', 'บันทึกงานถ่ายเมนูคาเฟ่ 6000 กำหนดส่ง 8 มกราคม']) {
    const read = one(text)!;
    assert.deepEqual([read.jobName, read.jobValue, read.jobDeliveryDate], ['ถ่ายเมนูคาเฟ่', 6000, '2027-01-08'], text);
  }
  const friday = one('รับงานตัดต่อคลิป 2,000 ส่งศุกร์')!;
  assert.deepEqual([friday.jobName, friday.jobValue, friday.jobDeliveryDate], ['ตัดต่อคลิป', 2000, '2026-12-25']);
});

test('the shooting board\'s own messages: client, credit and kind of work, without "รับงาน"', () => {
  const read = (text: string) => { const it = one(text)!; return [it.jobName, it.jobClient, it.jobValue, it.jobDeliveryDate, it.jobCreditTerm, it.jobType]; };
  assert.deepEqual(read('ถ่ายเมนูคาเฟ่ ให้คาเฟ่ริมคลอง 6,000 ส่ง 8 ม.ค. เครดิต 7 วัน'), ['ถ่ายเมนูคาเฟ่', 'คาเฟ่ริมคลอง', 6000, '2027-01-08', 7, 'ถ่ายภาพ']);
  assert.deepEqual(read('รูปโปรไฟล์ทีมงาน บริษัทดีไซน์ดี 4,000 ส่ง 14 ม.ค. เครดิต 7 วัน'), ['รูปโปรไฟล์ทีมงาน', 'บริษัทดีไซน์ดี', 4000, '2027-01-14', 7, 'ถ่ายภาพ']);
  assert.deepEqual(read('อัลบั้มงานหมั้น คุณบีม 5,000 ส่ง 20 ม.ค. เครดิต 7 วัน'), ['อัลบั้มงานหมั้น', 'คุณบีม', 5000, '2027-01-20', 7, 'ถ่ายภาพ']);
  assert.deepEqual(read('ถ่ายสินค้าสบู่ แบรนด์สบู่ละมุน 15,000 ส่ง 9 มี.ค. เครดิต 7 วัน'), ['ถ่ายสินค้าสบู่', 'แบรนด์สบู่ละมุน', 15000, '2027-03-09', 7, 'ถ่ายภาพ']);
});

test('what a rule cannot be sure of is left to เลขา, never saved wrong', () => {
  for (const text of ['รับงานถ่ายรูป 5000 ตัดต่อ 3000', 'รับงานถ่ายรูป 5000 ส่ง 8 ม.ค. ตัดต่อ 3000 ส่ง 10 ม.ค.', 'รับงานถ่ายรูป ส่ง 8 ม.ค.', 'เลื่อนส่งงานถ่ายรูป 5000 ส่ง 8 ม.ค.',
    'บันทึกงาน รีวิวพรุ่งนี้ 5000', 'รับงานถ่ายรูป 5000 ส่ง 8 ม.ค. เงินเข้า 20 ม.ค.', 'รับงานถ่ายรูป 5000 ส่งอาทิตย์หน้า']) assert.equal(one(text), null, text);
  assert.equal(takeDelivery('ค่าส่ง 8 ม.ค. 50', TODAY), null, 'a delivery fee is no sending day');
});

test('several jobs on their own lines are jobs, with or without a heading, a day or "รับงาน"', () => {
  const five = rows('ถ่ายเมนูคาเฟ่ ให้คาเฟ่ริมคลอง 6,000 ส่ง 8 ม.ค.\nรูปโปรไฟล์ทีมงาน บริษัทดีไซน์ดี 4,000 ส่ง 14 ม.ค.\nอัลบั้มงานหมั้น คุณบีม 5,000 ส่ง 20 ม.ค.\nถ่ายห้องคอนโด คุณเมย์ 5,000 ส่ง 3 ก.พ.\nถ่ายสินค้าสบู่ แบรนด์สบู่ละมุน 15,000 ส่ง 9 มี.ค.');
  assert.deepEqual(five.entries.map(row => [row.kind, row.amount, row.deliverBy, row.client]), [['job', 6000, '2027-01-08', 'คาเฟ่ริมคลอง'], ['job', 4000, '2027-01-14', 'บริษัทดีไซน์ดี'],
    ['job', 5000, '2027-01-20', 'คุณบีม'], ['job', 5000, '2027-02-03', 'คุณเมย์'], ['job', 15000, '2027-03-09', 'แบรนด์สบู่ละมุน']]);
  assert.equal(unsureEntries(five.entries), false);
  const headed = rows('งานใหม่ 3 งาน\nถ่ายเมนูคาเฟ่ 6,000\nตัดต่อคลิป 3,000\nโลโก้ร้านขนม 5,000');
  assert.deepEqual(headed.entries.map(row => [row.kind, row.amount]), [['job', 6000], ['job', 3000], ['job', 5000]], 'the count in the heading is not ฿3');
  assert.deepEqual(rows('รับงานถ่ายรูป 5,000 ส่ง 8 ม.ค.\nรับงานตัดต่อ 3,000 ส่งศุกร์').entries.map(row => [row.kind, row.name]), [['job', 'ถ่ายรูป'], ['job', 'ตัดต่อ']]);
  const twoWays = 'ถ่ายรูป 5,000 ส่ง 8 ม.ค.\nตัดต่อ 3,000 ส่งอาทิตย์หน้า';
  assert.equal(parseEntries(twoWays, TODAY), null, 'a day that could be two is not for the rules');
  assert.equal(handedOverPaste(twoWays, NOW), true, 'เลขา reads it');
});

test('spending pasted as before stays spending', () => {
  for (const text of ['กาแฟ 60\nแท็กซี่ 120', 'ค่าผ้า 50\nเสื้อ 300', 'ค่าส่งของ 50 เมื่อวาน\nกาแฟ 60', 'ถ่ายเอกสาร 20\nค่าวิน 40']) {
    assert.ok(rows(text).entries.every(row => row.kind !== 'job'), text);
  }
  assert.deepEqual(rows('รับงานถ่ายรูป 5000\nกาแฟ 60').entries.map(row => row.kind), ['job', null], 'coffee among jobs is still coffee');
});

/** An account in memory; saving goes through the app's own confirm. */
async function world(tier: 'free' | 'pro' = 'free') {
  const { confirmProposal } = await import('../backend/src/ai/service');
  const user: any = { user_id: '11111111-1111-4111-8111-111111111111', jobs: [], expenses: [], settings: {}, invoices: [], goals: [], notif_settings: { lineUserId: 'U1' } };
  const held = new Map<string, any>();
  const db: any = { loadAccount: async () => ({ user, versions: {}, absentRecords: [] }), saveProposal: async (item: any) => { held.set(item.id, item); }, claimProposal: async (_: string, id: string) => held.get(id) ?? null,
    finishProposal: async () => undefined, saveEntryBatch: async () => undefined, reminderTier: async () => tier,
    applyChanges: async (_: string, changes: any[]) => { for (const change of changes) if (change.table === 'cashflow_jobs') user.jobs = [...user.jobs, change.data]; return true; } };
  return { user, deps: { db, now: NOW, confirm: (id: string) => confirmProposal(db, user.user_id, id, { channel: 'line' }) as any, saveGroup: async () => undefined, guess: async () => null } };
}
const said = (message: unknown) => [...JSON.stringify(message).matchAll(/"text":"([^"]*)"/g)].map(match => match[1]);

test('LINE: one dated job is one full card, with its photograph, pay day and delivery reminder', async () => {
  const { lineDatedJob } = await import('../backend/src/ai/lineBridge');
  const { user, deps } = await world();
  const answer = (await lineDatedJob(user, 'ถ่ายเมนูคาเฟ่ ให้คาเฟ่ริมคลอง 6,000 ส่ง 8 ม.ค. เครดิต 7 วัน', deps))!;
  assert.equal(answer.messages.length, 1);
  const card = JSON.stringify(answer.messages[0]), words = said(answer.messages[0]);
  for (const word of ['ถ่ายเมนูคาเฟ่', 'คาเฟ่ริมคลอง', '฿6,000', '15 ม.ค. 2570 (เครดิต 7 วัน)', 'ถ่ายภาพ', 'สถานะ', 'กำลังทำ', 'กำหนดส่ง', '8 ม.ค.', 'การรับเงิน', 'ยังไม่รับเงิน', 'เตือนส่งงาน', 'ศ. 8 ม.ค. 09:00 น.', 'แก้ไขเวลา']) assert.ok(words.includes(word), word);
  assert.match(card, /\/line\/job-cover\/[a-z]+-v1\.jpg/, 'the job\'s photograph');
  assert.deepEqual([user.jobs[0].value, user.jobs[0].postDate, user.jobs[0].remindAt, user.jobs[0].remindTime], [6000, '2027-01-08', '2027-01-08', '09:00']);
  assert.match(answer.text, /\[บันทึกแล้ว: เพิ่มงานแล้ว · ถ่ายเมนูคาเฟ่ · คาเฟ่ริมคลอง · job_id=/);
  assert.equal(await lineDatedJob(user, 'รับงานออกแบบโลโก้ 8000', deps), null, 'no sending day: as before');
});

test('LINE: a dated job that could not be saved is said, never saved twice', async () => {
  const { lineDatedJob } = await import('../backend/src/ai/lineBridge');
  const { user, deps } = await world();
  const answer = (await lineDatedJob(user, 'รับงานถ่ายเมนูคาเฟ่ 6,000 ส่ง 8 ม.ค.', { ...deps, confirm: async () => { throw new Error('gone'); } }))!;
  assert.match(answer.text, /ไม่สำเร็จ/);
  assert.equal(user.jobs.length, 0);
});

test('LINE: two or ten jobs in one message are one card; Free keeps five reminders a month, and the card says so', async () => {
  const { lineEntryTurn } = await import('../backend/src/ai/lineBridge');
  const two = await world();
  const small = (await lineEntryTurn(two.user, 'รับงานถ่ายรูปสินค้า 5,000 ส่ง 8 ม.ค.\nตัดต่อคลิปรีวิว 3,000 ส่ง 12 ม.ค.', two.deps as any))!;
  assert.equal(small.messages.length, 1);
  assert.ok(said(small.messages[0]).includes('ส่ง 8 ม.ค. · เตือน 09:00 น.'));
  const names = ['ถ่ายเมนูคาเฟ่', 'ตัดต่อคลิปรีวิว', 'ออกแบบโลโก้', 'เขียนบทความ', 'รูปโปรไฟล์ทีมงาน', 'ถ่ายสินค้าสบู่', 'รีวิวสกินแคร์', 'แปลเอกสาร', 'ไลฟ์เปิดตัว', 'ถ่ายห้องคอนโด'];
  const paste = names.map((name, at) => `${name} ${(at + 2) * 1000} ส่ง ${at + 5} ม.ค.`).join('\n');
  for (const [tier, reminded] of [['free', 5], ['pro', 10]] as const) {
    const ten = await world(tier);
    const answer = (await lineEntryTurn(ten.user, paste, ten.deps as any))!;
    assert.equal(answer.messages.length, 1, 'ten jobs, one card');
    assert.equal(ten.user.jobs.length, 10);
    assert.equal(ten.user.jobs.filter((job: any) => job.remindTime).length, reminded, tier);
    const words = said(answer.messages[0]);
    for (const name of names) assert.ok(words.includes(name), name);
    assert.equal(words.some(word => /^ไม่ได้ตั้งเตือนวันส่ง 5 งาน/.test(word)), tier === 'free');
    assert.ok(JSON.stringify((answer.messages[0] as any).contents).replace(/[^\x00-\x7f]/g, '\\u0000').length < 30_000, 'within LINE\'s size');
  }
});
