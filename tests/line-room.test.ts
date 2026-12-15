import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LineMessage } from '../backend/src/services/line';
import { flexRoomCard, noteRoomAnswer, noteRoomSent, noteRoomUser, roomAnswerTurns, roomExchange, roomUserTurn, withLineRoom } from '../backend/src/services/lineRoom';
import { CHAT_HISTORY_MAX_TURNS, MEMORY_FRESH_MS, lineMemoryTurns, withExchange } from '../backend/src/services/lineAssistant';
import { CONTINUE_FRESH_MS, recentTurns } from '../backend/src/ai/routingPolicy';
import { keepInRoom, ROOM_CALL_LIMIT, type LineEvent } from '../backend/src/handlers/line-webhook';

// LINE and the app's เลขา chat as one room (owner, 2026-12-15: "แบบ Boba ทั้งหมด"). Synthetic text only.

const row = (label: string, value: string) => ({ type: 'box', layout: 'horizontal', contents: [{ type: 'text', text: label }, { type: 'text', text: value }] });
const flex = (altText: string, rows: ReturnType<typeof row>[]): Extract<LineMessage, { type: 'flex' }> =>
  ({ type: 'flex', altText, contents: { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: altText }, ...rows] } } }) as Extract<LineMessage, { type: 'flex' }>;

test('the room keeps what was typed in LINE, without the id a button adds, and files by name', () => {
  assert.deepEqual(roomUserTurn({ type: 'message', message: { type: 'text', text: 'ค่ากาแฟ 60' } }), { role: 'user', text: 'ค่ากาแฟ 60' });
  assert.deepEqual(roomUserTurn({ type: 'message', message: { type: 'text', text: 'ยืนยันรายการเลขา p_1234abcd-ef' } }), { role: 'user', text: 'ยืนยันรายการเลขา' });
  assert.deepEqual(roomUserTurn({ type: 'message', message: { type: 'image' } }), { role: 'user', text: '', attachment: { name: 'รูปจาก LINE', kind: 'image' } });
  assert.deepEqual(roomUserTurn({ type: 'message', message: { type: 'file', fileName: 'ใบ50ทวิ.pdf' } }), { role: 'user', text: '', attachment: { name: 'ใบ50ทวิ.pdf', kind: 'pdf' } });
  assert.equal(roomUserTurn({ type: 'message', message: { type: 'sticker' } }), null);
  assert.equal(roomUserTurn({ type: 'postback' }), null);
  assert.equal(roomUserTurn({ type: 'message', message: { type: 'text', text: '   ' } }), null);
});

test('a LINE card is kept as what LINE showed: its line in the chat list and its label/value rows', () => {
  const kept = flexRoomCard(flex('บันทึกรายรับแล้ว · ได้รับเงิน 5,000 บาท', [row('งาน', 'โลโก้ร้านกาแฟ'), row('ยอด', '5,000 บาท'), row('งาน', 'ซ้ำ')]));
  assert.equal(kept.kind, 'line');
  if (kept.kind !== 'line') return;
  assert.equal(kept.card.category, 'received');
  assert.equal(kept.card.alt, 'บันทึกรายรับแล้ว · ได้รับเงิน 5,000 บาท');
  assert.deepEqual(kept.card.blocks, [{ kind: 'rows', rows: [{ label: 'งาน', value: 'โลโก้ร้านกาแฟ' }, { label: 'ยอด', value: '5,000 บาท' }] }]);
  const report = flexRoomCard(flex('สรุปเดือนนี้', []));
  assert.equal(report.kind === 'line' && report.card.category, 'report');
  assert.deepEqual(report.kind === 'line' && report.card.blocks, []);
  const many = Array.from({ length: 9 }, (_, index) => row(`ช่อง ${index}`, String(index)));
  const capped = flexRoomCard(flex('ตั้งเตือนแล้ว', many));
  assert.equal(capped.kind === 'line' && capped.card.category, 'reminder');
  assert.equal(capped.kind === 'line' && capped.card.blocks[0]?.kind === 'rows' ? capped.card.blocks[0].rows.length : 0, 6);
});

