import assert from 'node:assert/strict';
import test from 'node:test';
import { detectProblem, stuckProblem, withProblem, cardsLine } from '../backend/src/ai/problems.ts';
import { buildProblemItems, pruneProblemWords, readProblem, type ProblemSources } from '../backend/src/services/assistantProblems.ts';
import { problemDigest, problemReportText, summarizeProblems, PROBLEM_KINDS, type ProblemItem } from '../shared/assistantProblems.ts';
import type { AssistantCard } from '../backend/src/ai/types.ts';

// ปัญหาเลขา (owner, 2026-12-14: "แจ้งเตือนว่าวันนี้พิมพ์แล้วติดปัญหา ไม่เข้าใจ ไม่ได้การ์ด ไม่ได้ตามที่สั่ง ไม่ได้ดั่งใจ"). Rules
// only; every name and number here is made up.

const confirm = (status: 'pending' | 'applied'): AssistantCard => ({ kind: 'confirm', id: `c-${status}`, title: 'บันทึกรายจ่าย', changes: [], status } as AssistantCard);
const routed = (intent: string, extra: Record<string, unknown> = {}) => ({ intent, tier: 'light', outcome: 'answer', tool_calls: [], ...extra }) as never;

test('a saved record, a question back or a how-to answer is not a problem', () => {
  assert.equal(detectProblem({ text: 'ค่ากาแฟ 50', reply: { text: 'บันทึกรายจ่ายค่ากาแฟ 50 บาทให้แล้วครับ', cards: [confirm('applied')] }, routing: routed('create') }), null);
  assert.equal(detectProblem({ text: 'บันทึกค่าข้าว 60', reply: { text: 'ค่าข้าวนี้ของวันไหนครับ' }, routing: routed('create') }), null);
  assert.equal(detectProblem({ text: 'บันทึกรายจ่ายยังไง', reply: { text: 'กดปุ่มเพิ่มที่หน้ารายจ่าย แล้วกรอกยอดได้เลย' }, routing: routed('create') }), null);
  assert.equal(detectProblem({ text: 'งานสตูดิโอบีบันทึกหรือยัง', reply: { text: 'งานนี้บันทึกไว้เรียบร้อยแล้วครับ' }, routing: routed('read') }), null);
  // A memory is kept without a card.
  assert.equal(detectProblem({ text: 'จำไว้ว่าให้เรียกว่าพี่บี', reply: { text: 'จำไว้ให้แล้วครับ' }, routing: routed('memory', { tool_calls: ['remember'] }) }), null);
  // "If anything is unclear, ask" is an offer, not a failure to understand.
  assert.equal(detectProblem({ text: 'อธิบายภาษีหัก ณ ที่จ่าย', reply: { text: 'ภาษีหัก ณ ที่จ่ายคือ... หากยังไม่เข้าใจตรงไหน ถามเพิ่มได้เลยครับ' }, routing: routed('feature_help') }), null);
  // A plan's limit is a fair answer.
  assert.equal(detectProblem({ text: 'ออกใบเสนอราคาให้ลูกค้าเอ', reply: { text: 'แพ็กเกจนี้ยังทำไม่ได้ครับ', cards: [{ kind: 'upgrade', what: 'bills', tiers: ['pro'] } as AssistantCard] }, routing: routed('document') }), null);
});

test('said it was done, and nothing was', () => {
  const none = detectProblem({ text: 'ตั้งเตือนพรุ่งนี้ 9 โมงส่งงานเอ', reply: { text: 'ตั้งเตือนให้แล้วครับ' }, routing: routed('update') });
  assert.equal(none?.kind, 'claimed');
  // A card still waiting, and the words do not point to it.
  assert.equal(detectProblem({ text: 'ตั้งเตือนพรุ่งนี้ส่งงานเอ', reply: { text: 'ตั้งเตือนให้เรียบร้อยครับ', cards: [confirm('pending')] }, routing: routed('update') })?.kind, 'claimed');
  // The words point to the card: fine.
  assert.equal(detectProblem({ text: 'ตั้งเตือนพรุ่งนี้ส่งงานเอ', reply: { text: 'เตรียมการ์ดตั้งเตือนให้แล้ว กดยืนยันได้เลยครับ', cards: [confirm('pending')] }, routing: routed('update') }), null);
  // A direct answer by rules is not judged this way.
  assert.equal(detectProblem({ text: 'บันทึกทั้งหมด', reply: { text: 'บันทึกให้แล้วครับ' }, routing: routed('create', { tier: 'direct', outcome: 'direct' }) }), null);
});

