import { callsSoFar } from '../security/callCount.js';
import { callStopAt } from './gateway.js';

// Many pasted records saved at once (owner, 2026-12-13, after a competitor's LINE saved five lines in one card: "ที่กูส่ง
// ให้แล้วแม่งมึงบันทึกเลย"). One save is about six outside calls (the claim, the write, the learning, the sheet), and Workers
// Free allows 50 a run, so a paste of five already ran out after three (two cards were left to confirm). The saves run as
// runs of their own through the Worker's own binding (SELF, like the sheet write, sheetWrite.ts): each run saves until it is
// near its own limit and says which it tried; the next run goes on from there. Each run costs this one a single call.
// Without the binding (Node, tests) they are saved here, stopping near the limit as before.

/** Where a saved record's row went in the connected sheet, so 🗑 removes that row too (lineEntryDelete.ts). */
export interface EntrySheetRow { fileId: string; tab: string; row: number }
export interface EntryDone { kind: string; path?: string; name?: string; client?: string; startDate?: string; photo?: string; recordId?: string; jobId?: string; sheetRow?: EntrySheetRow;
  sheetLater?: { kind: 'job' | 'expense'; record: Record<string, unknown> } }
type SelfBinding = { fetch(input: string, init?: RequestInit): Promise<Response> };
const selfBinding = () => (globalThis as { __krarokSelf?: SelfBinding }).__krarokSelf;
export const ENTRY_SAVE_PATH = '/api/entry-save';
/** Runs of its own one paste may use, and the records each saves. Owner, 2026-12-13 (log): a paste of ten saved seven in one run
 *  with a sheet write each (about three seconds apiece), and Cloudflare cancelled the answer at 30 seconds, so no reply came.
 *  Now each run saves five without the sheet, then writes their rows in one go. */
const MAX_ROUNDS = 8;
export const ROUND_SIZE = 5;
/** No new run starts after this long, so LINE's answer always goes out inside Cloudflare's 30 seconds; the rest keep their cards. */
const TIME_BUDGET_MS = 18_000;
const nearLimit = () => (callsSoFar() ?? 0) >= callStopAt();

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
export async function saveEntries(ids: string[], options: { userId: string; channel: 'app' | 'line'; confirm: (id: string) => Promise<EntryDone>; now?: () => number }): Promise<Map<string, EntryDone>> {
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
  const started = (options.now ?? Date.now)();
  for (let round = 0; left.length && round < MAX_ROUNDS && !nearLimit() && (options.now ?? Date.now)() - started < TIME_BUDGET_MS; round += 1) {
    try {
      const answer = await self.fetch(base + ENTRY_SAVE_PATH, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
        body: JSON.stringify({ userId: options.userId, channel: options.channel, ids: left.slice(0, ROUND_SIZE) }) });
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

/**
 * The sheet rows of the records one run saved, written in one go (services/sheetWrite.ts saveAppRecords, the same writer the
 * app's copy-to-sheet uses): one row per record, in order, each kind in its own tab. Only when the account writes to its sheet
 * (the sheetWrite lab, as for one record). Each saved record learns its row; a sheet that fails never costs a record.
 */
export async function writeRoundToSheet(userId: string, saved: { id: string; done: EntryDone }[],
  deps: { on: () => Promise<boolean>; write: (userId: string, kind: 'job' | 'expense', records: Record<string, unknown>[]) => Promise<{ status: string; fileId?: string; tab?: string; rows?: number[]; gid?: number } | null>;
    link?: (userId: string, kind: 'job' | 'expense', items: { id: string; row: number }[], place: { fileId: string; tab: string; gid?: number }) => Promise<number> }) {
  const waiting = saved.filter(item => item.done.sheetLater);
  if (waiting.length && await deps.on().catch(() => false)) {
    for (const kind of ['expense', 'job'] as const) {
      const items = waiting.filter(item => item.done.sheetLater!.kind === kind);
      if (!items.length) continue;
      const result = await deps.write(userId, kind, items.map(item => item.done.sheetLater!.record)).catch(() => null);
      if (result?.status === 'written' && result.fileId && result.tab && result.rows?.length === items.length) {
        items.forEach((item, at) => { item.done.sheetRow = { fileId: result.fileId!, tab: result.tab!, row: result.rows![at] }; });
        // The records themselves learn their rows too (services/sheetLinkSave.ts): a delete in the app or by เลขา finds them.
        const ids = items.map((item, at) => ({ id: String((kind === 'job' ? item.done.jobId : item.done.recordId) ?? item.done.sheetLater!.record.id ?? ''), row: result.rows![at] }));
        await (deps.link ?? (async (...args) => (await import('../services/sheetLinkSave.js')).linkSavedRows(...args)))(userId, kind, ids, { fileId: result.fileId, tab: result.tab, gid: result.gid }).catch(() => 0);
      }
    }
  }
  for (const item of saved) delete item.done.sheetLater;
  return saved;
}
