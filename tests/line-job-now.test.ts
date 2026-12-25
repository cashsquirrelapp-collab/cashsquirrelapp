import assert from 'node:assert/strict';
import test from 'node:test';
import { boardMessages } from '../backend/src/ai/lineBoardCard.ts';
import { savedMoneyMessage } from '../backend/src/ai/lineBridge.ts';
import type { Proposal } from '../backend/src/ai/proposals.ts';
import { createToolbox, type ToolContext } from '../backend/src/ai/tools.ts';
import { buildJobSavedMessage, type UserRow } from '../backend/src/services/lineAssistant.ts';
import { jobFields, jobNow, PAID_COLOR, pieceNow, SENT_COLOR, TONE_COLORS } from '../backend/src/services/lineJobNow.ts';
import { OTHER_INCOME_TYPE } from '../shared/jobTypes.ts';
import type { Job, JobPart } from '../shared/types.ts';

// Owner, 2026-12-24, on two LINE cards that said only the job's name and what had changed: "ช่องของสถานะมันไม่เห็นคล้ายๆบนคอม ... 1 ชื่องาน 2 สถานะ
// 3 วันกำหนดส่ง 4 จำนวนเงิน รับเงินหรือยัง ... กูอยากให้มันเห็นแบบนี้ด้วย จะได้รู้ว่ามันอยู่ดราฟต์ 1". Everything below is made up.
const TODAY = '2026-12-24', NOW = new Date('2026-12-24T03:00:00Z');
const settings = { workStages: [{ id: 'd1', label: 'Draft1', tone: 3 }, { id: 'd2', label: 'Draft2', tone: 7 }] };
const parts = (patch: Record<number, object> = {}, count = 12) => Array.from({ length: count }, (_, index) => ({ id: `p-${index + 1}`, name: `คลิป ${index + 1}`, ...(patch[index + 1] ?? {}) })) as JobPart[];
const job = (patch: Partial<Job> = {}) => ({ id: 'lot', name: 'เหมาตัดต่อ 12 คลิป', client: 'ร้านตัวอย่าง', type: 'ยังไม่ระบุ', value: 10800, received: 0, pending: 10800, status: 'pending', paymentStatus: 'pending',
  creditTerm: 0, payDate: null, postDate: '2027-01-20', isPosted: false, note: '', whtRate: 0, ...patch }) as unknown as Job;
const said = (message: unknown) => [...JSON.stringify(message).matchAll(/"text":"((?:[^"\\]|\\.)*)"/g)].map(match => match[1]);
const flex = (message: unknown) => message as { altText: string; contents: unknown };
const size = (message: unknown) => Buffer.byteLength(JSON.stringify(flex(message).contents));
/** What stands at the right of a label. */
const beside = (message: unknown, label: string) => { const words = said(message); return words[words.indexOf(label) + 1]; };

test('the four of the computer\'s table: status, day, amount, and whether it was paid', () => {
  assert.deepEqual(jobNow(job({ workStage: 'd1' }), settings, TODAY), { status: { text: 'Draft1', color: TONE_COLORS[3] }, due: { text: '20 ม.ค.' }, amount: '฿10,800', paid: { text: 'ยังไม่รับเงิน' } });
  const due = (postDate: string, patch: Partial<Job> = {}) => jobNow(job({ postDate, ...patch }), settings, TODAY).due;
  assert.deepEqual([due('2026-12-21'), due('2026-12-24'), due('2026-12-25'), due('')],
    [{ text: '21 ธ.ค. · เลย 3 วัน', tone: 'late' }, { text: '24 ธ.ค. · วันนี้' }, { text: '25 ธ.ค. · พรุ่งนี้' }, { text: 'ยังไม่กำหนด', tone: 'none' }]);
  // Sent is never late, and money never makes it sent.
  assert.deepEqual(due('2026-12-17', { isPosted: true }), { text: 'ส่งแล้ว 17 ธ.ค.' });
  const partly = jobNow(job({ received: 2000, pending: 8800, status: 'partial', paymentStatus: 'partial' }), settings, TODAY);
  assert.deepEqual([partly.paid, partly.status], [{ text: 'รับแล้ว ฿2,000' }, { text: 'ยังไม่มีสถานะ', tone: 'none' }]);
  const paid = jobNow(job({ received: 10800, pending: 0, status: 'done', paymentStatus: 'paid', isPosted: true, postDate: '2026-12-17' }), settings, TODAY);
  assert.deepEqual([paid.status, paid.paid], [{ text: 'รับเงินแล้ว', color: PAID_COLOR }, { text: '✓ รับเงินครบ', tone: 'good' }]);
  assert.deepEqual(jobNow(job({ isPosted: true, postDate: '2026-12-17' }), settings, TODAY).status, { text: 'ส่งงานแล้ว', color: SENT_COLOR });
  // An account that has set no status of its own.
  assert.equal(jobNow(job(), {}, TODAY).status.text, 'กำลังทำ');
  // The little that is kept of a saved job says the same.
  const whole = job({ workStage: 'd2', parts: parts({ 1: { sent: true, note: 'ลับ' } }) });
  assert.deepEqual(jobNow(jobFields(whole as unknown as Record<string, unknown>), settings, TODAY), jobNow(whole, settings, TODAY));
  assert.ok(!JSON.stringify(jobFields(whole as unknown as Record<string, unknown>)).includes('ลับ'));
});

