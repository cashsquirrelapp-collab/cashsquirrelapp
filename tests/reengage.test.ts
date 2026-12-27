import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REENGAGE_LINES, REENGAGE_OFF, REENGAGE_ON, currentStreak, kindsFor, personalLine, pickLine, promoFor, reengageDue, reengageFacts,
} from '../shared/reengage.js';
import { GUIDES } from '../shared/guides.js';
import { createReengageHandler, REENGAGE_ACCOUNT_RESERVE, type ReengageAccount, type ReengageDependencies } from '../backend/src/handlers/send-reengage.js';
import { buildReengageMessage, handleReengageTap, stampLineSeen } from '../backend/src/services/lineReengage.js';
import { acceptRewrite, reengageProfile, rewriteReengage } from '../backend/src/services/reengageWriter.js';
import { EVERY_MINUTE, scheduledPaths } from '../cloudflare/schedule.js';

// เลขาทักก่อน (owner, 2026-12-07; every three weeks since 2026-12-27): away → one short message, never personal questions,
// pre-written lines.
const NOW = new Date('2027-01-13T05:20:00Z'); // Wednesday 12:20 Bangkok
const days = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const at = (day: string, clock = '12:20') => new Date(`${day}T${clock}:00+07:00`);

test('due three weeks after the last day the person was here, counting LINE, the app and the start of the feature', () => {
  const later = at('2027-02-16');
  const ago = (n: number) => new Date(later.getTime() - n * 86_400_000).toISOString();
  for (const n of [1, 3, 7, 14, 20]) assert.equal(reengageDue({ lineSeenAt: ago(n) }, later), false, `${n} days`);
  assert.equal(reengageDue({ lineSeenAt: ago(21) }, later), true);
  assert.equal(reengageDue({ lineSeenAt: ago(40), appSeenAt: ago(1) }, later), false); // the app counts as a visit
  assert.equal(reengageDue({}, at('2026-12-28')), false); // nobody counts as away before three weeks after the start (8 December)
  assert.equal(reengageDue({}, at('2026-12-29')), true);
  assert.equal(reengageDue({ lineSeenAt: ago(40), reengageOff: true }, later), false);
});

test('the owner\'s own example: last typed on the 10th → the 31st; back a week later → three weeks from that day', () => {
  // whatever hour the last message came, the day it came is what counts
  for (const clock of ['00:05', '15:40', '23:55']) {
    const typed = { lineSeenAt: at('2027-01-10', clock).toISOString() };
    assert.equal(reengageDue(typed, at('2027-01-30', '13:20')), false, clock);
    assert.equal(reengageDue(typed, at('2027-01-31', '11:20')), true, clock);
  }
  const back = { lineSeenAt: at('2027-01-17', '09:00').toISOString() };
  assert.equal(reengageDue(back, at('2027-01-31')), false);
  assert.equal(reengageDue(back, at('2027-02-06')), false);
  assert.equal(reengageDue(back, at('2027-02-07', '11:20')), true);
});

test('still away: one message every three weeks, after three unanswered once a month; a visit starts again', () => {
  const later = at('2027-06-16');
  const ago = (n: number) => new Date(later.getTime() - n * 86_400_000).toISOString();
  for (const n of [3, 7, 20]) assert.equal(reengageDue({ lineSeenAt: ago(60), reengageSentAt: ago(n), reengageStreak: 1 }, later), false, `${n} days`);
  assert.equal(reengageDue({ lineSeenAt: ago(60), reengageSentAt: ago(21), reengageStreak: 1 }, later), true);
  assert.equal(reengageDue({ lineSeenAt: ago(120), reengageSentAt: ago(21), reengageStreak: 3 }, later), false);
  assert.equal(reengageDue({ lineSeenAt: ago(120), reengageSentAt: ago(30), reengageStreak: 3 }, later), true);
  // answered the last message, then away again: the streak is 0 and three weeks run from the answer, not from the message
  const answered = { lineSeenAt: ago(20), reengageSentAt: ago(24), reengageStreak: 3 };
  assert.equal(currentStreak(answered), 0);
  assert.equal(reengageDue(answered, later), false);
  assert.equal(reengageDue({ ...answered, lineSeenAt: ago(21) }, later), true);
});

