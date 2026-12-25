import assert from 'node:assert/strict';
import test from 'node:test';
import { boardMessages } from '../backend/src/ai/lineBoardCard.ts';
import type { Proposal } from '../backend/src/ai/proposals.ts';
import { createToolbox, type ToolContext } from '../backend/src/ai/tools.ts';
import { lineEventCommand } from '../backend/src/handlers/line-webhook.js';
import { handleAssistantMessage } from '../backend/src/services/lineAssistant.ts';
import { decodePieceAction, encodePieceAction, handlePieceAction } from '../backend/src/services/linePieceActions.ts';
import type { Job, JobPart } from '../shared/types.ts';

// Owner, 2026-12-25, of the card of a clip that only got its brief: "มันไม่บอกสถานะเลย มันเลยทำให้กูไม่รู้ว่าคลิปนี้ระบุสถานะยัง ส่งงานยัง ... บางคนเขาไม่รู้นะว่ามันมีอะไร
// แบบนี้ ถ้าอยากรู้ต้องเข้าไปดูในแอปเองอีก". The card says both, and sets both. Everything below is made up.
const TODAY = '2026-12-25', NOW = new Date('2026-12-25T03:00:00Z'), LINK = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/view';
const settings = { workStages: [{ id: 'd1', label: 'ดราฟต์ 1', tone: 3 }, { id: 'd2', label: 'ดราฟต์ 2', tone: 7 }] };
const parts = (patch: Record<number, Partial<JobPart>> = {}) => Array.from({ length: 12 }, (_, index) => ({ id: `p-${index + 1}`, name: `คลิป ${index + 1}`, ...(patch[index + 1] ?? {}) })) as JobPart[];
const lot = (patch: Partial<Job> = {}) => ({ id: 'lot', name: 'ตัดต่อ 12 คลิป', client: 'ร้านตัวอย่าง', type: 'ยังไม่ระบุ', value: 10800, received: 10800, pending: 0, status: 'done', paymentStatus: 'paid', creditTerm: 0, payDate: '2026-12-20',
  postDate: '', isPosted: false, workStage: 'd2', note: '', whtRate: 0, parts: parts(), ...patch }) as unknown as Job;
const said = (message: unknown) => [...JSON.stringify(message).matchAll(/"text":"((?:[^"\\]|\\.)*)"/g)].map(match => match[1]);
const beside = (message: unknown, label: string) => { const words = said(message); return words[words.indexOf(label) + 1]; };
type Press = { label: string; data: string; displayText: string };
const presses = (message: unknown) => [...JSON.stringify(message).matchAll(/\{"type":"postback"[^}]*\}/g)].map(match => JSON.parse(match[0]) as Press);

async function changed(job: Job, args: Record<string, unknown>, own: object = settings) {
  const user = { user_id: '22222222-2222-4222-8222-222222222222', goals: [], expenses: [], jobs: [job], statuses: [], notif_settings: {}, settings: own };
  const run = createToolbox({ user, heldFiles: [], proposals: { async save(_item: Proposal) {} }, memory: { async remember() {} }, now: NOW, channel: 'line', reminderTier: async () => 'pro' } as unknown as ToolContext);
  const { card, result } = await run({ id: 'call', name: 'propose_edit_job', args: { job_id: 'lot', ...args } });
  assert.ok(card?.kind === 'confirm' && card.board, JSON.stringify(result));
  return boardMessages([card.board])[0];
}
/** One job in memory, saved as the account's is: a save on an old version is refused. */
function store(job: Job, own: object = settings) {
  const kept = { job, version: 1, saves: 0, race: 0 };
  const deps = { today: () => TODAY, now: () => NOW, loadJob: async (_user: string, id: string) => (id === kept.job.id ? { data: structuredClone(kept.job), version: kept.version } : null),
    saveJob: async (_user: string, _id: string, version: number, data: Job) => { if (kept.race > 0) { kept.race -= 1; kept.version += 1; } if (version !== kept.version) return false; kept.job = data; kept.version += 1; kept.saves += 1; return true; } };
  const press = (data: string) => handlePieceAction({ user_id: 'u1', settings: own }, decodePieceAction(data)!, deps as never);
  return { kept, press, piece: (at: number) => kept.job.parts![at - 1] };
}