test('asked to change something and got no card', () => {
  const problem = detectProblem({ text: 'บันทึกค่าข้าว 60', reply: { text: 'ได้ครับ' }, routing: routed('create') });
  assert.equal(problem?.kind, 'no_card');
  assert.equal(problem?.said, 'บันทึกค่าข้าว 60');
  assert.equal(problem?.reply, 'ได้ครับ');
  // A polite request is still a request; a question about what is there is not.
  assert.equal(detectProblem({ text: 'บันทึกค่าข้าว 60 ให้หน่อยได้ไหม', reply: { text: 'ได้เลยครับ' }, routing: routed('create') })?.kind, 'no_card');
  assert.equal(detectProblem({ text: 'มีงานค้างไหม', reply: { text: 'ไม่มีงานค้างครับ' }, routing: routed('read') }), null);
});

test('เลขา did not understand, could not do it, or failed', () => {
  assert.equal(detectProblem({ text: 'ทำอันนั้นให้หน่อย', reply: { text: 'ขอโทษครับ ไม่เข้าใจคำถาม ช่วยพิมพ์ใหม่อีกครั้งได้ไหมครับ' }, routing: routed('chat') })?.kind, 'not_understood');
  assert.equal(detectProblem({ text: 'ส่งอีเมลหาลูกค้าให้หน่อย', reply: { text: 'ตอนนี้เลขายังทำให้ไม่ได้ครับ' }, routing: routed('external') })?.kind, 'cant');
  const failed = detectProblem({ text: 'ลบงานเอ', reply: { text: 'ลบไม่สำเร็จ ลองใหม่อีกครั้งครับ' }, routing: routed('delete') });
  assert.equal(failed?.kind, 'failed');
});

test('the person says the answer was wrong; a fair "no" to a question is not', () => {
  const history = [{ role: 'user' as const, text: 'ค่าข้าว 60' }, { role: 'assistant' as const, text: 'บันทึกค่าข้าว 60 บาท หมวดอาหารให้แล้วครับ' }];
  const wrong = detectProblem({ text: 'ไม่ใช่ ค่ากาแฟ', history, reply: { text: 'แก้เป็นค่ากาแฟให้แล้วครับ', cards: [confirm('applied')] }, routing: routed('update') });
  assert.equal(wrong?.kind, 'wrong');
  assert.deepEqual(wrong?.before, { said: 'ค่าข้าว 60', reply: 'บันทึกค่าข้าว 60 บาท หมวดอาหารให้แล้วครับ' });
  const asked = [{ role: 'user' as const, text: 'งานใหม่ 5,000' }, { role: 'assistant' as const, text: 'งานนี้เป็นของลูกค้าเดิมใช่ไหมครับ' }];
  assert.equal(detectProblem({ text: 'ไม่ใช่', history: asked, reply: { text: 'รับทราบครับ ลูกค้าชื่ออะไรครับ' }, routing: routed('create') }), null);
  assert.equal(detectProblem({ text: 'ก็บอกว่าลูกค้าใหม่', history: asked, reply: { text: 'ลูกค้าชื่ออะไรครับ' }, routing: routed('create') })?.kind, 'wrong');
});

test('frustration with เลขา, not with a client', () => {
  const history = [{ role: 'user' as const, text: 'บันทึกค่าเช่า 3000' }, { role: 'assistant' as const, text: 'ได้ครับ' }];
  const unhappy = detectProblem({ text: 'งงมาก ทำไมไม่บันทึก', history, reply: { text: 'ขออภัยครับ เตรียมการ์ดให้แล้ว กดยืนยันได้เลย', cards: [confirm('pending')] }, routing: routed('create') });
  assert.equal(unhappy?.kind, 'wrong');
  assert.deepEqual(unhappy?.also, ['unhappy']);
  assert.equal(detectProblem({ text: 'ลูกค้าจ่ายช้ามาก ทำไงดี', reply: { text: 'ลองส่งข้อความเตือนลูกค้าอย่างสุภาพครับ' }, routing: routed('chat') }), null);
  assert.equal(detectProblem({ text: '???', history, reply: { text: 'ขอโทษครับ' }, routing: routed('chat') })?.kind, 'unhappy');
});

test('the words kept are masked and short', () => {
  const problem = detectProblem({ text: 'บันทึกค่าจ้าง ส่งใบไปที่ test.person@example.com เบอร์ 081-234-5678', reply: { text: 'ได้ครับ' }, routing: routed('create') });
  assert.ok(problem);
  assert.doesNotMatch(problem.said ?? '', /example\.com|5678/);
  assert.match(problem.said ?? '', /\[อีเมล\]/);
  const long = detectProblem({ text: `บันทึก${'ก'.repeat(500)}`, reply: { text: 'ได้ครับ' }, routing: routed('create') });
  assert.ok((long?.said ?? '').length <= 200);
});

