import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { LINE_PENDING, type VaultFile } from '../../../shared/vault.js';
import type { LineMessage } from './line.js';
import { lineAppLink, lineCard, LINE_CARD_COLORS } from './lineCards.js';
import { duePaymentDependencies } from './lineDuePayments.js';
import { deleteVaultFile, listVaultFiles, updateVaultFile } from './vault.js';
import { editPart, PART_FILES_MAX, partsOf } from '../../../shared/jobParts.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { deliveryDayOf } from '../../../shared/deliveryDay.js';
import type { Job, JobPart } from '../../../shared/types.js';

// ไฟล์งาน sent in LINE (owner, 2026-12-18: "เผื่อกูแนบไฟล์งานลงในไลน์ มันก็จะเอามาแนบใส่ตรง brief"): a picture that is not about
// money used to be thrown away; now, when the person has work in progress, one question asks which job it belongs to, and
// one tap keeps it with that job, where its page on ตารางงาน shows it beside the brief. It is kept as an ordinary file of
// คลังเอกสาร (kind `other` with the job on it). Nothing tapped, nothing kept: the morning clean-up takes it as before.
// Several pictures sent at once are asked about once, by the first of them, and go to the job together.

export interface WorkJob { id: string; name: string; client?: string | null; postDate?: string | null; isPosted?: boolean; sentBefore?: string | null; stageByHand?: boolean; parts?: Job['parts'] }
const JOB_ID = /^[A-Za-z0-9_-]{1,120}$/;
const JOBS_SHOWN = 6;
const FILE_KEY = 'lineWorkFile:';
const PICK_KEY = 'lineWorkSet:';
const TTL_MS = 24 * 60 * 60_000;

/** Work in progress a file can go to, the nearest delivery first. */
export function openWorkJobs(jobs: unknown): WorkJob[] {
  const day = (job: WorkJob) => deliveryDayOf(job) || '9999';
  return (Array.isArray(jobs) ? jobs as WorkJob[] : [])
    .filter(job => job && job.isPosted === false && typeof job.name === 'string' && JOB_ID.test(String(job.id ?? '')))
    .sort((a, b) => day(a).localeCompare(day(b)));
}

/** "ไฟล์นี้ของงานไหน": the jobs to tap, and ไม่เก็บ. `set`: every picture sent together goes with the one tap. */
export function workFileCard(target: { fileId: string } | { groupId: string; total: number }, jobs: WorkJob[]): LineMessage {
  const many = 'groupId' in target;
  const drop = many ? `vault:worksetdrop:${target.groupId}` : `vault:drop:other:${target.fileId}`;
  return lineCard({
    compact: true, title: many ? 'รูปชุดนี้เป็นของงานไหน' : 'รูปนี้เป็นของงานไหน', subtitle: 'ไม่ใช่สลิปหรือเอกสารการเงิน', character: 'document',
    altText: many ? `รูป ${target.total} รูปนี้ไม่ใช่เรื่องเงิน เก็บไว้กับงานไหน` : 'รูปนี้ไม่ใช่เรื่องเงิน เก็บไว้กับงานไหน',
    body: [
      { type: 'text', text: 'เลือกงานเพื่อเก็บเป็นไฟล์งาน เปิดดูพร้อมบรีฟได้ในตารางงาน', size: 'xs', color: LINE_CARD_COLORS.muted, wrap: true },
      ...jobs.slice(0, JOBS_SHOWN).map(job => ({
        type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', margin: 'sm',
        action: { type: 'postback', label: job.name.slice(0, 20), data: many ? `vault:workset:${target.groupId}:${job.id}` : `vault:attach:work:${target.fileId}:${job.id}` },
      })),
      { type: 'button', style: 'link', height: 'sm', margin: 'sm', color: LINE_CARD_COLORS.muted, action: { type: 'postback', label: 'ไม่เก็บ', data: drop } },
    ],
    ...(!many && jobs.length > JOBS_SHOWN ? { footer: lineAppLink(`/line-documents?file=${target.fileId}&kind=other`, 'เลือกงานจากทั้งหมด') } : {}),
    note: 'ถ้าไม่เลือก ไฟล์จะไม่ถูกเก็บ',
  });
}

