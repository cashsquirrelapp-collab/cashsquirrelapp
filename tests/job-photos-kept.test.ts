import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmProposal, type AssistantDb, type StoredProposal } from '../backend/src/ai/service';
import { BOARD_COVERS } from '../shared/boardLook';
import { cardPictures, photosToKeep, type Pictured } from '../shared/jobPicture';

// Owner, 2026-12-23: "ถ้าบัญชีไหนปรับปกหรือโปรไฟล์เป็นยังไง ก็ควรเป็นอย่างนั้นนะ มึงอย่าเปลี่ยนรูปไปเรื่อย". A job's picture is kept on it (`photo`), but
// jobs from before that have theirs worked out among themselves until the app saves them, so a job of theirs removed or renamed in LINE or
// by เลขา moved the pictures of those after it. The server now keeps every one of them in the same save.
const USER = '11111111-1111-4111-8111-111111111111';
const job = (id: string, name: string, day: number, over: object = {}) => ({ id, name, value: 3000, received: 0, pending: 3000, client: 'ร้านตัวอย่าง', type: 'Video Production', status: 'pending',
  creditTerm: 0, note: '', payDate: null, startDate: `2026-11-${String(day).padStart(2, '0')}`, ...over });
// Ten jobs of one kind of work: the pictures nearest to it run out, so each one's depends on those before it.
const OLD = Array.from({ length: 10 }, (_, at) => job(`old-${at}`, `ตัดต่อคลิป ${at + 1}`, at + 1));
const pictures = (jobs: readonly object[]) => cardPictures(jobs as Pictured[]);

function fake(jobs: Record<string, unknown>[], over: Partial<AssistantDb> = {}) {
  const proposals = new Map<string, StoredProposal & { status: string }>();
  const saves: any[][] = [];
  const reads = { jobs: 0 };
  const db = {
    async claimProposal(_: string, id: string) { const row = proposals.get(id); if (!row || row.status !== 'pending') return null; row.status = 'applying'; return row; },
    async finishProposal(_: string, id: string, status: string) { proposals.get(id)!.status = status; },
    async applyChanges(_: string, changes: any[]) { saves.push(changes); return true; },
    async savedJobs() { reads.jobs += 1; return { jobs, versions: Object.fromEntries(jobs.map(one => [one.id as string, 4])) }; },
    async memories() { return []; },
    async remember() { /* nothing learned here */ },
    ...over,
  } as unknown as AssistantDb;
  const prepare = (kind: StoredProposal['kind'], jobId: string, record: Record<string, unknown> | null) => {
    proposals.set(`p-${proposals.size}`, { id: `p-${proposals.size}`, userId: USER, kind, jobId, record, title: 'ทดสอบ', changes: [], createdAt: 1, baseVersion: 4, status: 'pending' });
    return `p-${proposals.size - 1}`;
  };
  /** The account as the save leaves it. */
  const after = (changes: any[]) => {
    const left = new Map(jobs.map(one => [one.id as string, one]));
    for (const change of changes) { if (change.op === 'delete') left.delete(change.id); else left.set(change.id, change.data); }
    return [...left.values()];
  };
  return { db, saves, reads, prepare, after, proposals };
}

test('the jobs with no picture kept yet, each with the one it shows now; none once every job has its own', () => {
  const shown = pictures(OLD);
  const keep = photosToKeep(OLD as Pictured[]);
  assert.deepEqual(keep.map(one => [one.id, one.photo]), OLD.map(one => [one.id, shown.get(one.id)]));
  assert.ok(new Set(keep.map(one => one.photo)).size > 2, 'jobs of one kind share out several pictures, so each depends on the others');
  assert.deepEqual(photosToKeep(keep), []);
  // A job LINE added today has its own already: only the older ones are kept, as they are shown beside it.
  const mixed = [...OLD, job('new', 'ตัดต่อคลิปใหม่', 20, { photo: 'lake' })];
  assert.deepEqual(photosToKeep(mixed as Pictured[]).map(one => [one.id, one.photo]), OLD.map(one => [one.id, pictures(mixed).get(one.id)]));
  // The person's own choice for a job is theirs: what is kept under it is the picture it would show without one.
  const dressed = OLD.map(one => (one.id === 'old-3' ? { ...one, cover: 'sandbar' } : one));
  assert.equal(photosToKeep(dressed as Pictured[]).find(one => one.id === 'old-3')!.photo, shown.get('old-3'));
});

test('an old job deleted in LINE or by เลขา: every other old job keeps the picture it had, saved in the same save', async () => {
  const before = pictures(OLD);
  // Without it, the jobs after the one removed move: this is what was live until 2026-12-23.
  const moved = OLD.filter(one => one.id !== 'old-1'), unkept = pictures(moved);
  assert.ok(moved.some(one => unkept.get(one.id) !== before.get(one.id)), 'the case is real: removing one old job moves the pictures of others');

  const { db, saves, prepare, after } = fake(OLD);
  assert.equal((await confirmProposal(db, USER, prepare('delete_job', 'old-1', null))).status, 'applied');
  assert.equal(saves.length, 1, 'one save: all of it or none');
  assert.deepEqual(saves[0].map(change => [change.id, change.op, change.version]), [['old-1', 'delete', 4], ...moved.map(one => [one.id, 'set', 4])]);
  const now = after(saves[0]), shown = pictures(now);
  for (const one of moved) {
    assert.equal(shown.get(one.id), before.get(one.id), one.id);
    const { photo, ...rest } = now.find(saved => saved.id === one.id) as Record<string, unknown>;
    assert.ok(BOARD_COVERS.includes(photo as never));
    assert.deepEqual(rest, one, 'nothing else of the job is touched');
  }
  assert.deepEqual(photosToKeep(now as Pictured[]), [], 'nothing left to keep: a second change saves only itself');
});