// Messages already sent under the old once-a-week rule (until 2026-12-27) hold the next one back as well.
test('someone messaged last week under the old rule waits three weeks from that message', () => {
  const state = { lineSeenAt: at('2026-12-09').toISOString(), reengageSentAt: at('2026-12-25').toISOString(), reengageStreak: 2 };
  assert.equal(reengageDue(state, at('2027-01-01')), false);
  assert.equal(reengageDue(state, at('2027-01-14')), false);
  assert.equal(reengageDue(state, at('2027-01-15')), true);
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
  const promos = [{ id: 'p', from: '2027-01-07', to: '2027-01-17', text: 'โปร' }];
  assert.equal(promoFor(NOW, 0, promos)?.id, 'p');
  assert.equal(promoFor(NOW, 1, promos), null);
  assert.equal(promoFor(new Date('2027-01-22T05:00:00Z'), 0, promos), null);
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
  assert.deepEqual(calls, ['line-seen:U-stamp:2027-01-13', 'patch:user-9']);
});

test('the schedule: 11:20, 12:20 and 13:20 Bangkok, each run to itself', () => {
  for (const hour of ['04', '05', '06']) assert.deepEqual(scheduledPaths(EVERY_MINUTE, Date.parse(`2026-12-16T${hour}:20:00Z`)), ['/api/send-reengage']);
  for (const hour of ['03', '07']) assert.deepEqual(scheduledPaths(EVERY_MINUTE, Date.parse(`2026-12-16T${hour}:20:00Z`)), ['/api/send-push-reminders']);
});

function harness(accounts: ReengageAccount[], over: Partial<ReengageDependencies> = {}) {
  const calls: string[] = [];
  const texts: string[] = [];
  const deps: ReengageDependencies = {
    now: () => NOW, cronSecret: () => 'secret',
    listAccounts: async () => accounts,
    appSeen: async () => new Map(),
    checkAccess: async id => { calls.push(`access:${id}`); return { allowed: true }; },
    claim: async key => { calls.push(`claim:${key}`); return true; },
    release: async key => { calls.push(`release:${key}`); },
    markSent: async (id, patch) => { calls.push(`sent:${id}:${JSON.stringify(patch)}`); },
    send: async (lineUserId, message) => { calls.push(`send:${lineUserId}`); texts.push((message as { text: string }).text); return 'accepted'; },
    personal: async () => ({ facts: { thisMonth: 0 }, profile: null }),
    rewrite: async () => { calls.push('rewrite'); return { text: null, costUsd: 0 }; },
    log: () => {},
    ...over,
  };
  const run = async () => {
    let body: Record<string, unknown> = {};
    const res: any = { setHeader() { return res; }, status() { return res; }, json(value: Record<string, unknown>) { body = value; return res; } };
    await createReengageHandler(deps)({ method: 'GET', headers: { authorization: 'Bearer secret' } } as never, res);
    return body;
  };
  return { calls, texts, run };
}

test('the job: only the away, not the off, not the recently seen in the app; one claim per day; budget kept', async () => {
  const { calls, run } = harness([
    { user_id: 'away', notif_settings: { lineUserId: 'U-away', lineSeenAt: days(25) } },
    { user_id: 'here', notif_settings: { lineUserId: 'U-here', lineSeenAt: days(20) } },
    { user_id: 'off', notif_settings: { lineUserId: 'U-off', lineSeenAt: days(29), reengageOff: true } },
    { user_id: 'app', notif_settings: { lineUserId: 'U-app', lineSeenAt: days(29) } },
  ], { appSeen: async () => new Map([['app', days(0)]]) });
  const body = await run();
  assert.equal(body.sent, 1);
  assert.ok(calls.includes('claim:reengage:away:2027-01-13'));
  assert.ok(calls.includes('send:U-away'));
  assert.ok(!calls.some(call => /U-(here|off|app)/.test(call)));
  const marker = calls.find(call => call.startsWith('sent:away:'))!;
  assert.match(marker, /"reengageStreak":1/);
});