const PIECES_LISTED = 12;
/** The pieces a file most likely belongs to: the ones still to hand over, the nearest day first, as they stand in the list otherwise. */
const likely = (parts: readonly JobPart[]) => {
  const open = parts.filter(part => !part.sent), rank = (part: JobPart) => part.date?.slice(0, 10) || '9999';
  return (open.length ? open : [...parts]).map((part, index) => ({ part, index })).sort((a, b) => rank(a.part).localeCompare(rank(b.part)) || a.index - b.index).map(item => item.part);
};
/** Kept with a job sold as a lot (owner, 2026-12-19: "เก็บไฟล์หรือลิ้งไว้ให้หน่อย"): which piece it is for, or the whole job as it is. */
export function workPieceCard(job: WorkJob, target: { fileId: string } | { groupId: string }, count: number): LineMessage {
  const parts = partsOf(job as Job), shown = likely(parts).slice(0, PIECES_LISTED);
  const to = 'groupId' in target ? `g:${target.groupId}` : `f:${target.fileId}`;
  const button = (part: JobPart) => ({ type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', flex: 1,
    action: { type: 'postback', label: part.name.slice(0, 20), data: `vault:piece:${to}:${job.id}:${part.id}` } });
  const rows = Array.from({ length: Math.ceil(shown.length / 2) }, (_, row) => shown.slice(row * 2, row * 2 + 2));
  return lineCard({
    compact: true, title: 'เป็นไฟล์ของชิ้นไหน', subtitle: job.name.slice(0, 60), character: 'document',
    altText: `เก็บไฟล์ไว้กับ ${job.name} แล้ว เลือกชิ้นที่ไฟล์นี้เป็นของ`.slice(0, 300),
    body: [
      { type: 'text', text: count > 1 ? `เก็บ ${count} ไฟล์ไว้กับงานนี้แล้ว เลือกชิ้นเพื่อใส่ให้ตรงงานย่อย` : 'เก็บไว้กับงานนี้แล้ว เลือกชิ้นเพื่อใส่ให้ตรงงานย่อย', size: 'xs', color: LINE_CARD_COLORS.muted, wrap: true },
      ...rows.map(row => ({ type: 'box', layout: 'horizontal', spacing: 'sm', margin: 'sm', contents: row.map(button) })),
    ],
    footer: lineAppLink(`/calendar?job=${encodeURIComponent(job.id)}`, 'เปิดงานนี้'),
    note: parts.length > shown.length ? `แสดง ${shown.length} จาก ${parts.length} ชิ้น พิมพ์บอกเลขาได้ เช่น “ไฟล์นี้ของ ${parts[parts.length - 1].name.slice(0, 40)}”` : 'ถ้าเป็นของทั้งงาน ไม่ต้องเลือก',
  });
}

/** A file just put with a job: kept, and when the job has pieces, which one. */
export const workFileAnswer = (job: WorkJob, target: { fileId: string } | { groupId: string }, count: number): LineMessage =>
  (partsOf(job as Job).length ? workPieceCard(job, target, count) : workFileKeptCard(job, count));

/** Kept: how many, with which job, and the way to its page. */
export function workFileKeptCard(job: { id: string; name: string }, count: number, piece?: string): LineMessage {
  return lineCard({
    compact: true, title: count > 1 ? `เก็บไฟล์งาน ${count} ไฟล์แล้ว` : 'เก็บไฟล์งานแล้ว', character: 'document',
    altText: `เก็บไฟล์งานไว้กับ ${job.name} แล้ว`.slice(0, 300),
    body: [...(piece ? [{ type: 'text', text: piece.slice(0, 120), size: 'sm', weight: 'bold', color: LINE_CARD_COLORS.text, wrap: true }] : []),
      { type: 'text', text: job.name.slice(0, 200), size: piece ? 'xs' : 'sm', ...(piece ? {} : { weight: 'bold' }), color: piece ? LINE_CARD_COLORS.muted : LINE_CARD_COLORS.text, wrap: true }],
    footer: lineAppLink(`/calendar?job=${encodeURIComponent(job.id)}`, 'เปิดงานนี้'),
  });
}

