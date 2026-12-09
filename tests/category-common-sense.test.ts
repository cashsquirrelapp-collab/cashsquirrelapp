import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { madeUpCategory } from '../shared/expenseCategory';
import { guessCategory } from '../backend/src/ai/guessCategory';
import type { AiConfig } from '../backend/src/ai/config';
import { lineSavedHistoryText, recordRef, repeatMark, savedMark } from '../backend/src/ai/crossChannel';
import { createToolbox, type Proposal } from '../backend/src/ai/tools';
import { confirmProposal, type AssistantDb, type StoredProposal } from '../backend/src/ai/service';
import { buildSystemPrompt } from '../backend/src/ai/prompt';
import { handleAssistantMessage, type LineAssistantDependencies, type UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-10, LINE screenshots: a slip answered "สลิปนี้บันทึกไว้แล้ว", then "อันนี้เป็นค่าก๋วยเตี๋ยวนะ" answered as if
// done, then "เปลี่ยนเป็นหมวดการกิน" made an edit card for another expense of ฿59. And: "มันควรมี common sense ไว้ในการจัด
// หมวดหมู่ ... มึงสามารถสร้างหมวดหมู่ขึ้นมาได้เองโดยที่ไม่จำเป็นต้องกำหนดหมวดหมู่แค่ในตัวที่มันกำหนดให้". Synthetic data only.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://preview.example.test';
process.env.LIFF_ID = '1234567890-abcdefgh';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const USER = '33333333-3333-4333-8333-333333333333';
const account = (extra: Record<string, unknown> = {}) => ({ user_id: USER, statuses: [], goals: [], settings: {}, jobs: [], expenses: [], invoices: [], ...extra } as any);

test('a category เลขา makes up is a short name for a kind of spending, never an amount, a link or อื่นๆ', () => {
  assert.equal(madeUpCategory('ท่องเที่ยว'), 'ท่องเที่ยว');
  assert.equal(madeUpCategory('  หมวดหมู่ คอร์สเรียน '), 'คอร์สเรียน');
  assert.equal(madeUpCategory('สปอนเซอร์', ['ค่าอุปกรณ์/ซอฟต์แวร์', 'สปอนเซอร์']), 'สปอนเซอร์');
  assert.equal(madeUpCategory('Sponsor', ['sponsor']), 'sponsor');
  for (const bad of ['อื่นๆ', '', 'ค่าทัวร์ 20000', 'https://example.com', 'a@b.co', 'ชื่อยาวมากเกินกว่าที่จะเป็นหมวดหมู่ได้จริงๆ', 42]) assert.equal(madeUpCategory(bad), null, String(bad));
});

const config = { geminiKey: 'test-key', actionModel: 'gemini-3.5-flash-lite', timeoutMs: 5000 } as unknown as AiConfig;
const answering = (answer: Record<string, unknown>, seen: any[] = []) => (async (_url: unknown, init?: RequestInit) => {
  seen.push(JSON.parse(String(init?.body)));
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 8 } }), { headers: { 'content-type': 'application/json' } });
}) as unknown as typeof fetch;
const OPTIONS = ['ค่าอุปกรณ์/ซอฟต์แวร์', 'ค่าเดินทาง/น้ำมัน', 'อาหาร/รับรองลูกค้า', 'อื่นๆ'];

test('the short guess names a new category when none of the list fits, and keeps the list when one does', async () => {
  const seen: any[] = [];
  const trip = await guessCategory(config, 'ไปเที่ยวจีน', OPTIONS, { fetchImpl: answering({ category: 'อื่นๆ', new: 'ท่องเที่ยว' }, seen) });
  assert.equal(trip.choice, 'ท่องเที่ยว');
  assert.ok(trip.costUsd > 0);
  // The model is told it may make one up, and how.
  assert.ok(seen[0].generationConfig.responseSchema.properties.new);
  assert.match(seen[0].systemInstruction.parts[0].text, /common sense/);
  // A fitting list item wins over a made-up name; a bad name leaves อื่นๆ; an item of the list typed as new is that item.
  assert.equal((await guessCategory(config, 'ก๋วยเตี๋ยว', OPTIONS, { fetchImpl: answering({ category: 'อาหาร/รับรองลูกค้า', new: 'ก๋วยเตี๋ยว' }) })).choice, 'อาหาร/รับรองลูกค้า');
  assert.equal((await guessCategory(config, 'อะไรสักอย่าง', OPTIONS, { fetchImpl: answering({ category: 'อื่นๆ', new: 'ค่า 500 บาท' }) })).choice, 'อื่นๆ');
  assert.equal((await guessCategory(config, 'แท็กซี่ชลบุรี', OPTIONS, { fetchImpl: answering({ category: 'อื่นๆ', new: 'ค่าเดินทาง/น้ำมัน' }) })).choice, 'ค่าเดินทาง/น้ำมัน');
});

