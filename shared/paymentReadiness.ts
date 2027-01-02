// The admin page's payment check (owner, 2026-10-27: "ทำระบบชำระเงินให้มันชำระได้ทั้งบัตรเครดิตแล้วก็ QR code ... เป็นยอด
// ใหม่ด้วยนะ"): whether a customer can pay for Pro by card and by PromptPay QR at the price on screen right now, and
// what is missing when not. The server reads Stripe with its own key; nothing secret is in this answer.
import type { ProPeriod } from './proPricing.js';

/** ok: checked and right · problem: checked and wrong · unknown: Stripe would not let the server read it. */
export type ReadinessState = 'ok' | 'problem' | 'unknown';

export interface ReadinessPrice {
  kind: 'one_time' | 'recurring';
  /** Which plan's price (Plus since 2026-11-15), or ซื้อขาด's ('web', 2027-01-02: shared/salesSystem.ts). */
  tier: 'plus' | 'pro' | 'web';
  period: ProPeriod | 'once';
  /** The Bangkok day this price is sold from: today's prices, or the next one's (ซื้อขาด ฿99 from 2027-01-11). */
  from: string;
  /** Sold only from a later day: needed by then, not for paying today. */
  later: boolean;
  /** What checkout charges, in baht. */
  expected: number;
  /** The amount under this price's lookup key in Stripe now, in baht; null when there is none. */
  current: number | null;
  state: 'ok' | 'missing' | 'wrong';
  /** The owner can create it from the admin page (Stripe holds a price of the same kind to copy). */
  creatable: boolean;
}

export interface PaymentReadiness {
  livemode: boolean;
  checkedAt: string;
  /** ready: card and QR work now · blocked: something below stops payments · unknown: a part could not be read. */
  status: 'ready' | 'blocked' | 'unknown';
  /** The next day's price exists as well (ซื้อขาด ฿99 from 11 Jan 2570); null when no later price is planned. */
  nextPriceReady: boolean | null;
  server: { state: ReadinessState; prepaid: boolean; publishableKey: boolean };
  methods: { state: ReadinessState; card: boolean; promptpay: boolean; extra: string[]; permission?: string };
  prices: { state: ReadinessState; items: ReadinessPrice[]; permission?: string };
  /** Stripe tells this app about payments: a card payment turns into Pro only this way. */
  webhook: { state: ReadinessState; missingEvents: string[]; otherHosts: string[]; permission?: string };
  /** Prices the owner can create from the admin page now. */
  creatable: number;
}
