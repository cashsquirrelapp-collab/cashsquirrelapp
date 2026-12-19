import assert from 'node:assert/strict';
import test from 'node:test';
import { addToBrief, partsCalled, partsOf } from '../shared/jobParts.ts';
import { workStagesOf } from '../shared/workStages.ts';
import type { AppSettings, Job } from '../shared/types.ts';
import { aiConfig } from '../backend/src/ai/config.ts';
import { exactLink, LinkBook, linksIn } from '../backend/src/ai/exactLinks.ts';
import { BOARD_WORDS, memoryStores, runAssistant } from '../backend/src/ai/gateway.ts';
import { plannerBlock, readPlanner } from '../backend/src/ai/planner.ts';
import { decideRoute } from '../backend/src/ai/routingPolicy.ts';
import { createToolbox, type ToolContext } from '../backend/src/ai/tools.ts';
import { boardAfterword, filesOfCard } from '../backend/src/ai/boardTools.ts';
import { boardMessages } from '../backend/src/ai/lineBoardCard.ts';
import type { Proposal } from '../backend/src/ai/proposals.ts';
import type { ChatTurn } from '../backend/src/ai/types.ts';
import type { UserRow } from '../backend/src/services/lineAssistant.ts';

// Owner, 2026-12-19, LINE screenshots: two document links for the first two clips of a lot of twelve; เลขา said it could not, told the
// person to do it by hand, then wrote over the job's note with one of the links broken. Everything below is made up.

const ONE = 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd/edit?usp=sharing';
const TWO = 'https://docs.google.com/document/d/1ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210zyxw/edit?usp=sharing';
const TWO_BROKEN = TWO.replace('PoNmLk', 'PoNmLkPoNmLk');
const NOW = new Date('2026-12-19T03:00:00Z');
const clips = (count: number, patch: Record<number, object> = {}) => Array.from({ length: count }, (_, index) => ({ id: `p-${index + 1}`, name: `คลิป ${index + 1}`, ...(patch[index + 1] ?? {}) }));
const stages = [{ id: 'st-edit', label: 'กำลังตัด', tone: 3 }, { id: 'st-check', label: 'รอลูกค้าตรวจ', tone: 7 }];
const job = (patch: Partial<Job> = {}) => ({ id: 'job-lot', name: 'เหมาตัดต่อ 12 คลิป', client: 'ร้านตัวอย่าง', type: 'ยังไม่ระบุ', value: 24000, received: 0, pending: 24000, status: 'pending', creditTerm: 0,
  payDate: null, postDate: '2026-12-30', isPosted: false, note: 'จากใบเสนอราคา QT-001', whtRate: 0, ...patch }) as unknown as Record<string, unknown>;
const account = (jobs = [job({ parts: clips(12) as Job['parts'] })], settings: Partial<AppSettings> = {}): UserRow => ({ user_id: '22222222-2222-4222-8222-222222222222', goals: [], expenses: [],
  statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], notif_settings: {}, settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, workStages: stages, ...settings }, jobs }) as unknown as UserRow;
const said = (text: string, history: ChatTurn[] = [], user = account()) => readPlanner(user, text, history, BOARD_WORDS);
const SENT = `${ONE}\n\n${TWO}\n\n2 คลิปนี้คือคลิปที่อยู่ในเหมา 12 คลิปนะ เอาไปใส่ในบรีฟ 2 คลิปแรก`;

test('links: a model sees words, the exact link comes back, one it breaks is put right, one it makes up is told', () => {
  assert.deepEqual(linksIn(`ดู ${ONE} กับ (${TWO}). แล้วก็https://example.com/a_(b)นะ`), [ONE, TWO, 'https://example.com/a_(b)']);
  const book = new LinkBook();
  assert.equal(book.hide(`${ONE}\n${TWO} ${ONE}`), 'LINK1\nLINK2 LINK1');
  assert.equal(book.show('คลิป 1 LINK1 คลิป 2 [LINK2]').text, `คลิป 1 ${ONE} คลิป 2 ${TWO}`);
  assert.equal(exactLink(TWO_BROKEN, [ONE, TWO]), TWO);
  assert.equal(book.show(TWO_BROKEN).text, TWO);
  assert.deepEqual(book.show('https://docs.google.com/document/d/somethingelse/edit').unknown, ['https://docs.google.com/document/d/somethingelse/edit']);
  assert.equal(book.show('LINK9').text, 'LINK9');
  assert.ok(!book.list().includes(ONE), 'the prompt tells what a link is, never all of it');
});