test('เลขา\'s answer is kept once, as the app shows it; other messages as LINE showed them', () => {
  const text: LineMessage = { type: 'text', text: 'เตรียมให้แล้วครับ' };
  const card = flex('ร่างใบแจ้งหนี้', [row('ลูกค้า', 'ร้านตัวอย่าง')]);
  const qr = { type: 'image', originalContentUrl: 'https://example.test/qr.png', previewImageUrl: 'https://example.test/qr.png' } as LineMessage;
  const saved = flex('บันทึกรายจ่ายแล้ว', [row('ค่า', 'กาแฟ')]);
  const answerCards = [{ kind: 'note', text: 'ตัวอย่าง' }] as never[];
  const turns = roomAnswerTurns({ sent: [text, card, qr, saved], answers: [{ messages: [text, card], text: 'เตรียมให้แล้วครับ', cards: answerCards }] });
  assert.equal(turns.length, 3);
  assert.deepEqual(turns[0], { role: 'assistant', text: 'เตรียมให้แล้วครับ', cards: answerCards });
  assert.match(turns[1].text, /รูปภาพ/);
  assert.equal(turns[2].cards?.[0]?.kind, 'line');
  assert.deepEqual(roomExchange({ type: 'message', message: { type: 'text', text: 'ขอ QR' } }, { sent: [], answers: [] }), [], 'nothing sent back, nothing kept');
  const exchange = roomExchange({ type: 'message', message: { type: 'text', text: 'ค่ากาแฟ 60' } }, { sent: [saved], answers: [] });
  assert.deepEqual(exchange.map(turn => turn.role), ['user', 'assistant']);
});

test('the notes belong to the LINE event being answered, and to nothing outside it', async () => {
  noteRoomSent([{ type: 'text', text: 'outside' }]);
  noteRoomUser('outside-account');
  const note = await withLineRoom(async current => {
    await Promise.resolve();
    noteRoomUser('11111111-1111-4111-8111-111111111111');
    noteRoomUser('22222222-2222-4222-8222-222222222222');
    const message: LineMessage = { type: 'text', text: 'ตอบแล้ว' };
    noteRoomAnswer('11111111-1111-4111-8111-111111111111', [message], { text: 'ตอบแล้ว', cards: [] });
    noteRoomSent([message]);
    return current;
  });
  assert.equal(note.userId, '11111111-1111-4111-8111-111111111111', 'the first account found counts');
  assert.equal(note.sent.length, 1);
  assert.equal(note.answers.length, 1);
  const [one, two] = await Promise.all([
    withLineRoom(async current => { noteRoomSent([{ type: 'text', text: 'one' }]); await new Promise(resolve => setTimeout(resolve, 5)); return current; }),
    withLineRoom(async current => { noteRoomSent([{ type: 'text', text: 'two' }, { type: 'text', text: 'two more' }]); return current; }),
  ]);
  assert.equal(one.sent.length, 1, 'two LINE events answered at once keep their own notes');
  assert.equal(two.sent.length, 2);
});

const event = (source: LineEvent['source']): LineEvent => ({ type: 'message', replyToken: 'synthetic', source, message: { id: '1', type: 'text', text: 'ค่ากาแฟ 60' } } as LineEvent);
const answered = () => ({ sent: [{ type: 'text', text: 'บันทึกแล้วครับ' } as LineMessage], answers: [] });

