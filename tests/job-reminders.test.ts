import test from 'node:test';
import assert from 'node:assert/strict';
import { createToolbox, type Proposal, type ToolContext } from '../backend/src/ai/tools.js';
import { minuteWindow, reminderKindOf, reminderKindWords, sendableReminders, TIMED_REMINDER_LIMITS, timedReminderCount } from '../shared/jobReminders.js';
import { jobReminderBubble } from '../backend/src/services/lineReminders.js';
import { jobReminderMessages, sendJobReminders, type JobReminderDependencies, type ReminderJob } from '../backend/src/handlers/send-job-reminders.js';
import { reminderTier } from '../backend/src/services/reminderPlan.js';
import type { PlanTier } from '../shared/plans.js';
import type { LineMessage } from '../backend/src/services/line.js';
import { plainReminderLine, thaiClock } from '../shared/jobReminderWords.js';
import { acceptReminderJoke, parseReminderLines, writeReminderLines, writerFacts } from '../backend/src/services/jobReminderWriter.js';
import type { Provider, ProviderRequest } from '../backend/src/ai/types.js';

// 2026-12-11 10:00 Bangkok.
const NOW = new Date('2026-12-11T03:00:00Z');

function fixture(options: { tier?: PlanTier; jobs?: Record<string, unknown>[]; lineUserId?: string | null; channel?: 'app' | 'line' } = {}) {
  const saved: Proposal[] = [];
  const job = { id: 'job', name: 'ตัดต่อคลิป', value: 5000, received: 0, pending: 5000, client: 'ลูกค้า ก', type: 'บริการ', status: 'pending', creditTerm: 7,
    postDate: '2026-12-13', payDate: '2026-12-20', isPosted: false, note: '', whtRate: 0 };
  const context: ToolContext = {
    user: { user_id: 'owner', jobs: [job, ...(options.jobs ?? [])], statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }],
      notif_settings: options.lineUserId === null ? {} : { lineUserId: options.lineUserId ?? 'U1' } } as ToolContext['user'],
    proposals: { async save(proposal) { saved.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: options.channel ?? 'app',
    reminderTier: async () => options.tier ?? 'pro',
  };
  const run = (args: Record<string, unknown>) => createToolbox(context)({ id: 'call', name: 'propose_edit_job', args: { job_id: 'job', ...args } });
  return { run, saved, context };
}

const errorOf = (reply: { result: unknown }) => String((reply.result as { error?: unknown }).error);
const okOf = (reply: { result: unknown }) => (reply.result as { ok?: boolean }).ok;

const timedJob = (id: string, remindAt: string, remindTime = '09:00') => ({ id, name: id, value: 1, received: 0, pending: 1, client: '', type: '', status: 'pending',
  creditTerm: 0, postDate: '2026-12-01', payDate: '2026-12-01', isPosted: false, note: '', whtRate: 0, remindAt, remindTime });

test('the card shows the day and the time of a timed reminder, and saves both', async () => {
  const f = fixture();
  const reply = await f.run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.equal(reply.card?.kind, 'confirm');
  const changes = f.saved[0].changes;
  assert.deepEqual(changes.find(change => change.label === 'เตือนใน LINE'), { label: 'เตือนใน LINE', value: '13 ธ.ค. 2569 เวลา 15:30 น.' });
  assert.equal(changes.some(change => change.label === 'วันที่เตือนติดตาม'), false, 'one line says the day and the time');
  assert.equal(f.saved[0].record!.remindAt, '2026-12-13');
  assert.equal(f.saved[0].record!.remindTime, '15:30');
});

// Owner LINE 2026-12-14: "พรุ่งนี้ฝากเตือนด้วยนะ" set only a date, so nothing came in LINE although เลขา said it was set.
test('a date alone is reminded in LINE at 09:00; without LINE it stays a date; clearing the date clears its time', async () => {
  const dated = fixture();
  await dated.run({ remind_date: '2026-12-13' });
  assert.equal(dated.saved[0].record!.remindTime, '09:00');
  assert.equal(dated.saved[0].changes.find(change => change.label === 'เตือนใน LINE')?.value, '13 ธ.ค. 2569 เวลา 09:00 น.');
  const unlinked = fixture({ lineUserId: null });
  await unlinked.run({ remind_date: '2026-12-13' });
  assert.equal(unlinked.saved[0].changes.find(change => change.label === 'วันที่เตือนติดตาม')?.value, '13 ธ.ค. 2569');
  assert.equal(unlinked.saved[0].record!.remindTime, undefined);
  const cleared = fixture();
  await cleared.run({ remind_date: '', remind_time: '15:30' });
  assert.equal(cleared.saved[0].record!.remindAt, null);
  assert.equal(cleared.saved[0].record!.remindTime, null);
});

