import assert from 'node:assert/strict';
import test from 'node:test';
import { greetingLetters, letterParts } from '../backend/src/handlers/line-broadcast.ts';
import { GREETING_EVE_KEEP, sendFestivalGreeting, type GreetingDependencies } from '../backend/src/services/lineFestivals.ts';
import { EVERY_MINUTE, scheduledPaths } from '../cloudflare/schedule.ts';
import { greetingDue, greetingSaid, nextGreetings } from '../shared/festivals.ts';
import { newYearWish, wishAddress, wishTone, workWish, type WishPerson } from '../shared/newYearWishes.ts';
import { OCCUPATIONS, WORK_TYPES } from '../shared/onboarding.ts';
import { TALK_MODES } from '../shared/talkStyle.ts';

// Owner, 2026-12-31: "ทำคำอวยพรปีใหม่แล้วก็ส่งให้กับทุกๆคน ... ให้มันเข้ากับสไตล์ทุกๆคนแล้วก็เรียกชื่อของทุกคนด้วยแล้วอวยพรตอนนี้เลย".
const at = (local: string) => new Date(`${local}+07:00`);
const EVENING = at('2026-12-31T19:10:20');
const learned = (patch: object) => ({ n: 40, blunt: 0, polite: 0, casual: 0, laugh: 0, emoji: 0, short: 0, ...patch });

test('the name: what people call them, a shop as it is, nothing when it is not clearly a name', () => {
  const said: [unknown, string | null][] = [
    ['ฝน', 'คุณฝน'], ['Fern', 'คุณ Fern'], ['คุณ เมย์', 'คุณเมย์'], ['สมชาย ใจดี', 'คุณสมชาย'], ['นายสมชาย ใจดี', 'คุณสมชาย'], ['นางสาว มาลี ดีใจ', 'คุณมาลี'],
    ['🌸ฝน🌸', 'คุณฝน'], ['𝓕𝓮𝓻𝓷 ♡', 'คุณ Fern'], ['น้ำ', 'คุณน้ำ'], ['พี่ต้น', 'พี่ต้น'], ['น้อง ฝน', 'น้องฝน'], ['ครูแอน ภาษาไทย', 'ครูแอน'], ['หมอก', 'คุณหมอก'],
    ['ร้านบ้านสวน', 'ร้านบ้านสวน'], ['Moon Studio', 'Moon Studio'], ['Ploy_99', 'คุณ Ploy'],
    ['ผู้ใช้ LINE', null], ['Unknown account', null], ['somchai1998', null], ['a@b.co', null], ['🌸', null], ['ก', null], ['อย่าทักถ้าไม่สนิท', null],
    ['ขอให้ทุกวันเป็นวันที่ดีนะ', null], ['田中', null], ['', null], [undefined, null], [42, null],
  ];
  for (const [raw, address] of said) assert.equal(wishAddress(raw), address, String(raw));
});

test('the tone: the way they chose, else the way they type once known, else polite and warm', () => {
  assert.equal(wishTone({}), 'warm');
  assert.equal(wishTone({ talkLearned: { ...learned({ blunt: 1, laugh: 1 }), n: 9 } }), 'warm');
  assert.equal(wishTone({ talkLearned: learned({ polite: 0.8 }) }), 'polite');
  assert.equal(wishTone({ talkLearned: learned({ casual: 0.5 }) }), 'casual');
  assert.equal(wishTone({ talkLearned: learned({ blunt: 0.6 }) }), 'casual');
  assert.equal(wishTone({ talkLearned: learned({ blunt: 0.6, laugh: 0.4 }) }), 'playful');
  assert.equal(wishTone({ talkMode: 'polite', talkLearned: learned({ blunt: 1, laugh: 1 }) }), 'polite');
  assert.equal(wishTone({ talkMode: 'playful' }), 'playful');
});