test('an old job renamed or moved to another day: its own picture and every other stay', async () => {
  const before = pictures(OLD);
  const renamed = { ...OLD[2], name: 'ถ่ายภาพงานแต่ง', startDate: '2026-12-30' };
  assert.notEqual(pictures(OLD.map(one => (one.id === 'old-2' ? renamed : one))).get('old-2'), before.get('old-2'), 'the case is real: its new name asked for another picture');

  const { db, saves, prepare, after } = fake(OLD);
  assert.equal((await confirmProposal(db, USER, prepare('edit_job', 'old-2', renamed))).status, 'applied');
  assert.equal(saves.length, 1);
  assert.equal(saves[0][0].data.name, 'ถ่ายภาพงานแต่ง');
  assert.equal(saves[0][0].data.photo, before.get('old-2'), 'the job changed carries the picture it had');
  const shown = pictures(after(saves[0]));
  for (const one of OLD) assert.equal(shown.get(one.id), before.get(one.id), one.id);
});

test('a job of theirs saved from elsewhere meanwhile: the change still goes through, alone, as it always did', async () => {
  let calls = 0;
  const { db, saves, prepare } = fake(OLD, { async applyChanges(_: string, changes: unknown[]) { calls += 1; if (calls === 1) return false; saves.push(changes as any[]); return true; } } as Partial<AssistantDb>);
  assert.equal((await confirmProposal(db, USER, prepare('delete_job', 'old-1', null))).status, 'applied');
  assert.deepEqual(saves[0].map(change => [change.id, change.op]), [['old-1', 'delete']]);
});

test('nothing more is read or saved where there is nothing to keep', async () => {
  const kept = OLD.map(one => ({ ...one, photo: pictures(OLD).get(one.id) }));
  const all = fake(kept);
  await confirmProposal(all.db, USER, all.prepare('delete_job', 'old-1', null));
  assert.deepEqual(all.saves[0].map(change => [change.id, change.op]), [['old-1', 'delete']], 'every job has its own picture already');
  // Money coming in changes no name, no day and no job's place: the account is not read again for it.
  const paid = fake(OLD);
  await confirmProposal(paid.db, USER, paid.prepare('record_payment', 'old-1', { ...OLD[1], received: 3000, pending: 0, status: 'done' }));
  assert.equal(paid.reads.jobs, 0);
  assert.equal(paid.saves[0].length, 1);
  // A job from before `type` and `note` were asked of every job is kept the way the assistant saves one it edits.
  const bare = fake(OLD.map(one => (one.id === 'old-5' ? (({ type: _type, note: _note, ...rest }) => rest)(one) : one)));
  await confirmProposal(bare.db, USER, bare.prepare('delete_job', 'old-1', null));
  const five = bare.saves[0].find(change => change.id === 'old-5').data;
  assert.deepEqual([five.type, five.note, typeof five.photo], ['ยังไม่ระบุ', '', 'string']);
  // And a read that fails never costs the change.
  const down = fake(OLD, { async savedJobs() { throw new Error('network'); } } as Partial<AssistantDb>);
  assert.equal((await confirmProposal(down.db, USER, down.prepare('delete_job', 'old-1', null))).status, 'applied');
  assert.deepEqual(down.saves[0].map(change => [change.id, change.op]), [['old-1', 'delete']]);
});

test('an account that does not answer never holds the change up: after three seconds it is saved alone', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { db, saves, prepare } = fake(OLD, { savedJobs: () => new Promise(() => { /* never answers */ }) } as Partial<AssistantDb>);
  const confirmed = confirmProposal(db, USER, prepare('delete_job', 'old-1', null));
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
  assert.equal(saves.length, 0, 'still waiting for the read');
  t.mock.timers.tick(3000);
  assert.equal((await confirmed).status, 'applied');
  assert.deepEqual(saves[0].map(change => [change.id, change.op]), [['old-1', 'delete']]);
});

test('the photographs people may have on their boards and jobs all stay, each under its own name', () => {
  // A saved name never changes meaning (shared/boardLook.ts): one taken away or given to another photograph would change what people chose.
  const SINCE_2026_12_23 = ['seadesk', 'notes', 'seacafe', 'bangkok', 'surfers', 'camera', 'garden', 'watarun', 'mist', 'roses', 'clay', 'music', 'resort', 'dusk', 'road', 'filmset', 'coffee', 'flowers',
    'flight', 'peaks', 'sandbar', 'cat', 'lamp', 'summit', 'rain', 'harbor', 'lake'];
  assert.deepEqual(BOARD_COVERS.slice(0, SINCE_2026_12_23.length), SINCE_2026_12_23, 'new photographs are added after these; none is removed, renamed or moved');
});
