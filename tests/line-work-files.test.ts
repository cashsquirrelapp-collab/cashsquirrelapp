import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { SUPABASE_URL: 'https://linework.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test-admin', APP_URL: 'https://krarok.test', LIFF_ID: '1234567890-abcdefgh' });
const { askWorkJob, heldWorkFiles, openWorkJobs, settlePiece, settleWorkSet, workFileAnswer, workFileCard, workFileKeptCard } = await import('../backend/src/services/lineWorkFiles');
const { handleLineFileMessage, decodeVaultAction, fileSavedCard, vaultChooseCard } = await import('../backend/src/services/lineVaultChat');

// ไฟล์งาน / บรีฟ sent in LINE (owner, 2026-12-18): asked which job it belongs to instead of being thrown away, and kept with it.

const USER = '00000000-0000-4000-8000-000000000042';
const A = '11111111-2222-4333-8444-555555555555', B = '22222222-2222-4333-8444-555555555555', C = '33333333-2222-4333-8444-555555555555';
const jobs = [{ id: 'late', name: 'งานไกล', isPosted: false, postDate: '2026-12-30' }, { id: 'soon', name: 'งานใกล้', client: 'ลูกค้า ก', isPosted: false, postDate: '2026-12-19' },
  { id: 'none', name: 'งานไม่มีวัน', isPosted: false }, { id: 'done', name: 'ส่งแล้ว', isPosted: true }, { id: 'old', name: 'งานเก่า' }];
const now = new Date('2026-12-18T05:00:00Z');

/** The private notes and the held files, in memory. */
function store(held = [A, B, C]) {
  const notes: Record<string, unknown> = {};
  const files = new Map(held.map(id => [id, 'line-pending']));
  const claims = new Set<string>();
  return { notes, files, deps: {
    entries: async () => ({ ...notes }),
    patch: async (_user: string, patch: Record<string, unknown>, remove: string[] = []) => { Object.assign(notes, patch); for (const key of remove) delete notes[key]; },
    first: async (key: string) => { if (claims.has(key)) return false; claims.add(key); return true; },
    files: async () => [...files].map(([id, jobId]) => ({ id, jobId })),
    keep: async (_user: string, id: string, job: { id: string }) => { files.set(id, job.id); },
    drop: async (_user: string, id: string) => { files.delete(id); },
  } as any };
}

test('the jobs offered are those in progress, the nearest delivery first', () => {
  assert.deepEqual(openWorkJobs(jobs).map(job => job.id), ['soon', 'late', 'none']);
  assert.deepEqual(openWorkJobs(undefined), []);
});

test('the card: a button a job, ไม่เก็บ, and every button decodes; LINE\'s 20 characters and 300 bytes are respected', () => {
  const card = JSON.stringify(workFileCard({ fileId: A }, openWorkJobs([{ id: 'x'.repeat(100), name: 'ช'.repeat(60), isPosted: false }, ...jobs])));
  const data = [...card.matchAll(/"data":"([^"]+)"/g)].map(match => match[1]);
  assert.ok(data.includes(`vault:attach:work:${A}:soon`) && data.includes(`vault:drop:other:${A}`));
  assert.ok(data.every(item => decodeVaultAction(item) && Buffer.byteLength(item) <= 300));
  assert.ok([...card.matchAll(/"label":"([^"]+)"/g)].every(match => match[1].length <= 20));
  const set = JSON.stringify(workFileCard({ groupId: 'gABC123456', total: 4 }, openWorkJobs(jobs)));
  assert.deepEqual(decodeVaultAction('vault:workset:gABC123456:soon'), { step: 'workset', groupId: 'gABC123456', targetId: 'soon' });
  assert.deepEqual(decodeVaultAction('vault:worksetdrop:gABC123456'), { step: 'workset', groupId: 'gABC123456', targetId: null });
  assert.ok(set.includes('vault:workset:gABC123456:soon') && set.includes('vault:worksetdrop:gABC123456'));
  assert.match(JSON.stringify(workFileKeptCard({ id: 'soon', name: 'งานใกล้' }, 1)), /openPath=%2Fcalendar%3Fjob%3Dsoon/);
});

test('a picture that is not about money, with work in progress: held and asked about, not thrown away', async () => {
  const dropped: string[] = [];
  const base = { read: async () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]), store: async () => ({ id: A, fileName: 'รูปจาก LINE' }),
    answer: async () => ({ messages: [{ type: 'text', text: 'ไม่ใช่สลิป' }], text: 'ไม่ใช่สลิป', notMoney: true }), remember: async () => {}, rateLimit: async () => {}, saveHistory: async () => {},
    dropFile: async (_user: string, id: string) => { dropped.push(id); } };
  const withJobs = { ...base, owner: async () => ({ user: { user_id: USER, notif_settings: {}, jobs }, auth: { id: USER } }) } as any;
  const reply = await handleLineFileMessage('U', { id: '9', type: 'image', quoteToken: 'quote-token-1' }, 't', withJobs) as any[];
  assert.equal(reply[0].quoteToken, 'quote-token-1');
  assert.match(JSON.stringify(reply[1]), new RegExp(`vault:attach:work:${A}:soon`));
  assert.deepEqual(dropped, []);
  // Nothing in progress: as before, said so and not kept.
  const none = await handleLineFileMessage('U', { id: '9', type: 'image' }, 't', { ...withJobs, owner: async () => ({ user: { user_id: USER, notif_settings: {}, jobs: [jobs[3]] }, auth: { id: USER } }) }) as any[];
  assert.equal(none[0].text, 'ไม่ใช่สลิป');
  assert.deepEqual(dropped, [A]);
});

