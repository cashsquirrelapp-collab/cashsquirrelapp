import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { createApp } from '../backend/src/http/app.js';
import { bodyLimit } from '../backend/src/http/router.js';
import { seal } from '../backend/src/security/cookies.js';
import {
  activePopups, audienceMatches, bangkokInputToIso, countPopupEvents, frequencyAllows, isoToBangkokInput, pickPopup, popupLinkKind,
  popupPlanOf, popupSaveError, popupSaveSchema, popupStatus, readPopupBanners, type PopupBanner, type PopupNotice,
} from '../shared/popupBanners.js';

// แบนเนอร์/โฆษณา (owner, 2026-12-11: "แนบรูปภาพแล้วก็ขึ้นได้เลย แล้วกำหนดได้เลยว่าจะขึ้นอะไรยังไงกี่วัน หรือสำหรับยูเซอร์คนไหน
// ... สมัครไปแล้วก็ไม่ต้องขึ้น"). Every account and picture here is made up.

const NOW = new Date('2026-12-11T05:00:00Z'); // 12:00 in Bangkok
const banner = (over: Partial<PopupBanner> = {}): PopupBanner => ({
  id: '0b1c2d3e-0000-4000-8000-000000000001', title: 'ฟีเจอร์ใหม่', body: 'ออกบิลพร้อม QR', buttonLabel: 'ดูเลย', buttonLink: '/plans',
  place: 'both', startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-20T00:00:00Z', frequency: 'once', priority: 0, paused: false,
  width: 1080, height: 1350, pictureAt: '2026-12-10T00:00:00Z', createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z',
  plans: ['free', 'trial', 'plus', 'pro'], line: 'any', newWithinDays: null, olderThanDays: null, ...over,
});
const notice = (over: Partial<PopupNotice> = {}): PopupNotice => ({ ...activePopups([banner()], 'web', NOW)[0], ...over });

test('a button goes only to a page of this site or an https address', () => {
  for (const link of ['/plans', '/settings?view=line', '/plans?tier=pro']) assert.equal(popupLinkKind(link), 'path', link);
  assert.equal(popupLinkKind('https://line.me/R/ti/p/@krarok'), 'url');
  for (const link of ['http://example.com', 'javascript:alert(1)', '//evil.example', '/a b', 'data:text/html,x', 'https://user:pw@example.com', '']) {
    assert.equal(popupLinkKind(link), null, link);
  }
});

test('the admin form: words trimmed, plans in order, a button needs both parts, the end after the start', () => {
  const base = { action: 'save', width: 1080, height: 1350, place: 'both', startsAt: '2026-12-11T05:00:00Z', endsAt: '2026-12-18T05:00:00Z', frequency: 'daily', plans: ['pro', 'free'] };
  const ok = popupSaveSchema.parse({ ...base, title: '  ฟีเจอร์   ใหม่ ', buttonLabel: 'ดูเลย', buttonLink: ' /plans ' });
  assert.equal(ok.title, 'ฟีเจอร์ ใหม่');
  assert.equal(ok.buttonLink, '/plans');
  assert.deepEqual(ok.plans, ['free', 'pro']);
  assert.equal(ok.line, 'any');
  const refused = (input: object) => { const result = popupSaveSchema.safeParse({ ...base, ...input }); assert.equal(result.success, false); return popupSaveError(result.error!.issues); };
  assert.match(refused({ buttonLabel: 'ดูเลย' }), /ทั้งข้อความบนปุ่มและลิงก์/);
  assert.match(refused({ buttonLabel: 'ดู', buttonLink: 'javascript:alert(1)' }), /ลิงก์ต้องเป็นหน้าในแอป/);
  assert.match(refused({ endsAt: '2026-12-10T00:00:00Z' }), /หลังเวลาเริ่ม/);
  assert.match(refused({ endsAt: '2028-01-01T00:00:00Z' }), /ไม่เกิน 366 วัน/);
  assert.equal(popupSaveSchema.safeParse({ ...base, plans: [] }).success, false, 'at least one plan');
  assert.equal(popupSaveSchema.safeParse({ ...base, extra: 1 }).success, false, 'nothing unknown');
});

test('saved banners are read item by item; a broken one is left out and a bad link loses its button', () => {
  const list = readPopupBanners([banner(), { id: 'x' }, null, banner({ id: 'b2', buttonLink: 'javascript:alert(1)', createdAt: '2026-12-11T00:00:00Z', plans: [] as never })]);
  assert.deepEqual(list.map(item => item.id), ['b2', banner().id]);
  assert.equal(list[0].buttonLink, '');
  assert.equal(list[0].buttonLabel, '');
  assert.deepEqual(list[0].plans, ['free', 'trial', 'plus', 'pro']);
});

