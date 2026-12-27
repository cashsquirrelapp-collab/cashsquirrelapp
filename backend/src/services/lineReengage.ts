import { REENGAGE_OFF, REENGAGE_ON, promoFor, type ReengageLine } from '../../../shared/reengage.js';
import { claimDelivery } from '../repositories/deliveries.js';
import { patchPrivate } from '../repositories/accounts.js';
import type { LineMessage, LineQuickReply } from './line.js';
import { lineAppLink } from './lineCards.js';
import { todayInBangkok } from './lineReminders.js';
import { linkedLineAccount } from './lineSession.js';
import { stagingLineAllowed } from '../security/staging.js';

// เลขาทักก่อน (shared/reengage.ts): the message, the taps under it, and the LINE visit stamp the job reads.

const say = (label: string, text: string) => ({ type: 'action' as const, action: { type: 'message' as const, label, text } });

/** A plain message, like a friend's, with taps that answer without the model: ส่งสลิป and บันทึก open their own cards
 *  (lineFeatureShortcuts.ts), and ไม่ต้องทักนะ stops these messages. */
export function buildReengageMessage(line: ReengageLine, options: { now: Date; streak: number }): LineMessage {
  const guide = line.guide ? lineAppLink(`/guides/${line.guide}`, 'อ่านบทความ') : undefined;
  const promo = promoFor(options.now, options.streak);
  const text = [line.text, guide ? guide.uri : '', promo ? promo.text : ''].filter(Boolean).join('\n\n');
  const items: LineQuickReply['items'] = [
    ...(guide ? [{ type: 'action' as const, action: { type: 'uri' as const, label: 'อ่านบทความ', uri: guide.uri } }] : []),
    say('ส่งสลิป', 'ส่งสลิป'),
    say('จดรายการ', 'บันทึก'),
    { type: 'action', action: { type: 'postback', label: 'ไม่ต้องทักนะ', data: REENGAGE_OFF, displayText: 'ไม่ต้องทักมาก่อนนะ' } },
  ];
  return { type: 'text', text, quickReply: { items } };
}

/** ไม่ต้องทักนะ / ทักได้นะ: saved on the account, said back plainly, with the way back. */
export async function handleReengageTap(lineUserId: string, data: string, deps = { linked: linkedLineAccount, patch: patchPrivate }): Promise<LineMessage | null> {
  if (data !== REENGAGE_OFF && data !== REENGAGE_ON) return null;
  const userId = await deps.linked(lineUserId);
  if (!userId) return null;
  const off = data === REENGAGE_OFF;
  await deps.patch(userId, { reengageOff: off });
  if (!off) return { type: 'text', text: 'ได้เลยครับ ถ้าไม่ได้เจอกันราว 3 สัปดาห์ กระรอกจะแวะมาทักสักครั้งนะครับ' };
  return {
    type: 'text', text: 'ได้ครับ กระรอกจะไม่ทักมาก่อนแล้ว การแจ้งเตือนเรื่องเงินที่ตั้งไว้ยังส่งตามปกติ อยากคุยหรือจดอะไร พิมพ์มาได้ทุกเมื่อครับ',
    quickReply: { items: [{ type: 'action', action: { type: 'postback', label: 'ทักได้นะ', data: REENGAGE_ON, displayText: 'ทักมาได้นะ' } }] },
  };
}

// The last LINE visit, at most once a day per LINE user: this Worker's memory first, then a delivery claim for the day,
// and only the first message of the day reads the link and writes the time (2 more requests).
const stampedToday = new Map<string, string>();

export async function stampLineSeen(lineUserId: string | undefined, now = new Date(), deps = { claim: claimDelivery, linked: linkedLineAccount, patch: patchPrivate }): Promise<void> {
  try {
    if (!lineUserId || !stagingLineAllowed(lineUserId)) return;
    const day = todayInBangkok(now);
    if (stampedToday.get(lineUserId) === day) return;
    stampedToday.set(lineUserId, day);
    if (stampedToday.size > 5000) stampedToday.clear();
    if (!await deps.claim(`line-seen:${lineUserId}:${day}`)) return;
    const userId = await deps.linked(lineUserId);
    if (userId) await deps.patch(userId, { lineSeenAt: now.toISOString() });
  } catch {
    console.error('line-webhook: the LINE visit could not be recorded');
  }
}