type Pick = { jobId: string | null; at: string };
async function privateEntries(userId: string): Promise<Record<string, unknown>> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('data').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const value = (data as { data?: unknown } | null)?.data;
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}
async function claimFirst(key: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().rpc('cashflow_claim_webhook', { p_key: key });
  if (error) throw error;
  if (data !== 'claimed') return false;
  await getSupabaseAdmin().from('cashflow_webhook_events').update({ status: 'done' }).eq('key', key);
  return true;
}

export interface WorkFileDeps {
  loadJob?: typeof duePaymentDependencies.loadJob; saveJob?: typeof duePaymentDependencies.saveJob;
  entries?: typeof privateEntries; patch?: typeof patchPrivate; first?: (key: string) => Promise<boolean>;
  files?: (userId: string) => Promise<VaultFile[]>;
  keep?: (userId: string, fileId: string, job: WorkJob) => Promise<void>;
  drop?: (userId: string, fileId: string) => Promise<void>;
}
const heldFiles = (userId: string) => listVaultFiles({ kind: 'user', id: userId }, { pending: true });
const keepFile = async (userId: string, fileId: string, job: WorkJob) => {
  await updateVaultFile({ kind: 'user', id: userId }, { action: 'update', id: fileId, kind: 'other', jobId: job.id, jobName: job.name.slice(0, 200), client: job.client?.slice(0, 200) || null });
};
const dropFile = async (userId: string, fileId: string) => { await deleteVaultFile({ kind: 'user', id: userId }, fileId); };

/**
 * One picture that is not about money. Alone, it gets the card. In a set it is noted with the others: the first asks for
 * all of them and the rest say nothing; one read after the person has already tapped goes straight where they went.
 */
export async function askWorkJob(userId: string, fileId: string, jobs: WorkJob[], set: { groupId: string; total: number } | null, deps: WorkFileDeps = {}, now = new Date()): Promise<LineMessage[]> {
  if (!set) return [workFileCard({ fileId }, jobs)];
  const patch = deps.patch ?? patchPrivate;
  await patch(userId, { [`${FILE_KEY}${set.groupId}:${fileId}`]: { at: now.toISOString() } });
  const entries = await (deps.entries ?? privateEntries)(userId);
  const stale = Object.entries(entries).filter(([key, entry]) => (key.startsWith(FILE_KEY) || key.startsWith(PICK_KEY))
    && !(now.getTime() - Date.parse(String((entry as Pick | null)?.at)) < TTL_MS)).map(([key]) => key);
  if (stale.length) await patch(userId, {}, stale).catch(() => undefined);
  const picked = entries[`${PICK_KEY}${set.groupId}`] as Pick | undefined;
  if (picked && !stale.includes(`${PICK_KEY}${set.groupId}`)) {
    const job = jobs.find(item => item.id === picked.jobId);
    if (job) await (deps.keep ?? keepFile)(userId, fileId, job); else await (deps.drop ?? dropFile)(userId, fileId);
    return [];
  }
  return await (deps.first ?? claimFirst)(`workset:${userId}:${set.groupId}`) ? [workFileCard(set, jobs)] : [];
}

/** A job (or ไม่เก็บ, `job` null) tapped for a set: every picture of it noted so far, and the ones still being read later. */
export async function settleWorkSet(userId: string, groupId: string, job: WorkJob | null, deps: WorkFileDeps = {}, now = new Date()): Promise<LineMessage> {
  await (deps.patch ?? patchPrivate)(userId, { [`${PICK_KEY}${groupId}`]: { jobId: job?.id ?? null, at: now.toISOString() } satisfies Pick });
  const entries = await (deps.entries ?? privateEntries)(userId);
  const noted = new Set(Object.keys(entries).filter(key => key.startsWith(`${FILE_KEY}${groupId}:`)).map(key => key.slice(FILE_KEY.length + groupId.length + 1)));
  const files = (await (deps.files ?? heldFiles)(userId)).filter(file => noted.has(file.id));
  // Tapped again on another job: files this set already put with a job move with it; ไม่เก็บ only drops what is still held.
  let count = 0;
  for (const file of files) {
    if (job) { await (deps.keep ?? keepFile)(userId, file.id, job); count += 1; }
    else if (file.jobId === LINE_PENDING) { await (deps.drop ?? dropFile)(userId, file.id); count += 1; }
  }
  if (!job) return { type: 'text', text: count ? 'ไม่เก็บรูปชุดนี้แล้วครับ' : 'รูปชุดนี้ไม่ได้ถูกเก็บไว้ครับ' };
  return count ? workFileAnswer(job, { groupId }, count) : { type: 'text', text: 'ไม่พบรูปชุดนี้แล้วครับ ส่งใหม่ได้เลย' };
}