test('status and what a page is given: live only, by place, the picture from this site', () => {
  assert.equal(popupStatus(banner(), NOW), 'live');
  assert.equal(popupStatus(banner({ startsAt: '2026-12-12T00:00:00Z' }), NOW), 'scheduled');
  assert.equal(popupStatus(banner({ paused: true }), NOW), 'paused');
  assert.equal(popupStatus(banner({ endsAt: '2026-12-11T04:59:00Z' }), NOW), 'ended');
  const list = [banner({ id: 'a', place: 'app' }), banner({ id: 'w', place: 'web' }), banner({ id: 'b' }), banner({ id: 'p', paused: true })];
  assert.deepEqual(activePopups(list, 'app', NOW).map(item => item.id), ['a', 'b']);
  assert.deepEqual(activePopups(list, 'web', NOW).map(item => item.id), ['w', 'b']);
  assert.match(activePopups(list, 'web', NOW)[0].picture, /^\/api\/popup-banners\?picture=w&v=[a-z0-9]+$/);
});

test('who sees it in the app: plan, LINE and account age; "already paying" left out by unticking Plus and Pro', () => {
  const viewer = { plan: 'free' as const, lineLinked: false, createdAt: '2026-12-01T00:00:00Z' };
  assert.equal(audienceMatches(banner(), viewer, NOW), true);
  const notPaying = banner({ plans: ['free', 'trial'] });
  assert.equal(audienceMatches(notPaying, viewer, NOW), true);
  assert.equal(audienceMatches(notPaying, { ...viewer, plan: 'pro' }, NOW), false);
  assert.equal(audienceMatches(notPaying, { ...viewer, plan: 'plus' }, NOW), false);
  assert.equal(audienceMatches(banner({ line: 'linked' }), viewer, NOW), false);
  assert.equal(audienceMatches(banner({ line: 'unlinked' }), viewer, NOW), true);
  assert.equal(audienceMatches(banner({ newWithinDays: 7 }), viewer, NOW), false, '10 days old');
  assert.equal(audienceMatches(banner({ newWithinDays: 14 }), viewer, NOW), true);
  assert.equal(audienceMatches(banner({ olderThanDays: 14 }), viewer, NOW), false);
  assert.equal(audienceMatches(banner({ olderThanDays: 7 }), viewer, NOW), true);
  assert.equal(audienceMatches(banner({ olderThanDays: 7 }), { ...viewer, createdAt: null }, NOW), false, 'unknown age');
  assert.equal(popupPlanOf({ trial: true, paidTier: null }), 'trial');
  assert.equal(popupPlanOf({ trial: true, paidTier: 'plus' }), 'plus', 'paid during the trial counts as paying');
  assert.equal(popupPlanOf({ trial: false, paidTier: null }), 'free');
});

test('how often: once ever, once a Thai calendar day, or every visit', () => {
  assert.equal(frequencyAllows('once', undefined, NOW), true);
  assert.equal(frequencyAllows('once', '2026-01-01T00:00:00Z', NOW), false);
  // 00:30 Bangkok the same day as 12:00 Bangkok
  assert.equal(frequencyAllows('daily', '2026-12-10T17:30:00Z', NOW), false);
  // 23:30 Bangkok the day before
  assert.equal(frequencyAllows('daily', '2026-12-10T16:30:00Z', NOW), true);
  assert.equal(frequencyAllows('always', NOW.toISOString(), NOW), true);
});

test('one banner opens: allowed here and for this person, the highest priority, then the newest', () => {
  const viewer = { plan: 'pro' as const, lineLinked: true, createdAt: '2026-01-01T00:00:00Z' };
  const list = [
    notice({ id: 'old', createdAt: '2026-12-01T00:00:00Z' }),
    notice({ id: 'new', createdAt: '2026-12-09T00:00:00Z' }),
    notice({ id: 'free-only', priority: 2, plans: ['free'] }),
  ];
  assert.equal(pickPopup(list, { place: 'app', viewer, shown: {}, now: NOW })?.id, 'new');
  assert.equal(pickPopup(list, { place: 'web', shown: {}, now: NOW })?.id, 'free-only', 'a website visitor has no plan');
  assert.equal(pickPopup(list, { place: 'app', viewer: null, shown: {}, now: NOW }), null, 'the app needs the person');
  assert.equal(pickPopup(list, { place: 'app', viewer, shown: { new: { at: '2026-12-11T01:00:00Z' } }, now: NOW })?.id, 'old', 'shown once already');
  assert.equal(pickPopup([notice({ place: 'web' })], { place: 'app', viewer, shown: {}, now: NOW }), null, 'website only');
});

