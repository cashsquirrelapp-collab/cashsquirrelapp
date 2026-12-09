import { PLUS_PRICES, proPricing } from './proPricing.js';
import type { PaidTier } from './plans.js';

// Facebook ads measurement (owner, 2026-12-09: "สอนกูยิงแอดบน Facebook ให้ได้ยอดผู้ใช้เยอะๆ ... ยอดผู้มาเติมแอปเราเยอะๆ"
// → "เคทำมาเลย"). Meta learns who signed up and who paid, so the ads look for people like them. Nothing is sent until
// both hold: the Pixel exists (META_PIXEL_ID below, set once the owner makes it in Meta Business) and the visitor chose
// "ยอมรับทั้งหมด" on the cookie banner after it named the ad cookies (services/cookieConsent.ts, version 2).
// The Pixel ID is not a secret: every page that loads the Pixel shows it. The Conversions API token is one (the Worker
// secret META_CAPI_TOKEN, set by the owner); without it only the browser sends.

/** The Pixel's ID: the Pixel "krarok.com" made in the owner's Meta Events Manager, switched on 2026-12-10 (owner:
 *  "เชื่อมทุกอย่าง ... เซตค่าให้มันหมด"). Empty would mean no Pixel, no ad cookies, and the cookie banner's old words. */
export const META_PIXEL_ID = '1135732102628587';

/** The two moments the server also tells Meta about: an account made, and a plan paid. (The landing's LINE button sends
 *  a browser-only Lead, frontend/src/services/metaPixel.ts.) */
export const AD_EVENTS = ['CompleteRegistration', 'Subscribe'] as const;
export type AdEvent = typeof AD_EVENTS[number];

export const pixelOn = (id: string = META_PIXEL_ID) => /^\d{6,20}$/.test(id);

/** What a paid plan is worth to Meta's bidding: one month of it, as charged. */
export const adValueOf = (tier: PaidTier, now: Date | number = Date.now()) => (tier === 'plus' ? PLUS_PRICES.month?.total ?? 0 : proPricing(now).month.total);

/** An event's id, the same in the browser and on the server, so Meta counts it once. */
export const AD_EVENT_ID = /^(CompleteRegistration|Subscribe)-[0-9a-f-]{36}$/;
