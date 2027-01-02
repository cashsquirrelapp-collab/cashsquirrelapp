import type { PlanTier } from './plans.js';

// The sales system from January 2570 (owner, 2027-01-02: "ทำระบบขายแบบใหม่ให้กระรอก"). Two things are sold:
//   ซื้อขาด  ฿99 once, for the website only: jobs, money, documents and Google Sheets. No LINE, no เลขา (anything that asks a model).
//   Pro      ฿169 a month, by the month only: LINE and เลขา as well. Whoever has paid for Pro keeps the website after it ends.
// Every new account has all of Pro for a week (shared/trial.ts). From LOCK_FROM an account that has paid nothing can open and
// change what it has, and cannot add anything new. Plus is not sold any more; its members keep what they paid for.
// One file says the prices, the days and who may do what, so the server, the app, LINE and the notices cannot disagree.

/** The week's notice in the app (owner: "ขึ้นประกาศในระบบล่วงหน้า 1 อาทิตย์"): Monday 4 to Sunday 10 January 2027. */
export const SALES_NOTICE_FROM = Date.parse('2027-01-04T00:00:00+07:00');
/** Monday 11 January 2027, 00:00 Bangkok: the lock starts, and ซื้อขาด costs its regular price. */
export const LOCK_FROM = Date.parse('2027-01-11T00:00:00+07:00');
export const LOCK_DAY = '2027-01-11';
export const LICENCE_SALE_LAST_DAY = '2027-01-10';

/**
 * ซื้อขาด, as Pro's price is told (shared/proPricing.ts): the price shown, and the card fee the customer pays on top, shown
 * before paying. The total is the lowest whole baht that still nets the price (tests/sales-system.test.ts checks it). The
 * database reserves the same amounts at the same moment (cashflow_web_licence_amount, database/web_licence_2027_01.sql).
 */
export const LICENCE_PRICES = {
  sale: { price: 69, fee: 14, total: 83 },
  regular: { price: 99, fee: 16, total: 115 },
} as const;
export type LicencePrice = (typeof LICENCE_PRICES)[keyof typeof LICENCE_PRICES];
/** Every amount it has been sold at, in baht. */
export const LICENCE_SOLD_AT: readonly number[] = [LICENCE_PRICES.sale.total, LICENCE_PRICES.regular.total];
/** An order for it runs 1,200 months (a hundred years): the order table counts every purchase in months. */
export const LICENCE_MONTHS = 1200;
/** What an order for it says in place of a length and a plan. */
export const LICENCE_PERIOD = 'once';
export const LICENCE_TIER = 'web';

const instant = (now: Date | number) => (typeof now === 'number' ? now : now.getTime());
export const licenceOnSale = (now: Date | number = Date.now()): boolean => instant(now) < LOCK_FROM;
export const licencePriceAt = (now: Date | number = Date.now()): LicencePrice => (licenceOnSale(now) ? LICENCE_PRICES.sale : LICENCE_PRICES.regular);
export const lockStarted = (now: Date | number = Date.now()): boolean => instant(now) >= LOCK_FROM;

/** What an account may do. `add`: make new records on the website. `assistant`: LINE and เลขา. */
export interface SalesAccess { licence: boolean; add: boolean; assistant: boolean }

/**
 * `tier`: the plan now (an active trial and the owner's grant count as Pro). `licence`: it has paid once, for ซื้อขาด or for a
 * plan. `lock`: false while the lock is switched off on the server (KRAROK_SALES_LOCK=off).
 */
export function salesAccess({ tier, licence, now = Date.now(), lock = true }: { tier: PlanTier; licence: boolean; now?: Date | number; lock?: boolean }): SalesAccess {
  const locked = lock && lockStarted(now);
  return { licence, add: !locked || tier !== 'free' || licence, assistant: !locked || tier !== 'free' };
}

/** What a locked account reads wherever it tries to add something. */
export const LOCKED_TEXT = 'บัญชีนี้ยังไม่ได้ซื้อขาด ข้อมูลเดิมเปิดดูและแก้ไขได้ตามปกติ เพิ่มรายการใหม่ได้เมื่อซื้อขาดหรือสมัคร Pro';
export const LOCKED_CODE = 'sales_locked';
/** What an account without Pro reads where เลขา or LINE would answer. */
export const PRO_ONLY_TEXT = 'LINE และเลขาอยู่ในแพ็กเกจ Pro';
export const PRO_ONLY_CODE = 'pro_only';

/** The tables whose new rows the lock refuses: jobs, expenses, goals and documents. Settings and edits are never refused. */
const LOCKED_TABLES = new Set(['cashflow_jobs', 'cashflow_expenses', 'cashflow_goals', 'cashflow_invoices']);
/** Whether these changes add a record (a row with no earlier version), rather than edit or delete what is there. */
export const addsRecords = (changes: readonly { table: string; op: string; version?: number | null }[]): boolean =>
  changes.some(change => change.op === 'set' && change.version === null && LOCKED_TABLES.has(change.table));