test('any minute is taken; impossible times, times already past and accounts without LINE are refused', async () => {
  const tenPast = fixture();
  await tenPast.run({ remind_date: '2026-12-11', remind_time: '14:10' });
  assert.equal(tenPast.saved[0].record!.remindTime, '14:10');
  assert.equal(tenPast.saved[0].changes.find(change => change.label === 'เตือนใน LINE')?.value, '11 ธ.ค. 2569 เวลา 14:10 น.');
  for (const bad of ['25:00', '14:7', '2:10']) assert.equal(okOf(await fixture().run({ remind_date: '2026-12-13', remind_time: bad })), false, bad);
  const past = await fixture().run({ remind_date: '2026-12-11', remind_time: '09:45' });
  assert.match(errorOf(past), /ผ่านไปแล้ว/);
  const noDate = await fixture().run({ remind_time: '15:30' });
  assert.match(errorOf(noDate), /วันที่เตือน/);
  const unlinked = await fixture({ lineUserId: null }).run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.match(errorOf(unlinked), /ยังไม่ได้เชื่อม LINE/);
  const inLine = await fixture({ lineUserId: null, channel: 'line' }).run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.equal(inLine.card?.kind, 'confirm', 'a message from LINE is from a linked account');
});

test('Free sets five timed reminders a month, Plus twenty, Pro and the trial no limit; the card says how many are left', async () => {
  assert.deepEqual(TIMED_REMINDER_LIMITS, { free: 5, plus: 20, pro: null });
  const five = ['02', '05', '08', '15', '20'].map((day, index) => timedJob(`f${index}`, `2026-12-${day}`));
  const free = await fixture({ tier: 'free', jobs: five }).run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.match(errorOf(free), /บัญชีนี้.*เดือนละ 5 ครั้ง/);
  const nextMonth = await fixture({ tier: 'free', jobs: five }).run({ remind_date: '2027-01-05', remind_time: '15:30' });
  assert.equal(nextMonth.card?.kind, 'confirm', 'a new month starts a new count');
  const lastOne = fixture({ tier: 'free', jobs: five.slice(0, 4) });
  assert.equal((await lastOne.run({ remind_date: '2026-12-13', remind_time: '15:30' })).card?.kind, 'confirm');
  assert.ok(lastOne.saved[0].changes.some(change => change.label === 'เหลือโควต้าเตือน' && change.value === '0 จาก 5 ครั้ง (เดือน ธ.ค.)'));
  const oneUsed = fixture({ tier: 'free', jobs: five.slice(0, 1) });
  await oneUsed.run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.ok(oneUsed.saved[0].changes.some(change => change.label === 'เหลือโควต้าเตือน' && change.value === '3 จาก 5 ครั้ง (เดือน ธ.ค.)'));
  const twenty = Array.from({ length: 20 }, (_, index) => timedJob(`p${index}`, '2026-12-25'));
  const plus = await fixture({ tier: 'plus', jobs: twenty }).run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.match(errorOf(plus), /บัญชีนี้.*เดือนละ 20 ครั้ง/);
  const proFixture = fixture({ tier: 'pro', jobs: [...twenty, ...twenty.map(job => ({ ...job, id: `${job.id}x` }))] });
  const pro = await proFixture.run({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.equal(pro.card?.kind, 'confirm');
  assert.ok(!proFixture.saved[0].changes.some(change => change.label === 'เหลือโควต้าเตือน'), 'no limit, no count');
  // Changing the time of a reminder already counted does not count it twice.
  const again = await fixture({ tier: 'free', jobs: [timedJob('a', '2026-12-02')] }).run({ remind_date: '2026-12-13', remind_time: '16:00' });
  assert.equal(again.card?.kind, 'confirm');
  assert.equal(timedReminderCount([timedJob('job', '2026-12-13'), timedJob('a', '2026-12-02')], '2026-12', 'job'), 1);
});

test('the trial counts as Pro; a lapsed account as Free', () => {
  const now = NOW.getTime();
  // An account from the 3-day trial days (2026-10-25 to 10-30), a day after it was made.
  assert.equal(reminderTier(undefined, '2026-10-26T00:00:00Z', Date.parse('2026-10-27T00:00:00Z')), 'pro');
  assert.equal(reminderTier(undefined, '2026-01-01T00:00:00Z', now), 'free');
  assert.equal(reminderTier({ status: 'active', plan: 'plus_monthly', current_period_end: '2027-01-01T00:00:00Z' }, '2026-01-01T00:00:00Z', now), 'plus');
});

function deps(overrides: Partial<JobReminderDependencies> & { due: { userId: string; job: ReminderJob }[] }) {
  const sent: { to: string; messages: LineMessage[] }[] = [];
  const claims = new Set<string>();
  const base: JobReminderDependencies = {
    now: () => new Date('2026-12-13T08:30:00Z'), // 15:30 Bangkok
    cronSecret: () => 'x',
    jobsAt: async () => overrides.due,
    accounts: async ids => new Map(ids.map(id => [id, { email: null, lineUserId: `L-${id}`, userName: 'มด' }])),
    plans: async () => new Map(),
    monthReminders: async () => new Map(),
    person: async () => ({ createdAt: '2026-12-10T00:00:00Z', paused: false }),
    claim: async key => (claims.has(key) ? false : (claims.add(key), true)),
    release: async key => { claims.delete(key); },
    sendLine: async (to, messages) => { sent.push({ to, messages }); return 'accepted'; },
  };
  return { deps: { ...base, ...overrides }, sent, claims };
}

const due = (userId: string, id: string, remindTime = '15:30', remindAt = '2026-12-13') =>
  ({ userId, job: { id, name: `งาน ${id}`, client: 'ลูกค้า ก', postDate: '2026-12-14', isPosted: false, remindAt, remindTime } });

test('at the time set, one LINE message per job, once a day', async () => {
  const { deps: d, sent } = deps({ due: [due('u1', 'a'), due('u1', 'b', '15:15'), due('u2', 'c', '15:45')] });
  const result = await sendJobReminders(d);
  assert.equal(result.sent, 2, '15:45 is not due yet at 15:30');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'L-u1');
  assert.equal(sent[0].messages.length, 2);
  const first = sent[0].messages[0] as { type: string; altText: string; contents: unknown };
  assert.equal(first.type, 'flex', 'a job not delivered yet comes with ส่งแล้ว / ยังไม่ส่ง');
  assert.equal(first.altText, 'คุณมด ถึงเวลาส่งงาน b ให้ลูกค้าแล้วนะครับ', 'spoken, not label lines; no clock, no client');
  assert.match(JSON.stringify(first.contents), /deliver:done:b/);
  assert.match(JSON.stringify(first.contents), /ยังไม่ส่ง/);
  const again = await sendJobReminders(d);
  assert.equal(again.sent, 0, 'the next run does not send the same reminder again');
  assert.equal(sent.length, 1);
});

test('a Free account past its five gets nothing more; a rejected push can be retried', async () => {
  const month = new Map([['u1', [
    ...[1, 2, 3, 4, 5].map(day => ({ id: `early${day}`, remindAt: `2026-12-0${day}`, remindTime: '09:00' })),
    { id: 'a', remindAt: '2026-12-13', remindTime: '15:30' }]]]);
  const free = deps({ due: [due('u1', 'a')], person: async () => ({ createdAt: '2026-01-01T00:00:00Z', paused: false }), monthReminders: async () => month });
  const result = await sendJobReminders(free.deps);
  assert.equal(result.sent, 0);
  assert.equal(result.skipped, 1);
  // LINE refuses the buttons: the words alone go at once.
  const tries: LineMessage[][] = [];
  const noButtons = deps({ due: [due('u1', 'a')], sendLine: async (_, messages) => (tries.push(messages), tries.length === 1 ? 'rejected' : 'accepted') });
  assert.equal((await sendJobReminders(noButtons.deps)).sent, 1);
  assert.equal(tries[1][0].type, 'text');
  // Refused both ways: the claim is released, so the next run tries again.
  let calls = 0;
  const flaky = deps({ due: [due('u1', 'a')], sendLine: async () => (++calls <= 2 ? 'rejected' : 'accepted') });
  assert.equal((await sendJobReminders(flaky.deps)).failed, 1);
  assert.equal((await sendJobReminders(flaky.deps)).sent, 1, 'the claim was released, so the next run sends it');
});

test('a quiet run costs one request; accounts without LINE or paused get nothing', async () => {
  assert.equal((await sendJobReminders(deps({ due: [] }).deps)).requests, 1);
  const noLine = deps({ due: [due('u1', 'a')], accounts: async () => new Map([['u1', { email: 'x', lineUserId: null }]]) });
  assert.equal((await sendJobReminders(noLine.deps)).skipped, 1);
  const paused = deps({ due: [due('u1', 'a')], person: async () => ({ paused: true }) });
  assert.equal((await sendJobReminders(paused.deps)).sent, 0);
});

test('a run sends this minute and the 45 before it; 14:10 goes at 14:10', async () => {
  assert.deepEqual(minuteWindow(new Date('2026-12-11T07:10:00Z')), { from: '13:25', to: '14:10' });
  assert.deepEqual(minuteWindow(new Date('2026-12-10T17:20:00Z')), { from: '00:00', to: '00:20' });
  const { deps: d, sent } = deps({ due: [due('u1', 'a', '14:10', '2026-12-11'), due('u1', 'b', '14:11', '2026-12-11')], now: () => new Date('2026-12-11T07:10:30Z') });
  assert.equal((await sendJobReminders(d)).sent, 1);
  assert.match((sent[0].messages[0] as { altText: string }).altText, /งาน a/);
  // A delivered job's reminder has no buttons.
  const done = jobReminderMessages([{ id: 'x', name: 'งาน x', isPosted: true, remindAt: '2026-12-11', remindTime: '14:10' }]);
  assert.equal(done[0].type, 'text');
});

test('more jobs than one push holds: four, then a line counting the rest', () => {
  const jobs = Array.from({ length: 7 }, (_, index) => ({ id: `j${index}`, name: `งาน ${index}`, remindAt: '2026-12-13', remindTime: '15:30' }));
  const messages = jobReminderMessages(jobs);
  assert.equal(messages.length, 5);
  assert.equal((messages[4] as { text: string }).text, 'และอีก 3 งานที่ให้เตือนตอนนี้ครับ ดูได้ในแอป');
  assert.deepEqual([...sendableReminders([timedJob('late', '2026-12-30'), timedJob('first', '2026-12-02'), timedJob('mid', '2026-12-10')], '2026-12', 2)], ['first', 'mid']);
});

test('the time said the way people say it', () => {
  const said = Object.fromEntries(['00:00', '01:00', '01:30', '06:00', '09:15', '12:00', '12:30', '13:00', '14:10', '15:30', '18:00', '18:45', '19:00', '20:30', '23:05']
    .map(time => [time, thaiClock(time)]));
  assert.deepEqual(said, {
    '00:00': 'เที่ยงคืน', '01:00': 'ตี 1', '01:30': 'ตี 1 ครึ่ง', '06:00': '6 โมงเช้า', '09:15': '9 โมง 15 นาที', '12:00': 'เที่ยง',
    '12:30': 'เที่ยงครึ่ง', '13:00': 'บ่ายโมง', '14:10': 'บ่าย 2 โมง 10 นาที', '15:30': 'บ่าย 3 โมงครึ่ง', '18:00': '6 โมงเย็น',
    '18:45': '6 โมง 45 นาที', '19:00': '1 ทุ่ม', '20:30': '2 ทุ่มครึ่ง', '23:05': '5 ทุ่ม 5 นาที',
  });
});

test('the reminder says exactly what it was set for, short, without the clock (owner, 2026-12-11: "ถึงเวลาทิ้งขยะแล้วนะครับ ... ต้องสั้นๆ")', () => {
  const job = { name: 'โปรเจกต์ A', remindAt: '2026-12-11', remindTime: '04:06', isPosted: false };
  for (const postDate of ['2026-12-11', '2026-12-12', '2026-12-09', '2026-12-20', null])
    assert.equal(plainReminderLine({ ...job, postDate }), 'ถึงเวลาส่งโปรเจกต์ A ให้ลูกค้าแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, name: 'ตัดต่อคลิปร้านกาแฟ' }), 'ถึงเวลาส่งงานตัดต่อคลิปร้านกาแฟให้ลูกค้าแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, name: 'งานตัดต่อ' }), 'ถึงเวลาส่งงานตัดต่อให้ลูกค้าแล้วนะครับ', 'งาน is not said twice');
  assert.equal(plainReminderLine({ ...job, name: 'Brand film' }), 'ถึงเวลาส่งงาน Brand film ให้ลูกค้าแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, remindKind: 'other', remindNote: 'ทิ้งขยะ' }), 'ถึงเวลาทิ้งขยะแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, remindKind: 'other', remindNote: 'เตือนให้ทิ้งขยะด้วยนะ' }), 'ถึงเวลาทิ้งขยะแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, remindKind: 'other', remindNote: 'ถึงเวลาทิ้งขยะแล้ว' }), 'ถึงเวลาทิ้งขยะแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, isPosted: true, postDate: '2026-12-11' }), 'ถึงเวลาโปรเจกต์ A แล้วนะครับ');
  for (const kind of ['deliver', 'payment', 'other']) {
    const line = plainReminderLine({ ...job, name: 'ตัดต่อคลิปรีวิวสินค้าสำหรับร้านกาแฟ', remindKind: kind, remindNote: 'โทรหาลูกค้า', pending: 8000 });
    assert.ok(line.length <= 90, line);
    assert.doesNotMatch(line, /ทวง|“|\(|โมง|04/, line);
  }
});

