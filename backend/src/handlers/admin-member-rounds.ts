import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { loadMemberRound, saveMemberRound } from '../repositories/memberRound.js';
import { systemRole } from '../repositories/roles.js';
import { canViewAdminAnalytics } from '../security/adminAnalyticsAccess.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { loadMemberPayments } from '../services/memberPayments.js';
import { isLucky, readMemberRound, roundPlaces, ROUND_LUCKY_MAX, ROUND_NAME_MAX } from '../../../shared/memberRound.js';

// รอบกิจกรรม (owner, 2026-12-05; shared/memberRound.ts). GET: the round the owner set (running, waiting or ended) and who
// holds which place in it for Pro and Plus, lucky numbers marked, so a prize goes to the right account. POST: start or
// change a round (name, start, end, extra lucky numbers), or end it. Owner-only; nothing but the setting is written.

const PLACES_SHOWN = 100;
const roundSchema = z.object({
  name: z.string().trim().min(1).max(ROUND_NAME_MAX),
  startsAt: z.string().refine(v => Number.isFinite(Date.parse(v))),
  endsAt: z.string().refine(v => Number.isFinite(Date.parse(v))),
  lucky: z.array(z.number().int().min(1).max(10_000_000)).max(ROUND_LUCKY_MAX).default([]),
}).strict();
const bodySchema = z.object({ round: roundSchema.nullable() }).strict();

async function emailOf(userId: string): Promise<string | null> {
  try {
    const { data } = await getSupabaseAdmin().auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch { return null; }
}

export default withGuard(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  if (!canViewAdminAnalytics(user, await systemRole(user.id))) throw new HttpError(403, 'หน้านี้เข้าถึงได้เฉพาะเจ้าของระบบเท่านั้น');
  await rateLimit(req.method === 'POST' ? 'admin-member-rounds-save' : 'admin-member-rounds', user.id, req.method === 'POST' ? 10 : 30, 60);
  if (req.method === 'POST') {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ข้อมูลรอบกิจกรรมไม่ถูกต้อง');
    let round = null;
    if (parsed.data.round) {
      const { name, startsAt, endsAt, lucky } = parsed.data.round;
      // The same start is an edit of the same round: it keeps its id, so a number already seen is not shown again.
      const current = (await loadMemberRound(true).catch(() => null))?.round;
      const id = current && Date.parse(current.startsAt) === Date.parse(startsAt) ? current.id : `r-${Date.now().toString(36)}`;
      round = readMemberRound({ id, name, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), lucky });
      if (!round) throw new HttpError(400, 'วันจบต้องอยู่หลังวันเริ่ม');
    }
    try { await saveMemberRound(user.id, round); }
    catch { throw new HttpError(503, 'บันทึกรอบกิจกรรมไม่สำเร็จ กรุณาลองใหม่'); }
  }
  const setting = await loadMemberRound(true).catch(() => null);
  const round = setting?.round ?? null;
  let places: Record<'pro' | 'plus', { no: number; email: string | null; paid_at: string; lucky: boolean }[]> = { pro: [], plus: [] };
  if (round) {
    const payments = await loadMemberPayments();
    const pick = async (tier: 'pro' | 'plus') => {
      const all = roundPlaces(payments, tier, round);
      const shown = all.filter(place => place.no <= PLACES_SHOWN || isLucky(place.no, round.lucky));
      return Promise.all(shown.map(async place => ({ no: place.no, email: await emailOf(place.user_id), paid_at: place.paid_at, lucky: isLucky(place.no, round.lucky) })));
    };
    places = { pro: await pick('pro'), plus: await pick('plus') };
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ round, places });
}, { csrf: true });