test('a งานย่อย stands by its own status, tick and day', () => {
  const [plain, sent, late, closed] = parts({ 2: { stage: 'd1', sent: true, stageSent: true, sentDate: '2026-12-17' }, 3: { stage: 'd2', date: '2026-12-23' }, 4: { stage: 'd2', sent: true, sentDate: '2026-12-18' } }, 4).map(part => pieceNow(part, settings, TODAY));
  // Without a status it says so (owner, 2026-12-25: "ทำให้กูไม่รู้ว่าคลิปนี้ระบุสถานะยัง"), in the account's own word for it.
  assert.deepEqual(plain, { name: 'คลิป 1', status: { text: 'ยังไม่มีสถานะ', tone: 'none' }, sent: 'ยังไม่ส่ง' });
  assert.equal(pieceNow(parts({}, 1)[0], { ...settings, stageNames: { none: 'รอคิว' } }, TODAY).status.text, 'รอคิว');
  assert.deepEqual([sent.status?.text, sent.sent, sent.due], ['Draft1', 'ส่งแล้ว 17 ธ.ค.', undefined]);
  assert.deepEqual([late.status?.text, late.sent, late.due], ['Draft2', 'ยังไม่ส่ง', { text: '23 ธ.ค. · เลย 1 วัน', tone: 'late' }]);
  // Ticked under Draft1 it is still at Draft1; put under ส่งงานแล้ว it is done.
  assert.deepEqual([closed.status?.text, closed.sent], ['ส่งงานแล้ว', 'ส่งแล้ว 18 ธ.ค.']);
});

function account(jobs: Job[]) {
  const user = { user_id: '22222222-2222-4222-8222-222222222222', goals: [], expenses: [], jobs, statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], notif_settings: {}, settings } as unknown as UserRow, saved: Proposal[] = [];
  const run = createToolbox({ user, heldFiles: [], proposals: { async save(item: Proposal) { saved.push(item); } }, memory: { async remember() {} }, now: NOW, channel: 'line', reminderTier: async () => 'pro' } as unknown as ToolContext);
  return { user, saved, card: async (name: string, args: Record<string, unknown>) => { const { card, result } = await run({ id: 'call', name, args }); assert.ok(card?.kind === 'confirm', JSON.stringify(result)); return card; } };
}

test('a clip moved to Draft2: its status in its colour, then how the whole job stands', async () => {
  const { card } = account([job({ workStage: 'd1', parts: parts({ 8: { stage: 'd1', sent: true, stageSent: true, sentDate: '2026-12-20' } }) })]);
  const [message] = boardMessages([(await card('propose_edit_job', { job_id: 'lot', piece_changes: [{ piece: '8', status: 'Draft2' }] })).board!]), words = said(message);
  assert.deepEqual(words.slice(words.indexOf('คลิป 8'), words.indexOf('คลิป 8') + 5), ['คลิป 8', 'สถานะ', 'Draft2', 'การส่งงาน', 'ยังไม่ส่ง']);
  assert.ok(JSON.stringify(message).includes(TONE_COLORS[7][0]) && !words.some(word => word.includes('สถานะ Draft2')), 'the status is a colour, not a sentence');
  assert.deepEqual(['สถานะของงาน', 'กำหนดส่ง', 'จำนวนเงิน', 'การรับเงิน'].map(label => beside(message, label)), ['Draft1', '20 ม.ค.', '฿10,800', 'ยังไม่รับเงิน']);
  assert.match(flex(message).altText, /เหมาตัดต่อ 12 คลิป · คลิป 8 Draft2/);
});

test('a brief alone still says which draft the clip is at; a whole job moved has its one status', async () => {
  const { card } = account([job({ parts: parts({ 8: { stage: 'd1' } }) }), job({ id: 'one', name: 'ถ่ายรูปสินค้า', received: 2000, pending: 8800, status: 'partial', paymentStatus: 'partial', postDate: '2026-12-21' })]);
  const [brief] = boardMessages([(await card('propose_edit_job', { job_id: 'lot', piece_changes: [{ piece: '8', add_to_brief: 'โทนอบอุ่น' }] })).board!]);
  assert.ok(said(brief).includes('Draft1') && said(brief).includes('บรีฟ โทนอบอุ่น'));
  const moved = await card('propose_edit_job', { job_id: 'one', work_status: 'Draft2' }), [one] = boardMessages([moved.board!]);
  assert.deepEqual(['สถานะ', 'กำหนดส่ง', 'จำนวนเงิน', 'การรับเงิน'].map(label => beside(one, label)), ['Draft2', '21 ธ.ค. · เลย 3 วัน', '฿10,800', 'รับแล้ว ฿2,000']);
  assert.equal(said(one).filter(word => word === 'Draft2').length, 1);
});