const trip = { id: 't', name: 'บินไปพิชชิ่งงานที่ญี่ปุ่น', client: 'ลูกค้า ก', type: 'ประชุม', note: 'โทร 081-234-5678 ก่อนขึ้นเครื่อง', remindAt: '2026-12-11', remindTime: '15:00', isPosted: false, postDate: '2026-12-11' };

test('เลขา is told the plain line and the job type, masked, never the time, the client, the amount or a person', () => {
  const facts = writerFacts(trip)!;
  assert.equal(facts, 'ข้อความหลัก: ถึงเวลาส่งงานบินไปพิชชิ่งงานที่ญี่ปุ่นให้ลูกค้าแล้วนะครับ\nประเภทงาน: ประชุม');
  assert.doesNotMatch(facts, /โมง|15|ลูกค้า ก|081/);
  assert.equal(writerFacts({ ...trip, name: 'ถ่ายงาน คุณสมชาย ใจดี' }), null, 'a name with a person in it is not sent');
  assert.doesNotMatch(writerFacts({ ...trip, isPosted: true, pending: 8000, remindKind: 'payment' })!, /8,000|฿/, 'no amount');
  assert.equal(writerFacts({ ...trip, remindTime: null }), null);
});

test('a joke goes out only short, with no figures, no clock and nothing forbidden', () => {
  for (const good of ['เรนเดอร์ทันใช่ไหมครับ 😏', 'เงินไม่เดินมาเองนะครับ', '“ขยะไม่เดินไปเองครับ”'])
    assert.ok(acceptReminderJoke(good), good);
  assert.equal(acceptReminderJoke('“ขยะไม่เดินไปเองครับ”'), 'ขยะไม่เดินไปเองครับ');
  for (const bad of ['-', '', 'ถึงเวลาส่งงานแล้วนะครับ', 'อีก 2 ชั่วโมงครับ', 'บ่ายโมงแล้วครับ', 'ไปทวงเลยครับ', 'มึงอย่าลืม', 'AI ช่วยเตือนครับ',
    'ส่งเลยครับ 😆😆', `ขอให้${'สนุก'.repeat(10)}ครับ`])
    assert.equal(acceptReminderJoke(bad), null, bad);
  assert.deepEqual(parseReminderLines('1| แรกครับ\n2) สองครับ\nอื่นๆ', 3), ['แรกครับ', 'สองครับ', null]);
  assert.deepEqual(parseReminderLines('ส่งเลยครับ', 1), ['ส่งเลยครับ']);
});

