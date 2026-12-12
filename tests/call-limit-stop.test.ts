import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-13: "พอใช้น้องเยอะๆ ... เงียบหรือหายไปเลย". Workers Free cuts a run off at 50 outside calls and then nothing
// is sent. Near the limit no second attempt or further model round starts, so the answer still goes out.
// The counter wraps fetch when it loads: a stub first, so no call leaves this machine.
globalThis.fetch = (async () => new Response('{}', { status: 200 })) as typeof fetch;

test('near the outside-call limit, an answer is not tried again', async () => {
  const { countCalls, callsSoFar } = await import('../backend/src/security/callCount');
  const { memoryStores, runAssistant, CALL_STOP } = await import('../backend/src/ai/gateway');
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
