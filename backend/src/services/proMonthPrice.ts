import { getSupabaseAdmin } from '../config/supabase.js';
import { PRO_MONTH_FLAT } from '../../../shared/proPricing.js';
import { licencePriceAt } from '../../../shared/salesSystem.js';
import { licenceSold } from './prepaidPlans.js';

// Which price a month of Pro is reserved at right now (owner, 2027-01-03: ฿169 flat, no fee added; shared/proPricing.ts
// PRO_MONTH_FLAT). The database writes the amount of every order (cashflow_pro_month_amount), and the owner changes it by SQL,
// so it is asked rather than assumed: the app sells the Stripe price of that amount and shows that amount before paying.

const REMEMBERED_MS = 60_000;
let remembered: { flat: boolean; at: number } | null = null;
export const forgetProMonthPrice = () => { remembered = null; licence = null; };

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

// ซื้อขาด is the same: the owner's SQL (database/sales_prices_2027_01.sql) teaches the database to reserve it, at ฿69 until 10 Jan
// 2570 and ฿99 after. Until it answers the price on screen nothing is sold, and the notice, the banner and the lock wait too, so
// nobody is asked to pay for something that cannot be bought. A yes is remembered, a no for a minute.
let licence: { ready: boolean; at: number } | null = null;
export async function licenceReadyNow(now = Date.now()): Promise<boolean> {
  if (!licenceSold()) return false;
  const { data, error } = await getSupabaseAdmin().rpc('cashflow_web_licence_amount', { p_at: new Date(now).toISOString() });
  if (error && !NO_SUCH.has(error.code)) throw error;
  const ready = !error && Number(data) === licencePriceAt(now).total * 100;
  licence = { ready, at: Date.now() };
  return ready;
}
/** For showing and for the lock. Unreadable: not ready, so nothing is asked of anyone. */
export async function licenceReady(now = Date.now()): Promise<boolean> {
  if (!licenceSold()) return false;
  if (licence && (licence.ready || Date.now() - licence.at < REMEMBERED_MS)) return licence.ready;
  return licenceReadyNow(now).catch(() => { console.error('licence-price: unreadable'); return false; });
}
