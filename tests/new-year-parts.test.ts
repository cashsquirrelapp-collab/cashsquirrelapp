import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../backend/src/http/app.js';
import { seal } from '../backend/src/security/cookies.js';

// The New Year greeting through the real minute run against a made-up database and a made-up LINE (owner, 2026-12-31: "ทำให้ระบบสามารถ
// ส่งได้เท่าที่มี ... มีโควตา 15 ครั้งก็ส่ง 15 ครั้ง"): as many as LINE allows, nobody twice, the others when the allowance is back.
process.env.SUPABASE_URL = 'https://parts-tests.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'test-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-line-token';
process.env.WORKERS_CALL_LIMIT = '1000';
process.env.APP_URL = 'http://127.0.0.1:3000';
process.env.SESSION_SECRET = 'allowance-test-only-secret-'.repeat(4);

const OWNER = '11111111-1111-4111-8111-111111111111';
const ownerEmail = readFileSync(new URL('../backend/src/security/adminAnalyticsAccess.ts', import.meta.url), 'utf8').match(/OWNER_EMAIL = '([^']+@[^']+)'/)![1];
const U = (n: number) => `U${String(n).padStart(32, '0')}`;
const id = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;

/** A made-up LINE with its month's allowance (`said`: what it reports, `really`: what it lets through) and 38 linked people. */
function world() {
  const line = { said: 15, really: 14, down: false };
  const claims = new Set<string>(), state: Record<string, unknown> = {}, got = new Map<string, string[]>();
  const json = (value: unknown, status = 200) => new Response(value === null ? null : JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
  const before = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input instanceof Request ? input.url : input).startsWith('http://127.0.0.1')) return before(input, init);
    const request = input instanceof Request ? input : null, url = new URL(request ? request.url : String(input));
    const method = init?.method || request?.method || 'GET', body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.host === 'api.line.me') {
      if (url.pathname.endsWith('/quota')) return json({ type: 'limited', value: 300 });
      if (url.pathname.endsWith('/quota/consumption')) return json({ totalUsage: 300 - line.said });
      assert.ok(url.pathname.endsWith('/multicast'), url.pathname);
      if (body.to.length > line.really) return json({ message: 'You have reached your monthly limit.' }, 429);
      line.really -= body.to.length;
      for (const to of body.to) got.set(to, [...(got.get(to) ?? []), body.messages[0].text]);
      return json({});
    }
    const table = url.pathname.split('/').at(-1)!, single = (new Headers(init?.headers ?? request?.headers).get('accept') || '').includes('vnd.pgrst.object');
    const rows = (list: Record<string, unknown>[]) => (single ? (list.length ? json(list[0]) : json({ code: 'PGRST116', message: 'none' }, 406)) : json(list));
    if (url.pathname === '/auth/v1/user') return json({ id: OWNER, email: ownerEmail, email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
    if (url.pathname.endsWith('/rpc/cashflow_session_active') || url.pathname.endsWith('/rpc/cashflow_rate_limit')) return json(true);
    if (url.pathname.startsWith('/auth/v1/admin/users/')) return json({ id: OWNER, email: ownerEmail, email_confirmed_at: '2026-01-01T00:00:00Z' });
    if (table === 'cashflow_patch_private') { Object.assign(state, body.p_patch); return json(null, 204); }
    if (table === 'cashflow_user_roles') return rows([{ user_id: OWNER, role: 'admin' }]);
    if (table === 'cashflow_account_pauses') return rows([]);
    if (table === 'cashflow_private_state') {
      const wanted = /data->(\w+)/.exec(url.searchParams.get('select') || '')?.[1] ?? '';
      return url.searchParams.has('user_id') ? rows([{ value: state[wanted] ?? null }]) : rows(state[wanted] ? [{ user_id: OWNER, value: state[wanted] }] : []);
    }
    if (table === 'cashflow_account_snapshot') return rows(Array.from({ length: 38 }, (_, n) => ({ user_id: id(n), notif_settings: { lineUserId: U(n) } })));
    if (table === 'cashflow_profiles') return rows(Array.from({ length: 38 }, (_, n) => ({ user_id: id(n), display_name: n % 6 ? `ฝน${'กขคงจฉชซญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ'[n]}` : null })));
    if (table === 'cashflow_delivery_claims') {
      if (line.down && method === 'GET') return json({ message: 'down' }, 500);
      const keys = (Array.isArray(body) ? body : [body]).map((row: { key?: string }) => row.key!);
      if (method === 'POST') {
        const lenient = /ignore-duplicates/.test(new Headers(init?.headers).get('prefer') || '');
        if (!lenient && keys.some(key => claims.has(key))) return json({ code: '23505', message: 'duplicate key' }, 409);
        for (const key of keys) claims.add(key);
        return json(null, 201);
      }
      const filter = url.searchParams.get('key') || '';
      if (method === 'DELETE') {
        for (const key of [...claims]) if (filter.startsWith('eq.') ? key === filter.slice(3) : filter.slice(4, -1).split(',').some(part => part.replace(/^"|"$/g, '') === key)) claims.delete(key);
        return json(null, 204);
      }
      assert.match(filter, /^like\./);
      const start = filter.slice(5).replace(/[%*]$/, '');
      return rows([...claims].filter(key => key.startsWith(start)).sort().map(key => ({ key })));
    }
    throw new Error(`unexpected ${method} ${url.pathname}`);
  };
  const kept = () => (state.lineBroadcasts as { id: string; recipients: number; delivered: number }[] ?? []).map(({ id: which, recipients, delivered }) => [which, recipients, delivered]);
  return { line, claims, state, got, kept, close: () => { globalThis.fetch = before; } };
}

