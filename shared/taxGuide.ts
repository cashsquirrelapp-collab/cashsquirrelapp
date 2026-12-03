import { isJuristic, type BusinessProfile } from './businessProfile.js';
import { estimatePersonalIncomeTax, type AllowanceInput } from './taxCalc.js';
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

/** What "ทำให้แม่นขึ้น" and the page's own settings add (owner, 2026-12-03): a salary, the allowances, money received
 *  outside the app, and how expenses are deducted. Amounts are baht for the whole year unless named for a half. */
export interface GuideExtras {
  salaryYear?: number; salaryWht?: number;
  socialSecurity?: number; spouseNoIncome?: boolean; children?: number; laterChildren?: number; parents?: number; disabledCare?: number;
  lifeInsurance?: number; healthInsurance?: number; parentsHealthInsurance?: number;
  rmf?: number; thaiEsg?: number; pensionInsurance?: number; providentFund?: number; homeLoanInterest?: number;
  donationsGeneral?: number; donationsDouble?: number;
  /** Money received that the app did not record, January to June and July to December. */
  otherFirstHalf?: number; otherSecondHalf?: number;
  /** Expenses: the flat rate (default) or actual expenses with evidence (40(6) and 40(8) only). */
  expenseMethod?: 'flat' | 'actual'; actualFirstHalf?: number; actualYear?: number;
}
const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
const AMOUNT_IDS: [keyof GuideExtras, string][] = [['socialSecurity', 'social_security'], ['lifeInsurance', 'life_insurance'], ['healthInsurance', 'health_insurance'],
  ['parentsHealthInsurance', 'parent_health_insurance'], ['rmf', 'rmf'], ['pensionInsurance', 'pension_insurance'], ['providentFund', 'provident_fund'],
  ['thaiEsg', 'thai_esg'], ['homeLoanInterest', 'home_loan_interest']];
/** The answers as the estimator's allowance list (rule ids of taxRules.ts). `share` scales paid amounts (the half year). */
export function guideAllowances(extras: GuideExtras | undefined, married: boolean, share = 1): AllowanceInput[] {
  if (!extras) return [];
  const list: AllowanceInput[] = [];
  if (married && extras.spouseNoIncome) list.push({ id: 'spouse', count: 1 });
  const children = Math.floor(amount(extras.children)); if (children) list.push({ id: 'child', count: children });
  const parents = Math.min(4, Math.floor(amount(extras.parents))); if (parents) list.push({ id: 'parent', count: parents });
  const disabled = Math.floor(amount(extras.disabledCare)); if (disabled) list.push({ id: 'disabled_care', count: disabled });
  for (const [key, id] of AMOUNT_IDS) { const value = amount(extras[key]) * share; if (value) list.push({ id, amount: Math.round(value) }); }
  return list;
}
/** Anything answered that changes the figure. */
export const hasGuideExtras = (extras: GuideExtras | undefined, married: boolean) => Boolean(extras && (amount(extras.salaryYear) || amount(extras.salaryWht)
  || guideAllowances(extras, married).length || amount(extras.donationsGeneral) || amount(extras.donationsDouble)));
/** Whether the law lets this income deduct actual expenses instead of the flat rate. */
export const actualAllowedFor = (income: GuideIncome) => income === '40(6)' || income === '40(8)';

