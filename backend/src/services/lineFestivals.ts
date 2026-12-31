import { greetingDue, type FestivalGreeting } from '../../../shared/festivals.js';

// อวยพรวันเทศกาล (shared/festivals.ts): the minute run asks this when no timed post waits (handlers/line-broadcast.ts). On any
// other minute of the year it answers from the calendar alone, without a request. The people are those of ส่งทาง LINE: linked,
// not paused or closing, and not those who tapped ไม่ต้องทักนะ. Once per festival and year: its claim is kept whatever LINE said,
// since a greeting sent twice is worse than one missed; only a failed read before anything went out gives it back, for the next
// minute. The owner can take one back on the admin page (รอส่งตามเวลา).
// New Year is each person's own message (owner, 2026-12-31; shared/newYearWishes.ts): the same people, each with their words.

/** Messages LINE must still allow for each person, this one included: a greeting never uses up the month's work reminders. */
export const GREETING_ALLOWANCE = 3;

/** Kept for work reminders on the last evening of a month: tomorrow LINE's allowance starts again. */
export const GREETING_EVE_KEEP = 20;

/** One person's greeting: the LINE user and the words. */
export interface GreetingLetter { to: string; body: string }

export interface GreetingDependencies {
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  /** The owner's account, and the greetings they took back. */
  owner(): Promise<{ userId: string; off: readonly string[] }>;
  /** Everyone it goes to, with the words each of them gets. */
  letters(greeting: FestivalGreeting): Promise<GreetingLetter[]>;
  /** What LINE still allows this month; null: no limit, or it could not be read. */
  allowance(): Promise<number | null>;
  /** Sends it and keeps it in the history; how many it reached (0: LINE refused). */
  send(userId: string, greeting: FestivalGreeting, letters: GreetingLetter[]): Promise<number>;
  /** Not sent for want of allowance: kept in the history as reaching nobody. */
  missed(userId: string, greeting: FestivalGreeting, recipients: number): Promise<void>;
  tellOwner(greeting: FestivalGreeting, words: string): Promise<unknown>;
}

export const greetingClaim = (id: string) => `line-broadcast:${id}`;

export async function sendFestivalGreeting(now: Date, deps: GreetingDependencies): Promise<{ recipients: number; delivered: number } | null> {
  const greeting = greetingDue(now);
  if (!greeting) return null;
  const key = greetingClaim(greeting.id);
  if (!await deps.claim(key)) return null;
  let owner: { userId: string; off: readonly string[] }, recipients: GreetingLetter[], left: number | null;
  try {
    owner = await deps.owner();
    if (owner.off.includes(greeting.id)) return null;
    [recipients, left] = await Promise.all([deps.letters(greeting), deps.allowance()]);
  } catch (error) { await deps.release(key).catch(() => undefined); throw error; }
  if (!recipients.length) return null;
  // An evening greeting is the last of its month, and one that finds too little left waits for the morning's new allowance.
  if (greeting.eve && left !== null && left < recipients.length + GREETING_EVE_KEEP) { await deps.release(key); return null; }
  if (!greeting.eve && left !== null && left < recipients.length * GREETING_ALLOWANCE) {
    await deps.missed(owner.userId, greeting, recipients.length);
    await deps.tellOwner(greeting, `ยังไม่ได้ส่งคำอวยพร${greeting.name}ให้ผู้ใช้ ${recipients.length} คนครับ\nโควตาข้อความ LINE เดือนนี้เหลือ ${left} ข้อความ เก็บไว้ให้การแจ้งเตือนงานก่อน`);
    return { recipients: recipients.length, delivered: 0 };
  }
  const delivered = await deps.send(owner.userId, greeting, recipients);
  if (!delivered) await deps.tellOwner(greeting, `ส่งคำอวยพร${greeting.name}ไม่สำเร็จครับ LINE ไม่รับข้อความ\nตรวจโควตาข้อความได้ใน LINE OA Manager`);
  return { recipients: recipients.length, delivered };
}