function fakeProvider(text: string, seen: ProviderRequest[]): Provider {
  return {
    name: 'gemini',
    run: async request => {
      seen.push(request);
      return { provider: 'gemini', model: request.model, text, usage: { inputTokens: 600, cachedInputTokens: 0, outputTokens: 120, thinkingTokens: 0 }, toolCalls: [], cards: [], steps: 1 };
    },
  };
}

test("one call for an account's jobs: the plain line, then the joke; a joke that fails the checks leaves the plain line alone", async () => {
  const edit = { id: 'e', name: 'ตัดต่อคลิปรีวิวสินค้า', type: 'ตัดต่อ', remindAt: '2026-12-11', remindTime: '18:00', isPosted: false, postDate: '2026-12-11' };
  const seen: ProviderRequest[] = [];
  const written = await writeReminderLines([trip, edit], {
    apiKey: 'test', provider: fakeProvider('1| เดินทางปลอดภัยนะครับ ✈️\n2| เรนเดอร์ 2 รอบครับ', seen),
  });
  assert.equal(seen.length, 1);
  assert.doesNotMatch(seen[0].turns[0].text, /ลูกค้า ก|081|มด/);
  assert.equal(written?.lines[0], 'ถึงเวลาส่งงานบินไปพิชชิ่งงานที่ญี่ปุ่นให้ลูกค้าแล้วนะครับ เดินทางปลอดภัยนะครับ ✈️');
  assert.equal(written?.lines[1], null, 'a number in the joke: the plain line alone');
  assert.ok((written?.costUsd ?? 0) > 0 && (written?.costUsd ?? 1) < 0.001, 'well under ฿0.03');
  assert.equal(await writeReminderLines([trip], { apiKey: undefined }), null, 'no key, no call');
  const broken: Provider = { name: 'gemini', run: async () => { throw new Error('down'); } };
  assert.equal(await writeReminderLines([trip], { apiKey: 'test', provider: broken }), null);
});