test('pictures sent together: one question for all, one tap keeps them all, and one read after the tap follows', async () => {
  const { files, deps } = store();
  const set = { groupId: 'gABC123456', total: 3 };
  assert.equal((await askWorkJob(USER, A, openWorkJobs(jobs), set, deps, now)).length, 1);
  assert.equal((await askWorkJob(USER, B, openWorkJobs(jobs), set, deps, now)).length, 0);
  const kept = JSON.stringify(await settleWorkSet(USER, set.groupId, jobs[1], deps, now));
  assert.match(kept, /เก็บไฟล์งาน 2 ไฟล์แล้ว/);
  assert.equal((await askWorkJob(USER, C, openWorkJobs(jobs), set, deps, now)).length, 0);
  assert.deepEqual([...files.values()], ['soon', 'soon', 'soon']);
});

test('ไม่เก็บ on a set drops what is held and what is still being read; another set is not touched', async () => {
  const { files, notes, deps } = store();
  await askWorkJob(USER, A, openWorkJobs(jobs), { groupId: 'gABC123456', total: 2 }, deps, now);
  await askWorkJob(USER, C, openWorkJobs(jobs), { groupId: 'gOTHER12345', total: 2 }, deps, now);
  assert.match((await settleWorkSet(USER, 'gABC123456', null, deps, now) as any).text, /ไม่เก็บรูปชุดนี้แล้ว/);
  await askWorkJob(USER, B, openWorkJobs(jobs), { groupId: 'gABC123456', total: 2 }, deps, now);
  assert.deepEqual([...files.keys()], [C]);
  // Notes a day old are cleared as new pictures come.
  await askWorkJob(USER, C, openWorkJobs(jobs), { groupId: 'gLATER12345', total: 2 }, deps, new Date('2026-12-20T05:00:00Z'));
  assert.deepEqual(Object.keys(notes), [`lineWorkFile:gLATER12345:${C}`]);
});

test('the older cards know ไฟล์งาน too: offered first, its jobs in progress on top, one button when the job is known', () => {
  const card = JSON.stringify(fileSavedCard(A, 'brief.pdf'));
  assert.ok(card.indexOf(`vault:choose:work:${A}`) > 0 && card.indexOf(`vault:choose:work:${A}`) < card.indexOf(`vault:choose:wht50:${A}`));
  const choose = JSON.stringify(vaultChooseCard({ id: A, fileName: 'brief.pdf' }, 'work', jobs));
  assert.deepEqual([...choose.matchAll(/vault:attach:work:[0-9a-f-]+:(\w+)/g)].map(match => match[1]), ['soon', 'late', 'none', 'old', 'done']);
  assert.match(JSON.stringify(fileSavedCard(A, 'brief.pdf', { fileKind: 'other', jobId: 'soon', jobName: 'งานใกล้' })), new RegExp(`vault:attach:work:${A}:soon`));
});

