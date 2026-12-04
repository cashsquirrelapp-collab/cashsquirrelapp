import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLUS_CHECKOUT_OPEN, PRO_CHECKOUT_OPEN, PRO_MONTH_REGULAR_FROM, PRO_MONTH_RENEWAL_STEP, PRO_REGULAR_MONTHLY, PRO_SOLD_AT, formatBaht, netAfterCardFee, proMonthPromoRunning,
  proNetTarget, proPriceDetails, proPriceParts, proPricePartsForCharge, proPricing, PRO_PERIODS_ON_SALE, PRO_PERIODS_PRICED, PLUS_PERIODS_PRICED, planPriceDetails, plusPriceParts,
} from '../shared/proPricing.js';
import { PRO_MONTHLY_AMOUNT } from '../backend/src/services/stripeSubscriptions.js';

// The owner's prices of 2026-10-20 were ฿159 a month, ฿849 for 6 months and ฿1,490 for a year. Since 2026-10-25 the
// customer pays Stripe's card fee on top, so the owner keeps exactly those amounts: ฿177, ฿895 and ฿1,562, each a
// promotion against the regular month. From 1 Dec 2569 a month is the regular ฿169 shown and ฿188 charged (owner,
// 2026-11-15, with Plus beside it; ฿249 shown and ฿271 charged was planned before).
const PROMO = Date.parse('2026-10-26T05:00:00Z');
const LAST_MOMENT = PRO_MONTH_REGULAR_FROM - 1; // 16 Nov 2569 02:59:59.999 Bangkok (the sale ended early, owner 2026-11-16)
const DECEMBER = Date.parse('2026-12-02T05:00:00Z');

test('Pro prices, regular prices, averages and savings match the owner, until 30 Nov 2569', () => {
  assert.equal(PRO_REGULAR_MONTHLY, 169);
  for (const at of [PROMO, LAST_MOMENT]) {
    assert.deepEqual(proNetTarget(at), { month: 159, quarter: 459, halfYear: 849, year: 1490 });
    assert.deepEqual(Object.fromEntries(Object.entries(proPricing(at)).map(([key, value]) => [key, value.total])), { month: 177, quarter: 489, halfYear: 895, year: 1562 });
    assert.equal(proMonthPromoRunning(at), true);
  }
  // Shown: the price and its saving against the regular price; the payment fee is added at checkout and shown with it
  // (owner, 2026-10-25: "ราคาตั้ง 159 แต่จ่ายจริงแค่บอกค่าธรรมเนียม").
  const month = proPriceDetails('month', PROMO);
  assert.deepEqual([month.price, month.fee, month.total, month.regular, month.saving, month.savingPct, month.bestValue], [159, 18, 177, 169, 10, 6, false]);
  const half = proPriceDetails('halfYear', PROMO);
  assert.deepEqual([half.price, half.fee, half.total, half.regular, half.saving, half.savingPct, half.bestValue], [849, 46, 895, 1014, 165, 16, false]);
  assert.equal(formatBaht(half.average, 2), '฿141.50');
  const year = proPriceDetails('year', PROMO);
  assert.deepEqual([year.price, year.fee, year.total, year.regular, year.saving, year.savingPct, year.bestValue], [1490, 72, 1562, 2028, 538, 27, true]);
  assert.equal(formatBaht(year.average, 2), '฿124.17');
  assert.equal(formatBaht(year.total), '฿1,562');
});

test('from 16 Nov 2569 03:00 Bangkok: a month shows ฿169 and charges ฿188 (฿19 fee); 6 months and a year stay', () => {
  for (const at of [PRO_MONTH_REGULAR_FROM, DECEMBER]) {
    assert.equal(proMonthPromoRunning(at), false);
    assert.deepEqual(proNetTarget(at), { month: 169, quarter: 459, halfYear: 849, year: 1490 });
    assert.deepEqual(Object.fromEntries(Object.entries(proPricing(at)).map(([key, value]) => [key, value.total])), { month: 188, quarter: 489, halfYear: 895, year: 1562 });
  }
  // The sale ended on 16 Nov 2569 03:00 Bangkok (owner, 2026-11-16); renewals agreed during it still step on 1 Dec.
  assert.equal(new Date(PRO_MONTH_REGULAR_FROM).toISOString(), '2026-11-15T20:00:00.000Z');
  assert.equal(new Date(PRO_MONTH_RENEWAL_STEP.from).toISOString(), '2026-11-30T17:00:00.000Z');
  const month = proPriceDetails('month', DECEMBER);
  // No promotion: no saving to show, no struck price (the plans page hides both when the saving is 0).
  assert.deepEqual([month.price, month.fee, month.total, month.regular, month.saving, month.savingPct], [169, 19, 188, 169, 0, 0]);
  assert.deepEqual(proPriceDetails('year', DECEMBER), proPriceDetails('year', PROMO));
  // ฿271 stays among the amounts an order may have agreed to (consent v4).
  assert.deepEqual(PRO_MONTH_RENEWAL_STEP, { fromDay: '2026-12-01', from: Date.parse('2026-11-30T17:00:00Z'), fromTotal: 177, price: 169, fee: 19, total: 188, agreed: [188, 271] });
});