test('LINE history names the saved record and the slip recorded before by id, so a change asked next goes to that record', () => {
  assert.equal(recordRef({ kind: 'add_expense', recordId: 'e-35' }), 'expense_id=e-35');
  assert.equal(recordRef({ kind: 'record_payment', jobId: 'j1' }), 'job_id=j1');
  assert.equal(recordRef({ kind: 'add_document', recordId: 'd1' }), null);
  assert.equal(recordRef({ kind: 'add_expense', recordId: 'bad id]' }), null);
  assert.equal(savedMark('บันทึกรายจ่ายแล้ว', 'ค่าข้าว', 'expense_id=e-35'), '[บันทึกแล้ว: บันทึกรายจ่ายแล้ว · ค่าข้าว · expense_id=e-35]');
  assert.equal(repeatMark({ kind: 'expense', id: 'e-35', name: 'TUNGNGERN (ร้านข้าว)' }),
    '[บันทึกไว้ก่อนแล้ว: สลิปนี้คือรายจ่าย “TUNGNGERN (ร้านข้าว)” ไม่ได้บันทึกซ้ำ · expense_id=e-35]');
  assert.equal(lineSavedHistoryText('อ่านสลิปแล้ว เตรียมรายจ่ายให้ครับ', [], [], [{ kind: 'expense', id: 'e-35', name: 'ร้านข้าว' }]),
    'อ่านสลิปแล้ว เตรียมรายจ่ายให้ครับ\n[บันทึกไว้ก่อนแล้ว: สลิปนี้คือรายจ่าย “ร้านข้าว” ไม่ได้บันทึกซ้ำ · expense_id=e-35]');
});

function fakeDb(user = account()) {
  const proposals: StoredProposal[] = [];
  const kept: any[] = [];
  const db = {
    loadAccount: async () => ({ user, versions: {}, absentRecords: [] }),
    saveProposal: async (proposal: StoredProposal) => { proposals.push({ ...proposal, status: 'pending' } as any); },
    claimProposal: async (owner: string, id: string) => { const row: any = proposals.find(item => item.id === id && item.userId === owner && (item as any).status === 'pending'); if (!row) return null; row.status = 'applying'; return row; },
    finishProposal: async (_owner: string, id: string, status: string) => { const row: any = proposals.find(item => item.id === id); if (row) row.status = status; },
    applyChanges: async () => true,
    memories: async () => [],
    remember: async () => undefined,
    keepOwnChoice: async (_owner: string, choice: unknown) => { kept.push(choice); },
  } as unknown as AssistantDb;
  const store = { save: async (proposal: Proposal) => { await (db as any).saveProposal({ ...proposal, baseVersion: null }); } };
  return { db, kept, store, user };
}

test('a slip recorded before carries the record it already is on its card', async () => {
  const user = account({ expenses: [{ id: 'e-35', name: 'ร้านข้าวคลุกน้ำพริก', amount: 35, category: 'อาหาร/รับรองลูกค้า', date: '2026-12-09', note: '', slipRef: 'C2026120963432' }] });
  const fake = fakeDb(user);
  const outcome = await createToolbox({ user, proposals: fake.store, memory: { remember: async () => undefined } })({ id: 'a', name: 'propose_add_expense', args: {
    name: 'TUNGNGERN', amount: 35, category: 'อาหาร/รับรองลูกค้า', date: '2026-12-09', slip: { own_side: 'sender', reference: 'C2026120963432' } } });
  assert.deepEqual((outcome.card as any).repeatOf, { kind: 'expense', id: 'e-35', name: 'ร้านข้าวคลุกน้ำพริก' });
  assert.equal((outcome.result as any).duplicate_slip.recorded_as, 'expense');
});

