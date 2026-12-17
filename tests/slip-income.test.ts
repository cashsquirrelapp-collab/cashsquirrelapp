import test from 'node:test';
import assert from 'node:assert/strict';
import { exactMatches, nearMatches, noteNamesJob, sameParty, slipJobCandidates, sureMatch, type IncomeJob } from '../backend/src/ai/slipIncome.js';
import { activeSlipIncome, answerSlipIncome, askIncomeText, incomeAnswer, SLIP_INCOME_KEY, type PendingSlipIncome, type SlipIncomeItem } from '../backend/src/ai/slipIncomeAnswer.js';
import { aiConfig } from '../backend/src/ai/config.js';
import { ownSides, parseSlipRead, slipDirection, slipFast, REPEAT_INCOME_TEXT } from '../backend/src/ai/slipFast.js';
import { CHOICE_ARG, choiceGroupOf, isChoiceCard } from '../backend/src/ai/choices.js';
import { createToolbox } from '../backend/src/ai/tools.js';
import { confirmProposal, handleMessage, type AssistantDb, type StoredProposal } from '../backend/src/ai/service.js';
import type { Provider, ToolCall } from '../backend/src/ai/types.js';

// Owner, 2026-12-08, the three cases: a client's slip of money in that matches one job to the baht → that job, saved; two or
// more to the baht → "which job?", a tap each; none → "what is this income?", the typed answer saved as income received
// (jobs that came close offered as taps beside it). Answers are saved by code: no model, no tokens.

const job = (id: string, over: Partial<IncomeJob> & Record<string, unknown> = {}) => ({ id, name: `งาน ${id}`, client: 'บริษัท อื่น จำกัด', value: 1000, pending: 1000, received: 0, whtRate: 0, status: 'pending', ...over });

test('which jobs a money-in slip may pay: to the baht, a little off, an installment, the full value, a deposit by name', () => {
  // To the baht, nothing else close: sure.
  let found = slipJobCandidates([job('a', { pending: 300 }), job('b', { pending: 5000 })], { amount: 300 });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.exact]), [['a', 'full', true]]);
  assert.equal(sureMatch(found)?.jobId, 'a');
  // To the baht beside one merely close: still that one ("ก็จะล็อกโปรเจกต์นั้น").
  found = slipJobCandidates([job('a', { pending: 300 }), job('close', { pending: 310 })], { amount: 300 });
  assert.equal(sureMatch(found)?.jobId, 'a');
  // Two close ones (within 10%), none to the baht: not sure; offered beside the question, closest first.
  found = slipJobCandidates([job('far', { pending: 310 }), job('near', { pending: 295 }), job('big', { pending: 5000 })], { amount: 300 });
  assert.deepEqual(nearMatches(found).map(item => item.jobId), ['near', 'far']);
  assert.equal(sureMatch(found), null);
  assert.deepEqual(exactMatches(found), []);
  // Two to the baht: asked which.
  found = slipJobCandidates([job('x', { pending: 300 }), job('y', { pending: 300 })], { amount: 300 });
  assert.equal(sureMatch(found), null);
  assert.deepEqual(exactMatches(found).map(item => item.jobId).sort(), ['x', 'y']);
  // 20% off: only when the payer is the job's client.
  assert.deepEqual(slipJobCandidates([job('c', { pending: 375 })], { amount: 300 }), []);
  assert.deepEqual(slipJobCandidates([job('c', { pending: 375, client: 'มาลี ศรีสุข' })], { amount: 300, sender_name: 'นางสาว มาลี ศ.' }).map(item => item.jobId), ['c']);
  // An installment not yet received: that installment (partial, its own amount); a received one never counts.
  found = slipJobCandidates([job('i', { pending: 900, installments: [{ label: 'งวดที่ 1', amount: 300, status: 'paid' }, { label: 'งวดที่ 2', amount: 300 }, { label: 'งวดที่ 3', amount: 300 }] })], { amount: 300 });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.amount, item.exact]), [['i', 'partial', 300, true]]);
  // A client who paid the whole value without withholding 3%: the job, received in full.
  found = slipJobCandidates([job('w', { value: 10000, whtRate: 3, pending: 9700 })], { amount: 10000 });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.exact]), [['w', 'full', true]]);
  // A deposit (much less than the rest): only when the payer or the note names the job, and never to the baht.
  assert.deepEqual(slipJobCandidates([job('d', { pending: 2000 })], { amount: 500 }), []);
  found = slipJobCandidates([job('d', { pending: 2000, name: 'แก้ดราฟโลโก้' })], { amount: 500, memo: 'แก้ดราฟ 4' });
  assert.deepEqual(found.map(item => [item.jobId, item.mode, item.amount, item.exact]), [['d', 'partial', 500, false]]);
  // The payer's name lifts a job above a closer one.
  found = slipJobCandidates([job('stranger', { pending: 300 }), job('client', { pending: 310, client: 'มาลี ศรีสุข' })], { amount: 305, sender_name: 'นางสาว มาลี ศ.' });
  assert.equal(found[0].jobId, 'client');
  // At most five to the baht, three close.
  assert.equal(exactMatches(slipJobCandidates(['1', '2', '3', '4', '5', '6', '7'].map(id => job(id, { pending: 300 })), { amount: 300 })).length, 5);
  assert.equal(nearMatches(slipJobCandidates(['1', '2', '3', '4', '5'].map(id => job(id, { pending: 310 })), { amount: 300 })).length, 3);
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

