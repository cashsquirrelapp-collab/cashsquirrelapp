// What a checkout is for, in one shape for everything sold or still renewing: ซื้อขาด ('web', paid once), Pro, and the Plus
// members who renew (owner, 2027-01-02: shared/salesSystem.ts). The payment dialogs read prices only through here.
import { PLUS_PRICES, plusPriceParts, proPriceParts, proPricePartsForCharge, proPricing, type ProPeriod } from './proPricing.js';
import { PLAN_NAMES, type PaidTier } from './plans.js';
import { LICENCE_MONTHS, LICENCE_PRICES, LICENCE_TIER, licencePriceAt, type LICENCE_PERIOD } from './salesSystem.js';

export type CheckoutTier = PaidTier | typeof LICENCE_TIER;
export type CheckoutPeriod = ProPeriod | typeof LICENCE_PERIOD;
type Parts = { price: number; fee: number; total: number };

/** The name a payment dialog gives it. Thai; the app runs it through tr(). */
export const CHECKOUT_NAMES: Readonly<Record<CheckoutTier, string>> = { ...PLAN_NAMES, [LICENCE_TIER]: 'ซื้อขาด' };
export const isLicence = (tier: CheckoutTier): tier is typeof LICENCE_TIER => tier === LICENCE_TIER;

/** The months an order for it runs, and its price and fee now. */
export function checkoutParts(tier: CheckoutTier, period: CheckoutPeriod, now: Date | number = Date.now()): Parts & { months: number } {
  if (isLicence(tier) || period === 'once') return { ...licencePriceAt(now), months: LICENCE_MONTHS };
  if (tier === 'plus') return { ...plusPriceParts(period), months: (PLUS_PRICES[period] ?? PLUS_PRICES.month!).months };
  return { ...proPriceParts(period, now), months: proPricing()[period].months };
}

/** The parts of an amount really charged (an order made just before a price changed keeps its amount); undefined: never sold at it. */
export function checkoutPartsForCharge(tier: CheckoutTier, months: number, totalBaht: number): Parts | undefined {
  if (!isLicence(tier)) return proPricePartsForCharge(months, totalBaht, tier);
  const sold = months === LICENCE_MONTHS ? Object.values(LICENCE_PRICES).find(price => price.total === totalBaht) : undefined;
  return sold ? { ...sold } : undefined;
}
