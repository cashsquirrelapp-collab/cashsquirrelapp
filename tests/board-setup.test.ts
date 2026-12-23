import assert from 'node:assert/strict';
import test from 'node:test';
import { stageNamed, setUpBoard, workTemplatesOf } from '../shared/workBoard.ts';
import { workStagesOf } from '../shared/workStages.ts';
import type { AppSettings, Job } from '../shared/types.ts';
import { createToolbox, toolsFor, type ToolContext } from '../backend/src/ai/tools.ts';
import { BOARD_CHANGE_KEY, boardSavedText, isBoardTool, withoutBoard } from '../backend/src/ai/boardTools.ts';
import { BOARD_WORDS } from '../backend/src/ai/gateway.ts';
import { boardMessages, TONE_COLORS } from '../backend/src/ai/lineBoardCard.ts';
import { assessMessage, decideRoute } from '../backend/src/ai/routingPolicy.ts';
import { buildSystemPrompt } from '../backend/src/ai/prompt.ts';
import type { Proposal } from '../backend/src/ai/proposals.ts';
import { jobFromDraft, emptyDraft } from '../frontend/src/features/calendar/jobDraft.ts';
import { unpaidEdit } from '../frontend/src/features/jobs/jobFieldEdits.ts';
import { safeAssistantPath } from '../frontend/src/features/assistant/assistantNavigation.ts';

// Owner, 2026-12-19: "ให้น้องกระรอกช่วยสร้างเทมเพลตขึ้นมาให้ได้ว่าทำงานเกี่ยวกับอะไร ... แล้วก็ลงงานในนี้ได้ ... คุยทั้งใน LINE แล้วก็ในเลขากระรอกได้เลย".
const PROPERTY = ['รับทรัพย์เข้า', 'ถ่ายรูปลงประกาศ', 'พาชม', 'ต่อรองราคา', 'ทำสัญญา', 'โอนกรรมสิทธิ์'];
const kept = { workStages: [{ id: 'st-old', label: 'พาชม', tone: 3 }, { id: 'st-own', label: 'รอเจ้าของตอบ', tone: 7 }] } as Pick<AppSettings, 'workStages'>;

test('a set-up keeps what is there: same name, same status; the rest stay after the new ones', () => {
  const made = setUpBoard(kept, { about: 'นายหน้าอสังหาฯ', stages: PROPERTY, templates: [{ name: 'ขายบ้าน', pieces: ['ถ่ายรูป', 'ลงประกาศ', ' ถ่ายรูป '] }] });
  assert.deepEqual(made.stages.map(stage => stage.label), [...PROPERTY, 'รอเจ้าของตอบ']);
  assert.deepEqual(made.stages.find(stage => stage.label === 'พาชม'), { id: 'st-old', label: 'พาชม', tone: 3 });
  assert.equal(made.added.length, 5);
  assert.deepEqual(made.templates.map(item => item.pieces), [['ถ่ายรูป', 'ลงประกาศ']]);
  assert.equal(made.patch.workAbout, 'นายหน้าอสังหาฯ');
  assert.equal(new Set(made.stages.map(stage => stage.id)).size, 7);
});

test('only a request to start over takes statuses away, and one sent with no statuses never does', () => {
  assert.deepEqual(setUpBoard(kept, { stages: PROPERTY, replace: true }).removed.map(stage => stage.label), ['รอเจ้าของตอบ']);
  assert.deepEqual(setUpBoard(kept, { replace: true }).stages.length, 2);
});

test('the same set-up put on settings changed since gives the same ids, so a job put on it still finds its status', () => {
  const made = setUpBoard({}, { stages: PROPERTY });
  const again = setUpBoard({ workStages: [{ id: 'st-zzz', label: 'อื่น', tone: 1 }] }, { stages: made.stages });
  assert.deepEqual(again.stages.slice(0, 6).map(stage => stage.id), made.stages.map(stage => stage.id));
  assert.equal(again.stages[6].id, 'st-zzz');
});

test('a full list says what did not fit, and templates are replaced by name, dropped by name', () => {
  const full = { workStages: Array.from({ length: 30 }, (_, index) => ({ id: `st-${index}`, label: `ขั้น ${index}`, tone: 0 })) };
  assert.deepEqual(setUpBoard(full, { stages: ['ใหม่'] }).left, ['ใหม่']);
  const one = setUpBoard({}, { templates: [{ name: 'อีเวนต์', pieces: ['หาสถานที่'] }] }).patch;
  const two = setUpBoard(one, { templates: [{ name: 'อีเวนต์', pieces: ['หาสถานที่', 'คุยทีมไฟ'] }] });
  assert.equal(two.templates.length, 1);
  assert.equal(two.templates[0].id, workTemplatesOf(one)[0].id);
  assert.deepEqual(setUpBoard(two.patch, { dropTemplates: ['อีเวนต์'] }).patch.workTemplates, []);
});

