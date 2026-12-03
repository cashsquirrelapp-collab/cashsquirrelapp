import { isJuristic, type BusinessProfile } from './businessProfile.js';
import { estimatePersonalIncomeTax } from './taxCalc.js';
import { TAX_RULES, type IncomeType } from './taxRules.js';

// "พาไปยื่นภาษี" (owner, 2026-12-03: "ให้คนที่ไม่รู้ภาษีจ่ายภาษีถูก ... นำพาเขาไปจ่ายอย่างถูกต้อง ได้ยื่นได้ง่าย"): for a person
// (not a company) the three things a beginner does not know, from the account's own records and the business answers
// already asked (businessProfile.ts): must I file, which return and when; about how much; what to get ready. Every figure
// comes from the verified rule table (taxRules.ts) through the tested estimator (taxCalc.ts); nothing here calls a model,
// so the guide costs nothing to show. It returns data only: the page writes the sentences, in the app's languages.
//
// Checked against the Revenue Department on 2026-12-03: the half-year return (ภ.ง.ด.94) is for income under section
// 40(5)-(8) received January to June, filed 1 July to 30 September, from 60,000 baht (single) or 120,000 (married)
// (rd.go.th, วิธีกรอกแบบ ภ.ง.ด.94 ปีภาษี 2569); VAT registration is required within 30 days of revenue from goods or
// services passing 1.8 million baht a year (rd.go.th/7061.html). This is an estimate and a route, never a ruling.

export const VAT_THRESHOLD = 1_800_000;
/** From this share of the threshold the guide says the account is close. */
export const VAT_NEAR_SHARE = 0.8;

export type GuideIncome = IncomeType | 'mixed' | 'unsure';
export type GuidePhase = 'before' | 'open' | 'past';
export interface GuideReturn {
  form: 'pnd90' | 'pnd94';
  /** Income that makes this return required, and whether the account has passed it ('spouse': married, own income under it). */
  threshold: number;
  must: boolean | 'spouse' | 'check';
  income: number;
  opens: string;
  paperDue: string;
  /** The last day online as the Revenue Department announced it, in Thai words; null while it has not been announced. */
  onlineDueText: string | null;
  paperDueText: string;
  phase: GuidePhase;
  /** Days until the paper deadline (0 on the day); null once it has passed. */
  daysLeft: number | null;
}

export interface TaxGuideInput {
  profile: BusinessProfile | null;
  married: boolean;
  /** Tax year, CE. */
  taxYear: number;
  /** Today in Bangkok, YYYY-MM-DD. */
  today: string;
  /** Money received in the tax year from the account's jobs (shared/tax.ts taxReceiptSummaryForYear). */
  receipts: { firstHalf: { gross: number; wht: number }; fullYear: { gross: number; wht: number } };
  /** Withholding certificates (50 ทวิ) still not received for the year's jobs. */
  missingCertificates: number;
}

