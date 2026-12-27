import test from 'node:test';
import assert from 'node:assert/strict';
import { aiConfig } from '../backend/src/ai/config';
import { DAILY_AI_TURNS, handleMessage, type AssistantDb } from '../backend/src/ai/service';

// Owner, 2026-12-03: "ทำให้เขาใช้ได้ไม่จำกัด ... แต่ว่าในการบันทึกงานก็ให้เขาใช้ได้ไม่จำกัด ... จำกัดฟีเจอร์ที่มันต้องใช้โทเค็นเยอะ ...
// ตัวไหนที่ต้องใช้ความฉลาดของน้อง AI ก็ให้มันใช้ในส่วนนั้น". No monthly allowance stops anyone; a hidden daily fair use leaves the
// rest of the day to rules; heavy analysis is Plus's and Pro's; an expense the rules cannot sort gets the light model's
// short guess.

const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' });
const A = '77777777-7777-4777-8777-777777777777';
const FREE = { plan: 'trial' as const, tokens: 0, bucket: '2026-12-01', free: true };
const NOW = new Date('2026-12-03T05:00:00Z');

function db(turnsToday = 0): AssistantDb & { reserves: (number | null)[]; settles: { tokens: number; costUsd: number }[]; since: string[] } {
  const reserves: (number | null)[] = []; const settles: { tokens: number; costUsd: number }[] = []; const since: string[] = [];
  return {
    reserves, settles, since,
    async loadAccount(userId: string) { return { user: { user_id: userId, jobs: [], expenses: [], goals: [], statuses: [], settings: {} } as any, versions: {} }; },
    // The account is past its monthly limit whenever one is given; a row without a limit is always kept.
    async reserve(input: any) { reserves.push(input.tokenLimit); return input.tokenLimit === null ? { ok: true, usedTokens: 50, usedRequests: 1 } : { ok: false, reason: 'tokens' }; },
    async settle(input: any) { settles.push({ tokens: input.tokens, costUsd: input.costUsd }); return input.tokens; },
    async usage() { return { tokens: 50, requests: 0 }; },
    async aiTurnsSince(_user: string, from: string) { since.push(from); return turnsToday; },
    async saveProposal() {}, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
  } as any;
}
const gemini = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;

test('past the monthly allowance a typed record still becomes its card, charging nothing', async () => {
  const store = db();
  const reply = await handleMessage(store, { config, now: NOW }, A, FREE as any, { text: 'ค่ากาแฟ 60', channel: 'app' });
  assert.equal(reply.cards?.length, 1);
  assert.equal(reply.tokens, 0);
  assert.deepEqual(store.reserves, [0, null], 'refused at the limit, then kept on a row without one');
  assert.equal(store.since[0], '2026-12-02T17:00:00.000Z', 'the day counts from midnight in Bangkok');
});

test('an expense the rules cannot sort gets the light model\'s short guess, counted as a small cost', async () => {
  const store = db();
  const reply = await handleMessage(store, { config, now: NOW, fetchImpl: gemini({ candidates: [{ content: { parts: [{ text: '{"category":"ค่าโฆษณา/ยิงแอด"}' }] } }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 8 } }) },
    A, FREE as any, { text: 'จ่ายค่าบูธ 3000', channel: 'app' });
  assert.equal(reply.cards?.length, 1);
  assert.match(JSON.stringify(reply.cards), /ค่าโฆษณา\/ยิงแอด/);
  assert.ok(store.settles[0].costUsd > 0 && store.settles[0].costUsd < 0.001, 'about USD 0.0001');
});

test('past the day\'s fair use an open question gets a line, no model; recording still works', async () => {
  const store = db(DAILY_AI_TURNS.free);
  const reply = await handleMessage(store, { config, now: NOW, fetchImpl: (async () => { throw new Error('no model call'); }) as any }, A, FREE as any, { text: 'สวัสดี วันนี้ทำอะไรดี', channel: 'app' });
  assert.match(reply.text, /วันนี้เลขาตอบคำถามทั่วไปครบแล้ว พรุ่งนี้ใช้ได้ตามปกติ/);
  assert.doesNotMatch(reply.text, /โทเคน/);
  const record = await handleMessage(store, { config, now: NOW }, A, FREE as any, { text: 'ค่ากาแฟ 60', channel: 'app' });
  assert.equal(record.cards?.length, 1);
});

// Owner, 2026-12-05 (shared/aiBrain.ts): Free gets a short answer from the light model, never Claude, and the line about the
// plans under it once a day; a long read or a statement still stays with Plus and Pro.
test('analysis on Free: a short light answer, never the smart model, and the plans line once a day', async () => {
  const smartConfig = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a', AI_SMART_MODEL: 'claude-sonnet-5-5' });
  const urls: string[] = []; const systems: string[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    urls.push(String(url));
    if (/anthropic/.test(String(url))) throw new Error('Free never reaches the smart model');
    systems.push(JSON.stringify(JSON.parse(String(init.body)).systemInstruction ?? ''));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'สรุปสั้น ๆ: รายได้ปีนี้ 120,000 บาท' }] } }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 40 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  let notes = 0;
  const store = { ...db(), async brainNoteOnce() { notes += 1; return notes === 1; } } as AssistantDb;
  const ask = () => handleMessage(store, { config: smartConfig, now: NOW, fetchImpl }, A, FREE as any, { text: 'ช่วยวิเคราะห์แนวโน้มรายได้และกำไรของธุรกิจผมทั้งปี', channel: 'app' });
  const first = await ask();
  assert.match(first.text, /รายได้ปีนี้ 120,000 บาท/);
  assert.match(first.text, /ใช้ได้ในแพ็กเกจ Plus และ Pro/);
  assert.ok(urls.length > 0 && urls.every(url => !/anthropic/.test(url)));
  assert.match(systems[0], /at most 6 lines/);
  const second = await ask();
  assert.doesNotMatch(second.text, /แพ็กเกจ Plus และ Pro/, 'once a day');
  // An account's first week (owner, 2026-12-27): the same answer, with no word of the plans, and the day's line not used up.
  notes = 0;
  const fresh = await handleMessage(store, { config: smartConfig, now: NOW, fetchImpl }, A, { ...(FREE as any), fresh: true }, { text: 'ช่วยวิเคราะห์แนวโน้มรายได้และกำไรของธุรกิจผมทั้งปี', channel: 'app' });
  assert.match(fresh.text, /รายได้ปีนี้ 120,000 บาท/);
  assert.doesNotMatch(fresh.text, /แพ็กเกจ|Plus|Pro/);
  assert.equal(notes, 0);
});
