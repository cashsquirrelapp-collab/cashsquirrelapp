import { inFreeTrial } from '../../../shared/trial.js';
import { PLAN_LIMITS, planTierOf, spaceLabel, type PlanTier } from '../../../shared/plans.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { User } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError } from '../http/guard.js';
import type { VercelRequest } from '../http/types.js';
import { stagingOwnerAccount } from '../repositories/stagingOwner.js';
import { LINE_PENDING, VAULT_DELETE_MAX, VAULT_EXT, VAULT_FREE_FILES, VAULT_KINDS, VAULT_MAX_BYTES, VAULT_MAX_FILES, cleanVaultFileName, fixedSlipSteps, sniffVaultMime, type VaultFile, type VaultKind } from '../../../shared/vault.js';

// Document vault storage. Files sit in a private bucket under the owning workspace's folder
// (user/<id>/… or group/<id>/…); every read and write goes through the API, which checks the
// signed-in user and their membership of the workspace first. Nothing in the bucket is public.

export const VAULT_BUCKET = 'document-vault';

export interface VaultScope { kind: 'user' | 'group'; id: string }

let bucketReady: Promise<void> | null = null;
export function ensureVaultBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const storage = getSupabaseAdmin().storage;
    const options = { public: false, fileSizeLimit: VAULT_MAX_BYTES, allowedMimeTypes: Object.keys(VAULT_EXT) };
    const found = await storage.getBucket(VAULT_BUCKET);
    if (found.error) {
      if (String(found.error.statusCode) !== '404' && !/not found/i.test(found.error.message)) throw found.error;
      const created = await storage.createBucket(VAULT_BUCKET, options);
      if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
    }
    const updated = await storage.updateBucket(VAULT_BUCKET, options);
    if (updated.error) throw updated.error;
  })().catch(error => { bucketReady = null; throw error; });
  return bucketReady;
}

/**
 * The plan an account has now (shared/plans.ts: Free / Plus / Pro): the staging owner, a trial and an admin grant count
 * as Pro; a paid period is Plus or Pro as the database names it; a ban or a removed grant is Free. Fails closed.
 */
export async function planTierForUser(user: Pick<User, 'id' | 'created_at'>): Promise<PlanTier> {
  if (await stagingOwnerAccount(user.id)) return 'pro';
  const { data, error } = await getSupabaseAdmin().from('subscriptions').select('status, plan, current_period_end').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  return planTierOf({ sub: data, trial: inFreeTrial(user.created_at) });
}

/** The 50 ทวิ follow-up: Plus and Pro (shared/plans.ts proReminders, owner 2026-12-03). Fails closed. */
export async function hasProAccess(user: User): Promise<boolean> {
  return PLAN_LIMITS[await planTierForUser(user)].proReminders;
}

/** The tax-season reminder: Pro only (shared/plans.ts taxReminder, owner 2026-12-04: "Plus อะเตือนภาษีไม่มี"). Fails closed. */
export async function hasTaxReminderAccess(user: User): Promise<boolean> {
  return PLAN_LIMITS[await planTierForUser(user)].taxReminder;
}

async function isGroupMember(userId: string, groupId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_group_members').select('user_id').eq('group_id', groupId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/** The workspace a request works in: the caller's own account, or a group they belong to. */
export async function resolveVaultScope(req: VercelRequest, user: User): Promise<VaultScope> {
  const groupId = req.headers['x-finance-group'];
  if (groupId === undefined) return { kind: 'user', id: user.id };
  if (typeof groupId !== 'string' || !z.uuid().safeParse(groupId).success) throw new HttpError(400, 'กลุ่มไม่ถูกต้อง');
  if (!(await isGroupMember(user.id, groupId))) throw new HttpError(403, 'คุณไม่ได้อยู่ในกลุ่มนี้');
  return { kind: 'group', id: groupId };
}

type Row = { id: string; user_id: string | null; group_id: string | null; kind: VaultKind; job_id: string | null; job_name: string | null; client: string | null; file_name: string; mime_type: VaultFile['mimeType']; size_bytes: number; storage_path: string; created_at: string };
const COLUMNS = 'id,user_id,group_id,kind,job_id,job_name,client,file_name,mime_type,size_bytes,storage_path,created_at';
const toFile = (row: Row): VaultFile => ({
  id: row.id, kind: row.kind, jobId: row.job_id, jobName: row.job_name, client: row.client,
  fileName: row.file_name, mimeType: row.mime_type, sizeBytes: row.size_bytes, createdAt: row.created_at,
});
const scopeColumn = (scope: VaultScope) => (scope.kind === 'user' ? 'user_id' : 'group_id');

/** `pending`: also the files sent in LINE that are not agreed to be kept yet (shared/vault.ts LINE_PENDING); hidden otherwise. */
export async function listVaultFiles(scope: VaultScope, options: { pending?: boolean } = {}): Promise<VaultFile[]> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files').select(COLUMNS)
    .eq(scopeColumn(scope), scope.id).order('created_at', { ascending: false }).limit(VAULT_MAX_FILES);
  if (error) throw error;
  return (data as Row[]).filter(row => options.pending || row.job_id !== LINE_PENDING).map(toFile);
}