test('15 left: 15 go out, LINE refusing one is no loss, the rest go when it opens again, each person once', async () => {
  const { line, claims, got, kept, close } = world();
  try {
    const { sendDueLineBroadcasts } = await import('../backend/src/handlers/line-broadcast.ts');
    const run = (time: string) => sendDueLineBroadcasts(new Date(`${time}+07:00`));
    const people = () => [...claims].filter(key => key.startsWith('greeting-newyear-2027:')).length;

    const first = await run('2026-12-31T20:10:20');
    assert.ok(first.sent === 1 && first.delivered >= 8 && first.delivered <= 14, JSON.stringify(first));
    assert.equal(got.size, first.delivered);
    assert.equal(people(), first.delivered, 'the refused are free to get theirs later');
    assert.deepEqual(kept(), [['greeting-newyear-2027', 38, first.delivered]]);
    // LINE is empty: nothing happens, nothing is kept, nobody is told each minute.
    line.said = 0; line.really = 0;
    assert.deepEqual(await run('2026-12-31T20:11:20'), { due: 0, sent: 0, delivered: 0 });
    assert.equal(kept().length, 1);
    // The new month's allowance: a failed read first (tried again), then everyone else.
    line.said = 300; line.really = 300; line.down = true;
    await assert.rejects(run('2026-12-31T22:00:20'));
    line.down = false;
    assert.equal((await run('2026-12-31T22:01:20')).delivered, 38 - first.delivered);
    assert.deepEqual(kept(), [['greeting-newyear-2027', 38, 38]], 'one line on the admin page');
    assert.deepEqual([(await run('2026-12-31T22:02:20')).sent, (await run('2027-01-01T07:50:20')).sent], [0, 0]);
    assert.equal(got.size, 38);
    assert.ok([...got.values()].every(messages => messages.length === 1 && messages[0]!.startsWith('สวัสดีปีใหม่ 2027 ล่วงหน้าครับ')));
  } finally { close(); }
});

// "พอกูพิมพ์ข้อความไปมันโควต้าเหลือ 15 ข้อความใช่ไหมก็ส่งไปแค่ 15 คน" (owner, 2026-12-31): the admin page's own send, now or timed.
test('the owner\'s own message: with 15 left it reaches 15, with none left nothing is sent, with enough everyone gets it', async () => {
  const { line, claims, state, got, kept, close } = world();
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/line-broadcast`;
  const jwt = `e30.${Buffer.from(JSON.stringify({ sub: OWNER, session_id: OWNER })).toString('base64url')}.test`;
  const headers = { cookie: `cashflow-session=${seal({ access_token: jwt, refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, issued_at: Date.now() })}`,
    'x-account-id': OWNER, origin: process.env.APP_URL!, 'x-csrf-protection': '1', 'content-type': 'application/json' };
  const send = async (n: number) => {
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ action: 'send', id: id(n), body: 'สวัสดีครับ', expected: 38 }) });
    return { status: response.status, ...(await response.json() as { recipients?: number; delivered?: number; error?: string }) };
  };
  try {
    line.said = 15; line.really = 15;
    assert.deepEqual((({ recipients, left }) => [recipients, left])(await (await fetch(url, { headers })).json() as { recipients: number; left: number }), [38, 15]);
    const first = await send(1);
    assert.deepEqual([first.status, first.recipients, first.delivered, got.size], [201, 38, 15, 15]);
    // LINE lets two fewer through than it said: the others still get theirs.
    line.said = 5; line.really = 3;
    assert.deepEqual((({ status, delivered }) => [status, delivered])(await send(2)), [201, 3]);
    line.said = 0; line.really = 0;
    const none = await send(3);
    assert.equal(none.status, 409);
    assert.match(JSON.stringify(none), /โควตาข้อความ LINE ของเดือนนี้หมดแล้ว/);
    assert.ok(!claims.has(`line-broadcast:${id(3)}`), 'it may be sent again later');
    line.said = 300; line.really = 300;
    assert.deepEqual((({ status, delivered }) => [status, delivered])(await send(3)), [201, 38]);
    // A timed one follows the same rule when its minute comes.
    line.said = 4; line.really = 4;
    state.lineBroadcastQueue = [{ id: id(4), body: 'ถึงเวลาแล้วครับ', sendAt: '2027-01-10T03:00:00.000Z', imageUrls: [], createdAt: '2027-01-09T03:00:00.000Z' }];
    const { sendDueLineBroadcasts } = await import('../backend/src/handlers/line-broadcast.ts');
    assert.deepEqual(await sendDueLineBroadcasts(new Date('2027-01-10T03:00:20Z')), { due: 1, sent: 1, delivered: 4 });
    assert.deepEqual(kept(), [[id(4), 38, 4], [id(3), 38, 38], [id(2), 38, 3], [id(1), 38, 15]]);
  } finally { close(); server.close(); }
});
