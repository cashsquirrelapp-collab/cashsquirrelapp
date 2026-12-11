// Free / Plus / Pro. What each plan gives, in one place: every check on the server and every screen reads it from here.
//
// 2026-12-03 (owner: "ถ้าเป็นโทเค็นเนี่ยคนจะยังไม่ค่อยเข้าใจ ... ฟังก์ชันฟรีสามารถเก็บได้ 10 ใบ ... plus 20 ... โปรไม่จำกัด", then
// "ไม่จำกัดกูว่ามันอันตราย ... กำไรกูได้แค่ประมาณ 40%", "ออกเอกสารได้ไม่จำกัด เพราะมันไม่มีรายจ่าย", "คลังเก็บเอกสารให้เป็นกิ๊ก",
// "ฟรีไม่สามารถดูได้" for the tax page, and the reminders for Plus and Pro only): plans are told in things people
// recognise, never in tokens.
//
//   Free   bills/slips read by เลขา 10 a month, 10 new documents a month, 100 MB of files, Excel import once a month,
//          Google Sheets (2026-12-04, owner: "Google Sheet อะให้ทุกคนสามารถเชื่อมได้").
//   Plus   ฿99 a month (charged ฿115): 50 bills a month, documents without limit with the brand's colours, 1 GB, Excel 5 a
//          month, Google Sheets, the 08:00 reminders, the monthly summary and the 50 ทวิ follow-up, payment reminders to
//          clients. No tax page and no tax-season reminder (2026-12-04, owner: "Plus อะเตือนภาษีไม่มี").
//   Pro    ฿169 a month (charged ฿188): everything in Plus, bills without limit (a fair-use ceiling no one doing real work
//          meets, PRO_BILL_READS_FAIR_USE), 5 GB, Excel 20 a month, reports, the tax page and the tax-season reminder.
// Reminders at a time the person picks (เตือนใน LINE, shared/jobReminders.ts), a month (owner, 2026-12-11: "ฟังก์ชันฟรีเตือนได้
// แค่ 5 ครั้ง ... โปรเตือนได้ไม่จำกัด ... พลัสเตือนได้ 20 ครั้ง"): Free 5, Plus 20, Pro no limit.
// เลขา's chat still runs on a monthly AI allowance (tokens) behind the scenes, so the AI bill has a ceiling; customers are
// never told the word. A trial, an owner's grant and the staging owner count as Pro, as before.

import { VAULT_MAX_FILES } from './vault.js';

export type PlanTier = 'free' | 'plus' | 'pro';
export type PaidTier = Exclude<PlanTier, 'free'>;
export const PAID_TIERS: readonly PaidTier[] = ['plus', 'pro'];
export const isPaidTier = (value: unknown): value is PaidTier => value === 'plus' || value === 'pro';

/** The name each plan has on screen. */
export const PLAN_NAMES: Record<PlanTier, string> = { free: 'Free', plus: 'Plus', pro: 'Pro' };

export interface PlanLimits {
  /** AI allowance a month for เลขา, kept behind the scenes (Free: the server's FREE_MONTHLY_TOKENS; null here). */
  tokens: number | null;
  /** Bills, slips and receipts read by เลขา in a month (a picture is one, a PDF one per page); null = no limit shown (fair use applies). */
  billReadsPerMonth: number | null;
  /** The most pages of one PDF เลขา reads (owner, 2026-12-04: "PDF ด้วยนะกันไว้หน่อย คนใช้ฟรีอาจจะใช้เยอะ"). */
  pdfPagesPerFile: number;
  /** New documents a month; null = no limit. */
  documentsPerMonth: number | null;
  /** The vault's space in bytes (counted over every file kept). */
  vaultBytes: number;
  /** Files kept in the vault: the same ceiling for every plan now that space is what is counted. */
  vaultFiles: number;
  /** LINE reminders at a time the person picks, a month (counted by the reminder's month); null = no limit. */
  timedRemindersPerMonth: number | null;
  /** Excel/CSV files brought in a month (the import window). */
  excelImportsPerMonth: number;
  /** Google Sheets connected both ways. */
  sheets: boolean;
  /** The brand's colours and logo on documents. */
  brandDocuments: boolean;
  /** The 08:00 reminders: work to deliver and money due (LINE and email), and payment reminders to send to clients. */
  dailyReminders: boolean;
  /** The monthly summary email/LINE card and the 50 ทวิ follow-up. */
  proReminders: boolean;
  /** The tax-season reminder (ภ.ง.ด.94 / 90): Pro only, with the tax page. */
  taxReminder: boolean;
  /** The tax page. */
  taxPage: boolean;
  /** Reports with periods (Free sees the whole time). */
  proPages: boolean;
}

