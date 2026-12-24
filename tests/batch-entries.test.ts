import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import fs from 'node:fs';
import { DATE_TODAY, entryCall, KIND_EXPENSE, missingOf, parseEntries, questionsFor, settleEntries, takeAmount, takeDate } from '../backend/src/ai/batchEntries';
import { entryTurn, ENTRY_BATCH_KEY } from '../backend/src/ai/batchTurn';
import type { AssistantCard, ToolCall } from '../backend/src/ai/types';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Many records pasted at once (owner, 2026-11-16): "ถ้าสมมติบันทึกประมาณ 10 ถึง 20 ถึง 30 งาน ... ยังไม่แม่นยำ ... มันนับเอาแค่
// อันที่มันมีวันที่ ... ไอ้ที่ไม่มีวันที่ข้างบนอ่ะ มันไม่นับ ... มึงก็ต้องถามเขาก่อน ... ก่อนที่มึงจะบันทึกอะไรสักอย่าง"; "อันไหน
// ที่เป็นรายจ่ายกับรายรับอ่ะมึงแยกกันหน่อย"; "สรุปให้เขาก่อน ... แล้วก็ค่อยให้การ์ดมา ... ชีตควรที่จะอยู่ด้านล่างสุด";
// "ลำดับที่ 6 แล้วอันต่อไป ... 7 ... 8 ไม่ต้องเป็นลำดับ 6 ซ้ำกัน".

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const TODAY = '2026-11-16';
const NOW = new Date('2026-11-16T05:00:00Z');
const USER = '11111111-1111-4111-8111-111111111111';
// The owner's own paste, exactly.
const PASTE = `วันนี้รับเงินค่าตัดต่อคลิปจากลูกค้า 3500 บาท
เมื่อวานจ่ายค่าอาหาร 120 บาท
วันที่ 14 พฤศจิกายน ซื้อกาแฟ 85 บาท
วันที่ 14 พฤศจิกายน รับเงินมัดจำงานตัดต่อ 2000 บาท
วันที่ 13 พฤศจิกายน จ่ายค่าเดินทาง 60 บาท
วันที่ 13 พฤศจิกายน ซื้ออุปกรณ์ถ่ายคลิป 890 บาท
วันที่ 12 พฤศจิกายน รับเงินจากงานรีวิว TikTok 4500 บาท
วันที่ 12 พฤศจิกายน จ่ายค่าอินเทอร์เน็ต 599 บาท
วันที่ 11 พฤศจิกายน ลูกค้าจ้างตัดต่อ 5 คลิป 3500 บาท เครดิต 30 วัน
วันที่ 10 พฤศจิกายน จ่ายค่าฟิตเนส 1200 บาท`;

test('the owner\'s paste: every one of the ten lines is a record, "วันนี้" and "เมื่อวาน" are real days, kinds apart', () => {
  const batch = parseEntries(PASTE, TODAY, NOW)!;
  assert.equal(batch.entries.length, 10, 'nothing dropped, the lines without a written date included');
  const rows = batch.entries.map(entry => [entry.kind, entry.name, entry.amount, entry.date]);
  assert.deepEqual(rows, [
    ['income', 'ค่าตัดต่อคลิป', 3500, '2026-11-16'],
    ['expense', 'ค่าอาหาร', 120, '2026-11-15'],
    ['expense', 'กาแฟ', 85, '2026-11-14'],
    ['income', 'งานตัดต่อ', 2000, '2026-11-14'],
    ['expense', 'ค่าเดินทาง', 60, '2026-11-13'],
    ['expense', 'อุปกรณ์ถ่ายคลิป', 890, '2026-11-13'],
    ['income', 'งานรีวิว TikTok', 4500, '2026-11-12'],
    ['expense', 'ค่าอินเทอร์เน็ต', 599, '2026-11-12'],
    ['job', 'ตัดต่อ 5 คลิป', 3500, '2026-11-11'],
    ['expense', 'ค่าฟิตเนส', 1200, '2026-11-10'],
  ]);
  assert.equal(batch.entries[3].deposit, true, 'มัดจำ');
  assert.equal(batch.entries[8].creditDays, 30);
  assert.equal(batch.entries[1].category, 'อาหาร');
  assert.equal(batch.entries[9].category, null, 'a name no rule knows is left to entryTurn (a guess, else อื่นๆ)');
  // Nothing is asked (owner, 2026-12-13: "ที่กูส่งให้แล้วแม่งมึงบันทึกเลย"): the deposit with no job value is income, the
  // job is sent since its line does not say otherwise (owner, 2026-12-24); a category is never asked ("มึงควรคิดเอง").
  assert.deepEqual(batch.entries.flatMap(entry => missingOf(entry)), []);
  settleEntries(batch, []);
  assert.equal(batch.entries[3].deposit, false, 'no job value: recorded as the money received');
  assert.deepEqual([batch.entries[8].delivered, batch.entries[8].creditDays], [true, 30]);
});

