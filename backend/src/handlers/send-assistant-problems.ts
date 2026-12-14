import type { VercelRequest, VercelResponse } from '../http/types.js';
import { HttpError } from '../http/guard.js';
import { appOrigin, required } from '../config/env.js';
import { assertCronAuthorized } from '../security/cronAuth.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { ownerDeliveryDeps } from '../services/ownerAlerts.js';
import { adminRecipients, retryKey, type DeliveryDeps } from '../services/adminProfitReportRun.js';
import { loadProblemReport, pruneProblemWords } from '../services/assistantProblems.js';
import type { LineMessage } from '../services/line.js';
import { problemDigest, type ProblemReport } from '../../../shared/assistantProblems.js';
import { bangkokDay } from '../../../shared/lineActivity.js';

// ปัญหาเลขา's daily LINE message (owner, 2026-12-14: "อัตโนมัติมีการแจ้งเตือนว่าวันนี้พิมพ์แล้วติดปัญหา ไม่เข้าใจ ไม่ได้การ์ด
// ไม่ได้ตามที่สั่ง"): at 20:10 Bangkok, a minute of its own (cloudflare/schedule.ts), the last 24 hours are read
// (services/assistantProblems.ts) and, when anything went wrong, the owner's LINE gets one message: counts, three examples
// and the admin page's link. Once a day (its delivery claim), so LINE's monthly quota holds. Then the words older than 30
// days are removed, a few rows a run. About 15 of the run's 50 outside calls.

/** The owner hears once a day; never throws. */
export async function sendProblemDigest(report: ProblemReport, deps: DeliveryDeps, now: Date): Promise<'sent' | 'skipped' | 'failed'> {
  try {
    const key = `assistant-problems:${bangkokDay(now.getTime())}`;
    const recipients = await adminRecipients(deps);
    if (!recipients.length || !deps.token || !(await deps.claim(key))) return 'skipped';
    const message: LineMessage = { type: 'text', text: problemDigest(report, appOrigin()) };
    const outcomes = await Promise.all(recipients.map(recipient => deps.push(recipient.lineUserId, message, retryKey(key, recipient.userId)).catch(() => 'failed' as const)));
    return outcomes.some(outcome => outcome === 'accepted') ? 'sent' : 'failed';
  } catch (error) {
    console.warn('assistant-problems: the owner was not told', (error as Error)?.message?.slice(0, 80));
    return 'failed';
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  assertCronAuthorized(req, required('CRON_SECRET'));
  res.setHeader('Cache-Control', 'no-store');
  const now = new Date();
  const db = getSupabaseAdmin();
  const report = await loadProblemReport(db, { days: 1, now });
  const sent = report.total ? await sendProblemDigest(report, ownerDeliveryDeps(now), now) : 'none';
  const pruned = await pruneProblemWords(db, now).catch(error => {
    console.error('assistant-problems: old words not removed', (error as Error)?.message?.slice(0, 80));
    return { cleared: 0, more: false };
  });
  res.json({ problems: report.total, counts: report.counts, sent, cleared: pruned.cleared, more: pruned.more });
}