test('case 1: one job to the baht → that job, saved like a clear slip (no choice), even beside one merely close', async () => {
  const { out, calls } = await read([job('j1', { name: 'ตัดต่อคลิปรีวิว', client: 'มาลี ศรีสุข', pending: 300 }), job('j3', { pending: 310 }), job('j2', { pending: 9000 })]);
  assert.deepEqual(calls.map(call => [call.name, call.args]), [['propose_record_payment', { job_id: 'j1', mode: 'full', date: '2026-12-08', slip: receiverSlip }]]);
  assert.equal(out.reply!.cards.length, 1);
  assert.equal((out.reply!.cards[0] as { fromSlip?: boolean }).fromSlip, true);
  assert.ok(!isChoiceCard(out.reply!.cards[0]));
  assert.equal(out.reply!.text, 'อ่านสลิปแล้ว ยอด ฿300 ตรงกับงาน “ตัดต่อคลิปรีวิว” บันทึกรับเงินให้ครับ');
  assert.equal(out.reply!.routing?.reason, 'slip_income_sure');
  assert.equal(out.pending, undefined, 'nothing to ask');
  assert.ok(out.reply!.tokens >= 1 && out.costUsd > 0);
});

test('case 2: two jobs to the baht → "which job?", a tap each in one group, kept for a typed answer too', async () => {
  const { out, calls } = await read([job('b', { name: 'ตัดต่อ B', client: 'คุณบี', pending: 300 }), job('c', { name: 'ตัดต่อ C', client: 'ไม่ระบุ', pending: 300 }), job('a', { name: 'ตัดต่อ A', pending: 3000 })]);
  assert.deepEqual(calls.map(call => call.args.job_id).sort(), ['b', 'c']);
  const group = calls[0].args[CHOICE_ARG] as string;
  assert.ok(choiceGroupOf(calls[0].args) && group === calls[1].args[CHOICE_ARG]);
  const cards = out.reply!.cards as { choice?: Record<string, unknown>; fromSlip?: boolean }[];
  const byLabel = Object.fromEntries(cards.map(card => [card.choice!.label, card.choice]));
  assert.deepEqual(byLabel['ตัดต่อ B · คุณบี'], { group, of: 2, label: 'ตัดต่อ B · คุณบี', detail: 'ค้างรับ ฿300', total: 300 });
  assert.ok(byLabel['ตัดต่อ C'], 'no client: the name alone');
  assert.ok(cards.every(card => !card.fromSlip));
  assert.equal(out.reply!.text, 'ยอด ฿300 ตรงกับ 2 งาน เป็นเงินของงานไหนครับ');
  assert.equal(out.reply!.routing?.reason, 'slip_income_choice');
  assert.deepEqual(out.pending, { group, amount: 300, date: '2026-12-08', client: 'มาลี ศ.', slip: receiverSlip, memo: 'แก้ดราฟ 4', offered: 2, exact: true });
});