test("the sender uses เลขา's line, and the plain words when the writer has none", async () => {
  const line = 'ถึงเวลาส่งงาน a ให้ลูกค้าแล้วนะครับ ขอให้ลื่นไหลครับ';
  const withWriter = deps({ due: [due('u1', 'a')], write: async jobs => ({ lines: jobs.map(() => line), costUsd: 0.0005 }) });
  const result = await sendJobReminders(withWriter.deps);
  assert.equal(result.written, 1);
  assert.equal(result.aiCostUsd, 0.0005);
  assert.equal((withWriter.sent[0].messages[0] as { altText: string }).altText, `คุณมด ${line}`);
  assert.equal(result.requests, 4 + 1 + 1 + 2 + 1, 'the writer counts two requests');
  const failing = deps({ due: [due('u1', 'a')], write: async () => { throw new Error('down'); } });
  assert.equal((await sendJobReminders(failing.deps)).sent, 1);
  assert.equal((failing.sent[0].messages[0] as { altText: string }).altText, 'คุณมด ถึงเวลาส่งงาน a ให้ลูกค้าแล้วนะครับ');
});

test("a reminder moved to another minute the same day is sent again (owner, 2026-12-11: \"มันแจ้งแค่รอบเดียว\")", async () => {
  let time = '03:21';
  const claims = new Set<string>();
  const sent: LineMessage[][] = [];
  const at = (iso: string) => deps({ due: [], now: () => new Date(iso), jobsAt: async () => [due('u1', 'e', time, '2026-12-11')],
    claim: async key => (claims.has(key) ? false : (claims.add(key), true)), sendLine: async (_, messages) => (sent.push(messages), 'accepted') });
  assert.equal((await sendJobReminders(at('2026-12-10T20:21:00Z').deps)).sent, 1, '03:21');
  assert.equal((await sendJobReminders(at('2026-12-10T20:22:00Z').deps)).sent, 0, 'the same time is not sent twice');
  time = '03:26';
  assert.equal((await sendJobReminders(at('2026-12-10T20:26:00Z').deps)).sent, 1, 'moved to 03:26: sent at 03:26');
  assert.equal(sent.length, 2);
});

