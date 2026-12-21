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
  for (const word of ['บันทึกงานแล้ว', 'งานใหม่', 'ตัดต่อวิดีโอ', 'ไม่มีชื่อลูกค้า', '฿700', 'วันรับเงิน', '23 ธ.ค. 2569', 'สถานะงาน', 'กำลังทำ']) assert.ok(words.includes(word), word);
  assert.ok(!words.some(word => /เครดิต 0 วัน/.test(word)));
  assert.match(card.altText, /^เพิ่มงานแล้ว: ตัดต่อวิดีโอ · ไม่มีชื่อลูกค้า · ฿700 · รับเงิน 23 ธ.ค. 2569$/);
  assert.equal(savedAtOnce([card]), true);

  const named = texts(savedMoneyMessage([photo]));
  for (const word of ['ร้านตัวอย่าง', '฿5,000', 'หัก ณ ที่จ่าย', '3% (฿150)', 'รับจริง', '฿4,850', '25 ม.ค. 2570 (เครดิต 30 วัน)', 'กำลังทำ · จะส่ง 26 ธ.ค. 2569']) assert.ok(named.includes(word), word);
  assert.ok(!named.includes('ไม่มีชื่อลูกค้า'));
  // A job paid already is money in (owner, 2026-12-22: "ออกแบบ UI ใหม่"): its pill says so and its amount is signed.
  const paid = texts(savedMoneyMessage([logo]));
  assert.ok(paid.includes('รับเงินเข้าแล้ว') && paid.includes('รับเงินแล้ว') && paid.includes('+฿3,500') && paid.includes('21 ธ.ค. 2569'));
});

test('several saved jobs: one card, each job short like an expense (value · client, then when the money comes)', () => {
  const card = savedMoneyMessage([edit, photo, logo]) as any;
  assert.equal(card.contents.type, 'bubble');
  const words = texts(card);
  assert.equal(card.altText, 'บันทึกแล้ว 3 รายการ');
  // Each job as a record of the many-records card: its pill and client, the name with the amount, when the money comes.
  for (const word of ['บันทึกงานแล้ว', '1. ตัดต่อวิดีโอ', '฿700', 'ไม่มีชื่อลูกค้า', 'รับเงิน 23 ธ.ค. 2569', '2. ถ่ายรูปสินค้า', '฿5,000', 'ร้านตัวอย่าง', '+฿3,500', 'รับเงินแล้ว 21 ธ.ค. 2569', 'รวม 3 รายการ', 'รอรับ ฿5,700']) assert.ok(words.includes(word), word);
  assert.ok(!words.includes('วันรับเงิน'), 'no label rows in the short list');
});

// Owner, 2026-12-22: "รวมตั๋วเตือนส่งงานเข้าการ์ดงานเลย". A new job's delivery reminder is a line of its card with แก้ไขเวลาเตือน
// (the ticket's picker); no ticket under it. Appointments and changed reminders keep their ticket.
test('a new job\'s delivery reminder is inside its card, with แก้ไขเวลา; no ticket of its own', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const remind = (card: any, id: string, at: string) => ({ ...card, status: 'applied', id: `p_${id}`,
    saved: { ...card.saved, ref: `job_id=${id}` }, appointment: { id, jobId: id, title: card.saved.name, date: at, start: '09:00', remindAt: at, remindTime: '09:00', about: 'ส่งงาน' } });
  const answerWith = async (cards: any[]) => (await lineAssistantAnswer({ user_id: 'u1' } as any, 'ตัดต่อวิดีโอ 700 บาท เข้าวันที่ 23', [], {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' }, db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }), rateLimit: async () => undefined, consented: async () => true,
    run: (async () => ({ text: 'บันทึกงานให้แล้วครับ', cards, route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async () => 'Abcdefghijklmnopqrstuv', saveGroup: async () => undefined,
  }))!;

  const one = await answerWith([remind(edit, 'job-edit', '2026-12-23')]);
  const flex = one.messages.filter(message => message.type === 'flex');
  assert.equal(flex.length, 1, 'one card: the job, with its reminder');
  const all = JSON.stringify(flex[0]);
  assert.match(all, /เพิ่มงานแล้ว/);
  assert.match(all, /"text":"เตือนส่งงาน".*"text":"พ\. 23 ธ\.ค\. 09:00 น\."/);
  assert.match(all, /"type":"datetimepicker","label":"แก้ไขเวลาเตือน","data":"jrem:time:job-edit"/);
  assert.doesNotMatch(all, /"size":"xl"/, 'no ticket stub');
  assert.match((flex[0] as any).altText, /เตือนส่งงาน พ\. 23 ธ\.ค\. 09:00 น\./);

  const two = await answerWith([remind(edit, 'job-edit', '2026-12-23'), remind(photo, 'job-photo', '2026-12-26')]);
  const cards = two.messages.filter(message => message.type === 'flex');
  assert.equal(cards.length, 1, 'several jobs: still one card');
  const list = JSON.stringify(cards[0]);
  // In a list, one line in the cream box: "เตือนส่งงาน พ. 23 ธ.ค. 09:00 น.  แก้ไขเวลา", the whole box opening the picker.
  assert.match(list, /jrem:time:job-edit.*"text":"เตือนส่งงาน ".*"text":"พ\. 23 ธ\.ค\. 09:00 น\.".*"text":"  แก้ไขเวลา"/);
  assert.match(list, /jrem:time:job-photo.*"text":"เตือนส่งงาน ".*"text":"ส\. 26 ธ\.ค\. 09:00 น\."/);
  assert.doesNotMatch(list, /ตั้งเตือนแล้ว 2 รายการ/);
});

// Owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ". The line saying it was saved is left out of LINE; what still waits stays.
test('saved at once: LINE sends the card alone, without the line saying it was saved', async () => {
  const { withoutSavedWords, moneySavedText } = await import('../backend/src/ai/autoSave');
  assert.equal(withoutSavedWords(moneySavedText(1, 0)), '');
  assert.equal(withoutSavedWords(moneySavedText(1, 0, 1)), '');
  assert.equal(withoutSavedWords(moneySavedText(3, 0, 2)), '');
  assert.equal(withoutSavedWords(moneySavedText(2, 1)), 'ส่วนรายการอื่นยังรอให้กดยืนยันบนการ์ดครับ');
  assert.equal(withoutSavedWords('บันทึกให้แล้ว 5 รายการครับ\nข้อ 3 บันทึกไม่ได้: ข้อมูลไม่ครบ'), 'ข้อ 3 บันทึกไม่ได้: ข้อมูลไม่ครบ');
  assert.equal(withoutSavedWords('ค่ากาแฟวันนี้ 60 บาทครับ'), 'ค่ากาแฟวันนี้ 60 บาทครับ', 'other words stay');

  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const saved = { ...edit, status: 'applied', id: 'p_one', saved: { ...edit.saved, ref: 'job_id=one' } };
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as any, 'ตัดต่อวิดีโอ 700', [], {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' }, db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }), rateLimit: async () => undefined, consented: async () => true,
    run: (async () => ({ text: moneySavedText(1, 0), cards: [saved], route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async () => 'Abcdefghijklmnopqrstuv', saveGroup: async () => undefined,
  }))!;
  assert.deepEqual(answer.messages.map(message => message.type), ['flex'], 'the card alone');
  assert.match(answer.text, /บันทึกให้แล้วครับ/, 'เลขา\'s history still has what it said');
});