test('a refused send gives the claim back; the budget defers the rest to the next run', async () => {
  const refused = harness([{ user_id: 'a', notif_settings: { lineUserId: 'U-a', lineSeenAt: days(25) } }], { send: async () => 'rejected' });
  await refused.run();
  assert.ok(refused.calls.includes('release:reengage:a:2027-01-13'));
  const many = Array.from({ length: 5 }, (_, at) => ({ user_id: `u${at}`, notif_settings: { lineUserId: `U${at}`, lineSeenAt: days(25) } }));
  const tight = harness(many, { requestBudget: 2 + REENGAGE_ACCOUNT_RESERVE * 2 });
  const body = await tight.run();
  assert.equal(body.sent, 2);
  assert.equal(body.deferred, 3);
});

// Personal (owner, 2026-12-07: "รู้ลักษณะนิสัยเขา", "อาทิตย์ละครั้ง", "คุมต้นทุนให้น้อยที่สุด").
const JOBS = [
  { name: 'รีวิวครีม', client: 'แบรนด์ A', pending: 12000, paymentStatus: 'unpaid', payDate: '2027-01-17', startDate: '2027-01-02' },
  { name: 'ถ่ายรูป', client: 'ร้าน B', pending: 3000, paymentStatus: 'unpaid', payDate: '2027-01-05', startDate: '2026-12-20' },
  { name: 'งานจบแล้ว', client: 'ร้าน C', pending: 0, paymentStatus: 'paid', payDate: '2027-01-15', startDate: '2027-01-07', lastActivityAt: '2027-01-09T03:00:00Z' },
  { name: 'ลบแล้ว', client: 'ลบ', pending: 9999, payDate: '2027-01-14', deletedAt: '2027-01-02' },
];

test('facts from the records: money due in two weeks, late money, last client, this month', () => {
  const facts = reengageFacts(JOBS, NOW);
  assert.deepEqual(facts.dueSoon, { client: 'แบรนด์ A', name: 'รีวิวครีม', amount: 12000, date: '2027-01-17' });
  assert.deepEqual(facts.late, { count: 1, total: 3000 });
  assert.equal(facts.lastClient, 'ร้าน C');
  assert.equal(facts.thisMonth, 2);
  assert.deepEqual(reengageFacts('nonsense', NOW), { thisMonth: 0 });
});

test('the personal line says the real figures, and never two messages in a row', () => {
  const line = personalLine(reengageFacts(JOBS, NOW), [])!;
  assert.equal(line.id, 'p-due');
  assert.match(line.text, /฿12,000/);
  assert.match(line.text, /แบรนด์ A/);
  assert.match(line.text, /17 ม\.ค\./);
  assert.equal(personalLine(reengageFacts(JOBS, NOW), ['p-due']), null);
  assert.equal(personalLine(reengageFacts(JOBS, NOW), ['c1', 'p-due'])?.id, 'p-due');
  assert.equal(personalLine({ thisMonth: 0 }, []), null);
  assert.equal(personalLine({ late: { count: 2, total: 5000 }, thisMonth: 0 }, [])?.id, 'p-late');
  for (const id of ['p-due', 'p-late', 'p-client', 'p-month']) assert.ok(!REENGAGE_LINES.some(item => item.id === id));
});