test('every line gets its tool without a question: kinds, deposit, delivery and credit settled', () => {
  const done = parseEntries(PASTE, TODAY, NOW)!;
  settleEntries(done, []);
  assert.deepEqual(questionsFor(done, [], 5), []);
  assert.deepEqual(entryCall(done.entries[0]), { name: 'propose_add_job', args: { name: 'ค่าตัดต่อคลิป', value: 3500, client: 'ไม่ระบุ', delivered: true, delivery_date: '2026-11-16',
    payment_status: 'paid', paid_date: '2026-11-16', start_date: '2026-11-16', wht_rate: 0 } });
  assert.deepEqual(entryCall(done.entries[1]), { name: 'propose_add_expense', args: { name: 'ค่าอาหาร', amount: 120, category: 'อาหาร', date: '2026-11-15' } });
  assert.deepEqual(entryCall(done.entries[3])?.args, { name: 'งานตัดต่อ', value: 2000, client: 'ไม่ระบุ', delivered: true, delivery_date: '2026-11-14', payment_status: 'paid',
    paid_date: '2026-11-14', start_date: '2026-11-14', wht_rate: 0 });
  assert.deepEqual(entryCall(done.entries[8])?.args, { name: 'ตัดต่อ 5 คลิป', value: 3500, client: 'ไม่ระบุ', delivered: true, delivery_date: '2026-11-11', payment_status: 'unpaid', credit_term_days: 30,
    start_date: '2026-11-11', wht_rate: 0 });
  // A line that says neither in nor out is an expense ("ค่าผ้า 50"), said in its notes.
  const plain = parseEntries('ค่าผ้า 50\nเสื้อ 300', TODAY, NOW)!;
  settleEntries(plain, []);
  assert.deepEqual(plain.entries.map(entry => entry.kind), ['expense', 'expense']);
  assert.ok(plain.entries[1].assumed.includes(KIND_EXPENSE));
});

test('lines without a day are saved on today, never asked (owner, 2026-12-13); a day on each line is kept, backdated too', () => {
  const batch = parseEntries('ฝากบันทึกหน่อย\nซื้อกาแฟ 2 แก้ว 170\nค่าแท็กซี่ 120 บาท\nคุณเอโอนค่าออกแบบโลโก้ 5,000 หัก 3%\nขอบคุณครับ', TODAY, NOW)!;
  assert.equal(batch.entries.length, 3, 'the first line and the thank-you are not records');
  assert.equal(batch.entries[0].amount, 170, '"2 แก้ว" counts cups, not baht');
  assert.deepEqual([batch.entries[2].kind, batch.entries[2].client, batch.entries[2].whtRate, batch.entries[2].amount], ['income', 'คุณเอ', 3, 5000]);
  assert.deepEqual(batch.entries.map(entry => entry.date), [TODAY, TODAY, TODAY]);
  assert.ok(batch.entries.every(entry => entry.assumed.includes(DATE_TODAY)), 'the summary says today was used');
  assert.deepEqual(questionsFor(batch, [], 5), [], 'nothing to ask');
  // The owner's question: line 1 on the 5th, line 2 on the 12th, line 3 on the 20th, last month, yesterday.
  const days = parseEntries('วันที่ 5 จ่ายค่าเช่า 3000\nวันที่ 12 พ.ย. รับเงินค่าตัดต่อ 5000\n20/10 ซื้อกาแฟ 60\nเมื่อวาน ค่าวิน 40\nค่าผ้า 50', TODAY, NOW)!;
  assert.deepEqual(days.entries.map(entry => entry.date), ['2026-11-05', '2026-11-12', '2026-10-20', '2026-11-15', TODAY]);
  assert.deepEqual(days.entries.map(entry => entry.assumed.includes(DATE_TODAY)), [false, false, false, false, true]);
  // A heading day counts for the lines under it.
  const headed = parseEntries('วันที่ 12 พ.ย.\nซื้อกาแฟ 60\nค่ารถ 40\nเมื่อวาน\nจ่ายค่าไฟ 900', TODAY, NOW)!;
  assert.deepEqual(headed.entries.map(entry => entry.date), ['2026-11-12', '2026-11-12', '2026-11-15']);
});

