import test from 'node:test';
import assert from 'node:assert/strict';

// Owner, 2026-12-08: "มึงทำแค่ในอันนี้ก็ไม่ได้นะเว้ย ต้องทำในไลน์ด้วย เวลาส่งสลิปลูกค้าเข้าไป ... มันก็จะหามาให้ว่ามันเป็นงานของงานไหน
// ... ถ้ามีแค่ตัวเดียวก็คือสามารถบันทึกได้เลย ถ้ามี 2 ตัวก็จะเอา 2 ตัวมาเสนอเรา". A client's slip sent in LINE, one picture or a set
// sent at once: one job to the baht is saved; two or more are offered on one card; none asks what the income is.
// Every person and account here is made up.

Object.assign(process.env, { SUPABASE_URL: 'https://lineslip.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test-admin', APP_URL: process.env.APP_URL || 'https://krarok.com' });
const { handleLineFileMessage, handleLineImageSetPart } = await import('../backend/src/services/lineVaultChat');
const { lineAssistantReply } = await import('../backend/src/ai/lineFormat');
const { saveSlipCards } = await import('../backend/src/ai/lineSlipSave');
const { slipFast } = await import('../backend/src/ai/slipFast');
const { createToolbox } = await import('../backend/src/ai/tools');
const { handleMessage } = await import('../backend/src/ai/service');
const { aiConfig } = await import('../backend/src/ai/config');
const { SLIP_INCOME_KEY } = await import('../backend/src/ai/slipIncomeAnswer');

