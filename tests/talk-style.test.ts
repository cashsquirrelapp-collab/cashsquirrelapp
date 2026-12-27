import test from 'node:test';
import assert from 'node:assert/strict';
import { aiConfig } from '../backend/src/ai/config';
import { handleMessage, type AssistantDb } from '../backend/src/ai/service';
import { EMPTY_TALK, learnTalk, learnedStyle, TALK_MIN_MESSAGES, TALK_NOT_KNOWN, talkInstruction, talkModeRequest } from '../shared/talkStyle';

// Owner, 2026-12-05: เลขา learns how each user types (rules, nothing paid) and keeps it across chats in the app and LINE;
// a mode chosen in Settings or asked for in the chat wins; กู/มึง back only when the user talks that way first.

const learnAll = (texts: string[]) => texts.reduce((learned, text) => learnTalk(learned, text), EMPTY_TALK);
/** The same few messages over and over, until there are enough of them to be used. */
const learnLong = (texts: string[]) => learnAll(Array.from({ length: Math.ceil(TALK_MIN_MESSAGES / texts.length) }, () => texts).flat());

test('learned from the way the user types: blunt, polite or casual, after a few messages', () => {
  assert.equal(learnedStyle(learnAll(['กูขายได้ 3000', 'มึงสรุปให้หน่อย'])), null, 'too few messages to tell');
  const blunt = learnLong(['กูขายได้ 3000', 'มึงสรุปให้หน่อย', 'เดือนนี้เหลือเท่าไหร่วะ', 'โอเค 555', 'ค่าข้าว 60']);
  assert.equal(learnedStyle(blunt), 'blunt');
  assert.match(talkInstruction('auto', blunt)!, /กู\/มึง/);
  assert.match(talkInstruction('auto', blunt)!, /turn polite at once/);
  const polite = learnLong(['สวัสดีครับ', 'รบกวนสรุปเดือนนี้ให้หน่อยครับ', 'ขอบคุณครับ', 'ค่าน้ำ 300 ครับ']);
  assert.equal(learnedStyle(polite), 'polite');
  assert.doesNotMatch(talkInstruction('auto', polite)!, /may answer the same way/);
  assert.equal(learnedStyle(learnLong(['เหลือเท่าไหร่อ่ะ', 'โอเคจ้า', 'ค่ากาแฟ 60', 'สรุปให้หน่อยดิ'])), 'casual');
  assert.equal(learnTalk(EMPTY_TALK, 'x'.repeat(500)).n, 0, 'a long paste is not learned from');
  assert.equal(learnTalk(EMPTY_TALK, 'เปิดกูเกิลชีต').blunt, 0, 'Google is not กู');
});

// Owner, 2026-12-27: "แรกๆกูอยากให้เรียกแบบเพราะๆก่อน พอหลังๆมาเริ่มรู้นิสัยตัวตน ... ก็ค่อยปรับตามเขา".
test('polite first: a new person gets คุณ and ครับ whatever they type, and is matched only once their way is known', () => {
  assert.match(TALK_NOT_KNOWN, /คุณ with their name, ผม and ครับ/);
  assert.match(TALK_NOT_KNOWN, /No slang, no teasing and no กู\/มึง, even if they write that way/);
  assert.equal(talkInstruction('auto', EMPTY_TALK), TALK_NOT_KNOWN);
  const early = learnAll(['กูขายได้ 3000', 'มึงสรุปให้หน่อย', 'เหลือเท่าไหร่วะ', 'กูจ่ายแล้ว']);
  assert.equal(talkInstruction('auto', early), TALK_NOT_KNOWN, 'one sitting is not enough');
  const plain = learnLong(['ค่ากาแฟ 60', 'ค่าน้ำ 300', 'สรุปเดือนนี้', 'ค่าข้าว 50']);
  assert.equal(learnedStyle(plain), null, 'bare records show no way of talking');
  assert.equal(talkInstruction('auto', plain), TALK_NOT_KNOWN);
  const soft = learnLong(['ขอบใจจ้ะ', 'จดให้แม่หน่อยจ้ะ', 'ค่าผัก 120']);
  assert.match(talkInstruction('auto', soft), /when they sound older \(WHAT TO CALL THEM\), stay with คุณ, ผม\/ครับ/);
});

