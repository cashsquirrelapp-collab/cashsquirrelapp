import type { BoardLook } from './boardLook.js';
import type { DocumentColorKey } from './documentColors.js';
import type { QuoteApproval, QuoteLinkRecord } from './quoteApproval.js';
import type { OnboardingRecord } from './onboarding.js';
import type { BusinessProfile } from './businessProfile.js';
import type { ReceiptSigners } from './substituteReceipt.js';
export interface StatusOption {
  id: string;
  label: string;
  behavior: 'done' | 'partial' | 'pending';
}

export interface JobInstallment {
  id: string;
  label: string;
  amount: number;
  dueDate: string | null;
  paidAt: string | null;
  status: 'pending' | 'paid';
}

/** One piece of a job sold as a lot, งานย่อย (shared/jobParts.ts). It never holds money: that stays on the job. */
export interface JobPart {
  id: string;
  name: string;
  /** Its สถานะงาน, one of the account's own words (shared/workStages.ts). */
  stage?: string | null;
  /** The day it is planned for, and the day it went out. */
  date?: string | null;
  sent?: boolean;
  sentDate?: string | null;
  /** Ticked as sent while its status stays its own ("ส่งให้ตรวจดราฟ"); without it a sent piece stands under ส่งงานแล้ว. */
  stageSent?: boolean;
  /** The statuses it was ticked ส่งแล้ว under, each with the day (the status's id, or 'none' without one): the tick is that status's own (shared/jobParts.ts). */
  sentAt?: Record<string, string>;
  /** What the person's columns for งานย่อย hold for this piece, by the column's id (settings.partColumns). */
  fields?: Record<string, string | number | boolean>;
  note?: string;
  /** Its own files, by their ids in the vault; each is kept there under the job. */
  files?: string[];
}

/** One line of คิดเงินเพิ่ม (shared/jobExtras.ts): a price, the times it was done, and how many of them the job's price already holds. */
export interface JobExtra {
  id: string;
  name: string;
  price: number;
  count: number;
  free: number;
  /** Added by a status that holds an amount, and what it was counted for: the job, or the ids of its งานย่อย. */
  stage?: string;
  from?: string[];
  /** Counted on each งานย่อย by itself: the times done, by the piece's id, each with `free` of its own. `count` then holds `free` and the times that are money. */
  each?: Record<string, number>;
}

