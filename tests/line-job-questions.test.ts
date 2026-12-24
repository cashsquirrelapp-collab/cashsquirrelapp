import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { handleAssistantMessage, buildJobFromDraft, buildExpenseFromDraft, type LineAssistantDependencies, type UserRow, type JobDraft } from '../backend/src/services/lineAssistant';
import { answerJobQuestion, nextJobQuestion, parseThaiDate, prefillJob, recentClients } from '../backend/src/services/lineJobQuestions';
import { activeAiQuestions, aiQuestionMessage, answerAiQuestion, pendingAiQuestions } from '../backend/src/services/lineAiQuestions';
import { lineEventCommand } from '../backend/src/handlers/line-webhook';
import { validateChanges } from '../shared/validation';

// Recording in the LINE chat asks what is missing one short question at a time with taps, and shows the card once
// (owner, 2026-11-14: "กูไม่ชอบลักษณะการถามเลย", "ตั้งชื่อโปรเจกต์ ... แล้วค่อยลูกค้าคือใคร", "หักเปอร์เซ็นต์ ... รับบางส่วน ...
// รับเป็นงวด ... ทำให้มัน cover ตัวแอปทั้งหมด"). No model, no tokens.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://preview.example.test';
process.env.LIFF_ID = '1234567890-abcdefgh';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

function chat(jobs: UserRow['jobs'] = []) {
  const calls: string[] = [];
  const user: UserRow = { user_id: '00000000-0000-4000-8000-000000000001', jobs, goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const deps: LineAssistantDependencies = {
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
    async saveJobDraft(u: UserRow, draft: JobDraft) { u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft } }; },
    async saveExpenseDraft(u: UserRow, draft: any) { u.notif_settings = { ...u.notif_settings, pendingExpenseDraft: { createdAt: new Date().toISOString(), draft } }; },
    async clearJobDraft(u: UserRow) { const rest: any = { ...u.notif_settings }; delete rest.pendingJobDraft; u.notif_settings = rest; },
    async clearExpenseDraft(u: UserRow) { const rest: any = { ...u.notif_settings }; delete rest.pendingExpenseDraft; u.notif_settings = rest; },
    async keepAiQuestions(u: UserRow, state: any) { const rest: any = { ...u.notif_settings }; if (state) rest.pendingAiQuestions = state; else delete rest.pendingAiQuestions; u.notif_settings = rest; },
  } as LineAssistantDependencies;
  let n = 0;
  const say = async (text: string) => {
    const reply = await handleAssistantMessage('Uline', text, `op-${n += 1}`, deps) as any[];
    return reply[0];
  };
  return { user, calls, say, draft: () => user.notif_settings!.pendingJobDraft!.draft as JobDraft };
}
const taps = (message: any) => message.quickReply.items.map((item: any) => item.action.label);
function chatDeps(user: UserRow): LineAssistantDependencies {
  return {
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async assistantAnswer() { return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
    async saveJobDraft(u: UserRow, draft: JobDraft, fresh?: boolean) { const before = fresh ? {} : (u.notif_settings as any)?.pendingJobDraft?.draft ?? {}; u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft: { ...before, ...draft } } }; },
    async saveExpenseDraft(u: UserRow, draft: any) { u.notif_settings = { ...u.notif_settings, pendingExpenseDraft: { createdAt: new Date().toISOString(), draft } }; },
    async clearJobDraft(u: UserRow) { const rest: any = { ...u.notif_settings }; delete rest.pendingJobDraft; u.notif_settings = rest; },
    async clearExpenseDraft(u: UserRow) { const rest: any = { ...u.notif_settings }; delete rest.pendingExpenseDraft; u.notif_settings = rest; },
  } as LineAssistantDependencies;
}

