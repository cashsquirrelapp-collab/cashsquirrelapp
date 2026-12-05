import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedSlipSteps, type VaultFile } from '../shared/vault';
import { executeRecordAction } from '../backend/src/ai/recordActions';
import { confirmProposal } from '../backend/src/ai/service';
import type { Proposal } from '../backend/src/ai/proposals';
import type { ToolContext } from '../backend/src/ai/tools';

// Owner, 2026-12-05: "ทำให้ลบสลิปรายจ่ายประจำตอนลบรายการด้วย". A fixed monthly cost keeps its slips under
// fixed-<item id>@<month>; when the cost leaves the list, its slips go too, except a month already recorded as paid.
const slip = (id: string, jobId: string, jobName: string, kind = 'expense') => ({ id, kind, jobId, jobName }) as Pick<VaultFile, 'id' | 'kind' | 'jobId' | 'jobName'>;

test('a removed cost\'s slips are deleted; a paid month moves to its expense; a cost kept by name moves to its new id', () => {
  const files = [
    slip('s1', 'fixed-net@2026-11', 'ค่าเน็ต · พ.ย. 2569'),
    slip('s2', 'fixed-net@2026-12', 'ค่าเน็ต · ธ.ค. 2569'),
    slip('s3', 'fixed-rent-old@2026-12', 'ค่าห้อง · ธ.ค. 2569'),
    slip('s4', 'fixed-gym@2026-12', 'ฟิตเนส · ธ.ค. 2569'),
    slip('s5', 'fixed-legacy@2026-12', 'รายจ่ายประจำ · ธ.ค. 2569'),
    slip('s6', 'exp-1', 'ค่าไฟ'),
    slip('s7', 'fixed-net@2026-10', 'ค่าเน็ต · ต.ค. 2569', 'other'),
  ];
  const items = [{ id: 'rent-new', name: 'ค่าห้อง' }, { id: 'gym', name: 'ฟิตเนส' }];
  const expenses = [{ id: 'exp-net-nov', name: 'ค่าเน็ต', date: '2026-11-05' }, { id: 'exp-1', name: 'ค่าไฟ', date: '2026-12-01' }];
  assert.deepEqual(fixedSlipSteps(files, items, expenses), [
    { fileId: 's1', relink: { jobId: 'exp-net-nov', jobName: 'ค่าเน็ต' } },
    { fileId: 's2' },
    { fileId: 's3', relink: { jobId: 'fixed-rent-new@2026-12', jobName: 'ค่าห้อง · ธ.ค. 2569' } },
  ]);
});

test('เลขา rewriting the list keeps the id of a cost with the same name, so its slips stay', async () => {
  const saved: Proposal[] = [];
  const user = { user_id: 'a', jobs: [], expenses: [], settings: { monthlyExpense: 1500, fixedExpenseItems: [{ id: 'net', name: 'ค่าเน็ต', amount: 500 }, { id: 'rent', name: 'ค่าห้อง', amount: 1000 }] } } as unknown as ToolContext['user'];
  const context = { user, isAdmin: true, now: new Date('2026-12-05T00:00:00Z'), proposals: { async save(value: Proposal) { saved.push(value); } }, memory: { async remember() {} } } as unknown as ToolContext;
  await executeRecordAction('propose_update_preferences', { fixed_expenses: [{ name: 'ค่าห้อง', amount: 1200 }, { name: 'ฟิตเนส', amount: 300 }] }, context);
  const items = saved[0].record!.fixedExpenseItems as { id: string; name: string }[];
  assert.equal(items[0].id, 'rent');
  assert.notEqual(items[1].id, 'net');
  assert.equal(items.length, 2);
});

test('confirming a settings card settles the fixed-cost slips; any other card does not; a vault problem never costs the change', async () => {
  const run = async (kind: string, settle: () => Promise<{ deleted: number; moved: number }>) => {
    const calls: unknown[] = [];
    const proposal = { id: 'p_00000000-0000-4000-8000-000000000001', userId: 'u', kind, jobId: kind === 'edit_settings' ? 'settings' : 'notif_settings', baseVersion: 1, status: 'pending', title: '', changes: [], createdAt: Date.now(),
      record: { monthlyExpense: 1200, monthlyRevenueGoal: 0, savingsPercentage: 10, fixedExpenseItems: [{ id: 'rent', name: 'ค่าห้อง', amount: 1200 }] } };
    const db = { async claimProposal() { return proposal.status === 'pending' ? (proposal.status = 'applying', proposal) : null; },
      async finishProposal(_: string, __: string, status: string) { proposal.status = status; }, async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
      settleFixedSlips: async (userId: string, items: unknown) => { calls.push([userId, items]); return settle(); } };
    return { result: await confirmProposal(db as never, 'u', proposal.id), calls };
  };
  const ok = await run('edit_settings', async () => ({ deleted: 1, moved: 0 }));
  assert.equal(ok.result.status, 'applied');
  assert.deepEqual(ok.calls, [['u', [{ id: 'rent', name: 'ค่าห้อง', amount: 1200 }]]]);
  assert.equal((await run('edit_settings', async () => { throw new Error('down'); })).result.status, 'applied');
  assert.equal((await run('edit_notifications', async () => ({ deleted: 0, moved: 0 }))).calls.length, 0);
});
