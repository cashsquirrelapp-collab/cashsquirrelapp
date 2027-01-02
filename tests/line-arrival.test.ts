import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountForLine, addHelloPictures, arriveInLine, beginWords, followMessages, forgetNotice, lineAccountName, noticeShown, type ArrivalDeps } from '../backend/src/services/lineArrival.js';
import { BEGIN_WORDS_MAX, buildLineNotice } from '../backend/src/services/lineLinkCards.js';
import { helloPictures, LINE_HELLO } from '../backend/src/services/lineHello.js';
import { LINE_READY_TEXT } from '../backend/src/services/lineTry.js';
import { ASK_NAME_TEXT, givenName, isGreeting, metText, USE_LINE_NAME } from '../backend/src/services/lineName.js';
import { linkCodeWhileLinked, LINK_NOW, openBegin, type LineEvent } from '../backend/src/handlers/line-webhook.js';

// Adding the LINE account and using it at once (owner, 2026-12-23: "มีข้อความไลน์ขึ้นยินดีต้อนรับแล้วก็มีกฎเงื่อนไข ... ไม่ต้องให้เขา
// บันทึกอะไรทั้งนั้น ... ไม่ต้องกรอกสามารถใช้งานได้เลย"). Synthetic people only.

const U = `U${'a'.repeat(32)}`;
process.env.APP_URL = 'https://cards.example.com';
process.env.LINE_SIGNUP = 'enabled';
process.env.LIFF_ID = 'LIFF-1';
process.env.SESSION_SECRET ??= 'test-only-session-secret-0123456789abcdef';

function line(over: Partial<ArrivalDeps> = {}) {
  const marks = new Set<string>();
  const state = { account: null as string | null, opened: [] as string[], renamed: [] as string[], settled: 0, waits: 0 };
  const deps: ArrivalDeps = {
    linked: async () => state.account,
    claim: async key => { if (marks.has(key)) return false; marks.add(key); return true; },
    has: async key => marks.has(key),
    forget: async keys => { for (const key of keys) marks.delete(key); },
    wait: async () => { state.waits += 1; await new Promise(resolve => { setTimeout(resolve, 1); }); },
    limit: async () => undefined,
    name: async () => 'มายด์',
    open: async (_line, name) => { state.opened.push(name); await new Promise(resolve => { setTimeout(resolve, 3); }); state.account = 'u-1'; return { userId: 'u-1', created: true }; },
    rename: async (_user, name) => { state.renamed.push(name); },
    settled: async () => { state.settled += 1; },
    ...over,
  };
  return { deps, state, marks };
}
const json = (value: unknown) => JSON.stringify(value);
const buttons = (card: any) => (card.contents.footer?.contents ?? []) as any[];

test('the welcome: the big picture, the short terms, one button to the name page and nothing to record', () => {
  const card = buildLineNotice({ liffId: 'LIFF-1' }) as any;
  assert.equal(card.contents.type, 'bubble');
  assert.match(card.altText, /ยินดีต้อนรับครับ/);
  // The picture says the welcome; the words are not said twice.
  assert.equal(card.contents.hero.url, `https://cards.example.com/line/${LINE_HELLO}/welcome.jpg`);
  assert.doesNotMatch(json(card.contents.body), /ยินดีต้อนรับ/);
  assert.match(json(card), /ตั้งชื่อให้เลขาเรียก แล้วใช้งานในแชทนี้ได้เลย/);
  // First that LINE is Pro's and the website free (owner, 2027-01-03), then the protections, then what starting to chat means.
  const lines = card.contents.body.contents[1].contents.map((row: any) => row.contents[1].text);
  assert.match(lines[0], /LINE เป็นฟังก์ชันของแพ็กเกจ Pro ส่วนบนเว็บใช้งานได้ฟรี สมาชิกใหม่ใช้ Pro ได้ฟรี 7 วัน/);
  assert.match(lines[1], /ใช้เพื่อตอบคุณเท่านั้น ไม่ถูกนำไปฝึก AI/);
  assert.match(lines[3], /เมื่อเริ่มใช้งานหรือเริ่มคุย .*ยอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว/);
  assert.ok(json(card).includes('https://cards.example.com/terms.html') && json(card).includes('https://cards.example.com/privacy.html'));
  assert.doesNotMatch(json(card), /ลองพิมพ์|ลองบันทึก|Plus|฿|นอกประเทศ/);
  assert.deepEqual(card.contents.footer.contents.map((item: any) => [item.type, item.action.label, item.action.uri]), [
    ['button', 'ตั้งชื่อและเริ่มใช้งาน', 'https://liff.line.me/LIFF-1?start=1'], ['text', 'มีบัญชีบนเว็บอยู่แล้ว', 'https://liff.line.me/LIFF-1?start=1&link=1']]);
  // Without the LINE page there is nothing to press: the name is asked in the chat.
  assert.equal((buildLineNotice({}) as any).contents.footer, undefined);
  assert.ok(!/\p{Extended_Pictographic}/u.test(json(card)));
  // Someone with an account who added LINE again: their data is still there, no button, and no empty footer (LINE refuses one).
  const again = buildLineNotice({ liffId: 'LIFF-1', linked: true }) as any;
  assert.match(json(again), /ยังอยู่ครบ/);
  assert.equal(again.contents.footer, undefined);
  assert.doesNotMatch(json(again), /เปิดบัญชีให้/);
});