export interface Job {
  id: string;
  name: string;
  type: string; // 'Sponsored' | 'Video Production' | 'Digital Product' | 'Consulting' | 'Other' or custom
  client: string;
  value: number;
  received: number;
  pending: number;
  status: string; // can be 'pending', 'partial', 'done', or custom status ID
  creditTerm: number; // 0 | 30 | 45 | 50 | 60 | 90
  postDate?: string; // ISO date string (YYYY-MM-DD)
  startDate?: string; // ISO date string (YYYY-MM-DD) - Date received/started prep
  isPosted?: boolean; // Whether the deal is posted/aired yet
  /** The person set the work stage themselves: the connected sheet's guess (from dates and payment) never moves it back. */
  stageByHand?: boolean;
  /** Said to be delivered as a whole while งานย่อย were not ticked ส่งแล้ว: it stays closed, and the ticks stay the person's own (shared/jobStage.ts). */
  sentWhole?: boolean | null;
  /** Taken up again after a delivery: the day it had gone out (postDate then), no deadline. Null once a new day was given (shared/deliveryDay.ts). */
  sentBefore?: string | null;
  /** สถานะงาน (shared/workStages.ts), one of the account's own words. Never the payment status or the delivery. */
  workStage?: string | null;
  /** The status was chosen after the job was delivered, so it is still the one to show. */
  workStageSent?: boolean;
  /** The picture the person chose for it (features/calendar/JobDress.tsx), or 'none' for no picture; without either, the one its name suggests. */
  cover?: string | null;
  /** The picture it was given by itself, kept so nothing done to another job changes it (shared/jobPicture.ts keepPhotos). */
  photo?: string | null;
  payDate: string | null; // ISO date string
  dueDate?: string | null; // ISO date string (same as payDate for backward compatibility)
  paymentStatus?: 'paid' | 'partial' | 'unpaid' | string; // payment status flag (same as status behavior)
  note: string;
  hoursSpent?: number; // จำนวนชั่วโมงที่ใช้ทำงานชิ้นนี้ (สำหรับคำนวณ ฿/ชม.)
  whtRate?: number; // หัก ณ ที่จ่าย (%)
  whtAmount?: number; // หัก ณ ที่จ่าย (บาท)
  /** The account chose not to chase a 50 ทวิ for this job (owner, 2026-11-04: "ปุ่มไม่ต้องตามใบนี้รายงาน"): it is not
   *  waited on or reminded; its withheld tax still counts, shown apart from what a certificate backs. */
  wht50NotNeeded?: boolean;
  /** The person's own account the client paid into, read from the slip: bank + last four digits only (shared/slipAccounts.ts). */
  account?: { bank: string; last4: string };
  /** Reference numbers of the slips recorded on this job, so the same slip is not recorded twice. */
  slipRefs?: string[];
  whtDocId?: string; // Reference to a withholding tax document in settings.whtDocuments
  excludeHolidays?: boolean; // ไม่นับวันหยุดราชการและเสาร์-อาทิตย์ ในการคำนวณวันดีล/เครดิตเทอม
  followUpCount?: number; // จำนวนครั้งที่ติดตามทวงถามเครดิตเทอม
  lastFollowUpDate?: string; // วันที่ติดตามล่าสุด (YYYY-MM-DD)
  depositDate?: string | null; // วันที่รับเงินมัดจำจริง (YYYY-MM-DD) -- แยกจาก payDate ที่เป็นวันครบกำหนดยอดที่เหลือ
  depositAmount?: number; // ยอดมัดจำที่รับ ณ depositDate
  remindAt?: string | null; // วันที่ให้แอปเตือนตัวเองให้ตามเงินงานนี้ (YYYY-MM-DD)
  remindTime?: string | null; // 'HH:MM' on the quarter hour: เลขา sends a LINE message at this time on remindAt (shared/jobReminders.ts)
  remindKind?: 'deliver' | 'payment' | 'other' | null; // what the timed reminder is about (shared/jobReminders.ts reminderKindOf)
  remindNote?: string | null; // the person's own words for an 'other' reminder ("โทรหาลูกค้า")
  installments?: JobInstallment[]; // ตารางรับเงินแต่ละงวด (มีเฉพาะงานที่แบ่งชำระ)
  /** งานย่อย, in the person's own order; the money above is for all of them together. */
  parts?: JobPart[];
  /** คิดเงินเพิ่ม (shared/jobExtras.ts): already inside `value`. */
  extras?: JobExtra[];
  /** What the person's own columns hold for this job, by the column's id (shared/jobColumns.ts). A note only: never its price or its income. */
  fields?: Record<string, string | number | boolean>;
  lastActivityAt?: string; // ISO time of the last add/edit (e.g. recording a payment); orders same-day jobs
  /** Where the job sits in the account's connected sheet (หน้างานจากชีต, ฟีเจอร์ทดลอง; shared/googleSheets.ts SheetLink). */
  sheetLink?: { fileId: string; tab: string; row: number; gid?: number; missing?: true; sig?: string; wrote?: string };
}

export interface TaxEvidence {
  id: string;
  year: number;
  title: string;
  taxAmount: number;
  note?: string;
  fileData?: string; // Base64 representation of image/document
  fileName?: string;
  fileType?: string;
  createdAt: string;
}

export interface WhtDocument {
  id: string;
  jobId?: string; // Optional reference to a specific Job
  client: string;
  whtAmount: number;
  whtRate: number; // e.g. 3
  fileData: string; // Base64 representation of 50 tawi image/document
  fileName: string;
  fileType: string;
  createdAt: string;
}

