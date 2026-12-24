import { PAID_COLOR, SENT_COLOR } from '../backend/src/services/lineJobNow.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// LINE cards are formal statements (owner, 2026-10-22: "clean ... ทางการ"), livelier since 2026-11-14 after the competitor's cards:
// the brand symbol and name, the kind of card as a picture in the CI typeface, a status pill, the official mascot standing
// large on the right, all in the warm CI family (deep headers for documents and notices, pastel for money in and out),
// flat (no gradients), every main button CI orange (lineTone.ts).
process.env.APP_URL = 'https://cards.example.com';
const { lineCard, lineValueRow, LINE_CARD_COLORS, LINE_CARD_THEMES } = await import('../backend/src/services/lineCards.js');
const { buildOverdueCard, findJobsNeedingAttention } = await import('../backend/src/services/lineReminders.js');
const A = await import('../backend/src/services/lineAssistant.js');

const now = new Date('2026-10-22T01:00:00Z');
const cards = {
  overdue: buildOverdueCard(findJobsNeedingAttention([
    { id: 'a', name: 'งาน A', client: 'ลูกค้า A', status: 'pending', pending: 4500, payDate: '2026-10-19' },
    { id: 'b', name: 'งาน B', client: 'ลูกค้า B', status: 'pending', pending: 9700, payDate: '2026-10-20' },
  ], new Date('2026-10-22T01:00:00Z')), { now: new Date('2026-10-22T01:00:00Z') }),
  jobEdited: A.buildJobEditedMessage({ id: 'j', name: 'งาน', client: 'ลูกค้า', value: 10000, status: 'pending', pending: 10000 }),
  goal: A.buildGoalCreatedMessage({ name: 'เงินสำรอง', target: 60000 }),
};
// Finished records (owner 2026-12-22: "ออกแบบ UI ใหม่", services/lineSavedCard.ts).
const slips = {
  jobSaved: A.buildJobSavedMessage({ id: 'j', name: 'งาน', client: 'ลูกค้า', value: 10000, received: 9700, status: 'done', whtRate: 3, whtAmount: 300 }, 1000),
};
const savedExpense = A.buildExpenseSavedMessage({ id: 'e', name: 'ค่าโฮสติ้ง', category: 'ค่าบริการ', amount: 850, date: '2026-10-22', note: '' }, 900);
const palette = new Set(Object.values(LINE_CARD_COLORS).map(c => c.toUpperCase()));
palette.add('#D6D3D1'); // the outline of secondary reminder buttons
for (const theme of Object.values(LINE_CARD_THEMES)) for (const c of Object.values(theme)) palette.add(c.toUpperCase());
const themeColours = new Set<string>(Object.values(LINE_CARD_THEMES).map(t => t.center));

