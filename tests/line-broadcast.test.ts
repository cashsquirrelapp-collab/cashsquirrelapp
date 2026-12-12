import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLineBroadcastMessage, LINE_BROADCAST_AHEAD_DAYS, LINE_BROADCAST_PICTURES, jpegSize, lineBroadcastMessages, lineBroadcastRecipients, lineCardRatio } from '../backend/src/handlers/line-broadcast.js';

// ส่งทาง LINE (owner, 2026-12-07): the owner types a message on the admin page and it goes to every account linked to LINE.
const U = (n: number) => `U${String(n).padStart(32, '0')}`;

function fakeDb(rows: unknown[], pauses: unknown[]) {
  const query = (data: unknown[]) => {
    const chain: any = { select: () => chain, not: () => chain, order: () => chain, limit: () => Promise.resolve({ data, error: null }),
      range: () => Promise.resolve({ data, error: null }) };
    return chain;
  };
  return { from: (table: string) => query(table === 'cashflow_account_pauses' ? pauses : rows) } as never;
}

test('recipients: linked accounts, not paused or closing, not those who said ไม่ต้องทัก, each LINE user once', async () => {
  const ids = await lineBroadcastRecipients(fakeDb([
    { user_id: 'a', notif_settings: { lineUserId: U(1) } },
    { user_id: 'b', notif_settings: { lineUserId: U(2), reengageOff: true } },
    { user_id: 'c', notif_settings: { lineUserId: U(3) } },
    { user_id: 'd', notif_settings: { lineUserId: U(1) } },
    { user_id: 'e', notif_settings: { lineUserId: 'not-a-line-id' } },
  ], [{ user_id: 'c' }]));
  assert.deepEqual(ids, [U(1)]);
});

test('the message: the owner’s words as they are, with taps that need no model and the way to stop', () => {
  const message = buildLineBroadcastMessage('สวัสดีครับ\nอัปเดตใหม่') as { type: string; text: string; quickReply: { items: { action: { label: string; data?: string } }[] } };
  assert.equal(message.type, 'text');
  assert.equal(message.text, 'สวัสดีครับ\nอัปเดตใหม่');
  assert.deepEqual(message.quickReply.items.map(item => item.action.label), ['ส่งสลิป', 'จดรายการ', 'เสนอฟีเจอร์', 'ไม่ต้องทักนะ']);
  assert.equal(message.quickReply.items[2].action.data, 'feedback:ask');
  assert.equal(message.quickReply.items[3].action.data, 'reengage:off');
});

test('owner only, checked before anything is read; the confirmed number must still hold; a send goes out once', () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-broadcast.ts', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('export default withGuard'));
  const guard = handler.indexOf('canViewAdminAnalytics(user');
  assert.ok(guard > 0 && guard < handler.indexOf('lineBroadcastRecipients(db)'));
  assert.ok(guard < handler.indexOf('cancelSchema.safeParse'));
  assert.match(handler, /expected \+ 5/);
  assert.match(handler, /claimDelivery\(claimKey\)/);
});

test('pictures (owner, 2026-12-11): they go first in order, the words under them, and the taps stay on the last bubble', () => {
  const url = 'https://storage.example.test/broadcast.jpg?token=x';
  const both = lineBroadcastMessages('โปรเดือนนี้', url) as { type: string; originalContentUrl?: string; previewImageUrl?: string; text?: string; quickReply?: unknown }[];
  assert.deepEqual(both.map(message => message.type), ['image', 'text']);
  assert.equal(both[0].originalContentUrl, url);
  assert.equal(both[0].previewImageUrl, url);
  assert.equal(both[0].quickReply, undefined);
  assert.equal(both[1].text, 'โปรเดือนนี้');
  assert.ok(both[1].quickReply);
  const only = lineBroadcastMessages('', url) as { type: string; quickReply?: { items: { action: { label: string } }[] } }[];
  assert.deepEqual(only.map(message => message.type), ['image']);
  assert.deepEqual(only[0].quickReply?.items.map(item => item.action.label), ['ส่งสลิป', 'จดรายการ', 'เสนอฟีเจอร์', 'ไม่ต้องทักนะ']);
  assert.deepEqual(lineBroadcastMessages('สวัสดีครับ'), [buildLineBroadcastMessage('สวัสดีครับ')]);
  // "อยากให้มันเพิ่มได้หลายรูป", then "ปัดขวาเพื่อดูรูปภาพ" (2026-12-12): two to four pictures are one row of cards to swipe,
  // the shape of the first picture, then the words; still one message per person.
  const urls = ['a', 'b', 'c', 'd', 'e'].map(name => `https://storage.example.test/${name}.jpg`);
  type Card = { size: string; body: { paddingAll: string; contents: { type: string; url: string; aspectRatio: string; aspectMode: string; action: { uri: string } }[] } };
  const four = lineBroadcastMessages('อัปเดตใหญ่', urls, '1000:900') as { type: string; altText?: string; contents?: { type: string; contents: Card[] }; quickReply?: unknown }[];
  assert.equal(LINE_BROADCAST_PICTURES, 4);
  assert.deepEqual(four.map(message => message.type), ['flex', 'text']);
  assert.equal(four[0].contents?.type, 'carousel');
  const cards = four[0].contents!.contents;
  assert.deepEqual(cards.map(card => card.body.contents[0].url), urls.slice(0, 4));
  assert.ok(cards.every(card => card.size === 'giga' && card.body.paddingAll === '0px'));
  assert.ok(cards.every(card => card.body.contents[0].aspectRatio === '1000:900' && card.body.contents[0].aspectMode === 'cover'));
  assert.ok(cards.every(card => card.body.contents[0].action.uri === card.body.contents[0].url));
  assert.equal(four[0].altText, 'รูปภาพ 4 รูป (ปัดเพื่อดูรูปถัดไป)');
  assert.equal(four[0].quickReply, undefined);
  assert.ok(four[1].quickReply);
  const pictures = lineBroadcastMessages('', urls.slice(0, 3)) as { type: string; quickReply?: unknown; contents?: { contents: Card[] } }[];
  assert.deepEqual(pictures.map(message => message.type), ['flex']);
  assert.ok(pictures[0].quickReply);
  assert.equal(pictures[0].contents!.contents[0].body.contents[0].aspectRatio, '1:1');
});

