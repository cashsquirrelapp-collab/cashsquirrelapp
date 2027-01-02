import { getSupabaseAdmin } from '../config/supabase.js';
import { PRO_MONTH_FLAT } from '../../../shared/proPricing.js';

// Which price a month of Pro is reserved at right now (owner, 2027-01-03: ฿169 flat, no fee added; shared/proPricing.ts
// PRO_MONTH_FLAT). The database writes the amount of every order (cashflow_pro_month_amount), and the owner changes it by SQL,
// so it is asked rather than assumed: the app sells the Stripe price of that amount and shows that amount before paying.

const REMEMBERED_MS = 60_000;
let remembered: { flat: boolean; at: number } | null = null;
export const forgetProMonthPrice = () => { remembered = null; };

const NO_SUCH: ReadonlySet<string> = new Set(['42501', '42883', 'PGRST202']);
async function ask(): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().rpc('cashflow_pro_month_amount', { p_at: new Date().toISOString() });
  // Not allowed to ask, or nothing to ask: the database as it was before the owner's change, which still writes the older amount.
  if (error && NO_SUCH.has(error.code)) return false;
  if (error) throw error;
  return Number(data) === PRO_MONTH_FLAT.total * 100;
}

/** Asked afresh: for a checkout and the owner's payment check. */
export async function proMonthFlatNow(): Promise<boolean> {
  const flat = await ask();
  remembered = { flat, at: Date.now() };
  return flat;
}

/** For showing the price (remembered a minute). Unreadable: the older amount, so nobody reads less than they would pay. */
export async function proMonthFlatShown(): Promise<boolean> {
  if (remembered && Date.now() - remembered.at < REMEMBERED_MS) return remembered.flat;
  return proMonthFlatNow().catch(() => { console.error('pro-month-price: unreadable'); return false; });
}
