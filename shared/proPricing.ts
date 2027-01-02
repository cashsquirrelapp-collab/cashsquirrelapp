// Pro prices in one place (owner, 2026-10-20). Every screen that shows a Pro price reads it from here:
// the plans page, the Pro promo dialog and the landing page. Amounts are in baht as the customer pays.
// Prices depend on the date (the monthly promotion ends on 30 Nov 2569): every caller asks for the price at a time,
// so a server or a page left open across midnight never keeps the old price.

// 'quarter' = 3 months paid at once (owner, 2026-12-04: "ทำระบบจ่ายล่วงหน้า 3 เดือน แล้วก็ล่วงหน้า 1 ปี").
export type ProPeriod = 'month' | 'quarter' | 'halfYear' | 'year';
export const PRO_PERIODS: readonly ProPeriod[] = ['month', 'quarter', 'halfYear', 'year'];

/** The regular monthly price: ฿169 from 1 Dec 2569 (owner, 2026-11-15, with Plus beside it: "1,650 โทเค็นก็ 169 บาท";
 * it was ฿249 before). Every period's promotion is shown against it, struck through. */
export const PRO_REGULAR_MONTHLY = 169;

/**
 * Stripe Thailand's standard fee for a domestic card (stripe.com/en-th/pricing, checked 2026-10-25): 3.65% + ฿10 per
 * payment, with VAT on the fee (Stripe's Thailand tax page; 7%, the reduced rate). PromptPay costs less (1.65%), so it
 * nets more; foreign cards (4.75% + ฿10) net up to about ฿2 less on a month.
 */
export const STRIPE_TH_CARD_FEE = { percent: 3.65, fixedBaht: 10, vatPercent: 7 } as const;
/** What the owner keeps from a payment of `total` baht by a domestic card. */
export function netAfterCardFee(total: number, fee: { percent: number; fixedBaht: number; vatPercent: number } = STRIPE_TH_CARD_FEE): number {
  return total - (total * fee.percent / 100 + fee.fixedBaht) * (1 + fee.vatPercent / 100);
}

/** Owner, 2026-10-24: the monthly promotion ran through 30 Nov 2569 (ended for new purchases on 16 Nov 2569 03:00,
 * owner 2026-11-16); then a month costs the regular price (฿169 since 2026-11-15; ฿249 was planned). These two days stay
 * the step of renewals agreed during the promotion.
 * Six months and a year keep their prices. Every price screen states the end date while it runs. */
export const PRO_MONTH_PROMO_LAST_DAY = '2026-11-30';
export const PRO_MONTH_PROMO_NEXT_DAY = '2026-12-01';
/** From this instant a new month is sold at the regular price, everywhere at once: 16 Nov 2569 03:00 Bangkok (owner,
 * 2026-11-16: "159 ปรับเป็น 169 เลยนะตอนนี้"; it was 1 Dec 2569 00:00). The database reserves new orders at the same
 * moment (cashflow_pro_month_amount, the owner's SQL of 2026-11-16). */
export const PRO_MONTH_REGULAR_FROM = Date.parse('2026-11-15T20:00:00Z');
/** 1 Dec 2569 00:00 Bangkok: monthly renewals bought during the promotion keep ฿177 until their first renewal on or after
 * this day, as their consent says ("฿177 ถึงวันที่ 30 พ.ย. 2569 จากนั้น ฿188"); ending the sale early changes nothing for them. */
export const PRO_MONTH_STEP_FROM = Date.parse('2026-11-30T17:00:00Z');

/**
 * The prices, by date (owner, 2026-10-25): the price shown is what the owner nets after Stripe's fee ("กูต้องได้ยอดสุทธิ
 * ตามราคาที่กูตั้งเป๊ะๆ"); the customer pays it plus the fee, shown before paying ("ราคาตั้ง 159 แต่จ่ายจริงแค่บอก
 * ค่าธรรมเนียม"). The charged amount is the lowest whole baht that still nets the shown price after a domestic card's fee
 * (tests/pro-pricing.test.ts checks it). Stripe's catalog holds exactly the charged amounts, with a lookup key per date.
 *   until 30 Nov 2569: ฿159 + ฿18 = ฿177 a month
 *   from 1 Dec 2569:   ฿169 + ฿19 = ฿188 a month (owner, 2026-11-15; ฿249 + ฿22 = ฿271 was planned before)
 *   always:            ฿849 + ฿46 = ฿895 for 6 months, ฿1,490 + ฿72 = ฿1,562 for a year
 *   from 2026-12-04:   ฿459 + ฿30 = ฿489 for 3 months (owner: 3 months and a year on sale, 6 months stays closed; the
 *                      price checked against the owner's AI cost per member first)
 */