const USER = '00000000-0000-4000-8000-000000000077';
const fileId = (n: number) => `11111111-2222-4333-8444-00000000000${n}`;
const pid = (n: number) => `p_aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const GROUP = 'slip_0123456789abcdef01';
const pick = (n: number, label: string, at?: number) => ({ kind: 'confirm', id: pid(n), title: 'บันทึกรับเงินครบ',
  changes: [{ label: 'งาน', value: label }, { label: 'ยอดรับ', value: '฿1,000' }], choice: { group: GROUP, of: 2, label, detail: 'ค้างรับ ฿1,000', total: 1000 },
  ...(at === undefined ? {} : { slipFileAt: at }) });
const sure = (n: number, at?: number) => ({ kind: 'confirm', id: pid(n), title: 'บันทึกรับเงินครบ', fromSlip: true,
  changes: [{ label: 'งาน', value: 'ตัดต่อคลิปรีวิว' }, { label: 'ยอดรับ', value: '฿300' }, { label: 'วันที่รับ', value: '8 ธ.ค. 2569' }], ...(at === undefined ? {} : { slipFileAt: at }) });
const doneOf = (card: { id: string }) => ({ card, done: { status: 'applied', kind: 'record_payment', jobId: 'j1', path: '/jobs?job=j1', name: 'ตัดต่อคลิปรีวิว' }, attached: null });

function lineDeps(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const parts = new Map<number, unknown>();
  let claimed = false;
  return { calls, deps: {
    owner: async () => ({ user: { user_id: USER, notif_settings: {} }, auth: { id: USER } }),
    read: async () => jpeg(),
    store: async (_s: unknown, _a: unknown, _b: Buffer, meta: { fileName: string }) => { const n = Number(meta.fileName.match(/\d+$/)?.[0] ?? 1); return { id: fileId(n), fileName: meta.fileName }; },
    remember: async (_u: string, file: string, ids: string[]) => { calls.push(`remember:${file}:${ids.join(',')}`); },
    link: async (_u: string, pairs: { proposalId: string; fileId: string }[]) => { calls.push(`link:${pairs.map(pair => `${pair.proposalId.slice(-1)}>${pair.fileId.slice(-1)}`).join(',')}`); },
    saveHistory: async () => undefined,
    rateLimit: async () => undefined,
    note: async (_u: string, _g: string, index: number, part: unknown) => { parts.set(index, part); return new Map(parts); },
    claim: async () => { const first = !claimed; claimed = true; return first; },
    finish: async () => undefined,
    drop: async () => undefined,
    saveGroup: async (_u: string, _g: string, saved: { cards: unknown[] }) => { calls.push(`group:${saved.cards.length}`); },
    ...over,
  } as any };
}

test('one slip in LINE, two jobs to the baht: the question quoted on the slip, then ONE card with a button per job; no "กดยืนยัน" note', async () => {
  const cards = [pick(1, 'ตัดต่อ B · คุณบี'), pick(2, 'ตัดต่อ C')];
  const text = 'ยอด ฿1,000 ตรงกับ 2 งาน เป็นเงินของงานไหนครับ';
  const { deps, calls } = lineDeps({
    answer: async () => ({ messages: lineAssistantReply(text, cards as never), text, proposalIds: cards.map(card => card.id), reply: { text, cards } }),
    saveSlips: async (_u: string, all: unknown[]) => ({ saved: [], rest: all, repeats: [] }),
  });
  const reply = await handleLineFileMessage('Uline', { id: '123456', type: 'image', quoteToken: 'QuoteTok_123' }, 'token', deps) as any[];
  assert.deepEqual(reply.map(message => message.type), ['text', 'flex']);
  assert.deepEqual(reply[0], { type: 'text', text, quoteToken: 'QuoteTok_123' });
  const card = JSON.stringify(reply[1]);
  assert.match(card, /เป็นเงินของงานไหน/);
  assert.match(card, new RegExp(`"data":"ai:confirm:${pid(1)}"`));
  assert.match(card, new RegExp(`"data":"ai:confirm:${pid(2)}"`));
  assert.doesNotMatch(JSON.stringify(reply), /กดยืนยันแล้วผมเก็บไฟล์|ขอให้ช่วยตรวจรายการนี้/);
  // The slip's picture waits on both jobs: whichever is picked gets it.
  assert.ok(calls.includes(`remember:${fileId(1)}:${pid(1)},${pid(2)}`));
});

test('one slip in LINE, one job to the baht: saved at once, "บันทึกเรียบร้อย!" on the slip and a done card', async () => {
  const card = sure(1);
  const kept: string[] = [];
  const { deps } = lineDeps({
    answer: async () => ({ messages: [], text: 'ตรงกับงานเดียว\n[การ์ดรอยืนยัน: บันทึกรับเงินครบ]', proposalIds: [card.id], reply: { text: 'ตรงกับงานเดียว', cards: [card] } }),
    saveSlips: async () => ({ saved: [doneOf(card)], rest: [], repeats: [] }),
    saveHistory: async (_u: unknown, _said: string, text: string) => { kept.push(text); },
  });
  const reply = await handleLineFileMessage('Uline', { id: '123456', type: 'image', quoteToken: 'QuoteTok_123' }, 'token', deps) as any[];
  assert.deepEqual(reply[0], { type: 'text', text: '✅ บันทึกเรียบร้อย!', quoteToken: 'QuoteTok_123' });
  assert.match(JSON.stringify(reply[1]), /บันทึกรับเงินแล้ว/);
  assert.match(JSON.stringify(reply[1]), /ตัดต่อคลิปรีวิว/);
  // Owner, 2026-12-09: "มันขึ้นว่าบันทึกแล้ว ... ก็ต้องทวนมันอีก". LINE's short history says it was saved, so "บันทึกยัง" is not
  // answered with "กดบันทึกรับเงินได้เลย": no card left waiting in it. Which job, by its id (owner, 2026-12-10), so a change
  // asked next is made to it. Written once the answer is out (owner, 2026-12-21: "ไม่ต้องรอนาน").
  assert.deepEqual(kept, [], 'not before the answer');
  await (reply as unknown as { after: () => Promise<void> }).after();
  assert.deepEqual(kept, ['ตรงกับงานเดียว\n[บันทึกแล้ว: บันทึกรับเงินครบ · ตัดต่อคลิปรีวิว · job_id=j1]']);
});

test('a slip card that waits (not sure enough) stays marked as waiting in LINE\'s short history', async () => {
  const card = { ...sure(1), fromSlip: undefined };
  const kept: string[] = [];
  const text = 'ตรวจรายการนี้ก่อนนะครับ\n[การ์ดรอยืนยัน: บันทึกรับเงินครบ]';
  const { deps } = lineDeps({
    answer: async () => ({ messages: lineAssistantReply('ตรวจรายการนี้ก่อนนะครับ', [card] as never), text, proposalIds: [card.id], reply: { text: 'ตรวจรายการนี้ก่อนนะครับ', cards: [card] } }),
    saveSlips: async (_u: string, all: unknown[]) => ({ saved: [], rest: all, repeats: [] }),
    saveHistory: async (_u: unknown, _said: string, said: string) => { kept.push(said); },
  });
  await handleLineFileMessage('Uline', { id: '123456', type: 'image' }, 'token', deps);
  assert.deepEqual(kept, [text]);
});

const setEvent = (index: number, total = 3) => ({ id: String(100 + index), type: 'image', imageSet: { id: 'E005D41A7288F41B6559', index, total } });

test('several slips sent at once: each read the short way, the sure one saved with its own picture, the unsure one asked on one card', async () => {
  const cards = [sure(1, 0), pick(2, 'ตัดต่อ B · คุณบี', 1), pick(3, 'ตัดต่อ C', 1)];
  const ask = 'ยอด ฿1,000 ตรงกับ 2 งาน เป็นเงินของงานไหนครับ';
  const asked: unknown[] = [];
  const { deps, calls } = lineDeps({
    answer: async (_u: unknown, _t: string, _h: unknown, files: unknown[]) => {
      asked.push(files.length);
      return { messages: [], text: 'อ่านสลิปแล้ว 3 ใบ', proposalIds: cards.map(card => card.id), reply: { text: `อ่านสลิปแล้ว 3 ใบ เตรียมรายการให้ครับ\n\n${ask}`, cards, slipAsk: ask } };
    },
    saveSlips: async (_u: string, all: any[]) => { calls.push(`slips:${all.length}`); return { saved: [doneOf(all[0])], rest: all.slice(1), repeats: [] }; },
  });
  for (const n of [1, 2]) assert.deepEqual(await handleLineImageSetPart('U', setEvent(n), 't', deps), []);
  const reply = await handleLineImageSetPart('U', setEvent(3), 't', deps) as any[];
  assert.deepEqual(asked, [3]);
  // Each card with the picture it was read from: the sure one with picture 1, both jobs of slip 2 with picture 2.
  assert.ok(calls.includes('link:1>1,2>2,3>2'), calls.join(' | '));
  assert.ok(calls.includes('slips:3'));
  assert.ok(!calls.some(call => call.startsWith('group:')), 'the jobs to pick are never inside บันทึกทั้งหมด');
  assert.deepEqual(reply.map(message => message.type), ['flex', 'text', 'flex']);
  assert.match(JSON.stringify(reply[0]), /บันทึกรับเงินแล้ว/);
  assert.equal(reply[1].text, ask);
  assert.match(JSON.stringify(reply[2]), /เป็นเงินของงานไหน/);
  assert.match(JSON.stringify(reply[2]), new RegExp(`ai:confirm:${pid(2)}`));
});

test('several slips sent at once, none sure: the question and the jobs only, no "กดบันทึก" line; other cards still go together', async () => {
  const cards = [pick(2, 'ตัดต่อ B · คุณบี', 0), pick(3, 'ตัดต่อ C', 0)];
  const ask = 'ยอด ฿1,000 ตรงกับ 2 งาน เป็นเงินของงานไหนครับ';
  const { deps, calls } = lineDeps({
    answer: async () => ({ messages: lineAssistantReply(ask, cards as never), text: ask, proposalIds: cards.map(card => card.id), reply: { text: ask, cards, slipAsk: ask } }),
    saveSlips: async (_u: string, all: unknown[]) => ({ saved: [], rest: all, repeats: [] }),
  });
  await handleLineImageSetPart('U', setEvent(1, 2), 't', deps);
  const reply = await handleLineImageSetPart('U', setEvent(2, 2), 't', deps) as any[];
  assert.deepEqual(reply.map(message => message.type), ['text', 'flex']);
  assert.equal(reply[0].text, ask);
  assert.doesNotMatch(JSON.stringify(reply), /กดบันทึกแล้ว|บันทึกทั้งหมด/);
  assert.ok(!calls.some(call => call.startsWith('group:')));
  // Two plain expense cards beside the jobs to pick: those two still share บันทึกทั้งหมด, the jobs keep their own card.
  const expense = (n: number) => ({ kind: 'confirm', id: pid(n), title: 'เพิ่มรายจ่าย', slipFileAt: 1, changes: [{ label: 'รายการ', value: `ค่าเดินทาง ${n}` }, { label: 'จำนวนเงิน', value: '฿80.00' }, { label: 'วันที่', value: '2026-12-08' }] });
  const mixed = [expense(4), expense(5), ...cards];
  const two = lineDeps({
    answer: async () => ({ messages: [], text: '', proposalIds: mixed.map(card => card.id), reply: { text: 'อ่านสลิปแล้ว 3 ใบ', cards: mixed, slipAsk: ask } }),
    saveSlips: async (_u: string, all: unknown[]) => ({ saved: [], rest: all, repeats: [] }),
  });
  await handleLineImageSetPart('U', setEvent(1, 2), 't', two.deps);
  const out = await handleLineImageSetPart('U', setEvent(2, 2), 't', two.deps) as any[];
  assert.ok(two.calls.includes('group:2'), two.calls.join(' | '));
  const json = JSON.stringify(out);
  assert.match(json, /บันทึกทั้งหมด/);
  assert.match(json, /เป็นเงินของงานไหน/);
  assert.ok(out.length <= 5);
});

// The real pieces end to end: the slip reader's card for one job to the baht is saved by LINE's saver; a job to pick never is.
const jobs = [
  { id: 'j1', name: 'ตัดต่อคลิปรีวิว', client: 'มาลี ศรีสุข', type: 'ตัดต่อ', note: '', value: 300, whtRate: 0, received: 0, pending: 300, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-12-01', payDate: '2026-12-10', creditTerm: 0 },
  { id: 'j2', name: 'ตัดต่อ B', client: 'คุณบี', type: 'ตัดต่อ', note: '', value: 1000, whtRate: 0, received: 0, pending: 1000, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-12-01', payDate: '2026-12-10', creditTerm: 0 },
  { id: 'j3', name: 'ตัดต่อ C', client: 'คุณซี', type: 'ตัดต่อ', note: '', value: 1000, whtRate: 0, received: 0, pending: 1000, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-12-01', payDate: '2026-12-10', creditTerm: 0 },
];
const statuses = [{ id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }, { id: 'done', label: 'จ่ายครบ', behavior: 'done' }];
const account = () => ({ user_id: 'u1', jobs, expenses: [], goals: [], settings: {}, statuses, notif_settings: {}, issuer_profile: { name: 'สตูดิโอตัวอย่าง', bankAccountName: 'นาย สมชาย ใจดี', bankAccount: '123-4-56789-0' } }) as never;
const usage = { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 120, thinkingTokens: 0 };
const slipJson = (amount: number) => JSON.stringify({ is_slip: true, money_document: true, bank_app: true, amount, date: '2026-12-08',
  sender_name: 'นางสาว มาลี ศ.', sender_bank: 'SCB', sender_last4: '4455', receiver_name: 'นาย สมชาย ใจดี', receiver_bank: 'กสิกรไทย', receiver_last4: '7890',
  reference: '202612087AOa56RtJoi45o88W', memo: '', category: 'อื่นๆ' });
// Which slip a picture is: its bytes say the amount (AAAA = ฿300, one job; BBBB = ฿1,000, two jobs).
const provider = { name: 'anthropic', run: async (request: unknown) => ({ provider: 'anthropic', model: 'claude-sonnet-5-5', text: slipJson(JSON.stringify(request).includes('BBBB') ? 1000 : 300), usage, toolCalls: [], cards: [], steps: 1 }) } as never;

test('the slip reader\'s card for one job to the baht is saved by LINE at once; the jobs of an unsure slip are not', async () => {
  const saved: any[] = [];
  const execute = createToolbox({ user: account(), proposals: { save: async (proposal: any) => { saved.push(proposal); } }, memory: { remember: async () => undefined }, now: new Date('2026-12-08T05:00:00Z'), channel: 'line', choices: true } as never);
  const read = (data: string) => slipFast({ user: account(), accountName: 'สมชาย', file: { name: 'slip.jpg', mimeType: 'image/jpeg', data } as never, apiKey: 'k', model: 'claude-sonnet-5-5', tokenUsd: 0.004,
    now: new Date('2026-12-08T12:00:00Z'), provider, execute });
  const one = await read('AAAA');
  const two = await read('BBBB');
  assert.equal(one.reply!.routing?.reason, 'slip_income_sure');
  assert.equal(two.reply!.routing?.reason, 'slip_income_choice');
  const confirmed: string[] = [];
  const result = await saveSlipCards('u1', [...one.reply!.cards, ...two.reply!.cards], { atOnce: true, look: async () => [], confirm: async (_u, id) => { confirmed.push(id); return { status: 'applied', kind: 'record_payment', jobId: 'j1' } as never; }, take: async () => new Map() });
  assert.deepEqual(confirmed, [(one.reply!.cards[0] as { id: string }).id], 'only the sure one');
  assert.equal(result.saved.length, 1);
  assert.equal(result.rest.length, 2, 'both jobs of the unsure slip wait for a tap');
});

test('LINE sends two slips at once: both read the short way, each card says its picture, the first waiting slip\'s question comes along', async () => {
  const kept: unknown[] = [];
  const db = {
    async loadAccount() { return { user: account(), versions: { j1: 1, j2: 1, j3: 1 } }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 0 }; },
    async settle(input: { tokens: number }) { return input.tokens; },
    async usage() { return { tokens: 0, requests: 0 }; },
    async saveProposal() {}, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
    async keepSlipIncome(_u: string, state: unknown) { kept.push(state); },
  };
  const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', ANTHROPIC_API_KEY: 'k', AI_SMART_MODEL: 'claude-sonnet-5-5', GEMINI_API_KEY: 'g' });
  const plan = { plan: 'pro' as const, tokens: 1650, bucket: '2026-12-01' };
  const files = [{ name: 'รูปจาก LINE 1', mimeType: 'image/jpeg', data: 'AAAA' }, { name: 'รูปจาก LINE 2', mimeType: 'image/jpeg', data: 'BBBB' }];
  const reply = await handleMessage(db as never, { config, now: new Date('2026-12-08T12:00:00Z'), providers: { anthropic: provider } } as never, 'u1', plan as never,
    { text: 'ช่วยอ่านรูปทั้ง 2 รูปนี้', channel: 'line', attachments: files, slipFast: true });
  const cards = reply.cards as any[];
  assert.equal(cards.length, 3, 'one job for the first slip, two to pick for the second');
  assert.deepEqual(cards.map(card => card.slipFileAt), [0, 1, 1]);
  assert.ok(cards[0].fromSlip && !cards[0].choice);
  assert.ok(cards[1].choice && cards[2].choice);
  assert.equal(reply.slipAsk, 'ยอด ฿1,000 ตรงกับ 2 งาน เป็นเงินของงานไหนครับ');
  assert.equal(kept.length, 1, 'the question is kept for a typed answer');
  // The app's own chat is unchanged: no picture position, no question field.
  const app = await handleMessage(db as never, { config, now: new Date('2026-12-08T12:00:00Z'), providers: { anthropic: provider } } as never, 'u1', plan as never,
    { text: 'บันทึกสลิป', channel: 'app', attachments: files });
  assert.ok((app.cards as any[]).every(card => card.slipFileAt === undefined));
  assert.equal(app.slipAsk, undefined);
  void SLIP_INCOME_KEY;
});
