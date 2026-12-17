import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStartSteps, handleStartTap, oldAnswer, startSteps, startStepsAfterFirst, startStepsFor, type StartDeps, type StartState } from '../backend/src/services/lineStartSteps.js';
import { nextQuestion, type NudgeState } from '../backend/src/services/lineNudges.js';
import { lineEventCommand } from '../backend/src/handlers/line-webhook.js';

// เริ่มใช้งาน (owner, 2026-12-04: the start card; 2026-12-17: the old-records step taken out, "ตัดคำถามเรื่องมีข้อมูลอยู่แล้วไหม
// ...ออกจากตอนสมัคร"): three steps, all typed or sent in the chat. A tap on an old card's step-2 buttons still answers.

process.env.APP_URL = 'https://cards.example.com';
const LIFF = '1234567890-abcdefgh';
const fresh: StartState = { old: null, records: 0, slips: 0 };
const json = (value: unknown) => JSON.stringify(value);
const footer = (card: any) => (card.contents.footer?.contents ?? []) as any[];

test('a new account: 1 of 3 done, the next step is a first job typed in the chat, nothing about old records or a sheet', () => {
  const card = buildStartSteps(fresh, LIFF) as any;
  assert.match(card.altText, /ทำแล้ว 1 จาก 3 ขั้น/);
  assert.match(json(card), /เริ่มใช้งาน 3 ขั้น/);
  // Step 2 is typed in the chat: no button, the job example to type.
  assert.equal(card.contents.footer, undefined);
  assert.match(json(card), /ลองพิมพ์งานแรกในแชทนี้/);
  assert.match(json(card), /“ตัดต่อคลิป 2,000 ส่งศุกร์”/);
  assert.doesNotMatch(json(card), /ข้อมูลเก่า|Google Sheets|start:old/);
  assert.ok(!/\p{Extended_Pictographic}/u.test(json(card).replace('✓', '')));
});

test('steps tick themselves from the records: the next step brings its own button', () => {
  const slip = buildStartSteps({ old: null, records: 3, slips: 0 }, LIFF) as any;
  assert.match(slip.altText, /ทำแล้ว 2 จาก 3/);
  assert.ok(decodeURIComponent(footer(slip)[0].action.uri).includes('/assistant?attach=slips'));
  const all = buildStartSteps({ old: null, records: 3, slips: 1 }, LIFF) as any;
  assert.match(all.altText, /ครบ 3 ขั้นแล้ว/);
  assert.deepEqual(startSteps({ old: null, records: 3, slips: 1 }).map(step => step.done), [true, true, true]);
  assert.deepEqual(startSteps(fresh).map(step => step.id), ['linked', 'record', 'slip']);
});

test('an old card\'s step-2 buttons still answer: a file, Google Sheets on every plan, or a fresh start', () => {
  const connect = () => ({ type: 'text', text: 'CONNECT' }) as any;
  for (const tier of ['pro', 'plus', 'free'] as const) assert.equal((oldAnswer('sheets', tier, connect)[0] as any).text, 'CONNECT');
  assert.match((oldAnswer('excel', 'free', connect)[0] as any).text, /โปรแกรมไหนก็ได้ครับ Export/);
  assert.match((oldAnswer('none', 'free', connect)[0] as any).text, /พิมพ์รายการแรกในแชทนี้ได้เลย/);
});

function deps(over: Partial<StartDeps> & { start?: StartState } = {}) {
  const saved: string[] = [];
  const marked: string[] = [];
  const value: StartDeps = {
    userOf: async () => 'user-1',
    state: async () => over.start ?? fresh,
    saveOld: async (_id, place) => { saved.push(place); },
    markFirstShown: async id => { marked.push(id); },
    tier: async () => 'free',
    connectSheet: () => ({ type: 'text', text: 'CONNECT' }),
    ...over,
  };
  return { value, saved, marked };
}

test('an old step-2 tap is kept, answered, and the card comes back', async () => {
  const d = deps();
  const answer = await handleStartTap('U1', 'start:old:none', d.value) as any[];
  assert.deepEqual(d.saved, ['none']);
  assert.equal(answer.length, 2);
  assert.match(answer[1].altText, /ทำแล้ว 1 จาก 3/);
  assert.equal(await handleStartTap('U1', 'start:old:../../x', d.value), null);
  assert.equal(await handleStartTap('U1', 'start:old:excel', deps({ userOf: async () => null }).value), null);
  // The postback reaches the handler; anything else shaped like it does not.
  const event = (data: string) => ({ type: 'postback' as const, source: { type: 'user' as const, userId: 'U1' }, postback: { data } });
  assert.equal(lineEventCommand(event('start:old:sheets')), 'start:old:sheets');
  assert.equal(lineEventCommand(event('start:old:all')), null);
});

test('after the first record the card comes once; later saves and failed reads send nothing', async () => {
  const first = deps({ start: { old: null, records: 1, slips: 0 } });
  const card = await startStepsAfterFirst('U1', first.value) as any;
  assert.match(card.altText, /ทำแล้ว 2 จาก 3/);
  assert.deepEqual(first.marked, ['user-1']);
  assert.equal(await startStepsAfterFirst('U1', deps({ start: { old: null, records: 2, slips: 0, firstShown: true } }).value), null);
  assert.equal(await startStepsAfterFirst('U1', deps({ start: fresh }).value), null);
  assert.equal(await startStepsAfterFirst('U1', deps({ state: async () => { throw new Error('db down'); } }).value), null);
  // A card that already shows step 3 (a record tried before signing up) marks it, so it does not come twice.
  const tried = deps({ start: { old: null, records: 1, slips: 0 } });
  assert.ok(await startStepsFor('U1', tried.value));
  assert.deepEqual(tried.marked, ['user-1']);
});

test('the chat no longer asks where records were kept', () => {
  const record = { channel: 'line', use: 'personal', work_type: 'freelance', occupations: ['marketing'], goals: ['record_chat'], records_in: null } as any;
  assert.equal(nextQuestion(record, {} as NudgeState), null);
});

test('after linking with a code, a linked account gets the start-steps card', async () => {
  const { welcomeAfterLink } = await import('../backend/src/handlers/line-webhook.js');
  const card = buildStartSteps(fresh, LIFF);
  const welcome = await welcomeAfterLink('U1', { findUserByLineId: async () => ({ user_id: 'u' }) as any, isProUser: async () => true, getQuickReply: () => ({ items: [] }) as any, startSteps: async () => card });
  assert.equal(welcome, card);
  const fallback = await welcomeAfterLink('U1', { findUserByLineId: async () => ({ user_id: 'u' }) as any, isProUser: async () => true, getQuickReply: () => ({ items: [] }) as any, startSteps: async () => null }) as any;
  assert.ok(json(fallback).includes('openAddJob'), 'the old welcome when the steps cannot be read');
});