const PROMO_PRICES = { net: { month: 159, quarter: 459, halfYear: 849, year: 1490 }, total: { month: 177, quarter: 489, halfYear: 895, year: 1562 } } as const;
const REGULAR_PRICES = { net: { month: PRO_REGULAR_MONTHLY, quarter: 459, halfYear: 849, year: 1490 }, total: { month: 188, quarter: 489, halfYear: 895, year: 1562 } } as const;
export const PRO_PRICE_SCHEDULES = { promo: PROMO_PRICES, regular: REGULAR_PRICES } as const;
export const PERIOD_MONTHS: Record<ProPeriod, number> = { month: 1, quarter: 3, halfYear: 6, year: 12 };
/**
 * Owner, 2027-01-03 ("ไม่บวกค่าธรรมเนียมนะ ... 99 บาทก็คือ99 บาทจริงๆ"): a month of Pro is charged exactly the price shown, ฿169, with no
 * payment fee on top (about ฿166 is left from a PromptPay QR, ฿151 from a card). The database reserves each order at its own
 * amount (cashflow_pro_month_amount), which the owner changes by SQL after the ฿169 prices exist in Stripe; until then an
 * order is still ฿188. So the server asks the database which it is now (services/proMonthPrice.ts) and sells that one, and the
 * payment window always shows what will really be charged. Renewals already agreed at ฿188 stay as agreed.
 */
export const PRO_MONTH_FLAT = { price: PRO_REGULAR_MONTHLY, fee: 0, total: PRO_REGULAR_MONTHLY, months: 1 } as const;
const instant = (now: Date | number) => (typeof now === 'number' ? now : now.getTime());
const scheduleAt = (now: Date | number = Date.now()) => (instant(now) < PRO_MONTH_REGULAR_FROM ? PROMO_PRICES : REGULAR_PRICES);

/** What the owner receives for each period after Stripe's fee, at that time. */
export function proNetTarget(now: Date | number = Date.now()): Record<ProPeriod, number> {
  return { ...scheduleAt(now).net };
}
/** What the customer pays for each period at that time (Stripe's catalog holds these). */
export function proPricing(now: Date | number = Date.now()): Record<ProPeriod, { months: number; total: number; bestValue?: boolean }> {
  const totals = scheduleAt(now).total;
  return { month: { months: 1, total: totals.month }, quarter: { months: 3, total: totals.quarter }, halfYear: { months: 6, total: totals.halfYear }, year: { months: 12, total: totals.year, bestValue: true } };
}

/**
 * Every amount a Pro period has been sold at, in baht. An order and its auto-renewal keep the amount the customer bought
 * and agreed to: ฿159 / ฿849 / ฿1,490 before 25 Oct 2026, then the prices with the payment fee (package 69), and ฿188 a
 * month from 1 Dec 2569 (฿271 stays listed: it was the planned regular charge). The database's rule on orders lists the
 * same amounts (the tiers SQL the owner ran on 2026-11-16).
 */
export const PRO_SOLD_AT: Record<ProPeriod, readonly number[]> = {
  month: [159, PROMO_PRICES.total.month, REGULAR_PRICES.total.month, 271, PRO_MONTH_FLAT.total],
  quarter: [REGULAR_PRICES.total.quarter],
  halfYear: [849, PROMO_PRICES.total.halfYear],
  year: [1490, PROMO_PRICES.total.year],
};

/**
 * A monthly auto-renewal agreed to during the promotion renews at the regular charge from 1 Dec 2569 (owner, 2026-10-25:
 * "ขึ้นเป็น ฿271 เองตั้งแต่ ธ.ค."; consent v4 said ฿271, and since 2026-11-15 the regular charge is ฿188, less than agreed).
 * The app moves the Stripe subscription to the regular price before its first renewal on or after that day
 * (handlers/advance-card-renewals.ts). `agreed` lists the step amounts an order may carry: ฿188 now, ฿271 under v4.
 */