test('a charge is broken down when it is a Pro price of either date for its months', () => {
  assert.deepEqual(proPricePartsForCharge(1, 177), proPriceParts('month', PROMO));
  assert.deepEqual(proPricePartsForCharge(1, 188), proPriceParts('month', DECEMBER));
  // Plus: ฿99 + ฿16 = ฿115, only when the charge is Plus's.
  assert.deepEqual(proPricePartsForCharge(1, 115, 'plus'), { price: 99, fee: 16, total: 115 });
  assert.equal(proPricePartsForCharge(1, 115), undefined);
  assert.equal(proPricePartsForCharge(1, 188, 'plus'), undefined);
  assert.deepEqual(proPricePartsForCharge(12, 1562), { price: 1490, fee: 72, total: 1562 });
  assert.equal(proPricePartsForCharge(1, 159), undefined);
  assert.equal(proPricePartsForCharge(3, 177), undefined);
  assert.deepEqual(PRO_SOLD_AT, { month: [159, 177, 188, 271], quarter: [489], halfYear: [849, 895], year: [1490, 1562] });
});

test('each price is the lowest whole baht that leaves the owner the net target after a Thai card\'s Stripe fee', () => {
  // 3.65% + ฿10 with 7% VAT on the fee (stripe.com/en-th/pricing and Stripe's Thailand tax page, 2026-10-25).
  for (const at of [PROMO, DECEMBER]) {
    const target = proNetTarget(at);
    for (const [period, plan] of Object.entries(proPricing(at)) as [keyof typeof target, { total: number }][]) {
      assert.ok(netAfterCardFee(plan.total) >= target[period], `${period}: ${netAfterCardFee(plan.total)}`);
      assert.ok(netAfterCardFee(plan.total - 1) < target[period], `${period}: one baht less would already do`);
    }
  }
  assert.equal(netAfterCardFee(177).toFixed(2), '159.39');
  assert.equal(netAfterCardFee(188).toFixed(2), '169.96');
  assert.equal(netAfterCardFee(115).toFixed(2), '99.81');
  assert.ok(netAfterCardFee(114) < 99, 'Plus: one baht less would not leave ฿99');
});

test('all supported periods use the same server and display amounts', () => {
  // Owner, 2026-12-04: 3 months and a year are built but hidden until the database and Stripe are ready ("ขึ้นแต่ซ่อนไว้ก่อน");
  // their Stripe prices are made now, so they can open by a switch here. 6 months keeps its price for when it reopens.
  assert.deepEqual(PRO_CHECKOUT_OPEN, {month:true,quarter:false,halfYear:false,year:false});
  assert.deepEqual(PRO_PERIODS_ON_SALE, ['month']);
  assert.deepEqual(PLUS_CHECKOUT_OPEN, {month:true,quarter:false,halfYear:false,year:false});
  assert.deepEqual(PRO_PERIODS_PRICED, ['month','quarter','year']);
  assert.deepEqual(PLUS_PERIODS_PRICED, ['month','quarter','year']);
  assert.deepEqual(Object.values(proPricing(PROMO)).map(p=>[p.months,p.total*100]), [[1,17700],[3,48900],[6,89500],[12,156200]]);
  assert.deepEqual(Object.values(proPricing(DECEMBER)).map(p=>[p.months,p.total*100]), [[1,18800],[3,48900],[6,89500],[12,156200]]);
  assert.ok(PRO_MONTHLY_AMOUNT > 0);
});

test('3 months and a year paid ahead (owner, 2026-12-04): totals and savings against paying each month', () => {
  const pro = (period: 'quarter' | 'year') => planPriceDetails('pro', period, DECEMBER)!;
  const plus = (period: 'quarter' | 'year') => planPriceDetails('plus', period, DECEMBER)!;
  assert.deepEqual([pro('quarter').price, pro('quarter').fee, pro('quarter').total, pro('quarter').saving, pro('quarter').savingPct], [459, 30, 489, 75, 13]);
  assert.deepEqual([pro('year').price, pro('year').fee, pro('year').total, pro('year').saving, pro('year').savingPct], [1490, 72, 1562, 694, 31]);
  assert.deepEqual([plus('quarter').price, plus('quarter').fee, plus('quarter').total, plus('quarter').saving, plus('quarter').savingPct], [269, 23, 292, 53, 15]);
  assert.deepEqual([plus('year').price, plus('year').fee, plus('year').total, plus('year').saving, plus('year').savingPct], [890, 48, 938, 442, 32]);
  // Each total is the least whole baht that still leaves the shown price after the card fee.
  for (const parts of [pro('quarter'), pro('year'), plus('quarter'), plus('year')]) {
    assert.ok(netAfterCardFee(parts.total) >= parts.price && netAfterCardFee(parts.total - 1) < parts.price, String(parts.total));
  }
  assert.equal(planPriceDetails('plus', 'halfYear', DECEMBER), undefined, 'Plus has no 6 months');
  assert.deepEqual(plusPriceParts('quarter'), { price: 269, fee: 23, total: 292 });
  assert.deepEqual(proPricePartsForCharge(3, 292, 'plus'), { price: 269, fee: 23, total: 292 });
  assert.deepEqual(proPricePartsForCharge(12, 938, 'plus'), { price: 890, fee: 48, total: 938 });
});
