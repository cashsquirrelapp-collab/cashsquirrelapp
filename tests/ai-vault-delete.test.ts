import test from 'node:test';
import assert from 'node:assert/strict';
import { executeVaultTool, VAULT_DELETE_TOOL } from '../backend/src/ai/vaultQueries';
import { toolsFor } from '../backend/src/ai/tools';
import { lineAssistantReply } from '../backend/src/ai/lineFormat';
import { lineVaultDeleteCommand } from '../backend/src/ai/lineBridge';
import { lineEventCommand } from '../backend/src/handlers/line-webhook';
import { launched } from '../backend/src/ai/knowledgeBase';
import type { UserRow } from '../backend/src/services/lineAssistant';
import type { VaultFile } from '../shared/vault';

// เลขา deletes slips (owner, 2026-12-05: "ให้เลขาลบสลิปได้เลย"): a card first, nothing goes until ลบ is pressed.
const user = { user_id: 'owner-a', jobs: [{ id: 'job-a', name: 'งาน A', value: 1000 }], expenses: [{ id: 'exp-a', name: 'ค่าไฟ', amount: 500 }] } as unknown as UserRow;
const file = (id: string, kind: string, jobId?: string, at = '2026-12-01T00:00:00Z') => ({ id, kind, jobId, fileName: `${id}.jpg`, mimeType: 'image/jpeg', sizeBytes: 10, createdAt: at, storage_path: 'SECRET' });
const files = [file('11111111-1111-4111-8111-111111111111', 'expense', 'exp-a'), file('22222222-2222-4222-8222-222222222222', 'expense', 'exp-gone'),
  file('33333333-3333-4333-8333-333333333333', 'other'), file('44444444-4444-4444-8444-444444444444', 'wht50', 'job-a')] as unknown as VaultFile[];
const run = (args: Record<string, unknown>, load: () => Promise<VaultFile[]> = async () => files) => executeVaultTool(VAULT_DELETE_TOOL.name, args, user, load);

test('the delete tool is offered only where data may change', () => {
  if (!launched('vault')) return;
  assert.ok(!toolsFor('chat').some(tool => tool.name === VAULT_DELETE_TOOL.name));
  assert.ok(toolsFor('action' as never).some(tool => tool.name === VAULT_DELETE_TOOL.name));
});

test('unlinked picks files with no record or whose record is gone, and the card lists only real files', async () => {
  const outcome = await run({ unlinked: true });
  const card = outcome.card as any;
  assert.equal(card.kind, 'vault_delete');
  assert.match(card.id, /^g[0-9a-f]{24}$/);
  assert.deepEqual(card.files.map((row: any) => row.id).sort(), ['22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']);
  assert.doesNotMatch(JSON.stringify(outcome), /SECRET/);
  assert.match((outcome.result as any).note, /NOTHING is deleted/);
  const slips = await run({ unlinked: true, kind: 'expense' });
  assert.equal((slips.card as any).files.length, 1);
});

test('a picture on the board (แต่งบอร์ด) is not an unlinked file; it goes only when named', async () => {
  const dressed = { ...(user as object), settings: { boardLook: { picture: '33333333-3333-4333-8333-333333333333' } } } as unknown as UserRow;
  const rows = async (args: Record<string, unknown>) => ((await executeVaultTool(VAULT_DELETE_TOOL.name, args, dressed, async () => files)).card as any).files.map((row: any) => row.id);
  assert.deepEqual(await rows({ unlinked: true }), ['22222222-2222-4222-8222-222222222222']);
  assert.deepEqual(await rows({ file_ids: ['33333333-3333-4333-8333-333333333333'] }), ['33333333-3333-4333-8333-333333333333']);
});

test('file_ids keep only the account\'s own files; a made-up id is never put on the card', async () => {
  const outcome = await run({ file_ids: ['11111111-1111-4111-8111-111111111111', 'made-up'] });
  assert.deepEqual((outcome.card as any).files.map((row: any) => row.recordName), ['ค่าไฟ']);
  assert.equal((outcome.result as any).unknown_file_ids, 1);
  const none = await run({ file_ids: ['made-up'] });
  assert.equal(none.card, undefined);
  assert.equal(((await run({})).result as any).ok, false);
  assert.equal(((await executeVaultTool(VAULT_DELETE_TOOL.name, { unlinked: true }, user, undefined)).result as any).ok, false);
  assert.equal(((await run({ file_ids: Array.from({ length: 51 }, (_, at) => String(at)) })).result as any).ok, false);
});

test('in LINE the card has ไม่ลบ and ลบ buttons that carry only the card id', async () => {
  const card = (await run({ unlinked: true })).card!;
  const [message] = lineAssistantReply('', [card]) as any[];
  const buttons = message.contents.footer.contents.map((button: any) => button.action);
  assert.deepEqual(buttons.map((action: any) => action.label), ['ไม่ลบ', 'ลบ 2 ไฟล์']);
  assert.equal(buttons[1].data, `ai:vaultdel:${(card as any).id}`);
  const event = { type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data: buttons[1].data } } as any;
  assert.equal(lineEventCommand(event), `ลบไฟล์เลขา ${(card as any).id}`);
  assert.equal(lineEventCommand({ ...event, postback: { data: buttons[0].data } }), `เก็บไฟล์เลขา ${(card as any).id}`);
});

test('pressing ลบ deletes exactly the card\'s files once; ไม่ลบ and an old card delete nothing', async () => {
  const card = (await run({ unlinked: true })).card as any;
  const now = new Date();
  const withGroup = { ...user, notif_settings: { [`lineCardGroup:${card.id}`]: { cards: [card], files: 0, at: now.toISOString() } } } as unknown as UserRow;
  const removed: string[][] = [];
  const dropped: string[] = [];
  const deps = { now, drop: async (_: string, id: string) => { dropped.push(id); }, remove: async (_: string, ids: string[]) => { removed.push(ids); return { deleted: ids.length }; } };
  const done = await lineVaultDeleteCommand(withGroup, { action: 'delete', groupId: card.id }, deps);
  assert.deepEqual(removed, [card.files.map((row: any) => row.id)]);
  assert.deepEqual(dropped, [card.id]);
  assert.match(JSON.stringify(done), /ลบ 2 ไฟล์แล้ว/);
  const kept = await lineVaultDeleteCommand(withGroup, { action: 'keep', groupId: card.id }, deps);
  assert.equal(removed.length, 1);
  assert.match((kept[0] as any).text, /ไม่ได้ลบ/);
  const old = await lineVaultDeleteCommand(withGroup, { action: 'delete', groupId: card.id }, { ...deps, now: new Date(now.getTime() + 2 * 86_400_000) });
  assert.equal(removed.length, 1);
  assert.match((old[0] as any).text, /หมดเวลา/);
});
