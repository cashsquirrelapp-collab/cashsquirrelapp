import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Facebook ads measurement (owner, 2026-12-09: "สอนกูยิงแอดบน Facebook ... เคทำมาเลย"): the Pixel and the server's copy
// stay off until the Pixel ID and the token exist, run only after the visitor allows ad cookies, and tell Meta only what
// really happened (an account made within a day, a plan paid), once each, with the email hashed.
// Every person and account here is made up.

Object.assign(process.env, { SUPABASE_URL: 'https://ads.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test-admin', APP_URL: 'https://krarok.com' });
const { META_PIXEL_ID, pixelOn, adValueOf, AD_EVENT_ID } = await import('../shared/ads');
const { conversionBody, hashForMeta, sendConversion, META_GRAPH } = await import('../backend/src/services/metaConversions');
const { adsEventHandler } = await import('../backend/src/handlers/ads-event');
const { productionCsp } = await import('../backend/src/http/securityHeaders');

const USER = '00000000-0000-4000-8000-0000000000ad';
const EVENT = 'CompleteRegistration-0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const NOW = Date.parse('2026-12-09T12:00:00Z');

test('on since 2026-12-10: the owner\'s Pixel, and the privacy page names Meta\'s ad cookies in both languages', () => {
  assert.equal(META_PIXEL_ID, '1135732102628587');
  assert.equal(pixelOn(), true);
  assert.equal(pixelOn(''), false);
  assert.equal(pixelOn('not-a-number'), false);
  // The Pixel on must come with the privacy page naming Meta's ad cookies (owner rule: legal pages follow what is in effect).
  const privacy = readFileSync(new URL('../frontend/public/privacy.html', import.meta.url), 'utf8');
  if (!pixelOn()) assert.match(privacy, /เราไม่ใช้คุกกี้เพื่อการโฆษณา/);
  else {
    assert.match(privacy, /คุกกี้ของ Meta/);
    assert.match(privacy, /Meta&rsquo;s cookies \(the Meta Pixel\)/);
    assert.doesNotMatch(privacy, /เราไม่ใช้คุกกี้เพื่อการโฆษณา|We do not use advertising/);
    // Only with "ยอมรับทั้งหมด", and financial data never goes to Meta.
    assert.match(privacy, /ข้อมูลการเงินในแอปไม่ถูกส่งให้ Meta/);
  }
});

test('the server copy: hashed email and account id, page path only, value in baht, token in the body', () => {
  const body = conversionBody({ event: 'Subscribe', eventId: EVENT.replace('CompleteRegistration', 'Subscribe'), userId: USER, email: ' Somchai@Example.com ',
    ip: '203.0.113.9', userAgent: 'UA', fbp: 'fb.1.1700000000000.123', page: '/app', value: 188, now: NOW }, 'tok');
  const [event] = body.data;
  assert.equal(event.event_name, 'Subscribe');
  assert.equal(event.event_time, NOW / 1000);
  assert.equal(event.event_source_url, 'https://krarok.com/app');
  assert.deepEqual(event.user_data.em, [hashForMeta('somchai@example.com')]);
  assert.match(String((event.user_data.em as string[])[0]), /^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify(event), /somchai|example\.com/i);
  assert.deepEqual(event.custom_data, { value: 188, currency: 'THB' });
  assert.equal(body.access_token, 'tok');
});

test('sending: the Graph events endpoint, no redirect following (Workers refuse redirect: error)', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = await sendConversion({ event: 'CompleteRegistration', eventId: EVENT, userId: USER, now: NOW }, 'tok',
    { fetch: (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response('{}', { status: 200 }); }) as never });
  assert.equal(ok, true);
  assert.ok(seen!.url.startsWith(`${META_GRAPH}/`));
  assert.ok(!seen!.url.includes('tok'), 'the token never goes in the URL');
  assert.equal(seen!.init.redirect, 'manual');
});

const response = () => {
  const out: { body?: any; code?: number } = {};
  const res = { headersSent: false, setHeader() {}, hasHeader() { return false; }, getHeader() {}, status(code: number) { out.code = code; return res; }, json(body: unknown) { out.body = body; return res; }, end() { return res; } };
  return { out, res };
};
type Deps = Parameters<typeof adsEventHandler>[0];
async function call(body: Record<string, unknown>, deps: Deps = {}, created = '2026-12-09T11:50:00Z') {
  const { out, res } = response();
  const sent: any[] = [];
  const kept: any[] = [];
  const handler = adsEventHandler({ token: () => 'tok', pixel: () => true, now: () => NOW, sent: async () => ({}), limit: async () => undefined,
    keep: async (_u, mark) => { kept.push(mark); }, send: (async (input: unknown) => { sent.push(input); return true; }) as never,
    auth: async () => ({ id: USER, email: 'new@example.com', created_at: created }), ...deps });
  const req = { method: 'POST', headers: { 'x-account-id': USER, 'x-csrf-protection': '1', 'content-type': 'application/json', origin: 'https://krarok.com', 'user-agent': 'UA' }, body, query: {}, socket: {} };
  await handler(req as never, res as never);
  return { out, sent, kept };
}
const SUB = EVENT.replace('CompleteRegistration', 'Subscribe');
const paid = { status: 'active', plan: 'pro_monthly', current_period_end: '2027-01-09T12:00:00Z' };