/** The files of a set that are with this job now. */
async function filesOfSet(userId: string, groupId: string, jobId: string, deps: WorkFileDeps): Promise<string[]> {
  const entries = await (deps.entries ?? privateEntries)(userId), start = `${FILE_KEY}${groupId}:`;
  const noted = new Set(Object.keys(entries).filter(key => key.startsWith(start)).map(key => key.slice(start.length)));
  return (await (deps.files ?? heldFiles)(userId)).filter(file => noted.has(file.id) && file.jobId === jobId).map(file => file.id);
}

/** A piece tapped: the file, or the whole set, goes on it. Tapped again on another piece, it moves there. */
export async function settlePiece(userId: string, target: { fileId: string } | { groupId: string }, jobId: string, partId: string, deps: WorkFileDeps = {}): Promise<LineMessage> {
  const ids = 'groupId' in target ? await filesOfSet(userId, target.groupId, jobId, deps)
    : (await (deps.files ?? heldFiles)(userId)).filter(file => file.id === target.fileId && file.jobId === jobId).map(file => file.id);
  if (!ids.length) return { type: 'text', text: 'ไม่พบไฟล์นี้แล้วครับ ส่งใหม่ได้เลย' };
  // Twice at most: the job may be saved from another device in between.
  for (let round = 0; round < 2; round += 1) {
    const found = await (deps.loadJob ?? duePaymentDependencies.loadJob)(userId, jobId), part = partsOf(found?.data).find(item => item.id === partId);
    if (!found || !part) return { type: 'text', text: 'ไม่พบงานย่อยนี้แล้วครับ ไฟล์ยังอยู่กับงานเหมือนเดิม' };
    const fresh = ids.filter(id => !part.files?.includes(id));
    if ((part.files?.length ?? 0) + fresh.length > PART_FILES_MAX) return { type: 'text', text: `${part.name} มีไฟล์ครบ ${PART_FILES_MAX} ไฟล์แล้วครับ ไฟล์นี้ยังอยู่กับงานเหมือนเดิม` };
    const without = partsOf(found.data).map(item => (item.id !== partId && item.files?.some(id => ids.includes(id)) ? { ...item, files: item.files.filter(id => !ids.includes(id)) } : item));
    const parts = editPart(without, partId, { files: [...(part.files ?? []), ...fresh] });
    if (await (deps.saveJob ?? duePaymentDependencies.saveJob)(userId, jobId, found.version, { ...found.data, parts })) return workFileKeptCard({ id: jobId, name: found.data.name }, ids.length, part.name);
  }
  return { type: 'text', text: 'งานนี้เพิ่งถูกแก้จากอีกเครื่อง กดเลือกอีกครั้งได้เลยครับ' };
}

/** Files sent in LINE within the day that no one has said where to keep, the newest first, for เลขา to put where the person says. */
export async function heldWorkFiles(userId: string, deps: WorkFileDeps = {}, now = new Date()): Promise<{ id: string; name: string; sent: string }[]> {
  return (await (deps.files ?? heldFiles)(userId)).filter(file => file.jobId === LINE_PENDING && now.getTime() - Date.parse(file.createdAt) < TTL_MS)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10)
    .map(file => { const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(file.createdAt)) / 60_000)); return { id: file.id, name: file.fileName, sent: minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago (${todayInBangkok(new Date(file.createdAt))})` }; });
}
/** The person's own files put with a job they told เลขา about. One that fails leaves the others kept. */
export async function keepWorkFiles(userId: string, fileIds: string[], job: { id: string; name: string; client?: string | null }, deps: WorkFileDeps = {}): Promise<void> {
  for (const id of fileIds) await (deps.keep ?? keepFile)(userId, id, job).catch(() => console.error('line-work-files: a file was not kept'));
}
