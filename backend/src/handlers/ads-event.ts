import { z } from 'zod';
import { AD_EVENTS, AD_EVENT_ID, adValueOf, pixelOn } from '../../../shared/ads.js';
import { paidTierOfPlan, planTierOf } from '../../../shared/plans.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { patchPrivate } from '../repositories/accounts.js';
import { clientIp } from '../security/ingress.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { sendConversion } from '../services/metaConversions.js';

// POST: the browser saw an ad event happen (services/metaPixel.ts) and the visitor allowed ad cookies; the server checks
// it really happened before telling Meta (shared/ads.ts). An account counts once, within a day of being made; a plan
// counts once per paid period, and only while it is paid (an admin grant never counts). Off (answers sent: false)
// until the owner sets the Pixel ID and the Worker secret META_CAPI_TOKEN.

const bodySchema = z.object({
  event: z.enum(AD_EVENTS),
  eventId: z.string().regex(AD_EVENT_ID),
  fbp: z.string().regex(/^fb\.\d\.\d{10,16}\.[\w-]{1,40}$/).optional(),
  fbc: z.string().regex(/^fb\.\d\.\d{10,16}\.[\w-]{1,500}$/).optional(),
  page: z.string().regex(/^\/[\w\-/]{0,200}$/).optional(),
}).strict();

const DAY = 24 * 3600_000;
type Sent = { signup?: string; subscribe?: string };

export interface AdsEventDeps {
  sent?: (userId: string) => Promise<Sent>;
  keep?: (userId: string, sent: Sent) => Promise<void>;
  subscription?: (userId: string) => Promise<{ status?: string | null; plan?: string | null; current_period_end?: string | null } | null>;
  send?: typeof sendConversion;
  token?: () => string | undefined;
  pixel?: () => boolean;
  now?: () => number;
  /** Tests: the signed-in account and the rate limit. */
  auth?: (req: Parameters<typeof requireUser>[0], res: Parameters<typeof requireUser>[1]) => Promise<{ id: string; email?: string | null; created_at: string }>;
  limit?: typeof rateLimit;
}

async function readSent(userId: string): Promise<Sent> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('ads:data->adsSent').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const ads = (data as { ads?: unknown } | null)?.ads;
  return ads && typeof ads === 'object' ? ads as Sent : {};
}
async function readSubscription(userId: string) {
  const { data, error } = await getSupabaseAdmin().from('subscriptions').select('status, plan, current_period_end').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export function adsEventHandler(deps: AdsEventDeps = {}) {
  return withGuard(async (req, res) => {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const user = await (deps.auth ?? requireUser)(req, res);
    if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
    const token = (deps.token ?? (() => process.env.META_CAPI_TOKEN))();
    if (!(deps.pixel ?? pixelOn)() || !token) { res.json({ sent: false }); return; }
    await (deps.limit ?? rateLimit)('ads-event', user.id, 10, 3600);
    const now = (deps.now ?? Date.now)();
    const { event, eventId, fbp, fbc, page } = parsed.data;
    const sent = await (deps.sent ?? readSent)(user.id);
    let value: number | undefined;
    let mark: Sent;
    if (event === 'CompleteRegistration') {
      const made = new Date(user.created_at).getTime();
      if (sent.signup || !Number.isFinite(made) || now - made > DAY) { res.json({ sent: false }); return; }
      mark = { ...sent, signup: new Date(now).toISOString() };
    } else {
      const sub = await (deps.subscription ?? readSubscription)(user.id);
      const tier = planTierOf({ sub, now });
      const period = `${sub?.plan}:${sub?.current_period_end}`;
      if (tier === 'free' || sub?.plan === 'admin_grant' || sent.subscribe === period) { res.json({ sent: false }); return; }
      value = adValueOf(paidTierOfPlan(sub?.plan), now);
      mark = { ...sent, subscribe: period };
    }
    const ok = await (deps.send ?? sendConversion)({ event, eventId, userId: user.id, email: user.email, ip: clientIp(req),
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined, fbp, fbc, page, value, now }, token)
      .catch(() => { console.error('ads-event: the event was not sent'); return false; });
    if (ok) await (deps.keep ?? ((userId, adsSent) => patchPrivate(userId, { adsSent })))(user.id, mark).catch(() => console.error('ads-event: sent, not noted'));
    res.json({ sent: ok });
  }, { csrf: true });
}

export default adsEventHandler();