test('the owner\'s paste of 2026-12-13: money from mum is รายรับอื่น, the fare and the cloth expenses, nothing asked', () => {
  const batch = parseEntries('รับจากแม่ 3000 บาท\n\nจ่ายค่าวิน 30 บาท\n\nจ่ายค่าผ้า 50 บาท', '2026-12-13', new Date('2026-12-13T05:00:00Z'))!;
  assert.deepEqual(batch.entries.map(entry => [entry.kind, entry.amount, entry.date]), [['income', 3000, '2026-12-13'], ['expense', 30, '2026-12-13'], ['expense', 50, '2026-12-13']]);
  assert.deepEqual(questionsFor(batch, [], 5), []);
  const mum = entryCall(batch.entries[0])!;
  assert.deepEqual([mum.args.name, mum.args.client, mum.args.type], ['เงินจากแม่', 'แม่', 'รายรับอื่น']);
  assert.equal(entryCall(parseEntries('รับเงินค่าตัดต่อ 2000\nรับดอกเบี้ย 12', TODAY, NOW)!.entries[0])!.args.type, undefined, 'pay for work stays a job');
  assert.equal(entryCall(parseEntries('รับเงินค่าตัดต่อ 2000\nรับดอกเบี้ย 12', TODAY, NOW)!.entries[1])!.args.type, 'รายรับอื่น');
});

test('only pastes of records: a question, a document, an edit or one line goes on to เลขา as before', () => {
  assert.equal(parseEntries('งาน A 3000\nงาน B 5000\nรวมเท่าไร', TODAY, NOW), null);
  assert.equal(parseEntries('ทำใบเสนอราคา คุณเอ\nค่าตัดต่อ 3000\nค่าถ่าย 5000', TODAY, NOW), null);
  assert.equal(parseEntries('แก้งาน A เป็น 3000\nแก้งาน B เป็น 5000', TODAY, NOW), null);
  assert.equal(parseEntries('ซื้อกาแฟ 60', TODAY, NOW), null);
  assert.equal(parseEntries('สวัสดีครับ\nวันนี้ว่างไหม', TODAY, NOW), null);
  assert.deepEqual(takeAmount('ซื้อของ 3.5k'), { amount: 3500, rest: 'ซื้อของ' });
  assert.equal(takeDate('วันที่ 20 ธ.ค. จ่ายค่าเช่า', TODAY).date, '2025-12-20', 'a day far ahead without a year is last year\'s');
  assert.equal(takeDate('วันที่ 20 จ่ายค่าเช่า', TODAY).date, '2026-10-20', 'a day of the month ahead is last month\'s');
});

test('money for a job already waiting: the same amount and a shared name pay that job; anything else is new income, never asked', () => {
  const jobs = [{ id: 'job-a', name: 'ตัดต่อคลิปรีวิว', client: 'คุณบี', pending: 5000, value: 5000 }];
  const batch = parseEntries('วันนี้รับเงินค่าตัดต่อคลิปรีวิว 5000\nวันนี้รับเงินค่าตัดต่อคลิปรีวิว 3000\nเมื่อวานซื้อกาแฟ 60', TODAY, NOW)!;
  settleEntries(batch, jobs);
  assert.deepEqual(questionsFor(batch, jobs, 5), []);
  assert.deepEqual(entryCall(batch.entries[0], jobs), { name: 'propose_record_payment', args: { job_id: 'job-a', mode: 'full', date: '2026-11-16' } });
  assert.equal(entryCall(batch.entries[1], jobs)?.name, 'propose_add_job', 'a different amount is new income (owner answered "เป็นรายรับใหม่")');
});

function userWith(state?: unknown): UserRow {
  return { user_id: USER, jobs: [], expenses: [], statuses: [], notif_settings: state ? { [ENTRY_BATCH_KEY]: state } as never : {} } as UserRow;
}
const card = (call: ToolCall, n: number): AssistantCard => ({ kind: 'confirm', id: `p_${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`, title: call.name, changes: [{ label: 'จำนวนเงิน', value: '฿1' }] });