// Owner, 2026-12-19: "ฝากทำให้น้องเข้าใจละเก็บไฟล์หรือลิ้งไว้ให้หน่อย": a job sold as a lot asks which piece the file is for.
const lot = { id: 'lot', name: 'เหมา 30 ชิ้น', isPosted: false, parts: Array.from({ length: 30 }, (_, index) => ({ id: `p-${index + 1}`, name: `ชิ้นงานลำดับที่ ${index + 1}`, sent: index < 2, date: index === 9 ? '2026-12-20' : null })) } as any;

test('a job with pieces asks which one, the ones still to hand over and the nearest day first; a job without is simply kept', () => {
  const card = JSON.stringify(workFileAnswer(lot, { fileId: A }, 1));
  const data = [...card.matchAll(/"data":"([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(data.slice(0, 2), [`vault:piece:f:${A}:lot:p-10`, `vault:piece:f:${A}:lot:p-3`]);
  assert.equal(data.length, 12);
  assert.ok(data.every(item => decodeVaultAction(item)?.step === 'piece' && Buffer.byteLength(item) <= 300));
  assert.ok([...card.matchAll(/"label":"([^"]+)"/g)].every(match => match[1].length <= 20));
  assert.deepEqual(decodeVaultAction('vault:piece:g:gABC123456:lot:p-3'), { step: 'piece', target: { groupId: 'gABC123456' }, jobId: 'lot', partId: 'p-3' });
  assert.match(JSON.stringify(workFileAnswer(jobs[1], { fileId: A }, 1)), /เก็บไฟล์งานแล้ว/);
});

test('the piece tapped gets the files, another tap moves them, and a save from another device in between is not written over', async () => {
  const { files, notes, deps } = store();
  let row = { version: 1, data: structuredClone(lot) }, clash = 1;
  const own = { ...deps, loadJob: async () => structuredClone(row), saveJob: async (_user: string, _id: string, version: number, data: any) => {
    if (clash) { clash -= 1; row = { version: 2, data: { ...row.data, note: 'พิมพ์จากอีกเครื่อง' } }; return false; }
    if (version !== row.version) return false;
    row = { version: version + 1, data }; return true; } };
  await askWorkJob(USER, A, openWorkJobs([lot]), { groupId: 'gABC123456', total: 2 }, deps, now);
  await askWorkJob(USER, B, openWorkJobs([lot]), { groupId: 'gABC123456', total: 2 }, deps, now);
  assert.match(JSON.stringify(await settleWorkSet(USER, 'gABC123456', lot, deps, now)), /เป็นไฟล์ของชิ้นไหน/);
  assert.match(JSON.stringify(await settlePiece(USER, { groupId: 'gABC123456' }, 'lot', 'p-3', own)), /ชิ้นงานลำดับที่ 3/);
  const of = (id: string) => row.data.parts.find((part: any) => part.id === id).files ?? [];
  assert.deepEqual([of('p-3'), row.data.note], [[A, B], 'พิมพ์จากอีกเครื่อง']);
  await settlePiece(USER, { fileId: A }, 'lot', 'p-4', own);
  assert.deepEqual([of('p-3'), of('p-4')], [[B], [A]]);
  assert.match((await settlePiece(USER, { fileId: C }, 'lot', 'p-4', own) as any).text, /ไม่พบไฟล์นี้/, 'a file that is not with this job is never put on it');
  assert.ok(files.size === 3 && Object.keys(notes).length);
});

test('files waiting are told to เลขา by name and age, only those of today nobody placed', async () => {
  const at = (hours: number) => new Date(now.getTime() - hours * 3600_000).toISOString();
  const list = [{ id: A, jobId: 'line-pending', fileName: 'โลโก้.png', createdAt: at(0.1) }, { id: B, jobId: 'lot', fileName: 'เก็บแล้ว.pdf', createdAt: at(1) }, { id: C, jobId: 'line-pending', fileName: 'เก่า.pdf', createdAt: at(80) }];
  assert.deepEqual((await heldWorkFiles(USER, { files: async () => list } as any, now)).map(file => [file.id, file.name]), [[A, 'โลโก้.png']]);
});