export interface GoalTransaction {
  id: string;
  type: 'deposit' | 'withdraw'; // 'deposit' = โอนเงินเข้า, 'withdraw' = ดึงเงินออก / หักค่าใช้จ่าย
  amount: number;
  date: string; // YYYY-MM-DD
  reason: string; // สาเหตุ / หักค่าอะไร / หมายเหตุ
  note?: string; // หมายเหตุเพิ่มเติม
  createdAt?: string; // ISO string
  balanceBefore?: number; // balance observed when a standalone withdrawal was applied; marks safely reversible post-fix rows
  transferId?: string; // shared correlation id for the two legs of one goal-to-goal transfer
  relatedGoalId?: string; // if this transaction is one leg of a transfer between goals, the other goal's id
  relatedGoalName?: string; // snapshot of the other goal's name at the time of transfer (for display even if that goal is later renamed/deleted)
  deductedFromCash?: boolean; // set on a deposit funded from tracked income -- counted against cash-on-hand totals directly (never as a fake Expense, since a savings transfer isn't a real expense and would pollute tax/expense reports)
}

export interface Goal {
  id: string;
  name: string;
  type: 'save' | 'invest' | 'emergency' | 'buy';
  target: number;
  current: number;
  deadline: string; // YYYY-MM-DD
  emoji: string; // legacy picture; goals now use `icon` (or imageUrl)
  icon?: string; // key from GOAL_ICONS (frontend/src/features/goals/goalIcons.ts)
  bg: string; // Tailwind hex or class name
  acc: string; // Accent color hex or class name
  imageUrl?: string; // Custom image URL for the goal
  allocatedPercentage?: number; // percentage of net profit to allocate automatically (0-100)
  history?: GoalTransaction[]; // ประวัติรายการโอนเข้า & ดึงเงินออก
}

export interface FixedExpenseItem {
  id: string;
  name: string; // e.g. ค่าห้อง, ค่ารถ, ค่าเน็ต
  amount: number;
}

export type TaxAllowanceKey = 'life_insurance' | 'health_insurance' | 'rmf' | 'thai_esg' | 'social_security' | 'child' | 'parent';

export interface TaxAllowanceInput {
  key: TaxAllowanceKey;
  value: number;
  quantity?: number;
}

/** User-entered tax-planning values. System receipts and expenses stay derived from their ledgers. */
export interface TaxYearInputs {
  firstHalfOtherRevenue?: number;
  secondHalfOtherRevenue?: number;
  deductionMethod?: 'เหมา' | 'ตามจริง';
  firstHalfJobsRevenueOverride?: number;
  secondHalfJobsRevenueOverride?: number;
  firstHalfActualExpenseOverride?: number;
  secondHalfActualExpenseOverride?: number;
  allowances?: TaxAllowanceInput[];
  checklist?: Record<string, boolean>;
  firstHalfWhtCreditOverride?: number;
  fullYearWhtCreditOverride?: number;
  /** Assessed tax copied from the current official PND94 form or confirmed by a tax adviser. */
  firstHalfAssessedTaxOverride?: number;
  /** Assessed tax copied from the current official PND90 form or confirmed by a tax adviser. */
  fullYearAssessedTaxOverride?: number;
  pnd93Paid?: number;
  pnd94Paid?: number;
  otherTaxCredits?: number;
  /** พาไปยื่นภาษี: the allowances answered for this year (shared/taxGuide.ts GuideExtras). */
  guide?: import('./taxGuide.js').GuideExtras;
}

/** Rows already taken from one connected sheet: a short key (tab, what the row says) → how many such rows there were. */
export interface SheetSeen { fileId: string; jobs?: Record<string, number>; expenses?: Record<string, number> }

