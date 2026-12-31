import { greetingDue, type FestivalGreeting } from '../../../shared/festivals.js';

// อวยพรวันเทศกาล (shared/festivals.ts): the minute run asks this when no timed post waits (handlers/line-broadcast.ts). On any
// other minute of the year it answers from the calendar alone, without a request. The people are those of ส่งทาง LINE: linked,
// not paused or closing, and not those who tapped ไม่ต้องทักนะ. Once per festival and year: its claim is kept whatever LINE said,
// since a greeting sent twice is worse than one missed; only a failed read before anything went out gives it back, for the next
// minute. The owner can take one back on the admin page (รอส่งตามเวลา).
// New Year is each person's own message (owner, 2026-12-31; shared/newYearWishes.ts): the same people, each with their words.

/** Messages LINE must still allow for each person, this one included: a greeting never uses up the month's work reminders. */
export const GREETING_ALLOWANCE = 3;

/** One person's greeting: the LINE user and the words. */
export interface GreetingLetter { to: string; body: string }

export interface GreetingDependencies {
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  /** The owner's account, and the greetings they took back. */
  owner(): Promise<{ userId: string; off: readonly string[] }>;
  /** Everyone it still goes to, with the words each of them gets. */
  letters(greeting: FestivalGreeting): Promise<GreetingLetter[]>;
  /** What LINE still allows this month; null: no limit, or it could not be read. */
  allowance(): Promise<number | null>;
  /** Notes who is about to get a New Year message, before it goes: a person is never greeted twice, whatever stops the run. */
  mark(greeting: FestivalGreeting, letters: GreetingLetter[]): Promise<void>;
  /** Sends it and keeps it in the history (`of`: everyone waiting for it); how many it reached (0: LINE refused). */
  send(userId: string, greeting: FestivalGreeting, letters: GreetingLetter[], of: number): Promise<number>;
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
  const marked = async (letters: GreetingLetter[]) => {
    try { await deps.mark(greeting, letters); }
    catch (error) { await deps.release(key).catch(() => undefined); throw error; }
  };
  // The evening's goes to as many as LINE still allows (owner, 2026-12-31: "ส่งได้เท่าที่มี ... มีโควตา 15 ครั้งก็ส่ง 15 ครั้ง"); the others get
  // theirs when the new month's allowance starts, that night or in the morning.
  if (greeting.eve) {
    const now = left === null ? recipients : recipients.slice(0, Math.max(0, left));
    let delivered = 0;
    if (now.length) {
      await marked(now);
      delivered = await deps.send(owner.userId, greeting, now, recipients.length);
    }
    if (delivered < recipients.length) await deps.release(key);
    return delivered ? { recipients: recipients.length, delivered } : null;
  }
  if (left !== null && left < recipients.length * GREETING_ALLOWANCE) {
    await deps.missed(owner.userId, greeting, recipients.length);
    await deps.tellOwner(greeting, `ยังไม่ได้ส่งคำอวยพร${greeting.name}ให้ผู้ใช้ ${recipients.length} คนครับ\nโควตาข้อความ LINE เดือนนี้เหลือ ${left} ข้อความ เก็บไว้ให้การแจ้งเตือนงานก่อน`);
    return { recipients: recipients.length, delivered: 0 };
  }
  await marked(recipients);
  const delivered = await deps.send(owner.userId, greeting, recipients, recipients.length);
  if (!delivered) await deps.tellOwner(greeting, `ส่งคำอวยพร${greeting.name}ไม่สำเร็จครับ LINE ไม่รับข้อความ\nตรวจโควตาข้อความได้ใน LINE OA Manager`);
  return { recipients: recipients.length, delivered };
}
