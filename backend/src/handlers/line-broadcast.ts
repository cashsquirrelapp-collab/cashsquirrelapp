import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { REENGAGE_OFF } from '../../../shared/reengage.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { patchPrivate } from '../repositories/accounts.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { systemRole } from '../repositories/roles.js';
import { canViewAdminAnalytics } from '../security/adminAnalyticsAccess.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { stagingLineAllowed } from '../security/staging.js';
import type { LineMessage } from '../services/line.js';
import { toneLineMessage } from '../services/lineTone.js';

// ส่งทาง LINE (owner, 2026-12-07: "พิมพ์ข้อความผ่านตรงแอดมินแล้วก็ส่งผ่านไลน์ได้อัตโนมัติ"): the owner types one message on the
// admin page and it goes to every account linked to LINE, as เลขา's own message. GET: how many would get it, and what was
// sent before. POST: send, after the page showed that number and the owner confirmed. Owner only (every message costs the
// OA's monthly allowance and cannot be taken back). Accounts paused or closing, and those that said ไม่ต้องทัก, are left out.
// LINE takes up to 500 people per multicast, so a few requests reach everyone.

export const LINE_BROADCAST_MAX = 1000;
const MULTICAST = 500;
const HISTORY = 20;
const sendSchema = z.object({ action: z.literal('send'), id: z.uuid(), body: z.string().trim().min(1).max(LINE_BROADCAST_MAX), expected: z.number().int().min(0) }).strict();

export interface LineBroadcastRecord { id: string; body: string; at: string; recipients: number; delivered: number }

export function buildLineBroadcastMessage(body: string): LineMessage {
  return {
    type: 'text', text: body,
    quickReply: { items: [
      { type: 'action', action: { type: 'message', label: 'ส่งสลิป', text: 'ส่งสลิป' } },
      { type: 'action', action: { type: 'message', label: 'จดรายการ', text: 'บันทึก' } },
      { type: 'action', action: { type: 'postback', label: 'ไม่ต้องทักนะ', data: REENGAGE_OFF, displayText: 'ไม่ต้องทักมาก่อนนะ' } },
    ] },
  };
}

type Db = ReturnType<typeof getSupabaseAdmin>;

/** LINE users of accounts that may get it: linked, not paused or closing, not asked to stop. */
export async function lineBroadcastRecipients(db: Db): Promise<string[]> {
  const rows: { user_id: string; notif_settings: { lineUserId?: string | null; reengageOff?: boolean } | null }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await db.from('cashflow_account_snapshot').select('user_id,notif_settings').not('notif_settings->>lineUserId', 'is', null)
      .order('user_id').range(offset, offset + 999);
    if (page.error) throw page.error;
    rows.push(...((page.data ?? []) as typeof rows));
    if ((page.data ?? []).length < 1000) break;
  }
  const pauses = await db.from('cashflow_account_pauses').select('user_id').limit(10_000);
  if (pauses.error) throw pauses.error;
  const paused = new Set(((pauses.data ?? []) as { user_id: string }[]).map(row => row.user_id));
  const ids = rows.filter(row => !paused.has(row.user_id) && row.notif_settings?.reengageOff !== true)
    .map(row => row.notif_settings?.lineUserId ?? '').filter(id => /^U[0-9a-f]{32}$/.test(id) && stagingLineAllowed(id));
  return [...new Set(ids)];
}

/** One multicast, tried twice with the same retry key (LINE then never sends it twice). */
async function multicast(to: string[], message: LineMessage, token: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const key = randomUUID();
  const body = JSON.stringify({ to, messages: [toneLineMessage(message)] });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetcher('https://api.line.me/v2/bot/message/multicast', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Line-Retry-Key': key },
        signal: AbortSignal.timeout(15000), body,
      });
      if (response.ok || (response.status === 409 && response.headers.has('x-line-accepted-request-id'))) return true;
      if (response.status >= 400 && response.status < 500) return false;
    } catch { /* tried again below */ }
  }
  return false;
}

async function history(db: Db, userId: string): Promise<LineBroadcastRecord[]> {
  const result = await db.from('cashflow_private_state').select('value:data->lineBroadcasts').eq('user_id', userId).maybeSingle();
  if (result.error) throw result.error;
  const value = (result.data as { value?: unknown } | null)?.value;
  return Array.isArray(value) ? (value as LineBroadcastRecord[]).filter(item => item && typeof item.id === 'string').slice(0, HISTORY) : [];
}

export default withGuard(async (req, res) => {
  if (!['GET', 'POST'].includes(req.method || '')) throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  if (!canViewAdminAnalytics(user, await systemRole(user.id))) throw new HttpError(403, 'ส่งทาง LINE ได้เฉพาะเจ้าของระบบเท่านั้น');
  const db = getSupabaseAdmin();

  if (req.method === 'GET') {
    await rateLimit('line-broadcast-read', user.id, 30, 60);
    const [recipients, sent] = await Promise.all([lineBroadcastRecipients(db), history(db, user.id)]);
    res.json({ recipients: recipients.length, history: sent });
    return;
  }

  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, `กรุณาพิมพ์ข้อความไม่เกิน ${LINE_BROADCAST_MAX.toLocaleString('th-TH')} ตัวอักษร`);
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) throw new HttpError(503, 'ยังไม่ได้ตั้งค่า LINE');
  await rateLimit('line-broadcast-send', user.id, 5, 3600);
  const recipients = await lineBroadcastRecipients(db);
  // The number the owner confirmed must still be right: if many more joined since, show the new number first.
  if (recipients.length > parsed.data.expected + 5) throw new HttpError(409, `จำนวนผู้รับเปลี่ยนเป็น ${recipients.length} คน กรุณากดส่งอีกครั้ง`);
  // The same send (a double tap, a retried request) goes out once.
  const claimKey = `line-broadcast:${parsed.data.id}`;
  if (!await claimDelivery(claimKey)) throw new HttpError(409, 'ข้อความนี้ส่งไปแล้ว');
  const message = buildLineBroadcastMessage(parsed.data.body);
  let delivered = 0;
  for (let at = 0; at < recipients.length; at += MULTICAST) {
    const part = recipients.slice(at, at + MULTICAST);
    if (await multicast(part, message, token)) delivered += part.length;
  }
  if (recipients.length && !delivered) {
    await releaseDelivery(claimKey).catch(() => undefined);
    throw new HttpError(502, 'LINE ไม่รับข้อความ กรุณาลองใหม่อีกครั้ง หรือตรวจโควตาข้อความใน LINE OA Manager');
  }
  const record: LineBroadcastRecord = { id: parsed.data.id, body: parsed.data.body, at: new Date().toISOString(), recipients: recipients.length, delivered };
  try { await patchPrivate(user.id, { lineBroadcasts: [record, ...(await history(db, user.id))].slice(0, HISTORY) }); }
  catch { console.error('line-broadcast: sent, but the history could not be saved'); }
  res.status(201).json({ ok: true, ...record });
}, { csrf: true });