export const vaultMetaSchema = z.object({
  kind: z.enum(VAULT_KINDS),
  jobId: z.string().trim().min(1).max(120).nullable().optional(),
  jobName: z.string().trim().max(200).nullable().optional(),
  client: z.string().trim().max(200).nullable().optional(),
  fileName: z.string().max(400),
}).strict();

/** `space`: the plan's room in bytes (shared/plans.ts: Free 100 MB, Plus 1 GB, Pro 5 GB); the upload is refused with 402
 * vault_free_full when the file would not fit. Without it, only the file ceiling applies. */
export async function storeVaultFile(scope: VaultScope, user: User, body: Buffer, meta: z.infer<typeof vaultMetaSchema>, space?: number): Promise<VaultFile> {
  if (!body.length) throw new HttpError(400, 'ไฟล์ว่างเปล่า');
  if (body.length > VAULT_MAX_BYTES) throw new HttpError(413, 'ไฟล์ใหญ่เกิน 10 MB');
  // Trust the bytes, not the name or the browser's type.
  const mime = sniffVaultMime(body.subarray(0, 16));
  if (!mime) throw new HttpError(415, 'รองรับเฉพาะ PDF, JPG, PNG และ WEBP');
  const admin = getSupabaseAdmin();
  // One read gives both the count and the space used (the vault keeps at most VAULT_MAX_FILES rows).
  const kept = await admin.from('cashflow_vault_files').select('size_bytes').eq(scopeColumn(scope), scope.id).limit(VAULT_MAX_FILES + 1);
  if (kept.error) throw kept.error;
  const rows = (kept.data ?? []) as { size_bytes: number | null }[];
  const count = rows.length;
  const used = rows.reduce((sum, row) => sum + (Number(row.size_bytes) || 0), 0);
  if (space !== undefined && used + body.length > space) {
    // Each plan is told what the next one up gives (owner, 2026-12-03: space, not a number of files).
    const next = space < PLAN_LIMITS.plus.vaultBytes ? `อัปเกรดเป็น Plus เพื่อเก็บได้ ${spaceLabel(PLAN_LIMITS.plus.vaultBytes)} หรือ Pro ${spaceLabel(PLAN_LIMITS.pro.vaultBytes)}`
      : space < PLAN_LIMITS.pro.vaultBytes ? `อัปเกรดเป็น Pro เพื่อเก็บได้ ${spaceLabel(PLAN_LIMITS.pro.vaultBytes)}` : 'กรุณาลบไฟล์ที่ไม่ใช้ก่อน';
    throw new HttpError(402, `คลังเอกสารใช้พื้นที่ครบ ${spaceLabel(space)} แล้ว ${next}`, 'vault_free_full');
  }
  if (count >= VAULT_MAX_FILES) throw new HttpError(409, 'คลังเอกสารเต็มแล้ว กรุณาลบไฟล์ที่ไม่ใช้ก่อน');
  const id = randomUUID();
  const path = `${scope.kind}/${scope.id}/${id}.${VAULT_EXT[mime]}`;
  // The bucket exists on every server that has kept a file before, so it is checked only when the upload says it is
  // missing (two calls fewer for every file; the server allows 50 for one message).
  let uploaded = await admin.storage.from(VAULT_BUCKET).upload(path, body, { contentType: mime, upsert: false });
  if (uploaded.error && /bucket not found/i.test(uploaded.error.message)) {
    await ensureVaultBucket();
    uploaded = await admin.storage.from(VAULT_BUCKET).upload(path, body, { contentType: mime, upsert: false });
  }
  if (uploaded.error) throw uploaded.error;
  const row = {
    id, user_id: scope.kind === 'user' ? scope.id : null, group_id: scope.kind === 'group' ? scope.id : null, uploaded_by: user.id,
    kind: meta.kind, job_id: meta.jobId || null, job_name: meta.jobName || null, client: meta.client || null,
    file_name: cleanVaultFileName(meta.fileName, mime), mime_type: mime, size_bytes: body.length, storage_path: path,
  };
  const inserted = await admin.from('cashflow_vault_files').insert(row).select(COLUMNS).single();
  if (inserted.error) {
    await admin.storage.from(VAULT_BUCKET).remove([path]);
    throw inserted.error;
  }
  return toFile(inserted.data as Row);
}

