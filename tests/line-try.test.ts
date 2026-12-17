import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTryWelcomeBack, decodeTry, encodeTry, parseTry, TRY_POSTBACK } from '../backend/src/services/lineTry.js';
import { buildConnectFirst, buildLineHello } from '../backend/src/services/lineLinkCards.js';
import { connectFirstFor, lineEventCommand } from '../backend/src/handlers/line-webhook.js';
import { settingsFor } from '../backend/src/services/lineSignup.js';

// The first minute in LINE (owner, 2026-11-13: "ใช้ง่าย เข้าใจได้รวดเร็ว สะดวก"; 2026-11-15: "ขึ้นข้อความทักหาเขาว่าเราคืออะไร
// ... สอนวิธีการล็อกอิน ... เวลาเขาทักไปไม่ว่าจะเป็นอะไร ... ให้เขาเชื่อมต่อก่อน"): adding the OA brings what Krarok is and how to
// connect; anything sent before connecting brings the connect-first card, and a typed record rides along to be saved at
// sign-up. No AI for people without an account; nothing stored before sign-up.

test('a typed record is read without AI: a name and an amount, money in by its words, a category when it is plain', () => {
  assert.deepEqual(parseTry('ข้าวมันไก่ 50'), { kind: 'expense', name: 'ข้าวมันไก่', amount: 50, category: 'อาหาร/รับรองลูกค้า' });
  assert.deepEqual(parseTry('ค่าเช่ากล้อง 1,200 บาท'), { kind: 'expense', name: 'ค่าเช่ากล้อง', amount: 1200, category: 'ค่าอุปกรณ์/ซอฟต์แวร์' });
  assert.deepEqual(parseTry('งานถ่ายรูป 5000'), { kind: 'income', name: 'งานถ่ายรูป', amount: 5000 });
  assert.deepEqual(parseTry('ได้เงินค่าจ้าง ฿3,500.50'), { kind: 'income', name: 'ได้เงินค่าจ้าง', amount: 3500.5 });
  assert.deepEqual(parseTry('ซื้อของ 99'), { kind: 'expense', name: 'ซื้อของ', amount: 99 });
  for (const text of ['สวัสดี', '50', 'ค่ากาแฟ', 'ค่ากาแฟ 0', 'ข้าว 99999999', '123 456']) assert.equal(parseTry(text), null, text);
});

test('the tried record rides in the link and comes back checked; a changed or made-up one is refused', () => {
  const draft = { kind: 'expense' as const, name: 'ข้าวมันไก่', amount: 50, category: 'อาหาร/รับรองลูกค้า' };
  assert.deepEqual(decodeTry(encodeTry(draft)), draft);
  assert.equal(decodeTry('not-base64-json'), null);
  assert.equal(decodeTry(Buffer.from(JSON.stringify({ k: 'e', n: 'x', a: -5 })).toString('base64url')), null);
  assert.equal(decodeTry(Buffer.from(JSON.stringify({ k: 'e', n: 'x', a: 5, c: 'made up' })).toString('base64url'))?.category, undefined);
  assert.equal(decodeTry('x'.repeat(700)), null);
});

