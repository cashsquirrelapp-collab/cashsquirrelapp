import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppSettings, Job } from '../shared/types.ts';
import { createToolbox, toolsFor, type ToolContext } from '../backend/src/ai/tools.ts';
import { statusSaid } from '../backend/src/ai/boardTools.ts';
import { handedOverEntries, parseEntries } from '../backend/src/ai/batchEntries.ts';
import { presetRecordCall } from '../backend/src/ai/presetRecord.ts';
import { BOARD_WORDS } from '../backend/src/ai/gateway.ts';
import { buildSystemPrompt } from '../backend/src/ai/prompt.ts';
import { parseLineJobRequest, parseLineQuickDraft } from '../backend/src/services/lineQuickDraft.ts';
import type { Proposal } from '../backend/src/ai/proposals.ts';

// Owner, 2027-01-01, a LINE screenshot: a job typed with "ขึ้นสถานะว่ากำลังทำ" was saved right in everything else and stood under
// ยังไม่มีสถานะ: "บอกว่าให้ขึ้นสถานะว่ากำลังทำมันไม่ยอมขึ้นให้". Made-up names here.
const SAID = 'วันที่หกมีส่งคลิปร้านขนมตัวอย่างยอด 1000 บาทนะขึ้นสถานะว่ากำลังทำ แล้วก็ยังไม่จ่ายลูกค้าคือร้านทดลอง';
const TODAY = '2027-01-01', NOW = new Date('2027-01-01T13:30:00Z');
const BOARD = { workStages: [{ id: 'st-brief', label: 'รอบรีฟ', tone: 3 }, { id: 'st-work', label: 'กำลังทำ', tone: 7 }, { id: 'st-d1', label: 'ดราฟ 1', tone: 8 }, { id: 'st-in', label: 'งานเข้า', tone: 1 }] } as Pick<AppSettings, 'workStages'>;
const OTHERS = { workStages: BOARD.workStages!.filter(stage => stage.id !== 'st-work') } as Pick<AppSettings, 'workStages'>;
/** The call as the model made it: everything but the status. */
const call = { name: 'คลิปร้านขนมตัวอย่าง', client: 'ร้านทดลอง', value: 1000, delivered: false, delivery_date: '2027-01-06', payment_status: 'unpaid', pay_date: '2027-01-06' };

function fixture(requestText: string, settings: Partial<AppSettings> = BOARD, more: Partial<ToolContext> = {}) {
  const saved: Proposal[] = [];
  const context = { user: { user_id: 'owner', jobs: [], statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], notif_settings: {}, settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, ...settings } },
    proposals: { async save(proposal: Proposal) { saved.push(proposal); }, async saveMany(list: Proposal[]) { saved.push(...list); } }, memory: { async remember() {} },
    now: NOW, channel: 'line', reminderTier: async () => 'pro', requestText, ...more } as unknown as ToolContext;
  const toolbox = createToolbox(context);
  return { saved, run: (name: string, args: Record<string, unknown>) => toolbox({ id: 'call', name, args: { ...args } }) };
}
const result = (reply: { result: unknown }) => reply.result as Record<string, any>;
const now = (reply: Awaited<ReturnType<ReturnType<typeof fixture>['run']>>) => (reply.card?.kind === 'confirm' ? reply.card.now?.status.text : undefined);

test('the status a new job is said with is on it and on its card, though the call left it out', async () => {
  for (const channel of ['line', 'app'] as const) {
    const { run, saved } = fixture(SAID, BOARD, { channel });
    const made = await run('propose_add_job', { ...call, wht_rate: 0 });
    assert.equal(result(made).ok, true, JSON.stringify(made.result));
    assert.equal(now(made), 'กำลังทำ');
    const job = saved[0].record as unknown as Job;
    assert.deepEqual([job.workStage, job.isPosted, job.received, job.pending, job.postDate], ['st-work', false, 0, 1000, '2027-01-06']);
  }
});

test('one the call gives is kept, and a job said with none has none', async () => {
  assert.equal(now(await fixture(SAID).run('propose_add_job', { ...call, work_status: 'รอบรีฟ' })), 'รอบรีฟ');
  assert.equal(now(await fixture('วันที่หกส่งคลิปร้านขนม 1000 บาท ยังไม่จ่าย').run('propose_add_job', call)), 'ยังไม่มีสถานะ');
});

test('กำลังทำ that the board does not have is asked to be added first, once, and then the job is on it', async () => {
  const { run, saved } = fixture(SAID, OTHERS);
  const refused = result(await run('propose_add_job', call));
  assert.equal(refused.ok, false);
  assert.match(String(refused.error), /ยังไม่มีสถานะ "กำลังทำ".*propose_setup_board/);
  assert.equal(result(await run('propose_setup_board', { statuses: ['รอบรีฟ', 'กำลังทำ', 'ดราฟ 1'] })).ok, true);
  assert.equal(now(await run('propose_add_job', call)), 'กำลังทำ');
  const stages = (saved[0].record as unknown as AppSettings).workStages!;
  assert.equal((saved.at(-1)!.record as unknown as Job).workStage, stages.find(stage => stage.label === 'กำลังทำ')!.id);
  // A call repeated without it is never held back a second time, nor one that comes with a file (the board's tools are not there).
  const again = fixture(SAID, OTHERS);
  await again.run('propose_add_job', call);
  assert.equal(result(await again.run('propose_add_job', call)).ok, true);
  assert.equal(result(await fixture(SAID, OTHERS, { hasAttachment: true }).run('propose_add_job', call)).ok, true);
});

