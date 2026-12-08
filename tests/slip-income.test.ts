import test from 'node:test';
import assert from 'node:assert/strict';
import { noteNamesJob, sameParty, slipJobCandidates, sureMatch, type IncomeJob } from '../backend/src/ai/slipIncome.js';
import { ownSides, parseSlipRead, slipDirection, slipFast, REPEAT_INCOME_TEXT } from '../backend/src/ai/slipFast.js';
import { CHOICE_ARG, choiceGroupOf, isChoiceCard } from '../backend/src/ai/choices.js';
import { createToolbox } from '../backend/src/ai/tools.js';
import { confirmProposal, type AssistantDb, type StoredProposal } from '../backend/src/ai/service.js';
import type { Provider, ToolCall } from '../backend/src/ai/types.js';

// Owner, 2026-12-08: a client's slip of money in → the jobs still waiting for money it may pay, to tap; one job to the
// baht saved like a clear slip; none → a new job already paid.

const job = (id: string, over: Partial<IncomeJob> & Record<string, unknown> = {}) => ({ id, name: `งาน ${id}`, client: 'บริษัท อื่น จำกัด', value: 1000, pending: 1000, received: 0, whtRate: 0, status: 'pending', ...over });

test('which jobs a money-in slip may pay: to the baht, a little off, an installment, the full value, a deposit by name', () => {
  // To the baht, nothing else close: sure.
  let found = slipJobCandidates([job('a', { pending: 300 }), job('b', { pending: 5000 })], { amount: 300 });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.exact]), [['a', 'full', true]]);
  assert.equal(sureMatch(found)?.jobId, 'a');
  // Two close ones (within 10%): both, closest first; not sure.
  found = slipJobCandidates([job('far', { pending: 310 }), job('near', { pending: 295 }), job('big', { pending: 5000 })], { amount: 300 });
  assert.deepEqual(found.map(item => item.jobId), ['near', 'far']);
  assert.equal(sureMatch(found), null);
  // Two to the baht: still a choice.
  assert.equal(sureMatch(slipJobCandidates([job('x', { pending: 300 }), job('y', { pending: 300 })], { amount: 300 })), null);
  // 20% off: only when the payer is the job's client.
  assert.deepEqual(slipJobCandidates([job('c', { pending: 375 })], { amount: 300 }), []);
  assert.deepEqual(slipJobCandidates([job('c', { pending: 375, client: 'มาลี ศรีสุข' })], { amount: 300, sender_name: 'นางสาว มาลี ศ.' }).map(item => item.jobId), ['c']);
  // An installment not yet received: that installment (partial, its own amount); a received one never counts.
  found = slipJobCandidates([job('i', { pending: 900, installments: [{ label: 'งวดที่ 1', amount: 300, status: 'paid' }, { label: 'งวดที่ 2', amount: 300 }, { label: 'งวดที่ 3', amount: 300 }] })], { amount: 300 });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.amount, item.exact]), [['i', 'partial', 300, true]]);
  // A client who paid the whole value without withholding 3%: the job, received in full.
  found = slipJobCandidates([job('w', { value: 10000, whtRate: 3, pending: 9700 })], { amount: 10000 });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.exact]), [['w', 'full', true]]);
  // A deposit (much less than the rest): only when the payer or the note names the job.
  assert.deepEqual(slipJobCandidates([job('d', { pending: 2000 })], { amount: 500 }), []);
  found = slipJobCandidates([job('d', { pending: 2000, name: 'แก้ดราฟโลโก้' })], { amount: 500, memo: 'แก้ดราฟ 4' });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.amount]), [['d', 'partial', 500]]);
  // The payer's name lifts a job above a closer one.
  found = slipJobCandidates([job('stranger', { pending: 300 }), job('client', { pending: 310, client: 'มาลี ศรีสุข' })], { amount: 305, sender_name: 'นางสาว มาลี ศ.' });
  assert.equal(found[0].jobId, 'client');
  // At most three.
  assert.equal(slipJobCandidates(['1', '2', '3', '4', '5'].map(id => job(id, { pending: 300 })), { amount: 300 }).length, 3);
  assert.ok(sameParty('นาย นพรัตน์ น***', 'นพรัตน์ นาวะบุตร') && !sameParty('นาย สมชาย', 'สมหญิง'));
  assert.ok(noteNamesJob('แก้ดราฟ 4', 'แก้ดราฟโลโก้ร้านกาแฟ') && !noteNamesJob('', 'งาน') && !noteNamesJob('ค่าข้าว', 'ตัดต่อคลิป'));
});