test('case 3: no job to the baht → "what is this income?" in a line; jobs that came close as taps beside it', async () => {
  // Nothing close: no card at all, only the question (the slip's note offered as the name).
  const none = await read([job('big', { pending: 9000 })]);
  assert.equal(none.calls.length, 0);
  assert.deepEqual(none.out.reply!.cards, []);
  assert.equal(none.out.reply!.text, 'เงินเข้า ฿300 เป็นรายรับของอะไรครับ ในสลิปเขียนว่า “แก้ดราฟ 4” ใช้ชื่อนี้พิมพ์ ใช่ หรือพิมพ์ชื่ออื่นได้เลย');
  assert.equal(none.out.reply!.routing?.reason, 'slip_income_ask');
  assert.equal(none.out.pending?.offered, 0);
  const plain = await read([], slip({ memo: '' }));
  assert.equal(plain.out.reply!.text, 'เงินเข้า ฿300 เป็นรายรับของอะไรครับ พิมพ์สั้น ๆ ได้เลย เช่น ค่าตัดต่อ');
  assert.equal(plain.out.pending?.memo, undefined);
  // Close ones: offered as taps beside the question, with the slip's own amount and payer on their cards.
  const { out, calls } = await read([job('far', { pending: 320 }), job('near', { pending: 295 }), job('big', { pending: 9000 })]);
  assert.deepEqual(calls.map(call => call.args.job_id), ['near', 'far']);
  const cards = out.reply!.cards as { choice?: { of: number; detail?: string }; changes: { label: string; value: string }[] }[];
  assert.deepEqual(cards.map(card => [card.choice?.of, card.choice?.detail]), [[2, 'ค้างรับ ฿295'], [2, 'ค้างรับ ฿320']]);
  assert.deepEqual(cards[0].changes.slice(1), [{ label: 'ยอดในสลิป', value: '฿300' }, { label: 'โอนจาก', value: 'นางสาว มาลี ศ.' }]);
  assert.equal(out.reply!.text, 'เงินเข้า ฿300 งานที่ยอดใกล้ที่สุดคือ “งาน near · บริษัท อื่น จำกัด” (ค้างรับ ฿295) ถ้าใช่งานนี้หรืองานอื่นด้านล่าง กดเลือกที่การ์ดได้เลย ถ้าไม่ใช่ พิมพ์บอกว่าเป็นรายรับของอะไรครับ');
  assert.deepEqual([out.pending?.offered, out.pending?.exact], [2, false]);
  // A suspicious slip says so under the question.
  assert.match((await read([], slip({ sender_bank: 'กสิกรไทย' }))).out.reply!.text, /^เงินเข้า ฿300 เป็นรายรับของอะไรครับ/);
});

test('what a reply to the question means: a name, the slip\'s note accepted, skip, or not an answer', () => {
  const item = { amount: 300, memo: 'แก้ดราฟ 4' };
  assert.deepEqual(incomeAnswer('ค่าตัดต่อ', item), { name: 'ค่าตัดต่อ' });
  assert.deepEqual(incomeAnswer('เป็นค่าออกแบบโลโก้ครับ', item), { name: 'ค่าออกแบบโลโก้' });
  assert.deepEqual(incomeAnswer('ค่าตัดต่อ 300 บาท', item), { name: 'ค่าตัดต่อ' }, 'the slip\'s own amount is left off');
  assert.deepEqual(incomeAnswer('ใช่', item), { name: 'แก้ดราฟ 4' });
  assert.equal(incomeAnswer('ใช่', { amount: 300 }), null, 'no note to accept');
  assert.deepEqual(incomeAnswer('ไม่ต้องบันทึก', item), { skip: true });
  for (const other of ['ค่ากาแฟ 60', 'สรุปเดือนนี้', 'งานไหนค้างบ้าง?', 'ทำใบเสนอราคา', 'ก', 'ค่า'.repeat(31), 'ค่าตัดต่อ\nอีกบรรทัด']) assert.equal(incomeAnswer(other, item), null, other);
  assert.equal(askIncomeText({ amount: 1000, offered: 3, exact: true }), 'ยอด ฿1,000 ตรงกับ 3 งาน เป็นเงินของงานไหนครับ');
  const state = { at: '2026-12-08T12:00:00.000Z', items: [{ group: 'slip_0123456789abcdef01', amount: 300, date: '2026-12-08', client: 'มาลี ศ.', slip: receiverSlip, offered: 0, exact: false }] };
  assert.ok(activeSlipIncome(state, Date.parse('2026-12-08T12:29:00Z')));
  assert.equal(activeSlipIncome(state, Date.parse('2026-12-08T12:31:00Z')), null, 'gone after 30 minutes');
  assert.equal(activeSlipIncome({ at: state.at, items: [] }, Date.parse(state.at)), null);
});