test('LINE added again by someone with an account: their card, then the four pictures to swipe', () => {
  // Owner, 2026-12-27: "เวลากูแอดไปแล้ว ... ขึ้นแค่ยินดีต้อนรับ แล้วรูปภาพที่เลื่อนไปทางซ้ายได้หายไปหมด". They have no name left to give, which is what brings the
  // pictures to a new friend.
  const [card, pictures, ...more] = followMessages(true) as any[];
  assert.match(json(card), /ยังอยู่ครบ/);
  assert.equal(pictures.contents.type, 'carousel');
  assert.deepEqual(pictures.contents.contents.map((bubble: any) => bubble.hero.url.split('/').pop()), ['say.jpg', 'board.jpg', 'remind.jpg', 'papers.jpg']);
  assert.equal(more.length, 0);
  // A new friend gets the card alone; the pictures come with the name.
  assert.deepEqual(followMessages(false), [buildLineNotice({ liffId: 'LIFF-1' })]);
});

test('a new friend: the card, then the first message makes the account and is answered like any other', async () => {
  const { deps, state } = line();
  await noticeShown(U, deps);
  assert.equal(await arriveInLine(U, { words: 'ข้าวมันไก่ 50' }, deps), null, 'null: go on and answer this message');
  assert.deepEqual(state.opened, ['มายด์']);
  assert.equal(state.settled, 1, 'no start-steps card later');
});

test('a sticker after the card is answered with the name question and makes no account; a picture makes one and is read', async () => {
  const { deps, state } = line();
  await noticeShown(U, deps);
  const [asked] = await arriveInLine(U, { words: null }, deps) as any[];
  assert.equal(asked.text, ASK_NAME_TEXT);
  assert.deepEqual(asked.quickReply.items.map((item: any) => item.action.text), [USE_LINE_NAME]);
  assert.equal(state.opened.length, 0);
  assert.equal(await arriveInLine(U, { words: null, file: true }, deps), null);
  assert.equal(state.opened.length, 1);
});

test('the one thing asked is the name, first: it is kept and greeted, and holds nobody', async () => {
  const named = line();
  await noticeShown(U, named.deps);
  assert.deepEqual(await arriveInLine(U, { words: 'เรียกว่าบอสครับ' }, named.deps), [{ type: 'text', text: metText('บอส') }, ...helloPictures()]);
  assert.deepEqual([named.state.opened, named.state.renamed, named.state.settled], [['บอส'], ['บอส'], 1], 'the name given, not the one LINE shows');
  // One tap for the name LINE already shows.
  const tapped = line();
  await noticeShown(U, tapped.deps);
  assert.deepEqual(await arriveInLine(U, { words: USE_LINE_NAME }, tapped.deps), [{ type: 'text', text: metText('มายด์') }, ...helloPictures()]);
  assert.deepEqual(tapped.state.opened, ['มายด์']);
  // A hello is met with the question once; the next one is answered.
  const hello = line();
  await noticeShown(U, hello.deps);
  assert.match(json(await arriveInLine(U, { words: 'สวัสดีครับ' }, hello.deps)), /สวัสดีครับ ให้เลขาเรียกคุณว่าอะไรดีครับ/);
  assert.equal(hello.state.opened.length, 0);
  assert.equal(await arriveInLine(U, { words: 'สวัสดี' }, hello.deps), null);
  assert.equal(hello.state.opened.length, 1);
  // A name and a record sent at the same moment: one account, and it carries the name whichever came first.
  const both = line();
  await noticeShown(U, both.deps);
  await Promise.all([arriveInLine(U, { words: 'ข้าวมันไก่ 50' }, both.deps), arriveInLine(U, { words: 'บอส' }, both.deps)]);
  assert.deepEqual([both.state.opened.length, both.state.renamed], [1, ['บอส']]);
  // ใช้งานเลย with nothing to answer yet asks the name too.
  const old = line();
  const [card] = await arriveInLine(U, { words: null }, old.deps) as any[];
  assert.equal(buttons(card)[0].action.data, 'begin:');
  assert.match(json(await arriveInLine(U, { words: beginWords('begin:'), agreed: true }, old.deps)), /ให้เลขาเรียกคุณว่าอะไรดีครับ/);
  assert.deepEqual(await arriveInLine(U, { words: 'มะลิ' }, old.deps), [{ type: 'text', text: metText('มะลิ') }, ...helloPictures()]);
});