test('the turn: no questions, a card per line tagged with its kind, saved at once when it can be', async () => {
  const calls: ToolCall[] = [];
  const execute = async (call: ToolCall) => { calls.push(call); return { result: { ok: true }, card: card(call, calls.length) }; };
  const first = await entryTurn({ text: PASTE, user: userWith(), now: NOW, channel: 'app', execute });
  assert.ok(first && !('cleared' in first));
  assert.equal(first.state, null, 'nothing waits');
  assert.equal(calls.length, 10, 'a card for every line at once');
  assert.deepEqual(first.cards.map(item => (item as { entry?: { kind: string } }).entry?.kind),
    ['income', 'expense', 'expense', 'income', 'expense', 'expense', 'income', 'expense', 'job', 'expense']);
  assert.match(first.text, /^อ่านครบ 10 จาก 10 รายการครับ/, 'nothing to save with: the cards wait');
  assert.match(first.text, /รายรับ 3 รายการ รวม ฿10,000/);
  assert.equal(first.batch.entries[9].category, 'อื่นๆ', 'fitness: no rule and no guess, so อื่นๆ, never a question');
  // Saved at once (owner, 2026-12-13), the new job too, through one saving step for the whole paste.
  const asked: string[][] = [];
  const saving = await entryTurn({ text: PASTE, user: userWith(), now: NOW, channel: 'app', execute, guess: async () => 'สุขภาพ',
    saveMany: async ids => { asked.push(ids); return new Map(ids.slice(0, 8).map(id => [id, { kind: 'add_expense', name: 'x' }])); } });
  assert.ok(saving && !('cleared' in saving));
  assert.equal(asked.length, 1);
  assert.equal(asked[0].length, 10, 'every line, the job included');
  assert.equal(saving.saved?.length, 8);
  assert.equal(saving.batch.entries[9].category, 'สุขภาพ', 'the light guess when no rule knows');
  assert.equal(saving.text, 'บันทึกให้แล้ว 8 รายการครับ\nอีก 2 รายการยังบันทึกไม่ได้ กดยืนยันในการ์ดด้านล่างได้เลย');
  // A line a tool refuses is said, never dropped.
  let n = 0;
  const refusing = async (call: ToolCall) => (++n === 2 ? { result: { ok: false, error: 'ข้อมูลไม่ผ่านการตรวจของแอป' } } : { result: { ok: true }, card: card(call, n) });
  const third = await entryTurn({ text: PASTE, user: userWith(), now: NOW, channel: 'app', execute: refusing });
  assert.ok(third && !('cleared' in third));
  assert.match(third.text, /^เตรียมได้ 9 จาก 10 รายการครับ/);
  assert.match(third.text, /ข้อ 2 ยังเตรียมไม่ได้: ข้อมูลไม่ผ่านการตรวจของแอป/);
  assert.equal(await entryTurn({ text: 'สรุปเดือนนี้ให้หน่อย', user: userWith(), now: NOW, channel: 'app', execute }), null);
});