test('counts: one claim per device, banner and event', () => {
  const counts = countPopupEvents(['popup:a:d1:view', 'popup:a:d2:view', 'popup:a:d1:click', 'popup:b:d1:close', 'popup:a:d1:bogus', 'other:a:d1:view']);
  assert.deepEqual(counts.get('a'), { view: 2, click: 1, close: 0 });
  assert.deepEqual(counts.get('b'), { view: 0, click: 0, close: 1 });
});

test('the admin form reads and writes Thai time, whatever the computer\'s own time zone', () => {
  assert.equal(bangkokInputToIso('2026-12-11T12:00'), '2026-12-11T05:00:00.000Z');
  assert.equal(isoToBangkokInput('2026-12-11T05:00:00.000Z'), '2026-12-11T12:00');
  assert.equal(bangkokInputToIso('11/12/2026'), null);
});

test('wiring: the route, its size, visitor reads kept off the database, and the app waits its turn', () => {
  const router = readFileSync(new URL('../backend/src/http/router.ts', import.meta.url), 'utf8');
  assert.match(router, /routes\['popup-banners'\] = popupBanners;/);
  assert.match(router, /'line-broadcast','popup-banners'/, 'checked for the page it came from');
  assert.equal(bodyLimit('popup-banners'), 1536 * 1024);
  const ingress = readFileSync(new URL('../backend/src/security/ingress.ts', import.meta.url), 'utf8');
  assert.match(ingress, /if \(route === 'popup-banners' && \['GET', 'HEAD'\]\.includes\(req\.method \|\| ''\)\) return;/);
  const app = readFileSync(new URL('../frontend/src/app/App.tsx', import.meta.url), 'utf8');
  const mount = app.slice(app.indexOf('<PopupBanners'), app.indexOf('</Suspense>', app.indexOf('<PopupBanners')));
  for (const gate of ['!onboardingFirst', '!termsWaiting', '!proKvOpen', '!kvWaiting', '!dialog.isOpen', "activeTab !== 'plans'"]) assert.ok(mount.includes(gate), gate);
  assert.match(app, /&& !isProPromoOpen && !accountSwitcherOpen && !isMobileMenuOpen && !popupOpen && !newYearCard && !salesWindow} \/>/, 'the team\'s message waits for an open banner, the New Year card and the plans window');
  const boot = readFileSync(new URL('../frontend/src/app/boot.tsx', import.meta.url), 'utf8');
  assert.match(boot, /<LandingPopups /, 'the website');
  const landing = readFileSync(new URL('../frontend/src/features/popups/LandingPopups.tsx', import.meta.url), 'utf8');
  assert.match(landing, /lazy\(\(\) => import\('\.\/PopupBanners'\)\)/, 'the window is its own download');
  const windowCode = readFileSync(new URL('../frontend/src/features/popups/PopupBanners.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(windowCode, /motion\/react|components\/ui\/Modal/, 'nothing heavy on the landing');
});

// ── The API, against a fake database ──────────────────────────────────────────────────────────────

process.env.APP_URL = 'http://127.0.0.1:3000';
process.env.SUPABASE_URL = 'https://popup-tests.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'test-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
process.env.SESSION_SECRET = 'popup-test-only-secret-'.repeat(4);

const OWNER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '44444444-4444-4444-8444-444444444444';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const ownerEmail = readFileSync(new URL('../backend/src/security/adminAnalyticsAccess.ts', import.meta.url), 'utf8').match(/OWNER_EMAIL = '([^']+@[^']+)'/)![1];
const realFetch = globalThis.fetch;
const privateState = new Map<string, Record<string, unknown>>();
const files = new Map<string, Uint8Array>();
const claims: string[] = [];
let claimDeletes = 0;
let server: Server;
let origin: string;

const cookieFor = (id: string) => {
  const jwt = `e30.${Buffer.from(JSON.stringify({ sub: id, session_id: id })).toString('base64url')}.test`;
  return `cashflow-session=${seal({ access_token: jwt, refresh_token: 'test-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600, issued_at: Date.now() })}`;
};
const signedIn = (id: string) => ({ cookie: cookieFor(id), 'x-account-id': id });
const sameSite = { origin: 'http://127.0.0.1:3000', 'x-csrf-protection': '1', 'content-type': 'application/json' };
const get = (path: string, id?: string) => realFetch(`${origin}${path}`, { headers: id ? signedIn(id) : {} });
const post = (body: unknown, id?: string, headers: Record<string, string> = sameSite) => realFetch(`${origin}/api/popup-banners`, {
  method: 'POST', headers: { ...headers, ...(id ? signedIn(id) : {}) }, body: JSON.stringify(body),
});

function pick(row: Record<string, unknown>, select: string) {
  const out: Record<string, unknown> = {};
  for (const part of select.split(',')) {
    const [alias, path] = part.includes(':') ? part.split(':') : [part, part];
    out[alias] = path.startsWith('data->') ? ((row.data as Record<string, unknown>)?.[path.slice(6)] ?? null) : row[path];
  }
  return out;
}

before(async () => {
  globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input));
    if (url.origin !== process.env.SUPABASE_URL) return realFetch(input, init);
    const method = init?.method || request?.method || 'GET';
    const headers = new Headers(init?.headers ?? request?.headers);
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
    if (url.pathname.startsWith('/storage/v1/')) {
      const rest = url.pathname.slice('/storage/v1/'.length);
      if (rest.startsWith('bucket')) return json({ id: 'line-document-images', name: 'line-document-images', public: false });
      if (rest.startsWith('object/sign/')) return json({ signedURL: `/object/sign/${rest.slice(12)}?token=t` });
      if (method === 'DELETE') { for (const path of JSON.parse(String(init?.body)).prefixes as string[]) files.delete(path); return json([]); }
      const path = rest.replace(/^object\/line-document-images\//, '');
      if (method === 'POST' || method === 'PUT') {
        const body = init?.body;
        files.set(path, body instanceof Uint8Array ? body : new Uint8Array(await new Response(body as BodyInit).arrayBuffer()));
        return json({ Key: path });
      }
      const bytes = files.get(path);
      return bytes ? new Response(Buffer.from(bytes), { headers: { 'content-type': 'image/jpeg' } }) : json({ error: 'not_found' }, 404);
    }
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const rows = (list: Record<string, unknown>[]) => {
      const select = url.searchParams.get('select') || '*';
      let found = list;
      for (const [key, value] of url.searchParams) {
        if (['select', 'order', 'limit', 'offset'].includes(key) || key.includes('->')) continue;
        if (value.startsWith('eq.')) found = found.filter(row => String(row[key]) === value.slice(3));
        if (value.startsWith('in.(')) { const ids = value.slice(4, -1).split(','); found = found.filter(row => ids.includes(String(row[key]))); }
      }
      const picked = found.map(row => (select === '*' ? row : pick(row, select)));
      if ((headers.get('accept') || '').includes('vnd.pgrst.object')) return picked.length ? json(picked[0]) : json({ code: 'PGRST116', message: 'none' }, 406);
      return json(picked);
    };
    if (url.pathname === '/auth/v1/user') {
      const token = headers.get('authorization')!.split(' ')[1];
      const id = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
      return json({ id, email: id === OWNER ? ownerEmail : `${id}@example.com`, email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
    }
    if (url.pathname.endsWith('/rpc/cashflow_session_active') || url.pathname.endsWith('/rpc/cashflow_rate_limit')) return json(true);
    if (url.pathname.endsWith('/rpc/cashflow_patch_private')) {
      privateState.set(body.p_user_id, { ...(privateState.get(body.p_user_id) ?? {}), ...body.p_patch });
      return json(null);
    }
    if (url.pathname.endsWith('/cashflow_user_roles')) return rows([{ user_id: OWNER, role: 'admin' }, { user_id: ADMIN, role: 'admin' }]);
    if (url.pathname.endsWith('/cashflow_private_state')) return rows([...privateState].map(([user_id, data]) => ({ user_id, data })));
    if (url.pathname.endsWith('/cashflow_delivery_claims')) {
      if (method === 'DELETE') { claimDeletes++; claims.length = 0; return new Response(null, { status: 204 }); }
      if (method === 'POST') {
        if (claims.includes(body.key)) return json({ code: '23505', message: 'duplicate key' }, 409);
        claims.push(body.key); return new Response(null, { status: 201 });
      }
      return json(claims.map(key => ({ key })));
    }
    return json([]);
  };
  server = await new Promise<Server>(resolve => { const instance = createApp().listen(0, '127.0.0.1', () => resolve(instance)); });
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => { globalThis.fetch = realFetch; await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve()))); });