test('pieces are found the way people say them, and a brief grows without losing or repeating a line', () => {
  const parts = clips(12) as never;
  const names = (typed: string) => partsCalled(parts, typed).map(part => part.name);
  assert.deepEqual(names('คลิปที่ 3'), ['คลิป 3']);
  assert.deepEqual(names('คลิป3'), ['คลิป 3']);
  assert.deepEqual(names('2-4'), ['คลิป 2', 'คลิป 3', 'คลิป 4']);
  assert.deepEqual(names('คลิป 2 ถึง คลิป 4'), ['คลิป 2', 'คลิป 3', 'คลิป 4']);
  assert.equal(names('ทั้งหมด').length, 12);
  assert.deepEqual(names('คลิป 40'), []);
  assert.equal(addToBrief('เดิม', ['ใหม่', 'เดิม']), 'เดิม\nใหม่');
});

test('a message is about the work when it names the person\'s own things, or goes on with what was just sent', () => {
  for (const [text, want] of [['คลิป 3 เสร็จแล้ว', 'change'], ['คลิป 1 ถึง 5 ส่งลูกค้าแล้ว', 'change'], ['บรีฟคลิป 4 คือ เปิดด้วยเสียงหัวเราะ', 'change'], ['เลื่อนคลิป 5 ไปวันพุธ', 'change'],
    ['เอาลิงก์นี้ใส่คลิป 1 ได้ไหม', 'change'], ['คลิปไหนยังไม่ส่งบ้าง', 'look'], ['ขอลิงก์คลิป 2 หน่อย', 'look'], ['อาทิตย์นี้ต้องทำอะไรก่อน', 'think'], ['รับงานเพิ่มได้ไหม', 'think'],
    ['ช่วยวางแผนงานเดือนนี้ให้หน่อย', 'think'], ['งานร้านตัวอย่างถึงไหนแล้ว', 'look']] as const) assert.equal(said(text)?.want, want, text);
  assert.deepEqual([said(SENT)?.want, said(SENT)?.sort, said(SENT)?.jobs.map(item => item.id)], ['change', true, ['job-lot']]);
  const before: ChatTurn[] = [{ role: 'user', text: SENT }, { role: 'assistant', text: 'คลิปไหนบ้างครับ' }];
  assert.deepEqual([said('ฝากเอาใส่ให้หน่อย', before)?.want, said('ฝากเอาใส่ให้หน่อย', before)?.sort], ['change', true]);
  for (const text of ['ฝากเอาใส่ให้หน่อย', 'ขอบคุณครับ', 'ค่ากาแฟ 60', 'แพลน Pro ราคาเท่าไหร่', 'สวัสดี', 'เหมาะกับใคร', 'เดือนนี้ได้เงินเท่าไหร่', 'ตัดคลิปงานใหม่ 3,000']) assert.equal(said(text), null, text);
  assert.equal(said('ขอบคุณครับ', before), null);
});

test('routing: a change to the work has every tool, links to sort go to the smart model, documents and deletes stay as they were', () => {
  const route = (text: string, history: ChatTurn[] = []) => { const planner = said(text, history); return decideRoute({ text, history, ...(planner ? { planner } : {}) }); };
  assert.deepEqual([route('คลิป 3 เสร็จแล้ว').tools, route('คลิป 3 เสร็จแล้ว').tier], ['action', 'light']);
  assert.deepEqual([route(SENT).tools, route(SENT).tier], ['action', 'smart']);
  assert.equal(route(`${ONE} ใส่คลิป 1`).reason, 'planner_sort');
  const goesOn = route('ฝากเอาใส่ให้หน่อย', [{ role: 'user', text: SENT }, { role: 'assistant', text: 'ได้ครับ' }]);
  assert.deepEqual([goesOn.tools, goesOn.tier], ['action', 'smart']);
  assert.deepEqual([route('อาทิตย์นี้ต้องทำอะไรก่อน').tier, route('อาทิตย์นี้ต้องทำอะไรก่อน').risk], ['smart', 'read']);
  assert.equal(route('ลบงานเหมาตัดต่อ 12 คลิป').reason, 'delete');
  assert.equal(route('ทำใบเสนอราคาให้ร้านตัวอย่างหน่อย').reason, 'document');
});

