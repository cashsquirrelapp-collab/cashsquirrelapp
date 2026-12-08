import { test } from 'node:test';
import assert from 'node:assert/strict';

// The admin's ผู้ใช้ LINE view (owner, 2026-12-08): one claim row per LINE event, and the per-person summary built from them.

process.env.SESSION_SECRET = 'line-activity-test-only-secret-'.repeat(4);

const { lineActivityKey, parseLineActivityKey, parseLineSeenKey, summarizeLineActivity, LINE_ACTIVITY_END, LINE_ACTIVITY_PREFIX, LINE_SPARK_DAYS } = await import('../shared/lineActivity.js');
const { lineEventKind, lineKeyOf, recordLineEvent } = await import('../backend/src/services/lineActivity.js');

const A = `U${'a'.repeat(32)}`;
const B = `U${'b'.repeat(32)}`;
const C = `U${'c'.repeat(32)}`;
const D = `U${'d'.repeat(32)}`;
const STRANGER = `U${'e'.repeat(32)}`;
const key = (id: string) => lineKeyOf(id);

test('the key carries the day, the kind and a hash, never the LINE user id', () => {
  const made = lineActivityKey('2026-12-08', 'text', key(A), 'evt-01/ABC');
  assert.ok(made.startsWith(LINE_ACTIVITY_PREFIX));
  assert.ok(made < LINE_ACTIVITY_END, 'every key sorts before the end marker');
  assert.equal(made.includes(A), false);
  assert.equal(made, `la:2026-12-08:text:${key(A)}:evt-01ABC`);
  assert.deepEqual(parseLineActivityKey(made), { day: '2026-12-08', kind: 'text', lineKey: key(A) });
  assert.equal(key(A).length, 24);
  assert.notEqual(key(A), key(B));
  for (const bad of ['la:2026-12-8:text:abcdefabcdefabcdef:x', 'la:2026-12-08:shout:abcdefabcdefabcdef:x', 'la:2026-12-08:text:NOTHEX:x', 'line-seen:U1:2026-12-08']) {
    assert.equal(parseLineActivityKey(bad), null, bad);
  }
  assert.deepEqual(parseLineSeenKey(`line-seen:${A}:2026-12-01`), { lineUserId: A, day: '2026-12-01' });
  assert.equal(parseLineSeenKey(`line-seen:${A}:yesterday`), null);
});

test('only a person’s own messages, taps, follows and blocks are counted', () => {
  const user = { type: 'user', userId: A };
  assert.equal(lineEventKind({ type: 'message', source: user, message: { type: 'text' } }), 'text');
  assert.equal(lineEventKind({ type: 'message', source: user, message: { type: 'image' } }), 'image');
  assert.equal(lineEventKind({ type: 'message', source: user, message: { type: 'audio' } }), 'audio');
  assert.equal(lineEventKind({ type: 'postback', source: user }), 'tap');
  assert.equal(lineEventKind({ type: 'follow', source: user }), 'follow');
  assert.equal(lineEventKind({ type: 'unfollow', source: user }), 'unfollow');
  assert.equal(lineEventKind({ type: 'message', source: { type: 'group', userId: A }, message: { type: 'text' } }), null);
  assert.equal(lineEventKind({ type: 'message', source: { type: 'user' }, message: { type: 'text' } }), null);
  assert.equal(lineEventKind({ type: 'message', source: user, message: { type: 'imagemap' } }), null);
  assert.equal(lineEventKind({ type: 'beacon', source: user }), null);
});

test('one row per event, on the Bangkok day; a failure is only logged and never thrown', async () => {
  const claimed: string[] = [];
  const deps = { claim: async (value: string) => { claimed.push(value); return true; }, key: lineKeyOf };
  // 18:30 UTC on 7 Dec is 01:30 on 8 Dec in Bangkok.
  await recordLineEvent({ type: 'message', webhookEventId: 'E1', source: { type: 'user', userId: A }, message: { type: 'text' } }, new Date('2026-12-07T18:30:00Z'), deps);
  await recordLineEvent({ type: 'message', source: { type: 'user', userId: A }, message: { type: 'text' } }, new Date(), deps);
  await recordLineEvent({ type: 'message', webhookEventId: 'E2', source: { type: 'group', userId: A }, message: { type: 'text' } }, new Date(), deps);
  assert.deepEqual(claimed, [`la:2026-12-08:text:${key(A)}:E1`]);
  const logged: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { logged.push(args); };
  try {
    await recordLineEvent({ type: 'postback', webhookEventId: 'E3', source: { type: 'user', userId: A } }, new Date(), { claim: async () => { throw new Error('db down'); }, key: lineKeyOf });
  } finally { console.error = original; }
  assert.equal(logged.length, 1);
  assert.equal(JSON.stringify(logged).includes(A), false, 'the log never names the LINE user');
});