// The greeting (owner, 2026-11-15: "ข้อความทักทายในไลน์มันไม่มีความน่าสนใจแม้แต่นิดเดียวเลย"): a short hello, then cards to
// swipe, each a real example in its own colour and official pose; the first keeps design C (office buildings), the last
// teaches connecting. Every card can start.
test('follow: the welcome card, then the owner\'s picture cards from the design canvas, buttons on the first only', () => {
  process.env.APP_URL = 'https://staging.krarok.com';
  const messages = buildLineHello({ liffId: '2012039027-neCxHo9L', signup: true }) as any[];
  assert.equal(messages.length, 2, 'two messages: LINE takes five in a reply');
  const [welcome, tour] = messages;
  // The welcome card first, in the reference layout: a wide picture, two short paragraphs, one big start button.
  assert.equal(welcome.type, 'flex');
  assert.equal(welcome.contents.size, 'giga');
  assert.equal(welcome.contents.hero.url, 'https://staging.krarok.com/line/tour-v4/welcome-hero.jpg');
  assert.equal(welcome.contents.hero.action.uri, 'https://liff.line.me/2012039027-neCxHo9L?start=1');
  // Owner, 2026-12-05: the picture alone, like a cover; no words under it.
  assert.equal(welcome.contents.body, undefined);
  assert.equal(welcome.contents.footer, undefined, 'no button on the welcome (owner, 2026-12-05)');
  assert.ok(existsSync('frontend/public/line/tour-v4/welcome-hero.jpg'));
  assert.equal(tour.contents.type, 'carousel');
  const cards = tour.contents.contents;
  assert.equal(cards.length, 10, 'the welcome and nine features (a carousel holds up to 12)');
  assert.ok(cards.every((card: any) => card.type === 'bubble' && card.size === 'mega'), 'one width, so the cards line up');
  // Each card is a picture made from real screens (owner, 2026-12-04), served by the app, with its line in LINE text.
  const files = ['welcome-finance', 'record', 'slip', 'documents', 'morning', 'sheet', 'vault', 'wht50', 'report', 'jobs'];
  cards.forEach((card: any, index: number) => {
    assert.equal(card.hero.url, `https://staging.krarok.com/line/tour-v4/${files[index]}.jpg`);
    assert.ok(card.body.contents.some((item: any) => item.type === 'text' && item.text.length > 10));
  });
  for (const file of files) assert.ok(existsSync(`frontend/public/line/tour-v4/${file}.jpg`), file);
  // Every card can start; the first also has มีบัญชีอยู่แล้ว.
  const startUri = 'https://liff.line.me/2012039027-neCxHo9L?start=1';
  // Buttons on the first card only; the other nine are pictures and words (owner, 2026-12-04).
  assert.deepEqual([cards[0].footer.contents[0].action.label, cards[0].footer.contents[0].action.uri], ['เริ่มใช้งานฟรี', startUri]);
  for (const card of cards.slice(1)) assert.equal(card.footer, undefined);
  // One button only (owner, 2026-12-05); มีบัญชีอยู่แล้ว is on the sign-up page.
  assert.equal(cards[0].footer.contents.length, 1);
  assert.ok(!JSON.stringify(tour).includes('try:use:'), 'no ใช้แบบไหน question');
  // Without sign-up in LINE: the website and the 16-character code, in three steps, on a last card.
  const web = buildLineHello({ liffId: 'L', signup: false }) as any[];
  const webCards = web.at(-1).contents.contents;
  const webText = JSON.stringify(webCards.at(-1));
  for (const step of ['เชื่อมต่อบัญชี 3 ขั้นตอน', 'สมัครหรือเข้าสู่ระบบบนเว็บ', 'ไปที่ ตั้งค่า › เชื่อมต่อ LINE', 'ส่งรหัสมาที่แชทนี้']) assert.ok(webText.includes(step), step);
  for (const card of [webCards[0], webCards.at(-1)]) {
    assert.equal(card.footer.contents[0].action.uri, 'https://staging.krarok.com/login');
    assert.ok(!card.footer.contents.some((item: any) => item.action?.label === 'มีบัญชีอยู่แล้ว · เข้าสู่ระบบ'));
  }
});