const JOB = { value: 3000, client: 'ไม่ระบุ', delivered: false, payment_status: 'unpaid', credit_term_days: 0, wht_rate: 0 };
test('a confirmed card keeps its made-up category or job type for the account; a new job card shows its type', async () => {
  const fake = fakeDb();
  const toolbox = createToolbox({ user: fake.user, proposals: fake.store, memory: { remember: async () => undefined } });
  const expense = (await toolbox({ id: 'a', name: 'propose_add_expense', args: { name: 'ทัวร์จีน', amount: 20000, category: 'ท่องเที่ยว', date: '2026-12-10' } })).card as any;
  await confirmProposal(fake.db, USER, expense.id);
  const job = (await toolbox({ id: 'b', name: 'propose_add_job', args: { ...JOB, name: 'ตัดคลิปรีวิว', type: 'ตัดต่อวิดีโอ' } })).card as any;
  assert.ok(job.changes.some((row: any) => row.label === 'ประเภทงาน' && row.value === 'ตัดต่อวิดีโอ'));
  await confirmProposal(fake.db, USER, job.id);
  assert.deepEqual(fake.kept, [{ category: 'ท่องเที่ยว' }, { jobType: 'ตัดต่อวิดีโอ' }]);
  // A job with no type says nothing about it.
  const plain = (await toolbox({ id: 'c', name: 'propose_add_job', args: { ...JOB, name: 'งานถ่ายรูป' } })).card as any;
  assert.ok(!plain.changes.some((row: any) => row.label === 'ประเภทงาน'));
});

test('the action prompt asks for categories by common sense, a new one when none fits, and an edit of the marked record', () => {
  const prompt = buildSystemPrompt({ route: 'action', plan: 'pro', nowLocal: '10 ธ.ค. 2569 10:00', knowledge: 'K', accountContext: '{}', channel: 'line' });
  // secretary-v55 (owner, 2026-12-10: "ทำไมไม่เป็นหมวดหมู่อาหารอย่างเดียว"): everyday food อาหาร, a meal with a client อาหาร/รับรองลูกค้า.
  assert.match(prompt, /ก๋วยเตี๋ยว, กาแฟ, ค่ากินกับเพื่อน\) อาหาร, and อาหาร\/รับรองลูกค้า only\s+for a meal with or for a client/);
  assert.match(prompt, /never a wider one that says more than the\s+user did/);
  assert.match(prompt, /ท่องเที่ยว for a trip/);
  assert.match(prompt, /"อันนี้เป็นค่าก๋วยเตี๋ยวนะ"\) asks to correct it: propose_edit_expense/);
  assert.match(prompt, /carries expense_id or job_id[\s\S]{0,120}edit that id \(no search, never another record\)/);
});

function lineChat() {
  const user: UserRow = { user_id: USER, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const persisted: any[] = [];
  const remembered: any[] = [];
  const guessed: string[] = [];
  const deps = {
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async assistantAnswer() { return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
    async saveExpenseDraft(u: UserRow, draft: any) { u.notif_settings = { ...u.notif_settings, pendingExpenseDraft: { createdAt: new Date().toISOString(), draft } }; },
    async clearExpenseDraft(u: UserRow) { const rest: any = { ...u.notif_settings }; delete rest.pendingExpenseDraft; u.notif_settings = rest; },
    async persistExpense(_u: UserRow, expense: any) { persisted.push(expense); return true; },
    async rememberOwnChoice(_id: string, _u: unknown, choice: any) { remembered.push(choice); },
  } as Partial<LineAssistantDependencies>;
  return { user, persisted, remembered, guessed, deps };
}

test('LINE: a quick expense no rule knows gets the short guess, and a made-up category is kept for the account', async () => {
  const chat = lineChat();
  await handleAssistantMessage('Uline', 'จ่ายค่าคอร์สเรียน 3000', 'op-1', { ...chat.deps, guessCategory: async (_u: UserRow, name: string) => { chat.guessed.push(name); return 'คอร์สเรียน'; } } as LineAssistantDependencies);
  assert.deepEqual(chat.guessed, ['ค่าคอร์สเรียน']);
  assert.equal(chat.persisted[0].category, 'คอร์สเรียน');
  assert.deepEqual(chat.remembered, [{ category: 'คอร์สเรียน' }]);
  // A name the rules know never asks the model; no guess leaves อื่นๆ and keeps nothing.
  const food = lineChat();
  await handleAssistantMessage('Uline', 'กะเพรา 50 บาท', 'op-2', { ...food.deps, guessCategory: async () => { food.guessed.push('x'); return 'x'; } } as LineAssistantDependencies);
  assert.deepEqual(food.guessed, []);
  // Everyday food is อาหาร (secretary-v55), which the account keeps the first time so the app offers it too.
  assert.equal(food.persisted[0].category, 'อาหาร');
  assert.deepEqual(food.remembered, [{ category: 'อาหาร' }]);
  const none = lineChat();
  await handleAssistantMessage('Uline', 'จ่ายค่าคอร์สเรียน 3000', 'op-3', { ...none.deps, guessCategory: async () => null } as LineAssistantDependencies);
  assert.equal(none.persisted[0].category, 'อื่นๆ');
  assert.deepEqual(none.remembered, []);
});