test('the cards take the first picture\'s shape, read from the JPEG, at most three times as tall as wide', () => {
  // SOI, an APP0 segment, then a baseline frame header 1080 wide and 1350 tall.
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x05, 0x46, 0x04, 0x38, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(jpegSize(jpeg), { width: 1080, height: 1350 });
  assert.equal(lineCardRatio(jpegSize(jpeg)), '1000:1250');
  assert.equal(lineCardRatio({ width: 100, height: 900 }), '1000:3000');
  assert.equal(lineCardRatio({ width: 2000, height: 500 }), '1000:250');
  assert.equal(lineCardRatio(null), '1:1');
  assert.equal(jpegSize(Uint8Array.from([0xff, 0xd8, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])), null);
});

test('every picture is checked as a real JPEG of at most 1 MB before the send is claimed or kept, and the route takes four', async () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-broadcast.ts', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('export default withGuard'));
  assert.match(source, /images: z\.array\(imageSchema\)\.min\(1\)\.max\(LINE_BROADCAST_PICTURES\)/);
  assert.ok(handler.indexOf('sources.map(decodeDocumentImage)') < handler.indexOf('claimDelivery(claimKey)'));
  assert.ok(handler.indexOf('sources.map(decodeDocumentImage)') < handler.indexOf('imageUrls = await keep()'));
  // Sent now: claimed first, then the pictures kept; a picture that cannot be kept frees the send.
  const now = handler.slice(handler.indexOf('const recipients = await lineBroadcastRecipients(db)'));
  assert.ok(now.indexOf('claimDelivery(claimKey)') < now.indexOf('await keep()'));
  assert.match(now, /releaseDelivery\(claimKey\)[\s\S]*บันทึกรูปภาพไม่สำเร็จ/);
  const { bodyLimit } = await import('../backend/src/http/router.js');
  assert.ok(bodyLimit('line-broadcast') >= 4 * Math.ceil(1_000_000 / 3) * 4 + 16 * 1024, 'four 1 MB pictures as base64 must fit the route limit');
});

test('a time to send (owner, 2026-12-11: "ตั้งเวลาลงได้"): at least a minute ahead, at most 60 days; the minute run sends it once', () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-broadcast.ts', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('export default withGuard'));
  assert.equal(LINE_BROADCAST_AHEAD_DAYS, 60);
  assert.match(handler, /Date\.now\(\) \+ 60_000/);
  assert.match(handler, /LINE_BROADCAST_AHEAD_DAYS \* 86_400_000/);
  // A timed send keeps its pictures now and claims nothing until its time.
  const timed = handler.slice(handler.indexOf('if (parsed.data.sendAt)'), handler.indexOf('const recipients = await lineBroadcastRecipients(db)'));
  assert.ok(timed.includes('await keep()') && timed.includes('lineBroadcastQueue') && !timed.includes('claimDelivery'));
  // The minute run: the same once-only claim, then out of the queue whether LINE took it or not.
  const due = source.slice(source.indexOf('export async function sendDueLineBroadcasts'), source.indexOf('export default withGuard'));
  assert.match(due, /claimDelivery\(claimKey\)/);
  assert.ok(due.indexOf('claimDelivery(claimKey)') < due.indexOf('deliver('));
  assert.ok(due.lastIndexOf('dropFromQueue(') > due.indexOf('deliver('));
  const minute = readFileSync(new URL('../backend/src/handlers/send-job-reminders.ts', import.meta.url), 'utf8');
  assert.match(minute, /sendDueLineBroadcasts\(\)/);
});