export interface TaxGuide {
  status: 'ready' | 'no_profile' | 'juristic' | 'no_rules';
  /** Tax year in the Buddhist Era, as people say it. */
  be: number;
  rules: 'verified' | 'carried' | null;
  income: GuideIncome;
  gross: number;
  wht: number;
  annual: GuideReturn | null;
  half: GuideReturn | null;
  /** About how much tax, with only the personal allowance counted; null when the income type is not known well enough. */
  estimate: null | {
    assumes: IncomeType;
    expense: number; allowance: number; net: number; tax: number; wht: number; due: number; refund: number; minimumUsed: boolean;
  };
  vat: { registered: boolean | 'unsure'; revenue: number; threshold: number; share: number; level: 'ok' | 'near' | 'over' };
  certificates: { missing: number };
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const phaseOf = (today: string, opens: string, due: string): GuidePhase => (today < opens ? 'before' : today > due ? 'past' : 'open');

/** The section of income the business answers stand for. */
export function guideIncome(profile: Pick<BusinessProfile, 'income'>): GuideIncome {
  return profile.income === 'per_job' ? '40(2)' : profile.income === 'own_business' ? '40(8)' : profile.income === 'profession' ? '40(6)'
    : profile.income === 'both' ? 'mixed' : 'unsure';
}

export function taxGuide(input: TaxGuideInput): TaxGuide {
  const be = input.taxYear + 543;
  const rules = TAX_RULES[be];
  const gross = Math.max(0, input.receipts.fullYear.gross);
  const wht = Math.max(0, input.receipts.fullYear.wht);
  const share = gross / VAT_THRESHOLD;
  const vat: TaxGuide['vat'] = { registered: input.profile?.vat === 'yes' ? true : input.profile?.vat === 'unsure' ? 'unsure' : false,
    revenue: gross, threshold: VAT_THRESHOLD, share, level: share > 1 ? 'over' : share >= VAT_NEAR_SHARE ? 'near' : 'ok' };
  const base = { be, rules: rules?.status ?? null, gross, wht, vat, certificates: { missing: Math.max(0, input.missingCertificates) } };
  const none = { income: 'unsure' as GuideIncome, annual: null, half: null, estimate: null };
  if (!input.profile) return { ...base, ...none, status: 'no_profile' };
  if (isJuristic(input.profile.entity)) return { ...base, ...none, status: 'juristic' };
  if (!rules) return { ...base, ...none, status: 'no_rules' };

  const income = guideIncome(input.profile);
  const status = input.married ? 'married' as const : 'single' as const;
  const over = (amount: number, threshold: number): boolean | 'spouse' => (amount > threshold ? true : input.married ? 'spouse' : false);

  // The yearly return: ภ.ง.ด.90 for any income other than wages alone, 1 January to 31 March of the next year.
  const annualThreshold = input.married ? rules.filing.pnd90.married : rules.filing.pnd90.single;
  const annualOpens = `${input.taxYear + 1}-01-01`; const annualDue = `${input.taxYear + 1}-03-31`;
  const annualPhase = phaseOf(input.today, annualOpens, annualDue);
  const annual: GuideReturn = { form: 'pnd90', threshold: annualThreshold, must: over(gross, annualThreshold), income: gross,
    opens: annualOpens, paperDue: annualDue, paperDueText: rules.deadlines.paper, onlineDueText: rules.deadlines.internet,
    phase: annualPhase, daysLeft: annualPhase === 'past' ? null : days(input.today, annualDue) };

  // The half-year return: only income under 40(5)-(8); with both kinds of income the part that counts is not known here.
  let half: GuideReturn | null = null;
  if (income === '40(6)' || income === '40(8)' || income === 'mixed') {
    const threshold = input.married ? rules.filing.pnd94.married : rules.filing.pnd94.single;
    const firstHalf = Math.max(0, input.receipts.firstHalf.gross);
    const opens = `${input.taxYear}-07-01`; const due = `${input.taxYear}-09-30`;
    const phase = phaseOf(input.today, opens, due);
    half = { form: 'pnd94', threshold, must: income === 'mixed' ? (firstHalf > threshold ? 'check' : over(firstHalf, threshold)) : over(firstHalf, threshold), income: firstHalf,
      opens, paperDue: due, paperDueText: rules.deadlines.pnd94Paper, onlineDueText: rules.deadlines.pnd94Internet,
      phase, daysLeft: phase === 'past' ? null : days(input.today, due) };
  }

  // About how much: the flat expense deduction of the income type and the personal allowance, nothing else assumed.
  // Not sure of the type: counted as work done for a payer, 40(2), the commonest for people paid per job (and said so).
  let estimate: TaxGuide['estimate'] = null;
  const assumes: IncomeType | null = income === 'mixed' ? null : income === 'unsure' ? '40(2)' : income;
  if (assumes && gross > 0) {
    const result = estimatePersonalIncomeTax({ taxYear: be, status, whtCredit: wht,
      incomes: [{ type: assumes, amount: gross, firstHalf: input.receipts.firstHalf.gross, ...(assumes === '40(6)' ? { kind: 'other' } : {}) }] });
    if (result.ok) {
      estimate = { assumes, expense: result.expenses, allowance: result.total_allowances, net: result.net_income, tax: result.assessed_tax, wht: result.withheld_credit,
        due: result.due, refund: result.overpaid, minimumUsed: result.minimum_tax.used };
    }
  }
  return { ...base, status: 'ready', income, annual, half, estimate };
}