export interface AppSettings {
  /** The account's own สถานะงาน, in order (shared/workStages.ts); none until it adds some. */
  workStages?: { id: string; label: string; tone?: number; charge?: number }[];
  /** What the person does, in a few words, as they told เลขา (shared/workBoard.ts). */
  workAbout?: string;
  /** Sets of งานย่อย their kind of work repeats, put into a job at one press. */
  workTemplates?: { id: string; name: string; pieces: string[] }[];
  /** The ready-made boards by trade the person put on, the last one last (shared/tradeBoards.ts), and whether the recommendation was closed. */
  tradeBoards?: string[];
  tradeTipClosed?: boolean;
  /** The columns the person made for their own trade, in order (shared/jobColumns.ts); none until they make one. */
  jobColumns?: { id: string; label: string; kind: 'text' | 'money' | 'number' | 'date' | 'choice' | 'check' | 'formula'; options?: { id: string; label: string; tone?: number }[]; formula?: { op: '+' | '-' | '*' | '/' | '%'; of: string | number }[]; as?: 'number' }[];
  /** The same for the pieces inside a job (งานย่อย), one list for every job's pieces: who does it, ticked or typed. No formulas. */
  partColumns?: AppSettings['jobColumns'];
  /** The person's own names for the board's own groups, ยังไม่มีสถานะ, ส่งงานแล้ว and รับเงินแล้ว. */
  stageNames?: { none?: string; sent?: string; paid?: string };
  /** The board's columns from left to right, its own groups among them (workStages.ts groupOrder); absent, the usual order. */
  stageOrder?: string[];
  /** The board's cover, name, paper and what is pinned to it (shared/boardLook.ts); none until the person dresses it. */
  boardLook?: BoardLook;
  /** Names the person gave their bank accounts, by "BANK:1234" (shared/slipAccounts.ts accountKey). */
  accountNames?: Record<string, string>;
  monthlyExpense: number; // kept in sync as the sum of fixedExpenseItems whenever that list is edited
  fixedExpenseItems?: FixedExpenseItem[]; // itemized breakdown of the fixed monthly cost
  monthlyRevenueGoal: number;
  savingsPercentage: number; // e.g. 40
  taxEvidences?: TaxEvidence[];
  whtDocuments?: WhtDocument[];
  pitCategoryMapping?: Record<string, '40_1' | '40_2' | '40_8'>;
  customTaxInputs?: {
    deductionType?: 'standard' | 'custom';
    customExpense?: number;
    personalAllowance?: number;
    socialSecurity?: number;
    otherAllowances?: number;
  };
  /** Tax-planning inputs keyed by Gregorian tax year, e.g. "2026". */
  taxInputsByYear?: Record<string, TaxYearInputs>;
  accumulatedRemainder?: number; // deprecated legacy mirror of live unallocated profit; cleared on the next settings/allocation write
  profileSetupCompleted?: boolean; // whether the first-time account setup wizard has been completed
  /** Welcome Onboarding V1 (2026-10-28): the four first-sign-in answers with stable IDs (shared/onboarding.ts). */
  onboarding?: OnboardingRecord;
  /** The six business questions (2026-11-12, shared/businessProfile.ts): pick the bookkeeping template and the filing calendar. */
  business?: BusinessProfile;
  /** พาไปยื่นภาษี (shared/taxGuide.ts): what the guide asks beyond the business answers. */
  taxGuide?: { married?: boolean; salary?: boolean; extras?: import('./taxGuide.js').GuideExtras };
  /** Returns marked ยื่นแล้ว on the filing calendar (shared/filingCalendar.ts): key (form:period) → when it was marked. */
  filed?: Record<string, string>;
  /** Expense categories the account added itself, after the app's own (owner, 2026-11-16: "รายจ่ายให้ทุกคนสามารถเพิ่ม
   *  ประเภทได้"): offered in the expense form, its filter, LINE's questions and เลขา's cards (shared/expenseCategory.ts). */
  expenseCategories?: string[];
  /** นัดหมาย (owner, 2026-12-12): the person's own appointments, with an optional LINE reminder (shared/appointments.ts). */
  appointments?: import('./appointments.js').Appointment[];
  /** The business and signers last written on a substitute receipt (shared/substituteReceipt.ts). */
  receiptSigners?: ReceiptSigners;
  /** What the app already took from the connected sheet (owner, 2026-11-17: "กูไม่ได้กรอกแล้วมันดันขึ้นมาเอง"): rows counted by
   *  tab and what they say, so a job or an expense deleted in the app is not added back from its row
   *  (frontend/src/features/labs/sheetSync.ts). */
  sheetSeen?: SheetSeen;
  /** The fixed monthly items already made into this month's expenses (shared/recurringExpenses.ts). */
  recurringMade?: { month: string; ids: string[] };
  profileJobTypes?: string[]; // selected job type tags from the setup wizard (profile info only)
  profileJobTypeOther?: string; // free-text entry when 'other' job type is selected
  // Who the account is for -- drives which nav items default to the always-visible "core"
  // group vs the collapsible "เครื่องมือเพิ่มเติม" group. Every feature stays reachable either
  // way; this only changes what's shown by default so first-time users see less at once.
  userPersona?: 'school' | 'university' | 'freelance' | 'employee';
  // Whether the "เป้าหมายการเงิน" (savings goals / profit allocation) feature shows up in the
  // nav and dashboard. Defaults to true (undefined treated as enabled) so existing accounts that
  // already use it keep seeing it; this only lets users who don't want it hide it.
  goalsFeatureEnabled?: boolean;
  /** Light and dark by the clock or by hand, for this account on every device (shared/themeSchedule.ts, 2026-10-30). */
  theme?: { mode: 'auto' | 'light' | 'dark'; darkFrom: string; lightFrom: string; asked?: boolean };
  // ยอดตั้งต้น for เงินจริงที่มีอยู่ตอนนี้: money held before the app tracked anything (see shared/cashBalance).
  cashOpening?: { amount: number; createdAt: string; updatedAt: string };
}