test('the New Year card: once an account, whatever the device; signed out has no answer', async () => {
  const ask = async (id?: string) => post({ action: 'new-year-card' }, id);
  assert.equal((await ask()).status, 401);
  assert.deepEqual(await (await ask(MEMBER)).json(), { first: true });
  assert.deepEqual(await (await ask(MEMBER)).json(), { first: false });
  assert.deepEqual(await (await ask(ADMIN)).json(), { first: true });
  claims.length = 0;
});

test('the API: the owner alone makes banners; every page reads the live ones; views are counted once per device', async () => {
  // Signed out, a team admin, a customer: none of them reach the owner's list.
  assert.equal((await get('/api/popup-banners?scope=admin')).status, 401);
  assert.equal((await get('/api/popup-banners?scope=admin', ADMIN)).status, 403);
  assert.equal((await get('/api/popup-banners?scope=admin', MEMBER)).status, 403);

  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString('base64');
  const startsAt = new Date(Date.now() - 60_000).toISOString();
  const endsAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const form = { action: 'save', width: 1080, height: 1350, title: 'ฟีเจอร์ใหม่', body: 'ออกบิลพร้อม QR', buttonLabel: 'ดูเลย', buttonLink: '/plans',
    place: 'both', startsAt, endsAt, frequency: 'daily', plans: ['free', 'trial'] };
  assert.equal((await post({ ...form, image: jpeg }, MEMBER)).status, 403, 'a customer cannot make one');
  assert.equal((await post({ ...form, image: jpeg }, ADMIN)).status, 403, 'nor a team admin');
  const noPicture = await post(form, OWNER);
  assert.equal(noPicture.status, 400);
  assert.match((await noPicture.json()).error, /กรุณาเลือกรูปแบนเนอร์/);
  assert.equal((await post({ ...form, image: Buffer.alloc(200, 1).toString('base64') }, OWNER)).status, 400, 'not a JPEG');

  const created = await post({ ...form, image: jpeg }, OWNER);
  assert.equal(created.status, 201);
  const { id } = await created.json() as { id: string };
  assert.ok(files.has(`${OWNER}/popup-${id}.jpg`), 'the picture is kept');
  assert.equal((privateState.get(OWNER)!.popupBanners as unknown[]).length, 1);

  // Every page reads the live ones, signed in or not.
  const web = await (await get('/api/popup-banners?place=web')).json() as { popups: PopupNotice[] };
  assert.deepEqual(web.popups.map(item => item.id), [id]);
  assert.deepEqual(web.popups[0].plans, ['free', 'trial']);
  const app = await (await get('/api/popup-banners?place=app')).json() as { popups: PopupNotice[] };
  assert.equal(app.popups.length, 1);

  const picture = await get(web.popups[0].picture);
  assert.equal(picture.status, 200);
  assert.equal(picture.headers.get('content-type'), 'image/jpeg');
  assert.match(picture.headers.get('cache-control') || '', /immutable/);
  assert.equal((await get('/api/popup-banners?picture=00000000-0000-4000-8000-000000000000')).status, 404);

  // A visitor's view, twice from the same device, and a tap; only from this site.
  const event = { action: 'event', id, event: 'view', device: 'abcdefghijkl' };
  assert.equal((await post(event)).status, 200);
  assert.equal((await post(event)).status, 200);
  assert.equal((await post({ ...event, event: 'click' })).status, 200);
  assert.equal((await post(event, undefined, { 'content-type': 'application/json' })).status, 403, 'another site cannot count');
  assert.equal((await post({ ...event, device: 'x' })).status, 400);
  const admin = await (await get('/api/popup-banners?scope=admin', OWNER)).json() as { banners: { id: string; status: string; stats: unknown }[] };
  assert.equal(admin.banners[0].status, 'live');
  assert.deepEqual(admin.banners[0].stats, { view: 1, click: 1, close: 0 });

  // Paused: no page gets it; resumed and edited, it keeps its picture.
  assert.equal((await post({ action: 'pause', id, paused: true }, OWNER)).status, 200);
  assert.deepEqual((await (await get('/api/popup-banners?place=web')).json() as { popups: unknown[] }).popups, []);
  assert.equal((await post({ action: 'pause', id, paused: false }, OWNER)).status, 200);
  assert.equal((await post({ ...form, id, place: 'app', title: 'แก้แล้ว' }, OWNER)).status, 200);
  assert.deepEqual((await (await get('/api/popup-banners?place=web')).json() as { popups: unknown[] }).popups, [], 'now in the app only');
  assert.equal((await (await get('/api/popup-banners?place=app')).json() as { popups: { title: string }[] }).popups[0].title, 'แก้แล้ว');

  // Deleted: the picture and the counts go too.
  assert.equal((await post({ action: 'delete', id }, OWNER)).status, 200);
  assert.equal(files.has(`${OWNER}/popup-${id}.jpg`), false);
  assert.equal(claimDeletes, 1);
  assert.deepEqual((await (await get('/api/popup-banners?place=app')).json() as { popups: unknown[] }).popups, []);
});