test('an account with no status of its own already says กำลังทำ: no board is made for it', async () => {
  for (const args of [call, { ...call, work_status: 'กำลังทำ' }]) {
    const { run, saved } = fixture(SAID, {});
    const made = await run('propose_add_job', args);
    assert.equal(result(made).ok, true, JSON.stringify(made.result));
    assert.equal(now(made), 'กำลังทำ');
    assert.equal(saved.length, 1);
  }
});

test('what counts as the status said', () => {
  const stages = BOARD.workStages!;
  for (const [text, label] of [[SAID, 'กำลังทำ'], ['งานตัดคลิป 3000 สถานะ: ดราฟ 1', 'ดราฟ 1'], ['ตัดคลิป 3000 สถานะงานเป็นรอบรีฟนะ', 'รอบรีฟ'], ['ตัดคลิป 3000 สถานะงานเข้า', 'งานเข้า'],
    ['ตัดคลิป 5,000 มัดจำ 2,000 สถานะกำลังทำอยู่', 'กำลังทำ'], ['ตัดคลิป 3000 วันที่ 6 ม.ค. 2570 สถานะกำลังทำ', 'กำลังทำ']] as const) assert.equal(statusSaid(text, stages), label, text);
  // Another name that begins the same, two of them, two jobs, or only the word: left to the model.
  for (const text of ['ตัดคลิป 3000 สถานะกำลังทำสี', 'ตัดคลิป 3000 สถานะดราฟ 12', 'งานเอ 3000 สถานะรอบรีฟ งานบี 4000 สถานะกำลังทำ', 'งานเอ 3000 บาท งานบี 4000 บาท สถานะกำลังทำ', 'ตัดคลิป 3000 สถานะรอลูกค้าตอบ', 'ตัดคลิป 3000 กำลังทำ', undefined]) assert.equal(statusSaid(text, stages), null, text);
});

test('the quick readers never leave the words of a status in the name of a job', () => {
  for (const text of ['บันทึกงานตัดคลิปร้านเอ 3000 สถานะกำลังทำ', 'เพิ่มงานตัดคลิป 3000 ลูกค้าเอ สถานะรอบรีฟ', 'รับงานตัดคลิป 3000 ขึ้นสถานะว่ากำลังทำ']) {
    assert.equal(parseLineQuickDraft(text, { today: TODAY }) ?? parseLineJobRequest(text, TODAY), null, text);
    assert.equal(presetRecordCall(text, TODAY), null, text);
    assert.ok(BOARD_WORDS.test(text), 'เลขา gets the board with it');
  }
  assert.equal(parseLineJobRequest('บันทึกงานตัดคลิป 3000 ลูกค้าเอ กำลังทำอยู่', TODAY)?.jobName, 'ตัดคลิป', 'the rest is read as before, at no cost');
  const list = 'งานตัดคลิป 3000 สถานะกำลังทำ\nงานถ่ายรูป 5000 สถานะรอบรีฟ';
  assert.equal(parseEntries(list, TODAY, NOW), null);
  assert.equal(handedOverEntries(list, TODAY, NOW), true);
  assert.ok(parseEntries('งานตัดคลิป 3000\nงานถ่ายรูป 5000', TODAY, NOW));
});

test('a list keeps the status of each job; one the board does not have is added first, and never costs a record', async () => {
  const records = [{ kind: 'job', name: 'ตัดคลิป', amount: 3000, delivered: false, work_status: 'กำลังทำ' }, { kind: 'job', name: 'ถ่ายรูป', amount: 5000, delivered: false, work_status: 'รอบรีฟ' }, { kind: 'job', name: 'ทำเพลง', amount: 4000 }];
  const text = 'ตัดคลิป 3000 สถานะกำลังทำ\nถ่ายรูป 5000 รอบรีฟ\nทำเพลง 4000';
  const good = fixture(text), made = await good.run('propose_add_records', { records });
  assert.equal(result(made).prepared, 3);
  assert.deepEqual(good.saved.map(item => (item.record as unknown as Job).workStage ?? null), ['st-work', 'st-brief', null]);
  const other = fixture(text, OTHERS);
  assert.match(String(result(await other.run('propose_add_records', { records: structuredClone(records) })).error), /"กำลังทำ"/);
  assert.equal(other.saved.length, 0);
  assert.equal(result(await other.run('propose_add_records', { records: structuredClone(records) })).prepared, 3);
});

test('เลขา is told that a status said with a job is its work_status', () => {
  const add = toolsFor('action').find(tool => tool.name === 'propose_add_job')!;
  assert.match(JSON.stringify(add.parameters.properties.work_status), /กำลังทำ too/);
  const prompt = buildSystemPrompt({ route: 'action', plan: 'pro', nowLocal: '1 ม.ค. 2570 20:30', knowledge: 'K', accountContext: '{}', board: true } as Parameters<typeof buildSystemPrompt>[0]);
  assert.match(prompt, /ขึ้นสถานะว่ากำลังทำ/);
});