for (const [name, card] of Object.entries(cards)) {
  // Every card's header is short (owner, 2026-12-07: "ปรับการ์ดทุกการ์ด ... เอาการ์ดอันเล็กๆ"): the kind in words, and since 2026-12-23
  // ("มีรูปภาพ ... การ์ดทุกการ์ด") one small picture of what the card is, the official squirrel in it (lineScenes.ts).
  test(`${name}: a short flat CI header, the kind in words and one picture of what it is, palette colours only, no gradient`, () => {
    const json = JSON.stringify(card);
    const header = (card as any).contents.header;
    const pastel = header.backgroundColor === LINE_CARD_THEMES.expense.center || header.backgroundColor === LINE_CARD_THEMES.positive.center;
    const words = JSON.stringify(header).match(/"type":"text","text":"[^"]+","size":"md","weight":"bold","color":"(#[0-9A-F]{6})"/i);
    assert.equal(words?.[1], pastel ? LINE_CARD_COLORS.text : '#FFFFFF', 'the kind in words, readable on its header');
    assert.equal(json.match(/\/line\/scene\/(?!edge)[a-zA-Z0-9]+-v\d+\.png/g)?.length, 1, 'one picture');
    assert.ok(!json.includes('mascot-v6-') && !JSON.stringify(header).includes('/line/titles-v1/'), 'no second mascot, no title picture');
    assert.ok(themeColours.has(header.backgroundColor), 'the header uses one of the CI themes');
    assert.ok(!json.includes('linearGradient'), 'no gradient anywhere on the card');
    // Plain colours must come from the palette; translucent white/black (8-digit) only lights the band.
    const colours = [...json.matchAll(/"(?:color|backgroundColor|borderColor|separatorColor|startColor|centerColor|endColor)":"(#[0-9A-Fa-f]{6})"/g)].map(m => m[1]);
    assert.ok(colours.length > 0);
    for (const colour of colours) assert.ok(palette.has(colour.toUpperCase()), `${colour} is outside the palette`);
  });
}

test('statement rows keep label and value on one line unless the text is very long', () => {
  assert.equal(lineValueRow('ลูกค้า', 'ลูกค้าตัวอย่าง B', { bold: false }).layout, 'horizontal');
  assert.equal(lineValueRow('ยอด', '฿ 9,700').layout, 'horizontal');
  assert.equal(lineValueRow('หมายเหตุ', 'ข้อความยาวมากสำหรับอธิบายรายละเอียดของงานนี้ที่เกินสี่สิบตัวอักษร').layout, 'vertical');
});

test('an unknown category colour falls back to the text colour', () => {
  const card = lineCard({ title: 'ทดสอบ', altText: 'ทดสอบ', body: [], metric: { label: 'ยอด', value: '฿ 1', color: '#7C3AED' } });
  assert.ok(!JSON.stringify(card).includes('#7C3AED'));
});

// Owner, 2026-12-22, after the plain slips: "การ์ดในการเพิ่มงานกูอยากให้มันดูมีสีสันมากกว่านี้หน่อย…ถ้ารายจ่าย 1 รายการก็ไม่ค่อยมีสีสัน
// เหมือนกัน กูอยากให้ออกแบบ UI ใหม่ให้หน่อย". A saved record wears its kind's picture head (the CI band, a prop and the official
// squirrel), like the card of many records he likes, then its kind pill and its amount large in its colour.
const SAVED_FILLS = ['#FBEDE6', '#FBEAE8', '#E7F2EB', '#FFF4EC', '#A8A29E', // the pills and the reminder box (services/lineSavedCard.ts)
  ...SENT_COLOR, ...PAID_COLOR]; // the board's own colours of งานส่งแล้ว and รับเงินแล้ว (services/lineJobNow.ts, owner 2026-12-24)
test('saved records wear their kind\'s head: money in green, money out red, palette colours only, the main button CI', () => {
  const allowed = new Set([...palette, ...SAVED_FILLS]);
  const head = (card: any) => card.contents.hero;
  for (const [name, card] of Object.entries({ ...slips, savedExpense })) {
    const json = JSON.stringify(card);
    assert.equal(head(card).type, 'image', `${name}: a picture head`);
    assert.equal(head(card).aspectRatio, '900:336');
    assert.ok(!json.includes('linearGradient'));
    const colours = [...json.matchAll(/"(?:color|backgroundColor)":"(#[0-9A-Fa-f]{6})"/g)].map(m => m[1]);
    for (const colour of colours) assert.ok(allowed.has(colour.toUpperCase()), `${name}: ${colour} is outside the palette`);
    assert.match(json, /คงเหลือเดือนนี้/);
    const buttons = (card as any).contents.footer.contents;
    assert.equal(buttons.filter((button: any) => button.style === 'primary').length, 1, `${name}: one main button`);
    assert.equal(buttons.find((button: any) => button.style === 'primary').color, LINE_CARD_COLORS.accent);
  }
  // A job paid already is money in: the money-in head, the green amount, the job by name and client.
  assert.match(head(slips.jobSaved).url, /\/line\/saved-card\/income-v1\.png$/);
  const job = JSON.stringify(slips.jobSaved);
  assert.match(job, /"text":"รับเงินแล้ว"/);
  assert.match(job, new RegExp(`"text":"\\+฿9,700","size":"[^"]+","weight":"bold","color":"${LINE_CARD_COLORS.positive}"`));
  assert.match(job, /"text":"งาน".*"text":"ลูกค้า"/);
  assert.match(job, /jobs%3Fjob%3Dj|jobs\?job=j/, 'แก้ไขงาน opens the job');
});

test('a saved expense: its own head, the category beside its pill, what was paid in red, then ดูใบรับรองแทนใบเสร็จ and แก้ไข', () => {
  const json = JSON.stringify(savedExpense);
  assert.match((savedExpense as any).contents.hero.url, /\/line\/saved-card\/expense-v1\.png$/);
  assert.match(json, /"text":"รายจ่าย".*"text":"ค่าบริการ"/);
  assert.match(json, new RegExp(`"text":"−฿850","size":"[^"]+","weight":"bold","color":"${LINE_CARD_COLORS.negative}"`));
  for (const words of ['ค่าโฮสติ้ง', 'วันที่จ่าย', '22 ต.ค. 2569', 'คงเหลือเดือนนี้']) assert.ok(json.includes(`"text":"${words}"`), words);
  assert.match(json, /"label":"ดูใบรับรองแทนใบเสร็จ".*"label":"แก้ไข"/);
});

test('each document reads apart: quotation CI orange, invoice rust, receipt espresso, each with its own title picture', async () => {
  const D = await import('../backend/src/services/lineDocumentDraft.js');
  const card = (text: string) => (D.buildDocumentDraftCard(D.newDocumentDraft(D.parseLineDocumentCreate(text)!), { name: 'สตูดิโอ' }) as any).contents;
  const quote = card('ขอใบเสนอราคา คุณบี ตัดต่อ 5000');
  const invoice = card('ออกใบแจ้งหนี้ คุณบี ตัดต่อ 5000');
  const receipt = card('ออกใบเสร็จ คุณบี ตัดต่อ 5000 โอนแล้ว');
  assert.deepEqual([quote, invoice, receipt].map(c => c.header.backgroundColor),
    [LINE_CARD_THEMES.brand.center, LINE_CARD_THEMES.alert.center, LINE_CARD_THEMES.espresso.center]);
  for (const [c, key] of [[quote, 'quotation'], [invoice, 'invoice'], [receipt, 'receipt']] as const) {
    assert.match(JSON.stringify(c.header), new RegExp(`"text":"${({ quotation: 'ใบเสนอราคา', invoice: 'ใบแจ้งหนี้', receipt: 'ใบเสร็จรับเงิน' } as const)[key]}"`));
    assert.match(JSON.stringify(c.header), /"text":"แบบร่าง"/);
  }
});

test('without picture addresses the kind is written in words instead', async () => {
  const saved = process.env.APP_URL;
  delete process.env.APP_URL;
  try {
    const card = lineCard({ title: 'บันทึกรายจ่ายแล้ว', altText: 'x', character: 'spent', body: [] }) as any;
    assert.match(JSON.stringify(card.contents.header), /"text":"รายจ่าย"/);
  } finally { process.env.APP_URL = saved; }
});