test('clips that change alike are one line with one status; clips left at different ones say it in words', async () => {
  const { card } = account([job({ parts: parts({ 1: { stage: 'd1' }, 2: { stage: 'd2' } }) })]);
  const lines = async (change: object) => { const { board } = await card('propose_edit_job', { job_id: 'lot', piece_changes: [change] }); return { board: board!, words: said(boardMessages([board!])) }; };
  const alike = await lines({ piece: '3-5', status: 'Draft2', delivered: true });
  assert.deepEqual([alike.words.includes('คลิป 3, คลิป 4, คลิป 5'), alike.words.filter(word => word === 'Draft2').length, alike.words.includes('✓ ส่งแล้ว 24 ธ.ค.')], [true, 1, true], JSON.stringify(alike.words));
  const apart = await lines({ piece: '1-2', add_to_brief: 'ใช้เพลงเดียวกัน' });
  assert.deepEqual(apart.board.move!.touched!.map(piece => [piece.name, piece.now]), [['คลิป 1, คลิป 2', undefined]], 'never one clip\'s status said of another');
  assert.ok(apart.words.includes('บรีฟ ใช้เพลงเดียวกัน') && apart.words.includes('สถานะของแต่ละชิ้นไม่เหมือนกัน'));
  assert.ok(!JSON.stringify(boardMessages([apart.board])).includes('piece:ask'), 'the buttons are for one piece');
});

test('several jobs: a short row each, always under what LINE takes', async () => {
  const link = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/view';
  const { card } = account(Array.from({ length: 12 }, (_, index) => job({ id: `job-${index}`, name: `งานที่ ${index + 1} ชื่อยาวพอสมควรสำหรับการทดสอบ`, parts: parts() })));
  const boards = [];
  for (let index = 0; index < 12; index += 1) boards.push((await card('propose_edit_job', { job_id: `job-${index}`, work_status: 'Draft2', piece_changes: Array.from({ length: 12 }, (_, piece) => ({ piece: String(piece + 1), add_to_brief: `${'คำบรีฟ '.repeat(20)}${piece} ${link}` })) })).board!);
  const [message] = boardMessages(boards), words = said(message);
  assert.ok(size(message) <= 28_000, String(size(message)));
  assert.ok(words.includes('Draft2') && words.includes('ส่ง 20 ม.ค.') && words.includes('฿10,800') && words.some(word => /^และอีก \d+ งาน$/.test(word)));
  const [single] = boardMessages(boards.slice(0, 1));
  assert.ok(size(single) <= 28_000, 'one job with twelve long briefs');
  assert.equal(beside(single, 'จำนวนเงิน'), '฿10,800', 'the four are never what is left out');
});

test('a new job says the four too, from เลขา and typed; other income has no status', async () => {
  const { card, user } = account([]);
  const made = await card('propose_add_job', { name: 'ตัดต่อคลิปเปิดร้าน', client: 'ร้านตัวอย่าง', value: 6000, delivered: false, delivery_date: '2027-01-08', payment_status: 'unpaid', credit_term_days: 30, work_status: 'Draft1' });
  const message = savedMoneyMessage([{ ...made, saved: { kind: 'add_job', name: 'ตัดต่อคลิปเปิดร้าน', client: 'ร้านตัวอย่าง' } }], user as never);
  assert.deepEqual(['สถานะ', 'กำหนดส่ง', 'การรับเงิน'].map(label => beside(message, label)), ['Draft1', '8 ม.ค.', 'ยังไม่รับเงิน']);
  assert.ok(said(message).includes('฿6,000') && JSON.stringify(message).includes(TONE_COLORS[3][0]));
  const typed = (patch: object) => buildJobSavedMessage({ id: 'j', name: 'งาน', client: 'ลูกค้า', value: 4500, received: 0, pending: 4500, status: 'pending', isPosted: false, postDate: '2027-01-08', ...patch }, 0, null, settings as never);
  assert.deepEqual(['สถานะ', 'กำหนดส่ง', 'การรับเงิน'].map(label => beside(typed({}), label)), ['ยังไม่มีสถานะ', '8 ม.ค.', 'ยังไม่รับเงิน']);
  // A deposit on work still to do: the price stays the price.
  const deposit = said(typed({ status: 'partial', received: 1500, pending: 3000 }));
  assert.ok(deposit.includes('฿4,500') && deposit.includes('รับแล้ว ฿1,500'), JSON.stringify(deposit));
  const gift = said(typed({ type: OTHER_INCOME_TYPE, status: 'done', received: 4500, pending: 0, isPosted: true }));
  assert.ok(!gift.includes('กำหนดส่ง') && !gift.includes('สถานะ'), JSON.stringify(gift));
});