// Owner, 2026-12-03: "บันทึกงานตัดต่อ 3,000 บาท ... ถามแค่ข้อมูลที่มันจำเป็นพอ ... ลูกค้าเป็นใคร หัก ณ ที่จ่ายไหม ... ไม่ใช่ข้อมูลที่จำเป็น
// ... มึงก็บันทึกในสิ่งที่มันเป็นแบบนั้นเลย แต่แจ้งเขาด้วยว่า ... บอกเพิ่มก็ได้". The earlier one-question-at-a-time flow (2026-11-14) is
// now only for what cannot be saved without.
test('a job with its name and value is saved at once as it was said, its card opening the job to add more', async () => {
  const { say, user, calls } = chat([{ id: 'j1', name: 'x', client: 'คุณบี', status: 'done', pending: 0, payDate: null, postDate: '2026-11-01' } as any]);
  const persisted: any[] = [];
  const deps = { persistJob: async (_u: UserRow, job: any) => { persisted.push(job); return true; } };
  const reply = await handleAssistantMessage('Uline', 'บันทึกงานตัดต่อ 3,000 บาท', 'op-quick', { ...(chatDeps(user)), ...deps } as any) as any[];
  assert.equal(persisted.length, 1);
  assert.deepEqual([persisted[0].name, persisted[0].value, persisted[0].client, persisted[0].whtRate, persisted[0].paymentStatus, persisted[0].isPosted],
    ['งานตัดต่อ', 3000, '', 0, 'unpaid', true], 'sent: the message did not say otherwise (owner, 2026-12-24)');
  // The card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); its main button opens the job to add more.
  assert.deepEqual(reply.map(message => message.type), ['flex']);
  assert.match(JSON.stringify(reply[0]), /"label":"แก้ไขงาน"/);
  assert.equal(user.notif_settings!.pendingJobDraft, undefined);
  assert.ok(!calls.includes('ai'), 'no model');
  assert.doesNotThrow(() => validateChanges([{ table: 'cashflow_jobs', id: persisted[0].id, op: 'set', version: null, data: persisted[0] }]));
  void say;
});

test('what the message says is kept: paid today, a client and withholding; only a said part payment asks its amount', async () => {
  const persisted: any[] = [];
  const { user } = chat();
  const deps = { ...chatDeps(user), persistJob: async (_u: UserRow, job: any) => { persisted.push(job); return true; } } as any;
  await handleAssistantMessage('Uline', 'บันทึกงาน ออกแบบโลโก้ ให้ร้านบี 5000 หัก 3% รับเงินแล้ว', 'op-1', deps);
  assert.deepEqual([persisted[0].client, persisted[0].whtRate, persisted[0].paymentStatus, persisted[0].received], ['ร้านบี', 3, 'paid', 4850]);
  user.notif_settings = {};
  const asked = await handleAssistantMessage('Uline', 'บันทึกงาน ออกแบบเว็บ 20000 รับบางส่วน', 'op-2', deps) as any[];
  assert.match(asked[0].text, /^ออกแบบเว็บ ฿20,000 ครับ รับมาแล้วเท่าไรครับ/);
  assert.equal(persisted.length, 1, 'not saved before its essential answer');
  await handleAssistantMessage('Uline', '5000', 'op-3', deps);
  assert.deepEqual([persisted[1].paymentStatus, persisted[1].received], ['partial', 5000]);
});

test('what the message said is never asked again; a skipped client asks no withholding; a known client brings its rate', () => {
  assert.equal(nextJobQuestion({ name: 'ตัดต่อคลิปรีวิว', value: 3000, client: 'ยอร์ช', whtRate: 3, paymentStatus: 'pending', workStatus: 'delivered', creditTerm: 30 }), null);
  assert.equal(nextJobQuestion({ name: 'ตัดต่อคลิปรีวิว', value: 3000, client: '', skipped: ['client'] }), 'payment');
  const known = prefillJob({ name: 'โพสต์ IG', value: 5000, client: 'ร้านกาแฟ' }, { today, jobs: [{ client: 'ร้านกาแฟ', whtRate: 3, postDate: '2026-10-01' }] });
  assert.equal(known.whtRate, 3);
  assert.equal(nextJobQuestion(known), 'payment');
  assert.deepEqual(recentClients({ today, jobs: [{ client: 'A', postDate: '2026-01-01' }, { client: 'B', postDate: '2026-03-01' }, { client: 'a', postDate: '2026-04-01' }] }), ['a', 'B']);
  // Commands and new records are never answers.
  for (const text of ['สรุปเดือนนี้', 'ยกเลิก', 'หัก 3%', '5000', 'ทำไมครับ?']) assert.equal(answerJobQuestion('client', text, {}, { today }), null, text);
});

