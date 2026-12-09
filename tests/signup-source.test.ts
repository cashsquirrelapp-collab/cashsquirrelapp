import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Where a sign-up came from (owner, 2026-12-09, "เอาเลย ทำ A C B D", B): an ad's campaign tag in the address is kept in the
// browser, a new account hands it to the server once, and the admin's live sign-ups count it. Every person and account
// here is made up.

Object.assign(process.env, { SUPABASE_URL: 'https://source.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test-admin', APP_URL: 'https://krarok.com' });
const { signupSourceFrom, cleanSignupSource, signupSourceLabel } = await import('../shared/signupSource');
const { signupSourceHandler } = await import('../backend/src/handlers/signup-source');
const { summarizeSignups, signupSourceOf } = await import('../backend/src/services/signupFeed');

const USER = '00000000-0000-4000-8000-00000000050c';
const NOW = Date.parse('2026-12-09T12:00:00Z');

test('the address: utm_source (with its campaign) or Meta’s fbclid; anything odd is dropped', () => {
  assert.deepEqual(signupSourceFrom('?utm_source=facebook&utm_campaign=ruedutun'), { source: 'facebook', campaign: 'ruedutun' });
  assert.deepEqual(signupSourceFrom('?utm_source=FB&utm_medium=paid'), { source: 'facebook' });
  assert.deepEqual(signupSourceFrom('?utm_source=ig'), { source: 'instagram' });
  assert.deepEqual(signupSourceFrom('?fbclid=IwAR0abc'), { source: 'facebook' });
  assert.deepEqual(signupSourceFrom('?utm_source=tiktok&utm_campaign=ฤดูตุน'), { source: 'tiktok' }, 'a Thai campaign name is left out, the source stays');
  assert.equal(signupSourceFrom(''), null);
  assert.equal(signupSourceFrom('?ref=SQ-1234567'), null);
  assert.equal(signupSourceFrom('?utm_source=<script>'), null);
  assert.equal(signupSourceFrom(`?utm_source=${'a'.repeat(80)}`)?.source.length, 40);
});

test('a stored or sent tag is checked, and the team sees a plain name', () => {
  assert.deepEqual(cleanSignupSource({ source: 'facebook', campaign: 'ruedutun', at: 1 }), { source: 'facebook', campaign: 'ruedutun' });
  assert.equal(cleanSignupSource({ source: 'Facebook' }), null);
  assert.equal(cleanSignupSource({ source: 'facebook', campaign: 5 }), null);
  assert.equal(cleanSignupSource('facebook'), null);
  assert.equal(signupSourceLabel('facebook'), 'Facebook');
  assert.equal(signupSourceLabel('newsletter'), 'newsletter');
});

const response = () => {
  const out: { body?: any; code?: number } = {};
  const res = { headersSent: false, setHeader() {}, hasHeader() { return false; }, getHeader() {}, status(code: number) { out.code = code; return res; }, json(body: unknown) { out.body = body; return res; }, end() { return res; } };
  return { out, res };
};
type Deps = Parameters<typeof signupSourceHandler>[0];
async function call(body: Record<string, unknown>, deps: Deps = {}, account: { created_at?: string; app_metadata?: Record<string, unknown> } = {}) {
  const { out, res } = response();
  const saved: { userId: string; meta: Record<string, unknown> }[] = [];
  const handler = signupSourceHandler({ now: () => NOW, limit: async () => undefined, save: async (userId, meta) => { saved.push({ userId, meta }); },
    auth: async () => ({ id: USER, created_at: account.created_at ?? '2026-12-09T11:40:00Z', app_metadata: account.app_metadata ?? { provider: 'google', providers: ['google'] } }), ...deps });
  const req = { method: 'POST', headers: { 'x-account-id': USER, 'x-csrf-protection': '1', 'content-type': 'application/json', origin: 'https://krarok.com' }, body, query: {}, socket: {} };
  await handler(req as never, res as never);
  return { out, saved };
}