const usage = { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 120, thinkingTokens: 0 };
const provider = (text: string): Provider => ({ name: 'anthropic', run: async () => ({ provider: 'anthropic', model: 'claude-sonnet-5-5', text, usage, toolCalls: [], cards: [], steps: 1 }) as never });
const file = { name: 'slip.jpg', mimeType: 'image/jpeg', data: 'AAAA' } as never;
const owner = (jobs: unknown[]) => ({ user_id: 'u1', jobs, expenses: [], settings: {}, issuer_profile: { name: 'สตูดิโอตัวอย่าง', bankAccountName: 'นาย สมชาย ใจดี', bankAccount: '123-4-56789-0' } }) as never;
const slip = (over: Record<string, unknown> = {}) => JSON.stringify({ is_slip: true, money_document: true, bank_app: true, amount: 300, date: '2026-12-08',
  sender_name: 'นางสาว มาลี ศ.', sender_bank: 'SCB', sender_last4: '4455', receiver_name: 'นาย สมชาย ใจดี', receiver_bank: 'กสิกรไทย', receiver_last4: '7890',
  reference: '202612087AOa56RtJoi45o88W', memo: 'แก้ดราฟ 4', category: 'อื่นๆ', ...over });
const read = async (jobs: unknown[], text = slip()) => {
  const calls: ToolCall[] = [];
  const out = await slipFast({ user: owner(jobs), accountName: 'สมชาย', file, apiKey: 'k', model: 'claude-sonnet-5-5', tokenUsd: 0.004, now: new Date('2026-12-08T12:00:00Z'), provider: provider(text),
    execute: async call => { calls.push(call); return { result: { ok: true }, card: { kind: 'confirm', id: `p_${calls.length}`, title: call.name === 'propose_add_job' ? 'เพิ่มงานใหม่' : 'บันทึกรับเงินครบ', changes: [{ label: 'ยอดรับ', value: '฿300' }] } } as never; } });
  return { out, calls };
};
const receiverSlip = { own_side: 'receiver', bank_text: 'กสิกรไทย', account_last4: '7890', reference: '202612087AOa56RtJoi45o88W' };

test('a money-in slip that matches one job to the baht: one card, saved like a clear slip (no choice)', async () => {
  const { out, calls } = await read([job('j1', { name: 'ตัดต่อคลิปรีวิว', client: 'มาลี ศรีสุข', pending: 300 }), job('j2', { pending: 9000 })]);
  assert.deepEqual(calls.map(call => [call.name, call.args]), [['propose_record_payment', { job_id: 'j1', mode: 'full', date: '2026-12-08', slip: receiverSlip }]]);
  assert.equal(out.reply!.cards.length, 1);
  assert.equal((out.reply!.cards[0] as { fromSlip?: boolean }).fromSlip, true);
  assert.ok(!isChoiceCard(out.reply!.cards[0]));
  assert.match(out.reply!.text, /ตรงกับงาน “ตัดต่อคลิปรีวิว”/);
  assert.equal(out.reply!.routing?.reason, 'slip_income_sure');
  assert.ok(out.reply!.tokens >= 1 && out.costUsd > 0);
});

test('a money-in slip close to several jobs: a card for each to pick, one group, never saved by itself', async () => {
  const { out, calls } = await read([job('far', { pending: 320 }), job('near', { pending: 295 }), job('big', { pending: 9000 })]);
  assert.deepEqual(calls.map(call => call.args.job_id), ['near', 'far']);
  const group = calls[0].args[CHOICE_ARG];
  assert.ok(choiceGroupOf(calls[0].args) && group === calls[1].args[CHOICE_ARG]);
  const cards = out.reply!.cards as { choice?: { group: string; of: number }; changes: { label: string; value: string }[]; fromSlip?: boolean }[];
  assert.deepEqual(cards.map(card => card.choice), [{ group, of: 2 }, { group, of: 2 }]);
  assert.ok(cards.every(card => !card.fromSlip));
  // The slip's own amount and payer, when the job expects another amount.
  assert.deepEqual(cards[0].changes.slice(1), [{ label: 'ยอดในสลิป', value: '฿300' }, { label: 'โอนจาก', value: 'นางสาว มาลี ศ.' }]);
  assert.match(out.reply!.text, /ใกล้กับงานที่รอรับเงิน 2 งาน กดเลือกงานที่ใช่/);
  assert.equal(out.reply!.routing?.reason, 'slip_income_choice');
});

test('a money-in slip that matches no job: a new job already paid, from the slip, waiting for the person', async () => {
  const { out, calls } = await read([job('big', { pending: 9000 })]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'propose_add_job');
  const { [CHOICE_ARG]: group, ...args } = calls[0].args;
  assert.ok(choiceGroupOf({ [CHOICE_ARG]: group }));
  assert.deepEqual(args, { name: 'แก้ดราฟ 4', value: 300, client: 'มาลี ศ.', delivered: true, delivery_date: '2026-12-08', payment_status: 'paid', paid_date: '2026-12-08', wht_rate: 0, slip: receiverSlip });
  assert.deepEqual((out.reply!.cards[0] as { choice?: unknown }).choice, { group, of: 1 });
  assert.match(out.reply!.text, /ไม่ตรงกับงานที่รอรับเงิน เตรียมเป็นงานใหม่/);
  // No memo: named after the payer.
  const plain = await read([], slip({ memo: '' }));
  assert.equal(plain.calls[0].args.name, 'รับโอนจาก มาลี ศ.');
});

