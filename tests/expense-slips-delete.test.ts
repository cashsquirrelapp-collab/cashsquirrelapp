import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmProposal } from '../backend/src/ai/service';

// Owner, 2026-12-05: "ถ้ากูลบออก รูปภาพก็ต้องออกด้วย". An expense deleted through เลขา (the app's chat or LINE) takes its slips
// out of คลังเอกสาร, as deleting it on the expenses page does.
const USER = '11111111-1111-4111-8111-111111111111';
const run = async (kind: string, dropExpenseSlips?: (userId: string, expenseId: string) => Promise<number>) => {
  const calls: string[][] = [];
  const proposal = { id: 'p_00000000-0000-4000-8000-000000000009', userId: USER, kind, jobId: 'exp-7', record: null, title: 'ลบรายจ่าย', changes: [], createdAt: Date.now(), baseVersion: 3, status: 'pending' };
  const db = {
    async claimProposal() { return proposal.status === 'pending' ? (proposal.status = 'applying', proposal) : null; },
    async finishProposal(_: string, __: string, status: string) { proposal.status = status; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
    ...(dropExpenseSlips ? { dropExpenseSlips: async (userId: string, expenseId: string) => { calls.push([userId, expenseId]); return dropExpenseSlips(userId, expenseId); } } : {}),
  };
  const result = await confirmProposal(db as never, USER, proposal.id);
  return { result, calls };
};

test('a confirmed expense delete drops its slips; a vault problem never costs the delete; other cards leave files alone', async () => {
  const ok = await run('delete_expense', async () => 2);
  assert.equal(ok.result.status, 'applied');
  assert.deepEqual(ok.calls, [[USER, 'exp-7']]);
  assert.equal((ok.result as { recordId?: string }).recordId, 'exp-7', 'the app is told which expense, so its open vault list follows');
  const broken = await run('delete_expense', async () => { throw new Error('storage down'); });
  assert.equal(broken.result.status, 'applied', 'the delete in the app stands');
  assert.equal((await run('delete_job', async () => 1)).calls.length, 0);
});