test('a chosen mode wins over what was learned; polite never uses กู/มึง', () => {
  const blunt = learnLong(['กูขายได้ 3000', 'มึงสรุปให้หน่อย', 'เหลือเท่าไหร่วะ', 'กูจ่ายแล้ว']);
  assert.match(talkInstruction('polite', blunt)!, /never กู\/มึง/);
  assert.match(talkInstruction('playful', EMPTY_TALK)!, /No teasing while a record is being confirmed or deleted/);
});

test('asking for a way of talking in the chat', () => {
  assert.equal(talkModeRequest('พูดสุภาพหน่อย'), 'polite');
  assert.equal(talkModeRequest('ขอโหมดกวนๆ'), 'playful');
  assert.equal(talkModeRequest('คุยแบบกันเองได้เลย'), 'casual');
  assert.equal(talkModeRequest('กลับไปพูดแบบอัตโนมัติ'), 'auto');
  assert.equal(talkModeRequest('ไม่ต้องพูดสุภาพก็ได้'), null, 'a "don\'t" goes to เลขา');
  assert.equal(talkModeRequest('ทำไมพูดสุภาพจัง'), null);
  assert.equal(talkModeRequest('ค่ากาแฟ 60'), null);
});

const A = '77777777-7777-4777-8777-777777777777';
const FREE = { plan: 'trial' as const, tokens: 0, bucket: '2026-12-01', free: true };
function db(notif: Record<string, unknown> = {}): AssistantDb & { saved: unknown[] } {
  const saved: unknown[] = [];
  return {
    saved,
    async loadAccount(userId: string) { return { user: { user_id: userId, jobs: [], expenses: [], goals: [], statuses: [], settings: {}, notif_settings: notif } as any, versions: {} }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 0 }; },
    async settle(input: any) { return input.tokens; }, async usage() { return { tokens: 0, requests: 0 }; },
    async aiTurnsSince() { return 0; },
    async saveProposal() {}, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
    async saveTalk(_user: string, patch: unknown) { saved.push(patch); },
  } as any;
}

test('"พูดสุภาพหน่อย" in the chat sets the mode with no model, in the app and LINE', async () => {
  const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' });
  for (const channel of ['app', 'line'] as const) {
    const store = db();
    const reply = await handleMessage(store, { config, fetchImpl: (async () => { throw new Error('no model call'); }) as any }, A, FREE as any, { text: 'พูดสุภาพหน่อย', channel });
    assert.match(reply.text, /สุภาพ/);
    assert.equal(reply.tokens, 0);
    assert.deepEqual(store.saved, [{ talkMode: 'polite' }]);
  }
});

test('a new account reaches เลขา with "polite first", and the rule is in the instructions', async () => {
  const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' });
  const systems: string[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    systems.push(JSON.stringify(JSON.parse(String(init.body)).systemInstruction ?? ''));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ได้ครับ' }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 5 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  await handleMessage(db(), { config, fetchImpl }, A, FREE as any, { text: 'วันนี้เป็นไงบ้างวะ', channel: 'line' });
  assert.ok(systems.some(system => system.includes('TALK STYLE (not known yet for this user)') && system.includes('POLITE FIRST')));
});

test('each typed message is learned from, and what was learned reaches เลขา', async () => {
  const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' });
  const learned = learnLong(['กูขายได้ 3000', 'มึงสรุปให้หน่อย', 'เหลือเท่าไหร่วะ', 'กูจ่ายแล้ว']);
  const store = db({ talkLearned: learned });
  const systems: string[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    systems.push(JSON.stringify(JSON.parse(String(init.body)).systemInstruction ?? ''));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ได้เลย' }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 5 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  await handleMessage(store, { config, fetchImpl }, A, FREE as any, { text: 'สวัสดี วันนี้เป็นไงบ้างวะ', channel: 'line' });
  assert.ok(systems.some(system => system.includes('TALK STYLE')), 'the learned style is in the instructions');
  const saved = store.saved.at(-1) as { talkLearned: { n: number } };
  assert.equal(saved.talkLearned.n, learned.n + 1);
});
