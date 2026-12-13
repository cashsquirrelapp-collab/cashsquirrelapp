import { callsSoFar } from '../security/callCount.js';
import { CALL_STOP } from './gateway.js';

// Many pasted records saved at once (owner, 2026-12-13, after a competitor's LINE saved five lines in one card: "ที่กูส่ง
// ให้แล้วแม่งมึงบันทึกเลย"). One save is about six outside calls (the claim, the write, the learning, the sheet), and Workers
// Free allows 50 a run, so a paste of five already ran out after three (two cards were left to confirm). The saves run as
// runs of their own through the Worker's own binding (SELF, like the sheet write, sheetWrite.ts): each run saves until it is
// near its own limit and says which it tried; the next run goes on from there. Each run costs this one a single call.
// Without the binding (Node, tests) they are saved here, stopping near the limit as before.

export interface EntryDone { kind: string; path?: string; name?: string; client?: string; recordId?: string; jobId?: string }
type SelfBinding = { fetch(input: string, init?: RequestInit): Promise<Response> };
const selfBinding = () => (globalThis as { __krarokSelf?: SelfBinding }).__krarokSelf;
export const ENTRY_SAVE_PATH = '/api/entry-save';
/** Runs of its own one paste may use (each saves about five records). */
const MAX_ROUNDS = 6;
const nearLimit = () => (callsSoFar() ?? 0) >= CALL_STOP;

/** Saves these prepared records in order, in this run (stops near the outside-call limit). What it tried, and what it saved. */
export async function saveHere(ids: string[], confirm: (id: string) => Promise<EntryDone>): Promise<{ tried: string[]; saved: { id: string; done: EntryDone }[] }> {
  const tried: string[] = [];
  const saved: { id: string; done: EntryDone }[] = [];
  for (const id of ids) {
    if (nearLimit()) break;
    tried.push(id);
    try { saved.push({ id, done: await confirm(id) }); }
    catch { console.error('ai: a pasted record was not saved at once, its card stays'); }
  }
  return { tried, saved };
}

/** Saves the prepared records of one paste; what is not saved keeps its card (ยืนยันทั้งหมด). */
export async function saveEntries(ids: string[], options: { userId: string; channel: 'app' | 'line'; confirm: (id: string) => Promise<EntryDone> }): Promise<Map<string, EntryDone>> {
  const out = new Map<string, EntryDone>();
  if (!ids.length) return out;
  const self = selfBinding();
  const secret = process.env.CRON_SECRET;
  const base = process.env.APP_URL?.replace(/\/$/, '');
  if (!self || !secret || !base) {
    for (const row of (await saveHere(ids, options.confirm)).saved) out.set(row.id, row.done);
    return out;
  }
  let left = [...ids];
  for (let round = 0; left.length && round < MAX_ROUNDS && !nearLimit(); round += 1) {
    try {
      const answer = await self.fetch(base + ENTRY_SAVE_PATH, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
        body: JSON.stringify({ userId: options.userId, channel: options.channel, ids: left }) });
      if (!answer.ok) break;
      const result = (await answer.json()) as { tried?: string[]; saved?: { id: string; done: EntryDone }[] };
      const tried = new Set(result.tried ?? []);
      for (const row of result.saved ?? []) out.set(row.id, row.done);
      if (!tried.size) break;
      left = left.filter(id => !tried.has(id));
    } catch { console.error('ai: the pasted records were not saved in a run of their own'); break; }
  }
  return out;
}
