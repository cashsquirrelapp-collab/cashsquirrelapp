import { AsyncLocalStorage } from 'node:async_hooks';

// How many outside calls one piece of work made, and to where (2026-12-03: slips sent in LINE ran past the server's limit of
// 50 calls for one message, and nothing said which calls they were). Counted per piece of work, by host and the first parts
// of the path only: no query strings, no ids, no words from anyone's chat.

type Count = { total: number; by: Map<string, number> };
const counting = new AsyncLocalStorage<Count>();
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
    if (count) { count.total += 1; const key = callKey(input); count.by.set(key, (count.by.get(key) ?? 0) + 1); }
    return original(input, init);
  }) as typeof fetch;
}

/** Runs the work and logs how many outside calls it made, most frequent first, whether it finished or failed. */
export async function countCalls<T>(label: string, run: () => Promise<T>): Promise<T> {
  install();
  const count: Count = { total: 0, by: new Map() };
  try { return await counting.run(count, run); }
  finally {
    const by = Object.fromEntries([...count.by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40));
    console.info(`calls: ${label}`, JSON.stringify({ total: count.total, by }));
  }
}

// Installed when the server starts, before any client keeps its own reference to fetch.
install();