export interface PendingReminder {
  id: string; // unique reminder id, e.g. "rem-jobId-date"
  jobId: string;
  jobName: string;
  client: string;
  pendingAmount: number;
  dueDate: string;
  detectedDate: string; // YYYY-MM-DD
  status: 'pending' | 'sent' | 'skipped';
  sentDate?: string; // YYYY-MM-DD
}

export interface NotifSettings {
  enabled: boolean;
  alertEmail: string;
  serviceType: 'mailto' | 'emailjs';
  emailjsServiceId: string;
  emailjsTemplateId: string;
  emailjsPublicKey: string;
  pendingQueue?: PendingReminder[];
  dailyDigestEnabled?: boolean; // Pro feature: opt-in to a daily email digest of overdue jobs, sent server-side by api/send-overdue-digest
  wht50ReminderEnabled?: boolean; // Pro: opt-in weekly LINE summary of received payments still missing a 50 ทวิ file
  deliveryReminderEnabled?: boolean; // Pro: the 08:00 reminder of work due to clients (เตือนส่งงาน); unset = follows dailyDigestEnabled (notifDefaults.ts)
  deliveryReminderTime?: string; // เวลาเตือนส่งงาน, 'HH:MM' on the quarter hour, Bangkok (shared/deliveryTime.ts); unset = with the 08:00 reminder
  lastDigestSentDate?: string; // YYYY-MM-DD (Asia/Bangkok), dedupe guard so the digest cron never double-sends the same day
  monthlyReportEnabled?: boolean; // Pro feature: opt-in to an automated monthly financial summary email, sent server-side by api/send-monthly-report
  lastMonthlyReportSentMonth?: string; // YYYY-MM, dedupe guard so the monthly report cron never double-sends the same month
  lineUserId?: string | null; // set once the user links their LINE account via api/line-webhook.ts; explicitly null (not undefined -- see saveCloudData's merge RPC) when disconnected
  lineLinkCode?: string; // short-lived code shown in Settings, consumed by api/line-webhook.ts to link lineUserId
  lineLinkCodeExpiresAt?: string; // ISO timestamp; codes older than this are treated as expired
}

export interface CustomDialogState {
  isOpen: boolean;
  type: 'alert' | 'confirm' | 'prompt';
  title: string;
  message: string;
  placeholder?: string;
  defaultValue?: string;
  inputType?: 'text' | 'number';
  onConfirm: (value?: string) => void;
  onCancel?: () => void;
}