const job = (patch: Partial<Job> = {}) => ({ id: 'job-1', name: 'คอนโดย่านอารีย์', client: 'คุณสมชาย', type: 'ยังไม่ระบุ', value: 50000, received: 0, pending: 50000, status: 'pending', paymentStatus: 'unpaid', creditTerm: 0,
  payDate: null, postDate: '2026-12-28', isPosted: false, note: '', whtRate: 0, ...patch }) as unknown as Record<string, unknown>;
function fixture(settings: Partial<AppSettings> = {}, jobs = [job()]) {
  const saved: Proposal[] = [];
  const context = { user: { user_id: 'owner', jobs, statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], notif_settings: {},
    settings: { monthlyExpense: 1234, monthlyRevenueGoal: 0, savingsPercentage: 0, ...settings } }, proposals: { async save(proposal: Proposal) { saved.push(proposal); } },
    memory: { async remember() {} }, now: new Date('2026-12-19T03:00:00Z'), channel: 'line', reminderTier: async () => 'pro' } as unknown as ToolContext;
  const toolbox = createToolbox(context);
  return { saved, run: (name: string, args: Record<string, unknown>) => toolbox({ id: 'call', name, args }) };
}
const result = (reply: { result: unknown }) => reply.result as Record<string, any>;

test('เลขา sets the board up and puts jobs on it in one answer; money and delivery are untouched', async () => {
  const { run, saved } = fixture();
  const made = await run('propose_setup_board', { about_work: 'นายหน้าอสังหาฯ', statuses: PROPERTY, templates: [{ name: 'ขายบ้าน', pieces: ['ถ่ายรูป', 'ลงประกาศ'] }] });
  assert.equal(result(made).ok, true);
  assert.deepEqual(result(made).statuses_now, PROPERTY);
  assert.equal(made.card?.kind === 'confirm' && made.card.board?.stages?.length, 6);
  const settings = saved[0].record as unknown as AppSettings & Record<string, any>;
  assert.equal(settings.monthlyExpense, 1234, 'every other setting stays');
  assert.equal(settings[BOARD_CHANGE_KEY].stages.length, 6);

  const moved = await run('propose_edit_job', { job_id: 'job-1', work_status: 'พาชม', pieces: [{ name: 'รูปห้อง', count: 3, first_date: '2026-12-20', every_days: 2 }] });
  assert.equal(result(moved).ok, true);
  const record = saved[1].record as unknown as Job;
  assert.equal(record.workStage, stageNamed(workStagesOf(settings), 'พาชม')!.id);
  assert.deepEqual(record.parts?.map(part => [part.name, part.date]), [['รูปห้อง 1', '2026-12-20'], ['รูปห้อง 2', '2026-12-22'], ['รูปห้อง 3', '2026-12-24']]);
  assert.deepEqual([record.value, record.received, record.isPosted, record.status], [50000, 0, false, 'pending']);
  assert.equal(moved.card?.kind === 'confirm' && moved.card.board?.move?.status?.label, 'พาชม');

  const added = await run('propose_add_job', { name: 'บ้านเดี่ยวรามอินทรา', value: 80000, client: 'คุณนก', delivered: false, work_status: 'รับทรัพย์เข้า' });
  assert.equal(result(added).ok, true, JSON.stringify(added.result));
  assert.equal((saved[2].record as unknown as Job).workStage, stageNamed(workStagesOf(settings), 'รับทรัพย์เข้า')!.id);
  assert.ok(added.card?.kind === 'confirm' && !added.card.board, 'a new job keeps its own card');
});

test('an unknown status is refused with the ones there are; an edit that also changes money keeps its card', async () => {
  const { run } = fixture(kept as Partial<AppSettings>);
  assert.match(String(result(await run('propose_edit_job', { job_id: 'job-1', work_status: 'ไม่มีจริง' })).error), /พาชม, รอเจ้าของตอบ/);
  const both = await run('propose_edit_job', { job_id: 'job-1', work_status: 'พาชม', value: 60000 });
  assert.ok(both.card?.kind === 'confirm' && !both.card.board);
  assert.match(String(result(await run('propose_setup_board', { statuses: ['พาชม', 'รอเจ้าของตอบ'] })).error), /อยู่แล้ว/);
});