const MB = 1024 * 1024;
/** Pro reads bills "without limit": a ceiling no one doing real work meets, so one account cannot run up the AI bill. */
export const PRO_BILL_READS_FAIR_USE = 300;

export const PLAN_LIMITS: Readonly<Record<PlanTier, PlanLimits>> = {
  free: { tokens: null, billReadsPerMonth: 10, pdfPagesPerFile: 5, documentsPerMonth: 10, vaultBytes: 100 * MB, vaultFiles: VAULT_MAX_FILES, timedRemindersPerMonth: 5, excelImportsPerMonth: 1,
    sheets: true, brandDocuments: false, dailyReminders: false, proReminders: false, taxReminder: false, taxPage: false, proPages: false },
  plus: { tokens: 650, billReadsPerMonth: 50, pdfPagesPerFile: 10, documentsPerMonth: null, vaultBytes: 1024 * MB, vaultFiles: VAULT_MAX_FILES, timedRemindersPerMonth: 20, excelImportsPerMonth: 5,
    sheets: true, brandDocuments: true, dailyReminders: true, proReminders: true, taxReminder: false, taxPage: false, proPages: false },
  pro: { tokens: 1650, billReadsPerMonth: null, pdfPagesPerFile: 20, documentsPerMonth: null, vaultBytes: 5 * 1024 * MB, vaultFiles: VAULT_MAX_FILES, timedRemindersPerMonth: null, excelImportsPerMonth: 20,
    // taxReminder back on for Pro on 2026-12-06 once the new tax page was live (owner chose "เปิดเตือนกลับ"): 2 December to
    // prepare, 2 January when filing opens, 2 March before the deadline (services/taxSeason.ts).
    sheets: true, brandDocuments: true, dailyReminders: true, proReminders: true, taxReminder: true, taxPage: true, proPages: true },
};

/** The ceiling actually applied to bill reads this month (Pro's is the fair-use one). */
export const billReadCeiling = (tier: PlanTier) => PLAN_LIMITS[tier].billReadsPerMonth ?? PRO_BILL_READS_FAIR_USE;

/** Space in words: 100 MB, 1 GB, 5 GB. */
export function spaceLabel(bytes: number): string {
  if (bytes >= 1024 * MB) { const gb = bytes / (1024 * MB); return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`; }
  const mb = bytes / MB;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1).replace(/\.0$/, '')} MB`;
}

/** The paid plan a subscription row names: 'plus_prepaid' / 'plus_monthly' are Plus, every other paid plan is Pro. */
export function paidTierOfPlan(plan: string | null | undefined): PaidTier {
  return typeof plan === 'string' && plan.startsWith('plus_') ? 'plus' : 'pro';
}

/**
 * The plan an account has now, from its subscription row (the database names the plan: supabase cashflow_refresh_
 * effective_subscription), whether its trial is running, and whether it is the staging owner. The same rule as before
 * for who is paid (active, and an admin grant or an unexpired period); only which paid plan is new.
 */
export function planTierOf(input: {
  sub: { status?: string | null; plan?: string | null; current_period_end?: string | null } | null | undefined;
  trial?: boolean; owner?: boolean; now?: number;
}): PlanTier {
  const { sub, now = Date.now() } = input;
  if (input.owner) return 'pro';
  if (['admin_revoked', 'admin_removed'].includes(String(sub?.plan))) return 'free';
  if (input.trial) return 'pro';
  const active = ['active', 'trialing'].includes(String(sub?.status)) && (
    sub?.plan === 'admin_grant' || (!!sub?.current_period_end && new Date(sub.current_period_end).getTime() > now));
  return active ? paidTierOfPlan(sub?.plan) : 'free';
}

/** Whether a plan reaches another: Pro covers everything Plus has. */
export const tierAtLeast = (tier: PlanTier, wanted: PaidTier) => (wanted === 'plus' ? tier === 'plus' || tier === 'pro' : tier === 'pro');