// Owner, 2026-12-05: a plain message and one เริ่มใช้งาน button instead of a card.
// Owner, 2026-12-05: a plain text, then one เริ่มใช้งาน button on its own, instead of a card.
test('anything before connecting: a text, then one button; a typed record rides along to be saved at sign-up', () => {
  process.env.APP_URL = 'https://staging.krarok.com';
  const plain = buildConnectFirst({ liffId: 'LIFF-1', signup: true }) as any[];
  assert.deepEqual(plain.map(message => message.type), ['text', 'flex']);
  assert.match(plain[0].text, /^ขอให้สมัครใช้งานก่อนนะครับ/);
  assert.ok(!JSON.stringify(plain).includes('เชื่อมต่อ'), 'no "connect" wording');
  assert.deepEqual(plain[1].contents.body.contents.map((button: any) => button.action.label), ['เริ่มใช้งาน']);
  const tried = buildConnectFirst({ liffId: 'LIFF-1', signup: true, tried: { kind: 'expense', name: 'ข้าวมันไก่', amount: 50 }, use: 'personal' }) as any[];
  assert.ok(tried[0].text.includes('ข้าวมันไก่ ฿50 ที่พิมพ์มา จะบันทึกให้ทันทีเมื่อสมัครเสร็จ'));
  const uri = new URL(tried[1].contents.body.contents[0].action.uri);
  assert.equal(uri.origin + uri.pathname, 'https://liff.line.me/LIFF-1');
  assert.equal(uri.searchParams.get('start'), '1');
  assert.equal(uri.searchParams.get('use'), 'personal');
  assert.deepEqual(decodeTry(uri.searchParams.get('keep')), { kind: 'expense', name: 'ข้าวมันไก่', amount: 50 });
  // Without sign-up in LINE, nothing rides along: the website.
  const web = buildConnectFirst({ liffId: 'LIFF-1', signup: false, tried: { kind: 'expense', name: 'ข้าวมันไก่', amount: 50 } }) as any[];
  assert.ok(!JSON.stringify(web).includes('ที่พิมพ์มา'));
  assert.equal(web[1].contents.body.contents[0].action.uri, 'https://staging.krarok.com/login');
  // The webhook's own choice: words, an old ใช้แบบไหน tap, a sticker (no words) all get it.
  process.env.LINE_SIGNUP = 'enabled'; process.env.LIFF_ID = 'LIFF-1';
  try {
    assert.ok(JSON.stringify(connectFirstFor('ข้าวมันไก่ 50')).includes('ข้าวมันไก่ ฿50'));
    assert.equal(new URL((connectFirstFor('try:use:company') as any)[1].contents.body.contents[0].action.uri).searchParams.get('use'), 'company');
    assert.ok(JSON.stringify(connectFirstFor('สวัสดี')).includes('ขอให้สมัครใช้งานก่อนนะครับ'));
    assert.ok(JSON.stringify(connectFirstFor(null)).includes('ขอให้สมัครใช้งานก่อนนะครับ'));
  } finally { delete process.env.LINE_SIGNUP; delete process.env.LIFF_ID; }
  for (const data of ['try:use:personal', 'try:use:company']) {
    assert.ok(TRY_POSTBACK.test(data));
    assert.equal(lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data } }), data);
  }
});

test('after signing up: the tried record saved, then one message asking for a job they took, no sheet or old-records talk', () => {
  const [saved, next] = buildTryWelcomeBack({ kind: 'expense', name: 'ข้าวมันไก่', amount: 50 }, 'ปาร์ค') as any[];
  assert.ok(JSON.stringify(saved).includes('บันทึกแล้ว'));
  assert.match(next.text, /^เรียบร้อยครับ/);
  const [only, ...rest] = buildTryWelcomeBack(null, 'ปาร์ค') as any[];
  assert.equal(rest.length, 0, 'one message');
  assert.match(only.text, /^ยินดีต้อนรับครับ คุณปาร์ค/);
  // Owner, 2026-12-17: "ข้อความแรกหลังเข้าแชทให้ชวนผู้ใช้ลองพิมพ์งานที่รับมาสักงาน เช่น ตัดต่อคลิป 2,000 ส่งศุกร์".
  assert.match(only.text, /ลองพิมพ์งานที่รับมาสักงาน/);
  assert.match(only.text, /“ตัดต่อคลิป 2,000 ส่งศุกร์”/);
  assert.match(only.text, /ตั้งเตือนวันส่งงานให้ทันที/);
  for (const message of [only, next]) {
    assert.equal(message.quickReply, undefined, 'nothing else to tap');
    assert.doesNotMatch(message.text, /ชีต|Sheets|Excel|ข้อมูลเก่า/);
  }
});

test('the use picked is kept with the welcome answers and chooses the app menu until a work type is known', () => {
  const personal = settingsFor({ use: 'personal', skippedAtStep: 2 }, new Date('2026-11-13T05:00:00Z'));
  assert.equal(personal.onboarding?.use, 'personal');
  assert.equal(personal.onboarding?.status, 'SKIPPED');
  assert.equal(personal.userPersona, 'employee');
  assert.equal(settingsFor({ use: 'company', skippedAtStep: 2 }, new Date()).userPersona, 'freelance');
  assert.equal(settingsFor({ use: 'personal', workType: 'student' }, new Date()).userPersona, 'university');
});

test('signing up sends only the welcome: no start-steps card, no sheet card, no Excel message', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../backend/src/handlers/line-signup.ts', import.meta.url), 'utf8');
  const welcome = source.slice(source.indexOf('async function sendWelcome('), source.indexOf('const defaults = ('));
  assert.match(welcome, /buildTryWelcomeBack\(first \?\? null, name \?\? null\)/);
  assert.doesNotMatch(welcome, /lineStartSteps|buildLineConnectSheet|Excel/);
});