test('the typed answer is saved as income received, the slip\'s taps withdrawn, the next slip asked; a tap already made ends it', async () => {
  const item = (group: string, amount: number): SlipIncomeItem => ({ group, amount, date: '2026-12-08', client: 'มาลี ศ.', slip: receiverSlip, offered: 1, exact: false });
  const g1 = 'slip_0123456789abcdef01'; const g2 = 'slip_0123456789abcdef02';
  const calls: ToolCall[] = []; const confirmed: string[] = []; const cancelled: [string, string][] = [];
  const deps = (taken: string[] = []) => ({
    execute: async (call: ToolCall) => { calls.push(call); return { result: { ok: true }, card: { kind: 'confirm', id: `p_new${calls.length}`, title: 'เพิ่มงานใหม่ 1 งาน', changes: [] } } as never; },
    confirm: async (id: string) => { confirmed.push(id); return { path: '/jobs?job=j9' }; },
    cancelGroup: async (group: string, except: string) => { cancelled.push([group, except]); },
    taken: async (group: string) => taken.includes(group),
  });
  const state: PendingSlipIncome = { at: '2026-12-08T12:00:00.000Z', items: [item(g1, 300), item(g2, 1500)] };
  const first = await answerSlipIncome(state, 'ค่าตัดต่อ', deps());
  assert.deepEqual(calls[0].args, { name: 'ค่าตัดต่อ', value: 300, client: 'มาลี ศ.', delivered: true, delivery_date: '2026-12-08', payment_status: 'paid', paid_date: '2026-12-08', wht_rate: 0, slip: receiverSlip });
  assert.deepEqual(confirmed, ['p_new1']);
  assert.deepEqual(cancelled, [[g1, 'p_new1']]);
  assert.equal(first!.text, 'บันทึกรายรับ “ค่าตัดต่อ” ฿300 แล้วครับ\n\nเงินเข้า ฿1,500 เป็นรายรับของอะไรครับ ถ้าเป็นงานด้านล่างกดเลือกได้เลย พิมพ์สั้น ๆ ได้เลย เช่น ค่าตัดต่อ');
  assert.deepEqual(first!.cards, [{ kind: 'confirm', id: 'p_new1', title: 'เพิ่มงานใหม่ 1 งาน', changes: [], status: 'applied', path: '/jobs?job=j9' }]);
  assert.deepEqual(first!.state?.items.map(entry => entry.group), [g2]);
  // The last one: skip.
  const last = await answerSlipIncome(first!.state!, 'ไม่ต้อง', deps());
  assert.equal(last!.text, 'ไม่บันทึกสลิป ฿1,500 นี้ครับ');
  assert.equal(last!.state, null);
  assert.deepEqual(cancelled.at(-1), [g2, '']);
  // A job of the first slip was tapped already: that slip is over, the answer goes to the next one.
  calls.length = 0;
  const next = await answerSlipIncome(state, 'ค่าถ่ายรูป', deps([g1]));
  assert.equal(calls[0].args.value, 1500);
  assert.equal(next!.state, null);
  // Not an answer: nothing saved.
  assert.equal(await answerSlipIncome(state, 'สรุปเดือนนี้', deps()), null);
  assert.equal(await answerSlipIncome(state, 'ค่าตัดต่อ', deps([g1, g2])), null);
});