test('a money-in slip recorded before: said once, nothing to pick', async () => {
  const { out, calls } = await read([job('done', { name: 'ตัดต่อคลิป', pending: 0, received: 300, slipRefs: ['202612087AOa56RtJoi45o88W'] }), job('j1', { pending: 300 })]);
  assert.equal(calls.length, 0);
  assert.equal(out.reply!.text, REPEAT_INCOME_TEXT('ตัดต่อคลิป'));
  assert.equal(out.reply!.cards.length, 0);
});

test('which way: to the account is in; from a client of a job waiting for money is in even when the receiver is not known', () => {
  const own = ownSides(owner([]), 'สมชาย');
  assert.equal(slipDirection(parseSlipRead(slip())!, own), 'in');
  const unknownReceiver = parseSlipRead(slip({ receiver_name: 'นาย ใครก็ไม่รู้', receiver_last4: '9999' }))!;
  assert.equal(slipDirection(unknownReceiver, own), 'out');
  assert.equal(slipDirection(unknownReceiver, own, ['มาลี ศรีสุข']), 'in');
  // The account paying someone who happens to share a client's name is still out: the sender is the account.
  assert.equal(slipDirection(parseSlipRead(slip({ sender_name: 'นาย สมชาย ใจดี', sender_last4: '7890', receiver_name: 'มาลี', receiver_last4: '1234' }))!, own, ['มาลี ศรีสุข']), 'out');
  // Between its own accounts: เลขา decides.
  assert.equal(slipDirection(parseSlipRead(slip({ sender_name: 'นาย สมชาย ใจดี', sender_last4: '8348' }))!, own), 'other');
});

test('picking one: the others of its group are withdrawn after it is saved; a typed ยืนยัน never takes a choice', async () => {
  const jobs = [{ id: 'j1', name: 'ตัดต่อ', client: 'ลูกค้า', type: 'ตัดต่อ', note: '', value: 300, whtRate: 0, received: 0, pending: 300, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-12-01', payDate: '2026-12-10', creditTerm: 0 }];
  const user = { user_id: 'u1', jobs, expenses: [], goals: [], settings: {}, statuses: [{ id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }, { id: 'done', label: 'จ่ายครบ', behavior: 'done' }] } as never;
  const saved: StoredProposal[] = [];
  const toolbox = createToolbox({ user, proposals: { save: async (proposal: StoredProposal) => { saved.push({ ...proposal, baseVersion: 1 }); } }, memory: { remember: async () => undefined }, now: new Date('2026-12-08T05:00:00Z'), channel: 'line', choices: true } as never);
  const group = 'slip_0123456789abcdef01';
  const outcome = await toolbox({ id: 'c1', name: 'propose_record_payment', args: { job_id: 'j1', mode: 'full', date: '2026-12-08', [CHOICE_ARG]: group } });
  assert.equal(outcome.card?.kind, 'confirm');
  assert.equal(choiceGroupOf(saved[0].args), group, 'the group is kept on the proposal');
  const cancelled: unknown[] = [];
  const db = {
    claimProposal: async () => ({ ...saved[0], userId: 'u1' }), finishProposal: async () => undefined, applyChanges: async () => true,
    cancelChoices: async (...args: unknown[]) => { cancelled.push(args); return 1; },
  } as unknown as AssistantDb;
  const result = await confirmProposal(db, 'u1', saved[0].id, { channel: 'line' });
  assert.equal(result.status, 'applied');
  assert.deepEqual(cancelled, [['u1', group, saved[0].id]]);
  // A proposal without a group withdraws nothing.
  cancelled.length = 0;
  await confirmProposal({ ...db, claimProposal: async () => ({ ...saved[0], userId: 'u1', args: { job_id: 'j1', mode: 'full' } }) } as AssistantDb, 'u1', saved[0].id);
  assert.deepEqual(cancelled, []);
  assert.equal(choiceGroupOf({ [CHOICE_ARG]: 'anything else' }), null, 'only a group the server makes');
  // A model's call (the chat's own toolbox) never groups cards: the key is dropped, the card is a plain one.
  const chat: StoredProposal[] = [];
  const chatTools = createToolbox({ user, proposals: { save: async (proposal: StoredProposal) => { chat.push({ ...proposal, baseVersion: 1 }); } }, memory: { remember: async () => undefined }, now: new Date('2026-12-08T05:00:00Z'), channel: 'line' } as never);
  assert.equal((await chatTools({ id: 'c2', name: 'propose_record_payment', args: { job_id: 'j1', mode: 'full', [CHOICE_ARG]: group } })).card?.kind, 'confirm');
  assert.equal(choiceGroupOf(chat[0].args), null);
});