test('what เลขา does, in four pictures under the greeting: one row, one size, each with a line of its own and its file there', () => {
  const [row, ...more] = helloPictures() as any[];
  assert.equal(more.length, 0);
  assert.equal(row.contents.type, 'carousel');
  const cards = row.contents.contents;
  assert.equal(cards.length, 4);
  assert.deepEqual([...new Set(cards.map((card: any) => `${card.size} ${card.hero.aspectRatio}`))], ['mega 360:440'], 'LINE draws a row at one height');
  assert.equal(new Set(cards.map((card: any) => card.body.contents[0].text)).size, 4);
  for (const card of cards) assert.equal(readFileSync(`frontend/public${new URL(card.hero.url).pathname}`).subarray(0, 2).toString('hex'), 'ffd8', 'a real JPEG, the only kind beside PNG that LINE shows');
  // Nothing to record first, no plan sold, and only what LINE does: a voice message is not read.
  assert.doesNotMatch(json(row), /ลองพิมพ์|ลองบันทึก|Pro|แพ็กเกจ|พูด|เสียง/);
  assert.ok(Buffer.byteLength(json(row)) < 28_000);
});

test('someone who skips the name and presses the menu first gets the four pictures too, once, above the answer', async () => {
  const { deps } = line();
  await noticeShown(U, deps);
  assert.equal(await arriveInLine(U, { words: 'ตั้งแจ้งเตือน' }, deps), null);
  const quickReply = { items: [] } as any;
  const kept = async () => undefined;
  const answer = Object.assign([{ type: 'text' as const, text: 'จะให้เลขาเตือนเรื่องอะไร', quickReply }], { after: kept });
  // Nothing to send: the pictures wait for the message that is answered (30 slips sent together answer with one card).
  await addHelloPictures(U, [], deps);
  await addHelloPictures(U, answer, deps);
  assert.deepEqual([...answer], [...helloPictures(), { type: 'text', text: 'จะให้เลขาเตือนเรื่องอะไร', quickReply }], 'the answer stays last, with its quick replies');
  assert.equal(answer.after, kept, 'the work after the answer is still there');
  const next = [{ type: 'text' as const, text: 'รับทราบครับ' }];
  await addHelloPictures(U, next, deps);
  assert.equal(next.length, 1, 'once only');
  // LINE takes five messages: a full answer goes alone. A failing mark never costs the person the answer.
  const full = Array.from({ length: 5 }, () => ({ type: 'text' as const, text: 'ก' }));
  await addHelloPictures(U, full, line().deps);
  assert.equal(full.length, 5);
  const alone = [{ type: 'text' as const, text: 'ก' }];
  await addHelloPictures(U, alone, { claim: async () => { throw new Error('down'); } });
  assert.equal(alone.length, 1);
  // The webhook adds them only to the answer of the message that made the account.
  const source = readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  assert.match(source, /if \(firstAnswer\) await addHelloPictures\(lineUserId, messages\)/);
  assert.ok(source.indexOf('firstAnswer = true;') > source.indexOf('await arriveInLine(lineUserId, { words: event.type'));
});