test('in the chat (app and LINE) the typed answer is saved with no model and no tokens; the question is then dropped', async () => {
  const statuses = [{ id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }, { id: 'done', label: 'จ่ายครบ', behavior: 'done' }];
  const group = 'slip_0123456789abcdef01';
  const pendingState = { at: '2026-12-08T11:50:00.000Z', items: [{ group, amount: 300, date: '2026-12-08', client: 'มาลี ศ.', slip: receiverSlip, memo: 'แก้ดราฟ 4', offered: 0, exact: false }] };
  const store = () => {
    const saved: StoredProposal[] = []; const kept: unknown[] = []; const cancels: unknown[][] = []; const settles: number[] = [];
    return { saved, kept, cancels, settles, db: {
      async loadAccount(userId: string) { return { user: { user_id: userId, jobs: [], expenses: [], goals: [], statuses, settings: {}, notif_settings: { [SLIP_INCOME_KEY]: pendingState } } as never, versions: {} }; },
      async reserve() { return { ok: true, usedTokens: 0, usedRequests: 0 }; },
      async settle(input: { costUsd: number; tokens: number }) { settles.push(input.costUsd); return input.tokens; },
      async usage() { return { tokens: 0, requests: 0 }; },
      async saveProposal(proposal: StoredProposal) { saved.push({ ...proposal, baseVersion: 1 }); },
      async claimProposal(_user: string, id: string) { const found = saved.find(item => item.id === id); return found ? { ...found, userId: 'u1' } : null; },
      async finishProposal() {}, async cancelProposal() { return false; }, async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
      async cancelChoices(...args: unknown[]) { cancels.push(args); return 0; },
      async choiceTaken() { return false; },
      async keepSlipIncome(_user: string, state: unknown) { kept.push(state); },
    } as unknown as AssistantDb };
  };
  const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' });
  const noModel = (async () => { throw new Error('no model call'); }) as unknown as typeof fetch;
  const plan = { plan: 'pro' as const, tokens: 1650, bucket: '2026-12-01' };
  const app = store();
  const reply = await handleMessage(app.db, { config, now: new Date('2026-12-08T12:00:00Z'), fetchImpl: noModel }, 'u1', plan as never, { text: 'ใช่', channel: 'app' });
  assert.equal(reply.text, 'บันทึกรายรับ “แก้ดราฟ 4” ฿300 แล้วครับ');
  assert.equal(reply.cards?.length, 1);
  assert.equal((reply.cards![0] as { status?: string }).status, 'applied');
  assert.equal(app.saved[0].kind, 'add_job');
  assert.deepEqual(app.kept, [null], 'the question is over');
  assert.deepEqual(app.cancels, [['u1', group, app.saved[0].id]]);
  assert.deepEqual(app.settles, [0]);
  const line = store();
  const inLine = await handleMessage(line.db, { config, now: new Date('2026-12-08T12:00:00Z'), fetchImpl: noModel }, 'u1', plan as never, { text: 'ค่าตัดต่อ', channel: 'line' });
  assert.equal(inLine.text, 'บันทึกรายรับ “ค่าตัดต่อ” ฿300 แล้วครับ');
  assert.deepEqual(inLine.cards, [], 'LINE says it in words');
  // Long after (over 30 minutes), the same word is not taken as an answer.
  const late = store();
  await handleMessage(late.db, { config, now: new Date('2026-12-08T12:40:00Z'), fetchImpl: noModel }, 'u1', plan as never, { text: 'ค่าตัดต่อ', channel: 'app' }).catch(() => undefined);
  assert.equal(late.saved.length, 0);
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

test('LINE: a slip\'s jobs to pick are ONE short card under the question, a button per job; other cards keep their own', async () => {
  process.env.APP_URL = process.env.APP_URL || 'https://krarok.com';
  const { shapeLineReply } = await import('../backend/src/ai/lineFormat.js');
  const group = 'slip_0123456789abcdef01';
  const pick = (n: number, label: string) => ({ kind: 'confirm', id: `p_${n}`, title: 'บันทึกรับเงินครบ', changes: [{ label: 'งาน', value: label }, { label: 'ยอดรับ', value: '฿1,000' }],
    choice: { group, of: 2, label, detail: 'ค้างรับ ฿1,000', total: 1000 } }) as never;
  const shaped = shapeLineReply('ยอด ฿1,000 ตรงกับ 2 งาน เป็นเงินของงานไหนครับ', [pick(1, 'ตัดต่อ B · คุณบี'), pick(2, 'ตัดต่อ C')]);
  assert.equal(shaped.messages.length, 2, 'the question, then one card');
  assert.equal(shaped.messages[0].type, 'text');
  const card = JSON.stringify(shaped.messages[1]);
  assert.equal((shaped.messages[1] as { contents: { type: string } }).contents.type, 'bubble');
  assert.match(card, /เป็นเงินของงานไหน/);
  assert.match(card, /"data":"ai:confirm:p_1"/);
  assert.match(card, /"data":"ai:confirm:p_2"/);
  assert.match(card, /"label":"ตัดต่อ B · คุณบี"/);
  assert.doesNotMatch(card, /ai:cancel|ยืนยันทั้งหมด/);
  // One job close: the same short card, asking whether it is that one.
  const one = shapeLineReply('เงินเข้า ฿1,000 เป็นรายรับของอะไรครับ', [{ ...(pick(3, 'ตัดต่อ D') as object), choice: { group, of: 1, label: 'ตัดต่อ D', detail: 'ค้างรับ ฿1,050', total: 1000 } } as never]);
  assert.match(JSON.stringify(one.messages[1]), /ใช่งานนี้ไหม/);
});

test('a bank\'s "เงินเข้า" notification is money in like a slip: the closest job is named and offered, no QR warning', async () => {
  // Owner, 2026-12-17: a bank's LINE notification "เงินเข้า 11,800" with a job of ฿10,800 waiting went to เลขา, which offered
  // sums of jobs. Now it is read as money in and the job closest to it is named in one line, a tap to match it.
  const alert = JSON.stringify({ is_slip: false, money_alert: 'in', money_document: true, bank_app: true, amount: 11800, date: '2026-12-08',
    sender_name: '', sender_bank: '', sender_last4: '', receiver_name: '', receiver_bank: 'กรุงไทย', receiver_last4: '1111', reference: '', memo: '', category: 'อื่นๆ' });
  const parsed = parseSlipRead(alert)!;
  assert.deepEqual([parsed.is_slip, parsed.money_alert, parsed.bank_app], [true, 'in', false]);
  assert.equal(slipDirection(parsed, { names: new Set(), last4: new Set() }), 'in', 'an alert of money in is in, account digits unknown or not');
  const { out, calls } = await read([job('clip', { name: 'งาน 12 คลิป', client: 'ไม่ระบุ', value: 10800, pending: 10800 }), job('cream', { pending: 1000 })], alert);
  assert.deepEqual(calls.map(call => [call.args.job_id, call.args.mode]), [['clip', 'full']]);
  assert.equal(out.reply!.text, 'เงินเข้า ฿11,800 งานที่ยอดใกล้ที่สุดคือ “งาน 12 คลิป” (ค้างรับ ฿10,800) ถ้าใช่ กดเลือกที่การ์ดได้เลย ถ้าไม่ใช่ พิมพ์บอกว่าเป็นรายรับของอะไรครับ');
  assert.equal(out.pending?.nearest, '“งาน 12 คลิป” (ค้างรับ ฿10,800)');
  // Neither way said: not an alert.
  const plain = parseSlipRead(JSON.stringify({ is_slip: false, money_alert: '', money_document: true, amount: 500 }))!;
  assert.deepEqual([plain.is_slip, plain.money_alert], [false, null]);
});

test('a screenshot of money going out (a bank, wallet or card alert) is an expense by itself; no date shown means today', async () => {
  // Owner, 2026-12-18: "ทำการแคปหน้าจอแล้วก็เอามาบันทึกเองว่านี่เป็นรายรับหรือรายจ่าย".
  const alert = (over: Record<string, unknown>) => JSON.stringify({ is_slip: false, money_alert: 'out', money_document: true, bank_app: true, amount: 450, date: null,
    sender_name: '', sender_bank: 'กสิกรไทย', sender_last4: '1111', receiver_name: 'ร้านกาแฟตัวอย่าง', receiver_bank: '', receiver_last4: '', reference: '', memo: '', category: 'อาหารและเครื่องดื่ม', ...over });
  const parsed = parseSlipRead(alert({}))!;
  assert.deepEqual([parsed.is_slip, parsed.money_alert, parsed.bank_app], [true, 'out', false]);
  assert.equal(slipDirection(parsed, { names: new Set(), last4: new Set() }), 'out');
  assert.equal(slipDirection(parseSlipRead(alert({ receiver_last4: '7890' }))!, { names: new Set(), last4: new Set(['7890']) }), 'other', 'to its own account: เลขา decides');
  const { out, calls } = await read([job('clip', { pending: 450 })], alert({}));
  assert.deepEqual(calls.map(call => [call.name, call.args.name, call.args.amount, call.args.date]), [['propose_add_expense', 'ร้านกาแฟตัวอย่าง', 450, '2026-12-08']]);
  assert.equal(out.reply!.text, 'อ่านสลิปแล้ว เตรียมรายจ่ายให้ครับ');
  // An old alert key still reads as money in.
  assert.equal(parseSlipRead(JSON.stringify({ is_slip: false, money_in_alert: true, amount: 100 }))!.money_alert, 'in');
});