test('the webhook keeps an answered exchange in the linked account\'s room, after the answer and never in its way', async () => {
  const kept: { userId: string; turns: unknown[] }[] = [];
  const append = async (userId: string, turns: unknown[]) => { kept.push({ userId, turns }); };
  await keepInRoom(event({ type: 'user', userId: 'U-synthetic' }), { ...answered(), userId: 'account-a' }, { append: append as never, calls: () => 10 });
  assert.deepEqual(kept.map(entry => [entry.userId, entry.turns.length]), [['account-a', 2]]);
  // Found by its LINE id when nothing looked the account up while answering.
  await keepInRoom(event({ type: 'user', userId: 'U-synthetic' }), answered(), { find: (async () => ({ user_id: 'account-b' })) as never, append: append as never, calls: () => 10 });
  assert.equal(kept.at(-1)?.userId, 'account-b');
  const before = kept.length;
  // A chat not linked to an account, a group, nothing sent back, or a message that used nearly all its calls: nothing kept.
  await keepInRoom(event({ type: 'user', userId: 'U-synthetic' }), answered(), { find: (async () => null) as never, append: append as never, calls: () => 10 });
  await keepInRoom(event({ type: 'group', groupId: 'G-synthetic', userId: 'U-synthetic' } as never), { ...answered(), userId: 'account-a' }, { append: append as never, calls: () => 10 });
  await keepInRoom(event({ type: 'user', userId: 'U-synthetic' }), { sent: [], answers: [], userId: 'account-a' }, { append: append as never, calls: () => 10 });
  await keepInRoom(event({ type: 'user', userId: 'U-synthetic' }), { ...answered(), userId: 'account-a' }, { append: append as never, calls: () => ROOM_CALL_LIMIT + 1 });
  assert.equal(kept.length, before);
  // A failure to keep it is swallowed: the person already has their answer.
  await keepInRoom(event({ type: 'user', userId: 'U-synthetic' }), { ...answered(), userId: 'account-a' }, { append: (async () => { throw new Error('database down'); }) as never, calls: () => 10 });
  assert.ok(ROOM_CALL_LIMIT + 3 < 50, 'keeping it (up to 3 calls) stays inside the 50 calls a LINE message may use');
});

test('เลขา in LINE remembers the last 10 exchanges with no expiry, and says when an old one was said', () => {
  const now = Date.parse('2026-12-15T10:00:00Z');
  let history = withExchange([], undefined, 'คำถาม 0', 'คำตอบ 0', new Date(now - 3 * 24 * 3600_000));
  for (let n = 1; n < 14; n++) history = withExchange(history, history.at(-1)?.at, `คำถาม ${n}`, `คำตอบ ${n}`, new Date(now - (14 - n) * 60_000));
  assert.equal(history.length, CHAT_HISTORY_MAX_TURNS * 2);
  assert.equal(CHAT_HISTORY_MAX_TURNS, 10);
  assert.equal(history[0].text, 'คำถาม 4');
  assert.ok(history.every(entry => entry.at));
  // Entries kept before times were saved take the time of the last save.
  const old = withExchange([{ role: 'user', text: 'เก่า' }, { role: 'assistant', text: 'ตอบเก่า' }], '2026-12-10T01:00:00Z', 'ใหม่', 'ตอบใหม่', new Date(now));
  assert.equal(old[0].at, '2026-12-10T01:00:00Z');
  const turns = lineMemoryTurns({ chatHistory: old, chatHistoryUpdatedAt: new Date(now).toISOString() }, now);
  assert.equal(turns.length, 4, 'days later it is still remembered');
  assert.match(turns[0].text, /^\[คุยไว้เมื่อ .+\] เก่า$/);
  assert.equal(turns[1].text, 'ตอบเก่า', 'only the person\'s old lines carry the time');
  assert.equal(turns[2].text, 'ใหม่');
  assert.equal(turns[2].at, now);
  assert.ok(MEMORY_FRESH_MS >= 3600_000);
  assert.deepEqual(lineMemoryTurns(undefined), []);
});

test('routing carries on only from what was said in the last 2 hours', () => {
  const now = Date.now();
  const stale = now - CONTINUE_FRESH_MS - 1;
  const fresh = now - 60_000;
  assert.deepEqual(recentTurns([{ role: 'user', text: 'old', at: stale }, { role: 'assistant', text: 'old card', at: stale }, { role: 'user', text: 'new', at: fresh }], now).map(turn => turn.text), ['new']);
  assert.deepEqual(recentTurns([{ role: 'user', text: 'old', at: stale }], now), []);
  assert.deepEqual(recentTurns([{ role: 'user', text: 'app turn' }, { role: 'assistant', text: 'app answer' }], now).map(turn => turn.text), ['app turn', 'app answer'], 'turns without a time (the app) are kept');
});

