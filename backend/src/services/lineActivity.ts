import { createHmac } from 'node:crypto';
import { sessionSecret } from '../config/env.js';
import { claimDelivery } from '../repositories/deliveries.js';
import { stagingLineAllowed } from '../security/staging.js';
import { bangkokDay, lineActivityKey, type LineKind } from '../../../shared/lineActivity.js';

// One row per LINE event for the admin's LINE view (shared/lineActivity.ts): written beside the answer, never before it,
// and a failure is only logged. The LINE user is a keyed hash, so the row says nothing on its own.

/** The keyed hash a LINE user's activity rows carry (24 hex characters). */
export const lineKeyOf = (lineUserId: string) => createHmac('sha256', sessionSecret()).update(`line-activity:${lineUserId}`).digest('hex').slice(0, 24);

interface EventLike { type: string; webhookEventId?: string; source?: { type: string; userId?: string }; message?: { type: string } }

/** What kind of event this is for the counts, or null for one that is not a person's own (group chats, unknown). */
export function lineEventKind(event: EventLike): LineKind | null {
  if (event.source?.type !== 'user' || !event.source.userId) return null;
  if (event.type === 'postback') return 'tap';
  if (event.type === 'follow') return 'follow';
  if (event.type === 'unfollow') return 'unfollow';
  if (event.type !== 'message') return null;
  const type = event.message?.type;
  return type === 'text' || type === 'image' || type === 'file' || type === 'audio' || type === 'video' || type === 'sticker' || type === 'location' ? type : null;
}

/** Records one event (a redelivered event claims the same key, so it is counted once). */
export async function recordLineEvent(event: EventLike, now = new Date(), deps = { claim: claimDelivery, key: lineKeyOf }): Promise<void> {
  try {
    const kind = lineEventKind(event);
    const lineUserId = event.source?.userId;
    if (!kind || !lineUserId || !event.webhookEventId || !stagingLineAllowed(lineUserId)) return;
    await deps.claim(lineActivityKey(bangkokDay(now.getTime()), kind, deps.key(lineUserId), event.webhookEventId));
  } catch {
    console.error('line-webhook: the LINE event could not be counted');
  }
}
