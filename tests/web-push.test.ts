import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from 'node:crypto';
import { encryptPush, sendPush, vapidAuthorization, vapidKeys } from '../backend/src/services/webPush.js';
import { sendPushReminders, type PushDependencies } from '../backend/src/handlers/send-push-reminders.js';
import { PUSH_ITEMS_MAX, isPushEndpoint, itemPushes, messagesFor, morningPush, readDevices, type PushDevice } from '../shared/webPush.js';
import { noticeKeys, noticeOn, noticePatch } from '../shared/notifDefaults.js';
import { PLAN_LIMITS } from '../shared/plans.js';
import { findDeliveriesDue, findJobsNeedingAttention, type JobRow } from '../shared/dueJobs.js';

process.env.APP_URL ||= 'https://krarok.com';
process.env.SESSION_SECRET ||= 'test-session-secret-test-session-secret';
const un64 = (text: string) => Buffer.from(text, 'base64url');
const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest();

test('the encrypted message matches the RFC 8291 example byte for byte', () => {
  const body = encryptPush(Buffer.from('When I grow up, I want to be a watermelon'),
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { privateKey: un64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: un64('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(body.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

/** What a browser does with the body, so a message made with fresh keys is proven readable. */
function open(body: Buffer, receiver: ReturnType<typeof createECDH>, auth: Buffer): string {
  const salt = body.subarray(0, 16), senderPublic = body.subarray(21, 86), sealed = body.subarray(86), one = Buffer.from([1]);
  const ikm = hmac(hmac(auth, receiver.computeSecret(senderPublic)), Buffer.concat([Buffer.from('WebPush: info\0'), receiver.getPublicKey(), senderPublic, one]));
  const prk = hmac(salt, ikm);
  const cipher = createDecipheriv('aes-128-gcm', hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), one])).subarray(0, 16), hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), one])).subarray(0, 12));
  cipher.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([cipher.update(sealed.subarray(0, -16)), cipher.final()]);
  assert.equal(plain.at(-1), 2);
  return plain.subarray(0, -1).toString('utf8');
}

const browser = () => {
  const receiver = createECDH('prime256v1'); receiver.generateKeys();
  const auth = Buffer.alloc(16, 7);
  const device: PushDevice = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: receiver.getPublicKey().toString('base64url'), auth: auth.toString('base64url'), at: '2026-12-02T00:00:00.000Z' };
  return { receiver, auth, device };
};

test('a sent message is signed for that push service and readable only by that device', async () => {
  const { receiver, auth, device } = browser();
  let seen: { url: string; init: RequestInit } | undefined;
  const outcome = await sendPush(device, { title: 'Krarok', body: 'ส่งงานวันนี้ 1 งาน', url: '/jobs', tag: 't' }, (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(null, { status: 201 }); }) as typeof fetch);
  assert.equal(outcome, 'sent');
  assert.equal(seen!.url, device.endpoint);
  assert.equal(seen!.init.redirect, 'manual');
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(headers['Content-Encoding'], 'aes128gcm');
  assert.deepEqual(JSON.parse(open(Buffer.from(seen!.init.body as Uint8Array), receiver, auth)), { title: 'Krarok', body: 'ส่งงานวันนี้ 1 งาน', url: '/jobs', tag: 't' });
  const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(headers.Authorization)!;
  const [head, claims, signature] = token.split('.');
  const point = un64(key);
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
  assert.equal(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, un64(signature)), true);
  const payload = JSON.parse(un64(claims).toString());
  assert.equal(payload.aud, 'https://fcm.googleapis.com');
  assert.ok(payload.exp * 1000 - Date.now() <= 24 * 3600_000);
});

test('the signing key stays the same for one secret and a dead or failing device is told apart', async () => {
  assert.deepEqual(vapidKeys('a'.repeat(40)), vapidKeys('a'.repeat(40)));
  assert.notDeepEqual(vapidKeys('a'.repeat(40)).publicKey, vapidKeys('b'.repeat(40)).publicKey);
  assert.match(await vapidAuthorization('https://web.push.apple.com/x'), /^vapid t=/);
  const { device } = browser();
  const message = { title: 't', body: 'b', url: '/', tag: 't' };
  const reply = (status: number) => (async () => new Response(null, { status })) as typeof fetch;
  assert.equal(await sendPush(device, message, reply(410)), 'gone');
  assert.equal(await sendPush(device, message, reply(404)), 'gone');
  assert.equal(await sendPush(device, message, reply(429)), 'failed');
  assert.equal(await sendPush(device, message, reply(302)), 'failed');
  assert.equal(await sendPush({ ...device, p256dh: 'AAAA' }, message, reply(201)), 'failed');
});

