import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLineBroadcastMessage, lineBroadcastMessages, lineBroadcastRecipients } from '../backend/src/handlers/line-broadcast.js';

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
  const guard = source.indexOf('canViewAdminAnalytics(user');
  assert.ok(guard > 0 && guard < source.indexOf('lineBroadcastRecipients(db)'));
  assert.match(source, /expected \+ 5/);
  assert.match(source, /claimDelivery\(claimKey\)/);
});

test('a picture (owner, 2026-12-11): it goes first, the words under it, and the taps stay on the last bubble', () => {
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
});

test('a picture is checked as a real JPEG of at most 1 MB before the send is claimed, and its route takes the size', async () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-broadcast.ts', import.meta.url), 'utf8');
  assert.ok(source.indexOf('decodeDocumentImage(parsed.data.image)') < source.indexOf('claimDelivery(claimKey)'));
  assert.ok(source.indexOf('claimDelivery(claimKey)') < source.indexOf('storeDocumentImage('));
  assert.match(source, /releaseDelivery\(claimKey\)[\s\S]*บันทึกรูปภาพไม่สำเร็จ/);
  const { bodyLimit } = await import('../backend/src/http/router.js');
  assert.ok(bodyLimit('line-broadcast') >= Math.ceil(1_000_000 / 3) * 4 + 16 * 1024, 'a 1 MB picture as base64 must fit the route limit');
});