test('no answer is kept with its code only; the record stays inside the column', () => {
  const stuck = stuckProblem('ค่ากาแฟ 50', 0, 'provider timeout!');
  assert.deepEqual(stuck, { kind: 'stuck', said: 'ค่ากาแฟ 50', code: 'providertimeout' });
  const big = { calls: 'x'.repeat(6800) };
  const fitted = withProblem(big, { kind: 'no_card', said: 'ก'.repeat(200), reply: 'ข'.repeat(240), before: { said: 'ค'.repeat(160), reply: 'ง'.repeat(160) } });
  assert.ok(JSON.stringify(fitted).length <= 7000);
  assert.equal(fitted.problem?.kind, 'no_card');
  assert.equal(withProblem({ a: 1 }, null).problem, undefined);
});

test('cards in a few words', () => {
  assert.equal(cardsLine([confirm('pending'), confirm('pending'), confirm('applied'), { kind: 'questions', id: 'q', questions: [] } as AssistantCard]), 'รอยืนยัน 2 · บันทึกแล้ว 1 · questions');
});

const NOW = new Date('2026-12-14T13:10:00Z');
const source = (patch: Partial<ProblemSources>): ProblemSources => ({ answers: [], reserved: [], events: [], activity: [], lineAccounts: new Map(), people: new Map(), answered: 100, ...patch });

test('one incident is counted once, with who sent it', () => {
  const items = buildProblemItems(source({
    events: [{ key: '01JFAKEEVENT0000000000000A', lease_until: '2026-12-14T07:01:30Z' }],
    activity: [{ key: 'la:2026-12-14:text:aaaaaaaaaaaaaaaaaaaaaaaa:01JFAKEEVENT0000000000000A' }],
    lineAccounts: new Map([['aaaaaaaaaaaaaaaaaaaaaaaa', 'user-1']]),
    // The same message's request, still reserved.
    reserved: [{ request_id: 'r-1', user_id: 'user-1', created_at: '2026-12-14T07:00:20Z' }, { request_id: 'r-2', user_id: 'user-2', created_at: '2026-12-14T09:00:00Z' }],
    people: new Map([['user-1', { name: 'คุณทดสอบ', publicId: 'KR-TEST1' }]]),
  }), NOW);
  assert.equal(items.length, 2);
  const line = items.find(item => item.channel === 'line')!;
  assert.equal(line.userId, 'user-1');
  assert.equal(line.sent, 'text');
  assert.equal(line.person?.publicId, 'KR-TEST1');
  assert.equal(items.find(item => item.id === 'r-2')?.source, 'unfinished');
  // Not a LINE event id: a picture set's or a menu's claim.
  assert.equal(buildProblemItems(source({ events: [{ key: 'menus:2026-12-14', lease_until: '2026-12-14T07:01:30Z' }] }), NOW).length, 0);
});

test('an answer that recorded its own failure hides its LINE event', () => {
  const items = buildProblemItems(source({
    answers: [{ request_id: 'r-9', user_id: 'user-1', created_at: '2026-12-14T07:00:10Z', prompt_version: 'secretary-v70', problem: { kind: 'stuck', said: 'ค่ากาแฟ 50', code: 'ai_provider' }, channel: 'line', intent: null, outcome: 'error' }],
    events: [{ key: '01JFAKEEVENT0000000000000B', lease_until: '2026-12-14T07:01:30Z' }],
    activity: [{ key: 'la:2026-12-14:text:bbbbbbbbbbbbbbbbbbbbbbbb:01JFAKEEVENT0000000000000B' }],
    lineAccounts: new Map([['bbbbbbbbbbbbbbbbbbbbbbbb', 'user-1']]),
  }), NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].said, 'ค่ากาแฟ 50');
});

test('words past 30 days are never shown, and a bad record is skipped', () => {
  const items = buildProblemItems(source({
    answers: [
      { request_id: 'old', user_id: 'u', created_at: '2026-11-01T00:00:00Z', prompt_version: null, problem: { kind: 'wrong', said: 'ไม่ใช่', reply: 'ครับ' }, channel: 'app', intent: 'update', outcome: 'answer' },
      { request_id: 'bad', user_id: 'u', created_at: '2026-12-14T00:00:00Z', prompt_version: null, problem: { kind: 'nonsense' }, channel: 'app', intent: null, outcome: null },
    ],
  }), NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].said, null);
  assert.equal(items[0].kind, 'wrong');
  assert.equal(readProblem('x'), null);
  assert.deepEqual(readProblem({ kind: 'cant', also: ['x', 'unhappy'], files: 2.7 }), { kind: 'cant', also: ['unhappy'], files: 2 });
});