test('the server only ever calls a browser maker\'s push service', async () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-sg2p.notify.windows.com/w/?token=x']) assert.equal(isPushEndpoint(good), true, good);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/https://web.push.apple.com', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'https://user@fcm.googleapis.com/x', 'https://push.apple.com.evil/x', '', 5]) assert.equal(isPushEndpoint(bad), false, String(bad));
  let called = false;
  assert.equal(await sendPush({ ...browser().device, endpoint: 'https://evil.example/x' }, { title: 't', body: 'b', url: '/', tag: 't' }, (async () => { called = true; return new Response(); }) as typeof fetch), 'gone');
  assert.equal(called, false);
  assert.equal(readDevices({ subs: [browser().device, { endpoint: 'https://evil.example' }, null] }).length, 1);
});

const NOW = new Date('2026-12-10T02:05:00Z');
const job = (extra: Partial<JobRow>): JobRow => ({ id: 'j', name: 'ตัดต่อคลิป', client: 'ร้านกาแฟ', status: 'รอจ่าย', pending: 0, payDate: null, ...extra });
const JOBS = [job({ id: 'a', pending: 5000, dueDate: '2026-12-10' }), job({ id: 'b', isPosted: false, postDate: '2026-12-10' }), job({ id: 'c', pending: 900, dueDate: '2026-12-01' })];

test('the notification says how many, never who or how much', () => {
  const message = morningPush(findJobsNeedingAttention(JOBS, NOW), findDeliveriesDue(JOBS, NOW), '2026-12-10')!;
  assert.equal(message.body, 'ส่งงานวันนี้ 1 งาน · ครบกำหนดรับเงินวันนี้ 1 รายการ · เลยกำหนดรับเงิน 1 รายการ');
  assert.doesNotMatch(JSON.stringify(message), /ร้านกาแฟ|ตัดต่อ|5,?000|900/);
  assert.equal(message.url, '/dashboard');
  assert.equal(morningPush([], [{ diffDays: 0 }], 'd')!.url, '/jobs');
  assert.equal(morningPush([], [], 'd'), null);
});

test('one notification for each thing, saying who and how much, opening that job', () => {
  const messages = itemPushes(findJobsNeedingAttention(JOBS, NOW), findDeliveriesDue(JOBS, NOW), '2026-12-10');
  // the most urgent last, so it lies on top
  assert.deepEqual(messages.map(m => [m.title, m.body, m.url]).reverse(), [
    ['ส่งงานวันนี้', 'ร้านกาแฟ · ตัดต่อคลิป', '/jobs?job=b'],
    ['ครบกำหนดรับเงินวันนี้', 'ร้านกาแฟ · ตัดต่อคลิป · ฿5,000', '/jobs?job=a'],
    ['เลยกำหนดรับเงิน 9 วัน', 'ร้านกาแฟ · ตัดต่อคลิป · ฿900', '/jobs?job=c'],
  ]);
  assert.equal(new Set(messages.map(m => m.tag)).size, 3);
  // an instalment opens its job
  const split = itemPushes(findJobsNeedingAttention([job({ id: 'k', pending: 4000, installments: [{ id: 'r2', label: 'งวด 2', amount: 4000, dueDate: '2026-12-10', paidAt: null, status: 'pending' }] })], NOW), [], 'd');
  assert.equal(split[0].url, '/jobs?job=k');
  assert.match(split[0].body, /งวด 2 · ฿4,000$/);
});

test('many things: the three most urgent alone, the rest in one; long names are cut', () => {
  const many = Array.from({ length: 9 }, (_, i) => job({ id: `m${i}`, name: 'ง'.repeat(200), client: 'ล'.repeat(100), pending: 100, dueDate: `2026-12-0${i + 1}` }));
  const messages = itemPushes(findJobsNeedingAttention(many, NOW), [], 'd');
  assert.equal(messages.length, PUSH_ITEMS_MAX);
  assert.match(messages[0].body, /^และอีก 6 รายการ/);
  assert.equal(messages.at(-1)!.url, '/jobs?job=m8');
  for (const m of messages) assert.ok(Buffer.byteLength(JSON.stringify(m)) < 1000, 'fits a push message');
  assert.equal(itemPushes(findJobsNeedingAttention(many.slice(0, 4), NOW), [], 'd').length, 4);
});

