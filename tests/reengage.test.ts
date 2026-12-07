import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REENGAGE_LINES, REENGAGE_OFF, REENGAGE_ON, currentStreak, kindsFor, pickLine, promoFor, reengageDue,
} from '../shared/reengage.js';
import { GUIDES } from '../shared/guides.js';
import { createReengageHandler, REENGAGE_ACCOUNT_RESERVE, type ReengageAccount, type ReengageDependencies } from '../backend/src/handlers/send-reengage.js';
import { buildReengageMessage, handleReengageTap, stampLineSeen } from '../backend/src/services/lineReengage.js';
import { scheduledPaths } from '../cloudflare/schedule.js';

// เลขาทักก่อน (owner, 2026-12-07): three days away → one short message, never personal questions, pre-written lines.
const NOW = new Date('2026-12-16T05:20:00Z'); // Wednesday 12:20 Bangkok
const days = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

test('due after three days away, counting LINE, the app and the start of the feature', () => {
  assert.equal(reengageDue({ lineSeenAt: days(2) }, NOW), false);
  assert.equal(reengageDue({ lineSeenAt: days(4) }, NOW), true);
  assert.equal(reengageDue({ lineSeenAt: days(10), appSeenAt: days(1) }, NOW), false); // the app counts as a visit
  assert.equal(reengageDue({}, new Date('2026-12-09T05:20:00Z')), false); // nobody counts as away before three days after the start
  assert.equal(reengageDue({ lineSeenAt: days(10), reengageOff: true }, NOW), false);
});

test('one message every three days while away; after three unanswered, once a month; a visit starts again', () => {
  assert.equal(reengageDue({ lineSeenAt: days(10), reengageSentAt: days(2), reengageStreak: 1 }, NOW), false);
  assert.equal(reengageDue({ lineSeenAt: days(10), reengageSentAt: days(3), reengageStreak: 1 }, NOW), true);
  const later = new Date('2027-03-16T05:20:00Z');
  const ago = (n: number) => new Date(later.getTime() - n * 86_400_000).toISOString();
  assert.equal(reengageDue({ lineSeenAt: ago(60), reengageSentAt: ago(10), reengageStreak: 3 }, later), false);
  assert.equal(reengageDue({ lineSeenAt: ago(60), reengageSentAt: ago(30), reengageStreak: 3 }, later), true);
  // came back after the last message, then away again: the streak is 0 and three days is enough
  const back = { lineSeenAt: days(4), reengageSentAt: days(5), reengageStreak: 3 };
  assert.equal(currentStreak(back), 0);
  assert.equal(reengageDue(back, NOW), true);
});

test('the lines: unique ids, short, polite, no personal questions, no squirrel emoji, guides that exist', () => {
  const ids = new Set(REENGAGE_LINES.map(line => line.id));
  assert.equal(ids.size, REENGAGE_LINES.length);
  assert.ok(REENGAGE_LINES.length >= 35);
  const slugs = new Set(GUIDES.map(guide => guide.slug));
  for (const line of REENGAGE_LINES) {
    assert.ok(line.text.length <= 200, line.id);
    assert.match(line.text, /ครับ/, line.id);
    assert.doesNotMatch(line.text, /🐿|แฟน|โสด|เหงา|แต่งงาน|อายุ|เงินเดือนเท่าไร|แก้มตุ่ย/, line.id);
    if (line.guide) assert.ok(slugs.has(line.guide), line.id);
  }
});

test('the same account and day get the same line; recent lines do not come back; day-specific lines first', () => {
  const a = pickLine('user-1', [], NOW);
  assert.deepEqual(pickLine('user-1', [], NOW), a);
  const recent = REENGAGE_LINES.slice(0, 12).map(line => line.id);
  assert.ok(!recent.includes(pickLine('user-1', recent, NOW).id));
  const weekend = new Date('2026-12-19T05:20:00Z'); // Saturday
  assert.ok(kindsFor(weekend).includes('weekend'));
  assert.equal(pickLine('user-1', [], weekend).kind, 'weekend');
  assert.equal(pickLine('user-2', [], new Date('2026-12-02T05:20:00Z')).kind, 'monthStart');
  assert.equal(pickLine('user-3', [], new Date('2026-12-28T05:20:00Z')).kind === 'monthEnd' || pickLine('user-3', [], new Date('2026-12-28T05:20:00Z')).kind === 'weekend', true);
});

test('the message: plain words with taps that answer without the model, and the way to stop', () => {
  const message = buildReengageMessage(REENGAGE_LINES[0], { now: NOW, streak: 0 }) as { type: string; text: string; quickReply: { items: { action: Record<string, string> }[] } };
  assert.equal(message.type, 'text');
  const actions = message.quickReply.items.map(item => item.action);
  assert.deepEqual(actions.map(action => action.label), ['ส่งสลิป', 'จดรายการ', 'ไม่ต้องทักนะ']);
  assert.ok(actions.every(action => action.label.length <= 20));
  assert.equal(actions[2].data, REENGAGE_OFF);
});

