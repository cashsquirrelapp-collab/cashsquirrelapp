import test from 'node:test';
import assert from 'node:assert/strict';
import { aiConfig } from '../backend/src/ai/config';
import { handleMessage, type AssistantDb } from '../backend/src/ai/service';
import { HttpError } from '../backend/src/http/guard';

// Owner, 2026-12-03: "ไม่ต้องกำหนดโทเค็นแล้ว ... ต้องให้เขาใช้เหมือนเดิม เพราะว่าเราต้องบันทึกบิลในเลขากระรอก". Past the hidden AI
// allowance (or with none, a Free account), recording by rules still works and charges nothing; only an open question
// for the model is refused, with words that say recording goes on.

const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' });
const A = '77777777-7777-4777-8777-777777777777';
const FREE = { plan: 'trial' as const, tokens: 0, bucket: '2026-12-01', free: true };

function db(): AssistantDb & { reserves: (number | null)[]; settles: number[]; saved: string[] } {
  const reserves: (number | null)[] = []; const settles: number[] = []; const saved: string[] = [];
  return {
    reserves, settles, saved,
    async loadAccount(userId: string) { return { user: { user_id: userId, jobs: [], expenses: [], goals: [], statuses: [], settings: {} } as any, versions: {} }; },
    // The account is past its limit whenever one is given; a row without a limit is always kept.
    async reserve(input: any) { reserves.push(input.tokenLimit); return input.tokenLimit === null ? { ok: true, usedTokens: 50, usedRequests: 1 } : { ok: false, reason: 'tokens' }; },
    async settle(input: any) { settles.push(input.tokens); return input.tokens; },
    async usage() { return { tokens: 50, requests: 0 }; },
    async saveProposal(proposal: any) { saved.push(proposal.kind ?? proposal.tool ?? 'proposal'); }, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
  } as any;
}

test('past the allowance a typed record still becomes its card, charging nothing', async () => {
  const store = db();
  const reply = await handleMessage(store, { config, now: new Date('2026-12-03T05:00:00Z') }, A, FREE as any, { text: 'ค่ากาแฟ 60', channel: 'app' });
  assert.equal(reply.cards?.length, 1);
  assert.equal(reply.tokens, 0);
  assert.deepEqual(store.reserves, [0, null], 'refused at the limit, then kept on a row without one');
  assert.deepEqual(store.settles, [0]);
  assert.equal(store.saved.length, 1);
});

test('past the allowance an open question is refused, saying recording goes on', async () => {
  const store = db();
  await assert.rejects(handleMessage(store, { config, now: new Date('2026-12-03T05:00:00Z') }, A, FREE as any, { text: 'ช่วยวิเคราะห์ธุรกิจของผมหน่อย', channel: 'app' }),
    (error: unknown) => error instanceof HttpError && error.status === 402 && /ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ/.test(error.message) && !/โทเคน/.test(error.message));
});