export const PRO_MONTH_RENEWAL_STEP = {
  fromDay: PRO_MONTH_PROMO_NEXT_DAY, from: PRO_MONTH_STEP_FROM, fromTotal: PROMO_PRICES.total.month,
  price: REGULAR_PRICES.net.month, fee: REGULAR_PRICES.total.month - REGULAR_PRICES.net.month, total: REGULAR_PRICES.total.month,
  agreed: [REGULAR_PRICES.total.month, 271] as readonly number[],
} as const;

/**
 * Plus (owner, 2026-11-15: shared/plans.ts): ฿99 a month, the customer paying the card fee as with Pro: ฿99 + ฿16 = ฿115
 * (the lowest whole baht that still nets ฿99); the same every day (no promotion). From 2026-12-04 (owner) also 3 months
 * ฿269 + ฿23 = ฿292 and a year ฿890 + ฿48 = ฿938; no 6 months.
 */
export const PLUS_PRICE = { price: 99, fee: 16, total: 115, months: 1 } as const;
export const PLUS_PRICES: Readonly<Partial<Record<ProPeriod, { price: number; fee: number; total: number; months: number }>>> = {
  month: PLUS_PRICE,
  quarter: { price: 269, fee: 23, total: 292, months: 3 },
  year: { price: 890, fee: 48, total: 938, months: 12 },
};
/** Every amount a Plus period has been sold at, in baht (checked on each order, as Pro's). */
export const PLUS_SOLD_AT: Readonly<Partial<Record<ProPeriod, readonly number[]>>> = {
  month: [PLUS_PRICE.total], quarter: [292], year: [938],
};
export function plusPriceParts(period: ProPeriod = 'month'): { price: number; fee: number; total: number } {
  const plan = PLUS_PRICES[period] ?? PLUS_PRICE;
  return { price: plan.price, fee: plan.fee, total: plan.total };
}