test('a new record typed while a question waits is that record, not the answer', async () => {
  const { user } = chat();
  const persisted: any[] = [];
  const deps = { ...chatDeps(user), persistExpense: async (_u: UserRow, expense: any) => { persisted.push(expense); return true; } } as any;
  await handleAssistantMessage('Uline', 'บันทึกงาน A', 'op-a', deps);
  await handleAssistantMessage('Uline', 'ค่ากาแฟ 60', 'op-b', deps);
  assert.equal(persisted[0]?.name, 'ค่ากาแฟ', 'the coffee is its own record');
  assert.equal(user.notif_settings!.pendingJobDraft, undefined, 'the job left half-told gives way, as before (one draft at a time)');
});

test('days as people type them, and the picker\'s day comes in as text', () => {
  const base = '2026-11-14';
  for (const [text, expected] of [['วันนี้', base], ['เมื่อวาน', '2026-11-13'], ['พรุ่งนี้', '2026-11-15'], ['อีก 7 วัน', '2026-11-21'], ['อีก 1 เดือน', '2026-12-14'],
    ['สิ้นเดือนนี้', '2026-11-30'], ['ต้นเดือนหน้า', '2026-12-01'], ['15 พ.ย.', '2026-11-15'], ['3 ธันวาคม 2569', '2026-12-03'], ['5/1/70', '2027-01-05'],
    ['วันที่ 20', '2026-11-20'], ['2026-12-31', '2026-12-31'], ['31/2', null], ['เดี๋ยวนี้', null]] as const) {
    assert.equal(parseThaiDate(text, base), expected, text);
  }
  assert.equal(lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data: 'qd:date', params: { date: '2026-11-20' } } } as any), 'วันที่ 2026-11-20');
  assert.equal(lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data: 'qd:date', params: {} } } as any), null);
});

test('เลขา\'s own questions: one at a time, no numbering, ไม่ระบุ as the skip tap; the answers go to เลขา together', () => {
  const state = pendingAiQuestions([
    { id: 'a', text: 'งานตัดต่อ ฿3,000 นี้ลูกค้าชื่ออะไร', options: ['ไม่ระบุ'], allowText: true },
    { id: 'b', text: 'งานนี้ได้รับเงินหรือยัง', options: ['รับครบแล้ววันนี้', 'ยังไม่จ่าย', 'รับบางส่วน'], allowText: false },
  ], new Date());
  const first = aiQuestionMessage(state, today) as any;
  assert.equal(first.text, 'งานตัดต่อ ฿3,000 นี้ลูกค้าชื่ออะไร (1/2)');
  assert.deepEqual(taps(first), ['ข้าม']);
  const step = answerAiQuestion(state, 'ยอร์ช', today) as any;
  assert.equal(step.next.text, 'งานนี้ได้รับเงินหรือยัง (2/2)');
  assert.deepEqual(taps(step.next), ['รับครบแล้ววันนี้', 'ยังไม่จ่าย', 'รับบางส่วน', 'ข้าม']);
  const done = answerAiQuestion(step.state, 'รับครบแล้ววันนี้', today) as any;
  assert.equal(done.composed, 'ตอบคำถาม:\n- งานตัดต่อ ฿3,000 นี้ลูกค้าชื่ออะไร: ยอร์ช\n- งานนี้ได้รับเงินหรือยัง: รับครบแล้ววันนี้');
  assert.equal(answerAiQuestion(state, 'x'.repeat(500), today), null, 'not an answer');
  assert.equal(activeAiQuestions({ ...state, at: new Date(Date.now() - 31 * 60_000).toISOString() }), null, 'old questions lapse');
});

test('LINE asks เลขา\'s next question with no model, then sends every answer at once', async () => {
  const { say, user, calls } = chat();
  user.notif_settings = { pendingAiQuestions: pendingAiQuestions([
    { id: 'a', text: 'ลูกค้าคือใคร', options: [], allowText: true },
    { id: 'b', text: 'ส่งงานแล้วหรือยัง', options: ['ส่งแล้ว', 'ยังไม่ส่ง'], allowText: false },
  ]) } as any;
  const reply = await say('ยอร์ช');
  assert.equal(reply.text, 'ส่งงานแล้วหรือยัง (2/2)');
  assert.ok(!calls.includes('ai'));
  await say('ส่งแล้ว');
  assert.ok(calls.includes('ai'));
  assert.equal((user.notif_settings as any).pendingAiQuestions, undefined);
});

