import test from 'node:test';
import assert from 'node:assert/strict';
import { closedInLine, inNoticeWeek, proOnlyText, salesNotice, salesNoticeText, type LineSalesDeps } from '../backend/src/services/lineSales';
import { LINE_IS_PRO_TEXT, buildLineNotice } from '../backend/src/services/lineLinkCards';
import type { PlanTier } from '../shared/plans';

// LINE in the sales system (owner, 2027-01-02): LINE is Pro's, said at once; a week's notice; from Monday 11 January 2027 an
// account without Pro is told so in place of เลขา (shared/salesSystem.ts, backend/src/services/lineSales.ts).

process.env.APP_URL = 'https://krarok.com';
process.env.LIFF_ID = '1234567890-abcdEFGH';
const BEFORE = new Date('2027-01-03T12:00:00+07:00'), WEEK = new Date('2027-01-06T12:00:00+07:00'), LOCKED = new Date('2027-01-11T00:00:00+07:00');

function fixture({ tier = 'free', licence = false, fail = false }: { tier?: PlanTier; licence?: boolean; fail?: boolean } = {}) {
  const marks = new Set<string>();
  let reads = 0;
  const deps: LineSalesDeps = {
    open: async () => { reads += 1; if (fail) throw new Error('down'); return tier !== 'free'; },
    licence: async () => licence, tier: async () => { reads += 1; return tier; },
    claim: async key => (marks.has(key) ? false : (marks.add(key), true)),
  };
  return { deps, marks, reads: () => reads };
}

test('before the lock LINE answers everyone, and nothing is read to find out', async () => {
  const { deps, reads } = fixture();
  for (const now of [BEFORE, WEEK, new Date(LOCKED.getTime() - 1)]) assert.equal(await closedInLine('u', now, deps), null);
  assert.equal(reads(), 0);
});

test('from the lock: Pro, Plus and the free week go on; the others read what LINE needs, with the plan cards once a day', async () => {
  for (const tier of ['pro', 'plus'] as const) assert.equal(await closedInLine('u', LOCKED, fixture({ tier }).deps), null, tier);
  const { deps } = fixture();
  const first = (await closedInLine('u', LOCKED, deps))!;
  assert.deepEqual(first.map(message => message.type), ['text', 'flex']);
  assert.equal((first[0] as { text: string }).text, proOnlyText(false));
  assert.match(proOnlyText(false), /ข้อมูลเดิมของคุณยังอยู่ครบ/);
  assert.deepEqual((await closedInLine('u', new Date(LOCKED.getTime() + 3600_000), deps))!.map(message => message.type), ['text'], 'the same day: the words alone');
  assert.equal((await closedInLine('u', new Date(LOCKED.getTime() + 86_400_000), deps))!.length, 2, 'the next day: with the cards');
  // Someone who bought ซื้อขาด is never told that they have to pay: the website is theirs.
  const owner = (await closedInLine('u', LOCKED, fixture({ licence: true }).deps))!;
  assert.match((owner[0] as { text: string }).text, /ใช้งานบนเว็บได้เต็มรูปแบบ/);
});

test('a plan that cannot be read never turns anyone away, and the switch on the server opens LINE again', async () => {
  const log = console.error; console.error = () => undefined;
  try { assert.equal(await closedInLine('u', LOCKED, fixture({ fail: true }).deps), null); } finally { console.error = log; }
  process.env.KRAROK_SALES_LOCK = 'off';
  try {
    assert.equal(await closedInLine('u', LOCKED, fixture().deps), null);
    assert.equal(inNoticeWeek(WEEK), false);
  } finally { delete process.env.KRAROK_SALES_LOCK; }
});

test('the notice: 4 to 10 January only, once a person, never to someone who has paid or is in the free week', async () => {
  const { deps } = fixture();
  assert.deepEqual(await salesNotice('n1', BEFORE, deps), []);
  assert.deepEqual(await salesNotice('n1', LOCKED, deps), []);
  const shown = await salesNotice('n1', WEEK, deps);
  assert.deepEqual(shown.map(message => message.type), ['text', 'flex']);
  assert.deepEqual(await salesNotice('n1', new Date(WEEK.getTime() + 86_400_000), deps), []);
  // Another Worker, which has not told them itself: the kept mark answers.
  assert.deepEqual(await salesNotice('n2', WEEK, { ...deps, claim: async () => false }), []);
  assert.deepEqual(await salesNotice('n3', WEEK, fixture({ tier: 'pro' }).deps), []);
  assert.deepEqual(await salesNotice('n4', WEEK, fixture({ licence: true }).deps), []);
});

test('the notice says the day, both prices, the sale and that LINE is not in ซื้อขาด', () => {
  const text = salesNoticeText();
  for (const part of [/วันจันทร์ที่ 11 มกราคม/, /ซื้อขาด ฿99 จ่ายครั้งเดียว/, /ภายในวันที่ 10 มกราคม ราคา ฿69/, /Pro ฿169 ต่อเดือน/, /ไม่รวมในแบบซื้อขาด/, /ข้อมูลเดิมยังเปิดดูได้/]) assert.match(text, part);
});

test('whoever adds LINE reads at once that it is Pro\'s, and a newcomer that the first week is free', () => {
  assert.match(JSON.stringify(buildLineNotice({ liffId: 'L' })), new RegExp(`${LINE_IS_PRO_TEXT} สมาชิกใหม่ใช้ Pro ได้ฟรี 7 วัน`));
  const again = JSON.stringify(buildLineNotice({ liffId: 'L', linked: true }));
  assert.ok(again.includes(LINE_IS_PRO_TEXT));
  assert.doesNotMatch(again, /ฟรี 7 วัน/);
});
