import type { PaidTier } from '../../../shared/plans.js';

// "สมาชิก Pro คนที่ N" on the member card after paying (owner, 2026-12-05: "ระบุด้วยว่าคุณเป็นคนที่เติมโปรคนที่เท่าไหร่ ...
// โปรคนแรกของแอป"). N is the account's place among everyone who has paid for that plan, by the time of their first
// paid order for it; orders before Plus existed carry no tier and are Pro. An account that never paid for the plan
// (an admin grant, a trial) has no number.
export type PaidOrderRow = { user_id: string; tier: string | null; paid_at: string | null };

export function memberNumber(rows: readonly PaidOrderRow[], userId: string, tier: PaidTier): number | null {
  const first = new Map<string, number>();
  for (const row of rows) {
    if ((row.tier === 'plus' ? 'plus' : 'pro') !== tier || !row.paid_at) continue;
    const at = Date.parse(row.paid_at);
    if (!Number.isFinite(at)) continue;
    const seen = first.get(row.user_id);
    if (seen === undefined || at < seen) first.set(row.user_id, at);
  }
  const mine = first.get(userId);
  if (mine === undefined) return null;
  let place = 1;
  for (const [other, at] of first) if (other !== userId && (at < mine || (at === mine && other < userId))) place += 1;
  return place;
}
