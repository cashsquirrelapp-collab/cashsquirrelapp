import { writtenSig } from '../../../shared/sheetSig.js';
import { validateChanges } from '../../../shared/validation.js';

// A record saved outside the app's forms (เลขา's cards and slips in LINE or the app, a pasted list, a LINE form) and written
// into the connected sheet by the server learns its row at once (owner, 2026-12-16: "ลบรายจ่ายแล้วรายจ่ายไม่ออก ... ใน Google
// Sheet ไม่ยอมออก"). Before, only the app linked such a record, and only when it read the sheet within 3 minutes of the
// write; a slip saved in LINE and deleted in LINE before that had no row to delete, so its row stayed, and the app's next
// reading took the row back in as a new expense. Linked here, every delete (LINE, เลขา, the app) finds and removes the row.
// The link carries `wrote` (shared/sheetSig.ts), as the app's own writes do. A record already linked is left as it is.

export type LinkKind = 'job' | 'expense';
export interface RowPlace { fileId: string; tab: string; gid?: number }
type Loaded = { data: Record<string, unknown>; version: number } | null;
export interface LinkDeps {
  load(userId: string, table: string, id: string): Promise<Loaded>;
  /** false: the record changed meanwhile (another version). */
  save(userId: string, table: string, id: string, version: number, data: Record<string, unknown>): Promise<boolean>;
}

const tableOf = (kind: LinkKind) => (kind === 'job' ? 'cashflow_jobs' : 'cashflow_expenses');
const linked = (data: Record<string, unknown>) => {
  const link = data.sheetLink as { missing?: boolean } | undefined;
  return Boolean(link && typeof link === 'object' && !link.missing);
};

const supabaseDeps: LinkDeps = {
  async load(userId, table, id) {
    const { getSupabaseAdmin } = await import('../config/supabase.js');
    const result = await getSupabaseAdmin().from(table).select('data,version').eq('user_id', userId).eq('id', id).maybeSingle();
    if (result.error) throw result.error;
    return result.data ? { data: result.data.data as Record<string, unknown>, version: Number(result.data.version) } : null;
  },
  async save(userId, table, id, version, data) {
    const { getSupabaseAdmin } = await import('../config/supabase.js');
    const changes = validateChanges([{ table, id, op: 'set', version, data }]);
    const result = await getSupabaseAdmin().rpc('cashflow_apply_changes', { p_user_id: userId, p_changes: changes });
    if (result.error) throw result.error;
    return result.data !== false;
  },
};

/** Links each saved record to the row just written for it; returns how many were linked. Never throws. */
export async function linkSavedRows(userId: string, kind: LinkKind, items: { id: string; row: number }[], place: RowPlace, deps: LinkDeps = supabaseDeps): Promise<number> {
  let count = 0;
  for (const item of items) {
    if (!/^[\w-]{1,128}$/.test(item.id) || !Number.isInteger(item.row) || item.row < 2 || !place.fileId || !place.tab) continue;
    try {
      // Once more when the record changed between the read and the write (a second save of the same moment).
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const current = await deps.load(userId, tableOf(kind), item.id);
        if (!current || linked(current.data)) break;
        const sheetLink = { fileId: place.fileId.slice(0, 200), tab: place.tab.slice(0, 200), row: item.row, ...(Number.isInteger(place.gid) ? { gid: place.gid } : {}), wrote: writtenSig(kind, current.data) };
        if (await deps.save(userId, tableOf(kind), item.id, current.version, { ...current.data, sheetLink })) { count += 1; break; }
      }
    } catch { console.error('sheet-link: a saved record was not linked to its row'); }
  }
  return count;
}