/** "30 พ.ย. 2569" from "2026-11-30", the same on every runtime (no Intl). */
export function thaiShortDate(key: string): string {
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${Number(key.slice(8, 10))} ${months[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(0, 4)) + 543}`;
}
export function proMonthPromoRunning(now: Date | number = Date.now()): boolean {
  return instant(now) < PRO_MONTH_REGULAR_FROM;
}

/** Periods on sale. Owner, 2026-10-25: monthly only in the first phase ("เอาให้เติมแค่รายเดือนก่อน เอาแผงรายปีกับราย
 * 6 เดือนออก ... กลัวคนเติมรายปีไปแล้วมันชิบหาย"). The billing API refuses a closed period (services/prepaidBilling.ts)
 * and every page shows only the open ones; members who bought 6 months or a year keep them until they end. The billing
 * API additionally requires KRAROK_PREPAID_ENABLED and validates the Stripe catalog; the UI waits for checkout_ready. */
// Owner, 2027-01-02 (shared/salesSystem.ts): Pro by the month only, and Plus is not sold any more. Members who bought 3 months,
// a year or Plus keep them, and a card that renews keeps renewing at its price.
export const PRO_CHECKOUT_OPEN: Record<ProPeriod, boolean> = { month: true, quarter: false, halfYear: false, year: false };
export const PRO_PERIODS_ON_SALE: readonly ProPeriod[] = PRO_PERIODS.filter(period => PRO_CHECKOUT_OPEN[period]);
/** The periods whose Stripe prices must exist (the admin page's payment check and its create button): those on sale. */
export const PRO_PERIODS_PRICED: readonly ProPeriod[] = PRO_PERIODS_ON_SALE;
/** Every period Plus had a price for (renewals still charge them); none is on sale. */
export const PLUS_PERIODS_PRICED: readonly ProPeriod[] = PRO_PERIODS.filter(period => Boolean(PLUS_PRICES[period]));
export const PLUS_CHECKOUT_OPEN: Record<ProPeriod, boolean> = { month: false, quarter: false, halfYear: false, year: false };

/**
 * The price shown on screen and the payment fee added at checkout (owner, 2026-10-25, with the plans page: "ราคาตั้ง
 * 159 แต่จ่ายจริงแค่บอกค่าธรรมเนียม แจ้งรายละเอียดก่อนจ่าย"): the fee is shown with the price and in every payment step
 * before the customer pays.
 */
export function proPriceParts(period: ProPeriod, now: Date | number = Date.now()): { price: number; fee: number; total: number } {
  const schedule = scheduleAt(now);
  return { price: schedule.net[period], fee: schedule.total[period] - schedule.net[period], total: schedule.total[period] };
}
/**
 * The parts of an amount charged for a number of months, when it is a Pro price of either date (an order made just
 * before 1 Dec keeps its amount after it) or, for `tier: 'plus'`, the Plus month; else undefined.
 */
export function proPricePartsForCharge(months: number, totalBaht: number, tier: 'plus' | 'pro' = 'pro') {
  if (tier === 'plus') {
    const period = PRO_PERIODS.find(item => PLUS_PRICES[item]?.months === months && PLUS_PRICES[item]?.total === totalBaht);
    return period ? plusPriceParts(period) : undefined;
  }
  const period = PRO_PERIODS.find(item => PERIOD_MONTHS[item] === months);
  if (!period) return undefined;
  if (period === 'month' && totalBaht === PRO_MONTH_FLAT.total) return { price: PRO_MONTH_FLAT.price, fee: PRO_MONTH_FLAT.fee, total: totalBaht };
  for (const schedule of [PROMO_PRICES, REGULAR_PRICES]) {
    if (schedule.total[period] === totalBaht) return { price: schedule.net[period], fee: schedule.total[period] - schedule.net[period], total: totalBaht };
  }
  return undefined;
}

export interface ProPriceDetails {
  months: number;
  /** The price shown (before the payment fee). */
  price: number;
  /** The payment fee added at checkout. */
  fee: number;
  /** What the customer pays: price + fee (Stripe's catalog holds this). */
  total: number;
  /** The regular monthly price times the months. */
  regular: number;
  /** Regular minus the shown price. */
  saving: number;
  /** Against the regular price, rounded to a whole percent. */
  savingPct: number;
  average: number;
  bestValue: boolean;
}

export function proPriceDetails(period: ProPeriod, now: Date | number = Date.now()): ProPriceDetails {
  const { months, bestValue = false } = proPricing(now)[period];
  const { price, fee, total } = proPriceParts(period, now);
  const regular = PRO_REGULAR_MONTHLY * months;
  const saving = Math.max(0, regular - price);
  return { months, price, fee, total, regular, saving, savingPct: regular ? Math.round((saving / regular) * 100) : 0, average: price / months, bestValue };
}

/**
 * A plan's price for a period with what paying ahead saves (owner, 2026-12-04: "ซื้อ 3 เดือนได้ส่วนลดเท่าไร 1 ปีได้ส่วนลด
 * เท่าไร"): against paying the monthly charge that many times, both counted as the customer pays (fee included), so Pro
 * 3 months saves ฿75 (13%) and a year ฿694 (31%); Plus ฿53 (15%) and ฿442 (32%). Undefined when the plan has no such period.
 */
export function planPriceDetails(tier: 'plus' | 'pro', period: ProPeriod, now: Date | number = Date.now()) {
  const parts = tier === 'plus' ? (PLUS_PRICES[period] ? plusPriceParts(period) : undefined) : proPriceParts(period, now);
  if (!parts) return undefined;
  const months = tier === 'plus' ? PLUS_PRICES[period]!.months : PERIOD_MONTHS[period];
  const monthly = tier === 'plus' ? PLUS_PRICE.total : proPriceParts('month', now).total;
  const monthlyTotal = monthly * months;
  const saving = Math.max(0, monthlyTotal - parts.total);
  return { ...parts, months, average: parts.price / months, monthlyTotal, saving, savingPct: monthlyTotal ? Math.round((saving / monthlyTotal) * 100) : 0 };
}

/** "฿1,490"; an average keeps two decimals: "฿141.50". */
export function formatBaht(value: number, decimals = 0): string {
  return `฿${value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}