export interface TaxGuideInput {
  extras?: GuideExtras;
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
    /** The yearly salary counted in (0 when none was given) and the allowances beyond the personal 60,000. */
    salary: number; extraAllowance: number;
    /** Months from this one to the month the yearly return is due, and the tax still to pay spread over them; null once past. */
    monthsLeft: number | null; monthly: number | null;
    method: 'flat' | 'actual'; donations: number; halfPaid: number;
  };
  /** The half-year return's own figure (ภ.ง.ด.94), for 40(6) and 40(8) income; paid amounts counted at half the year's. */
  halfEstimate: null | { gross: number; expense: number; allowance: number; extraAllowance: number; net: number; tax: number; wht: number; due: number; refund: number; minimumUsed: boolean };
  /** What the yearly figure would be the other way, when actual expenses can be compared with the flat rate. */
  compare: null | { flat: number; actual: number };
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
  const gross = Math.max(0, input.receipts.fullYear.gross) + amount(input.extras?.otherFirstHalf) + amount(input.extras?.otherSecondHalf);
  const wht = Math.max(0, input.receipts.fullYear.wht);
  const share = gross / VAT_THRESHOLD;
  const vat: TaxGuide['vat'] = { registered: input.profile?.vat === 'yes' ? true : input.profile?.vat === 'unsure' ? 'unsure' : false,
    revenue: gross, threshold: VAT_THRESHOLD, share, level: share > 1 ? 'over' : share >= VAT_NEAR_SHARE ? 'near' : 'ok' };
  const base = { be, rules: rules?.status ?? null, gross, wht, vat, certificates: { missing: Math.max(0, input.missingCertificates) } };
  const none = { income: 'unsure' as GuideIncome, annual: null, half: null, estimate: null, halfEstimate: null, compare: null };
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
    const firstHalf = Math.max(0, input.receipts.firstHalf.gross) + amount(input.extras?.otherFirstHalf);
    const opens = `${input.taxYear}-07-01`; const due = `${input.taxYear}-09-30`;
    const phase = phaseOf(input.today, opens, due);
    half = { form: 'pnd94', threshold, must: income === 'mixed' ? (firstHalf > threshold ? 'check' : over(firstHalf, threshold)) : over(firstHalf, threshold), income: firstHalf,
      opens, paperDue: due, paperDueText: rules.deadlines.pnd94Paper, onlineDueText: rules.deadlines.pnd94Internet,
      phase, daysLeft: phase === 'past' ? null : days(input.today, due) };
  }

  // About how much: the flat expense deduction of the income type and the personal allowance, nothing else assumed.
  // Not sure of the type: counted as work done for a payer, 40(2), the commonest for people paid per job (and said so).
  let estimate: TaxGuide['estimate'] = null;
  let halfEstimate: TaxGuide['halfEstimate'] = null;
  let compare: TaxGuide['compare'] = null;
  const assumes: IncomeType | null = income === 'mixed' ? null : income === 'unsure' ? '40(2)' : income;
  const extras = input.extras;
  const canActual = actualAllowedFor(income);
  const method: 'flat' | 'actual' = canActual && extras?.expenseMethod === 'actual' ? 'actual' : 'flat';
  const kind = assumes === '40(6)' ? { kind: 'other' } : {};
  const firstHalfGross = Math.max(0, input.receipts.firstHalf.gross) + amount(extras?.otherFirstHalf);

  // Actual expenses for January to June: as given, else the year's in proportion to what was received by then.
  const actualHalf = extras?.actualFirstHalf !== undefined ? amount(extras.actualFirstHalf) : gross > 0 ? Math.round(amount(extras?.actualYear) * firstHalfGross / gross) : 0;
  // The half-year return first: its tax is a credit on the yearly one.
  const halfRun = (how: 'flat' | 'actual') => (assumes && half && half.must !== false && firstHalfGross > 0
    ? estimatePersonalIncomeTax({ taxYear: be, status, period: 'half', whtCredit: Math.max(0, input.receipts.firstHalf.wht), allowances: guideAllowances(extras, input.married, 0.5),
      incomes: [{ type: assumes, amount: firstHalfGross, ...kind, ...(how === 'actual' ? { method: 'actual' as const, actualExpense: actualHalf } : {}) }] })
    : null);
  const halfResult = halfRun(method);
  if (halfResult?.ok) halfEstimate = { gross: firstHalfGross, expense: halfResult.expenses, allowance: halfResult.total_allowances, extraAllowance: Math.max(0, halfResult.total_allowances - 30_000),
    net: halfResult.net_income, tax: halfResult.assessed_tax, wht: halfResult.withheld_credit, due: halfResult.due, refund: halfResult.overpaid, minimumUsed: halfResult.minimum_tax.used };

  // About how much for the year: the expense deduction of the income type, the allowances answered, nothing else assumed.
  // Not sure of the type: counted as work done for a payer, 40(2), the commonest for people paid per job (and said so).
  if (assumes && gross > 0) {
    const salary = amount(extras?.salaryYear);
    const paidAtHalf = (how: 'flat' | 'actual') => { const r = how === method ? halfResult : halfRun(how); return r?.ok && half?.must === true ? r.due : 0; };
    const run = (how: 'flat' | 'actual') => estimatePersonalIncomeTax({ taxYear: be, status, whtCredit: wht + amount(extras?.salaryWht) + paidAtHalf(how), allowances: guideAllowances(extras, input.married),
      donationsGeneral: amount(extras?.donationsGeneral), donationsDouble: amount(extras?.donationsDouble), laterChildrenFrom2561: amount(extras?.laterChildren),
      incomes: [{ type: assumes, amount: gross, firstHalf: firstHalfGross, ...kind, ...(how === 'actual' ? { method: 'actual' as const, actualExpense: amount(extras?.actualYear) } : {}) },
        ...(salary ? [{ type: '40(1)' as IncomeType, amount: salary }] : [])] });
    const result = run(method);
    if (result.ok) {
      const halfPaid = paidAtHalf(method);
      const [year, month] = input.today.split('-').map(Number);
      const monthsLeft = annualPhase === 'past' ? null : Math.max(1, (input.taxYear + 1) * 12 + 3 - (year * 12 + month) + 1);
      estimate = { assumes, expense: result.expenses, allowance: result.total_allowances, net: result.net_income, tax: result.assessed_tax, wht: result.withheld_credit - halfPaid,
        due: result.due, refund: result.overpaid, minimumUsed: result.minimum_tax.used, salary, extraAllowance: Math.max(0, result.total_allowances - 60_000),
        monthsLeft, monthly: monthsLeft && result.due > 0 ? Math.ceil(result.due / monthsLeft) : null, method, donations: result.donations, halfPaid };
      if (canActual && amount(extras?.actualYear) > 0) {
        const other = run(method === 'flat' ? 'actual' : 'flat');
        const net = (r: ReturnType<typeof run>) => (r.ok ? r.due - r.overpaid : 0);
        compare = method === 'flat' ? { flat: net(result), actual: net(other) } : { flat: net(other), actual: net(result) };
      }
    }
  }
  return { ...base, status: 'ready', income, annual, half, estimate, halfEstimate, compare };
}