test('a device switched to counts only gets one message with no names or amounts', () => {
  const money = findJobsNeedingAttention(JOBS, NOW), work = findDeliveriesDue(JOBS, NOW);
  const device = browser().device;
  assert.equal(messagesFor(device, money, work, 'd').length, 3);
  const quiet = messagesFor({ ...device, detail: false }, money, work, 'd');
  assert.equal(quiet.length, 1);
  assert.doesNotMatch(JSON.stringify(quiet), /ร้านกาแฟ|ตัดต่อ|5,000|900/);
  assert.deepEqual(messagesFor({ ...device, detail: false }, [], [], 'd'), []);
  assert.equal(readDevices({ subs: [{ ...device, detail: false }] })[0].detail, false);
});

function world(accounts: { userId: string; devices: number; jobs?: JobRow[]; detail?: boolean }[], outcome: (endpoint: string, title: string) => 'sent' | 'gone' | 'failed' = () => 'sent') {
  const claims = new Set<string>(); const sent: string[] = []; const dropped: [string, number][] = [];
  const deps: PushDependencies = {
    now: () => NOW, cronSecret: () => 's',
    listAccounts: async () => accounts.map(a => ({ userId: a.userId, devices: Array.from({ length: a.devices }, (_, i) => ({ ...browser().device, endpoint: `https://fcm.googleapis.com/${a.userId}/${i}`, ...(a.detail === false ? { detail: false } : {}) })) })),
    jobsOf: async ids => new Map(accounts.filter(a => ids.includes(a.userId)).map(a => [a.userId, a.jobs ?? JOBS])),
    told: async () => new Set(claims),
    claim: async key => !claims.has(key) && Boolean(claims.add(key)),
    release: async key => { claims.delete(key); },
    send: async (device, message) => { sent.push(device.endpoint); return outcome(device.endpoint, message.title); },
    drop: async (userId, devices) => { dropped.push([userId, devices.length]); },
  };
  return { deps, claims, sent, dropped };
}

test('each account is told once a day; the next run takes the ones the budget left', async () => {
  // two devices of three messages: a claim and six sends each
  const w = world(Array.from({ length: 5 }, (_, i) => ({ userId: `u${i}`, devices: 2 })));
  const first = await sendPushReminders(w.deps, 22);
  assert.equal(first.sent, 3);
  assert.equal(first.left, 2);
  const second = await sendPushReminders(w.deps, 22);
  assert.equal(second.sent, 2);
  assert.equal((await sendPushReminders(w.deps, 22)).processed, 0);
  assert.equal(w.sent.length, 30);
});

test('the biggest account there can be still goes, and a run never outgrows the invocation', async () => {
  const many = Array.from({ length: 9 }, (_, i) => job({ id: `m${i}`, pending: 100, dueDate: '2026-12-10' }));
  const big = world([{ userId: 'big', devices: 5, jobs: many }, { userId: 'next', devices: 1 }], () => 'sent');
  const first = await sendPushReminders(big.deps);
  assert.deepEqual([first.sent, big.sent.length], [2, 23]);
  const w = world(Array.from({ length: 30 }, (_, i) => ({ userId: `u${i}`, devices: 1 })));
  await sendPushReminders(w.deps);
  assert.ok(w.sent.length + w.claims.size <= 40);
});

test('nothing due is quiet, a dead device is forgotten, and a morning that did not arrive is tried again later', async () => {
  const quiet = world([{ userId: 'q', devices: 1, jobs: [] }]);
  assert.deepEqual([(await sendPushReminders(quiet.deps)).sent, quiet.claims.size, quiet.sent.length], [0, 0, 0]);
  const dead = world([{ userId: 'd', devices: 2 }], endpoint => endpoint.endsWith('/0') ? 'gone' : 'sent');
  assert.equal((await sendPushReminders(dead.deps)).sent, 1);
  assert.deepEqual(dead.dropped, [['d', 1]]);
  assert.equal(dead.sent.length, 4, 'a dead device is not sent the rest');
  const down = world([{ userId: 'f', devices: 1 }], () => 'failed');
  assert.equal((await sendPushReminders(down.deps)).failed, 1);
  assert.equal(down.claims.size, 0);
  // some arrived: nothing is sent twice
  const part = world([{ userId: 'p', devices: 1 }], (_, title) => title.startsWith('อีก') ? 'failed' : 'sent');
  assert.equal((await sendPushReminders(part.deps)).sent, 1);
  assert.equal(part.claims.size, 1);
});