export interface Expense {
  id: string;
  name: string;
  category: string; // 'Fixed' | 'Equipment' | 'Marketing' | 'Tax' | 'Travel' | 'Other' or custom
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
  /** The person's own account the money left from, read from its slip: bank + last four digits only (shared/slipAccounts.ts). */
  account?: { bank: string; last4: string };
  /** The slip's reference number (เลขที่รายการ), so the same slip is not recorded twice. */
  slipRef?: string;
  /** Where it sits in the connected sheet (รายจ่ายจากชีต, ฟีเจอร์ทดลอง; shared/googleSheets.ts SheetLink). */
  sheetLink?: { fileId: string; tab: string; row: number; gid?: number; missing?: true; sig?: string; wrote?: string };
  /** Made from a monthly fixed item (settings.fixedExpenseItems) for the connected sheet (shared/recurringExpenses.ts). */
  recurringId?: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  price: number;
  discount?: number;
  unit?: string; // หน่วย (ชิ้น, งาน, ชม.)
  detail?: string; // รายละเอียดเพิ่มเติมใต้ชื่อรายการ
}

export interface InvoiceProfile {
  name: string;
  address: string;
  phone: string;
  email: string;
  taxId: string;
  bankName: string;
  bankAccount: string;
  bankAccountName: string;
  /** PromptPay number for the QR on invoices (mobile, citizen/tax ID or e-wallet; shared/promptPay.ts). */
  promptPayId?: string;
  /** Where the QR sends the money (owner, 2026-12-14): the PromptPay number above, or the bank account (bankName +
   * bankAccount, Thai QR bank-account transfer). Unset means PromptPay. */
  qrSource?: 'promptpay' | 'bank';
  logoUrl?: string;
  logoPosition?: 'left' | 'center' | 'right' | 'custom'; // ตำแหน่งโลโก้ในส่วนหัว
  logoOffset?: number; // 0 (ซ้ายสุด) – 100 (ขวาสุด) เมื่อ logoPosition = 'custom'
  logoHeight?: number; // ความสูงโลโก้บนเอกสาร (px, 40–200)
  signatureUrl?: string; // ลายเซ็นผู้ออกเอกสาร (data URL)
  docColor?: DocumentColorKey | string; // สีเอกสาร: ชื่อสีสำเร็จรูป หรือ #rrggbb ที่เลือกเอง (shared/documentColors.ts); ไม่ระบุ = ส้ม
  website?: string;
}

export type DocumentType = 'quotation' | 'invoice' | 'receipt' | 'taxInvoice' | 'receiptTaxInvoice';

export interface Invoice {
  id: string;
  /** Assistant-prepared documents stay unsigned, including when current profile branding is applied. */
  assistantDraft?: boolean;
  /** The issuer was filled in for this document alone (ผู้ออกเอกสารของใบนี้): the business profile never replaces it. */
  issuerCustom?: boolean;
  /** Quotations: when a confirmation link was last made, and what the client confirmed through it (shared/quoteApproval.ts). */
  approvalRequestedAt?: string;
  approvalLink?: QuoteLinkRecord;
  approval?: QuoteApproval;
  documentType: DocumentType;
  documentNo: string;
  createdDate: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  responseDate?: string; // YYYY-MM-DD, วันที่ตอบรับ
  issuer: InvoiceProfile;
  client: {
    name: string;
    address: string;
    phone: string;
    email: string;
    taxId: string;
    contactName?: string; // ผู้ติดต่อ / เรียน
    code?: string; // รหัสลูกค้า
    branch?: string; // สาขา (เช่น สำนักงานใหญ่)
  };
  items: InvoiceItem[];
  vatRate: number; // 0 | 7
  whtRate: number; // 0 | 1 | 3 | 5
  note?: string;
  paymentTerm?: string; // เงื่อนไขการชำระเงิน
  deliveryTerm?: string; // ระยะเวลาการส่งมอบสินค้า/บริการ
  refNo?: string; // อ้างอิงเลขที่ใบเสนอราคา/ใบสั่งซื้อ
  paidDate?: string; // YYYY-MM-DD, วันที่รับชำระ (ใบเสร็จ)
  paymentMethod?: string; // วิธีชำระเงิน (ใบเสร็จ)
  paidAmount?: number; // จำนวนเงินที่ได้รับจริง (ใบเสร็จ) -- ว่าง = เท่ากับยอดสุทธิ
  linkedFromId?: string; // the document this one was issued from, when the user kept them linked (ออกต่อจาก)
}

