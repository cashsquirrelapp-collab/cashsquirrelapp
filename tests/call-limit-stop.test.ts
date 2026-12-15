import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-13: "พอใช้น้องเยอะๆ ... เงียบหรือหายไปเลย". Workers Free cuts a run off at 50 outside calls and then nothing
// is sent. Near the limit no second attempt or further model round starts, so the answer still goes out.
// The counter wraps fetch when it loads: a stub first, so no call leaves this machine.
globalThis.fetch = (async () => new Response('{}', { status: 200 })) as typeof fetch;

test('near the outside-call limit, an answer is not tried again', async () => {
  const { countCalls, callsSoFar } = await import('../backend/src/security/callCount');
  const { memoryStores, runAssistant, callStopAt } = await import('../backend/src/ai/gateway');
  const CALL_STOP = callStopAt();
  const { aiConfig } = await import('../backend/src/ai/config');
  const { emptyUsage } = await import('../backend/src/ai/types');
  const runs = async (used: number) => {
    let asked = 0;
    const provider = (name: 'gemini' | 'anthropic' | 'openai') => ({ name, async run(request: any) {
      asked += 1;
      return { provider: name, model: request.model, text: 'เตรียมการ์ดนัดหมายไว้ให้แล้ว', usage: emptyUsage(), toolCalls: [], cards: [], steps: 1 };
    } });
    const user = { user_id: '77777777-7777-4777-8777-77777777777a', statuses: [], goals: [], expenses: [], jobs: [],
      settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U1' } } as unknown as UserRow;
    await countCalls('test', async () => {
      for (let n = 0; n < used; n += 1) await fetch('https://calls.test/');
      assert.equal(callsSoFar(), used);
      await runAssistant({ user, plan: 'pro', text: 'บันทึกรายรับ 5000 บาท', channel: 'line' } as never, {
        config: aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'offline-gemini', AI_CHAT_MODEL: 'gemini-3.5-flash-lite', AI_ACTION_MODEL: 'gemini-3.5-flash-lite' }),
        ...memoryStores(), now: new Date('2026-12-13T21:00:00Z'),
        providers: { gemini: provider('gemini'), anthropic: provider('anthropic'), openai: provider('openai') } as never,
      });
    });
    return asked;
  };
  assert.equal(await runs(0), 2, 'room left: the answer that claims a save is tried once more');
  assert.equal(await runs(CALL_STOP), 1, 'near the limit: answered as it is');
});

test('the stops follow the plan: 50 calls on Workers Free; a higher WORKERS_CALL_LIMIT moves every stop with the same room', async () => {
  const kept = process.env.WORKERS_CALL_LIMIT;
  const { callLimit, callStop } = await import('../backend/src/security/callCount');
  const { callStopAt } = await import('../backend/src/ai/gateway');
  const { roomCallLimit } = await import('../backend/src/handlers/line-webhook');
  const { roomForQuestion } = await import('../backend/src/services/lineNudges');
  try {
    for (const unset of [undefined, '', 'abc', '20']) {
      if (unset === undefined) delete process.env.WORKERS_CALL_LIMIT; else process.env.WORKERS_CALL_LIMIT = unset;
      assert.equal(callLimit(), 50, `"${unset}" keeps Workers Free's 50`);
    }
    assert.deepEqual([callStopAt(), roomCallLimit(), roomForQuestion(42), roomForQuestion(43)], [34, 44, true, false]);
    process.env.WORKERS_CALL_LIMIT = '1000';
    assert.equal(callLimit(), 1000);
    assert.deepEqual([callStopAt(), roomCallLimit(), callStop(18), roomForQuestion(500)], [984, 994, 982, true]);
    process.env.WORKERS_CALL_LIMIT = '99999999';
    assert.equal(callLimit(), 10_000, 'never past what Workers Paid allows');
  } finally {
    if (kept === undefined) delete process.env.WORKERS_CALL_LIMIT; else process.env.WORKERS_CALL_LIMIT = kept;
  }
});