test('a job typed in after 08:00 today is not news', async () => {
  const w = world([{ userId: 'n', devices: 1, jobs: [{ ...JOBS[0], lastActivityAt: '2026-12-10T01:30:00Z' } as JobRow] }]);
  assert.equal((await sendPushReminders(w.deps)).sent, 0);
});

test('the service worker shows what arrives; a tap asks the open app to show it, or opens a window', async () => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const shown: { title: string; options: { body: string; data: { url: string } } }[] = [];
  const opened: string[] = []; const asked: string[] = []; let focused = 0; let answers = true;
  class Channel { port1: { onmessage?: () => void } = {}; port2 = { reply: () => this.port1.onmessage?.() }; }
  const pages = [{ focus: async () => { focused += 1; }, postMessage: (message: { type: string; url: string }, ports: { reply: () => void }[]) => { asked.push(`${message.type} ${message.url}`); if (answers) ports[0].reply(); } }];
  runInNewContext(readFileSync('frontend/public/sw.js', 'utf8'), { URL, caches: {}, MessageChannel: Channel, setTimeout, clearTimeout, self: {
    location: { origin: 'https://krarok.com' }, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    registration: { showNotification: async (title: string, options: never) => { shown.push({ title, options }); } },
    clients: { matchAll: async () => pages, openWindow: async (url: string) => { opened.push(url); } },
  } });
  const run = async (name: string, event: object) => { let work: Promise<unknown> = Promise.resolve(); handlers[name]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p; } }); await work; };
  await run('push', { data: { json: () => ({ title: 'ครบกำหนดรับเงินวันนี้', body: 'ร้านกาแฟ · ฿5,000', url: '/jobs?job=a', tag: 'm' }) } });
  await run('push', { data: { json: () => ({ url: 'https://evil.example/x' }) } });
  await run('push', { data: { json: () => ({ url: '//evil.example/x' }) } });
  assert.equal(shown[0].options.body, 'ร้านกาแฟ · ฿5,000');
  assert.deepEqual(shown.slice(1).map(item => item.options.data.url), ['/', '/']);
  const tap = (url: string) => run('notificationclick', { notification: { close() {}, data: { url } } });
  await tap('/jobs?job=a');
  assert.deepEqual([focused, opened.length, asked[0]], [1, 0, 'krarok.open https://krarok.com/jobs?job=a']);
  answers = false; // a page of the site that is not the signed-in app
  await tap('/jobs?job=a');
  assert.deepEqual([focused, opened], [1, ['https://krarok.com/jobs?job=a']]);
});

test('one switch: each plan turns on what it has', () => {
  assert.deepEqual(noticeKeys({ paid: false, wht50: true }), []);
  // Plus and Pro alike: the server sends the monthly summary and the 50 ทวิ follow-up to both (shared/plans.ts).
  assert.deepEqual([PLAN_LIMITS.plus, PLAN_LIMITS.pro].map(plan => [plan.dailyReminders, plan.proReminders]), [[true, true], [true, true]]);
  assert.deepEqual(noticeKeys({ paid: true, wht50: true }), ['dailyDigestEnabled', 'deliveryReminderEnabled', 'monthlyReportEnabled', 'wht50ReminderEnabled']);
  assert.deepEqual(noticeKeys({ paid: true, wht50: false }), ['dailyDigestEnabled', 'deliveryReminderEnabled', 'monthlyReportEnabled']);
  const keys = noticeKeys({ paid: true, wht50: true });
  assert.deepEqual(keys.map(key => noticeOn({ ...noticePatch(keys, true) }, key)), [true, true, true, true]);
  assert.deepEqual(keys.map(key => noticeOn({ enabled: true, ...noticePatch(keys, false) }, key)), [false, false, false, false]);
  assert.deepEqual(keys.map(key => noticeOn({}, key)), [false, false, false, true]);
});