test('work_board reads what is on it, and the jobs found by name say their status', async () => {
  const { run } = fixture({ ...kept, workAbout: 'นายหน้าอสังหาฯ' } as Partial<AppSettings>, [job({ workStage: 'st-old', parts: [{ id: 'p-1', name: 'รูป', sent: true }, { id: 'p-2', name: 'ประกาศ' }] }), job({ id: 'job-2', name: 'ส่งแล้ว', isPosted: true })]);
  const read = result(await run('work_board', {}));
  assert.deepEqual(read.statuses, [{ name: 'พาชม', jobs: 1 }, { name: 'รอเจ้าของตอบ', jobs: 0 }]);
  assert.deepEqual([read.about_work, read.jobs_in_progress, read.jobs[0].status, read.jobs[0].pieces], ['นายหน้าอสังหาฯ', 1, 'พาชม', 'ส่งแล้ว 1/2']);
});

test('the board costs nothing on other messages: its tools and fields go only when it is talked about', () => {
  for (const words of ['ช่วยจัดบอร์ดให้หน่อย', 'สร้างเทมเพลตงานอีเวนต์', 'ย้ายงานพี่เมย์ไปสถานะรอตรวจ', 'เพิ่มงานย่อย 30 คลิป', 'ทำตารางงานให้หน่อย']) assert.match(words, BOARD_WORDS, words);
  for (const words of ['ค่ากาแฟ 60', 'งานตัดต่อ 3000', 'เดือนนี้ได้เท่าไหร่', 'ขอใบแจ้งหนี้']) assert.doesNotMatch(words, BOARD_WORDS, words);
  const add = toolsFor('action').find(tool => tool.name === 'propose_add_job')!;
  assert.ok('work_status' in add.parameters.properties && 'pieces' in add.parameters.properties);
  assert.ok(!('work_status' in withoutBoard(add).parameters.properties) && !('pieces' in withoutBoard(add).parameters.properties));
  assert.deepEqual(toolsFor('chat').filter(tool => isBoardTool(tool.name)).map(tool => tool.name), ['work_board'], 'the light route only reads');
  const slots = { route: 'action' as const, plan: 'pro' as const, trialLeft: 0, tokensLeft: null, memories: [], nowLocal: 'now' } as unknown as Parameters<typeof buildSystemPrompt>[0];
  assert.doesNotMatch(buildSystemPrompt(slots), /WORK BOARD/);
  assert.match(buildSystemPrompt({ ...slots, board: true }), /WORK BOARD/);
});

test('asking for a board for any trade is a change to make; a money table, a document and a reading question are not', () => {
  const read = (text: string) => assessMessage({ text, history: [] } as unknown as Parameters<typeof assessMessage>[0]);
  for (const text of ['ช่วยจัดบอร์ดให้หน่อย ทำอสังหา', 'สร้างเทมเพลตงานจัดอีเวนต์ให้หน่อย', 'ออกแบบขั้นตอนงานเอเจนซี่ให้ที', 'ทำตารางให้หน่อย เราเป็นช่างภาพ', 'ช่วยจัดบอร์ดงานให้หน่อย เราทำงานเกี่ยวกับ รับเหมาก่อสร้าง'])
    assert.deepEqual([read(text).intent, read(text).complexity], ['create', 'medium'], text);
  assert.equal(decideRoute({ text: 'ช่วยจัดบอร์ดให้หน่อย ทำอสังหา', history: [] } as unknown as Parameters<typeof decideRoute>[0]).reason, 'board_setup');
  assert.notEqual(read('ขอตารางค่าใช้จ่าย').intent, 'create');
  assert.equal(read('ทำใบเสนอราคาให้หน่อย').intent, 'document');
});

