import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStartSteps, handleStartTap, oldAnswer, startSteps, startStepsAfterFirst, startStepsFor, type StartDeps, type StartState } from '../backend/src/services/lineStartSteps.js';
import { nextQuestion, type NudgeState } from '../backend/src/services/lineNudges.js';
import { lineEventCommand } from '../backend/src/handlers/line-webhook.js';

// เริ่มใช้งาน 4 ขั้น (owner, 2026-12-04: "ตัดออกเลย ย้ายไปการ์ด 4 ขั้น ใช้แบบสั้น"): where old records are kept is no longer a
// question nobody acts on; step 2 offers to bring them in, and every answer leads somewhere.

process.env.APP_URL = 'https://cards.example.com';
const LIFF = '1234567890-abcdefgh';
const fresh: StartState = { old: null, records: 0, slips: 0 };
const json = (value: unknown) => JSON.stringify(value);
const footer = (card: any) => (card.contents.footer?.contents ?? []) as any[];

test('a new account: 1 of 4 done, and step 2 offers Excel, Google Sheets or a fresh start', () => {
  const card = buildStartSteps(fresh, LIFF) as any;
  assert.match(card.altText, /ทำแล้ว 1 จาก 4 ขั้น/);
  assert.deepEqual(footer(card).map(button => button.action.data), ['start:old:excel', 'start:old:sheets', 'start:old:none']);
  for (const button of footer(card)) assert.ok(button.action.label.length <= 20, button.action.label);
  assert.ok(!/\p{Extended_Pictographic}/u.test(json(card).replace('✓', '')));
});

test('steps tick themselves from the records: the next step brings its own button', () => {
  const record = buildStartSteps({ old: 'none', records: 0, slips: 0 }, LIFF) as any;
  assert.match(record.altText, /ทำแล้ว 2 จาก 4/);
  // Step 3 is typed in the chat (owner, 2026-12-10): no button, no form to open, an example to type.
  assert.equal(record.contents.footer, undefined);
  assert.ok(!json(record).includes('form=job'));
  assert.match(json(record), /ลองพิมพ์รายการแรกในแชทนี้/);
  assert.match(json(record), /พิมพ์อะไรก็ได้ เช่น “งานตัดต่อ 3000” หรือ “ค่ากาแฟ 60”/);
  assert.match((oldAnswer('none', 'free', () => ({ type: 'text', text: '' }) as any)[0] as any).text, /พิมพ์รายการแรกในแชทนี้ได้เลย/);
  const slip = buildStartSteps({ old: 'excel', records: 3, slips: 0 }, LIFF) as any;
  assert.ok(decodeURIComponent(footer(slip)[0].action.uri).includes('/assistant?attach=slips'));
  const all = buildStartSteps({ old: 'sheets', records: 3, slips: 1 }, LIFF) as any;
  assert.match(all.altText, /ครบ 4 ขั้นแล้ว/);
  assert.deepEqual(startSteps({ old: 'sheets', records: 3, slips: 1 }).map(step => step.done), [true, true, true, true]);
});

test('Google Sheets: every plan gets the connect card, Free included (owner, 2026-12-04)', () => {
  const connect = () => ({ type: 'text', text: 'CONNECT' }) as any;
  for (const tier of ['pro', 'plus', 'free'] as const) assert.equal((oldAnswer('sheets', tier, connect)[0] as any).text, 'CONNECT');
  assert.match((oldAnswer('excel', 'free', connect)[0] as any).text, /โปรแกรมไหนก็ได้ครับ Export/);
  // Any program's file, not Excel alone (owner, 2026-12-04).
  assert.equal(footer(buildStartSteps(fresh, LIFF) as any)[0].action.label, 'มีไฟล์ข้อมูลเดิม');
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

test('a step-2 tap is kept, answered, and the card comes back with the step ticked', async () => {
  const d = deps();
  const answer = await handleStartTap('U1', 'start:old:none', d.value) as any[];
  assert.deepEqual(d.saved, ['none']);
  assert.equal(answer.length, 2);
  assert.match(answer[1].altText, /ทำแล้ว 2 จาก 4/);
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
  assert.match(card.altText, /ทำแล้ว 2 จาก 4/);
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