test('a new job can carry its reminder on the same card; a job spelt another way is found', async () => {
  const f = fixture({ jobs: [{ ...timedJob('ev', '2026-12-30'), name: 'อิเวนต์' }] });
  const add = (args: Record<string, unknown>) => createToolbox(f.context)({ id: 'call', name: 'propose_add_job', args: { name: 'ออกอีเว้น', value: 1000, client: 'ไม่ระบุ',
    delivered: true, delivery_date: '2026-12-11', payment_status: 'paid', paid_date: '2026-12-11', wht_rate: 0, ...args } });
  const reply = await add({ remind_time: '15:20' });
  assert.equal(reply.card?.kind, 'confirm');
  const proposal = f.saved.at(-1)!;
  assert.deepEqual([proposal.record?.remindAt, proposal.record?.remindTime], ['2026-12-11', '15:20'], 'a time alone is today');
  assert.ok(proposal.changes.some(change => change.label === 'เตือนใน LINE' && change.value === '11 ธ.ค. 2569 เวลา 15:20 น.'));
  assert.match(errorOf(await add({ remind_time: '09:00' })), /ผ่านไปแล้ว/, '09:00 has passed at 10:00');
  const noReminder = await add({});
  assert.equal(noReminder.card?.kind, 'confirm');
  assert.equal(f.saved.at(-1)!.record?.remindTime, undefined);
  const found = await createToolbox(f.context)({ id: 'call', name: 'search_jobs', args: { query: 'อีเวนต์' } });
  assert.equal(JSON.stringify(found.result).includes('อิเวนต์'), true, JSON.stringify(found.result).slice(0, 200));
});