async function findInScope(scope: VaultScope, id: string): Promise<Row> {
  if (!z.uuid().safeParse(id).success) throw new HttpError(400, 'รหัสไฟล์ไม่ถูกต้อง');
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files').select(COLUMNS).eq('id', id).eq(scopeColumn(scope), scope.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, 'ไม่พบไฟล์');
  return data as Row;
}

export const vaultUpdateSchema = z.object({
  action: z.literal('update'),
  id: z.uuid(),
  kind: z.enum(VAULT_KINDS).optional(),
  jobId: z.string().trim().min(1).max(120).nullable().optional(),
  jobName: z.string().trim().max(200).nullable().optional(),
  client: z.string().trim().max(200).nullable().optional(),
}).strict();

export async function updateVaultFile(scope: VaultScope, input: z.infer<typeof vaultUpdateSchema>): Promise<VaultFile> {
  await findInScope(scope, input.id);
  const patch: Record<string, unknown> = {};
  if (input.kind) patch.kind = input.kind;
  if (input.jobId !== undefined) patch.job_id = input.jobId || null;
  if (input.jobName !== undefined) patch.job_name = input.jobName || null;
  if (input.client !== undefined) patch.client = input.client || null;
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files').update(patch).eq('id', input.id).eq(scopeColumn(scope), scope.id).select(COLUMNS).single();
  if (error) throw error;
  return toFile(data as Row);
}

export async function deleteVaultFile(scope: VaultScope, id: string): Promise<void> {
  const row = await findInScope(scope, id);
  const admin = getSupabaseAdmin();
  const removed = await admin.storage.from(VAULT_BUCKET).remove([row.storage_path]);
  if (removed.error && String(removed.error.statusCode) !== '404') throw removed.error;
  const { error } = await admin.from('cashflow_vault_files').delete().eq('id', id).eq(scopeColumn(scope), scope.id);
  if (error) throw error;
}

/**
 * Several files at once, from เลขา's ลบไฟล์ card (owner, 2026-12-05: "ให้เลขาลบสลิปได้เลย"): only files of this workspace,
 * one storage call and one row delete. Files only; no job or expense is touched. Ids not found here are counted, not
 * an error, so a second press of the same button deletes nothing more.
 */
export async function deleteVaultFiles(scope: VaultScope, ids: string[]): Promise<{ deleted: number; missing: number }> {
  const wanted = [...new Set(ids.filter(id => z.uuid().safeParse(id).success))].slice(0, VAULT_DELETE_MAX);
  if (!wanted.length) return { deleted: 0, missing: ids.length };
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('cashflow_vault_files').select('id, storage_path').in('id', wanted).eq(scopeColumn(scope), scope.id);
  if (error) throw error;
  const rows = (data ?? []) as { id: string; storage_path: string }[];
  if (!rows.length) return { deleted: 0, missing: wanted.length };
  const removed = await admin.storage.from(VAULT_BUCKET).remove(rows.map(row => row.storage_path));
  if (removed.error && String(removed.error.statusCode) !== '404') throw removed.error;
  const gone = await admin.from('cashflow_vault_files').delete().in('id', rows.map(row => row.id)).eq(scopeColumn(scope), scope.id);
  if (gone.error) throw gone.error;
  return { deleted: rows.length, missing: wanted.length - rows.length };
}

/** The slips kept with an expense (kind 'expense', linked by the expense id), deleted with it (owner, 2026-12-05: "ถ้ากูลบออก
 *  รูปภาพก็ต้องออกด้วย"). Returns how many went; a file that cannot be removed stays and can be deleted in คลังเอกสาร. */
/** The files kept with a job (linked by its id), deleted with it (owner, 2026-12-06: "ถ้ากูลบ ... มันไม่ลบออกพร้อมกันเอง กูต้อง
 *  เข้ามาลบในคลังเองอีกรอบนึง"). Returns how many went. */