test('LINE: the board as one card with its own colours, the moves as one list; nothing over 50 KB', () => {
  const info = { about: 'รับจัดอีเวนต์', stages: Array.from({ length: 30 }, (_, index) => ({ label: `ขั้นตอนที่ ${index + 1} ของงานอีเวนต์`, tone: index % 10 })), templates: Array.from({ length: 6 }, (_, index) => ({ name: `ชุด ${index}`, pieces: Array.from({ length: 40 }, (_, at) => `ชิ้นงานย่อยที่ ${at}`) })) };
  const moves = Array.from({ length: 30 }, (_, index) => ({ move: { name: `งานที่ ${index} ชื่อยาวพอสมควร`, status: { label: 'กำลังทำ', tone: 7 } } }));
  const messages = boardMessages([info, ...moves]);
  assert.equal(messages.length, 2);
  for (const message of messages) assert.ok(Buffer.byteLength(JSON.stringify(message)) < 30_000);
  const body = JSON.stringify(messages[0]);
  assert.ok(body.includes('จัดบอร์ดแล้ว') && body.includes(TONE_COLORS[7][0]) && body.includes('และอีก 18 สถานะ'));
  assert.deepEqual(boardMessages([]), []);
  assert.match(boardSavedText([info], false), /^จัดบอร์ดสำหรับงาน.*ให้แล้วครับ\n/);
  assert.match(boardSavedText(moves.slice(0, 1), true), /งานที่ 0/);
});

test('a job typed into the board or the table is a whole job; taking a payment back leaves no money received', () => {
  const made = jobFromDraft({ ...emptyDraft('st-old'), name: ' ถ่ายรูปบ้าน ', client: 'คุณนก', value: '12000', date: '2026-12-30' }, '2026-12-19')!;
  assert.deepEqual([made.name, made.client, made.value, made.received, made.isPosted, made.postDate, made.workStage], ['ถ่ายรูปบ้าน', 'คุณนก', 12000, 0, false, '2026-12-30', 'st-old']);
  const back = unpaidEdit(job({ received: 50000, pending: 0, status: 'done', paymentStatus: 'paid', payDate: '2026-12-01' }) as unknown as Job)!;
  assert.deepEqual([back.received, back.paymentStatus], [0, 'unpaid']);
});

test('เปิดบอร์ด on the card is a path the app opens; an unknown view is not', () => {
  const context = { accountId: 'a', workspaceSlug: 'me' };
  assert.equal(safeAssistantPath('/calendar?view=board', context), '/calendar/me?view=board');
  assert.equal(safeAssistantPath('/calendar?view=evil', context), null);
});

// Owner, 2026-12-19: "สมมติกูเกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300 ... สามารถใส่ยอดเงินได้ด้วย".
test('เลขา puts money on a job by a condition, adds it to the value by itself, and waits for the person before saving', async () => {
  const { run, saved } = fixture({ ...kept, workStages: [{ id: 'st-old', label: 'พาชม', tone: 3 }, { id: 'st-own', label: 'ดราฟ 5', tone: 7, charge: 300 }] });
  const asked = await run('propose_edit_job', { job_id: 'job-1', extra_charges: [{ name: 'ดราฟ', price: 300, included: 4, times: 6 }, { name: 'ค่าเดินทาง', price: 500 }] });
  const record = saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([record.value, record.pending, record.extras!.map(extra => [extra.name, extra.price, extra.free, extra.count])], [51100, 51100, [['ดราฟ', 300, 4, 6], ['ค่าเดินทาง', 500, 0, 1]]]);
  assert.equal(asked.card?.kind === 'confirm' && asked.card.board, undefined, 'money on a saved job is not saved at once');
  assert.ok(saved.at(-1)!.changes.some(row => row.label === 'คิดเงินเพิ่ม' && /หลังครบ 4 ครั้ง · ทำแล้ว 6 ครั้ง = \+฿600/.test(row.value)));
  // The amount the person put on a status goes with a move there, and the card says so.
  await run('propose_edit_job', { job_id: 'job-1', work_status: 'ดราฟ 5' });
  const moved = saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([moved.workStage, moved.value, moved.extras![0].stage], ['st-own', 50300, 'st-own']);
  assert.ok(saved.at(-1)!.changes.some(row => row.value === 'ดราฟ 5 +฿300'));
  // A new job: the condition is kept, nothing is charged until it is passed; said as paid, it is paid with its extras.
  await run('propose_add_job', { name: 'วิดีโอเปิดตัว', value: 20000, client: 'คุณนก', delivered: false, extra_charges: [{ name: 'ดราฟ', price: 300, included: 4 }] });
  const fresh = saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([fresh.value, fresh.extras![0].count], [20000, 0]);
  assert.match(String(result(await run('propose_edit_job', { job_id: 'job-1', extra_charges: [{ name: '', price: 300 }] })).error), /ต้องมีชื่อ/);
  assert.ok(BOARD_WORDS.test('งานคุณนกเกินดราฟ 4 ไปอีก 2 คิดดราฟละ 300') && BOARD_WORDS.test('คิดค่าเดินทางเพิ่ม 500 งานคุณนก'));
  const edit = toolsFor('action').find(tool => tool.name === 'propose_edit_job')!;
  assert.ok('extra_charges' in edit.parameters.properties && !('extra_charges' in withoutBoard(edit).parameters.properties));
});