test('the words people use for part payment and instalments are read, and an instalment count is never the value', async () => {
  const { parseLineJobRequest } = await import('../backend/src/services/lineQuickDraft');
  assert.deepEqual(parseLineJobRequest('บันทึกงาน ออกแบบเว็บ 20000 รับบางส่วน'), { intent: 'add_job', freshDraft: true, jobPaymentStatus: 'partial', jobValue: 20000, jobName: 'ออกแบบเว็บ' });
  assert.equal(parseLineJobRequest('บันทึกงาน ออกแบบเว็บ 20000 รับมัดจำ')!.jobPaymentStatus, 'partial');
  const parts = parseLineJobRequest('บันทึกงาน ออกแบบเว็บ 20000 แบ่ง 3 งวด')!;
  assert.deepEqual([parts.jobPaymentStatus, (parts as any).jobInstallmentCount, parts.jobValue, parts.jobName], ['installment', 3, 20000, 'ออกแบบเว็บ']);
  assert.deepEqual([parseLineJobRequest('บันทึกงาน ออกแบบเว็บ 20000 มัดจำ 5000')!.jobReceivedAmount, parseLineJobRequest('บันทึกงาน ออกแบบเว็บ 20000 มัดจำ 5000')!.jobPaymentStatus], [5000, 'partial']);
});

test('"รายจ่าย" alone after เลขา asked whether to record it uses what the user said just before (owner, 2026-12-06)', async () => {
  const { user, say, calls } = chat();
  user.notif_settings = { chatHistoryUpdatedAt: new Date().toISOString(), chatHistory: [
    { role: 'user', text: 'ข้าวมันไก่ทอด 55', at: new Date().toISOString() } as any,
    { role: 'assistant', text: 'เก็บเป็นรายจ่ายไหมครับ', at: new Date().toISOString() } as any,
  ] } as any;
  await say('รายจ่าย');
  const draft = (user.notif_settings as any).pendingExpenseDraft?.draft;
  assert.equal(draft?.name, 'ข้าวมันไก่ทอด');
  assert.equal(draft?.amount, 55);
  assert.equal(draft?.category, 'อาหาร');
  assert.deepEqual(calls, []);
});

test('the owner’s words straight away: "กระเพราะ 50 บาท" is the กะเพรา expense, no AI', async () => {
  const { user, say, calls } = chat();
  await say('กระเพราะ 50 บาท');
  const draft = (user.notif_settings as any).pendingExpenseDraft?.draft;
  assert.equal(draft?.name, 'กะเพรา');
  assert.equal(draft?.amount, 50);
  assert.deepEqual(calls, []);
});

test('a job saved by the questions is in เลขา\'s short history by its id, so the next words are about it (owner, 2026-12-11)', async () => {
  const persisted: any[] = [];
  const history: { user: string; assistant: string }[] = [];
  const { user } = chat();
  const deps = { ...chatDeps(user), persistJob: async (_u: UserRow, job: any) => { persisted.push(job); return true; },
    saveHistory: async (_u: UserRow, said: string, answer: string) => { history.push({ user: said, assistant: answer }); } } as any;
  await handleAssistantMessage('Uline', 'บันทึกงาน ออกแบบโลโก้ ให้ร้านบี 5000 หัก 3% รับเงินแล้ว', 'op-h1', deps);
  assert.equal(history.length, 1);
  assert.match(history[0].assistant, new RegExp(`\\[บันทึกแล้ว: เพิ่มงานแล้ว · ออกแบบโลโก้ · ร้านบี · job_id=${persisted[0].id}\\]`));
  const { justSavedRecord } = await import('../backend/src/services/lineSavedRecord.js');
  assert.deepEqual(justSavedRecord([{ role: 'user', text: history[0].user }, { role: 'assistant', text: history[0].assistant }]), { kind: 'job', id: persisted[0].id });
});
