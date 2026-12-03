import React from 'react';
import type { AppSettings, Expense, Job, TaxAllowanceInput, TaxYearInputs } from '../../../../shared/types';
import { readBusinessProfile } from '../../../../shared/businessProfile';
import { taxExpenseSummaryForYear, taxInputsForYear, taxReceiptSummaryForYear, withTaxInputsForYear } from '../../../../shared/tax';
import { taxGuide, type GuideExtras, type TaxGuideInput } from '../../../../shared/taxGuide';
import { paidYearOf, wht50StatusOf } from '../../../../shared/vaultStatus';
import { useVaultMaybe } from '../vault/VaultProvider';
import { tr } from '../../i18n/tr';

// One model for the tax page, its CSV and Excel files and the printed summary, so they can never disagree. Every figure
// is shared/taxGuide.ts over the verified rule table; nothing here calls a model.
//
// Saved per tax year in settings.taxInputsByYear: money received outside the app and the actual expenses in the fields
// the page always used (firstHalfOtherRevenue, deductionMethod, ...), the allowances in `guide`. The old calculator's
// allowance list and the guide's first per-account answers are read as a starting point.

export const todayBangkok = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

const LEGACY_KEYS: Record<TaxAllowanceInput['key'], keyof GuideExtras> = {
  life_insurance: 'lifeInsurance', health_insurance: 'healthInsurance', rmf: 'rmf', thai_esg: 'thaiEsg', social_security: 'socialSecurity', child: 'children', parent: 'parents',
};
function fromLegacy(list: TaxAllowanceInput[] | undefined): GuideExtras {
  const out: Record<string, number> = {};
  for (const item of list ?? []) {
    const key = LEGACY_KEYS[item.key];
    if (key) out[key] = item.key === 'child' || item.key === 'parent' ? Math.max(0, item.quantity ?? 0) : Math.max(0, item.value || 0);
  }
  return out as GuideExtras;
}

/** The keys kept in `guide` (the rest live in the page's own fields). */
const PAGE_KEYS = new Set<keyof GuideExtras>(['otherFirstHalf', 'otherSecondHalf', 'expenseMethod', 'actualFirstHalf', 'actualYear']);
export const allowanceOnly = (extras: GuideExtras): GuideExtras =>
  Object.fromEntries(Object.entries(extras).filter(([key, value]) => !PAGE_KEYS.has(key as keyof GuideExtras) && value !== undefined)) as GuideExtras;

export function useTaxModel({ jobs, expenses, settings, taxYear }: { jobs: Job[]; expenses: Expense[]; settings: AppSettings; taxYear: number }) {
  const vault = useVaultMaybe();
  const profile = readBusinessProfile(settings.business);
  const married = settings.taxGuide?.married === true;
  const salary = settings.taxGuide?.salary === true;
  const receipts = React.useMemo(() => taxReceiptSummaryForYear(jobs, taxYear), [jobs, taxYear]);
  const lastReceipts = React.useMemo(() => taxReceiptSummaryForYear(jobs, taxYear - 1), [jobs, taxYear]);
  const recorded = React.useMemo(() => taxExpenseSummaryForYear(expenses, taxYear), [expenses, taxYear]);
  const missing = React.useMemo(() => (vault ? jobs.filter(job => paidYearOf(job) === taxYear && wht50StatusOf(job, vault.files) === 'waiting').length : 0), [jobs, taxYear, vault]);
  const inputs: TaxYearInputs = taxInputsForYear(settings, taxYear);
  const actualFirstHalf = inputs.firstHalfActualExpenseOverride ?? recorded.firstHalf;
  const actualSecondHalf = inputs.secondHalfActualExpenseOverride ?? recorded.secondHalf;
  // Once the year has its own answers they are the whole list (a removed allowance stays removed).
  const allowances: GuideExtras = inputs.guide ?? { ...settings.taxGuide?.extras, ...fromLegacy(inputs.allowances) };
  const extras: GuideExtras = { ...allowances, otherFirstHalf: inputs.firstHalfOtherRevenue, otherSecondHalf: inputs.secondHalfOtherRevenue,
    expenseMethod: inputs.deductionMethod === 'ตามจริง' ? 'actual' : 'flat', actualFirstHalf, actualYear: actualFirstHalf + actualSecondHalf };
  const input: TaxGuideInput = { profile, married, taxYear, today: todayBangkok(), missingCertificates: missing, extras,
    receipts: { firstHalf: { gross: receipts.firstHalf.gross, wht: receipts.firstHalf.wht }, fullYear: { gross: receipts.fullYear.gross, wht: receipts.fullYear.wht } } };
  const guide = taxGuide(input);
  const update = (patch: Partial<TaxYearInputs>) => withTaxInputsForYear(settings, taxYear, patch);
  return {
    profile, married, salary, receipts, lastReceipts, recorded, inputs, allowances, extras, input, guide, missing, update,
    payments: { firstHalf: receipts.firstHalfRows.length, secondHalf: receipts.secondHalfRows.length },
    actual: { firstHalf: actualFirstHalf, secondHalf: actualSecondHalf, edited: inputs.firstHalfActualExpenseOverride !== undefined || inputs.secondHalfActualExpenseOverride !== undefined },
  };
}
export type TaxModel = ReturnType<typeof useTaxModel>;

/** The summary both files and the printed page show: label, half year, whole year. */
export function summaryRows(model: TaxModel): [string, string | number, string | number][] {
  const { guide } = model;
  const h = guide.halfEstimate; const y = guide.estimate;
  const dash = '-';
  const firstHalf = model.receipts.firstHalf.gross + (model.extras.otherFirstHalf ?? 0);
  return [
    [tr("ปีภาษี"), guide.be, guide.be],
    [tr("รายได้จากงานที่บันทึกในแอป"), model.receipts.firstHalf.gross, model.receipts.fullYear.gross],
    [tr("รายได้นอกแอป"), model.extras.otherFirstHalf ?? 0, (model.extras.otherFirstHalf ?? 0) + (model.extras.otherSecondHalf ?? 0)],
    [tr("รายได้รวม"), firstHalf, guide.gross],
    [tr("หัก ค่าใช้จ่าย"), h?.expense ?? dash, y?.expense ?? dash],
    [tr("หัก ค่าลดหย่อน"), h?.allowance ?? dash, y?.allowance ?? dash],
    [tr("หัก เงินบริจาค"), dash, y?.donations ?? dash],
    [tr("เงินได้สุทธิ"), h?.net ?? dash, y?.net ?? dash],
    [tr("ภาษีที่คำนวณได้"), h?.tax ?? dash, y?.tax ?? dash],
    [tr("หัก ภาษีหัก ณ ที่จ่าย"), h?.wht ?? dash, y?.wht ?? dash],
    [tr("หัก ภาษีที่จ่ายตอนยื่นครึ่งปี"), dash, y?.halfPaid ?? dash],
    [tr("ต้องชำระเพิ่มโดยประมาณ"), h?.due ?? dash, y?.due ?? dash],
    [tr("ได้เงินคืนโดยประมาณ"), h?.refund ?? dash, y?.refund ?? dash],
  ];
}