// Owner, 2026-12-19: "คลิป 1 ... เกินดราฟที่ 3 แล้ว".
test('เลขา counts extra drafts on one clip of a lot, keeps the others free, and waits for ยืนยัน', async () => {
  const { run, saved } = fixture(kept, [job({ parts: [1, 2, 3].map(n => ({ id: `p-${n}`, name: `คลิป ${n}` })) })]);
  const charge = (extra_charges: unknown[]) => run('propose_edit_job', { job_id: 'job-1', extra_charges });
  const asked = await charge([{ name: 'ดราฟ', price: 300, included: 3, piece: 'คลิป 1', times: 5 }]);
  const record = saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([record.value, record.extras!.length, record.extras![0].each], [50600, 1, { 'p-1': 5 }]);
  assert.equal(asked.card?.kind === 'confirm' && asked.card.board, undefined, 'money waits for the person');
  assert.ok(saved.at(-1)!.changes.some(row => row.label === 'คิดเงินเพิ่ม' && row.value === 'คลิป 1: ดราฟ ครั้งละ ฿300 หลังครบ 3 ครั้ง · ทำแล้ว 5 ครั้ง = +฿600'), JSON.stringify(saved.at(-1)!.changes));
  // The condition alone, for every clip: nothing is counted yet.
  await charge([{ name: 'ดราฟ', price: 300, included: 3, piece: 'all' }]);
  assert.deepEqual([(saved.at(-1)!.record as unknown as Job).value, (saved.at(-1)!.record as unknown as Job).extras![0].each], [50000, {}]);
  // An amount alone is added once to the clip named.
  await charge([{ name: 'ค่าเดินทาง', price: 500, piece: 'คลิป 2' }]);
  assert.deepEqual((saved.at(-1)!.record as unknown as Job).extras![0].each, { 'p-2': 1 });
  assert.match(String(result(await charge([{ name: 'ดราฟ', price: 300, piece: 'คลิป 9' }])).error), /ไม่พบงานย่อย/);
  assert.match(String(result(await charge([{ name: 'ดราฟ', piece: 'คลิป 1', times: 5 }])).error), /ราคาต่อครั้ง/, 'no price known: it has to be asked');
});

test('เลขา adds one more on the saved count without being told the price again, and a clip deleted takes its money', async () => {
  const parts = [1, 2].map(n => ({ id: `p-${n}`, name: `คลิป ${n}` }));
  const { run, saved } = fixture(kept, [job({ value: 50600, pending: 50600, parts, extras: [{ id: 'ex-aaaa', name: 'ดราฟ', price: 300, free: 3, count: 5, each: { 'p-1': 5 } }] })]);
  const last = () => saved.at(-1)!.record as unknown as Job;
  await run('propose_edit_job', { job_id: 'job-1', extra_charges: [{ name: 'ดราฟ', piece: 'คลิป 1', more_times: 1 }] });
  assert.deepEqual([last().value, last().extras![0].each], [50900, { 'p-1': 6 }]);
  await run('propose_edit_job', { job_id: 'job-1', extra_charges: [{ name: 'ดราฟ', piece: '1-2', times: 4 }] });
  assert.deepEqual([last().value, last().extras![0].each], [50600, { 'p-1': 4, 'p-2': 4 }]);
  await run('propose_edit_job', { job_id: 'job-1', extra_charges: [{ name: 'ดราฟ', price: 0, piece: 'คลิป 1' }] });
  assert.deepEqual([last().value, last().extras![0].each], [50000, {}]);
  await run('propose_edit_job', { job_id: 'job-1', piece_changes: [{ piece: 'คลิป 1', remove: true }] });
  assert.deepEqual([last().value, last().parts!.length], [50000, 1]);
});

