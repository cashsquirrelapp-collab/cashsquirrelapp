import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { categorySaid, justSavedRecord, pointsBack, saidAboutIt, seesSlip } from '../backend/src/services/lineSavedRecord';
import { lineSavedHistoryText, savedMark } from '../backend/src/ai/crossChannel';
import { handleAssistantMessage, type LineAssistantDependencies, type UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-10, LINE screenshots: a slip of ฿35 was saved as อาหาร, then "อันนี้กูไปตลาดมาจ่ายค่าอาหารไป" was read as a new
// expense and asked "จ่ายไปเท่าไหร่ล่ะเพื่อน", then "ตามที่เห้น" and "นี่ไง" (quoting the slip) were answered "ในรูปมันไม่มีตัวเลข":
// "เหมือนน้องจะยังสื่อสารไม่เข้าใจ ... เหมือนจะยังจำอันเก่าไม่ได้". Synthetic data only.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://preview.example.test';
process.env.LIFF_ID = '1234567890-abcdefgh';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const USER = '44444444-4444-4444-8444-444444444444';
const SLIP_ID = 'e-slip-1';
const slipTurn = (id = SLIP_ID) => lineSavedHistoryText('อ่านสลิปแล้ว', [], [{ title: 'บันทึกรายจ่ายแล้ว', name: 'ร้านข้าวตัวอย่าง · ฿35.00 · อาหาร/รับรองลูกค้า', ref: `expense_id=${id}` }]);

test('the record the last answer saved is found by its id; none, several or an older turn give nothing', () => {
  assert.deepEqual(justSavedRecord([{ role: 'user', text: '[ส่งไฟล์] รูปจาก LINE' }, { role: 'assistant', text: slipTurn() }]), { kind: 'expense', id: SLIP_ID });
  assert.deepEqual(justSavedRecord([{ role: 'assistant', text: savedMark('บันทึกรับเงินแล้ว', 'งานตัวอย่าง', 'job_id=j-9') }]), { kind: 'job', id: 'j-9' });
  assert.deepEqual(justSavedRecord([{ role: 'assistant', text: '[บันทึกไว้ก่อนแล้ว: สลิปนี้คือรายจ่าย “ร้านข้าวตัวอย่าง” ไม่ได้บันทึกซ้ำ · expense_id=e-2]' }]), { kind: 'expense', id: 'e-2' });
  assert.equal(justSavedRecord([{ role: 'assistant', text: `${slipTurn('a')}\n${slipTurn('b')}` }]), null);
  assert.equal(justSavedRecord([{ role: 'assistant', text: slipTurn() }, { role: 'user', text: 'ขอบคุณ' }]), null);
  assert.equal(justSavedRecord([{ role: 'assistant', text: 'บันทึกให้แล้วครับ' }]), null);
  assert.equal(justSavedRecord(undefined), null);
});

test('pointing back at what was just sent, and what the message says about it', () => {
  for (const said of ['อันนี้กูไปตลาดมาจ่ายค่าอาหารไป', 'อันนี้เป็นค่าก๋วยเตี๋ยวนะ', 'สลิปเมื่อกี้ค่าแท็กซี่', 'รายการนี้ค่ากาแฟ', 'ตามที่เห้น', 'นี่ไง', 'ตามสลิปเลย']) assert.ok(pointsBack(said), said);
  for (const said of ['ค่าอาหาร', 'กะเพรา 50 บาท', 'สรุปเดือนนี้', 'นี่เดือนอะไร']) assert.equal(pointsBack(said), false, said);
  assert.ok(seesSlip('ตามที่เห้น'));
  assert.ok(seesSlip('นี่ไง'));
  assert.equal(seesSlip('อันนี้ค่าข้าว'), false);
  assert.equal(saidAboutIt('อันนี้เป็นค่าก๋วยเตี๋ยวนะ'), 'เป็นค่าก๋วยเตี๋ยวนะ');
  assert.equal(categorySaid('อันนี้กูไปตลาดมาจ่ายค่าอาหารไป'), 'อาหาร/รับรองลูกค้า');
  assert.equal(categorySaid('สลิปเมื่อกี้ค่าแท็กซี่ไปชลบุรี'), 'ค่าเดินทาง/น้ำมัน');
  assert.equal(categorySaid('ตามที่เห็น'), null);
});

function lineChat(category = 'อาหาร/รับรองลูกค้า', extra: Partial<UserRow['notif_settings']> = {}) {
  const user: UserRow = {
    user_id: USER, jobs: [], goals: [], settings: {}, statuses: [],
    expenses: [{ id: SLIP_ID, name: 'ร้านข้าวตัวอย่าง', amount: 35, category, date: '2026-12-09' } as any],
    notif_settings: { chatHistoryUpdatedAt: new Date().toISOString(), chatHistory: [{ role: 'user', text: '[ส่งไฟล์] รูปจาก LINE' }, { role: 'assistant', text: slipTurn() }], ...extra } as any,
  };
  const calls = { persisted: [] as any[], edited: [] as any[], asked: [] as string[], drafts: [] as any[], guessed: [] as string[] };
  const deps = {
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async assistantAnswer(_u: UserRow, text: string) { calls.asked.push(text); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
    async saveExpenseDraft(u: UserRow, draft: any) { calls.drafts.push(draft); u.notif_settings = { ...u.notif_settings, pendingExpenseDraft: { createdAt: new Date().toISOString(), draft } }; },
    async clearExpenseDraft(u: UserRow) { const rest: any = { ...u.notif_settings }; delete rest.pendingExpenseDraft; u.notif_settings = rest; },
    async persistExpense(_u: UserRow, expense: any) { calls.persisted.push(expense); return true; },
    async editSavedExpense(_u: UserRow, id: string, fields: any) { calls.edited.push({ id, ...fields }); return { status: 'applied' }; },
    async guessCategory(_u: UserRow, name: string) { calls.guessed.push(name); return 'คอร์สเรียน'; },
  } as Partial<LineAssistantDependencies> as LineAssistantDependencies;
  return { user, calls, deps };
}
const textOf = (messages: any) => (messages ?? []).map((m: any) => m.text ?? m.altText ?? '').join('\n');

test('LINE: "อันนี้…ค่าอาหาร" right after a slip saved as อาหาร says so, with the slip figures; no new expense, no amount asked', async () => {
  const chat = lineChat();
  const reply = await handleAssistantMessage('Uline', 'อันนี้กูไปตลาดมาจ่ายค่าอาหารไป', 'op-1', chat.deps);
  const said = textOf(reply);
  assert.match(said, /รายการนี้อยู่ในหมวดนี้แล้วครับ/);
  assert.match(said, /รายการ: ร้านข้าวตัวอย่าง/);
  assert.match(said, /ยอด: ฿35/);
  assert.match(said, /หมวด: อาหาร\/รับรองลูกค้า/);
  assert.doesNotMatch(said, /เท่าไหร่|กี่บาท/);
  assert.deepEqual(chat.calls.drafts, []);
  assert.deepEqual(chat.calls.persisted, []);
  assert.deepEqual(chat.calls.edited, []);
  assert.deepEqual(chat.calls.asked, []);
});

test('LINE: what the person says the slip was sets its category at once, with a tap to open it', async () => {
  const chat = lineChat('อื่นๆ');
  const reply = await handleAssistantMessage('Uline', 'อันนี้เป็นค่าก๋วยเตี๋ยวนะ', 'op-2', chat.deps);
  assert.deepEqual(chat.calls.edited, [{ id: SLIP_ID, category: 'อาหาร/รับรองลูกค้า' }]);
  assert.match(textOf(reply), /แก้หมวดให้แล้วครับ[\s\S]*หมวด: อื่นๆ → อาหาร\/รับรองลูกค้า/);
  assert.match(JSON.stringify(reply), /incomeExpense%3Fexpense%3De-slip-1/);
  // A kind no rule knows gets the light guess, which may be a category of its own.
  const course = lineChat('อื่นๆ');
  await handleAssistantMessage('Uline', 'สลิปเมื่อกี้ค่าคอร์สเรียนออนไลน์', 'op-3', course.deps);
  assert.equal(course.calls.guessed.length, 1);
  assert.deepEqual(course.calls.edited, [{ id: SLIP_ID, category: 'คอร์สเรียน' }]);
});

test('LINE: "ตามที่เห็น" or "นี่ไง" about the slip gets its figures back, and drops an amount question begun by mistake', async () => {
  const chat = lineChat('อาหาร/รับรองลูกค้า', { pendingExpenseDraft: { createdAt: new Date().toISOString(), draft: { name: 'ค่าอาหาร', asking: 'amount' } } } as any);
  const reply = await handleAssistantMessage('Uline', 'ตามที่เห้น', 'op-4', chat.deps);
  assert.match(textOf(reply), /รายการนี้อยู่ในหมวดนี้แล้วครับ[\s\S]*ยอด: ฿35/);
  assert.equal((chat.user.notif_settings as any).pendingExpenseDraft, undefined);
  assert.deepEqual(chat.calls.persisted, []);
  const quoted = lineChat();
  assert.match(textOf(await handleAssistantMessage('Uline', 'นี่ไง', 'op-5', quoted.deps)), /สลิปนี้บันทึกไว้แล้วครับ[\s\S]*ยอด: ฿35/);
});

test('LINE: about the slip but not settled by rules goes to เลขา, never a new expense; anything else is as before', async () => {
  // An amount in it: เลขา edits that record (its id is in the history).
  const amount = lineChat();
  await handleAssistantMessage('Uline', 'อันนี้จริงๆ 40 บาทนะ', 'op-6', amount.deps);
  assert.deepEqual(amount.calls.asked, ['อันนี้จริงๆ 40 บาทนะ']);
  assert.deepEqual(amount.calls.drafts, []);
  assert.deepEqual(amount.calls.persisted, []);
  // No pointing word: a new quick expense, saved as before.
  const fresh = lineChat();
  await handleAssistantMessage('Uline', 'กะเพรา 50 บาท', 'op-7', fresh.deps);
  assert.equal(fresh.calls.persisted[0]?.amount, 50);
  assert.deepEqual(fresh.calls.edited, []);
  // Nothing saved just before: "อันนี้…" is not about any record.
  const none = lineChat();
  (none.user.notif_settings as any).chatHistory = [{ role: 'user', text: 'สวัสดี' }, { role: 'assistant', text: 'สวัสดีครับ' }];
  await handleAssistantMessage('Uline', 'อันนี้เป็นค่าก๋วยเตี๋ยวนะ', 'op-8', none.deps);
  assert.deepEqual(none.calls.edited, []);
  // While a job draft waits for its answer, a pointing word does not touch the slip.
  const job = lineChat('อื่นๆ', { pendingJobDraft: { createdAt: new Date().toISOString(), draft: { name: 'ตัดคลิป', asking: 'value' } } } as any);
  await handleAssistantMessage('Uline', 'อันนี้เป็นค่าก๋วยเตี๋ยวนะ', 'op-9', { ...job.deps, async saveJobDraft(_u: UserRow, draft: any) { job.calls.drafts.push(draft); } } as LineAssistantDependencies);
  assert.deepEqual(job.calls.edited, []);
});

test('the edit runs เลขา\'s own edit tool and confirms it at once: only the category changes, a new one is kept', async () => {
  const { lineEditSavedExpense } = await import('../backend/src/ai/lineBridge');
  const expense = { id: SLIP_ID, name: 'ร้านข้าวตัวอย่าง', amount: 35, category: 'อื่นๆ', date: '2026-12-09', note: '' };
  const account = { user_id: USER, statuses: [], goals: [], settings: {}, jobs: [], expenses: [expense], invoices: [] } as any;
  const proposals: any[] = [];
  const applied: any[] = [];
  const kept: any[] = [];
  const db = {
    loadAccount: async () => ({ user: account, versions: { [`cashflow_expenses:${SLIP_ID}`]: 3 }, absentRecords: [] }),
    saveProposal: async (proposal: any) => { proposals.push({ ...proposal, status: 'pending' }); },
    claimProposal: async (owner: string, id: string) => { const row = proposals.find(item => item.id === id && item.userId === owner && item.status === 'pending'); if (!row) return null; row.status = 'applying'; return row; },
    finishProposal: async (_owner: string, id: string, status: string) => { const row = proposals.find(item => item.id === id); if (row) row.status = status; },
    applyChanges: async (_owner: string, changes: any) => { applied.push(changes); return true; },
    memories: async () => [],
    remember: async () => undefined,
    keepOwnChoice: async (_owner: string, choice: unknown) => { kept.push(choice); },
  } as any;
  const done = await lineEditSavedExpense({ user_id: USER } as UserRow, SLIP_ID, { category: 'คอร์สเรียน' }, { db });
  assert.equal(done?.kind, 'edit_expense');
  assert.equal(proposals[0].kind, 'edit_expense');
  assert.equal(proposals[0].status, 'applied');
  assert.equal(proposals[0].baseVersion, 3);
  assert.equal(applied.length, 1);
  assert.deepEqual({ ...proposals[0].record, category: undefined }, { ...expense, category: undefined });
  assert.equal(proposals[0].record.category, 'คอร์สเรียน');
  assert.deepEqual(kept, [{ category: 'คอร์สเรียน' }]);
  // Another account's record is never touched.
  assert.equal(await lineEditSavedExpense({ user_id: 'someone-else' } as UserRow, SLIP_ID, { category: 'อาหาร/รับรองลูกค้า' }, { db }), null);
});