test('a clip given only a brief: its own status and sending are said, and are never taken for the whole job\'s', async () => {
  const card = await changed(lot(), { piece_changes: [{ piece: '9', add_to_brief: `สัมภาษณ์ช่างภาพ ${LINK}` }] }), words = said(card);
  assert.deepEqual(words.slice(words.indexOf('คลิป 9'), words.indexOf('คลิป 9') + 5), ['คลิป 9', 'สถานะ', 'ยังไม่มีสถานะ', 'การส่งงาน', 'ยังไม่ส่ง']);
  assert.equal(beside(card, 'สถานะของงาน'), 'ดราฟต์ 2');
  assert.ok(words.includes('สัมภาษณ์ช่างภาพ'));
  assert.deepEqual(presses(card).map(press => [press.label, press.data, press.displayText]), [['ตั้งสถานะ', 'piece:ask:lot:p-9', 'ตั้งสถานะ คลิป 9'], ['ส่งแล้ว', 'piece:sent:lot:p-9', 'คลิป 9 ส่งแล้ว']]);
});

test('with a status and a tick the card says them, and offers only what is left to do', async () => {
  const card = await changed(lot({ parts: parts({ 9: { stage: 'd1', sent: true, stageSent: true, sentDate: '2026-12-24', sentAt: { d1: '2026-12-24' } } }) }), { piece_changes: [{ piece: '9', add_to_brief: 'โทนอบอุ่น' }] });
  assert.deepEqual([beside(card, 'สถานะ'), beside(card, 'การส่งงาน')], ['ดราฟต์ 1', '✓ ส่งแล้ว 24 ธ.ค.']);
  assert.deepEqual(presses(card).map(press => press.label), ['เปลี่ยนสถานะ']);
});

test('a clip just added says how it stands too; several are said once, without a day that is not theirs all', async () => {
  const one = await changed(lot(), { pieces: [{ name: 'คลิป 13' }] });
  assert.deepEqual([beside(one, 'สถานะ'), beside(one, 'การส่งงาน'), beside(one, 'สถานะของงาน')], ['ยังไม่มีสถานะ', 'ยังไม่ส่ง', 'ดราฟต์ 2']);
  assert.ok(said(one).includes('คลิป 13') && said(one).includes('เพิ่มใหม่ในงานนี้') && presses(one).length === 2);
  const several = await changed(lot(), { pieces: [{ name: 'รีล', count: 3, first_date: '2027-01-05', every_days: 2 }] });
  assert.ok(said(several).includes('รีล 1, รีล 2, รีล 3') && beside(several, 'สถานะ') === 'ยังไม่มีสถานะ' && presses(several).length === 0);
  assert.ok(!said(several).some(word => word.includes('5 ม.ค.')));
  // Added and given a status in one breath: the line about it is the one with the status.
  const both = said(await changed(lot(), { pieces: [{ name: 'คลิป 13' }], piece_changes: [{ piece: 'คลิป 13', status: 'ดราฟต์ 1' }] }));
  assert.ok(both.includes('ดราฟต์ 1') && !both.includes('ยังไม่มีสถานะ'), JSON.stringify(both));
});

test('ตั้งสถานะ asks with the account\'s own words; one tap sets it, on that clip alone', async () => {
  const { kept, press, piece } = store(lot()), before = structuredClone(kept.job);
  const ask = await press('piece:ask:lot:p-9') as { type: string; text: string; quickReply: { items: { action: Press }[] } };
  assert.equal(ask.type, 'text');
  assert.deepEqual(ask.quickReply.items.map(item => [item.action.label, item.action.data]), [['ดราฟต์ 1', 'piece:set:lot:p-9:d1'], ['ดราฟต์ 2', 'piece:set:lot:p-9:d2'], ['ส่งงานแล้ว', 'piece:set:lot:p-9:sent']]);
  assert.match(ask.text, /คลิป 9 สถานะ ดราฟต์ 1/);
  assert.equal(kept.saves, 0, 'asking changes nothing');
  const card = await press('piece:set:lot:p-9:d1');
  assert.deepEqual([beside(card, 'สถานะ'), beside(card, 'การส่งงาน'), piece(9).stage, kept.saves], ['ดราฟต์ 1', 'ยังไม่ส่ง', 'd1', 1]);
  assert.deepEqual({ ...kept.job, parts: undefined }, { ...before, parts: undefined }, 'the job and its money stay');
  assert.deepEqual(kept.job.parts!.filter(part => part.id !== 'p-9'), before.parts!.filter(part => part.id !== 'p-9'));
  // Asked again, the status it is at is not offered; pressed twice, nothing is saved again.
  assert.deepEqual((await press('piece:ask:lot:p-9') as typeof ask).quickReply.items.map(item => item.action.label), ['ดราฟต์ 2', 'ส่งงานแล้ว']);
  await press('piece:set:lot:p-9:d1');
  assert.equal(kept.saves, 1);
});