// Owner, 2026-12-23: "บางโปรเจกต์ที่กูปรับสถานะกลับมาเป็นกำลังทำ มันไม่เด้งเข้าในหมวดกำลังทำเลย". Asked of เลขา it works as it does on the page.
// Owner, 2026-12-23: "กูอยู่ดราฟต์หนึ่ง กูติ๊กคำว่าส่งแล้ว ... กูแก้สถานะเป็นดราฟต์สอง ตรงที่ติ๊กคำว่าส่งแล้วจะยังไม่ติ๊ก ... เปลี่ยนสถานะกลับเป็นดราฟต์หนึ่ง แสดงว่ามันส่งแล้วก็จะติ๊ก".
test('เลขา moves a piece to another status and its ส่งแล้ว follows that status; the job and its money stay as they were', async () => {
  const drafts = { workStages: [{ id: 'st-d1', label: 'ดราฟ 1', tone: 1 }, { id: 'st-d2', label: 'ดราฟ 2', tone: 2 }] } as Pick<AppSettings, 'workStages'>;
  const lot = job({ received: 20000, pending: 30000, paymentStatus: 'partial', parts: [{ id: 'p-1', name: 'คลิป 1', stage: 'st-d1', sent: true, stageSent: true, sentDate: '2026-12-17', sentAt: { 'st-d1': '2026-12-17' } }, { id: 'p-2', name: 'คลิป 2', stage: 'st-d1' }] });
  const { run, saved } = fixture(drafts, [lot]);
  const change = async (piece_changes: unknown[]) => { await run('propose_edit_job', { job_id: 'job-1', piece_changes }); return saved.at(-1)!; };
  const first = (proposal: Proposal) => (proposal.record as unknown as Job).parts![0];
  // Feedback came: ดราฟ 2 has not gone out, and the card says so.
  const second = await change([{ piece: 'คลิป 1', status: 'ดราฟ 2' }]);
  assert.deepEqual([first(second).stage, first(second).sent, first(second).sentDate], ['st-d2', false, null]);
  assert.ok(second.changes.some(row => /สถานะ ดราฟ 2/.test(String(row.value)) && /ยังไม่ได้ส่ง/.test(String(row.value))), JSON.stringify(second.changes));
  const record = second.record as unknown as Job;
  assert.deepEqual([record.received, record.pending, record.paymentStatus, record.isPosted], [20000, 30000, 'partial', false], 'money and the job are not touched');
  // Sent in the same breath: ticked at ดราฟ 2 today, ดราฟ 1 keeps its own day.
  const both = await change([{ piece: 'คลิป 1', status: 'ดราฟ 2', delivered: true }]);
  assert.deepEqual([first(both).sent, first(both).sentDate, first(both).sentAt], [true, '2026-12-19', { 'st-d1': '2026-12-17', 'st-d2': '2026-12-19' }]);
  // Back at ดราฟ 1 from ดราฟ 2: that one was sent, on the 17th.
  const { run: again, saved: kept2 } = fixture(drafts, [job({ parts: [first(second)] })]);
  await again('propose_edit_job', { job_id: 'job-1', piece_changes: [{ piece: 'คลิป 1', status: 'ดราฟ 1' }] });
  const back = first(kept2.at(-1)!);
  assert.deepEqual([back.stage, back.sent, back.sentDate], ['st-d1', true, '2026-12-17']);
  assert.ok(kept2.at(-1)!.changes.some(row => /ส่งแล้ว 17 ธ\.ค\./.test(String(row.value))), JSON.stringify(kept2.at(-1)!.changes));
});

test('a paid job เลขา sets back to a status of the work is in progress again; one said to be delivered, or on its way, stays delivered', async () => {
  const paid = { isPosted: true, received: 50000, pending: 0, status: 'done', paymentStatus: 'paid', payDate: '2026-12-10', postDate: '2026-12-08' } as Partial<Job>;
  const { run, saved } = fixture({ workStages: [{ id: 'st-old', label: 'พาชม', tone: 3 }, { id: 'st-ship', label: 'กำลังจัดส่ง', tone: 7 }] }, [job(paid)]);
  assert.equal(result(await run('propose_edit_job', { job_id: 'job-1', work_status: 'พาชม' })).ok, true);
  const back = saved.at(-1)!.record as unknown as Job;
  assert.deepEqual([back.workStage, back.isPosted, back.workStageSent, back.received, back.pending, back.postDate, back.sentBefore], ['st-old', false, false, 50000, 0, '2026-12-08', '2026-12-08']);
  for (const args of [{ work_status: 'กำลังจัดส่ง' }, { work_status: 'พาชม', delivered: true }]) {
    assert.equal(result(await run('propose_edit_job', { job_id: 'job-1', ...args })).ok, true);
    assert.equal((saved.at(-1)!.record as unknown as Job).isPosted, true);
  }
});
