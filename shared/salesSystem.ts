import type { PlanTier } from './plans.js';

import { WEEK_TRIAL_FROM } from './trial.js';

// The sales system from January 2570. Owner, 2027-01-03 ("เอาตามนี้เลย แก้แล้วขึ้นเว็บเลย"): the website is free for everyone, and one
// plan is sold:
//   ฟรี   the website: jobs, the board, money, documents within the month's count, Google Sheets, web notifications.
//   Pro   ฿169 a month, by the month only, exactly the price shown: LINE and เลขา as well, and no limits on the website.
// An account made from WEEK_TRIAL_FROM has all of Pro for a week (shared/trial.ts); after it LINE and เลขา need Pro. An account
// made before keeps LINE and เลขา as it had them, free, with the month's counts (owner: those who were here first). Plus is not
// sold any more; its members keep what they paid for. What an account has can always be opened and exported.
//
// Kept for later and switched off (the day before's plan, 2027-01-02): ซื้อขาด, one payment for the website, sold only with
// KRAROK_LICENCE_ENABLED=on, and the lock that stops an account that has paid nothing from adding records, only with
// KRAROK_SALES_LOCK=on. The owner means to charge new accounts by the year once the servers cost about ฿2,000 a month, told 30
// days ahead; accounts made before then stay free.

/** From here the lock holds, where it is switched on, and ซื้อขาด costs its regular price. */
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

/** Whether an account keeps LINE and เลขา without a plan: made before the week of Pro began. Not known: kept, nobody is turned away. */
export function keepsLine(createdAt: string | number | Date | null | undefined): boolean {
  const made = createdAt === null || createdAt === undefined ? NaN : new Date(createdAt).getTime();
  return !(made >= WEEK_TRIAL_FROM);
}

/** What an account may do. `add`: make new records on the website. `assistant`: LINE and เลขา. */
export interface SalesAccess { licence: boolean; add: boolean; assistant: boolean }

/**
 * `tier`: the plan now (an active trial and the owner's grant count as Pro). `createdAt`: when the account was made.
 * `licence`: it has paid once, for ซื้อขาด or for a plan. `lock`: whether the lock is switched on (off unless the server says so).
 */
export function salesAccess({ tier, createdAt, licence = true, now = Date.now(), lock = false }: { tier: PlanTier; createdAt: string | number | Date | null | undefined; licence?: boolean; now?: Date | number; lock?: boolean }): SalesAccess {
  const locked = lock && lockStarted(now);
  return { licence, add: !locked || tier !== 'free' || licence, assistant: tier !== 'free' || (!locked && keepsLine(createdAt)) };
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