test('promotions ride every other message, only between their dates', () => {
  const promos = [{ id: 'p', from: '2026-12-10', to: '2026-12-20', text: 'โปร' }];
  assert.equal(promoFor(NOW, 0, promos)?.id, 'p');
  assert.equal(promoFor(NOW, 1, promos), null);
  assert.equal(promoFor(new Date('2026-12-25T05:00:00Z'), 0, promos), null);
});

test('ไม่ต้องทักนะ turns it off, ทักได้นะ turns it back on', async () => {
  const patches: unknown[] = [];
  const deps = { linked: async () => 'user-1', patch: async (_id: string, patch: unknown) => { patches.push(patch); } };
  const off = await handleReengageTap('U1', REENGAGE_OFF, deps) as { text: string; quickReply: { items: { action: { data: string } }[] } };
  assert.match(off.text, /ไม่ทักมาก่อน/);
  assert.equal(off.quickReply.items[0].action.data, REENGAGE_ON);
  await handleReengageTap('U1', REENGAGE_ON, deps);
  assert.deepEqual(patches, [{ reengageOff: true }, { reengageOff: false }]);
  assert.equal(await handleReengageTap('U1', 'something', deps), null);
});

test('the LINE visit is stamped once a day per LINE user', async () => {
  const calls: string[] = [];
  const deps = { claim: async (key: string) => { calls.push(key); return true; }, linked: async () => 'user-9', patch: async (id: string) => { calls.push(`patch:${id}`); } };
  await stampLineSeen('U-stamp', NOW, deps);
  await stampLineSeen('U-stamp', NOW, deps);
  assert.deepEqual(calls, ['line-seen:U-stamp:2026-12-16', 'patch:user-9']);
});

test('the schedule: 11:20, 12:20 and 13:20 Bangkok, each run to itself', () => {
  for (const hour of ['04', '05', '06']) assert.deepEqual(scheduledPaths('5,20,35,50 1-10 * * *', Date.parse(`2026-12-16T${hour}:20:00Z`)), ['/api/send-reengage']);
  for (const hour of ['03', '07']) assert.deepEqual(scheduledPaths('5,20,35,50 1-10 * * *', Date.parse(`2026-12-16T${hour}:20:00Z`)), ['/api/send-push-reminders']);
});

function harness(accounts: ReengageAccount[], over: Partial<ReengageDependencies> = {}) {
  const calls: string[] = [];
  const deps: ReengageDependencies = {
    now: () => NOW, cronSecret: () => 'secret',
    listAccounts: async () => accounts,
    appSeen: async () => new Map(),
    checkAccess: async id => { calls.push(`access:${id}`); return { allowed: true }; },
    claim: async key => { calls.push(`claim:${key}`); return true; },
    release: async key => { calls.push(`release:${key}`); },
    markSent: async (id, patch) => { calls.push(`sent:${id}:${JSON.stringify(patch)}`); },
    send: async lineUserId => { calls.push(`send:${lineUserId}`); return 'accepted'; },
    log: () => {},
    ...over,
  };
  const run = async () => {
    let body: Record<string, unknown> = {};
    const res: any = { setHeader() { return res; }, status() { return res; }, json(value: Record<string, unknown>) { body = value; return res; } };
    await createReengageHandler(deps)({ method: 'GET', headers: { authorization: 'Bearer secret' } } as never, res);
    return body;
  };
  return { calls, run };
}

test('the job: only the away, not the off, not the recently seen in the app; one claim per day; budget kept', async () => {
  const { calls, run } = harness([
    { user_id: 'away', notif_settings: { lineUserId: 'U-away', lineSeenAt: days(5) } },
    { user_id: 'here', notif_settings: { lineUserId: 'U-here', lineSeenAt: days(1) } },
    { user_id: 'off', notif_settings: { lineUserId: 'U-off', lineSeenAt: days(9), reengageOff: true } },
    { user_id: 'app', notif_settings: { lineUserId: 'U-app', lineSeenAt: days(9) } },
  ], { appSeen: async () => new Map([['app', days(0)]]) });
  const body = await run();
  assert.equal(body.sent, 1);
  assert.ok(calls.includes('claim:reengage:away:2026-12-16'));
  assert.ok(calls.includes('send:U-away'));
  assert.ok(!calls.some(call => /U-(here|off|app)/.test(call)));
  const marker = calls.find(call => call.startsWith('sent:away:'))!;
  assert.match(marker, /"reengageStreak":1/);
});

test('a refused send gives the claim back; the budget defers the rest to the next run', async () => {
  const refused = harness([{ user_id: 'a', notif_settings: { lineUserId: 'U-a', lineSeenAt: days(5) } }], { send: async () => 'rejected' });
  await refused.run();
  assert.ok(refused.calls.includes('release:reengage:a:2026-12-16'));
  const many = Array.from({ length: 5 }, (_, at) => ({ user_id: `u${at}`, notif_settings: { lineUserId: `U${at}`, lineSeenAt: days(5) } }));
  const tight = harness(many, { requestBudget: 2 + REENGAGE_ACCOUNT_RESERVE * 2 });
  const body = await tight.run();
  assert.equal(body.sent, 2);
  assert.equal(body.deferred, 3);
});