test('a name is read from the answer; a record, a request or a question never is', () => {
  const names: [string, string][] = [['มายด์', 'มายด์'], ['ปาร์ค', 'ปาร์ค'], ['บอสครับ', 'บอส'], ['ผมชื่อต้น', 'ต้น'], ['ชื่อเล่น แก้มค่ะ', 'แก้ม'], ['แก้ว', 'แก้ว'], ['ใบเตย', 'ใบเตย'],
    ['ขอบฟ้า', 'ขอบฟ้า'], ['เดือน', 'เดือน'], ['มีน', 'มีน'], ['ชนะ', 'ชนะ'], ['ไหม', 'ไหม'], ['คุณมะลิ', 'มะลิ'], ['คุณากร', 'คุณากร'], ['พี่หนึ่ง', 'พี่หนึ่ง'], ['เรียก บอส ก็ได้ครับ', 'บอส'], ['เรียกว่ามิ้นท์ก็ได้', 'มิ้นท์'],
    ['สวัสดีครับ ผมชื่อเอก', 'เอก'], ['สวัสดีค่ะ มายด์', 'มายด์'], ['Mild', 'Mild'], ['call me Boss', 'Boss'], ["I'm Jane", 'Jane'], ['Anna Lee', 'Anna Lee'], ['วันเพ็ญ', 'วันเพ็ญ']];
  for (const [words, name] of names) assert.equal(givenName(words), name, words);
  for (const words of ['ข้าวมันไก่ 50', 'กาแฟ60', 'สรุปเดือนนี้', 'สรุปเดือนนี้ให้หน่อย', 'ตั้งแจ้งเตือน', 'ดูแพ็กเกจ', 'รอรับเงิน', 'เมนู', 'ติดต่อซัพพอร์ต', 'ขอใบเสนอราคา คุณเอ', 'ใบแจ้งหนี้', 'บันทึกงาน', 'มีงานถ่ายภาพ',
    'แก้ไขงาน', 'ใช้ยังไง', 'ทำอะไรได้บ้าง', 'ราคาเท่าไหร่', 'คุณเป็นใคร', 'ฟรีไหม', 'จดรายจ่ายให้หน่อย', 'วันนี้มีอะไรบ้าง', 'เรียกเก็บเงินลูกค้า', 'พรุ่งนี้ถ่ายงานลูกค้า', 'https://example.com', 'สวัสดี', 'ครับ', '👍', 'ก', USE_LINE_NAME,
    'รับถ่ายรูปงานแต่งที่เชียงใหม่เดือนหน้า']) assert.equal(givenName(words), null, words);
  for (const words of ['สวัสดี', 'สวัสดีครับ', 'ดีค่ะ', 'หวัดดี', 'Hello', 'hi!', 'ทดสอบ']) assert.ok(isGreeting(words), words);
  for (const words of ['Hima', 'ดีไซน์โลโก้ 500', 'สวัสดี มีงานใหม่']) assert.ok(!isGreeting(words), words);
});

test('someone who added LINE before the terms were on a card sees them first; one tap sends their own words on, once', async () => {
  const { deps, state } = line();
  const [card] = await arriveInLine(U, { words: 'ค่าเช่ากล้อง 1,200' }, deps) as any[];
  assert.equal(state.opened.length, 0, 'nothing is made or read before the terms');
  const [use] = buttons(card);
  assert.equal(use.action.label, 'ใช้งานเลย');
  const event: LineEvent = { type: 'postback', source: { type: 'user', userId: U }, postback: { data: use.action.data } };
  assert.equal(openBegin(event), true);
  assert.deepEqual([event.type, event.message, event.postback], ['message', { type: 'text', text: 'ค่าเช่ากล้อง 1,200' }, undefined]);
  // Two taps at the same moment: the words are answered once.
  const [first, second] = await Promise.all([arriveInLine(U, { words: 'ค่าเช่ากล้อง 1,200', agreed: true }, deps), arriveInLine(U, { words: 'ค่าเช่ากล้อง 1,200', agreed: true }, deps)]);
  assert.deepEqual([first, second].filter(answer => answer === null).length, 1);
  assert.equal(state.opened.length, 1);
  assert.deepEqual(await arriveInLine(U, { words: 'ค่าเช่ากล้อง 1,200', agreed: true }, deps), [{ type: 'text', text: LINE_READY_TEXT }]);
});

