import { z } from 'zod';
import { aiConfig } from '../ai/config.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { systemRole } from '../repositories/roles.js';
import { canViewAdminAnalytics } from '../security/adminAnalyticsAccess.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { loadCostSettings } from '../services/adminProfitReportRun.js';
import { balanceAfterTopUp, loadCreditSnapshot, topUpNote } from '../services/aiCredit.js';
import { anthropicSpendReader } from '../services/anthropicCost.js';
import { googleSpendReader } from '../services/geminiCost.js';
import { loadSmartSwitch, saveSmartSwitch } from '../repositories/aiSwitch.js';
import { proTokenLimits } from '../services/proTokens.js';

// The admin page's AI credit and reserve (owner, 2026-10-25). GET: each provider's credit left, days left at the recent
// pace, the reserve for 30 days and what to top up; Anthropic's spend comes from its own cost report when
// ANTHROPIC_ADMIN_KEY is set (2026-12-08). POST: the owner records a top-up (the amount added), or once the balance the
// provider's console shows, or turns the owner's button on or off (2026-11-12: Claude answers every message
// while Gemini is out of credit; repositories/aiSwitch.ts). Owner-only; nothing else is written.

const bodySchema = z.object({
  provider: z.enum(['anthropic', 'google']),
  balanceUsd: z.number().finite().min(0).max(999_999),
  note: z.string().trim().max(200).optional(),
}).strict();
const switchSchema = z.object({ smartForLight: z.boolean() }).strict();
/** A top-up (owner, 2026-12-08): only the amount added; the balance after it is worked out here. */
const topUpSchema = z.object({ provider: z.enum(['anthropic', 'google']), topUpUsd: z.number().finite().gt(0).max(99_999) }).strict();

export default withGuard(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  if (!canViewAdminAnalytics(user, await systemRole(user.id))) throw new HttpError(403, 'หน้านี้เข้าถึงได้เฉพาะเจ้าของระบบเท่านั้น');
  await rateLimit(req.method === 'POST' ? 'admin-ai-credit-save' : 'admin-ai-credit', user.id, req.method === 'POST' ? 10 : 30, 60);
  const db = getSupabaseAdmin();
  const settings = aiConfig(process.env);
  const smartReady = Boolean(settings.smartModel && settings.anthropicKey);
  const turned = req.method === 'POST' ? switchSchema.safeParse(req.body) : null;
  const toppedUp = req.method === 'POST' && !turned?.success ? topUpSchema.safeParse(req.body) : null;
  const snapshotExtra = { dailyCapUsd: settings.dailyCostCapUsd, payingMembers: null, proTokens: settings.proTokensPerCycle, tokenUsd: settings.tokenUsd, anthropicSpend: anthropicSpendReader(), googleSpend: googleSpendReader() };
  if (toppedUp?.success) {
    // What is left now (from the real spend where it can be read), plus the amount added.
    let remainingMicro: number | null = null;
    try {
      const before = await loadCreditSnapshot(db, new Date(), { ...snapshotExtra, rate4: null });
      remainingMicro = before.providers.find(item => item.provider === toppedUp.data.provider)?.remainingMicro ?? null;
    } catch (error) {
      throw new HttpError(503, (error as Error).message === 'sql_not_run' ? 'ยังไม่ได้รัน SQL ของส่วนเครดิต AI' : 'อ่านยอดคงเหลือไม่ได้ในตอนนี้ กรุณาลองใหม่');
    }
    const saved = await db.from('cashflow_admin_ai_credit').insert({
      provider: toppedUp.data.provider, balance_usd: balanceAfterTopUp(remainingMicro, toppedUp.data.topUpUsd).toFixed(4), note: topUpNote(toppedUp.data.topUpUsd), created_by: user.id,
    });
    if (saved.error) throw new HttpError(503, 'บันทึกยอดที่เติมไม่สำเร็จ');
  } else if (turned?.success) {
    // Turning it on needs Claude's key; turning it off always works.
    if (turned.data.smartForLight && !smartReady) throw new HttpError(409, 'ยังไม่ได้ตั้งคีย์ของ Claude จึงสลับไม่ได้');
    try { await saveSmartSwitch(user.id, turned.data.smartForLight); }
    catch { throw new HttpError(503, 'บันทึกการสลับไม่สำเร็จ กรุณาลองใหม่'); }
  } else if (req.method === 'POST') {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ยอดเครดิตไม่ถูกต้อง');
    const saved = await db.from('cashflow_admin_ai_credit').insert({
      provider: parsed.data.provider, balance_usd: parsed.data.balanceUsd.toFixed(4), note: parsed.data.note || null, created_by: user.id,
    });
    if (saved.error) throw new HttpError(503, saved.error.code === '42P01' || saved.error.code === 'PGRST205' ? 'ยังไม่ได้รัน SQL ของส่วนเครดิต AI' : 'บันทึกยอดเครดิตไม่สำเร็จ');
  }
  const rate4 = (await loadCostSettings(db).catch(() => null))?.settings.rate4 ?? null;
  try {
    const now = new Date();
    const [snapshot, limits, smartSwitch] = await Promise.all([
      loadCreditSnapshot(db, now, { ...snapshotExtra, rate4 }),
      proTokenLimits(db, now).catch(() => null),
      loadSmartSwitch(true).catch(() => null),
    ]);
    // Members on a paid plan have that plan's tokens (shared/proTokens.ts); everyone else the default allowance.
    const planned = limits ? { planTokens: [...limits.values()].reduce((sum, tokens) => sum + tokens, 0), planAccounts: limits.size } : {};
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ...snapshot, allowance: { proTokens: settings.proTokensPerCycle, tokenUsd: settings.tokenUsd, ...planned },
      smartSwitch: { on: smartSwitch?.on === true, at: smartSwitch?.at ?? null, ready: smartReady, read: smartSwitch !== null } });
  } catch (error) {
    throw new HttpError(503, (error as Error).message === 'sql_not_run' ? 'ยังไม่ได้รัน SQL ของส่วนเครดิต AI' : 'อ่านข้อมูลเครดิต AI ไม่ได้ในตอนนี้');
  }
});