test('a new account keeps its campaign once, beside what app_metadata already holds', async () => {
  const first = await call({ source: 'facebook', campaign: 'ruedutun' });
  assert.deepEqual(first.out.body, { kept: true });
  assert.equal(first.saved[0].userId, USER);
  assert.deepEqual(first.saved[0].meta, { provider: 'google', providers: ['google'], signup_source: { source: 'facebook', campaign: 'ruedutun', at: '2026-12-09T12:00:00.000Z' } });
  const old = await call({ source: 'facebook' }, {}, { created_at: '2026-12-07T00:00:00Z' });
  assert.deepEqual([old.out.body, old.saved.length], [{ kept: false }, 0]);
  const again = await call({ source: 'instagram' }, {}, { app_metadata: { signup_source: { source: 'facebook', at: '2026-12-09T11:41:00Z' } } });
  assert.deepEqual([again.out.body, again.saved.length], [{ kept: false }, 0]);
});

test('a bad tag, an extra field or another account is refused', async () => {
  for (const body of [{ source: 'Facebook' }, { source: 'facebook', email: 'x@example.com' }, {}]) {
    const bad = await call(body);
    assert.deepEqual([bad.out.code, bad.saved.length], [400, 0]);
  }
  const other = await call({ source: 'facebook' }, { auth: async () => ({ id: '00000000-0000-4000-8000-00000000050d', created_at: '2026-12-09T11:40:00Z' }) });
  assert.deepEqual([other.out.code, other.saved.length], [401, 0]);
});

test('the admin feed: each sign-up shows its campaign, and sign-ups are counted per source (all and today)', () => {
  const user = (n: number, created: string, source?: string) => ({ id: `00000000-0000-4000-8000-0000000006${String(n).padStart(2, '0')}`, email: `made-up-person-${n}@gmail.com`, created_at: created,
    email_confirmed_at: created, app_metadata: { provider: 'email', ...(source ? { signup_source: { source, at: created } } : {}) } });
  const users = [user(1, '2026-12-09T03:00:00Z', 'facebook'), user(2, '2026-12-08T03:00:00Z', 'facebook'), user(3, '2026-12-09T04:00:00Z', 'tiktok'), user(4, '2026-12-09T05:00:00Z'),
    { ...user(5, '2026-12-09T06:00:00Z'), app_metadata: { provider: 'email', signup_source: { source: '<b>' } } }];
  const feed = summarizeSignups(users, new Set(), new Date(NOW));
  assert.deepEqual(feed.bySource, [{ source: 'facebook', total: 2, today: 1 }, { source: 'tiktok', total: 1, today: 1 }]);
  assert.deepEqual(feed.latest.map(item => item.source), [null, null, 'tiktok', 'facebook', 'facebook']);
  assert.equal(signupSourceOf(users[4]), null, 'a malformed tag is never shown');
});

test('wired in: the route takes CSRF, a refused report never ends the session, and the privacy page says what is kept', () => {
  const router = readFileSync(new URL('../backend/src/http/router.ts', import.meta.url), 'utf8');
  assert.match(router, /routes\['signup-source'\] = signupSource;/);
  assert.match(router, /'signup-source'/);
  assert.match(readFileSync(new URL('../frontend/src/services/api.ts', import.meta.url), 'utf8'), /!path\.startsWith\('\/api\/signup-source'\)/);
  const service = readFileSync(new URL('../frontend/src/services/signupSource.ts', import.meta.url), 'utf8');
  assert.match(service, /usageStatsAllowed\(\)/, 'sent only when usage statistics are allowed');
  const privacy = readFileSync(new URL('../frontend/public/privacy.html', import.meta.url), 'utf8');
  assert.match(privacy, /ช่องทางที่พาคุณมาสมัคร/);
  assert.match(privacy, /the channel that brought you/);
  assert.match(privacy, /ไม่เกิน 30 วัน/);
});