test('ใช้งานเลย fits LINE\'s 300 characters; longer words are not cut, they are asked for again', async () => {
  const long = 'ก'.repeat(BEGIN_WORDS_MAX + 1);
  const [card] = await arriveInLine(U, { words: long }, line().deps) as any[];
  assert.equal(buttons(card)[0].action.data, 'begin:');
  const [edge] = await arriveInLine(U, { words: 'ก'.repeat(BEGIN_WORDS_MAX) }, line().deps) as any[];
  assert.ok(buttons(edge)[0].action.data.length <= 300);
  assert.equal(beginWords('begin:'), '');
  assert.equal(beginWords('ask:work:freelance'), null);
  assert.equal(beginWords(undefined), null);
});

test('thirty pictures at once: one card before the terms, and one account after them while the others wait for it', async () => {
  const before = line();
  const cards = await Promise.all(Array.from({ length: 30 }, () => arriveInLine(U, { words: null, file: true, set: 'set-1' }, before.deps)));
  assert.equal(cards.filter(answer => answer?.length).length, 1);
  assert.match(json(cards.find(answer => answer?.length)), /ส่งไฟล์มาอีกครั้งได้เลย/);
  const after = line();
  await noticeShown(U, after.deps);
  const answers = await Promise.all(Array.from({ length: 30 }, () => arriveInLine(U, { words: null, file: true, set: 'set-2' }, after.deps)));
  assert.ok(answers.every(answer => answer === null), 'every picture is read');
  assert.equal(after.state.opened.length, 1);
});

test('an account that could not be made is made by the next message, without a wait', async () => {
  let broken = true;
  const { deps, state } = line();
  const open = deps.open;
  deps.open = async (id, name) => { if (broken) throw new Error('down'); return open(id, name); };
  await noticeShown(U, deps);
  await assert.rejects(arriveInLine(U, { words: 'สรุปเดือนนี้' }, deps));
  broken = false;
  assert.equal(await arriveInLine(U, { words: 'สรุปเดือนนี้' }, deps), null);
  assert.equal(state.waits, 0);
});

test('a page opened from the menu makes the account only when the terms were shown in the chat', async () => {
  const { deps, state } = line();
  assert.equal(await accountForLine(U, deps), null, 'the page shows the terms itself');
  await noticeShown(U, deps);
  assert.equal(await accountForLine(U, deps), 'u-1');
  assert.equal(await accountForLine(U, deps), 'u-1');
  assert.equal(state.opened.length, 1);
  // Disconnected: the card and its choice again, never a new account by itself.
  state.account = null;
  await forgetNotice(U, deps);
  assert.equal(await accountForLine(U, deps), null);
  assert.ok(buttons((await arriveInLine(U, { words: 'กลับมาแล้ว' }, deps) as any[])[0]).some(button => button.action.label === 'ใช้งานเลย'));
});

test('the account takes the LINE name, cleaned; a name LINE does not give gets a plain one', () => {
  assert.equal(lineAccountName('  มายด์\n สตูดิโอ '), 'มายด์ สตูดิโอ');
  assert.equal(lineAccountName('A'), 'ผู้ใช้ LINE');
  assert.equal(lineAccountName(undefined), 'ผู้ใช้ LINE');
  assert.equal(lineAccountName('ก'.repeat(90)).length, 60);
  assert.ok(lineAccountName(`${'ก'.repeat(59)}😀`).length <= 60, 'an emoji is never cut in half');
});

test('someone with a web account who said hello first still connects by code while the LINE account is empty', async () => {
  const code = 'ABCDEF0123456789';
  const base = { linkedTo: async () => 'line-made', codeOwner: async () => 'web', limit: async () => undefined };
  assert.equal(await linkCodeWhileLinked(U, code, { ...base, release: async () => true }), LINK_NOW);
  assert.match(String(await linkCodeWhileLinked(U, code, { ...base, release: async () => false })), /เชื่อม/);
});

test('the webhook shows the terms before anything a person wrote can reach the assistant', () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  const arrive = source.indexOf('await arriveInLine(lineUserId, { words: event.type');
  assert.ok(arrive > 0 && arrive < source.indexOf('handleLineFileMessage(lineUserId, vaultFile!') && arrive < source.indexOf('handleAssistantMessage(lineUserId, messageText, event.webhookEventId'));
  // The mark is kept only once the card was sent.
  const follow = source.slice(source.indexOf('async function answerFollow('), source.indexOf('async function answerOtherMessage('));
  const sent = follow.indexOf('followMessages(Boolean(linked))');
  assert.ok(sent > 0 && sent < follow.indexOf('noticeShown('));
});
