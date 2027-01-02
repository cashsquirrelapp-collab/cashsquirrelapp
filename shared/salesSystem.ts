import type { PlanTier } from './plans.js';

import { WEEK_TRIAL_FROM } from './trial.js';

// The sales system from January 2570 (owner, 2027-01-02, and again 2027-01-03: "เอา 69 กับ 99 ตลอดชีพกลับมาขึ้นเว็บเลย"). Two things are sold:
//   ซื้อขาด  ฿99 once, for the website only: jobs, money, documents and Google Sheets. No LINE, no เลขา (anything that asks a model).
//           ฿69 until 10 January 2570.
//   Pro      ฿169 a month, by the month only: LINE and เลขา as well. Whoever has paid for Pro keeps the website after it ends.
// The price shown is the price charged: nothing is added for the payment ("69 บาทก็คือ69 บาทจริงๆ").
// Every new account has all of Pro for a week (shared/trial.ts). From LOCK_FROM an account that has paid nothing can open, change
// and export what it has, and cannot add anything new, and LINE is Pro's for everyone. Until then an account made before the week
// began keeps LINE and เลขา as it had them. Plus is not sold any more; its members keep what they paid for.
// One file says the prices, the days and who may do what, so the server, the app, LINE and the notices cannot disagree.
// Switches on the server: KRAROK_LICENCE_ENABLED=off stops the sale, KRAROK_SALES_LOCK=off the lock.

/** The notice in the app (owner: "ขึ้นประกาศในระบบล่วงหน้า 1 อาทิตย์"): from the day it went live to Sunday 10 January 2027. */
export const SALES_NOTICE_FROM = Date.parse('2027-01-03T00:00:00+07:00');
/** Monday 11 January 2027, 00:00 Bangkok: the lock starts, and ซื้อขาด costs its regular price. */
export const LOCK_FROM = Date.parse('2027-01-11T00:00:00+07:00');
export const LOCK_DAY = '2027-01-11';
export const LICENCE_SALE_LAST_DAY = '2027-01-10';

/**
 * ซื้อขาด: the price shown is what is charged (from ฿69 about ฿68 is left from a PromptPay QR, ฿56 from a card). The database
 * reserves the same amounts at the same moment (cashflow_web_licence_amount, database/sales_prices_2027_01.sql).
 */
export const LICENCE_PRICES = {
  sale: { price: 69, fee: 0, total: 69 },
  regular: { price: 99, fee: 0, total: 99 },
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

/** Whether an account keeps LINE and เลขา without a plan until the lock: made before the week of Pro began. Not known: kept, nobody is turned away. */
export function keepsLine(createdAt: string | number | Date | null | undefined): boolean {
  const made = createdAt === null || createdAt === undefined ? NaN : new Date(createdAt).getTime();
  return !(made >= WEEK_TRIAL_FROM);
}

/** What an account may do. `add`: make new records on the website. `assistant`: LINE and เลขา. */
export interface SalesAccess { licence: boolean; add: boolean; assistant: boolean }

/**
 * `tier`: the plan now (an active trial and the owner's grant count as Pro). `createdAt`: when the account was made.
 * `licence`: it has paid once, for ซื้อขาด or for a plan. `lock`: whether the lock is switched on (the server says so).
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
