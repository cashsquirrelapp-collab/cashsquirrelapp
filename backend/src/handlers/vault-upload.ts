import { withGuard, HttpError, readRawBody } from '../http/guard.js';
import { requireUser } from '../security/session.js';
import { rateLimit } from '../security/rateLimit.js';
import { resolveVaultScope, storeVaultFile, vaultMetaSchema } from '../services/vault.js';
import { limitTierForUser } from '../services/licence.js';
import { VAULT_MAX_BYTES } from '../../../shared/vault.js';
import { PLAN_LIMITS } from '../../../shared/plans.js';

// Upload one file to the document vault. The body is the raw file; what it is (kind, linked job,
// original name) travels in the X-Vault-Meta header as URI-encoded JSON. Each plan keeps its own number of files
// (shared/plans.ts: Free 5, Plus 50, Pro without limit; owner, 2026-10-31 and 2026-11-15).
export default withGuard(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  const scope = await resolveVaultScope(req, user);
  await rateLimit('vault-upload', user.id, 30, 60);
  const maxFiles = PLAN_LIMITS[await limitTierForUser(user)].vaultBytes;
  let meta: unknown;
  try { meta = JSON.parse(decodeURIComponent(String(req.headers['x-vault-meta'] || ''))); }
  catch { throw new HttpError(400, 'ข้อมูลไฟล์ไม่ถูกต้อง'); }
  const parsed = vaultMetaSchema.safeParse(meta);
  if (!parsed.success) throw new HttpError(400, 'ข้อมูลไฟล์ไม่ถูกต้อง');
  const body = await readRawBody(req, VAULT_MAX_BYTES);
  const file = await storeVaultFile(scope, user, body, parsed.data, maxFiles);
  // A 50 ทวิ uploaded for a job: the job's row in the connected sheet says ได้แล้ว (owner, 2026-12-17).
  if (scope.kind === 'user' && file.kind === 'wht50' && file.jobId) await (await import('../services/sheetWrite.js')).syncSheetDocsIfOn(scope.id, [file.jobId]);
  res.status(201).json({ file });
});
