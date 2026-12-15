import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { GoogleRecord } from '../shared/googleSheets';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-11 (a LINE chat where "ตารางใช้จ่าย" got only the summary): "ขอตารางค่าใช้จ่าย ... ส่ง Google Sheet ที่เป็นไฟล์
// ของเขา ... ถ้าเขาสร้างอ่ะนะ". Asked for a table, the answer keeps its summary and adds the person's own sheet, or the way
// to make one; other questions are answered as before.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const USER = '11111111-1111-4111-8111-111111111111';
const FILE = '1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-xy';
const flat = (value: unknown) => JSON.stringify(value);
const record = (extra: Partial<GoogleRecord> = {}): GoogleRecord => ({ email: 'member.example@gmail.com', enc: 'x', at: '2026-12-01T00:00:00Z',
  file: { id: FILE, name: 'ชีตบัญชี_ตัวอย่าง', url: `https://docs.google.com/spreadsheets/d/${FILE}/edit` }, ...extra });

test('a table or a sheet asked for in Thai or English; a question about an amount is not', async () => {
  const { asksForTable } = await import('../backend/src/services/lineSheetCard');
  for (const text of ['ตารางใช้จ่าย', 'ขอตารางค่าใช้จ่ายหน่อย', 'ส่งชีตให้หน่อย', 'ขอไฟล์ excel', 'google sheet ของผม', 'เปิดสเปรดชีต'])
    assert.ok(asksForTable(text), text);
  for (const text of ['เดือนนี้จ่ายไปเท่าไหร่', 'ค่ากาแฟ 60', 'สรุปรายจ่ายเดือนนี้', 'sheetal']) assert.ok(!asksForTable(text), text);
  // A schedule is the calendar, not a sheet (owner, 2026-12-15).
  for (const text of ['แล้วตารางนัดประชุมอ่ะ', 'ตารางงานพรุ่งนี้มีอะไร', 'ขอดูตารางเวลาหน่อย', 'ตารางสอนวันเสาร์']) assert.ok(!asksForTable(text), text);
  assert.ok(asksForTable('ตารางนัดเยอะ ขอตารางค่าใช้จ่ายด้วย'));
});

test('the person\'s own sheet opens outside LINE, with the Google account half hidden; no sheet yet offers to make one', async () => {
  const { lineSheetCard, maskEmail } = await import('../backend/src/services/lineSheetCard');
  const own = flat(lineSheetCard(record({ map: { fileId: FILE, at: '2026-12-01T00:00:00Z', tabs: [] } })));
  assert.match(own, /เปิด Google Sheet/);
  assert.ok(own.includes(`https://docs.google.com/spreadsheets/d/${FILE}/edit?openExternalBrowser=1`));
  assert.match(own, /me\*\*\*@gmail\.com/);
  assert.ok(!own.includes('member.example@'), 'never the whole address');
  assert.match(own, /จะลงในชีตนี้ด้วย/, 'a mapped sheet says records go into it');
  assert.doesNotMatch(flat(lineSheetCard(record())), /จะลงในชีตนี้ด้วย/, 'an unmapped one does not promise it');
  const none = flat(lineSheetCard(null));
  assert.match(none, /สร้าง Google Sheet/);
  assert.ok(none.includes('https://krarok.example/connect-sheets?openExternalBrowser=1'));
  assert.match(flat(lineSheetCard(record({ file: null }))), /ยังไม่ได้เลือกชีต/);
  assert.equal(lineSheetCard(record({ file: { id: 'bad id!', name: 'x', url: 'https://evil.example' } })), null);
  // The Google Sheets logo beside the file's name (owner, 2026-12-11: "เอาให้ใส่โลโก้ กูเกิ้ลชีตเลย"), from the site itself.
  for (const card of [own, none]) assert.ok(card.includes('"url":"https://krarok.example/brand/partners/google-sheets.png"'), 'the logo is on the card');
  assert.match(own, /"text":"ชีตบัญชี_ตัวอย่าง"[^}]*"weight":"bold"/);
  assert.equal((own.match(/ชีตบัญชี_ตัวอย่าง/g) ?? []).length, 2, 'the name once on the card (and once in the alt text)');
  assert.match(none, /"text":"ยังไม่ได้เชื่อม"/);
  assert.equal(maskEmail('a@b.com'), 'a***@b.com');
  assert.equal(maskEmail('nope'), '');
});

test('lineAssistantAnswer adds the card under the summary only when a table was asked for, and never fails the answer', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const reads: string[] = [];
  const deps = {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' },
    db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }),
    rateLimit: async () => undefined,
    consented: async () => true,
    run: (async () => ({ text: 'เดือนนี้จ่ายไป ฿360 ครับ\n• ข้าว ฿160 · 11 ธ.ค.\n• ค่าเดินทาง ฿200 · 10 ธ.ค.', cards: [], route: 'chat', tokens: 2, tokensLeft: 900, trialLeft: null })) as never,
    loadGoogle: async (id: string) => { reads.push(id); return record(); },
  };
  const table = await lineAssistantAnswer({ user_id: USER } as UserRow, 'ตารางใช้จ่าย', [], deps);
  assert.ok(table);
  assert.deepEqual(reads, [USER]);
  assert.match(flat(table.messages.at(-2)), /รายจ่าย/, 'the summary stays');
  assert.match(flat(table.messages.at(-1)), /เปิด Google Sheet/);
  const plain = await lineAssistantAnswer({ user_id: USER } as UserRow, 'เดือนนี้จ่ายไปเท่าไหร่', [], deps);
  assert.equal(reads.length, 1, 'no table asked: the connection is not read');
  assert.doesNotMatch(flat(plain!.messages), /Google Sheet/);
  const down = await lineAssistantAnswer({ user_id: USER } as UserRow, 'ขอตารางรายจ่าย', [], { ...deps, loadGoogle: async () => { throw new Error('db down'); } });
  assert.doesNotMatch(flat(down!.messages), /Google Sheet/);
  assert.match(flat(down!.messages), /รายจ่าย/);
});