test('LINE: nothing asked; when saving fails, the summary, one card per kind with its own ยืนยัน, and ยืนยันทั้งหมด', async () => {
  const { lineEntryTurn } = await import('../backend/src/ai/lineBridge');
  let state: unknown = 'untouched';
  const groups: { id: string; group: { cards: unknown[]; kinds?: Record<string, string> } }[] = [];
  let saved = 0;
  const db = {
    loadAccount: async () => ({ user: userWith(), versions: {}, absentRecords: [] }),
    saveProposal: async () => { saved += 1; },
    saveEntryBatch: async (_user: string, batch: unknown) => { state = batch; },
  } as never;
  const deps = { db, now: NOW, guess: async () => null, confirm: async () => { throw new Error('gone'); }, saveGroup: async (_user: string, id: string, group: { cards: unknown[]; kinds?: Record<string, string> }) => { groups.push({ id, group }); } };
  const last = (await lineEntryTurn(userWith(), PASTE, deps))!;
  assert.equal(state, null, 'nothing waits for an answer');
  assert.equal(saved, 10, 'a waiting card for every line');
  assert.equal(last.messages.length, 3, 'a save that fails keeps every card: the summary, the cards by kind, ยืนยันทั้งหมด');
  assert.match(JSON.stringify(last.messages[0]), /อ่านครบ 10 จาก 10 รายการครับ/);
  const carousel = JSON.stringify(last.messages[1]);
  const groupId = groups[0].id;
  for (const kind of ['income', 'expense', 'job']) assert.ok(carousel.includes(`ai:confirmkind:${groupId}:${kind}`), kind);
  assert.match(carousel, /ยืนยันรายรับ 3 รายการ/);
  assert.match(carousel, /ยืนยันรายจ่าย 6 รายการ/);
  assert.match(carousel, /"text":"1. ค่าตัดต่อคลิป"/);
  assert.match(carousel, /ส่งแล้ว [^"]+ · รับเงิน [^"]+ \(เครดิต 30 วัน\)/, 'the day the money comes, not only its term');
  assert.match(carousel, /"text":"฿2,954"/, 'each kind\'s total');
  assert.match(JSON.stringify(last.messages[2]), new RegExp(`ai:confirmall:${groupId}`));
  assert.match(JSON.stringify(last.messages[2]), new RegExp(`ai:showall:${groupId}`), 'ดูและแก้ทีละใบ');
  assert.equal(Object.values(groups[0].group.kinds ?? {}).filter(kind => kind === 'expense').length, 6);
  // The webhook turns the kind button into the chat's command.
  // fs from the top
  assert.match(fs.readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8'), /ai:confirmkind:\(g\[A-Za-z0-9\]\{6,40\}\):\(income\|expense\|job\)/);
});

test('LINE: the owner\'s paste is saved at once as one card: tags, categories, signed amounts, days, แก้ไข on each, a total', async () => {
  const { lineEntryTurn } = await import('../backend/src/ai/lineBridge');
  const db = { loadAccount: async () => ({ user: userWith(), versions: {}, absentRecords: [] }), saveProposal: async () => undefined, saveEntryBatch: async () => undefined } as never;
  const groups: unknown[] = [];
  const paste = 'วันที่ 5 จ่ายค่าเช่า 3000\nวันที่ 12 พ.ย. รับเงินค่าตัดต่อ 5000\n20/10 ซื้อกาแฟ 60\nเมื่อวาน ค่าวิน 40\nค่าผ้า 50';
  let n = 0;
  const turn = (await lineEntryTurn(userWith(), paste, { db, now: NOW, guess: async () => 'เสื้อผ้า', saveGroup: async (...args: unknown[]) => { groups.push(args); },
    confirm: async () => { const id = `e${++n}`; return { kind: 'add_expense', recordId: id, path: `/incomeExpense?expense=${id}` }; } }))!;
  // The card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); เลขา's history still says how many were saved.
  assert.equal(turn.messages.length, 1, 'one card, no line above it, nothing to confirm');
  assert.match(turn.text, /^บันทึกให้แล้ว 5 รายการครับ/);
  const card = JSON.stringify(turn.messages[0]);
  // The head is one picture in Prompt (owner, 2026-12-14): the CI band, a receipt and the official squirrel, drawn from the app's own PNG.
  assert.match(card, /"hero":\{"type":"image","url":"[^"]+\/line\/saved-card\/head-v1\.png","size":"full","aspectRatio":"900:336"/);
  assert.match(fs.readFileSync(new URL('../scripts/render-line-saved-card.mts', import.meta.url), 'utf8'), /mascot-v6-received\.png/, 'the official squirrel, never redrawn');
  assert.match(JSON.stringify((turn.messages[0] as { altText: string }).altText), /บันทึกแล้ว 5 รายการ/);
  for (const name of ['ค่าเช่า', 'ค่าตัดต่อ', 'กาแฟ', 'ค่าวิน', 'ค่าผ้า']) assert.ok(card.includes(`"text":"${name}"`), name);
  assert.equal((card.match(/"text":"รายจ่าย"/g) ?? []).length, 4, 'a kind pill on each record, no icon');
  assert.equal((card.match(/"text":"รายรับ"/g) ?? []).length, 1);
  assert.match(card, /"text":"−฿3,000"/);
  assert.match(card, /"text":"\+฿5,000"/);
  assert.match(card, /"text":"5 พ.ย."/, 'Thai days, no year this year');
  assert.match(card, /"text":"20 ต.ค."/);
  assert.match(card, /"text":"เมื่อวาน"/);
  assert.match(card, /"text":"วันนี้"/);
  assert.match(card, /"text":"เสื้อผ้า"/, 'the category เลขา chose for ค่าผ้า');
  assert.equal((card.match(/saved-card\/edit-v1\.png/g) ?? []).length, 5, 'a pencil on every record');
  assert.doesNotMatch(card, /"text":"✏️"/);
  assert.match(card, /incomeExpense%3Fexpense%3De1|incomeExpense\?expense=e1/);
  assert.match(card, /"text":"รวม 5 รายการ"/);
  assert.match(card, /"label":"ลบทั้งหมด"/);
  assert.equal(groups.length, 1, 'the records kept for 🗑 and ลบทั้งหมด');
  assert.ok(Buffer.byteLength(card) < 30_000, 'under LINE\'s size limit');
});

test('LINE: 🗑 and ลบทั้งหมด delete at once, from the app and the sheet, only what this paste made', async () => {
  const { lineEntryTurn } = await import('../backend/src/ai/lineBridge');
  const { lineDeleteSaved } = await import('../backend/src/ai/lineEntryDelete');
  const groups: { id: string; group: { cards: unknown[]; files: number } }[] = [];
  const db = { loadAccount: async () => ({ user: userWith(), versions: {}, absentRecords: [] }), saveProposal: async () => undefined, saveEntryBatch: async () => undefined } as never;
  let n = 0;
  const turn = (await lineEntryTurn(userWith(), 'ค่าวิน 40\nค่าผ้า 50\nรับเงินค่าตัดต่อ 5000', { db, now: NOW, guess: async () => null,
    saveGroup: async (_user: string, id: string, group: { cards: unknown[]; files: number }) => { groups.push({ id, group }); },
    confirm: async () => { n += 1; return n === 3 ? { kind: 'record_payment', jobId: 'old-job', path: '/jobs' } : { kind: 'add_expense', recordId: `e${n}`, path: `/incomeExpense?expense=e${n}`, sheetRow: { fileId: 'f1', tab: 'รายจ่าย', row: 40 + n } }; } }))!;
  const card = JSON.stringify(turn.messages.find(message => message.type === "flex"));
  assert.equal(groups.length, 1);
  const { id, group } = groups[0];
  assert.deepEqual(group.cards.map(ref => (ref as { id: string }).id), ['e1', 'e2'], 'a payment on older work is not kept, so its job is never deleted');
  assert.equal((card.match(/saved-card\/remove-v1\.png/g) ?? []).length, 2);
  assert.ok(card.includes(`"data":"ai:del:${id}:0"`));
  assert.ok(card.includes(`"data":"ai:del:${id}:all"`));
  const owner = { ...userWith(), notif_settings: { [`lineCardGroup:${id}`]: { ...group, at: NOW.toISOString() } } } as never;
  assert.match(JSON.stringify(await lineDeleteSaved(owner, { action: 'no', groupId: id, which: '1' }, { now: NOW })), /ไม่ได้ลบครับ ค่าผ้า ยังอยู่/);
  const asked: string[] = [];
  const account = { ...userWith(), expenses: [{ id: 'e1', name: 'ค่าวิน', amount: 40, category: 'ค่าเดินทาง/น้ำมัน', date: '2026-11-15' }, { id: 'e2', name: 'ค่าผ้า', amount: 50, category: 'อื่นๆ', date: '2026-11-15' }] };
  let dropped = '';
  const sheetRows: unknown[] = [];
  const { proposalVersionKey } = await import('../backend/src/ai/proposals');
  const versions = { [proposalVersionKey('delete_expense', 'e1')]: 1, [proposalVersionKey('delete_expense', 'e2')]: 1 };
  const done = JSON.stringify(await lineDeleteSaved(owner, { action: 'yes', groupId: id, which: 'all' }, { now: NOW,
    db: { loadAccount: async () => ({ user: account, versions, absentRecords: [] }), saveProposal: async (proposal: { kind: string; jobId: string }) => { asked.push(`${proposal.kind}:${proposal.jobId}`); } } as never,
    saveMany: async ids => new Map(ids.map(item => [item, { kind: 'delete_expense' }])), drop: async (_user, groupId) => { dropped = groupId; },
    deleteRows: async (_user, rows) => { sheetRows.push(...rows); return { deleted: rows.length }; } }));
  assert.deepEqual(asked, ['delete_expense:e1', 'delete_expense:e2'], 'through เลขา\'s own delete cards');
  assert.match(done, /ลบแล้ว 2 รายการ/);
  assert.deepEqual(sheetRows, [{ kind: 'expense', fileId: 'f1', tab: 'รายจ่าย', row: 41, name: 'ค่าวิน', amount: 40 }, { kind: 'expense', fileId: 'f1', tab: 'รายจ่าย', row: 42, name: 'ค่าผ้า', amount: 50 }], 'their sheet rows go too');
  assert.match(done, /ลบออกจากแอปและชีตแล้ว \(2 แถว\)/);
  assert.equal(dropped, id, 'nothing left to delete: the card\'s records are forgotten');
});

test('one run saves five without a sheet write each, then writes their rows in one go', async () => {
  const { writeRoundToSheet } = await import('../backend/src/ai/entrySave');
  const writes: [string, number][] = [];
  const saved = [
    { id: 'a', done: { kind: 'add_expense', sheetLater: { kind: 'expense' as const, record: { name: 'ข้าว' } } } },
    { id: 'b', done: { kind: 'add_job', sheetLater: { kind: 'job' as const, record: { name: 'ตัดต่อ' } } } },
    { id: 'c', done: { kind: 'add_expense', sheetLater: { kind: 'expense' as const, record: { name: 'กาแฟ' } } } },
  ];
  await writeRoundToSheet(USER, saved, { on: async () => true,
    write: async (_user, kind, records) => { writes.push([kind, records.length]); return { status: 'written', fileId: 'f', tab: kind === 'job' ? 'งาน' : 'รายจ่าย', rows: records.map((_, at) => 10 + at) }; } });
  assert.deepEqual(writes, [['expense', 2], ['job', 1]], 'one write per kind');
  assert.deepEqual(saved.map(item => item.done), [
    { kind: 'add_expense', sheetRow: { fileId: 'f', tab: 'รายจ่าย', row: 10 } }, { kind: 'add_job', sheetRow: { fileId: 'f', tab: 'งาน', row: 10 } },
    { kind: 'add_expense', sheetRow: { fileId: 'f', tab: 'รายจ่าย', row: 11 } }]);
  const off = [{ id: 'd', done: { kind: 'add_expense', sheetLater: { kind: 'expense' as const, record: {} } } }];
  await writeRoundToSheet(USER, off, { on: async () => false, write: async () => { throw new Error('not without the sheet on'); } });
  assert.deepEqual(off[0].done, { kind: 'add_expense' });
});

test('LINE webhook: 🗑, ลบทั้งหมด, ลบ and ไม่ลบ reach เลขา as commands', async () => {
  const { DELETE_COMMAND } = await import('../backend/src/ai/lineEntryDelete');
  for (const text of ['ลบรายการเลขา gabcdef12 0', 'ยืนยันลบรายการเลขา gabcdef12 all', 'ไม่ลบรายการเลขา gabcdef12 3']) assert.match(text, DELETE_COMMAND);
  const source = (await import('node:fs')).readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  assert.match(source, /ai:\(del\|delyes\|delno\)/);
});

test('pasted records are saved in runs of their own, each going on from where the last stopped', async () => {
  const saved = { CRON_SECRET: process.env.CRON_SECRET };
  process.env.CRON_SECRET = 'z'.repeat(40);
  const sent: string[][] = [];
  (globalThis as { __krarokSelf?: unknown }).__krarokSelf = { async fetch(_url: string, init: RequestInit) {
    const ids = (JSON.parse(String(init.body)) as { ids: string[] }).ids;
    sent.push(ids);
    const tried = ids.slice(0, 2);
    return new Response(JSON.stringify({ tried, saved: tried.filter(id => id !== 'b').map(id => ({ id, done: { kind: 'add_expense' } })) }), { status: 200 });
  } };
  try {
    const { saveEntries } = await import('../backend/src/ai/entrySave');
    const done = await saveEntries(['a', 'b', 'c', 'd', 'e'], { userId: USER, channel: 'line', confirm: async () => { throw new Error('not here'); } });
    assert.deepEqual(sent, [['a', 'b', 'c', 'd', 'e'], ['c', 'd', 'e'], ['e']], 'five at most a run, each going on from where the last stopped');
    assert.deepEqual([...done.keys()], ['a', 'c', 'd', 'e'], 'b failed: its card stays');
  } finally {
    delete (globalThis as { __krarokSelf?: unknown }).__krarokSelf;
    if (saved.CRON_SECRET === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved.CRON_SECRET;
  }
});

test('LINE: ยืนยันรายรับ saves only that kind and keeps the rest waiting; the answer says the rows in the sheet and opens them selected', async () => {
  const { lineGroupCommand } = await import('../backend/src/ai/lineBridge');
  const ids = [1, 2, 3].map(n => `p_${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`);
  const cards = ids.map((id, at) => ({ kind: 'confirm', id, title: at === 2 ? 'เพิ่มรายจ่าย' : 'เพิ่มงานใหม่ 1 งาน', changes: [{ label: 'งาน', value: `รายการ ${at + 1}` }] }));
  const user = { user_id: USER, notif_settings: { 'lineCardGroup:gabcdef123456': { cards, files: 0, at: NOW.toISOString(), kinds: { [ids[0]]: 'income', [ids[1]]: 'income', [ids[2]]: 'expense' } } } } as unknown as UserRow;
  const confirmed: string[] = [];
  let dropped = false;
  const messages = await lineGroupCommand(user, { action: 'confirm', groupId: 'gabcdef123456', kind: 'income' }, {
    now: NOW, drop: async () => { dropped = true; },
    confirm: async (_user, id) => { confirmed.push(id); const row = 6 + confirmed.length - 1;
      return { kind: 'add_job', sheet: { status: 'written', file: 'บัญชีร้าน', tab: 'รายรับ', row, url: `https://docs.google.com/spreadsheets/d/f/edit#gid=0&range=A${row}:H${row}` } }; },
  });
  assert.deepEqual(confirmed, ids.slice(0, 2), 'only the income cards');
  assert.equal(dropped, false, 'the expense still waits in the group');
  const text = JSON.stringify(messages);
  assert.match(text, /บันทึกรายรับแล้ว 2 รายการ/);
  assert.match(text, /ลงชีต บัญชีร้าน แท็บ รายรับ แถว 6–7/);
  assert.match(text, /"label":"ดูในชีต","uri":"https:\/\/docs.google.com\/spreadsheets\/d\/f\/edit#gid=0&range=A6:H7"/, 'the new rows open selected');
});

test('sheet: cards of one answer take rows one after another, each keeps its own write, and a range opens selected', async () => {
  process.env.GOOGLE_CLIENT_ID = 'client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret-not-real';
  const { planRow, withWrite, writeFor } = await import('../backend/src/services/sheetWrite');
  const { sheetRowUrl } = await import('../shared/googleSheets');
  const tab = { name: 'รายจ่าย', headerRow: 0, kind: 'expenses' as const, use: true, columns: [
    { index: 0, header: 'วันที่', target: 'date' as const }, { index: 1, header: 'รายการ', target: 'name' as const }, { index: 3, header: 'ยอดเงิน', target: 'amount' as const }] };
  const map = { fileId: 'file-12345678', at: '2026-11-12T03:00:00.000Z', tabs: [tab] };
  const sheet = [['วันที่', 'รายการ', '', 'ยอดเงิน'], ['1/11', 'กาแฟ', '', '60'], ['2/11', 'ค่ารถ', '', '40'], ['3/11', 'ค่าไฟ', '', '900'], ['4/11', 'ข้าว', '', '50']];
  let reads = 0;
  const ops = {
    async lastRow() { reads += 1; return sheet.length; },
    async readRows(_tab: string, from: number, to: number) { return sheet.slice(from - 1, to); },
    async formulaTexts() { return {}; }, async formulaColumns() { return new Set<number>(); },
  } as never;
  const shared = new Map();
  const rows = [];
  for (let at = 0; at < 3; at += 1) rows.push((await planRow(ops, map, 'expense', { name: `รายการ ${at}`, amount: 10, category: 'อื่นๆ', date: '2026-11-16' }, { offset: at, reads: shared }))!.row);
  assert.deepEqual(rows, [6, 7, 8], 'never row 6 three times');
  assert.equal(reads, 1, 'the tab is read once for all of them');
  let record = { email: 'a@b.c', enc: 'x'.repeat(30), at: NOW.toISOString(), file: { id: 'file-12345678', name: 'บัญชีร้าน', url: 'https://docs.google.com/spreadsheets/d/file-12345678/edit' } } as Parameters<typeof withWrite>[0];
  for (const [at, id] of ['p_a', 'p_b', 'p_c'].entries()) record = withWrite(record, { proposalId: id, at: NOW.toISOString(), ok: true, fileId: 'file-12345678', tab: 'รายจ่าย', row: 6 + at, cells: [], gid: 7, span: 3 });
  assert.equal((writeFor(record, 'p_a', NOW.getTime()) as { row: number }).row, 6, 'the first card still knows its row after two more');
  assert.equal((writeFor(record, 'p_c', NOW.getTime()) as { row: number }).row, 8);
  assert.equal(sheetRowUrl('file-12345678', 7, 6, 3, 8), 'https://docs.google.com/spreadsheets/d/file-12345678/edit#gid=7&range=A6:D8');
});

// Owner, 2026-12-16: a page admin's "ค่าคอมร้าน… 6,000 จ่ายวันที่ 28" was saved as an expense. Commission earned is money in.
test('commission the person earns is income, or owed when the shop pays later; commission paid to someone is an expense', async () => {
  const { readEntry, parseEntries, entryCall } = await import('../backend/src/ai/batchEntries');
  const later = readEntry('ค่าคอมร้านเสื้อผ้าเอ เดือนธันวา 6,000 จ่ายวันที่ 28 ธ.ค.', 1, '2026-12-16', null);
  assert.equal(later.kind, 'job');
  assert.equal(later.amount, 6000);
  assert.equal(later.name, 'ค่าคอมร้านเสื้อผ้าเอ เดือนธันวา');
  const call = entryCall(later);
  assert.equal(call?.name, 'propose_add_job');
  assert.equal(call?.args.payment_status, 'unpaid');
  assert.equal(call?.args.credit_term_days, 12);
  assert.equal(call?.args.delivered, true);
  const got = readEntry('ได้ค่าคอมร้านบี 3,200 วันนี้', 1, '2026-12-16', null);
  assert.equal(got.kind, 'income');
  assert.equal(readEntry('ค่าคอม affiliate 1,500', 1, '2026-12-16', null).kind, 'income');
  assert.equal(readEntry('จ่ายค่าคอมให้เซล 2,000', 1, '2026-12-16', null).kind, 'expense');
  assert.equal(readEntry('ค่าคอมให้แอดมิน 1,000', 1, '2026-12-16', null).kind, 'expense');
  // A percentage of sales is for เลขา to work out: the paste goes to it, not the rules.
  assert.equal(parseEntries('ค่าคอมร้านกระเป๋าบี 5% จากยอดขาย 120,000 จ่ายวันที่ 30 ธ.ค.\nค่าอาหาร 120', '2026-12-16'), null);
});
