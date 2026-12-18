import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { LINE_PENDING, type VaultFile } from '../../../shared/vault.js';
import type { LineMessage } from './line.js';
import { lineAppLink, lineCard, LINE_CARD_COLORS } from './lineCards.js';
import { deleteVaultFile, listVaultFiles, updateVaultFile } from './vault.js';

// ไฟล์งาน sent in LINE (owner, 2026-12-18: "เผื่อกูแนบไฟล์งานลงในไลน์ มันก็จะเอามาแนบใส่ตรง brief"): a picture that is not about
// money used to be thrown away; now, when the person has work in progress, one question asks which job it belongs to, and
// one tap keeps it with that job, where its page on ตารางงาน shows it beside the brief. It is kept as an ordinary file of
// คลังเอกสาร (kind `other` with the job on it). Nothing tapped, nothing kept: the morning clean-up takes it as before.
// Several pictures sent at once are asked about once, by the first of them, and go to the job together.

export interface WorkJob { id: string; name: string; client?: string | null; postDate?: string | null; isPosted?: boolean }
const JOB_ID = /^[A-Za-z0-9_-]{1,120}$/;
const JOBS_SHOWN = 6;
const FILE_KEY = 'lineWorkFile:';
const PICK_KEY = 'lineWorkSet:';
const TTL_MS = 24 * 60 * 60_000;

/** Work in progress a file can go to, the nearest delivery first. */
export function openWorkJobs(jobs: unknown): WorkJob[] {
  const day = (job: WorkJob) => (/^\d{4}-\d{2}-\d{2}/.test(job.postDate || '') ? job.postDate!.slice(0, 10) : '9999');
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

/** Kept: how many, with which job, and the way to its page. */
export function workFileKeptCard(job: { id: string; name: string }, count: number): LineMessage {
  return lineCard({
    compact: true, title: count > 1 ? `เก็บไฟล์งาน ${count} ไฟล์แล้ว` : 'เก็บไฟล์งานแล้ว', character: 'document',
    altText: `เก็บไฟล์งานไว้กับ ${job.name} แล้ว`.slice(0, 300),
    body: [{ type: 'text', text: job.name.slice(0, 200), size: 'sm', weight: 'bold', color: LINE_CARD_COLORS.text, wrap: true }],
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
  return count ? workFileKeptCard(job, count) : { type: 'text', text: 'ไม่พบรูปชุดนี้แล้วครับ ส่งใหม่ได้เลย' };
}