test('the planner the model reads: pieces and briefs of the job talked about, the coming days, links as words, kept short', () => {
  const user = account([job({ note: `โฟลเดอร์รวม ${ONE}`, parts: clips(12, { 1: { sent: true, sentDate: '2026-12-18' }, 2: { stage: 'st-edit', date: '2026-12-21', note: TWO }, 3: { date: '2026-12-17' } }) as Job['parts'] }),
    ...Array.from({ length: 40 }, (_, index) => job({ id: `job-${index}`, name: `งานอื่นลำดับที่ ${index}`, client: `ลูกค้า ${index}` }))]);
  const book = new LinkBook(), text = plannerBlock(user, said('คลิป 2 ถึงไหนแล้ว', [], user)!, '2026-12-19', book);
  assert.match(text, /statuses in order: กำลังตัด > รอลูกค้าตรวจ/);
  assert.match(text, /#1 คลิป 1: delivered 2026-12-18/);
  assert.match(text, /#2 คลิป 2: กำลังตัด, due 2026-12-21 \(in 2d\), has brief/);
  assert.match(text, /#3 คลิป 3: due 2026-12-17 \(2d late\)/);
  assert.match(text, /#4-12 คลิป 4 to คลิป 12: nothing yet/);
  assert.match(text, /2026-12-21: .*คลิป 2 \(เหมาตัดต่อ 12 คลิป\)/);
  assert.ok(!text.includes('https://') && book.links.length === 2);
  assert.ok(text.length < 5800, String(text.length));
});

function toolbox(user: UserRow, heldFiles: ToolContext['heldFiles'] = []) {
  const saved: Proposal[] = [];
  const run = createToolbox({ user, heldFiles, proposals: { async save(proposal: Proposal) { saved.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: 'line', reminderTier: async () => 'pro' } as unknown as ToolContext);
  return { saved, run: (args: Record<string, unknown>) => run({ id: 'call', name: 'propose_edit_job', args: { job_id: 'job-lot', ...args } }) };
}

test('briefs, links, status, day and files go on the pieces; the money, the job\'s note and the other pieces are untouched', async () => {
  const { run, saved } = toolbox(account(), [{ id: 'file-1', name: 'โลโก้.png' }]);
  const reply = await run({ piece_changes: [{ piece: 'คลิป 1', add_to_brief: ONE }, { piece: '2', add_to_brief: TWO, status: 'กำลังตัด', date: '2026-12-22', files: ['file-1'] }, { piece: '4-6', delivered: true }] });
  const record = saved[0].record as unknown as Job, parts = partsOf(record);
  assert.deepEqual([parts[0].note, parts[1].note, parts[1].stage, parts[1].date, parts[1].files], [ONE, TWO, 'st-edit', '2026-12-22', ['file-1']]);
  assert.deepEqual(parts.map(part => Boolean(part.sent)), [false, false, false, true, true, true, false, false, false, false, false, false]);
  assert.deepEqual([record.value, record.received, record.isPosted, record.note], [24000, 0, false, 'จากใบเสนอราคา QT-001']);
  assert.ok(reply.card?.kind === 'confirm' && reply.card.board?.move?.lines?.length === 3, 'saved at once');
  assert.match(reply.card!.kind === 'confirm' ? reply.card!.board!.move!.lines![2] : '', /คลิป 4, คลิป 5, คลิป 6: ส่งแล้ว/);
  assert.deepEqual(filesOfCard({ piece_changes: [{ files: ['file-1'] }], files: ['file-2'] }), ['file-2', 'file-1']);
});

test('a lot with no pieces yet gets them and their briefs in one call; what would lose words waits; what is not there is refused', async () => {
  const bare = toolbox(account([job()]));
  await bare.run({ pieces: [{ name: 'คลิป', count: 12 }], piece_changes: [{ piece: 'คลิป 1', add_to_brief: ONE }, { piece: 'คลิป 2', add_to_brief: TWO }], add_to_brief: 'โทนสนุก' });
  const record = bare.saved[0].record as unknown as Job;
  assert.deepEqual([partsOf(record).length, partsOf(record)[0].note, partsOf(record)[1].note, record.note], [12, ONE, TWO, 'จากใบเสนอราคา QT-001\nโทนสนุก']);
  const { run } = toolbox(account([job({ parts: clips(3, { 1: { note: 'บรีฟเก่า' } }) as Job['parts'] })]));
  const rewrite = await run({ piece_changes: [{ piece: 'คลิป 1', new_brief: 'บรีฟใหม่' }] });
  assert.ok(rewrite.card?.kind === 'confirm' && !rewrite.card.board, 'a brief written over waits for the person');
  const removed = await run({ piece_changes: [{ piece: 'คลิป 3', remove: true }] });
  assert.ok(removed.card?.kind === 'confirm' && !removed.card.board);
  const error = async (change: object) => String(((await run({ piece_changes: [change] })).result as { error?: string }).error);
  assert.match(await error({ piece: 'คลิป 9', delivered: true }), /ไม่พบงานย่อย "คลิป 9".*1\. คลิป 1/);
  assert.match(await error({ piece: 'คลิป 1', status: 'ไม่มีจริง' }), /กำลังตัด, รอลูกค้าตรวจ/);
  assert.match(await error({ piece: 'คลิป 1', files: ['file-9'] }), /ไม่พบไฟล์/);
});

type Reply = { json: unknown };
const claude = (content: unknown[], stop = 'end_turn'): Reply => ({ json: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content, stop_reason: stop, stop_sequence: null,
  usage: { input_tokens: 60, output_tokens: 8, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const tool = (name: string, input: object) => claude([{ type: 'tool_use', id: `toolu_${name}`, name, input }], 'tool_use');
function smart(replies: Reply[]) {
  const bodies: string[] = [];
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ''));
    const next = replies.shift();
    if (!next) throw new Error('no more fake replies');
    return new Response(JSON.stringify(next.json), { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } });
  }) as unknown as typeof fetch;
  return { bodies, fetchImpl };
}
const config = aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a', AI_SMART_MODEL: 'claude-sonnet-5-5' });

test('the owner\'s own case in LINE: the model never sees a whole link, and each clip gets its exact one', async () => {
  const stores = memoryStores(), model = smart([tool('propose_edit_job', { job_id: 'job-lot', piece_changes: [{ piece: 'คลิป 1', add_to_brief: 'LINK1' }, { piece: 'คลิป 2', add_to_brief: TWO_BROKEN }], say: 'เหลืออีก 10 คลิปที่ยังไม่มีบรีฟ' }), claude([{ type: 'text', text: 'ใส่ให้แล้วครับ' }])]);
  const result = await runAssistant({ user: account(), plan: 'pro', text: SENT, channel: 'line' } as never, { config, proposals: stores.proposals, memory: stores.memory, fetchImpl: model.fetchImpl, now: NOW } as never);
  assert.ok(!model.bodies[0].includes(ONE) && !model.bodies[0].includes(TWO));
  assert.match(model.bodies[0], /PLANNER \(ตารางงาน/);
  const card = result.cards.find(item => item.kind === 'confirm');
  assert.ok(card?.kind === 'confirm' && card.board, JSON.stringify(result));
  const lines = card.board!.move!.lines!;
  assert.deepEqual(lines, [`คลิป 1: บรีฟ ${ONE}`, `คลิป 2: บรีฟ ${TWO}`]);
  const bubble = JSON.stringify(boardMessages([card.board!]));
  assert.ok(bubble.includes(`"uri":"${ONE}"`) && bubble.includes(`"uri":"${TWO}"`), 'both links open from the card');
  assert.ok(bubble.includes('"text":"docs.google.com/document…"'), 'one short line, never past the card');
});

test('a link nobody sent is never saved, and "ฝากเอาใส่ให้หน่อย" still has the links of the message before', async () => {
  const stores = memoryStores();
  const model = smart([tool('propose_edit_job', { job_id: 'job-lot', piece_changes: [{ piece: 'คลิป 1', add_to_brief: 'https://drive.google.com/made-up-by-a-model' }] }),
    tool('propose_edit_job', { job_id: 'job-lot', piece_changes: [{ piece: 'คลิป 1', add_to_brief: 'LINK1' }] }), claude([{ type: 'text', text: 'ใส่ให้แล้วครับ' }])]);
  const result = await runAssistant({ user: account(), plan: 'pro', text: 'ฝากเอาใส่ให้หน่อย', channel: 'line', history: [{ role: 'user', text: SENT }, { role: 'assistant', text: 'คลิปไหนบ้างครับ' }] } as never,
    { config, proposals: stores.proposals, memory: stores.memory, fetchImpl: model.fetchImpl, now: NOW } as never);
  assert.match(model.bodies[1], /ลิงก์นี้ไม่ตรงกับลิงก์ในแชท/);
  const cards = result.cards.filter(item => item.kind === 'confirm');
  assert.equal(cards.length, 1);
  assert.ok(cards[0].kind === 'confirm' && cards[0].board!.move!.lines![0] === `คลิป 1: บรีฟ ${ONE}`);
});

test('the line after a saved change says something useful or nothing', () => {
  assert.equal(boardAfterword('ตรวจการ์ดแล้วกดยืนยันได้เลยครับ'), '');
  assert.equal(boardAfterword('เหลืออีก 10 คลิปที่ยังไม่มีบรีฟ'), 'เหลืออีก 10 คลิปที่ยังไม่มีบรีฟ');
  assert.ok(workStagesOf(account().settings as AppSettings).length === 2);
});