const item = (patch: Partial<ProblemItem>): ProblemItem => ({
  id: 'i', at: '2026-12-14T07:32:00Z', kind: 'no_card', also: [], channel: 'line', source: 'answer', userId: 'user-1',
  person: { name: 'คุณทดสอบ', publicId: 'KR-TEST1' }, said: 'บันทึกค่าข้าว 60', reply: 'ได้ครับ', before: null, cards: null, files: 0, code: null,
  intent: 'create', outcome: 'answer', version: 'secretary-v70', sent: null, ...patch,
});

test('the owner\'s LINE message and the copied report', () => {
  const report = summarizeProblems([item({}), item({ id: 'j', kind: 'stuck', source: 'unfinished', said: null, reply: null, sent: 'image', userId: 'user-2' })],
    { days: 1, from: '2026-12-13T13:10:00Z', to: '2026-12-14T13:10:00Z', answers: 120 });
  assert.equal(report.total, 2);
  assert.equal(report.people, 2);
  assert.equal(report.counts.stuck, 1);
  assert.equal(Object.keys(report.counts).length, PROBLEM_KINDS.length);
  const digest = problemDigest(report, 'https://krarok.example');
  assert.match(digest, /เลขาติดปัญหา 2 ครั้งใน 24 ชั่วโมงที่ผ่านมา \(จาก 120 ข้อความ · 2 บัญชี\)/);
  assert.match(digest, /สั่งแล้วไม่ได้การ์ด · LINE 14:32 “บันทึกค่าข้าว 60”/);
  assert.match(digest, /รูปที่ไม่ได้คำตอบ/);
  assert.match(digest, /https:\/\/krarok\.example\/adminDashboard\?view=problems$/);
  const copied = problemReportText(report);
  assert.match(copied, /ผู้ใช้: บันทึกค่าข้าว 60/);
  assert.match(copied, /intent=create/);
  // No names or account ids in what is copied out.
  assert.doesNotMatch(copied, /คุณทดสอบ|KR-TEST1|user-1/);
});

test('after 30 days the words go and the kind stays, also when only เลขา\'s reply was kept', async () => {
  const filters: string[] = [];
  const updates: { routing: Record<string, unknown>; id: string }[] = [];
  const rows = [
    { request_id: 'r-1', user_id: 'u-1', routing: { tier: 'light', problem: { kind: 'wrong', also: ['unhappy'], said: 'ไม่ใช่ ค่ากาแฟ', reply: 'ครับ', before: { said: 'ค่าข้าว 60' } } } },
    { request_id: 'r-2', user_id: 'u-2', routing: { tier: 'light', problem: { kind: 'not_understood', reply: 'ขอโทษครับ ไม่เข้าใจไฟล์นี้', files: 1 } } },
  ];
  const builder = (table: string) => {
    let update: Record<string, unknown> | null = null;
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'lt', 'not', 'is', 'order', 'limit', 'eq']) {
      chain[name] = (...args: unknown[]) => {
        if (name === 'eq' && update && args[0] === 'request_id') updates.push({ routing: update.routing as Record<string, unknown>, id: String(args[1]) });
        else if (name !== 'eq') filters.push(`${table} ${name} ${args.map(arg => JSON.stringify(arg)).join(' ')}`);
        return chain;
      };
    }
    chain.update = (value: Record<string, unknown>) => { update = value; return chain; };
    chain.then = (resolve: (value: unknown) => void) => resolve(update ? { error: null } : { data: rows, error: null });
    return chain;
  };
  const result = await pruneProblemWords({ from: builder } as never, NOW);
  assert.deepEqual(result, { cleared: 2, more: false });
  assert.ok(filters.some(line => line === 'cashflow_ai_usage not "routing->problem" "is" null'));
  assert.ok(filters.some(line => line === 'cashflow_ai_usage is "routing->problem->>cleared" null'));
  assert.deepEqual(updates.map(item => [item.id, item.routing.problem]), [
    ['r-1', { kind: 'wrong', also: ['unhappy'], cleared: true }],
    ['r-2', { kind: 'not_understood', cleared: true }],
  ]);
  // The rest of the routing record is kept as it was.
  assert.equal(updates[0].routing.tier, 'light');
});
