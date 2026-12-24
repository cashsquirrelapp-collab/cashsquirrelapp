import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { AssistantCard, ProviderResult } from '../backend/src/ai/types';
import type { Proposal } from '../backend/src/ai/tools';
import type { LineAssistantDependencies, UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-15, a customer's LINE chat. She pasted a list of people, each a name on its own line with lines such as
// "ต้น1,500ดอก300คืน31/12=1,800" under it. The rules read it as 25 records and asked "ข้อ 2 … ยอดเงินเท่าไรครับ"; she wrote
// "ยอดอยู่ใต้ชื่อ", and the answer was the model's own working, cut off half-way: "• wht_rate: 0 … Let's call
// propose_add_job for all 9 people in the same turn! (At most 24 items per call for installments, but". The owner:
// "ทำไมมันขึ้นแบบนี้ให้กับลูกค้า", "บอกให้แก้นู่นแก้นั่น มันก็ไม่ยอมส่งการ์ดหรือไม่ยอมแก้ให้", "ให้ใส่ข้อมูลของปล่อยจอย มันจะให้กูกรอก
// เองให้ได้". Made-up names and numbers of the same shape; no network, no keys.

const saved = { app: process.env.APP_URL, secret: process.env.SESSION_SECRET };
process.env.APP_URL = 'https://preview.example.test';
process.env.SESSION_SECRET = 'test-session-secret-that-is-long-enough-0123456789';
after(() => {
  if (saved.app === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved.app;
  if (saved.secret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = saved.secret;
});

const NOW = new Date('2026-12-15T07:40:00Z');
const TODAY = '2026-12-15';
const PASTE = `📒รายการค่างาน📒
พี่แดง
ตัดต่อ1,500ปก300จ่าย31/12=1,800

ส้ม
ตัดต่อ8,000ปก2,400จ่าย31/12=10,400

บอส
ตัดต่อ6,500+5,500=12,000ปก3,600
ตัดต่อ2,500ปก750รวมจ่าย
จ่าย31/12=15,600+3,250=18,850

มายด์
ตัดต่อ5,000ปก1,500จ่าย31/12=6,500
ตัดต่อ1,500ปก450จ่าย31/12=1,950
รวมจ่าย31/12=8,450`;
/** The list as a person reads it: one record a person, the amount to come back, the day it is due. */
const RECORDS = [
  { kind: 'job', name: 'ค่างาน พี่แดง', client: 'พี่แดง', amount: 1800, due_date: '2026-12-31', note: 'ตัดต่อ 1,500 + ปก 300' },
  { kind: 'job', name: 'ค่างาน ส้ม', client: 'ส้ม', amount: 10400, due_date: '2026-12-31', note: 'ตัดต่อ 8,000 + ปก 2,400' },
  { kind: 'job', name: 'ค่างาน บอส', client: 'บอส', amount: 18850, due_date: '2026-12-31', note: '15,600 + 3,250' },
  { kind: 'job', name: 'ค่างาน มายด์', client: 'มายด์', amount: 8450, due_date: '2026-12-31', note: '6,500 + 1,950' },
];
const LEAK = `")\n\n• wht_rate: 0\n\nLet's call propose_add_job for all 9 people in the same turn!\n(At most 24 items per call for installments, but`;
const SMART = { ANTHROPIC_API_KEY: 'offline-claude', AI_SMART_MODEL: 'claude-sonnet-5-5' };
const account = (id = '88888888-8888-4888-8888-888888888888'): UserRow => ({ user_id: id, statuses: [], goals: [], expenses: [], jobs: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U1' } }) as unknown as UserRow;
const confirms = (cards: AssistantCard[]) => cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
const hasTool = (request: any, name: string) => request.tools.some((tool: { name: string }) => tool.name === name);

/** The gateway with stand-in models: each returns what the test says, and may run the account's real tools. */
async function run(input: { text: string; history?: unknown[]; channel?: 'line' | 'app'; env?: Record<string, string> },
  model: (request: any, name: string) => Promise<Partial<ProviderResult>>) {
  const { memoryStores, runAssistant } = await import('../backend/src/ai/gateway');
  const { aiConfig } = await import('../backend/src/ai/config');
  const { emptyUsage } = await import('../backend/src/ai/types');
  const make = (name: 'gemini' | 'anthropic' | 'openai') => ({ name, async run(request: any) {
    return { provider: name, model: request.model, text: '', usage: emptyUsage(), toolCalls: [], cards: [], steps: 1, ...(await model(request, name)) };
  } });
  const stores = memoryStores();
  const reply = await runAssistant({ user: account(), plan: 'pro', text: input.text, channel: input.channel ?? 'line', history: input.history ?? [] } as never, {
    config: aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'offline-gemini', AI_CHAT_MODEL: 'gemini-3.5-flash-lite', AI_ACTION_MODEL: 'gemini-3.5-flash-lite', ...(input.env ?? {}) }),
    ...stores, now: NOW, providers: { gemini: make('gemini'), anthropic: make('anthropic'), openai: make('openai') } as never,
    fetchImpl: async () => { throw new Error('network access forbidden'); },
  });
  return { reply, stores };
}

// ---------- the model's working never reaches a customer ----------

test('a text that names a tool or one of its arguments is the model\'s working, not an answer', async () => {
  const { workingText, wholeLines } = await import('../backend/src/ai/gateway');
  assert.equal(workingText(LEAK), true, 'the text the customer got');
  assert.equal(workingText('ใช้ credit_term_days: 30'), true);
  assert.equal(workingText('เตรียมการ์ดให้แล้วครับ ยอด ฿1,800 ครบกำหนด 31 ธ.ค.'), false);
  assert.equal(workingText('ดูได้ที่ https://krarok.com/jobs?job_id=abc'), false, 'an address is not working text');
  assert.equal(workingText('บันทึกแล้ว [บันทึกแล้ว: งาน ก · job_id=j1]'), false, 'the history\'s own mark is taken out elsewhere');
  assert.equal(workingText('ไฟล์ report_2569.pdf อยู่ในคลังครับ'), false, 'a file name is not a tool');
  assert.equal(wholeLines('บรรทัดหนึ่ง\nบรรทัดสองที่ถูกตั'), 'บรรทัดหนึ่ง');
  assert.equal(wholeLines('บรรทัดเดียวที่ถูกตั'), 'บรรทัดเดียวที่ถูกตั', 'a single line stays');
});

test('the light model writes its plan as the answer and is cut off: nothing of it is shown', async () => {
  const { reply } = await run({ text: 'ยอดอยู่ใต้ชื่อ' }, async () => ({ text: LEAK, cut: true }));
  assert.doesNotMatch(reply.text, /propose_|wht_rate|Let's call|installments/);
  assert.match(reply.text, /^ขออภัยครับ/);
  assert.ok(reply.routing?.guard?.includes('working'), JSON.stringify(reply.routing?.guard));
  assert.equal(reply.cards.length, 0);
});

test('with the full model there, it takes the message once with the tools and the cards arrive', async () => {
  const seen: string[] = [];
  const { reply, stores } = await run({ text: 'ยอดอยู่ใต้ชื่อ', env: SMART }, async (request, name) => {
    seen.push(`${name}:${hasTool(request, 'propose_add_records') ? 'action' : 'chat'}`);
    if (seen.length === 1) return { text: LEAK, cut: true };
    const outcome = await request.execute({ id: 't1', name: 'propose_add_records', args: { records: RECORDS, say: 'เตรียม 4 การ์ดแล้วครับ ยอดคือค่าตัดต่อรวมปก ครบกำหนด 31 ธ.ค.' } });
    assert.equal(outcome.result.ok, true, JSON.stringify(outcome.result));
    return { text: '', cards: outcome.extraCards, closed: true };
  });
  assert.deepEqual(seen, ['gemini:chat', 'anthropic:action'], 'the second try is the full model, with the tools');
  assert.ok(reply.routing?.escalations?.some(step => step === 'working_text' || step === 'cut_answer'), JSON.stringify(reply.routing?.escalations));
  const cards = confirms(reply.cards);
  assert.deepEqual(cards.map(card => card.changes.find(row => row.label === 'มูลค่า')?.value), ['฿1,800', '฿10,400', '฿18,850', '฿8,450']);
  assert.ok(cards.every(card => card.changes.some(row => row.label === 'ครบกำหนดรับเงิน' && row.value.startsWith('31 ธ.ค. 2569'))), 'the day said on the list is the day the money is due');
  assert.ok(cards.every(card => !card.status || card.status === 'pending'), 'money still to come waits for a go-ahead');
  assert.equal(stores.saved.size, 4);
  assert.equal(reply.text, 'เตรียม 4 การ์ดแล้วครับ ยอดคือค่าตัดต่อรวมปก ครบกำหนด 31 ธ.ค.\nรวม 4 รายการ: ฿39,500');
  assert.doesNotMatch(reply.text, /propose_|wht_rate/);

  // The full model itself wrote its working (the message right after the paste goes straight to it): still never shown.
  const after = [{ role: 'user', text: PASTE }, { role: 'assistant', text: 'ข้อ 2 "ส้ม" ยอดเงินเท่าไรครับ' }];
  const twice: string[] = [];
  const held = await run({ text: 'ยอดอยู่ใต้ชื่อ', env: SMART, history: after }, async (_request, name) => { twice.push(name); return { text: LEAK, cut: true }; });
  assert.deepEqual(twice, ['anthropic'], 'the work the paste began is the full model\'s, on the first try');
  assert.doesNotMatch(held.reply.text, /propose_|wht_rate|Let's call/);
  assert.match(held.reply.text, /^ขออภัยครับ/);
});

test('a card was made and the words after it were the model\'s working: the card keeps the standard line', async () => {
  const { reply } = await run({ text: 'เพิ่มงานออกแบบโลโก้ 5000 ลูกค้าร้านเอ' }, async request => {
    const outcome = await request.execute({ id: 'j1', name: 'propose_add_job', args: { name: 'ออกแบบโลโก้', value: 5000, client: 'ร้านเอ', delivered: false, payment_status: 'unpaid', wht_rate: 0, credit_term_days: 0 } });
    return { text: 'เรียก propose_add_job แล้ว (wht_rate: 0, credit_term_days: 0)', cards: [outcome.card] };
  });
  assert.equal(confirms(reply.cards).length, 1);
  assert.doesNotMatch(reply.text, /propose_|wht_rate|credit_term_days/);
  assert.match(reply.text, /^เตรียมการ์ดให้ตรวจแล้ว/);
  assert.ok(reply.routing?.guard?.includes('working'));
});

test('cut off on the tools\' route with nothing made: one plain line, and whole lines only of a longer answer', async () => {
  const none = await run({ text: 'เพิ่มงานออกแบบโลโก้ 5000 ลูกค้าร้านเอ' }, async () => ({ text: 'ลูกค้า: ร้านเอ\nมูลค่า', cut: true }));
  assert.equal(none.reply.text, 'ขออภัยครับ รอบนี้ผมทำไม่จบ ยังไม่ได้บันทึกหรือเตรียมรายการใด ลองส่งมาอีกครั้ง ถ้ารายการยาวมากแบ่งส่งเป็นสองข้อความได้เลยครับ');
  assert.ok(none.reply.routing?.guard?.includes('cut'));
  const talk = await run({ text: 'อธิบายภาษีหัก ณ ที่จ่ายหน่อย' }, async () => ({ cut: true,
    text: 'ภาษีหัก ณ ที่จ่ายคือเงินที่ผู้จ่ายหักไว้ก่อนแล้วนำส่งแทนเรา\nงานบริการทั่วไปหัก 3% และนำไปเครดิตภาษีตอนสิ้นปีได้\nส่วนกรณีที่ผู้ว่าจ้างเป็นบุคคลธรรมดาจะ' }));
  assert.match(talk.reply.text, /^ภาษีหัก ณ ที่จ่ายคือ/);
  assert.doesNotMatch(talk.reply.text, /ส่วนกรณีที่/, 'the half-written last line is dropped');
});

test('the three adapters say when the answer stopped at the output limit, and never run a half-written tool call', async () => {
  const { geminiProvider } = await import('../backend/src/ai/providers/gemini');
  const { openaiProvider } = await import('../backend/src/ai/providers/openai');
  const { anthropicProvider } = await import('../backend/src/ai/providers/anthropic');
  const once = (json: unknown): typeof fetch => (async () => new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } })) as unknown as typeof fetch;
  const ran: string[] = [];
  const base = { apiKey: 'offline', system: 'SYSTEM', turns: [{ role: 'user' as const, text: 'ยอดอยู่ใต้ชื่อ' }], maxOutputTokens: 600, effort: 'low' as const,
    tools: [{ name: 'propose_add_job', description: 'x', parameters: { type: 'object', properties: {} } }],
    execute: async (call: { name: string }) => { ran.push(call.name); return { result: { ok: true } }; } };
  const gemini = (finishReason: string) => geminiProvider.run({ ...base, model: 'gemini-3.5-flash-lite',
    fetchImpl: once({ candidates: [{ finishReason, content: { role: 'model', parts: [{ text: 'กำลังเตรียม' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }) } as never);
  assert.equal((await gemini('MAX_TOKENS')).cut, true);
  assert.equal((await gemini('STOP')).cut, undefined);
  const openai = await openaiProvider.run({ ...base, model: 'gpt-5.4-mini', fetchImpl: once({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' },
    output: [{ type: 'function_call', call_id: 'c1', name: 'propose_add_job', arguments: '{"name":"ค่างาน ส้ม","val' }], usage: { input_tokens: 10, output_tokens: 5 } }) } as never);
  assert.equal(openai.cut, true);
  assert.equal(openai.text, '');
  const message = (content: unknown[]) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content, stop_reason: 'max_tokens', stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
  const claude = await anthropicProvider.run({ ...base, model: 'claude-sonnet-5-5', maxSteps: 4,
    fetchImpl: once(message([{ type: 'text', text: 'Let\'s call propose_add_job' }, { type: 'tool_use', id: 't1', name: 'propose_add_job', input: {} }])) } as never);
  assert.equal(claude.cut, true);
  assert.equal(claude.text, '', 'the words before a half-written call are not an answer');
  const words = await anthropicProvider.run({ ...base, model: 'claude-sonnet-5-5', maxSteps: 4, fetchImpl: once(message([{ type: 'text', text: 'บรรทัดหนึ่ง\nบรรทัดสองที่ถูก' }])) } as never);
  assert.equal(words.cut, true);
  assert.equal(words.text, 'บรรทัดหนึ่ง\nบรรทัดสองที่ถูก', 'the gateway keeps its whole lines');
  assert.deepEqual(ran, [], 'no half-written call ran');
});

test('the owner\'s ปัญหาเลขา page counts an answer that was held back', async () => {
  const { detectProblem } = await import('../backend/src/ai/problems');
  const { PROBLEM_KINDS, PROBLEM_LABEL } = await import('../shared/assistantProblems');
  const routing = (guard: string[]) => ({ intent: 'create', tier: 'light', outcome: 'answer', tool_calls: [], guard }) as never;
  assert.equal(detectProblem({ text: 'ยอดอยู่ใต้ชื่อ', reply: { text: 'ขออภัยครับ ตอนนี้ยังตอบไม่ได้ ลองพิมพ์ใหม่อีกครั้งนะครับ' }, routing: routing(['working']) })?.kind, 'cut_off');
  assert.equal(detectProblem({ text: 'เพิ่มงานโลโก้ 5000', reply: { text: 'ขออภัยครับ รอบนี้ผมทำไม่จบ' }, routing: routing(['cut']) })?.kind, 'cut_off');
  assert.ok((PROBLEM_KINDS as readonly string[]).includes('cut_off'));
  assert.match(PROBLEM_LABEL.cut_off[0], /ข้อความภายใน/);
});

// ---------- a pasted list is read the way its writer meant it ----------

test('a paste that is not one line one record is not the rules\' to guess at; the plain shape stays with them', async () => {
  const { parseEntries, handedOverEntries } = await import('../backend/src/ai/batchEntries');
  assert.equal(parseEntries(PASTE, TODAY, NOW), null, 'names on lines of their own, lines with more than one amount');
  assert.equal(handedOverEntries(PASTE, TODAY, NOW), true);
  assert.ok(parseEntries(PASTE, TODAY, NOW, { always: true }), 'the rules still take it when เลขา cannot');
  const plain = 'ค่ากาแฟ 60\nค่ารถ 120\nค่าเน็ต 599';
  assert.equal(parseEntries(plain, TODAY, NOW)?.entries.length, 3, 'one line one record: saved by the rules with no model, as before');
  assert.equal(handedOverEntries(plain, TODAY, NOW), false);
  assert.equal(handedOverEntries('ยอดอยู่ใต้ชื่อ', TODAY, NOW), false, 'a single line is not a paste');
});

test('routing: such a paste goes to the full model with the tools on every plan; a follow-up to เลขา\'s own work keeps the tools', async () => {
  const { decideRoute, recordList } = await import('../backend/src/ai/routingPolicy');
  assert.equal(recordList(PASTE), true);
  assert.equal(recordList('สวัสดี\nวันนี้ทำอะไรดี\nว่างไหม'), false, 'no amounts');
  const paste = decideRoute({ text: PASTE }, 'v2');
  assert.deepEqual([paste.intent, paste.tier, paste.tools, paste.smartRequired], ['create', 'smart', 'action', true]);
  const card = 'เตรียมใบเสนอราคาให้แล้วครับ [การ์ดรอยืนยัน: สร้างใบเสนอราคา QT-2569-0007 · card_id=p_1]';
  const asked = [{ role: 'user' as const, text: 'ทำใบเสนอราคา ตัดต่อวิดีโอ 12 คลิป 11,800' }, { role: 'assistant' as const, text: card }];
  for (const text of ['ไม่ใช่ใบเสนอราคา ใบแจ้งหนี้', 'ใส่ข้อมูลของปล่อยจอย', 'เอา VAT ออก']) {
    const fix = decideRoute({ text, history: asked }, 'v2');
    assert.deepEqual([fix.tier, fix.tools, fix.reason], ['smart', 'action', 'continues_work'], text);
  }
  const savedExpense = [{ role: 'user' as const, text: 'ค่ากาแฟ 60' }, { role: 'assistant' as const, text: 'บันทึกให้แล้วครับ [บันทึกแล้ว: รายจ่าย ค่ากาแฟ ฿60 · expense_id=e1]' }];
  const amount = decideRoute({ text: 'ไม่ใช่ 60 เป็น 80', history: savedExpense }, 'v2');
  assert.deepEqual([amount.tier, amount.tools, amount.reason], ['light', 'action', 'continues_work'], 'a small fix keeps the light model, with the tools');
  for (const [text, history] of [['ขอบคุณครับ', asked], ['โอเค 👍', savedExpense]] as const) {
    const thanks = decideRoute({ text, history: [...history] }, 'v2');
    assert.deepEqual([thanks.tier, thanks.tools], ['light', 'chat'], `${text}: thanks alone changes nothing`);
  }
  assert.equal(decideRoute({ text: 'ยอดอยู่ใต้ชื่อ' }, 'v2').tools, 'chat', 'with no work before it, talk stays talk');
});

test('one record of a list becomes the same call a typed line makes', async () => {
  const { listedRecordCall, LISTED_RECORDS_MAX } = await import('../backend/src/ai/batchEntries');
  assert.equal(LISTED_RECORDS_MAX, 12, 'about a second a record: twelve stay inside LINE\'s 20 seconds');
  assert.deepEqual(listedRecordCall(RECORDS[1], TODAY), { name: 'propose_add_job', args: { name: 'ค่างาน ส้ม', value: 10400, client: 'ส้ม', delivered: true, delivery_date: TODAY,
    payment_status: 'unpaid', start_date: TODAY, wht_rate: 0, pay_date: '2026-12-31', note: 'ตัดต่อ 8,000 + ปก 2,400' } });
  assert.deepEqual(listedRecordCall({ kind: 'job', name: 'ออกแบบโลโก้', amount: 5000 }, TODAY), { name: 'propose_add_job', args: { name: 'ออกแบบโลโก้', value: 5000, client: 'ไม่ระบุ',
    delivered: true, delivery_date: TODAY, payment_status: 'unpaid', start_date: TODAY, wht_rate: 0, credit_term_days: 0, pay_day_unsaid: true } }, 'owner, 2026-12-24: sent unless said otherwise, with no day made up for its money');
  assert.deepEqual(listedRecordCall({ kind: 'expense', name: 'ค่าโฆษณาเพจ', amount: 500, category: 'การตลาด', date: '2026-12-10' }, TODAY),
    { name: 'propose_add_expense', args: { name: 'ค่าโฆษณาเพจ', amount: 500, category: 'การตลาด', date: '2026-12-10' } });
  const coffee = listedRecordCall({ kind: 'expense', name: 'ค่ากาแฟ', amount: 60 }, TODAY)!;
  assert.equal(coffee.args.date, TODAY);
  assert.ok(typeof coffee.args.category === 'string' && coffee.args.category.length > 0, 'a category is always there, guessed when the list says none');
  const tutoring = listedRecordCall({ kind: 'income', name: 'ค่าสอนพิเศษ', amount: 2000, client: 'น้องมายด์', date: '2026-12-14' }, TODAY)!;
  assert.deepEqual([tutoring.name, tutoring.args.payment_status, tutoring.args.paid_date, tutoring.args.client], ['propose_add_job', 'paid', '2026-12-14', 'น้องมายด์']);
  for (const bad of [{ kind: 'job', name: 'ไม่มียอด', amount: 0 }, { kind: 'other', name: 'x', amount: 5 }, { kind: 'expense', name: '', amount: 5 }, { kind: 'job', name: 'x', amount: 'abc' }]) {
    assert.equal(listedRecordCall(bad, TODAY), null, JSON.stringify(bad));
  }
});

test('propose_add_records: one call, one card a record, all written together; what cannot be prepared is named', async () => {
  const { createToolbox, toolsFor } = await import('../backend/src/ai/tools');
  assert.ok(toolsFor('action').some(tool => tool.name === 'propose_add_records'));
  assert.ok(!toolsFor('chat').some(tool => tool.name === 'propose_add_records'), 'the conversation route prepares nothing');
  const single: Proposal[] = [];
  const bulk: Proposal[][] = [];
  const context = (store: Record<string, unknown>) => ({ user: account(), now: NOW, channel: 'line' as const, memory: { async remember() {} }, proposals: store }) as never;
  const together = { async save(proposal: Proposal) { single.push(proposal); }, async saveMany(list: Proposal[]) { bulk.push(list); } };
  const mixed = [...RECORDS.slice(0, 2), { kind: 'expense', name: 'ค่ากาแฟ', amount: 60 }, { kind: 'job', name: 'ไม่มียอด', amount: 0 }];
  const out = await createToolbox(context(together))({ id: 'c1', name: 'propose_add_records', args: { records: mixed } });
  const result = out.result as { ok: boolean; prepared: number; total: string; skipped: { record: string }[]; remaining: number };
  assert.deepEqual([result.ok, result.prepared, result.total, result.remaining], [true, 3, '฿12,260', 0]);
  assert.deepEqual(result.skipped.map(row => row.record), ['ไม่มียอด']);
  assert.equal(confirms(out.extraCards ?? []).length, 3);
  assert.equal(single.length, 0);
  assert.deepEqual(bulk.map(list => list.length), [3], 'one write for the whole list');
  assert.deepEqual(bulk[0].map(proposal => proposal.tool), ['propose_add_job', 'propose_add_job', 'propose_add_expense'], 'each card keeps the call that made it, so it can be edited');
  assert.deepEqual(bulk[0].map(proposal => proposal.id), confirms(out.extraCards ?? []).map(card => card.id));

  // A store that writes one card a call still works.
  const one: Proposal[] = [];
  const plain = await createToolbox(context({ async save(proposal: Proposal) { one.push(proposal); } }))({ id: 'c2', name: 'propose_add_records', args: { records: RECORDS } });
  assert.equal(confirms(plain.extraCards ?? []).length, 4);
  assert.equal(one.length, 4);

  // More than a call takes: the first 12, and how many are left.
  const many = Array.from({ length: 23 }, (_, at) => ({ kind: 'job', name: `งานที่ ${at + 1}`, amount: 1000 + at }));
  const capped = await createToolbox(context({ async save() {}, async saveMany() {} }))({ id: 'c3', name: 'propose_add_records', args: { records: many } });
  assert.deepEqual([(capped.result as { prepared: number }).prepared, (capped.result as { remaining: number }).remaining], [12, 11]);

  // A write that fails shows no card at all; nothing valid prepares nothing.
  const error = console.error; console.error = () => undefined;
  try {
    const failed = await createToolbox(context({ async save() {}, async saveMany() { throw new Error('db down'); } }))({ id: 'c4', name: 'propose_add_records', args: { records: RECORDS } });
    assert.equal((failed.result as { ok: boolean }).ok, false);
    assert.equal(failed.extraCards, undefined);
  } finally { console.error = error; }
  const nothing = await createToolbox(context(together))({ id: 'c5', name: 'propose_add_records', args: { records: [{ kind: 'job', name: 'ไม่มียอด', amount: 0 }] } });
  assert.equal((nothing.result as { ok: boolean }).ok, false);
  assert.equal(bulk.length, 1, 'nothing was written for it');
  // A single card made right after a list is written at once again (the list's hold is over).
  await createToolbox(context(together))({ id: 'c6', name: 'propose_add_expense', args: { name: 'ค่ารถ', amount: 120, category: 'เดินทาง', date: TODAY } });
  assert.equal(single.length, 1);
});

test('the line over a list of cards: the total, what was skipped and what is left; a card each with its own remark gets one line', async () => {
  const many = Array.from({ length: 22 }, (_, at) => ({ kind: 'job', name: `งานที่ ${at + 1}`, client: `ลูกค้า ${at + 1}`, amount: at === 4 ? 0 : 1000, due_date: '2026-12-31' }));
  const list = await run({ text: `บันทึกงานพวกนี้ให้หน่อย ${many.map(item => `${item.name} ${item.amount}`).join(' ')}` }, async request => {
    const outcome = await request.execute({ id: 't1', name: 'propose_add_records', args: { records: many, say: 'เตรียมการ์ดให้แล้วครับ ครบกำหนด 31 ธ.ค.' } });
    return { text: '', cards: outcome.extraCards, closed: true };
  });
  assert.equal(confirms(list.reply.cards).length, 11);
  assert.equal(list.reply.text, ['เตรียมการ์ดให้แล้วครับ ครบกำหนด 31 ธ.ค.', 'รวม 11 รายการ: ฿11,000', 'เตรียมไม่ได้ 1 รายการ: งานที่ 5',
    'ยังเหลืออีก 10 รายการที่ยังไม่ได้เตรียม ส่งรายการที่เหลือมาอีกครั้งได้เลยครับ'].join('\n'));
  assert.deepEqual(list.reply.listNotes, ['เตรียมไม่ได้ 1 รายการ: งานที่ 5', 'ยังเหลืออีก 10 รายการที่ยังไม่ได้เตรียม ส่งรายการที่เหลือมาอีกครั้งได้เลยครับ']);

  // The model already said the total: it is not said twice.
  const said = await run({ text: 'บันทึกค่างาน 4 คนนี้ให้หน่อย' }, async request => {
    const outcome = await request.execute({ id: 't2', name: 'propose_add_records', args: { records: RECORDS, say: 'เตรียม 4 การ์ด รวม ฿39,500 ครับ' } });
    return { text: '', cards: outcome.extraCards, closed: true };
  });
  assert.equal(said.reply.text, 'เตรียม 4 การ์ด รวม ฿39,500 ครับ');

  // One propose call a record, each with a remark of its own (the nine cards of 2026-12-15 came with the first three
  // remarks, "ค่างาน พี่แดง / ค่างาน ส้ม / ค่างาน บอส"): one line for all of them.
  const each = await run({ text: 'บันทึกค่างาน 4 คนนี้ให้หน่อย' }, async request => {
    const cards: AssistantCard[] = [];
    for (const [at, item] of RECORDS.entries()) {
      const outcome = await request.execute({ id: `j${at}`, name: 'propose_add_job', args: { name: item.name, value: item.amount, client: item.client, delivered: true, delivery_date: TODAY,
        payment_status: 'unpaid', pay_date: item.due_date, wht_rate: 0, say: item.name } });
      cards.push(outcome.card);
    }
    return { text: '', cards, closed: true };
  });
  assert.equal(each.reply.text, 'เตรียมให้ตรวจแล้ว 4 รายการ รวม ฿39,500 ครับ ยังไม่ได้บันทึก ตรวจแล้วกดยืนยันทีละใบ หรือกดยืนยันทั้งหมดได้เลย');
});

test('money in a list is saved at once, in one write for the cards, and no confirm is asked', async () => {
  const { handleMessage, confirmProposal } = await import('../backend/src/ai/service');
  const { aiConfig } = await import('../backend/src/ai/config');
  void confirmProposal;
  const USER = '44444444-4444-4444-8444-444444444444';
  const proposals = new Map<string, any>();
  const writes: number[] = [];
  const applied: unknown[] = [];
  const db: any = {
    async loadAccount() { return { user: account(USER), versions: {} }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 1 }; }, async settle() {}, async usage() { return { tokens: 0, requests: 0 }; },
    async saveProposal(proposal: any) { writes.push(1); proposals.set(proposal.id, { ...proposal, status: 'pending' }); },
    async saveProposals(list: any[]) { writes.push(list.length); for (const proposal of list) proposals.set(proposal.id, { ...proposal, status: 'pending' }); },
    async claimProposal(userId: string, id: string) { const row = proposals.get(id); if (!row || row.userId !== userId || row.status !== 'pending') return null; row.status = 'applying'; return row; },
    async finishProposal(_: string, id: string, status: string) { const row = proposals.get(id); if (row?.status === 'applying') row.status = status; },
    async cancelProposal() { return false; }, async applyChanges(_: string, changes: unknown) { applied.push(changes); return true; },
    async memories() { return []; }, async remember() {},
  };
  const ask = (records: unknown[], text: string) => {
    const replies = [
      { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'propose_add_records', args: { records, say: `ลงรายจ่าย ${records.length} รายการให้แล้วครับ` } } }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } },
      { candidates: [{ content: { role: 'model', parts: [{ text: 'เรียบร้อยครับ' }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } },
    ];
    const fetchImpl = (async () => new Response(JSON.stringify(replies.shift() ?? replies.at(-1)), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    return handleMessage(db, { config: aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'test-gemini' }), fetchImpl }, USER, 'pro', { text });
  };
  const expenses = [{ kind: 'expense', name: 'ค่ากาแฟ', amount: 60 }, { kind: 'expense', name: 'ค่ารถไปหาลูกค้า', amount: 120 }, { kind: 'expense', name: 'ค่าเน็ตบ้าน', amount: 599 }];
  const reply = await ask(expenses, 'บันทึกรายจ่าย ค่ากาแฟ 60 ค่ารถไปหาลูกค้า 120 ค่าเน็ตบ้าน 599');
  const cards = confirms(reply.cards ?? []);
  assert.equal(cards.length, 3, JSON.stringify(reply));
  assert.deepEqual(writes, [3], 'the three cards in one write');
  assert.ok(cards.every(card => card.status === 'applied'), 'money out is saved at once (owner, 2026-12-12)');
  assert.equal(applied.length, 3);
  assert.equal(reply.text, 'บันทึกให้แล้ว 3 รายการครับ ถ้าต้องแก้ไข กดที่การ์ดได้เลย');

  // A list longer than one round takes: twelve are saved, and the line about the two still to send is kept under it.
  const long = Array.from({ length: 14 }, (_, at) => ({ kind: 'expense', name: `ค่าของเข้าร้านรอบที่ ${at + 1}`, amount: 100 + at, category: 'ต้นทุนสินค้า' }));
  const more = await ask(long, `บันทึกรายจ่ายพวกนี้ ${long.map(item => `${item.name} ${item.amount}`).join(' ')}`);
  assert.equal(confirms(more.cards ?? []).filter(card => card.status === 'applied').length, 12, JSON.stringify(more.text));
  assert.deepEqual(writes, [3, 12]);
  assert.equal(more.text, 'บันทึกให้แล้ว 12 รายการครับ ถ้าต้องแก้ไข กดที่การ์ดได้เลย\nยังเหลืออีก 2 รายการที่ยังไม่ได้เตรียม ส่งรายการที่เหลือมาอีกครั้งได้เลยครับ');
});

// ---------- LINE: the paste and the open document draft reach เลขา ----------

function lineDeps(calls: string[], user: UserRow, over: Partial<LineAssistantDependencies> = {}): LineAssistantDependencies {
  return {
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async startDocument(_user, draft) { calls.push(`start:${draft.type}:${draft.client.name ?? ''}`); return { type: 'text', text: 'draft card' }; },
    async findLineDocuments() { calls.push('search'); return { documents: [], hasMore: false }; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
    ...over,
  };
}
const quiet = async <T>(work: () => Promise<T>) => {
  const error = console.error; console.error = () => undefined;
  try { return await work(); } finally { console.error = error; }
};

test('LINE: a paste the rules stepped away from goes to เลขา whole; the rules take it only when เลขา cannot', async () => {
  const { handleAssistantMessage } = await import('../backend/src/services/lineAssistant');
  const { linePastedForAssistant } = await import('../backend/src/ai/lineBridge');
  assert.equal(await linePastedForAssistant(account(), PASTE, { now: NOW }), true);
  assert.equal(await linePastedForAssistant(account(), 'ค่ากาแฟ 60\nค่ารถ 120\nค่าเน็ต 599', { now: NOW }), false, 'the plain shape stays with the rules');

  const calls: string[] = [];
  const asked: string[] = [];
  const reply = await quiet(() => handleAssistantMessage('Uline', PASTE, 'op-paste-1', lineDeps(calls, account(), {
    async assistantAnswer(_user, text) { calls.push('ai'); asked.push(text); return { messages: [{ type: 'text', text: 'เตรียม 4 การ์ดแล้วครับ' }], text: 'เตรียม 4 การ์ดแล้วครับ' }; },
    async entryTurn() { calls.push('rules'); return { messages: [{ type: 'text', text: 'อ่านได้ 10 รายการครับ' }], text: 'อ่านได้ 10 รายการครับ' }; },
  })));
  assert.deepEqual(calls, ['ai'], 'the rules never ask about it line by line');
  assert.equal(asked[0], PASTE, 'the whole paste, as written');
  assert.equal((reply as { text?: string }[])[0].text, 'เตรียม 4 การ์ดแล้วครับ');

  // The day's fair use is used up, or เลขา is not on for the account: the rules keep it, as before.
  for (const answer of [{ messages: [{ type: 'text' as const, text: 'วันนี้ใช้ครบแล้ว' }], text: 'วันนี้ใช้ครบแล้ว', unavailable: 'daily' as const }, null]) {
    const later: string[] = [];
    const kept = await quiet(() => handleAssistantMessage('Uline', PASTE, `op-paste-${answer ? 'daily' : 'off'}`, lineDeps(later, account(), {
      async assistantAnswer() { later.push('ai'); return answer; },
      async entryTurn(_user, _text, options) { later.push(`rules:${options?.always === true}`); return { messages: [{ type: 'text', text: 'อ่านได้ 10 รายการครับ' }], text: 'อ่านได้ 10 รายการครับ' }; },
    })));
    assert.deepEqual(later, ['ai', 'rules:true']);
    assert.equal((kept as { text?: string }[])[0].text, 'อ่านได้ 10 รายการครับ');
  }

  // เลขา failed: one honest line, and the rules do not start asking 25 questions instead.
  const broken: string[] = [];
  const sorry = await quiet(() => handleAssistantMessage('Uline', PASTE, 'op-paste-broken', lineDeps(broken, account(), {
    async assistantAnswer() { broken.push('ai'); throw new Error('timeout'); },
    async entryTurn() { broken.push('rules'); return null; },
  })));
  assert.deepEqual(broken, ['ai']);
  assert.match((sorry as { text?: string }[])[0].text ?? '', /ยังไม่ได้บันทึกรายการใด/);
});

test('a document draft: a client the account already has comes with its saved details, also by the short name people say', async () => {
  const { parseLineDocumentCreate, fillKnownClient, applyDocumentFollowUp, documentDraftMark } = await import('../backend/src/services/lineDocumentDraft');
  const joy = { name: 'บริษัท ปล่อยจอย โปรดักชั่น จำกัด', address: '99/1 ถนนตัวอย่าง กรุงเทพฯ 10110', taxId: '0105500000001', phone: '020000000' };
  const clients = { invoices: [{ createdDate: '2026-11-02', client: joy }, { createdDate: '2026-12-01', client: { name: 'บริษัท ลูกค้าเก่า จำกัด', address: '1 ซอยตัวอย่าง นนทบุรี 11000', taxId: '0105500000002' } }],
    jobs: [{ client: 'ปล่อยจอย โปรดักชั่น' }, { client: 'ร้านกาแฟตัวอย่าง' }] };
  // The owner's own words: no ให้ / ลูกค้า before the name, so the name stayed inside the line's words and the client was empty.
  const typed = parseLineDocumentCreate('ทำใบเสนอราคา ปล่อยจอย ตัดต่อวิดีโอ 12 คลิป 11,800')!;
  assert.deepEqual(typed.client, {});
  const known = fillKnownClient(typed, clients);
  assert.deepEqual(known.client, joy, 'name, address, tax ID and phone from the account\'s own documents');
  assert.deepEqual(known.items, [{ description: 'ตัดต่อวิดีโอ 12 คลิป', quantity: 1, price: 11800 }], 'the name is no longer part of the line');
  // The whole name anywhere in the words; the name typed as the client; a field the user typed is kept.
  assert.equal(fillKnownClient(parseLineDocumentCreate('ทำใบเสนอราคา ตัดต่อวิดีโอ ปล่อยจอย โปรดักชั่น 9,000')!, clients).client.taxId, joy.taxId);
  const own = fillKnownClient({ ...typed, client: { name: 'ปล่อยจอย', address: 'ที่อยู่ใหม่ 5 เชียงใหม่' }, items: [] }, clients);
  assert.deepEqual([own.client.name, own.client.address, own.client.taxId], [joy.name, 'ที่อยู่ใหม่ 5 เชียงใหม่', joy.taxId]);
  // A name the account does not have, or one two clients begin with, changes nothing.
  const fresh = parseLineDocumentCreate('ทำใบเสนอราคา ร้านใหม่เอี่ยม ออกแบบโลโก้ 5,000')!;
  assert.equal(fillKnownClient(fresh, clients), fresh);
  const two = { invoices: [...clients.invoices, { createdDate: '2026-12-05', client: { name: 'ปล่อยจอย มีเดีย', address: 'x', taxId: '0105500000003' } }], jobs: [] };
  assert.deepEqual(fillKnownClient(typed, two).client, {}, 'two clients begin with ปล่อยจอย: not guessed');
  assert.equal(fillKnownClient(typed, null), typed);

  // A typed "value" that is really an instruction is not written into the card; it goes to เลขา.
  assert.equal(applyDocumentFollowUp(fresh, 'ลูกค้าคือปล่อยจอย ไม่ใช่บริษัทเก่า'), null);
  assert.equal(applyDocumentFollowUp(fresh, 'ที่อยู่ลูกค้าใช้ของเดิมเลย'), null);
  assert.equal(applyDocumentFollowUp(fresh, 'ลูกค้า แก้ว')?.client.name, 'แก้ว', 'a name is still a name');
  assert.equal(applyDocumentFollowUp(fresh, 'ที่อยู่ 12 ซอยแก้ว กรุงเทพฯ')?.client.address, '12 ซอยแก้ว กรุงเทพฯ');

  const mark = documentDraftMark(known);
  assert.match(mark, /^\[แบบร่างเอกสาร: ใบเสนอราคา · ลูกค้า: บริษัท ปล่อยจอย โปรดักชั่น จำกัด ที่อยู่ 99\/1 ถนนตัวอย่าง กรุงเทพฯ 10110 เลขผู้เสียภาษี 0105500000001/);
  assert.match(mark, /รายการ: ตัดต่อวิดีโอ 12 คลิป 1 × ฿11,800\.00 · VAT 0% · หัก ณ ที่จ่าย 0%/);
  assert.match(mark, /ยังไม่ได้สร้างเป็นเอกสาร/);
  assert.equal(mark.includes('\n'), false);
});

test('LINE: with a draft card open, a change the rules cannot read goes to เลขา with the draft, and the draft gives way to its document', async () => {
  const { handleAssistantMessage } = await import('../backend/src/services/lineAssistant');
  const { newDocumentDraft, parseLineDocumentCreate } = await import('../backend/src/services/lineDocumentDraft');
  const stored = newDocumentDraft(parseLineDocumentCreate('ทำใบเสนอราคาให้ ร้านบี ออกแบบโลโก้ 5,000')!, new Date(Date.now() - 60_000));
  const user = { ...account(), notif_settings: { lineUserId: 'U1', pendingDocumentDraft: stored } } as UserRow;
  const calls: string[] = [];
  const last: string[] = [];
  await quiet(() => handleAssistantMessage('Uline', 'ไม่ใช่ใบเสนอราคานะ ต้องเป็นใบแจ้งหนี้', 'op-draft-fix', lineDeps(calls, user, {
    async assistantAnswer(_user, _text, history) { calls.push('ai'); last.push(history.at(-1)?.text ?? ''); return { messages: [{ type: 'text', text: 'เปลี่ยนเป็นใบแจ้งหนี้แล้วครับ' }], text: 'เปลี่ยนเป็นใบแจ้งหนี้แล้วครับ\n[การ์ดรอยืนยัน: สร้างใบแจ้งหนี้ INV-2569-0001 · ลูกค้า: ร้านบี · card_id=p_1]', proposalIds: ['p_1'] }; },
    async updateDocument() { calls.push('update'); return { type: 'text', text: 'card' }; },
    async clearDocument() { calls.push('clear'); },
  })));
  assert.deepEqual(calls, ['ai', 'clear'], 'เลขา prepared the document itself, so the rule draft is gone: one document, not two');
  assert.match(last[0], /^\[แบบร่างเอกสาร: ใบเสนอราคา · ลูกค้า: ร้านบี · รายการ: ออกแบบโลโก้ 1 × ฿5,000\.00/);

  // เลขา prepared something else meanwhile (a new job): the draft and its buttons stay.
  const other: string[] = [];
  await quiet(() => handleAssistantMessage('Uline', 'อ้อ ฝากเพิ่มงานถ่ายรูปของร้านเอ ห้าพันด้วย เดี๋ยวลืม', 'op-draft-other', lineDeps(other, user, {
    async assistantAnswer() { other.push('ai'); return { messages: [{ type: 'text', text: 'เตรียมงานให้แล้วครับ' }], text: 'เตรียมงานให้แล้วครับ\n[การ์ดรอยืนยัน: เพิ่มงานใหม่ 1 งาน · งาน: ถ่ายรูป · card_id=p_2]', proposalIds: ['p_2'] }; },
    async clearDocument() { other.push('clear'); },
  })));
  assert.deepEqual(other, ['ai']);

  // เลขา only talked (no card): the draft card stays.
  const talk: string[] = [];
  await quiet(() => handleAssistantMessage('Uline', 'ใบนี้ควรมี VAT ไหม ไม่แน่ใจเลย', 'op-draft-talk', lineDeps(talk, user, {
    async assistantAnswer() { talk.push('ai'); return { messages: [{ type: 'text', text: 'ถ้ายังไม่ได้จด VAT ไม่ต้องใส่ครับ' }], text: 'ถ้ายังไม่ได้จด VAT ไม่ต้องใส่ครับ' }; },
    async clearDocument() { talk.push('clear'); },
  })));
  assert.deepEqual(talk, ['ai']);

  // One exact detail is still the rules' (no model): "ลูกค้า ร้านซี".
  const exact: string[] = [];
  await quiet(() => handleAssistantMessage('Uline', 'ลูกค้า ร้านซี', 'op-draft-exact', lineDeps(exact, user, {
    async updateDocument(_user, _stored, draft) { exact.push(`update:${draft.client.name}`); return { type: 'text', text: 'card' }; },
  })));
  assert.deepEqual(exact, ['update:ร้านซี']);
});
