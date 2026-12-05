// Member numbers after paying (owner, 2026-12-05).
//  - The member number is for ever: the account's place among everyone who has paid for the plan, by its first payment
//    (backend/src/services/memberNumber.ts). Renewing, a longer period or coming back later keeps it.
//  - An event round ("รอบกิจกรรม") is the owner's: a name and a start and end the owner sets in the admin page. While one
//    runs, everyone who pays for the plan in it (new members and renewals alike) gets a round number counted from 1, by
//    their first payment in the round; one number per account per round, and a refunded payment gives none. The owner
//    wanted numbers worth a prize ("ใครที่รันได้ 999 หรือ 99 หรือเลข 9 จะมีของรางวัล") without a monthly reset that new
//    members could not win; the owner can still run one round each month.
//  - One number on the screen at a time ("หลายเลขจนเกินไปมันไม่ทำให้คนสับสนใช่ไหม"): during a round the arrival shows
//    only the round number; the member number is on the member card any time.
//  - Lucky numbers get fireworks in the plan’s colours (Pro gold, Plus orange): 9, any number of one repeated digit (11, 99, 777, 9999), 100, 1000, … and the
//    round's own extra numbers.

export type MemberRound = { id: string; name: string; startsAt: string; endsAt: string; lucky: number[] };
export type MemberRoundSetting = { round: MemberRound | null; at: string };
export type MemberPayment = { user_id: string; tier: 'plus' | 'pro'; paid_at: string };

export const ROUND_NAME_MAX = 40;
export const ROUND_LUCKY_MAX = 20;

const iso = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function readMemberRound(value: unknown): MemberRound | null {
  if (!value || typeof value !== 'object') return null;
  const { id, name, startsAt, endsAt, lucky } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !/^[a-z0-9-]{4,40}$/.test(id)) return null;
  if (typeof name !== 'string' || !name.trim() || name.length > ROUND_NAME_MAX) return null;
  if (!iso(startsAt) || !iso(endsAt) || Date.parse(endsAt) <= Date.parse(startsAt)) return null;
  const extra = Array.isArray(lucky) ? lucky.filter((n): n is number => Number.isSafeInteger(n) && n > 0).slice(0, ROUND_LUCKY_MAX) : [];
  return { id, name: name.trim(), startsAt, endsAt, lucky: [...new Set(extra)].sort((a, b) => a - b) };
}

export function readMemberRoundSetting(value: unknown): MemberRoundSetting | null {
  if (!value || typeof value !== 'object') return null;
  const { round, at } = value as Record<string, unknown>;
  if (!iso(at)) return null;
  if (round === null) return { round: null, at };
  const parsed = readMemberRound(round);
  return parsed ? { round: parsed, at } : null;
}

/** The round running now, if any. */
export function activeRound(round: MemberRound | null | undefined, now = new Date()): MemberRound | null {
  if (!round) return null;
  const t = now.getTime();
  return Date.parse(round.startsAt) <= t && t < Date.parse(round.endsAt) ? round : null;
}

/** 9, a number of one repeated digit with two or more digits, a power of ten from 100, or one of the round's own. */
export function isLucky(n: number, extra: readonly number[] = []): boolean {
  if (!Number.isSafeInteger(n) || n < 1) return false;
  if (extra.includes(n) || n === 9) return true;
  const digits = String(n);
  if (digits.length >= 2 && /^(\d)\1+$/.test(digits)) return true;
  return digits.length >= 3 && /^10+$/.test(digits);
}

/** Every account's first payment for the plan in the round, in order: the round's places from 1. */
export function roundPlaces(payments: readonly MemberPayment[], tier: 'plus' | 'pro', round: MemberRound): { user_id: string; no: number; paid_at: string }[] {
  const from = Date.parse(round.startsAt), to = Date.parse(round.endsAt);
  const first = new Map<string, number>();
  for (const payment of payments) {
    if (payment.tier !== tier) continue;
    const at = Date.parse(payment.paid_at);
    if (!Number.isFinite(at) || at < from || at >= to) continue;
    const seen = first.get(payment.user_id);
    if (seen === undefined || at < seen) first.set(payment.user_id, at);
  }
  return [...first].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([user_id, at], i) => ({ user_id, no: i + 1, paid_at: new Date(at).toISOString() }));
}

/** This account's round number, or null when it has not paid for the plan in the round. */
export function roundNumber(payments: readonly MemberPayment[], userId: string, tier: 'plus' | 'pro', round: MemberRound): number | null {
  return roundPlaces(payments, tier, round).find(place => place.user_id === userId)?.no ?? null;
}

/** Paid before: the newest payment for the plan is days after the first one (a renewal, or coming back). */
export function isRenewal(payments: readonly MemberPayment[], userId: string, tier: 'plus' | 'pro'): boolean {
  const times = payments.filter(p => p.user_id === userId && p.tier === tier).map(p => Date.parse(p.paid_at)).filter(Number.isFinite);
  if (times.length < 2) return false;
  return Math.max(...times) - Math.min(...times) > 3 * 24 * 3600_000;
}