export async function deleteJobFiles(userId: string, jobId: string): Promise<number> {
  if (!jobId || jobId === LINE_PENDING) return 0;
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files').select('id').eq('user_id', userId).eq('job_id', jobId);
  if (error) throw error;
  let removed = 0;
  for (const row of (data ?? []) as { id: string }[]) {
    try { await deleteVaultFile({ kind: 'user', id: userId }, row.id); removed += 1; } catch { /* stays in คลังเอกสาร */ }
  }
  return removed;
}

export async function deleteExpenseSlips(userId: string, expenseId: string): Promise<number> {
  if (!expenseId) return 0;
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files').select('id').eq('user_id', userId).eq('kind', 'expense').eq('job_id', expenseId);
  if (error) throw error;
  let removed = 0;
  for (const row of (data ?? []) as { id: string }[]) {
    try { await deleteVaultFile({ kind: 'user', id: userId }, row.id); removed += 1; } catch { /* stays in คลังเอกสาร */ }
  }
  return removed;
}

/**
 * Slips of fixed monthly costs taken out of the list (owner, 2026-12-05: "ลบสลิปรายจ่ายประจำตอนลบรายการด้วย"), after เลขา
 * changed the list: deleted, or moved to the month's recorded expense / the same cost's new id (shared/vault.ts).
 */
export async function settleFixedCostSlips(userId: string, items: { id: string; name: string }[]): Promise<{ deleted: number; moved: number }> {
  const scope: VaultScope = { kind: 'user', id: userId };
  const files = await listVaultFiles(scope);
  if (!files.some(file => file.kind === 'expense' && file.jobId?.startsWith('fixed-'))) return { deleted: 0, moved: 0 };
  const { data, error } = await getSupabaseAdmin().from('cashflow_expenses').select('data').eq('user_id', userId);
  if (error) throw error;
  const expenses = ((data ?? []) as { data: { id?: string; name?: string; date?: string } }[]).map(row => row.data ?? {});
  const steps = fixedSlipSteps(files, items, expenses);
  let moved = 0;
  for (const step of steps) {
    if (!step.relink) continue;
    try { await updateVaultFile(scope, { action: 'update', id: step.fileId, jobId: step.relink.jobId, jobName: step.relink.jobName }); moved += 1; } catch { /* stays where it was */ }
  }
  const gone = steps.filter(step => !step.relink).map(step => step.fileId);
  const { deleted } = gone.length ? await deleteVaultFiles(scope, gone) : { deleted: 0 };
  return { deleted, moved };
}

/** A file the signed-in user may open: theirs, or their group's. */
export async function readableVaultFile(user: User, id: string): Promise<{ row: Row; body: Buffer }> {
  if (!z.uuid().safeParse(id).success) throw new HttpError(400, 'รหัสไฟล์ไม่ถูกต้อง');
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('cashflow_vault_files').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  const row = data as Row | null;
  const allowed = row && (row.user_id === user.id || (row.group_id && await isGroupMember(user.id, row.group_id)));
  if (!row || !allowed) throw new HttpError(404, 'ไม่พบไฟล์');
  const downloaded = await admin.storage.from(VAULT_BUCKET).download(row.storage_path);
  if (downloaded.error || !downloaded.data) throw new HttpError(404, 'ไม่พบไฟล์');
  const body = Buffer.from(await downloaded.data.arrayBuffer());
  if (body.length > VAULT_MAX_BYTES) throw new HttpError(502, 'File too large');
  return { row, body };
}

/** Remove every stored file under a workspace folder (account or group deletion). */
export async function removeVaultFolder(kind: 'user' | 'group', id: string): Promise<void> {
  const storage = getSupabaseAdmin().storage.from(VAULT_BUCKET);
  const folder = `${kind}/${id}`;
  while (true) {
    const listed = await storage.list(folder, { limit: 100 });
    if (listed.error) {
      if (String(listed.error.statusCode) === '404' || /not found/i.test(listed.error.message)) return;
      throw listed.error;
    }
    const paths = (listed.data || []).filter(item => item.name && !item.name.startsWith('.')).map(item => `${folder}/${item.name}`);
    if (!paths.length) return;
    const removed = await storage.remove(paths);
    if (removed.error) throw removed.error;
    if (paths.length < 100) return;
  }
}
