import { APP_EXPENSE_CATEGORIES, ownCategories, withCategory } from '../../../shared/expenseCategory.js';
import { DEFAULT_JOB_TYPES } from '../../../shared/jobTypes.js';
import { validateChanges } from '../../../shared/validation.js';
import { getSupabaseAdmin } from '../config/supabase.js';

// The account's own expense categories and job types in LINE's form (owner, 2026-12-03: "หมวดหมู่รายจ่ายกับรายรับสามารถให้
// เพิ่มได้แบบอิสระ"): the ones kept in the app (Settings › expenseCategories, the job_types document) and the ones its
// records already use, offered beside the built-in chips; one typed in the form is kept the same way the app keeps it, so
// the app, LINE and เลขา offer it from then on.

const NO_TYPE = 'ยังไม่ระบุ';
const tidy = (value: unknown) => (typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60) : '');
const unique = (values: unknown[], skip: readonly string[]) => {
  const seen = new Set(skip.map(item => item.toLowerCase()));
  const out: string[] = [];
  for (const value of values) {
    const name = tidy(value);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase()); out.push(name);
  }
  return out;
};

export interface ChoiceSource {
  settings?: unknown;
  job_types?: unknown;
  jobs?: { type?: unknown; createdAt?: unknown }[];
  expenses?: { category?: unknown; date?: unknown }[];
}

/** The account's own choices, newest use first after the kept ones, without the built-in chips. */
export function ownChoices(user: ChoiceSource): { categories: string[]; jobTypes: string[] } {
  const expenses = [...(user.expenses ?? [])].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  const jobs = [...(user.jobs ?? [])].reverse();
  const categories = unique([...ownCategories(user.settings), ...expenses.map(row => row.category)], APP_EXPENSE_CATEGORIES).slice(0, 30);
  const kept = Array.isArray(user.job_types) ? user.job_types : [];
  const jobTypes = unique([...kept, ...jobs.map(row => row.type)], [...DEFAULT_JOB_TYPES, NO_TYPE]).slice(0, 30);
  return { categories, jobTypes };
}

async function documentOf(userId: string, id: 'settings' | 'job_types'): Promise<{ data: unknown; version: number | null }> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_documents').select('data,version').eq('user_id', userId).eq('id', id).maybeSingle();
  if (error) throw error;
  const row = data as { data?: unknown; version?: number } | null;
  return { data: row?.data ?? null, version: row ? Number(row.version) : null };
}

async function keep(userId: string, id: 'settings' | 'job_types', next: (data: unknown) => unknown | null): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await documentOf(userId, id);
    // Settings are made with the account; without them nothing is written here.
    if (id === 'settings' && (current.version === null || !current.data || typeof current.data !== 'object')) return;
    const data = next(current.data);
    if (data === null) return;
    const changes = validateChanges([{ table: 'cashflow_documents', id, op: 'set', version: current.version, data }]);
    const { error } = await getSupabaseAdmin().rpc('cashflow_apply_changes', { p_user_id: userId, p_changes: changes });
    if (!error) return;
    if (error.code !== '40001' && error.code !== '23505') throw error;
  }
}

/** Adds the job types `pick` names to the account's list (none are added twice); gives those added. */
export async function addJobTypes(userId: string, pick: (existing: string[]) => string[]): Promise<string[]> {
  let added: string[] = [];
  await keep(userId, 'job_types', data => {
    const list = Array.isArray(data) ? data.map(tidy).filter(Boolean) : [...DEFAULT_JOB_TYPES];
    added = pick(list);
    return added.length ? [...list, ...added].slice(0, 100) : null;
  });
  return added;
}

/** Keeps a category or job type the form typed, when the account does not have it yet. Never fails the save. */
export async function rememberOwnChoice(userId: string, user: ChoiceSource, choice: { category?: string; jobType?: string }): Promise<void> {
  try {
    const category = tidy(choice.category);
    if (category && category !== 'อื่นๆ' && !(APP_EXPENSE_CATEGORIES as readonly string[]).includes(category)
      && !ownCategories(user.settings).some(item => item.toLowerCase() === category.toLowerCase())) {
      await keep(userId, 'settings', data => {
        const list = withCategory(data, category);
        return list.length === ownCategories(data).length ? null : { ...(data as Record<string, unknown>), expenseCategories: list };
      });
    }
    const jobType = tidy(choice.jobType);
    const kept = Array.isArray(user.job_types) ? user.job_types.map(tidy) : [];
    if (jobType && jobType !== NO_TYPE && !DEFAULT_JOB_TYPES.includes(jobType) && !kept.some(item => item.toLowerCase() === jobType.toLowerCase())) {
      await keep(userId, 'job_types', data => {
        const list = Array.isArray(data) ? data.map(tidy).filter(Boolean) : [...DEFAULT_JOB_TYPES];
        return list.some(item => item.toLowerCase() === jobType.toLowerCase()) ? null : [...list, jobType].slice(0, 100);
      });
    }
  } catch { console.error('line-own-choices: not kept'); }
}
