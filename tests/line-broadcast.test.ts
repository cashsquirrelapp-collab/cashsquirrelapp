import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLineBroadcastMessage, lineBroadcastRecipients } from '../backend/src/handlers/line-broadcast.js';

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
  assert.deepEqual(message.quickReply.items.map(item => item.action.label), ['ส่งสลิป', 'จดรายการ', 'ไม่ต้องทักนะ']);
  assert.equal(message.quickReply.items[2].action.data, 'reengage:off');
});

test('owner only, checked before anything is read; the confirmed number must still hold; a send goes out once', () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-broadcast.ts', import.meta.url), 'utf8');
  const guard = source.indexOf('canViewAdminAnalytics(user');
  assert.ok(guard > 0 && guard < source.indexOf('lineBroadcastRecipients(db)'));
  assert.match(source, /expected \+ 5/);
  assert.match(source, /claimDelivery\(claimKey\)/);
});
