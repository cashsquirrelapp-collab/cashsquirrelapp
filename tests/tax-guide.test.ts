import assert from 'node:assert/strict';
import test from 'node:test';
import { taxGuide, VAT_THRESHOLD } from '../shared/taxGuide.ts';
import type { BusinessProfile } from '../shared/businessProfile.ts';

const profile = (patch: Partial<BusinessProfile> = {}): BusinessProfile => ({ version: 'biz-v1', entity: 'individual', vat: 'no', work: 'design', income: 'per_job', pays: [],
  revenue: 'under_1m', updated_at: '2026-12-01T00:00:00Z', ...patch });
const receipts = (firstHalf: number, year: number, wht = 0) => ({ firstHalf: { gross: firstHalf, wht: 0 }, fullYear: { gross: year, wht } });
const base = { married: false, taxYear: 2026, today: '2026-12-03', missingCertificates: 0 };

test('a freelancer paid per job: the yearly return only, due 31 March of the next year, no half-year return', () => {
  const guide = taxGuide({ ...base, profile: profile(), receipts: receipts(200_000, 480_000, 14_400) });
  assert.equal(guide.status, 'ready');
  assert.equal(guide.be, 2569);
  assert.equal(guide.income, '40(2)');
  assert.equal(guide.half, null);
  assert.deepEqual({ form: guide.annual!.form, must: guide.annual!.must, threshold: guide.annual!.threshold, paperDue: guide.annual!.paperDue, phase: guide.annual!.phase },
    { form: 'pnd90', must: true, threshold: 60_000, paperDue: '2027-03-31', phase: 'before' });
  assert.equal(guide.annual!.daysLeft, 118);
  // 480,000 less the flat 50% capped at 100,000 and the 60,000 personal allowance: 320,000 net.
  // Tax: 150,000 exempt, 150,000 at 5% (7,500), 20,000 at 10% (2,000) = 9,500; less 14,400 withheld: 4,900 back.
  assert.deepEqual({ expense: guide.estimate!.expense, allowance: guide.estimate!.allowance, net: guide.estimate!.net, tax: guide.estimate!.tax, due: guide.estimate!.due, refund: guide.estimate!.refund },
    { expense: 100_000, allowance: 60_000, net: 320_000, tax: 9_500, due: 0, refund: 4_900 });
});

test('income under the threshold: no return is required; a married person may still have to (the spouse counts)', () => {
  assert.equal(taxGuide({ ...base, profile: profile(), receipts: receipts(0, 50_000) }).annual!.must, false);
  assert.equal(taxGuide({ ...base, married: true, profile: profile(), receipts: receipts(0, 100_000) }).annual!.must, 'spouse');
  assert.equal(taxGuide({ ...base, married: true, profile: profile(), receipts: receipts(0, 130_000) }).annual!.must, true);
});

test('own business (40(8)): the half-year return is required from 60,000 received January to June, 1 July to 30 September', () => {
  const guide = taxGuide({ ...base, today: '2026-08-10', profile: profile({ income: 'own_business' }), receipts: receipts(90_000, 150_000) });
  assert.deepEqual({ form: guide.half!.form, must: guide.half!.must, phase: guide.half!.phase, paperDue: guide.half!.paperDue, daysLeft: guide.half!.daysLeft },
    { form: 'pnd94', must: true, phase: 'open', paperDue: '2026-09-30', daysLeft: 51 });
  assert.equal(taxGuide({ ...base, profile: profile({ income: 'own_business' }), receipts: receipts(40_000, 150_000) }).half!.must, false);
  assert.equal(taxGuide({ ...base, profile: profile({ income: 'own_business' }), receipts: receipts(90_000, 150_000) }).half!.phase, 'past');
});

test('both kinds of income: the half-year duty is to be checked and no figure is guessed; not sure counts as 40(2) and says so', () => {
  const mixed = taxGuide({ ...base, profile: profile({ income: 'both' }), receipts: receipts(90_000, 300_000) });
  assert.equal(mixed.half!.must, 'check');
  assert.equal(mixed.estimate, null);
  const unsure = taxGuide({ ...base, profile: profile({ income: 'unsure' }), receipts: receipts(0, 300_000) });
  assert.equal(unsure.income, 'unsure');
  assert.equal(unsure.estimate!.assumes, '40(2)');
});

test('VAT: close from 80% of 1.8 million, over above it; registered accounts are told apart', () => {
  assert.equal(VAT_THRESHOLD, 1_800_000);
  assert.equal(taxGuide({ ...base, profile: profile(), receipts: receipts(0, 1_000_000) }).vat.level, 'ok');
  assert.equal(taxGuide({ ...base, profile: profile(), receipts: receipts(0, 1_500_000) }).vat.level, 'near');
  assert.equal(taxGuide({ ...base, profile: profile(), receipts: receipts(0, 1_900_000) }).vat.level, 'over');
  assert.equal(taxGuide({ ...base, profile: profile({ vat: 'yes' }), receipts: receipts(0, 1_900_000) }).vat.registered, true);
});

test('no answers yet, or a company: the guide says so instead of guessing', () => {
  assert.equal(taxGuide({ ...base, profile: null, receipts: receipts(0, 100_000) }).status, 'no_profile');
  assert.equal(taxGuide({ ...base, profile: profile({ entity: 'company' }), receipts: receipts(0, 100_000) }).status, 'juristic');
});