test('the model line goes out only with the same figures, short, polite and clean', () => {
  const base = 'มีเงิน ฿12,000 จากแบรนด์ A ครบกำหนดวันที่ 20 ธ.ค. ครับ';
  assert.equal(acceptRewrite(base, 'คุณมิ้นครับ เงิน ฿12,000 จากแบรนด์ A จะเข้าวันที่ 20 ธ.ค. นะครับ'), 'คุณมิ้นครับ เงิน ฿12,000 จากแบรนด์ A จะเข้าวันที่ 20 ธ.ค. นะครับ');
  assert.equal(acceptRewrite(base, 'เงิน ฿15,000 จะเข้าวันที่ 20 ธ.ค. ครับ'), null); // a figure changed
  assert.equal(acceptRewrite(base, 'เงินจะเข้าเร็ว ๆ นี้ครับ'), null); // a figure lost
  assert.equal(acceptRewrite(base, 'ผมเป็น AI ครับ ฿12,000 20 ธ.ค.'), null);
  assert.equal(acceptRewrite(base, '฿12,000 20 ธ.ค. มีแฟนยังครับ'), null);
  assert.equal(acceptRewrite(base, '฿12,000 20 ธ.ค. นะ'), null); // no ครับ
  assert.equal(acceptRewrite(base, `฿12,000 20 ธ.ค. ครับ ${'ก'.repeat(220)}`), null);
});

test('the profile: only what helps the wording; nothing remembered means no model call', async () => {
  assert.equal(reengageProfile([]), null);
  assert.equal(reengageProfile([{ id: '1', kind: 'document_preference', value: 'โลโก้ซ้าย' }]), null);
  const profile = reengageProfile([{ id: '1', kind: 'preferred_name', value: 'มิ้น' }, { id: '2', kind: 'business', value: 'ช่างภาพงานแต่ง' }])!;
  assert.match(profile, /มิ้น/);
  assert.match(profile, /ช่างภาพ/);
  assert.equal(await rewriteReengage('x', profile, {}), null); // no key, no call
  const provider = { name: 'gemini', run: async (request: { model: string; tools: unknown[]; maxOutputTokens: number }) => {
    assert.equal(request.model, 'gemini-3.5-flash-lite');
    assert.equal(request.tools.length, 0);
    assert.ok(request.maxOutputTokens <= 200);
    return { text: 'คุณมิ้นครับ แวะมาทักครับ', usage: { inputTokens: 600, cachedInputTokens: 0, outputTokens: 60, thinkingTokens: 0 } };
  } } as never;
  const result = await rewriteReengage('แวะมาทักครับ', profile, { apiKey: 'k', provider });
  assert.equal(result?.text, 'คุณมิ้นครับ แวะมาทักครับ');
  assert.ok(result!.costUsd > 0 && result!.costUsd < 0.001); // well under ฿0.04
});

test('the job: a personal line from the records, rewritten only when เลขา remembers the person', async () => {
  const plain = harness([{ user_id: 'a', notif_settings: { lineUserId: 'U-a', lineSeenAt: days(25) } }], {
    personal: async () => ({ facts: reengageFacts(JOBS, NOW), profile: null }),
  });
  const body = await plain.run();
  assert.equal(body.personal, 1);
  assert.match(plain.texts[0], /฿12,000/);
  assert.ok(!plain.calls.includes('rewrite'));
  assert.match(plain.calls.find(call => call.startsWith('sent:a:'))!, /"reengageRecent":\["p-due"/);

  const known = harness([{ user_id: 'b', notif_settings: { lineUserId: 'U-b', lineSeenAt: days(25) } }], {
    personal: async () => ({ facts: { thisMonth: 0 }, profile: '- ชื่อที่ให้เรียก: มิ้น' }),
    rewrite: async base => ({ text: `คุณมิ้น ${base}`, costUsd: 0.0005 }),
  });
  const knownBody = await known.run();
  assert.equal(knownBody.rewritten, 1);
  assert.equal(knownBody.aiCostUsd, 0.0005);
  assert.match(known.texts[0], /^คุณมิ้น /);

  const failing = harness([{ user_id: 'c', notif_settings: { lineUserId: 'U-c', lineSeenAt: days(25) } }], {
    personal: async () => { throw new Error('db'); },
  });
  assert.equal((await failing.run()).sent, 1); // records unreadable: the pre-written line still goes
});
