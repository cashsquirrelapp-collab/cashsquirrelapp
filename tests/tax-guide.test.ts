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