test('a new account (made within a day) is told once; an old one or one told before is not', async () => {
  const first = await call({ event: 'CompleteRegistration', eventId: EVENT, fbp: 'fb.1.1700000000000.123', page: '/app' });
  assert.deepEqual(first.out.body, { sent: true });
  assert.equal(first.sent[0].email, 'new@example.com');
  assert.equal(first.sent[0].fbp, 'fb.1.1700000000000.123');
  assert.ok(first.kept[0].signup);
  const old = await call({ event: 'CompleteRegistration', eventId: EVENT }, {}, '2026-12-01T00:00:00Z');
  assert.deepEqual([old.out.body, old.sent.length], [{ sent: false }, 0]);
  const again = await call({ event: 'CompleteRegistration', eventId: EVENT }, { sent: async () => ({ signup: '2026-12-09T11:55:00Z' }) });
  assert.deepEqual([again.out.body, again.sent.length], [{ sent: false }, 0]);
});

test('a plan paid is told once per paid period with its value; free, an admin grant or the same period are not', async () => {
  const bought = await call({ event: 'Subscribe', eventId: SUB }, { subscription: async () => paid });
  assert.deepEqual(bought.out.body, { sent: true });
  assert.equal(bought.sent[0].value, adValueOf('pro', NOW));
  assert.equal(bought.kept[0].subscribe, 'pro_monthly:2027-01-09T12:00:00Z');
  for (const sub of [null, { status: 'active', plan: 'admin_grant', current_period_end: null }, { ...paid, current_period_end: '2026-12-01T00:00:00Z' }]) {
    const none = await call({ event: 'Subscribe', eventId: SUB }, { subscription: async () => sub });
    assert.deepEqual([none.out.body, none.sent.length], [{ sent: false }, 0]);
  }
  const twice = await call({ event: 'Subscribe', eventId: SUB }, { subscription: async () => paid, sent: async () => ({ subscribe: 'pro_monthly:2027-01-09T12:00:00Z' }) });
  assert.deepEqual([twice.out.body, twice.sent.length], [{ sent: false }, 0]);
});

test('off without the Pixel or the token; a bad event or another account is refused', async () => {
  for (const deps of [{ pixel: () => false }, { token: () => undefined }] as Deps[]) {
    const off = await call({ event: 'CompleteRegistration', eventId: EVENT }, deps);
    assert.deepEqual([off.out.body, off.sent.length], [{ sent: false }, 0]);
  }
  const bad = await call({ event: 'Purchase', eventId: EVENT });
  assert.equal(bad.out.code, 400);
  const extra = await call({ event: 'CompleteRegistration', eventId: EVENT, email: 'x@example.com' });
  assert.equal(extra.out.code, 400);
  const other = await call({ event: 'CompleteRegistration', eventId: EVENT }, { auth: async () => ({ id: '00000000-0000-4000-8000-0000000000ae', created_at: '2026-12-09T11:50:00Z' }) });
  assert.equal(other.out.code, 401);
});

test('event ids: the browser and the server share one, of a fixed shape', () => {
  assert.match(EVENT, AD_EVENT_ID);
  assert.doesNotMatch('Purchase-0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e', AD_EVENT_ID);
});

test('a plan is worth one month of it to Meta (Plus and Pro, as charged)', () => {
  assert.ok(adValueOf('plus', NOW) > 0 && adValueOf('pro', NOW) > adValueOf('plus', NOW));
});

test('CSP lets the Pixel load and report in every copy, and still no inline script', () => {
  const copies: [string, string][] = [['backend', productionCsp],
    ['worker', JSON.parse(readFileSync(new URL('../cloudflare/worker.ts', import.meta.url), 'utf8').match(/'Content-Security-Policy':\s*("[^"]+")/)![1])],
    ['static', readFileSync(new URL('../frontend/public/_headers', import.meta.url), 'utf8').match(/Content-Security-Policy:\s*(.+)/)![1]]];
  for (const [name, csp] of copies) {
    const directives = new Map(csp.split(';').map(part => part.trim().split(/\s+/)).filter(parts => parts[0]).map(([key, ...values]) => [key, values]));
    assert.ok(directives.get('script-src')!.includes('https://connect.facebook.net'), name);
    assert.ok(!directives.get('script-src')!.includes("'unsafe-inline'"), name);
    assert.ok(directives.get('connect-src')!.includes('https://www.facebook.com'), name);
    assert.ok(directives.get('img-src')!.includes('https://www.facebook.com'), name);
  }
});


test('the LINE button: every add-friend link on the public pages is caught as a Lead, other links are not', async () => {
  const { lineAddLinkOf } = await import('../frontend/src/services/metaPixel');
  // A tap inside the button (its logo or label) still finds the link through closest().
  const tapOn = (href: string) => ({ closest: (selector: string) => (selector === 'a[href^="https://line.me/"]' && href.startsWith('https://line.me/') ? { href } : null) });
  assert.ok(lineAddLinkOf(tapOn('https://line.me/R/ti/p/@859mlugf') as never));
  assert.equal(lineAddLinkOf(tapOn('https://krarok.com/app') as never), null);
  assert.equal(lineAddLinkOf(null), null);
  assert.equal(lineAddLinkOf({} as never), null);
  // The live landing (v5) and the plan cards it borrows (v6) point their LINE buttons at line.me, so the one listener sees them all.
  for (const file of ['../frontend/src/features/marketing/v5/CleanLanding.tsx', '../frontend/src/features/marketing/v6/ChatStageLanding.tsx']) {
    assert.match(readFileSync(new URL(file, import.meta.url), 'utf8'), /const LINE_ADD = 'https:\/\/line\.me\//, file);
  }
});