test('each person: when they last wrote, on how many days, what they sent, AI answers; quiet, silent and blocked people too', () => {
  const now = new Date('2026-12-08T05:00:00Z'); // 12:00 in Bangkok
  const at = (day: string, hour = 3) => `${day}T${String(hour).padStart(2, '0')}:00:00Z`;
  const ev = (day: string, kind: Parameters<typeof lineActivityKey>[1], id: string, n: number, hour = 3) => ({ key: lineActivityKey(day, kind, key(id), `${id.slice(1, 4)}${kind}${n}${day}`), created_at: at(day, hour) });
  const events = [
    ev('2026-12-08', 'text', A, 1), ev('2026-12-08', 'text', A, 2), ev('2026-12-08', 'image', A, 1), ev('2026-12-08', 'tap', A, 1),
    ev('2026-12-05', 'audio', A, 1), ev('2026-12-05', 'file', A, 1), ev('2026-12-05', 'sticker', A, 1),
    ev('2026-11-20', 'text', B, 1),
    ev('2026-12-01', 'text', C, 1), ev('2026-12-02', 'unfollow', C, 1),
    ev('2026-12-07', 'text', STRANGER, 1), ev('2026-12-07', 'text', STRANGER, 2), ev('2026-12-07', 'tap', STRANGER, 1),
    ev('2026-12-07', 'follow', A, 1),
  ];
  const summary = summarizeLineActivity({
    links: [{ user_id: 'ua', line_user_id: A }, { user_id: 'ub', line_user_id: B }, { user_id: 'uc', line_user_id: C }, { user_id: 'ud', line_user_id: D }, { user_id: 'ue', line_user_id: `U${'f'.repeat(32)}` }],
    lineKeyOf: key, events,
    // Before counting began: B wrote on 1 Nov (a day only, no counts).
    seen: [{ key: `line-seen:${B}:2026-11-01`, created_at: at('2026-11-01') }, { key: `line-seen:${STRANGER}:2026-12-07`, created_at: at('2026-12-07') }],
    lineSeenAt: new Map([['ub', at('2026-11-20', 4)], ['nobody', at('2026-12-08')]]),
    ai: [{ user_id: 'ua', tokens: 120, created_at: at('2026-12-08') }, { user_id: 'ua', tokens: '80', created_at: at('2026-12-05') }, { user_id: 'ua', tokens: 999, created_at: at('2026-10-01') }],
    profiles: [
      { user_id: 'ua', public_id: 'KR-A', display_name: 'Anong', created_at: at('2026-10-01') },
      { user_id: 'ub', public_id: 'KR-B', display_name: 'Boon', created_at: at('2026-10-01') },
      { user_id: 'uc', public_id: 'KR-C', display_name: 'Chai', created_at: at('2026-10-01') },
      { user_id: 'ud', public_id: 'KR-D', display_name: 'Dao', created_at: at('2026-10-01') },
    ],
    plans: new Map([['ua', 'pro']]),
    people: new Map([['ua', { avatarUrl: 'https://example.com/a.png', email: 'anong@example.com' }]]),
    range: 30, now,
  });
  // Most sent first; a tie goes to more days, then the later message.
  assert.deepEqual(summary.users.map(user => [user.displayName, user.status]), [['Anong', 'today'], ['Chai', 'blocked'], ['Boon', 'month'], ['Dao', 'silent']]);
  const [anong, chai, boon, dao] = summary.users;
  assert.deepEqual(anong.counts, { typed: 2, pictures: 1, files: 1, voice: 1, stickers: 1, taps: 1 });
  assert.equal(anong.activeDays, 2, 'a follow is not a day of use');
  assert.deepEqual(anong.ai, { answers: 2, tokens: 200 });
  assert.equal(anong.plan, 'pro');
  assert.equal(anong.email, 'anong@example.com');
  assert.equal(anong.daysAway, 0);
  assert.equal(anong.spark.length, LINE_SPARK_DAYS);
  assert.equal(anong.spark[LINE_SPARK_DAYS - 1], 4);
  assert.equal(anong.spark[LINE_SPARK_DAYS - 4], 3);
  assert.equal(boon.daysAway, 18);
  assert.equal(boon.activeDays, 1, 'outside the range days are not counted');
  assert.equal(boon.lastAt, at('2026-11-20', 4).replace('Z', '.000Z'));
  assert.equal(chai.counts.typed, 1);
  assert.equal(dao.lastAt, null);
  assert.equal(dao.email, null);
  assert.equal(summary.countingSince, '2026-11-20');
  assert.deepEqual(summary.totals, {
    linked: 4, activeToday: 1, active7: 1, activeRange: 3, sent: 8, typed: 4, pictures: 1, taps: 1, aiAnswers: 2, silent: 1, blocked: 1,
    unlinked: { people: 1, sent: 2 },
  });
  assert.equal(summary.daily.length, 30);
  assert.deepEqual(summary.daily.at(-1), { date: '2026-12-08', people: 1, sent: 3 });
  assert.deepEqual(summary.daily.find(day => day.date === '2026-12-05'), { date: '2026-12-05', people: 1, sent: 3 });
  assert.equal(JSON.stringify(summary).includes(A), false, 'no LINE user id leaves the server');
});

test('a person who blocked and came back is not blocked', () => {
  const now = new Date('2026-12-08T05:00:00Z');
  const summary = summarizeLineActivity({
    links: [{ user_id: 'ua', line_user_id: A }], lineKeyOf: key,
    events: [
      { key: lineActivityKey('2026-12-06', 'unfollow', key(A), 'u1'), created_at: '2026-12-06T03:00:00Z' },
      { key: lineActivityKey('2026-12-07', 'follow', key(A), 'f1'), created_at: '2026-12-07T03:00:00Z' },
      { key: lineActivityKey('2026-12-07', 'text', key(A), 't1'), created_at: '2026-12-07T03:05:00Z' },
    ],
    seen: [], lineSeenAt: new Map(), ai: [], profiles: [{ user_id: 'ua', public_id: 'KR-A', display_name: 'Anong', created_at: '2026-10-01T00:00:00Z' }],
    plans: new Map(), range: 7, now,
  });
  assert.equal(summary.users[0].status, 'week');
  assert.equal(summary.users[0].plan, 'free');
});
