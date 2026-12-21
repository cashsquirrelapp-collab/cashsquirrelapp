// One writer at a time on an account's connected sheet (owner, 2026-12-17: "ส่งสลิปไปประมาณ 3 ใบ 4 ใบ…ในแชทบอกว่าบันทึกแล้ว
// แต่ไม่เข้า Google Sheet แล้วก็ไม่ขึ้นแอปด้วย"). Since LINE saves write the sheet right after the answer, pictures sent together
// each ran on their own at the same moment: every one found the same next empty row, two slips ended in the row of two
// others, and the app's next reading of the sheet took the two whose rows now held something else for deleted there.
// A lease in the database (cashflow_claim_webhook: 90 seconds, so a writer that dies never blocks for long) makes them wait
// for each other; one that cannot get it in time leaves the sheet alone, and the app sends that record later.
import { getSupabaseAdmin } from '../config/supabase.js';

export interface LockDeps {
  claim: (key: string) => Promise<'claimed' | 'busy' | 'done' | string>;
  release: (key: string) => Promise<void>;
  clear: (key: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const realDeps: LockDeps = {
  async claim(key) {
    const { data, error } = await getSupabaseAdmin().rpc('cashflow_claim_webhook', { p_key: key });
    if (error) throw error;
    return String(data);
  },
  // Deleted, never marked done: a done key would answer "done" to every later claim.
  async release(key) {
    const { error } = await getSupabaseAdmin().from('cashflow_webhook_events').delete().eq('key', key).eq('status', 'processing');
    if (error) throw error;
  },
  async clear(key) {
    const { error } = await getSupabaseAdmin().from('cashflow_webhook_events').delete().eq('key', key).eq('status', 'done');
    if (error) throw error;
  },
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

export const SHEET_LOCK_WAIT_MS = 25_000;
export const sheetLockKey = (userId: string) => `sheet-write:${userId}`;

/**
 * `work` with the account's sheet to itself. `busy` is returned (work not run) when another writer held it the whole wait.
 * When the lock itself cannot be reached (the database), the work runs anyway, as it did before the lock.
 */
export async function withSheetLock<T, B>(userId: string, work: () => Promise<T>, busy: B, deps: LockDeps = realDeps, waitMs = SHEET_LOCK_WAIT_MS): Promise<T | B> {
  return withLease(sheetLockKey(userId), work, busy, deps, waitMs);
}

/** `work` with `key` to itself (the same lease as the sheet's); `busy` when another held it the whole wait. */
export async function withLease<T, B>(key: string, work: () => Promise<T>, busy: B, deps: LockDeps = realDeps, waitMs = SHEET_LOCK_WAIT_MS, pauses: { first: number; most: number } = { first: 250, most: 1500 }): Promise<T | B> {
  const until = deps.now() + waitMs;
  try {
    for (let pause = pauses.first; ; pause = Math.min(pause * 1.5, pauses.most)) {
      const answer = await deps.claim(key);
      if (answer === 'claimed') break;
      // A key left "done" (this module never marks it so) would answer "done" for ever: cleared, then claimed again.
      if (answer === 'done') { await deps.clear(key); continue; }
      if (deps.now() + pause > until) { console.error('sheet-lock: another run held the lease the whole wait', { key: key.split(':')[0] }); return busy; }
      await deps.sleep(pause);
    }
  } catch {
    console.error('sheet-lock: the lock could not be reached; writing without it');
    return work();
  }
  try { return await work(); }
  finally { await deps.release(key).catch(() => console.error('sheet-lock: not released; its lease ends by itself')); }
}