test('every message there can be: polite, short, the name in it, nothing sold, nothing personal asked', () => {
  const people: Omit<WishPerson, 'id'>[] = [];
  const works = [...OCCUPATIONS.map(item => ({ occupations: [item.id], work_type: 'freelance' })), ...WORK_TYPES.map(item => ({ occupations: [], work_type: item.id })), undefined];
  for (const onboarding of works) for (const talkMode of TALK_MODES) for (const talkLearned of [undefined, learned({ emoji: 0.9, short: 0.9, casual: 0.6 }), learned({ emoji: 0.9, blunt: 0.6, laugh: 0.6 })]) people.push({ name: 'กขคงจฉชซฌญฎฏฐฑ', talkMode, talkLearned, onboarding });
  const seen = new Set<string>();
  for (const eve of [true, false]) for (const person of people) for (let id = 0; id < 12; id += 1) seen.add(newYearWish({ ...person, id: `p${id}` }, 2027, eve));
  assert.ok(seen.size > 250, String(seen.size));
  for (const text of seen) {
    assert.ok([...text].length <= 230, text);
    assert.match(text, /^สวัสดีปีใหม่(?:ล่วงหน้า)?ครับ คุณกขคงจฉชซฌญฎฏฐฑ\n/, text);
    assert.match(text, /ครับ(?: 555)?(?: 🎉)?$/, text);
    assert.doesNotMatch(text, /🐿|https?:|โปร|Pro|Plus|ราคา|สมัคร|แฟน|ลงทุน|เหล้า|กู|มึง|undefined|null| {2}/, text);
    assert.ok((text.match(/\p{Extended_Pictographic}/gu) ?? []).length <= 1, text);
    assert.equal(/ล่วงหน้า/.test(text), /ปีหน้า/.test(text), text);
    assert.doesNotMatch(text, /[a-z](?:นะครับ|ครับ)/, text);
  }
  assert.ok(newYearWish({ id: 'x' }, 2027, true).startsWith('สวัสดีปีใหม่ล่วงหน้าครับ\n'));
  assert.notEqual(workWish({ occupations: ['photo_video'] }), workWish({ occupations: ['trade_owner'] }));
  assert.equal(workWish({ occupations: ['constructor'], work_type: 'toString' }), workWish(null));
});

test('New Year 2027 goes out that evening; the morning is there only for an evening that could not send', async () => {
  assert.equal(greetingDue(at('2026-12-31T18:49:00')), null);
  assert.deepEqual([greetingDue(EVENING)?.id, greetingDue(EVENING)?.eve], ['greeting-newyear-2027', true]);
  assert.equal(greetingDue(at('2026-12-31T22:30:00')), null);
  assert.deepEqual([greetingDue(at('2027-01-01T07:50:20'))?.id, greetingDue(at('2027-01-01T07:50:20'))?.eve], ['greeting-newyear-2027', undefined]);
  const listed = nextGreetings(at('2026-12-31T12:00:00'))[0]!;
  assert.deepEqual([listed.name, listed.sendAt], ['วันขึ้นปีใหม่', at('2026-12-31T18:50:00').toISOString()]);
  assert.deepEqual(scheduledPaths(EVERY_MINUTE, Date.parse(listed.sendAt)), ['/api/send-job-reminders']);
  // เลขา knows what "เช่นกันครับ" answers from then until the end of New Year's Day.
  assert.equal(greetingSaid(at('2026-12-31T18:00:00')), null);
  assert.match(greetingSaid(EVENING)!.body, /ล่วงหน้า/);
  assert.ok(greetingSaid(at('2026-12-31T23:30:00')) && greetingSaid(at('2027-01-01T06:00:00')) && !greetingSaid(at('2027-01-02T06:00:00')));

  const claims = new Set<string>(), sent: string[] = [];
  let left: number | null = 10 + GREETING_EVE_KEEP - 1;
  const deps: GreetingDependencies = {
    claim: async key => !claims.has(key) && Boolean(claims.add(key)), release: async key => { claims.delete(key); },
    owner: async () => ({ userId: 'owner', off: [] }), letters: async greeting => Array.from({ length: 10 }, (_, index) => ({ to: `U${index}`, body: `${greeting.eve ? 'eve' : 'day'} ${index}` })),
    allowance: async () => left, send: async (_owner, _greeting, letters) => { sent.push(...letters.map(letter => letter.body)); return letters.length; },
    missed: async () => { throw new Error('not on the eve'); }, tellOwner: async () => undefined,
  };
  // Too little of the month's allowance left tonight: nothing goes out and the morning, a new month, may still send.
  assert.equal(await sendFestivalGreeting(EVENING, deps), null);
  assert.equal(claims.size, 0);
  left = 10 + GREETING_EVE_KEEP;
  assert.equal((await sendFestivalGreeting(EVENING, deps))?.delivered, 10);
  assert.equal(await sendFestivalGreeting(at('2026-12-31T19:11:20'), deps), null);
  assert.equal(await sendFestivalGreeting(at('2027-01-01T07:50:20'), deps), null);
  assert.equal(sent.length, 10);
  assert.ok(sent.every(body => body.startsWith('eve')));
});