test('ทำให้แม่นขึ้น: a salary and allowances go through the rule table, each capped, and the tax left is spread to the due month', () => {
  // 480,000 per job + 360,000 salary = 840,000; the shared 50% deduction stays 100,000; allowances: personal 60,000,
  // social security 9,000, one parent 30,000, life 100,000 + health 25,000 capped together at 100,000 = 199,000.
  // Net 541,000: 7,500 + 20,000 + 41,000 x 15% (6,150) = 33,650; withheld 14,400 + 6,000 = 20,400; 13,250 to pay.
  const guide = taxGuide({ ...base, profile: profile(), receipts: receipts(200_000, 480_000, 14_400),
    extras: { salaryYear: 360_000, salaryWht: 6_000, socialSecurity: 9_000, parents: 1, lifeInsurance: 100_000, healthInsurance: 25_000, spouseNoIncome: true } });
  const e = guide.estimate!;
  assert.deepEqual({ salary: e.salary, expense: e.expense, allowance: e.allowance, extra: e.extraAllowance, net: e.net, tax: e.tax, wht: e.wht, due: e.due },
    { salary: 360_000, expense: 100_000, allowance: 199_000, extra: 139_000, net: 541_000, tax: 33_650, wht: 20_400, due: 13_250 });
  // 3 December to 31 March: December, January, February, March.
  assert.deepEqual({ monthsLeft: e.monthsLeft, monthly: e.monthly }, { monthsLeft: 4, monthly: 3_313 });
  // The spouse allowance is only for the married.
  assert.equal(taxGuide({ ...base, married: true, profile: profile(), receipts: receipts(0, 480_000), extras: { spouseNoIncome: true } }).estimate!.allowance, 120_000);
  // Nothing answered: the first figure is unchanged.
  assert.equal(taxGuide({ ...base, profile: profile(), receipts: receipts(200_000, 480_000, 14_400), extras: {} }).estimate!.refund, 4_900);
});

test('ภ.ง.ด.94 has its own figure (30,000 personal, half-year life insurance rule) and its tax is a credit on the yearly return', () => {
  // 40(8): 1,500,000 received January to June: 60% flat (900,000), personal 30,000 → net 570,000 → tax 38,000.
  // Year 2,000,000: 1,200,000 flat, 60,000 personal → net 740,000 → 63,500; less the 38,000 paid with ภ.ง.ด.94 → 25,500.
  const guide = taxGuide({ ...base, profile: profile({ income: 'own_business' }), receipts: receipts(1_500_000, 2_000_000) });
  assert.deepEqual({ expense: guide.halfEstimate!.expense, allowance: guide.halfEstimate!.allowance, net: guide.halfEstimate!.net, tax: guide.halfEstimate!.tax, due: guide.halfEstimate!.due },
    { expense: 900_000, allowance: 30_000, net: 570_000, tax: 38_000, due: 38_000 });
  assert.deepEqual({ tax: guide.estimate!.tax, halfPaid: guide.estimate!.halfPaid, due: guide.estimate!.due }, { tax: 63_500, halfPaid: 38_000, due: 25_500 });
  // Life insurance 40,000 a year counts 20,000 paid January to June: half of the first 10,000 (5,000) + 10,000 above it.
  const insured = taxGuide({ ...base, profile: profile({ income: 'own_business' }), receipts: receipts(1_500_000, 2_000_000), extras: { lifeInsurance: 40_000, parents: 1 } });
  assert.equal(insured.halfEstimate!.allowance, 30_000 + 15_000 + 15_000);
  // Paid per job (40(2)): no half-year return, no half-year figure.
  assert.equal(taxGuide({ ...base, profile: profile(), receipts: receipts(1_500_000, 2_000_000) }).halfEstimate, null);
});

test('actual expenses: 40(8) may use them and the guide compares both ways; 40(2) stays flat whatever is chosen; outside income counts', () => {
  const extras = { actualYear: 1_500_000, expenseMethod: 'flat' as const };
  const guide = taxGuide({ ...base, profile: profile({ income: 'own_business' }), receipts: receipts(1_500_000, 2_000_000), extras });
  // Actual: 2,000,000 − 1,500,000 − 60,000 = 440,000 → 21,500. At half year the year's actual expenses count in
  // proportion (75%, 1,125,000): 1,500,000 − 1,125,000 − 30,000 = 345,000 → 12,000 paid; 9,500 left at the year's end.
  assert.deepEqual(guide.compare, { flat: 25_500, actual: 9_500 });
  const actual = taxGuide({ ...base, profile: profile({ income: 'own_business' }), receipts: receipts(1_500_000, 2_000_000), extras: { ...extras, expenseMethod: 'actual' } });
  assert.deepEqual({ half: actual.halfEstimate!.due, due: actual.estimate!.due }, { half: 12_000, due: 9_500 });
  const perJob = taxGuide({ ...base, profile: profile(), receipts: receipts(200_000, 480_000, 14_400), extras: { ...extras, expenseMethod: 'actual' } });
  assert.deepEqual({ method: perJob.estimate!.method, compare: perJob.compare, refund: perJob.estimate!.refund }, { method: 'flat', compare: null, refund: 4_900 });
  // 20,000 received outside the app in the second half: 500,000 in all → net 340,000 → 11,500, 2,900 back.
  const outside = taxGuide({ ...base, profile: profile(), receipts: receipts(200_000, 480_000, 14_400), extras: { otherSecondHalf: 20_000 } });
  assert.deepEqual({ gross: outside.gross, tax: outside.estimate!.tax, refund: outside.estimate!.refund }, { gross: 500_000, tax: 11_500, refund: 2_900 });
});