test('a reminder says what it is about: the work, the client\'s money, or the person\'s own words (owner, 2026-12-11)', () => {
  // Unchosen (set before there was a choice): the work while it is not delivered, then its money.
  assert.equal(reminderKindOf({ isPosted: false, pending: 5000 }), 'deliver');
  assert.equal(reminderKindOf({ isPosted: true, pending: 5000 }), 'payment');
  assert.equal(reminderKindOf({ isPosted: true, pending: 0 }), 'other');
  assert.equal(reminderKindOf({ remindKind: 'payment', isPosted: false }), 'payment');
  assert.equal(reminderKindOf({ remindKind: 'nonsense', isPosted: false }), 'deliver');
  assert.deepEqual([reminderKindWords('deliver'), reminderKindWords('payment'), reminderKindWords('other', 'โทรหาลูกค้า'), reminderKindWords('other')],
    ['ส่งงาน', 'ลูกค้าชำระเงิน', 'โทรหาลูกค้า', 'เรื่องอื่น']);
  const job = { name: 'ตัดต่อคลิปรีวิวสินค้า', remindAt: '2026-12-11', remindTime: '10:00', isPosted: true, pending: 5000 };
  assert.equal(plainReminderLine({ ...job, remindKind: 'payment' }), 'ถึงเวลาตามเงินค่างานตัดต่อคลิปรีวิวสินค้าแล้วนะครับ ยอดค้างรับ ฿5,000');
  assert.equal(plainReminderLine({ ...job, remindKind: 'other', remindNote: 'อย่าลืมโทรหาลูกค้าด้วย' }), 'ถึงเวลาโทรหาลูกค้าแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, remindKind: 'other' }), 'ถึงเวลางานตัดต่อคลิปรีวิวสินค้าแล้วนะครับ');
  assert.equal(plainReminderLine({ ...job, isPosted: false, postDate: '2026-12-11', remindKind: 'deliver' }), 'ถึงเวลาส่งงานตัดต่อคลิปรีวิวสินค้าให้ลูกค้าแล้วนะครับ');
  // เลขา's writer is shown the line itself, the person's own words in it.
  assert.match(writerFacts({ ...job, remindKind: 'other', remindNote: 'เตรียมกล้อง 2 ตัว' })!, /ข้อความหลัก: ถึงเวลาเตรียมกล้อง 2 ตัวแล้วนะครับ/);
});

test('each kind has its own LINE buttons: ส่งแล้ว for the work, ได้รับแล้ว for the money (the next installment), none for the rest', () => {
  const data = (message: LineMessage): string[] => JSON.stringify(message).match(/"data":"[^"]+"/g) ?? [];
  const work = jobReminderBubble('x', { id: 'j1', name: 'งาน', isPosted: false, pending: 1000, remindKind: 'deliver' });
  assert.ok(data(work).some(item => item.includes('deliver')), JSON.stringify(work).slice(0, 300));
  const money = jobReminderBubble('x', { id: 'j1', name: 'งาน', isPosted: true, pending: 1000, remindKind: 'payment' });
  assert.ok(data(money).includes('"data":"due:paid:j1"'), JSON.stringify(data(money)));
  const split = jobReminderBubble('x', { id: 'j1', name: 'งาน', isPosted: true, pending: 1000, remindKind: 'payment',
    installments: [{ id: 'i1', status: 'paid', dueDate: '2026-12-01' }, { id: 'i3', status: 'pending', dueDate: '2026-12-30' }, { id: 'i2', status: 'pending', dueDate: '2026-12-15' }] });
  assert.ok(data(split).includes('"data":"due:paid:j1:i2"'), JSON.stringify(data(split)));
  assert.equal(jobReminderBubble('x', { id: 'j1', name: 'งาน', isPosted: true, pending: 0, remindKind: 'payment' }).type, 'text', 'paid already: words only');
  assert.equal(jobReminderBubble('x', { id: 'j1', name: 'งาน', isPosted: false, pending: 1000, remindKind: 'other' }).type, 'text');
  assert.equal(jobReminderBubble('x', { id: 'j1', name: 'งาน', isPosted: true, pending: 1000, remindKind: 'payment' }, false).type, 'text', 'LINE refused buttons');
});

test('เลขา sets what a reminder is about on the card, keeps it with the time, and clears it with the time', async () => {
  const f = fixture();
  const edit = (args: Record<string, unknown>) => createToolbox(f.context)({ id: 'call', name: 'propose_edit_job', args: { job_id: 'job', ...args } });
  await edit({ remind_date: '2026-12-13', remind_time: '15:30', remind_kind: 'payment' });
  let proposal = f.saved.at(-1)!;
  assert.deepEqual([proposal.record?.remindKind, proposal.record?.remindNote], ['payment', null]);
  assert.ok(proposal.changes.some(change => change.label === 'เตือนเรื่อง' && change.value === 'ลูกค้าชำระเงิน'));
  // Words alone mean "something else".
  await edit({ remind_date: '2026-12-13', remind_time: '15:30', remind_note: 'โทรหาลูกค้า' });
  proposal = f.saved.at(-1)!;
  assert.deepEqual([proposal.record?.remindKind, proposal.record?.remindNote], ['other', 'โทรหาลูกค้า']);
  assert.ok(proposal.changes.some(change => change.label === 'เตือนเรื่อง' && change.value === 'โทรหาลูกค้า'));
  // Unsaid: the job is not delivered, so the work.
  await edit({ remind_date: '2026-12-13', remind_time: '15:30' });
  assert.equal(f.saved.at(-1)!.record?.remindKind, 'deliver');
  assert.match(errorOf(await edit({ remind_date: '2026-12-13', remind_time: '15:30', remind_kind: 'lunch' })), /deliver, payment หรือ other/);
  // "other" with nothing said is refused: the words are what the reminder says (owner, 2026-12-11).
  const before = f.saved.length;
  assert.match(errorOf(await edit({ remind_date: '2026-12-13', remind_time: '15:30', remind_kind: 'other' })), /remind_note/);
  assert.equal(f.saved.length, before, 'no card');
  // Only the kind, on a job whose reminder is already timed.
  const timed = fixture({ jobs: [] });
  const first = (timed.context.user.jobs as unknown as Record<string, unknown>[])[0];
  first.remindAt = '2026-12-13';
  first.remindTime = '15:30';
  await createToolbox(timed.context)({ id: 'call', name: 'propose_edit_job', args: { job_id: 'job', remind_kind: 'payment' } });
  assert.deepEqual([timed.saved.at(-1)!.record?.remindTime, timed.saved.at(-1)!.record?.remindKind], ['15:30', 'payment']);
  await createToolbox(timed.context)({ id: 'call', name: 'propose_edit_job', args: { job_id: 'job', remind_time: '' } });
  assert.deepEqual([timed.saved.at(-1)!.record?.remindTime, timed.saved.at(-1)!.record?.remindKind, timed.saved.at(-1)!.record?.remindNote], [null, null, null]);
  // A new job's reminder can say it too.
  await createToolbox(f.context)({ id: 'call', name: 'propose_add_job', args: { name: 'ถ่ายรูปสินค้า', value: 3000, client: 'ไม่ระบุ', delivered: true,
    delivery_date: '2026-12-11', payment_status: 'unpaid', credit_term_days: 0, wht_rate: 0, remind_time: '15:20', remind_kind: 'payment' } });
  assert.deepEqual([f.saved.at(-1)!.record?.remindTime, f.saved.at(-1)!.record?.remindKind], ['15:20', 'payment']);
});

// Owner, 2027-01-02: "แบบซื้อขาดไม่มีแจ้งเตือนผ่าน LINE แต่ถ้าเพิ่มเว็บไว้หน้าจอโฮมและเปิดแจ้งเตือน ให้แจ้งเตือนผ่านเว็บได้".
test('no LINE, or a new account on the free website: the reminder comes to the devices with web notifications on, once', async () => {
  const phone = { endpoint: 'https://fcm.googleapis.com/a', p256dh: 'p', auth: 'a', at: '' };
  const pushes: { to: string; title: string; body: string; url: string }[] = [];
  const kept: string[][] = [];
  const web = (overrides: Partial<JobReminderDependencies> = {}) => deps({ due: [due('u1', 'a', '15:30', '2027-01-12')], now: () => new Date('2027-01-12T08:30:00Z'),
    person: async () => ({ createdAt: '2027-01-03T02:00:00Z', paused: false }),
    devices: async () => [phone, { ...phone, endpoint: 'https://fcm.googleapis.com/b', detail: false }, { ...phone, endpoint: 'https://fcm.googleapis.com/gone' }],
    push: async (device, message) => { if (device.endpoint.endsWith('gone')) return 'gone'; pushes.push({ to: device.endpoint.at(-1)!, ...message }); return 'sent'; },
    keepDevices: async (_user, devices) => { kept.push(devices.map(device => device.endpoint.at(-1)!)); }, ...overrides });
  const locked = web();
  const result = await sendJobReminders(locked.deps);
  assert.equal(result.pushed, 1);
  assert.equal(locked.sent.length, 0, 'nothing in LINE: it is Pro\'s for an account made since 3 January');
  assert.deepEqual(pushes.map(push => push.to), ['a', 'b']);
  assert.match(pushes[0].body, /งาน a/);
  assert.equal(pushes[0].url, '/jobs?job=a');
  assert.doesNotMatch(pushes[1].body, /งาน a/, 'a device that hides details is told no name');
  assert.deepEqual(kept, [['a', 'b']], 'a device that is gone is dropped');
  assert.equal((await sendJobReminders(locked.deps)).pushed, 0, 'once');
  // Pro has LINE.
  const pro = web({ plans: async () => new Map([['u1', { status: 'active', plan: 'pro_monthly', current_period_end: '2027-02-01T00:00:00Z' }]]) });
  assert.equal((await sendJobReminders(pro.deps)).sent, 1);
  assert.equal(pro.sent.length, 1);
  // The first week, and an account from before: LINE as always; an account without LINE gets it on its devices.
  const day = { due: [due('u1', 'a', '15:30', '2027-01-06')], now: () => new Date('2027-01-06T08:30:00Z') };
  assert.equal((await sendJobReminders(web({ person: async () => ({ createdAt: '2026-10-31T00:00:00Z', paused: false }) }).deps)).sent, 1);
  assert.equal((await sendJobReminders(web(day as never).deps)).sent, 1);
  assert.equal((await sendJobReminders(web({ ...day, accounts: async () => new Map([['u1', { email: 'x', lineUserId: null }]]) } as never).deps)).pushed, 1);
  // Nothing arrived: the next run tries again.
  const off = web({ push: async () => 'failed' });
  assert.equal((await sendJobReminders(off.deps)).pushed, 0);
  assert.equal(off.claims.size, 0);
});
