import { AsyncLocalStorage } from 'node:async_hooks';

// How many outside calls one piece of work made, and to where (2026-12-03: slips sent in LINE ran past the server's limit of
// 50 calls for one message, and nothing said which calls they were). Counted per piece of work, by host and the first parts
// of the path only: no query strings, no ids, no words from anyone's chat.

type Kept = { status: number; statusText: string; headers: [string, string][]; body: ArrayBuffer };
type Count = { total: number; by: Map<string, number>; kept: Map<string, Promise<Kept>> };

// Read once for one piece of work: who the account is and its plan do not change while one message is answered, and the
// same message asked for them up to four times (measured 2026-12-03). Only these two reads, only GET, only inside the work
// being counted; a failed read is not kept.
const READ_ONCE = [/\/auth\/v1\/admin\/users\/[0-9a-f-]{36}$/i, /\/rest\/v1\/subscriptions$/];
function readOnceKey(input: unknown, init?: { method?: string }): string | null {
  try {
    const request = typeof input === 'object' && input !== null && 'url' in input ? input as { url: string; method?: string } : null;
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    if (method !== 'GET') return null;
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : request!.url);
    return READ_ONCE.some(pattern => pattern.test(url.pathname)) ? url.href : null;
  } catch { return null; }
}
const counting = new AsyncLocalStorage<Count>();
/**
 * The outside calls Cloudflare allows one run (owner, 2026-12-16: "ห้ามอ่านแล้วไม่ตอบ", paying for Workers Paid): 50 on
 * Workers Free. Set WORKERS_CALL_LIMIT (wrangler vars) once the plan allows more; every stop below the limit (the model's
 * rounds, a listed paste, the follow-up question, the LINE room) moves with it, keeping the same room for the reply.
 */
export const FREE_CALL_LIMIT = 50;
export function callLimit(): number {
  const set = Number(process.env.WORKERS_CALL_LIMIT);
  return Number.isFinite(set) && set >= FREE_CALL_LIMIT ? Math.min(Math.floor(set), 10_000) : FREE_CALL_LIMIT;
}
/** The calls a run may reach before it stops starting more, leaving `room` for what must still go out. */
export const callStop = (room: number): number => callLimit() - room;
/** Outside calls this piece of work has made so far; null outside counted work. */
export const callsSoFar = (): number | null => counting.getStore()?.total ?? null;
let installed = false;

/** Where a call went, without anything that identifies a person or a record. */
export function callKey(input: unknown): string {
  try {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as { url: string }).url);
    const parts = url.pathname.split('/').filter(Boolean).slice(0, 4)
      // Ids, tokens and file names are left out: numbers, uuids and long opaque parts become "…".
      .map(part => (/^\d+$/.test(part) || /^[0-9a-f-]{16,}$/i.test(part) || part.length > 28 ? '…' : part));
    return `${url.hostname.replace(/^[a-z0-9]{12,}\.supabase\.co$/, 'supabase')}/${parts.join('/')}`;
  } catch { return 'unknown'; }
}

function install(): void {
  if (installed) return;
  installed = true;
  const original = globalThis.fetch;
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const count = counting.getStore();
    if (!count) return original(input, init);
    const once = readOnceKey(input, init as { method?: string } | undefined);
    const again = once ? count.kept.get(once) : undefined;
    if (again) return again.then(kept => new Response(kept.body.slice(0), { status: kept.status, statusText: kept.statusText, headers: kept.headers }));
    count.total += 1;
    const key = callKey(input);
    count.by.set(key, (count.by.get(key) ?? 0) + 1);
    const answer = original(input, init);
    if (!once) return answer;
    const kept = answer.then(async response => {
      if (!response.ok) throw new Error('not kept');
      return { status: response.status, statusText: response.statusText, headers: [...response.headers.entries()], body: await response.arrayBuffer() } as Kept;
    });
    count.kept.set(once, kept);
    kept.catch(() => count.kept.delete(once));
    return kept.then(value => new Response(value.body.slice(0), { status: value.status, statusText: value.statusText, headers: value.headers }),
      // The read failed or was not OK: asked again, plainly, so the caller sees the real answer.
      () => original(input, init));
  }) as typeof fetch;
}

/** Runs the work and logs how many outside calls it made, most frequent first, whether it finished or failed. */
export async function countCalls<T>(label: string, run: () => Promise<T>): Promise<T> {
  install();
  const count: Count = { total: 0, by: new Map(), kept: new Map() };
  try { return await counting.run(count, run); }
  finally {
    const by = Object.fromEntries([...count.by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40));
    console.info(`calls: ${label}`, JSON.stringify({ total: count.total, by }));
  }
}

// Installed when the server starts, before any client keeps its own reference to fetch.
install();