test('a LINE message from a linked account lands in that account\'s LINE room, after the reply (whole webhook, faked calls)', async () => {
  const { createHmac } = await import('node:crypto');
  const { Readable } = await import('node:stream');
  const { inboxConversationId } = await import('../backend/src/ai/conversations');
  const ACCOUNT = '33333333-3333-4333-8333-333333333333';
  const LINE_ID = 'U' + 'ab12'.repeat(8);
  Object.assign(process.env, { LINE_CHANNEL_SECRET: 'synthetic-line-secret', LINE_CHANNEL_ACCESS_TOKEN: 'synthetic-line-token',
    SUPABASE_URL: 'https://line-room.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role', SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable', SESSION_SECRET: 'line-room-test-secret-'.repeat(4) });
  const order: string[] = [];
  const conversations: any[] = [];
  const messages: any[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const accept = new Headers(init?.headers).get('accept') ?? '';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    const one = (row: unknown) => json(accept.includes('vnd.pgrst.object') ? row : row === null ? [] : [row]);
    if (url.hostname === 'api.line.me') { order.push(url.pathname); return json({}); }
    if (url.hostname !== 'line-room.supabase.co') throw new Error(`unexpected host ${url.hostname}`);
    const path = url.pathname.replace('/rest/v1', '');
    if (path === '/rpc/cashflow_claim_webhook') return json('claimed');
    if (path === '/rpc/cashflow_rate_limit') return json(true);
    if (path === '/cashflow_line_links') return one({ user_id: ACCOUNT });
    if (path === '/cashflow_account_snapshot') return one({ user_id: ACCOUNT, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: { lineUserId: LINE_ID } });
    if (path === '/cashflow_challenges') return one(null);
    if (path === '/cashflow_ai_conversations' && method === 'POST') { order.push('room'); conversations.push(...[body].flat()); return new Response(null, { status: 201 }); }
    if (path === '/cashflow_ai_messages' && method === 'POST') { messages.push(...[body].flat()); return new Response(null, { status: 201 }); }
    return method === 'GET' ? one(null) : new Response(null, { status: method === 'POST' ? 201 : 204 });
  }) as typeof fetch;
  try {
    const { default: handler } = await import('../backend/src/handlers/line-webhook');
    const raw = Buffer.from(JSON.stringify({ events: [{ type: 'message', webhookEventId: 'evt-room-1', replyToken: 'reply-1', timestamp: Date.now(),
      source: { type: 'user', userId: LINE_ID }, message: { id: 'm1', type: 'text', text: 'ABCDEF0123456789' } }] }));
    const signature = createHmac('sha256', 'synthetic-line-secret').update(raw).digest('base64');
    const req = Object.assign(Readable.from([raw]), { method: 'POST', headers: { 'x-line-signature': signature, 'content-length': String(raw.length) } });
    let status = 0;
    const res = { status(code: number) { status = code; return res; }, json() { return res; }, end() { return res; }, setHeader() { return res; } };
    await handler(req as never, res as never);
    assert.equal(status, 200);
    const room = await inboxConversationId(ACCOUNT);
    assert.deepEqual(conversations.map(row => [row.id, row.user_id, row.title]), [[room, ACCOUNT, 'LINE']]);
    assert.deepEqual(messages.map(row => [row.conversation_id, row.user_id, row.role]), [[room, ACCOUNT, 'user'], [room, ACCOUNT, 'assistant']]);
    assert.equal(messages[0].text, 'ABCDEF0123456789');
    assert.match(messages[1].text, /รหัส/);
    assert.ok(order.indexOf('/v2/bot/message/reply') >= 0 && order.indexOf('/v2/bot/message/reply') < order.indexOf('room'), 'the reply goes first');
  } finally { globalThis.fetch = realFetch; }
});