test('the letters: each account’s own name, talk and work; one call a wording, the rest get the general words', async () => {
  const U = (n: number) => `U${String(n).padStart(32, '0')}`;
  const asked: string[] = [];
  const table = (name: string, data: unknown[]) => {
    const chain: any = { select: (columns: string) => { asked.push(`${name} ${columns}`); return chain; }, not: () => chain, order: () => chain,
      limit: async () => ({ data, error: null }), range: async () => ({ data, error: null }), in: async () => ({ data, error: null }) };
    return chain;
  };
  const db = { from: (name: string) => table(name, name === 'cashflow_account_pauses' ? [{ user_id: 'c' }] : name === 'cashflow_profiles'
    ? [{ user_id: 'a', display_name: 'ฝน' }, { user_id: 'b', display_name: 'ผู้ใช้ LINE' }]
    : [{ user_id: 'a', onboarding: { occupations: ['photo_video'] }, notif_settings: { lineUserId: U(1), talkMode: 'casual' } },
      { user_id: 'b', onboarding: null, notif_settings: { lineUserId: U(2) } }, { user_id: 'c', notif_settings: { lineUserId: U(3) } },
      { user_id: 'd', notif_settings: { lineUserId: U(4), reengageOff: true } }]) } as never;
  const letters = await greetingLetters(db, greetingDue(EVENING)!);
  assert.deepEqual(letters.map(letter => letter.to), [U(1), U(2)]);
  assert.match(letters[0]!.body, /^สวัสดีปีใหม่ล่วงหน้าครับ คุณฝน\n[^]*ลูกค้าเลือกรูปไว/);
  assert.match(letters[1]!.body, /^สวัสดีปีใหม่ล่วงหน้าครับ\n/);
  assert.ok(asked.some(line => line.includes('onboarding:settings->onboarding')));
  // Another festival keeps its one message for everyone.
  const songkran = nextGreetings(at('2027-04-01T09:00:00'))[0]!;
  assert.deepEqual([...new Set((await greetingLetters(db, songkran)).map(letter => letter.body))], [songkran.body]);

  const many = ['ก', 'ข', 'ก', 'ค', 'ง'].map((body, index) => ({ to: U(index), body }));
  assert.deepEqual(letterParts(many, 'รวม', 2), [{ body: 'ก', to: [U(0), U(2)] }, { body: 'ข', to: [U(1)] }, { body: 'รวม', to: [U(3), U(4)] }]);
  assert.deepEqual(letterParts(many, 'รวม', -5), [{ body: 'รวม', to: [U(0), U(2), U(1), U(3), U(4)] }]);
  assert.deepEqual(letterParts(Array.from({ length: 1100 }, (_, index) => ({ to: U(index), body: 'ก' })), 'รวม', 1).map(part => part.to.length), [500, 500, 100]);
});
