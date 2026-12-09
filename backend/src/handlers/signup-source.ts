import { z } from 'zod';
import { SIGNUP_SOURCE_PATTERN } from '../../../shared/signupSource.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';

// POST: a new account names the campaign that brought it (shared/signupSource.ts). Kept once, only within a day of the
// account being made, in app_metadata, which only the server can write; the admin's live sign-ups read it.

const bodySchema = z.object({
  source: z.string().regex(SIGNUP_SOURCE_PATTERN),
  campaign: z.string().regex(SIGNUP_SOURCE_PATTERN).optional(),
}).strict();

const DAY = 24 * 3600_000;
type Account = { id: string; created_at: string; app_metadata?: Record<string, unknown> | null };

export interface SignupSourceDeps {
  auth?: (req: Parameters<typeof requireUser>[0], res: Parameters<typeof requireUser>[1]) => Promise<Account>;
  limit?: typeof rateLimit;
  save?: (userId: string, appMetadata: Record<string, unknown>) => Promise<void>;
  now?: () => number;
}

async function saveAppMetadata(userId: string, appMetadata: Record<string, unknown>) {
  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(userId, { app_metadata: appMetadata });
  if (error) throw error;
}

export function signupSourceHandler(deps: SignupSourceDeps = {}) {
  return withGuard(async (req, res) => {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const user = await (deps.auth ?? requireUser)(req, res);
    if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
    await (deps.limit ?? rateLimit)('signup-source', user.id, 5, 3600);
    const now = (deps.now ?? Date.now)();
    const made = new Date(user.created_at).getTime();
    if (!Number.isFinite(made) || now - made > DAY || user.app_metadata?.signup_source) { res.json({ kept: false }); return; }
    const { source, campaign } = parsed.data;
    await (deps.save ?? saveAppMetadata)(user.id, { ...(user.app_metadata || {}), signup_source: { source, ...(campaign ? { campaign } : {}), at: new Date(now).toISOString() } });
    res.json({ kept: true });
  }, { csrf: true });
}

export default signupSourceHandler();