test('ส่งแล้ว ticks the status it is at; another status has its own tick, as on the board', async () => {
  const { kept, press, piece } = store(lot({ parts: parts({ 9: { stage: 'd1' } }) }));
  assert.equal(beside(await press('piece:sent:lot:p-9'), 'การส่งงาน'), '✓ ส่งแล้ว 25 ธ.ค.');
  assert.deepEqual([piece(9).stage, piece(9).sent, piece(9).sentDate, piece(9).sentAt], ['d1', true, TODAY, { d1: TODAY }]);
  await press('piece:sent:lot:p-9');
  assert.deepEqual([piece(9).sent, kept.saves], [true, 1], 'a second press never takes the tick back');
  assert.equal(beside(await press('piece:set:lot:p-9:d2'), 'การส่งงาน'), 'ยังไม่ส่ง');
  assert.equal(beside(await press('piece:set:lot:p-9:d1'), 'การส่งงาน'), '✓ ส่งแล้ว 25 ธ.ค.');
  assert.equal(kept.job.isPosted, false, 'the job itself is not sent');
});

test('what is gone is said; a save elsewhere is read again, never written over', async () => {
  const { kept, press, piece } = store(lot());
  assert.match(((await press('piece:set:gone:p-9:d1')) as { text: string }).text, /ไม่พบงานนี้แล้ว/);
  assert.match(((await press('piece:sent:lot:p-99')) as { text: string }).text, /ไม่พบงานย่อยนี้แล้ว/);
  assert.match(((await press('piece:set:lot:p-9:d9')) as { text: string }).text, /สถานะนี้ถูกลบไปแล้ว/);
  assert.equal(kept.saves, 0);
  kept.race = 1; await press('piece:set:lot:p-9:d1');
  assert.deepEqual([piece(9).stage, kept.saves], ['d1', 1]);
  kept.race = 2;
  assert.match(((await press('piece:set:lot:p-9:d2')) as { text: string }).text, /เพิ่งถูกแก้จากอีกเครื่อง/);
  assert.equal(piece(9).stage, 'd1');
});

test('an account with no status of its own learns how to make them; a long list fits what LINE takes', async () => {
  const none = await store(lot({ workStage: null }), {}).press('piece:ask:lot:p-9') as { text: string };
  assert.match(none.text, /ยังไม่ได้ตั้งสถานะงานของตัวเอง.*\n.*ตั้งสถานะ ดราฟต์ 1/);
  const many = { workStages: Array.from({ length: 30 }, (_, index) => ({ id: `s-${index}`, label: `ขั้นตอนที่ ${index + 1} ของการตัดต่อวิดีโอ`, tone: index })) };
  const ask = await store(lot(), many).press('piece:ask:lot:p-9') as { quickReply: { items: { action: Press }[] } };
  assert.ok(ask.quickReply.items.length <= 13 && ask.quickReply.items.every(item => [...item.action.label].length <= 20 && (item.action.data ?? '').length <= 300));
});

test('a press reaches it from LINE and only from what was made here', async () => {
  const event = (data: string) => lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data } } as never);
  for (const data of ['piece:ask:lot:p-9', 'piece:sent:lot:p-9', 'piece:set:lot:p-9:d1']) assert.equal(event(data), data);
  for (const data of ['piece:drop:lot:p-9', 'piece:set:lot:p-9', 'piece:ask:lot:p-9:d1', 'piece:ask:../x:p-9', 'piece:ask::p-9']) assert.equal(decodePieceAction(data), null, data);
  assert.equal(encodePieceAction({ kind: 'ask', jobId: 'มีภาษาไทย', partId: 'p-1' }), null);
  const calls: string[] = [];
  const reply = await handleAssistantMessage('U1', 'piece:sent:lot:p-9', 'op-piece', {
    async findUserByLineId() { return { user_id: 'u1', jobs: [], expenses: [], settings: {}, notif_settings: {} }; }, async checkLinkedAccountWriteAccess() { return { allowed: true }; }, async isProUser() { return false; },
    async handlePieceAction(_user: unknown, action: { kind: string; partId: string }) { calls.push(`${action.kind} ${action.partId}`); return { type: 'text', text: 'ok' }; },
    async assistantAnswer() { throw new Error('no model for a button'); },
  } as never);
  assert.deepEqual([calls, said(reply)[0]], [['sent p-9'], 'ok']);
});
