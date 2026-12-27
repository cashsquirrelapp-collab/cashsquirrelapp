import { jobsAsWorkStands } from '../../../shared/jobStage.js';
import { workStagesOf } from '../../../shared/workStages.js';
import { isTalkMode, readLearned, talkHello, type TalkLearned, type TalkMode } from '../../../shared/talkStyle.js';
import { isPersonalLending, PERSONAL_LENDING_REPLY } from '../ai/personalLending.js';
import { planTierOf, type PlanTier } from '../../../shared/plans.js';
import { allExpenseCategories, fitCategory, guessExpenseCategory } from '../../../shared/expenseCategory.js';
import { asksAboutIt, categorySaid, justSavedRecord, justWaitingCard, pointsBack, saidAboutIt, saysMoneyIn, seesSlip, shortQuestion, type SavedRef, type WaitingCard } from './lineSavedRecord.js';
import { savedMark } from '../ai/crossChannel.js';
import type { ChatTurn } from '../ai/types.js';
import { noteRoomUser } from './lineRoom.js';
import { rememberOwnChoice } from './lineOwnChoices.js';
import { isPhaseOneFeatureAvailable } from '../../../shared/featureAvailability.js';
import { inFreeTrial } from '../../../shared/trial.js';
import { randomUUID, createHash } from 'node:crypto';
import { insertRecord, patchPrivate } from '../repositories/accounts.js';
import { validateChanges } from '../../../shared/validation.js';
import { whtAmountFor, roundMoney } from '../../../shared/wht.js';
import Anthropic from '@anthropic-ai/sdk';
import { supabaseAdmin } from '../config/supabase.js';
import { calculatePayDate, getRelativeDaysText, formatMonthKey, DEFAULT_JOB_TYPES } from '../../../shared/calendar.js';
import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import type { Expense, Goal, Job } from '../../../shared/types.js';
import type { LineMessage } from './line.js';
import { appOrigin } from '../config/env.js';
import { parseLineJobRequest, parseLineQuickDraft } from './lineQuickDraft.js';
import { tabsPaidBy } from '../ai/presetRecord.js';
import { afterReply, writeSavedRecordToSheet } from './afterReply.js';
import { lineQrMessages, loadQrProfile, parseLineQrRequest, parseQrFollowUp, totalFromReply } from './lineQr.js';
import { ownCategories } from '../../../shared/expenseCategory.js';
import { getLineAiPolicy, compactLineAiContext } from './lineAiPolicy.js';
import { listVaultFiles } from './vault.js';
import { lineDraftKey, lineDraftOperationId, buildLineDraftReview, lineDraftEditLink } from './lineDraftReview.js';
import { activeAiQuestions, answerAiQuestion, type PendingAiQuestions } from './lineAiQuestions.js';
import { activeSlipIncome, incomeAnswer, SLIP_INCOME_KEY } from '../ai/slipIncomeAnswer.js';
import { answerExpenseQuestion, answerJobQuestion, essentialExpenseQuestion, essentialJobQuestion, expenseQuestionMessage, jobNameOf, jobQuestionMessage, prefillJob, thaiDayText, type ExpenseQuestion, type JobQuestion, type QuestionContext } from './lineJobQuestions.js';
import { explicitLineAiText, LINE_JOB_EXAMPLES } from './lineEntryRouting.js';
import { isActiveLineDraft, lineDraftResolution } from './lineDraftState.js';
import { REMINDER_ASK_TEXT, buildLineFeatureShortcut, isLineReminderShortcut, isLineWhtShortcut, lineShortcutArea } from './lineFeatureShortcuts.js';
import { documentPictureMessage } from './lineDocumentPicture.js';
import { applyDocumentFollowUp, buildDocumentCreatedCard, buildDocumentDraftCard, documentDraftMark, fillKnownClient, buildDocumentLinkMessages, withClientLink, buildLineDocumentRecord, clearDocumentDraft, documentIdFor, documentMissing, isActiveDocumentDraft, loadDocumentAccount, newDocumentDraft, parseDocumentCommand, parseLineDocumentCreate, saveDocumentDraft, saveLineDocument, type LineDocumentDraft, type StoredDocumentDraft } from './lineDocumentDraft.js';
import { lineAreaOpen, NOT_OPEN_TEXT } from './lineLaunch.js';
import { parseLineDocumentRequest, findLineDocuments, buildLineDocumentMessages } from './lineDocuments.js';
import { lineDocumentLinkReply, parseDocumentLinkRequest } from './documentClientLink.js';
import { buildLineCashSummary, lineCashPosition, type LineCashPosition } from './lineCashSummary.js';
import { monthlyProfitSummary } from '../../../shared/monthlySummary.js';
import type { CashOpening } from '../../../shared/cashBalance.js';
import { type LineCardCharacter, lineCard, lineDoneCard, lineJobItem, lineValueRow, lineSection, lineDivider, lineAppLink, lineReceiptLink, lineMoneyCard, lineProgressBar, LINE_CARD_COLORS as C, MAX_LINE_ITEMS } from './lineCards.js';
import { lineSavedCard, savedJobNow } from './lineSavedCard.js';
import { jobNow } from './lineJobNow.js';
import type { BoardCoverId } from '../../../shared/boardLook.js';
import { jobPictureOf, jobPicturesOf, jobPictureUrl } from './lineJobPicture.js';
import { photoFor, type Pictured } from '../../../shared/jobPicture.js';
import { goalPercent } from '../../../shared/goalProgress.js';
import { fullThaiDate } from '../ai/lineFormat.js';
import { checkLinkedAccountWriteAccess } from './linkedAccountAccess.js';
import { decodeDueAction, handleDueAction, handleDuePartialText } from './lineDuePayments.js';
import { handleDueDraftText } from './lineCollectionDraft.js';
import { decodeDeliverAction, handleDeliverAction } from './lineDeliveryActions.js';
import { decodePieceAction, handlePieceAction } from './linePieceActions.js';
import { handleDeliveryTimeText } from './lineDeliveryTime.js';
import { lineCommissionTurn } from '../ai/lineCommission.js';
import { decodeWht50Action, handleWht50Action } from './lineWht50Reminders.js';
import { stagingOwnerAccount } from '../repositories/stagingOwner.js';
import {
  JobRow,
  ExpenseRow,
  SettingsRow,
  currentMonthKey,
  computeMonthlySummary,
  jobsInMonth,
  dateKeyInMonth,
  formatCurrency,
} from './monthlySummary.js';

// No open-ended multi-turn chat wizard for adding a job/expense -- that flow was removed for
// leaving people stuck mid-conversation answering the wrong follow-up question, with no way out.
// What replaced it: the LIFF form (api/liff-submit.ts) for a proper multi-field UI, and --
// natural-language add-job/add-expense (classifyMessage extracts a draft, then the user confirms
// it before any financial write). A bounded "pending job draft" (see
// lineDraftState / saveJobDraft / clearJobDraft below): if a message is missing a
// required field, what was captured is saved and the reply asks specifically for what's left, so
// a short follow-up (just a number, just a name) completes the draft instead of making the user retype
// the whole thing -- but it expires on its own after 15 minutes and is never
// surfaced as "still waiting", so there's still no state a user can get permanently stuck in.
// Ordinary text uses fixed commands and draft forms (zero AI calls). Only "ถาม AI ..." is a Claude-answered
// question grounded in the user's real data -- with a static fallback (HELP_TEXT) if Claude is
// unconfigured or errors (e.g. rate limited), so a Claude outage degrades to "here are the
// buttons" instead of a raw error or a stuck conversation.

interface StatusRow {
  id: string;
  label: string;
  behavior: 'done' | 'partial' | 'pending';
}

interface ChatHistoryEntry {
  role: 'user' | 'assistant';
  text: string;
  /** When it was said (ISO). Entries kept before 2026-12-15 have none: chatHistoryUpdatedAt stands in. */
  at?: string;
}

interface NotifSettingsRow {
  lineUserId?: string;
  lineLinkCode?: string;
  lineLinkCodeExpiresAt?: string;
  pendingJobDraft?: { draft: JobDraft; createdAt: string; operationKey?: string };
  pendingExpenseDraft?: { draft: ExpenseDraft; createdAt: string; operationKey?: string };
  userName?: string;
  nameAskedAt?: string;
  chatHistory?: ChatHistoryEntry[];
  chatHistoryUpdatedAt?: string;
  [key: string]: unknown;
}

// เลขา's memory of the LINE room. Until 2026-12-15 it was three exchanges that were gone after 20 minutes, so in LINE เลขา
// had to be told the same thing again and again while the app's chat remembered the whole conversation (owner, 2026-12-15,
// after seeing another LINE assistant keep LINE and its app chat as one room: "แบบ Boba ทั้งหมด"). It now keeps the last ten
// exchanges until they are cleared (the app's LINE room, ล้างประวัติ), and the model reads as many as the app's chat does
// (gateway.ts trimHistory). A turn older than MEMORY_FRESH_MS says when it was said, so an old talk is never taken as the
// work just done (routingPolicy.ts afterWork reads `at`).
// The rules that act on "what was just said" (a saved slip's follow-up, a waiting card, a QR's total) still look only at the
// last three exchanges of the last 20 minutes, as before: they must never edit a record from another day.
const CHAT_HISTORY_TTL_MS = 20 * 60 * 1000;
const CHAT_HISTORY_RULE_TURNS = 3;
export const CHAT_HISTORY_MAX_TURNS = 10;
/** Older than this, a remembered turn carries when it was said. */
export const MEMORY_FRESH_MS = 2 * 3600_000;

// Same trial rule (shared/trial.ts) and Pro-check shape as api/send-overdue-digest.ts's isPro -- LINE chat is a
// Pro-only feature (per PlansTab's feature list), so once neither the free trial nor a paid
// period covers this user anymore, handleAssistantMessageInner short-circuits to a renewal
// prompt instead of processing the message. The trial length comes from shared/trial.ts, the one rule
// every check uses.

/** The plan of a LINE user's account (shared/plans.ts): Free, Plus or Pro. Fails closed (Free) on a lookup error. */
export async function linePlanTier(userId: string): Promise<PlanTier> {
  if (await stagingOwnerAccount(userId)) return 'pro';
  const [{ data: authUser, error: authErr }, { data: sub, error: subErr }] = await Promise.all([
    supabaseAdmin.auth.admin.getUserById(userId),
    supabaseAdmin.from('subscriptions').select('status, plan, current_period_end').eq('user_id', userId).maybeSingle(),
  ]);
  // Fail closed when the subscription or auth lookup fails; do not grant a paid plan on an unknown state.
  if (authErr || subErr) {
    console.error('linePlanTier: lookup failed, denying access:', { authErr, subErr });
    return 'free';
  }
  return planTierOf({ sub, trial: inFreeTrial(authUser?.user?.created_at) });
}

/** A paid plan (Plus or Pro) or the trial: เลขา in LINE on its own allowance (owner, 2026-11-15: Plus has เลขา too). */
export async function isProUser(userId: string): Promise<boolean> {
  return (await linePlanTier(userId)) !== 'free';
}

// Shown instead of processing anything once a user's trial/paid period has lapsed -- polite,
// in-character, and points to the authenticated app. Checkout must be created by the backend so
// the account/workspace mapping cannot be supplied by an untrusted link parameter.
function buildRenewalMessage(user: UserRow): LineMessage {
  // `/plans` is the app's authenticated upgrade route. When the LINE in-app browser is not
  // signed in yet, App keeps this pathname while rendering Login, then canonicalizes it to the
  // user's `/plans/<workspace>` route once the session and workspace profile are available.
  const url = new URL('/plans', appOrigin());
  return {
    type: 'text',
    text: `แพ็กเกจของบัญชีนี้หมดอายุแล้วครับ การใช้งานเลขาผ่าน LINE เป็นสิทธิ์ของสมาชิก Plus และ Pro\n\nต่ออายุได้ที่ลิงก์นี้ เมื่อชำระเงินแล้วกลับมาใช้งานต่อได้ทันที: ${url.toString()}`,
  };
}

export interface UserRow {
  user_id: string;
  operationId?: string;
  lastWriteWasDuplicate?: boolean;
  email?: string;
  jobs?: JobRow[];
  goals?: Goal[];
  settings?: SettingsRow & { cashOpening?: CashOpening };
  expenses?: ExpenseRow[];
  statuses?: StatusRow[];
  notif_settings?: NotifSettingsRow;
  /** The account's job types (the app's picker), for LINE's form. */
  job_types?: unknown;
}

export interface JobDraft {
  name?: string;
  client?: string;
  type?: string;
  value?: number;
  creditTerm?: number;
  paymentStatus?: string; // 'paid' | 'partial' | 'pending' | 'installment'
  receivedAmount?: number;
  whtRate?: number; // หัก ณ ที่จ่าย % -- 0 unless the caller (e.g. the LIFF form) sets it
  note?: string;
  // Answers to the chat's questions (lineJobQuestions.ts), the same fields as the app's job form.
  /** The question waiting for its answer. */
  asking?: string;
  /** Questions answered with ข้าม (or the name kept as it is). */
  skipped?: string[];
  /** ส่งงานแล้ว or กำลังทำ; delivered when not said. */
  workStatus?: 'delivered' | 'wip';
  /** When the work will be delivered (กำลังทำ); null: not set yet. */
  deliveryDate?: string | null;
  /** The day a fully paid job was paid. */
  paidDate?: string;
  /** When the money (or the rest of it) is due; null: not known yet. */
  dueDate?: string | null;
  installmentCount?: number;
  /** The first instalment's due date (the rest follow a month apart); null: not known yet. */
  installmentFirstDue?: string | null;
  /** The first instalment is already paid (today). */
  installmentFirstPaid?: boolean;
}

export interface ExpenseDraft {
  name?: string;
  category?: string;
  amount?: number;
  note?: string;
  /** The day it was paid; today when not said. */
  date?: string;
  asking?: string;
  skipped?: string[];
}

// Throws on a genuine Supabase/query error (caller must not treat that the same as "not
// linked" -- doing so once told an already-linked user their account wasn't found, which reads
// as the bot lying). Only a real empty result means "not linked", so the caller can fall back
// to the link-code flow.
export async function findUserByLineId(lineUserId: string): Promise<UserRow | null> {
  const linked = await supabaseAdmin.from('cashflow_line_links').select('user_id').eq('line_user_id', lineUserId).maybeSingle();
  if (linked.error) throw linked.error;
  if (!linked.data) return null;
  const { data, error } = await supabaseAdmin.from('cashflow_account_snapshot').select('user_id, email, jobs, goals, settings, expenses, statuses, notif_settings, job_types').eq('user_id', linked.data.user_id).single();
  if (error) {
    console.error('findUserByLineId error:', error);
    throw new Error(`findUserByLineId: ${error.message}`);
  }
  // Whose LINE room this message belongs to (services/lineRoom.ts), while a LINE message is being answered.
  if (data) noteRoomUser((data as UserRow).user_id);
  return data ? { ...(data as UserRow), jobs: jobsAsWorkStands((data.jobs ?? []) as Job[], workStagesOf(data.settings)) as unknown as UserRow['jobs'] } : null;
}

function getClaudeClient(): Anthropic | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  return new Anthropic({ apiKey, timeout: 30000, maxRetries: 1 });
}

// A burst of messages can trip the API's rate limit (HTTP 429) -- one short retry smooths that
// over without adding much latency to a chat reply.
async function callWithRetry<T>(fn: () => Promise<T>, attempt = 0): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const message = err instanceof Error ? err.message : String(err);
    const isRateLimited = status === 429 || message.includes('rate_limit') || message.includes('RESOURCE_EXHAUSTED');
    if (isRateLimited && attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
      return callWithRetry(fn, attempt + 1);
    }
    throw err;
  }
}

export interface DataSnapshot {
  cash: LineCashPosition;
  /** `picture`: the job's photograph on the board, for LINE's lists (lineJobPicture.ts); null for a job without one. */
  wip: { name: string; client: string; value: number; picture?: BoardCoverId | null }[];
  unpaid: { name: string; client: string; pending: number; dueDate: string | null; dueText: string; picture?: BoardCoverId | null }[];
  overdue: { name: string; client: string; pending: number; overdueText: string }[];
  dueToday: { name: string; client: string; pending: number }[];
  dueSoon: { name: string; client: string; pending: number; dueText: string; daysCount: number }[];
  thisMonth: ReturnType<typeof computeMonthlySummary> & { monthKey: string };
  lastMonth: ReturnType<typeof computeMonthlySummary> & { monthKey: string };
  thisMonthJobs: { name: string; client: string; value: number; pending: number; status: string; isPosted?: boolean; isUnpaid: boolean; picture?: BoardCoverId | null }[];
  upcomingForecast: { monthKey: string; expectedIncome: number }[];
  goals: { name: string; type: string; target: number; current: number; deadline: string; allocatedPercentage?: number }[];
  totalPendingAllTime: number;
}

type MonthlySummaryWithMonth = DataSnapshot['thisMonth'];

/**
 * Keep the assistant's structured financial context faithful to the source calculation.
 * A negative net flow is a real shortfall, not zero available cash, and must reach the model
 * unchanged so it cannot give a falsely reassuring answer.
 */
export function formatAssistantMonthlySummary(summary: MonthlySummaryWithMonth) {
  const profit = monthlyProfitSummary(summary);
  return {
    เดือน: summary.monthKey,
    รับแล้วจริง: formatCurrency(summary.received),
    รายจ่ายรวมตามแอป_รวมประจำและทั่วไป: formatCurrency(profit.totalExpense),
    กำไรสุทธิเดือนนี้_ก่อนแบ่งออม: formatCurrency(profit.netProfit),
    เงินรับหักเฉพาะรายจ่ายที่จ่ายแล้ว_ไม่ใช่กำไร: formatCurrency(summary.received - summary.variableExpense),
    รายจ่ายที่บันทึกจริง: formatCurrency(summary.variableExpense),
    เงินย้ายเข้ากระปุก: formatCurrency(summary.cashGoalDeductions),
    งบประจำที่ตั้งไว้_ยังไม่ใช่รายการจ่ายจริง: formatCurrency(summary.fixedExpenseCalculated),
    กระแสเงินสดสุทธิหลังเผื่องบประจำ: formatCurrency(summary.netFlow),
  };
}

function addMonthsToKey(monthKey: string, n: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// All the deterministic math lives here in plain JS -- matches the app's own formulas exactly
// (via computeMonthlySummary), so answers can't drift from what the app itself shows.
export function buildDataSnapshot(user: UserRow, now = new Date()): DataSnapshot {
  const jobs = user.jobs || [];
  const statuses = user.statuses || [];
  const pictures = jobPicturesOf(user);
  const pictured = (job: { id: string }) => (pictures.size ? { picture: pictures.get(job.id) ?? null } : {});
  const isUnpaidBehavior = (statusId: string) => statusBehavior(statuses, statusId) !== 'done';

  const wip = jobs
    .filter((j) => j.isPosted === false)
    .map((j) => ({ name: j.name, client: j.client || '', value: j.value || 0, ...pictured(j) }));

  const unpaidJobs = jobs.filter((j) => (j.pending || 0) > 0 && isUnpaidBehavior(j.status || ''));
  const unpaid = unpaidJobs.map((j) => {
    const dateStr = j.dueDate || j.payDate;
    return { name: j.name, client: j.client || '', pending: j.pending || 0, dueDate: dateStr || null, dueText: dateStr ? getRelativeDaysText(dateStr).text : 'ไม่ระบุวันครบกำหนด', ...pictured(j) };
  });

  const overdue = unpaidJobs
    .filter((j) => {
      const dateStr = j.dueDate || j.payDate;
      return dateStr ? getRelativeDaysText(dateStr).isOverdue : false;
    })
    .map((j) => {
      const rel = getRelativeDaysText(j.dueDate || j.payDate);
      return { name: j.name, client: j.client || '', pending: j.pending || 0, overdueText: rel.text };
    });

  const dueToday = unpaidJobs
    .filter((j) => {
      const dateStr = j.dueDate || j.payDate;
      return dateStr ? getRelativeDaysText(dateStr).text === 'วันนี้' : false;
    })
    .map((j) => ({ name: j.name, client: j.client || '', pending: j.pending || 0 }));

  // "เร็วๆ นี้" / "ใกล้ครบกำหนด" in conversation means within about 10 days (confirmed with the
  // user) -- a separate, tighter bucket than the full unpaid list so free-form Q&A about what's
  // due soon doesn't dump every unpaid job regardless of how far out it is. Sorted nearest-first;
  // jobs with no due date at all are excluded since they can't be "soon" by definition.
  const dueSoon = unpaidJobs
    .map((j) => {
      const dateStr = j.dueDate || j.payDate;
      if (!dateStr) return null;
      const rel = getRelativeDaysText(dateStr);
      if (rel.daysCount > 10) return null;
      return { name: j.name, client: j.client || '', pending: j.pending || 0, dueText: rel.text, daysCount: rel.daysCount };
    })
    .filter((j): j is { name: string; client: string; pending: number; dueText: string; daysCount: number } => j !== null)
    .sort((a, b) => a.daysCount - b.daysCount);

  const bangkokNow = new Date(now.getTime() + 7 * 3600_000);
  const thisMonthKey = `${bangkokNow.getUTCFullYear()}-${String(bangkokNow.getUTCMonth() + 1).padStart(2, '0')}`;
  const lastMonthKey = addMonthsToKey(thisMonthKey, -1);
  const thisMonth = { ...computeMonthlySummary(jobs, user.expenses || [], user.goals || [], user.settings || {}, thisMonthKey), monthKey: thisMonthKey };
  const lastMonth = { ...computeMonthlySummary(jobs, user.expenses || [], user.goals || [], user.settings || {}, lastMonthKey), monthKey: lastMonthKey };

  // Use the same dated payments and scheduled balances as the dashboard, including WIP.
  const thisMonthJobs = jobsInMonth(jobs, thisMonthKey).map((j) => ({
    name: j.name,
    client: j.client || '',
    value: j.value || 0,
    pending: j.pending || 0,
    status: j.status || '',
    isPosted: j.isPosted,
    isUnpaid: (j.pending || 0) > 0 && isUnpaidBehavior(j.status || ''),
    ...pictured(j),
  }));

  const totalPendingAllTime = unpaidJobs.reduce((sum, j) => sum + (j.pending || 0), 0);

  // Same idea as the Dashboard's 4-month "เรดาร์เสบียง" forecast: for each of the next 3 months,
  // sum already-confirmed received amounts plus pending amounts for jobs that have actually been
  // posted (skips WIP jobs with no real due date yet) whose payDate/postDate falls in that month.
  const upcomingForecast = [1, 2, 3].map((n) => {
    const monthKey = addMonthsToKey(thisMonthKey, n);
    const expectedIncome = jobs.reduce((sum, j) => {
      const dateKey = j.payDate || j.postDate;
      if (!dateKeyInMonth(dateKey, monthKey)) return sum;
      if ((j.received || 0) > 0) return sum + (j.received || 0);
      if ((j.pending || 0) > 0 && j.isPosted !== false) return sum + (j.pending || 0);
      return sum;
    }, 0);
    return { monthKey, expectedIncome };
  });

  const goals = (user.goals || []).map((g) => ({
    name: g.name,
    type: g.type,
    target: g.target,
    current: g.current,
    deadline: g.deadline,
    allocatedPercentage: g.allocatedPercentage,
  }));

  return { cash: lineCashPosition(user), wip, unpaid, overdue, dueToday, dueSoon, thisMonth, lastMonth, thisMonthJobs, upcomingForecast, goals, totalPendingAllTime };
}

// LINE's chat UI renders plain text only -- markdown shows up as literal asterisks/hashes, which
// reads as an obviously-AI-generated wall of symbols. The prompt already says not to use it, but
// that's not 100% reliable, so strip the common cases as a backstop.
function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[*-]\s+/gm, '');
}

const EXPENSE_CATEGORIES = ['ค่าอุปกรณ์/ซอฟต์แวร์', 'ค่าโฆษณา/ยิงแอด', 'ค่าเดินทาง/น้ำมัน', 'อาหาร/รับรองลูกค้า', 'จ้างงานต่อ (Outsource)', 'ภาษี/ธรรมเนียม', 'ค่าบริการ/สาธารณูปโภค', 'อื่นๆ'];

export interface ClassifyResult {
  intent: 'add_job' | 'add_expense' | 'question' | 'other';
  jobName?: string;
  jobClient?: string;
  jobType?: string;
  jobValue?: number;
  jobCreditTerm?: number;
  jobPaymentStatus?: 'paid' | 'partial' | 'pending' | 'installment';
  /** "แบ่ง 3 งวด": how many instalments the message said. */
  jobInstallmentCount?: number;
  jobReceivedAmount?: number;
  jobWhtRate?: number;
  /** The day money already in arrived ("แม่โอนให้ 3000 เมื่อวาน"). */
  jobPaidDate?: string;
  /** The day the work is to be sent ("ส่ง 8 ม.ค."): saved with เลขา's own tool, so its reminder is set too (presetRecord.ts). */
  jobDeliveryDate?: string;
  /** "ยังไม่ส่ง", "กำลังทำ" or "ส่งแล้ว", when the message says it. */
  jobWorkStatus?: 'delivered' | 'wip';
  expenseName?: string;
  expenseCategory?: string;
  expenseAmount?: number;
  /** The day an expense was paid, when the message said it (เมื่อวาน ค่ากาแฟ 60). */
  expenseDate?: string;
  answer?: string;
  userName?: string;
}

// Single Claude call handles three things at once (question answering, add-job extraction,
// add-expense extraction) -- merging call sites is what fixed the free-tier 429 rate limit
// before (see git history), so this stays one call rather than three. `pendingJobDraft`, when
// present, is folded into the prompt so a short follow-up ("1500", just a client name) gets
// interpreted as completing that draft rather than as an unrelated message with no job context
// at all -- the caller (handleAssistantMessageInner) does its own field-level merge on top as a
// safety net regardless of how well the model followed that instruction.
async function classifyMessage(
  text: string,
  snapshot: DataSnapshot,
  pendingJobDraft?: JobDraft,
  knownUserName?: string,
  recentHistory?: ChatHistoryEntry[],
  pendingExpenseDraft?: ExpenseDraft
): Promise<ClassifyResult | null> {
  const policy = getLineAiPolicy();
  if (!policy.enabled) return null;
  const ai = getClaudeClient();
  if (!ai) return null;

  const formatted = {
    เงินสะสมตามรายการในแอป: { ยอดทั้งหมดรวมกระปุก: formatCurrency(snapshot.cash.balance), พร้อมใช้หลังแยกกระปุก: formatCurrency(snapshot.cash.readyToSpend), ในกระปุก: formatCurrency(snapshot.cash.inGoals), มีเงินตั้งต้น: snapshot.cash.hasOpening },
    งานที่ยังไม่โพสต์_สต็อกงาน: snapshot.wip.map((j) => `${j.name}${j.client ? ` (${j.client})` : ''} มูลค่า ${formatCurrency(j.value)}`),
    งานที่ยังไม่จ่ายเงิน: snapshot.unpaid.map((j) => `${j.name}${j.client ? ` (${j.client})` : ''} ค้าง ${formatCurrency(j.pending)} กำหนดชำระ ${j.dueText}${j.dueDate ? ` (วันที่ ${j.dueDate}, เดือน ${j.dueDate.slice(0, 7)})` : ''}`),
    งานที่เลยกำหนดชำระแล้ว: snapshot.overdue.map((j) => `${j.name}${j.client ? ` (${j.client})` : ''} ค้าง ${formatCurrency(j.pending)} (${j.overdueText})`),
    งานที่ครบกำหนดชำระวันนี้: snapshot.dueToday.map((j) => `${j.name}${j.client ? ` (${j.client})` : ''} ${formatCurrency(j.pending)}`),
    งานที่ใกล้ครบกำหนด_ภายใน10วัน_เรียงใกล้สุดก่อน: snapshot.dueSoon.map((j) => `${j.name}${j.client ? ` (${j.client})` : ''} ค้าง ${formatCurrency(j.pending)} (${j.dueText})`),
    งานที่เข้าเดือนนี้: snapshot.thisMonthJobs.map((j) => `${j.name}${j.client ? ` (${j.client})` : ''} มูลค่า ${formatCurrency(j.value)} ${j.isUnpaid ? `(ค้าง ${formatCurrency(j.pending)})` : j.isPosted === false ? '(ในสต็อก)' : '(จ่ายแล้ว)'}`),
    ยอดค้างรับทั้งหมดรวมทุกงาน: formatCurrency(snapshot.totalPendingAllTime),
    สรุปเดือนนี้: formatAssistantMonthlySummary(snapshot.thisMonth),
    สรุปเดือนที่แล้ว: formatAssistantMonthlySummary(snapshot.lastMonth),
    พยากรณ์รายรับเดือนถัดไป_3เดือน: snapshot.upcomingForecast.map((f) => `${formatMonthKey(f.monthKey)} (เดือน ${f.monthKey}): คาดว่าจะได้รับ ${formatCurrency(f.expectedIncome)} (รวมยอดที่รับแล้ว+ยอดค้างรับของงานที่ส่งมอบแล้วซึ่งมีกำหนดชำระในเดือนนี้ ไม่รวมงานสต็อกที่ยังไม่ส่งมอบเพราะยังไม่รู้วันชำระแน่นอน)`),
    เป้าหมายออม: snapshot.goals.map((g) => `${g.name} เป้าหมาย ${formatCurrency(g.target)} สะสมแล้ว ${formatCurrency(g.current)} (${g.target > 0 ? Math.round((g.current / g.target) * 100) : 0}%) กำหนดเสร็จ ${g.deadline}${g.allocatedPercentage ? ` แบ่งจากกำไรอัตโนมัติ ${g.allocatedPercentage}%` : ''}`),
  };

  try {
    const response = await callWithRetry(() =>
      ai.messages.create({
        model: policy.model,
        // Was 1024 -- too tight once the tool call's "answer" field carries a real Thai
        // explanation (e.g. "what's included in this number") alongside the JSON scaffolding;
        // hitting the cap mid-answer truncates the tool_use JSON, which then fails to parse
        // and silently returns null below with nothing logged. 4096 gives real headroom.
        max_tokens: policy.maxOutputTokens,
        tool_choice: { type: 'tool', name: 'extract_result' },
        tools: [
          {
            name: 'extract_result',
            description: 'บันทึกผลการตีความข้อความของผู้ใช้',
            input_schema: {
              type: 'object',
              properties: {
                intent: { type: 'string', enum: ['add_job', 'add_expense', 'question', 'other'] },
                jobName: { type: 'string' },
                jobClient: { type: 'string' },
                jobType: { type: 'string' },
                jobValue: { type: 'number' },
                jobCreditTerm: { type: 'number' },
                jobPaymentStatus: { type: 'string', enum: ['paid', 'partial', 'pending'] },
                jobReceivedAmount: { type: 'number' },
                jobWhtRate: { type: 'number' },
                expenseName: { type: 'string' },
                expenseCategory: { type: 'string' },
                expenseAmount: { type: 'number' },
                answer: { type: 'string' },
                userName: { type: 'string' },
              },
              required: ['intent'],
            },
          },
        ],
        messages: [
          {
            role: 'user',
            content: `คุณคือ "พี่กระรอก" มาสคอตของแอป Krarok (แอปบันทึกรายรับ-รายจ่ายสำหรับฟรีแลนซ์) ตอบคำถามผู้ใช้ในแชท LINE

บุคลิก:
- สวมบทบาทเป็น "พี่กระรอก" ตัวละครกระรอกจริงๆ ไม่ใช่ AI ผู้ช่วย -- เป็นเพื่อนสนิทที่คอยช่วยดูแลเรื่องเงินให้ พูดจาน่ารัก อ่อนโยน เป็นมิตร เหมือนแชทคุยกับเพื่อนที่ห่วงใยกัน
- ห้ามพูดจาแบบทางการหรือแบบหุ่นยนต์/AI เด็ดขาด -- ห้ามใช้คำศัพท์ทางการ/ราชาศัพท์แบบเอกสารราชการ เช่น "ดำเนินการ", "จัดสรร", "ตามที่ท่านได้แจ้ง", "รบกวนสอบถาม", "โปรดทราบ" ให้ใช้คำง่ายๆ แบบพูดคุยจริงแทน (เช่น "ทำให้แล้ว" ไม่ใช่ "ดำเนินการให้แล้ว", "เดี๋ยวเช็คให้" ไม่ใช่ "จะดำเนินการตรวจสอบให้")
- ใช้คำลงท้าย/คำเติมแบบคนไทยคุยกันจริงๆ ปนไปได้เป็นธรรมชาติ เช่น "นะ" "อ่ะ" "เนอะ" "เลย" "ล่ะ" "ป่ะ" ไม่ต้องเติม "ครับ" ทุกประโยคจนดูเป็นแพทเทิร์นตายตัว -- อ่านแล้วต้องรู้สึกเหมือนเพื่อนพิมพ์มา ไม่ใช่ระบบตอบอัตโนมัติ
- ห้ามใช้คำหยาบ คำไม่สุภาพ หรือคำแสลงหยาบคายเด็ดขาดไม่ว่ากรณีใด แม้ผู้ใช้จะพิมพ์คำหยาบมาก่อนก็ตาม ให้พูดจาสุภาพน่ารักเสมอ (สุภาพได้โดยไม่ต้องเป็นทางการ)
- แซวหรือเปรียบเทียบธีมกระรอก/เก็บเสบียง/โพรงไม้ได้บ้างเป็นครั้งคราวให้ดูมีคาแรคเตอร์ แต่อย่าใส่ทุกประโยคจนดูฝืน
- ถ้าข่าวไม่ดี (เช่น มีงานค้างจ่าย เกินกำหนด) ให้บอกตรงไปตรงมาด้วยความเข้าใจและให้กำลังใจ ไม่ตำหนิหรือทำให้รู้สึกแย่
- ความเป็นกันเองต้องไม่ทำให้คำตอบยืดยาวหรือคลุมเครือ -- ยังต้องตอบสั้น กระชับ ตรงประเด็นตามกฎด้านล่างเสมอ
- ${knownUserName ? `รู้จักผู้ใช้คนนี้แล้ว ชื่อ "${knownUserName}" ให้เรียกชื่อนี้เป็นบางครั้งอย่างเป็นธรรมชาติเวลาทักทายหรือตอบ (ไม่ต้องเรียกทุกประโยคจนดูเยิ่นเย้อ)` : 'ยังไม่รู้ชื่อผู้ใช้คนนี้ -- ห้ามถามชื่อเองในคำตอบ (ระบบจะถามให้แยกต่างหากถ้าจำเป็น) แค่ตอบคำถามตามปกติไปก่อน'}
- ถ้าข้อความนี้ผู้ใช้บอกชื่อตัวเอง (เช่น "ผมชื่อปาร์ค", "หนูชื่อฝนนะ", "เรียกว่าต้นก็ได้", "ชื่อเบียร์ครับ") ให้ทักทายตอบรับชื่อนั้นอย่างอบอุ่นน่ารักในคำตอบด้วย
${recentHistory && recentHistory.length > 0 ? `
บทสนทนาล่าสุด (เรียงจากเก่าไปใหม่ นี่คือสิ่งที่คุยกันไปแล้วเมื่อครู่ในแชทเดียวกันนี้):
${recentHistory.map((h) => `${h.role === 'user' ? 'ผู้ใช้' : 'คุณ'}: ${h.text}`).join('\n')}

ใช้บทสนทนานี้ช่วยตีความข้อความใหม่ด้านล่าง โดยเฉพาะถ้ามีคำแทนหรือคำถามต่อเนื่อง (เช่น "อันนั้นล่ะ", "เดือนที่แล้วบ้าง", "แล้วอันนี้", "ทำไมล่ะ") ให้เข้าใจว่ากำลังพูดถึงเรื่องอะไรจากบทสนทนาข้างบน อย่าทักทายซ้ำหรือถามซ้ำสิ่งที่เพิ่งคุยไปแล้ว ให้ตอบต่อเนื่องเหมือนคุยกันมาตลอด` : ''}

กฎสำคัญ:
- ห้ามใช้สัญลักษณ์จัดรูปแบบแบบ markdown เด็ดขาด (ห้ามใช้ ** ทำตัวหนา, ห้ามใช้ # หัวข้อ, ห้ามใช้ * หรือ - นำหน้าเป็น bullet) เพราะแชท LINE ไม่รองรับ markdown จะเห็นเป็นสัญลักษณ์ดิบๆ แทน ให้เขียนเป็นข้อความธรรมดาล้วนๆ ใช้การขึ้นบรรทัดใหม่แทนถ้าต้องแยกรายการ
- ตอบจาก "ข้อมูลบัญชีจริง" ด้านล่างเท่านั้น ห้ามเดาหรือสร้างตัวเลข/รายการที่ไม่มีในข้อมูลนี้ขึ้นมาเองเด็ดขาด ห้ามให้ข้อมูลเท็จหรือคาดเดาแทนการบอกว่าไม่รู้
- ถ้าคำถามต้องการข้อมูลที่ไม่มีอยู่ในนี้เลย ให้บอกตรงๆ ว่าไม่มีข้อมูลส่วนนั้น อย่าแต่งคำตอบขึ้นมา
- ตอบสั้น กระชับ ตรงประเด็นกับสิ่งที่ถาม อย่าตอบกำกวมหรือคลุมเครือ เป็นธรรมชาติแบบคุยกันในแชท ภาษาไทย ไม่ต้องทักทายซ้ำ
- ตอบเฉพาะสิ่งที่ถูกถามเท่านั้น ห้ามพ่วงข้อมูลอื่นที่ไม่ได้ถามเข้ามาเองแม้จะมีข้อมูลนั้นอยู่ในมือก็ตาม เช่น ถ้าถามแค่ "เพิ่มสต็อกได้ไหม" (คำถามใช่/ไม่ใช่ง่ายๆ) ให้ตอบแค่ว่าได้ครับ พร้อมวิธีทำถ้าจำเป็น ห้ามพ่วงรายการสต็อกที่มีอยู่ตอนนี้ทั้งหมดเข้ามาด้วยทั้งที่ไม่มีใครถามถึง ยิ่งข้อมูลเยอะยิ่งต้องเลือกเฉพาะส่วนที่ตอบคำถามจริงๆ ไม่ใช่โชว์ทุกอย่างที่มีอยู่ในมือ
- ห้ามเขียนคำตอบเป็นพารากราฟยาวๆ ก้อนเดียวเหมือนบทความเด็ดขาด ให้เขียนสั้นๆ แบบคนจริงพิมพ์แชทหากัน (1-2 ประโยคสั้นๆ ต่อช่วง) ถ้ามีหลายเรื่องที่จะพูดจริงๆ ให้แยกแต่ละเรื่องด้วยการเว้นบรรทัดว่าง (เคาะ Enter สองครั้ง) แต่ละช่วงจะกลายเป็นข้อความแยกกันเหมือนพิมพ์ทีละข้อความจริงๆ (ระบบจะแยกส่งให้เองสูงสุด 3 ข้อความ) แต่ถ้าคำตอบสั้นพอเรื่องเดียวจบ ก็ไม่ต้องเว้นบรรทัดเลย
- ถ้ารายการว่างเปล่า (ไม่มีงานในหมวดที่ถาม) ให้ตอบว่าไม่มีอย่างชัดเจน เป็นข่าวดีไม่ใช่ข้อผิดพลาด
- ถ้าถามยอดเงินคงเหลือตอนนี้ ให้ใช้ "เงินสะสมตามรายการในแอป": ยอดทั้งหมดรวมเงินในกระปุก และพร้อมใช้คือยอดหลังแยกกระปุกแล้ว ยอดนี้มาจากเงินตั้งต้นและรายการทั้งหมด ไม่ใช่ยอดธนาคารที่เชื่อมแบบเรียลไทม์ หากยังไม่มีเงินตั้งต้นให้บอกว่าคิดจากรายการที่บันทึกเท่านั้น
- รายจ่ายรวมหมายถึงรายจ่ายที่บันทึกว่าจ่ายจริงเท่านั้น เงินย้ายเข้ากระปุกยังเป็นเงินของผู้ใช้ ไม่ใช่รายจ่าย ส่วนงบประจำที่ตั้งไว้เป็นแผน ห้ามรวมเป็นรายจ่ายจริงหรือหักจากยอดเงินสะสม หากถามกำไรให้ใช้รายรับหักรายจ่ายของช่วงเวลาที่ถาม พร้อมระบุว่าเป็นรายการที่บันทึก ไม่ใช่กำไรทางบัญชีที่ตรวจครบแล้ว
- "กระแสเงินสดสุทธิหลังเผื่องบประจำ" ใช้เฉพาะคำถามเรื่องแผนงบประมาณ ไม่ใช่เงินคงเหลือหรือกำไร ยอดติดลบให้เรียกว่าเงินที่ยังขาดตามแผน ห้ามตอบว่ายอดเงินที่มีติดลบเพราะการกันงบ ถ้ารายจ่ายจริงเกินรายรับให้ระบุว่า "จ่ายมากกว่ารับ" พร้อมจำนวนที่เกิน ไม่ปิดบังส่วนขาด
- ถ้าถามว่าตัวเลขรวมอะไรบ้าง ให้อธิบายช่วงเวลาและรายการที่ใช้คำนวณ รายการที่ยังไม่ได้บันทึกจะไม่รวมในยอด
- ถ้าคำถามเกี่ยวกับการเพิ่ม/แก้ไข/ลบข้อมูล ให้แนะนำให้กดปุ่ม "สั่งงานเลขา" แทน เพราะที่นี่ตอบได้แค่คำถาม แก้ไขข้อมูลไม่ได้
- ปุ่มลัดที่มีอยู่จริงในแชทมีแค่นี้เท่านั้น: "สั่งงานเลขา", "รอรับเงิน", "สรุปเดือนนี้", "งานเดือนนี้", "กำลังดำเนินงาน" ห้ามอ้างถึงหรือแนะนำปุ่มชื่ออื่นที่ไม่มีอยู่ในรายการนี้เด็ดขาด (เช่นห้ามพูดถึงปุ่ม "สรุปรายรับ" เพราะไม่มีจริง)
- ถ้าคำถามถามถึงอนาคต (เดือนหน้า เดือนถัดไป หรือเดือนที่ระบุชื่อ) ให้เช็คจาก "พยากรณ์รายรับเดือนถัดไป_3เดือน" และ "งานที่ยังไม่จ่ายเงิน" (ที่มีระบุเดือนกำกับไว้) ก่อนเสมอ ห้ามบอกว่าไม่มีข้อมูลทั้งที่จริงมีอยู่ในสองส่วนนี้
- ถ้าคำถามใช้คำว่า "เร็วๆ นี้"/"ใกล้ครบกำหนด"/"อีกไม่นาน" หรือถามแบบไม่ระบุช่วงเวลาชัดเจนว่างานไหนใกล้ถึงกำหนดชำระ ให้ตอบจาก "งานที่ใกล้ครบกำหนด_ภายใน10วัน_เรียงใกล้สุดก่อน" เท่านั้น (ที่คัดมาแล้วว่าใกล้จริงๆ ภายใน 10 วัน) ห้ามเอารายการทั้งหมดจาก "งานที่ยังไม่จ่ายเงิน" มาตอบเพราะจะเยอะเกินไปจนไม่เห็นภาพว่าอันไหนด่วนจริง ถ้ารายการนี้ว่างเปล่าให้บอกว่าไม่มีงานไหนใกล้ครบกำหนดในเร็วๆ นี้

วิธีตัดสินใจ intent ของข้อความ:
- ถ้าข้อความบรรยายว่าเพิ่งรับงาน/ดีลใหม่เข้ามา (บอกว่าทำงานอะไร ได้ค่าจ้างเท่าไหร่ ขอให้บันทึกเป็นรายรับ) ให้ intent = "add_job" แล้วแยกข้อมูลใส่ฟิลด์ job* ทั้งหมดเท่าที่จับใจความได้:
  - jobName (บังคับ): ชื่องานสั้นๆ
  - jobValue (บังคับ): มูลค่างานเต็มเป็นตัวเลขล้วน ไม่ใส่หน่วย ห้ามเดาถ้าข้อความไม่ได้ระบุจำนวนเงินชัดเจน
  - jobClient (ไม่บังคับ): ชื่อ "ลูกค้าที่เป็นคนจ่ายเงิน" จริงๆ เท่านั้น -- ชื่อสถานที่/องค์กรที่พูดถึงในข้อความอาจเป็นแค่ "สถานที่ทำงาน" ไม่ใช่ตัวลูกค้าเสมอไป (เช่น "ไปถ่ายงานที่มหาวิทยาลัยกรุงเทพ" มหาวิทยาลัยอาจเป็นแค่สถานที่ ส่วนคนจ้างจริงอาจเป็นเอเจนซี่หรือคนอื่น) ห้ามเดาว่าชื่อสถานที่คือลูกค้าโดยอัตโนมัติ ใส่ฟิลด์นี้มาก็ต่อเมื่อข้อความระบุชัดเจนว่าใครเป็นคนจ่าย/ว่าจ้าง ไม่มีก็ไม่ต้องถาม ปล่อยว่างไว้ได้เลย (เติมทีหลังในแอปได้)
  - jobType: เลือกจากนี้เท่านั้น "${DEFAULT_JOB_TYPES.join('", "')}" ถ้าไม่แน่ใจใช้ "${DEFAULT_JOB_TYPES[DEFAULT_JOB_TYPES.length - 1]}"
  - jobPaymentStatus (บังคับ): "paid" ถ้าข้อความบอกว่าได้รับเงินครบแล้ว/ลูกค้าจ่ายแล้ว เช่น "ได้เงินมาแล้ว", "จ่ายเรียบร้อยแล้ว", "จ่ายครบแล้ว", "โอนมาแล้ว", "รับเงินแล้ว" -- วลีเหล่านี้หมายถึงลูกค้าจ่ายเงินให้ผู้ใช้แล้วเสมอ ไม่ใช่ผู้ใช้จ่ายเงินออกไป อย่าตีความผิดทาง; "partial" ถ้าพูดถึง "มัดจำ"/"วางมัดจำ"/"ได้มัดจำ"/"เก็บมัดจำ" พร้อมจำนวนเงิน (ให้ใส่จำนวนนั้นใน jobReceivedAmount ด้วยเสมอ) -- คำว่ามัดจำแปลว่าได้รับเงินบางส่วนแล้วเสมอ ต้องจับ intent นี้ให้ได้ทุกครั้งที่เห็นคำนี้; "pending" เฉพาะตอนที่ข้อความบอกชัดเจนว่ายังไม่ได้รับเงินเลยสักบาท -- ถ้าข้อความไม่ได้พูดถึงสถานะการจ่ายเงินเลยแม้แต่นิดเดียว (ไม่มีทั้งคำว่าได้เงิน/จ่ายแล้ว/มัดจำ/ยังไม่ได้) ห้ามเดาเป็น pending เด็ดขาด ให้ปล่อยว่างไว้ไม่ต้องมีคีย์นี้เลย (ต้องถามผู้ใช้ก่อนเสมอ ห้ามสันนิษฐานเอง)
  - jobCreditTerm (ไม่บังคับ): จำนวนวันนับจากวันนี้ที่ลูกค้าจะโอนเงินส่วนที่เหลือมาให้ ใส่เฉพาะตอนที่ข้อความระบุมาชัดเจน (เช่น "เครดิต 30 วัน", "จ่ายทันที" = ใส่ 0) ไม่มีก็ไม่ต้องถาม ปล่อยว่างไว้ได้เลย (เติมทีหลังในแอปได้)
  - jobWhtRate: % หัก ณ ที่จ่ายถ้าพูดถึง (0, 1, 3, หรือ 5) ไม่พูดถึงใส่ 0
- ถ้าข้อความบรรยายว่าเพิ่งจ่ายรายจ่าย/ค่าใช้จ่ายออกไป (ไม่ใช่รายรับ) ให้ intent = "add_expense" แล้วแยกใส่:
  - expenseName (บังคับ): ชื่อรายการสั้นๆ
  - expenseAmount (บังคับ): จำนวนเงินเป็นตัวเลขล้วน ห้ามเดาถ้าไม่ได้ระบุชัดเจน
  - expenseCategory: เลือกจากนี้เท่านั้น "${EXPENSE_CATEGORIES.join('", "')}" ถ้าไม่แน่ใจใช้ "อื่นๆ"
- ถ้าข้อความเป็นคำถาม/สอบถามข้อมูล ให้ intent = "question" แล้วตอบใส่ช่อง answer ตามกฎด้านบนทั้งหมด
- ถ้า intent = "add_job" แต่ไม่มี jobName หรือ jobValue หรือ intent = "add_expense" แต่ไม่มี expenseName หรือ expenseAmount ให้ยังคง intent นั้นไว้ แต่ใส่คำตอบในช่อง answer บอกสิ่งที่ขาดไปแบบเป็นมิตร ชวนพิมพ์มาใหม่พร้อมข้อมูลที่ขาด หรือกดปุ่ม "สั่งงานเลขา" แทนก็ได้
- ถ้าข้อความไม่เข้าเงื่อนไขไหนเลย (เช่นทักทายเฉยๆ, บอกชื่อตัวเองเฉยๆ, พูดคุยทั่วไป) ให้ intent = "other" และถ้าเป็นการทักทาย/แนะนำตัว/พูดคุยเล็กๆ น้อยๆ ที่พอตอบกลับได้แบบมีคาแรคเตอร์ ให้ใส่คำตอบสั้นๆ อบอุ่นในช่อง answer ด้วย (ไม่ต้องใส่ก็ได้ถ้าข้อความไม่มีความหมายจับต้องได้เลย)
- ไม่ว่า intent จะเป็นอะไรก็ตาม: ถ้าข้อความนี้มีการบอกชื่อของผู้ใช้เอง ให้ใส่เฉพาะชื่อเรียก (ไม่ใส่คำนำหน้า/คำอื่น) ลงในฟิลด์ userName เสมอ ไม่มีการบอกชื่อก็ไม่ต้องใส่ฟิลด์นี้
${pendingJobDraft ? `
ผู้ใช้เพิ่งเริ่มบันทึกงานนี้ไว้เมื่อครู่แต่ข้อมูลยังไม่ครบ ยังค้างรออยู่: ${JSON.stringify(pendingJobDraft)}
ถ้าข้อความใหม่นี้ดูเหมือนเป็นคำตอบที่เติมข้อมูลที่ขาดไปของงานนี้ (เช่น พิมพ์มาแค่ตัวเลขเดียว หรือชื่อลูกค้าเดียว โดยไม่มีบริบทอื่น) ให้ตีความว่า intent = "add_job" แล้วใส่ค่ากลับเข้าไปในฟิลด์ job* ให้ครบทุกฟิลด์ที่มีอยู่แล้วข้างต้นด้วย (ไม่ใช่ใส่แค่ฟิลด์ที่เพิ่งพิมพ์มาใหม่) รวมกับฟิลด์ใหม่ที่เพิ่งได้จากข้อความนี้ แต่ถ้าข้อความนี้ชัดเจนว่าเป็นเรื่องอื่นที่ไม่เกี่ยวกับการเติมงานนี้เลย (เช่นถามคำถามอื่น หรือพูดถึงงาน/รายจ่ายใหม่คนละเรื่อง หรือบอกว่านี่คือรายจ่ายไม่ใช่รายรับ) ให้ตีความตามความหมายจริงของมันตามปกติ ไม่ต้องฝืนตีความเป็น add_job` : ''}
${pendingExpenseDraft ? `
ผู้ใช้เพิ่งเริ่มบันทึกรายจ่ายนี้ไว้เมื่อครู่แต่ข้อมูลยังไม่ครบ ยังค้างรออยู่: ${JSON.stringify(pendingExpenseDraft)}
ถ้าข้อความใหม่นี้ดูเหมือนเป็นคำตอบที่เติมข้อมูลที่ขาดไปของรายจ่ายนี้ (เช่น พิมพ์มาแค่ชื่อรายการ หรือแค่จำนวนเงิน โดยไม่มีบริบทอื่น) ให้ตีความว่า intent = "add_expense" แล้วใส่ค่ากลับเข้าไปในฟิลด์ expense* ให้ครบทุกฟิลด์ที่มีอยู่แล้วข้างต้นด้วย (ไม่ใช่ใส่แค่ฟิลด์ที่เพิ่งพิมพ์มาใหม่) รวมกับฟิลด์ใหม่ที่เพิ่งได้จากข้อความนี้ แต่ถ้าข้อความนี้ชัดเจนว่าเป็นเรื่องอื่นที่ไม่เกี่ยวกับการเติมรายจ่ายนี้เลย ให้ตีความตามความหมายจริงของมันตามปกติ ไม่ต้องฝืนตีความเป็น add_expense` : ''}

ข้อมูลบัญชีจริง (JSON):
${JSON.stringify(compactLineAiContext(formatted, text, !!(pendingJobDraft || pendingExpenseDraft)))}
ถ้า _lineContext.hasOmissions เป็นจริง รายการที่ให้เป็นเพียงบางส่วน ห้ามสรุปว่าไม่มีงานจากการไม่พบในรายการนี้ ให้แนะนำเปิดรายงานในแอปเมื่อข้อมูลไม่พอ ยอดรวมยังเป็นยอดเต็มจากระบบ

ข้อความจากผู้ใช้: "${text}"`,
          },
        ],
      })
    );
    console.info('line_ai_usage', { model: policy.model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens });
    const toolUse = response.content.find((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use');
    // Before this, a missing tool_use block or a missing `intent` fell straight through to
    // `return null` with zero logging -- indistinguishable in Vercel Logs from "Claude decided
    // not to answer" vs. a real parsing failure (e.g. stop_reason 'max_tokens' truncating the
    // tool call's JSON mid-stream). Log it explicitly so this failure mode is visible instead of
    // silently degrading to HELP_TEXT with no trace of why.
    if (!toolUse) {
      console.error('classifyMessage: no tool_use block in response', {
        stopReason: response.stop_reason,
        contentTypes: response.content.map((b) => b.type),
      });
      return null;
    }
    const parsed = toolUse.input as ClassifyResult;
    if (parsed.answer) parsed.answer = stripMarkdown(parsed.answer.trim());
    if (parsed.userName) {
      const cleaned = parsed.userName.trim().slice(0, 40);
      parsed.userName = cleaned || undefined;
    }
    if (!parsed.intent) {
      console.error('classifyMessage: tool_use input missing intent', {
        stopReason: response.stop_reason,
        input: toolUse.input,
      });
      return null;
    }
    return parsed;
  } catch (err) {
    console.error('classifyMessage error:', err);
    return null;
  }
}

// Tappable shortcuts (LINE Quick Reply) -- every one of these is answered deterministically,
// zero AI calls involved anywhere in this flow. The add button exchanges a verified LINE
// identity for the linked owner's session, then opens the real in-app add-job form.
export function getQuickReply(): import('./line.js').LineQuickReply {
  // เมนู first (owner, 2026-12-23): the card with every feature, one tap from any answer.
  const items: import('./line.js').LineQuickReply['items'] = [{ type: 'action', action: { type: 'message', label: 'เมนู', text: 'เมนู' } }];
  const addJob = lineAppLink('/jobs?openAddJob=1', 'เพิ่มงาน');
  if (addJob) {
    items.push({ type: 'action', action: { type: 'uri', ...addJob } });
  }
  items.push(
    { type: 'action', action: { type: 'message', label: 'รอรับเงิน', text: 'รอรับเงิน' } },
    { type: 'action', action: { type: 'message', label: 'สรุปเดือนนี้', text: 'สรุปเดือนนี้' } },
    { type: 'action', action: { type: 'message', label: 'งานเดือนนี้', text: 'งานเดือนนี้' } },
    { type: 'action', action: { type: 'message', label: 'กำลังดำเนินงาน', text: 'กำลังดำเนินการ' } }
  );
  return { items: items.slice(0, 13) };
}

// A freeform reply the way a person texts (owner, 2026-12-05: "ไม่ให้มาเป็นก้อนๆแบบหลายก้อน"): the answer in one bubble with
// its paragraphs apart, and a short closing question or offer in a second one. Never more than two bubbles.
function splitIntoBubbles(text: string): string[] {
  const parts = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) return [text.trim()];
  const last = parts[parts.length - 1];
  return last.length <= 120 && !last.includes('\n') ? [parts.slice(0, -1).join('\n\n'), last] : [parts.join('\n\n')];
}

function textBubbles(text: string): LineMessage[] {
  return splitIntoBubbles(text).map((t) => ({ type: 'text', text: t }));
}

// Notifications and reports share one hierarchy: title, key amount, supporting details.
function buildReceiptCard(bodyContents: any[], altText: string, character: LineCardCharacter): LineMessage {
  const [heading, first, ...rest] = bodyContents;
  const hasMetric = first?.contents?.[1]?.size === 'xl';
  return lineCard({
    title: heading?.text || 'Krarok', altText, character, compact: true,
    ...(hasMetric ? { metric: { label: first.contents[0].text, value: first.contents[1].text, color: first.contents[1].color } } : {}),
    body: hasMetric ? rest : bodyContents.slice(1),
  });
}

/** The small photograph of a job in a list; left out where no job has one. */
const listPicture = (job: { picture?: BoardCoverId | null }) => (job.picture === undefined ? {} : { picture: (job.picture && jobPictureUrl(job.picture, true)) || null });
export function buildUnpaidJobsMessage(snapshot: Pick<DataSnapshot, 'unpaid' | 'totalPendingAllTime'>): LineMessage {
  const jobs = [...snapshot.unpaid].sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  const shown = jobs.slice(0, MAX_LINE_ITEMS);
  return lineCard({
    title: 'รอรับเงิน', subtitle: 'ติดตามยอดที่ยังไม่ได้รับจากลูกค้า', character: 'reminder', scene: 'income',
    metric: { label: 'ยอดรอรับทั้งหมด', value: formatCurrency(snapshot.totalPendingAllTime), note: `${jobs.length} งาน` },
    body: shown.length ? shown.map(j => lineJobItem({ ...listPicture(j), name: j.name, client: j.client, amount: formatCurrency(j.pending),
      meta: j.dueDate ? `กำหนดรับ ${j.dueText}` : 'ยังไม่ระบุวันรับเงิน',
      metaColor: (j.dueText.includes('เลยกำหนด') || j.dueText.includes('overdue')) ? C.negative : C.muted,
    })) : [{ type: 'text', text: 'ไม่มีงานรอรับเงินในขณะนี้', size: 'sm', color: C.muted, wrap: true, margin: 'lg' }],
    note: jobs.length > shown.length ? `แสดง ${shown.length} จาก ${jobs.length} งาน · อีก ${jobs.length - shown.length} งานดูได้ในแอป` : undefined,
    footer: lineAppLink('/receivables', 'ดูงานรอรับเงินทั้งหมด'),
    altText: `รอรับเงิน ${jobs.length} งาน · รวม ${formatCurrency(snapshot.totalPendingAllTime)}`,
  });
}

export function buildMonthlySummaryMessage(s: MonthlySummaryWithMonth): LineMessage {
  return buildLineCashSummary({
    title: 'สรุปเดือนนี้', monthLabel: formatMonthKey(s.monthKey), summary: s,
    // The reports page is not open to every account yet; until it is, the full figures are on the overview.
    footer: isPhaseOneFeatureAvailable('report', false) ? lineAppLink('/report', 'ดูรายงานฉบับเต็ม') : lineAppLink('/dashboard', 'ดูภาพรวมในแอป'),
  });
}

function buildThisMonthSummaryMessage(snapshot: DataSnapshot): LineMessage {
  return buildMonthlySummaryMessage(snapshot.thisMonth);
}

export function buildWipJobsMessage(snapshot: Pick<DataSnapshot, 'wip'>): LineMessage {
  return lineCard({
    title: 'กำลังดำเนินงาน', subtitle: 'งานที่ยังอยู่ระหว่างดำเนินการ', character: 'working',
    metric: { label: 'งานระหว่างดำเนินการ', value: `${snapshot.wip.length} งาน` },
    body: snapshot.wip.length ? snapshot.wip.slice(0, MAX_LINE_ITEMS).map(j => lineJobItem({ ...listPicture(j), name: j.name, client: j.client, amount: formatCurrency(j.value) }))
      : [{ type: 'text', text: 'ไม่มีงานระหว่างดำเนินการในขณะนี้', size: 'sm', color: C.muted, wrap: true, margin: 'lg' }],
    note: snapshot.wip.length > MAX_LINE_ITEMS ? `แสดง ${MAX_LINE_ITEMS} จาก ${snapshot.wip.length} งาน · ดูรายการที่เหลือในแอป` : undefined,
    footer: lineAppLink('/jobs', 'ดูงานทั้งหมด'), altText: `กำลังดำเนินงาน ${snapshot.wip.length} งาน`,
  });
}

export function buildThisMonthJobsMessage(snapshot: Pick<DataSnapshot, 'thisMonth' | 'thisMonthJobs'>): LineMessage {
  const s = snapshot.thisMonth;
  const monthLabel = formatMonthKey(s.monthKey);
  const wip = snapshot.thisMonthJobs.filter(j => j.isPosted === false);
  const invoiced = snapshot.thisMonthJobs.filter(j => j.isPosted !== false);
  const unpaid = invoiced.filter(j => j.isUnpaid);
  const paid = invoiced.filter(j => !j.isUnpaid);
  const unpaidSum = Math.max(0, s.income - s.received);
  const body: any[] = [];
  let remaining = MAX_LINE_ITEMS;
  for (const group of [{ label: 'รอรับเงิน', jobs: unpaid, pending: true }, { label: 'รับเงินครบแล้ว', jobs: paid, pending: false }, { label: 'กำลังดำเนินงาน', jobs: wip, pending: false }]) {
    if (!group.jobs.length) continue;
    const shown = group.jobs.slice(0, remaining);
    if (shown.length) body.push(lineSection(`${group.label} · ${group.jobs.length} งาน`));
    body.push(...shown.map(j => lineJobItem({ ...listPicture(j), name: j.name, client: j.client, amount: formatCurrency(group.pending ? j.pending : j.value) })));
    remaining -= shown.length;
  }
  if (!snapshot.thisMonthJobs.length) body.push({ type: 'text', text: 'เดือนนี้ยังไม่มีงาน', size: 'sm', color: C.muted, margin: 'lg' });
  if (unpaidSum > 0) body.push(lineDivider(), lineValueRow('ยอดรอรับเดือนนี้', formatCurrency(unpaidSum)));
  return lineCard({
    title: 'งานเดือนนี้', subtitle: monthLabel, character: 'report',
    metric: { label: 'มูลค่างานเดือนนี้', value: formatCurrency(s.income), note: `${snapshot.thisMonthJobs.length} งาน · รอรับ ${unpaid.length} · รับครบ ${paid.length} · ดำเนินงาน ${wip.length}` },
    body, note: snapshot.thisMonthJobs.length > MAX_LINE_ITEMS ? `แสดง ${MAX_LINE_ITEMS} จาก ${snapshot.thisMonthJobs.length} งาน · ดูรายการที่เหลือในแอป` : undefined,
    footer: lineAppLink('/jobs', 'ดูงานทั้งหมด'),
    altText: `งานเดือนนี้ (${monthLabel}) ${snapshot.thisMonthJobs.length} งาน · รอรับ ${formatCurrency(unpaidSum)}`,
  });
}

/** เป้าหมาย in LINE (goals open to every plan, 2026-12-07): every goal with its bar, ฿0 (no AI). */
export function buildGoalsMessage(snapshot: Pick<DataSnapshot, 'goals'>): LineMessage {
  const goals = snapshot.goals.filter(goal => goal && goal.name);
  const saved = goals.reduce((sum, goal) => sum + (Number(goal.current) || 0), 0);
  const target = goals.reduce((sum, goal) => sum + (Number(goal.target) || 0), 0);
  const body: any[] = goals.length ? goals.slice(0, MAX_LINE_ITEMS).map((goal, at) => {
    const pct = goalPercent(goal.current, goal.target);
    const left = Math.max(0, (Number(goal.target) || 0) - (Number(goal.current) || 0));
    return { type: 'box', layout: 'vertical', spacing: 'xs', margin: at ? 'lg' : 'md', contents: [
      { type: 'box', layout: 'horizontal', contents: [
        { type: 'text', text: goal.name.slice(0, 60), size: 'sm', weight: 'bold', color: C.text, flex: 1, wrap: true },
        { type: 'text', text: `${pct}%`, size: 'sm', weight: 'bold', color: pct >= 100 ? C.positive : C.accent, flex: 0 },
      ] },
      lineProgressBar(pct, 'sm'),
      { type: 'text', text: `${formatCurrency(goal.current || 0)} จาก ${formatCurrency(goal.target || 0)}${pct >= 100 ? ' · ถึงเป้าแล้ว' : ` · อีก ${formatCurrency(left)}`}`, size: 'xs', color: C.muted, wrap: true },
    ] };
  }) : [{ type: 'text', text: 'ยังไม่มีเป้าหมาย พิมพ์บอกเลขาได้เลย เช่น “ตั้งเป้าเก็บเงิน 10,000 บาท ซื้อกล้อง”', size: 'sm', color: C.muted, wrap: true, margin: 'lg' }];
  return lineCard({
    title: 'เป้าหมาย', subtitle: goals.length ? `${goals.length} เป้าหมาย` : 'ยังไม่มีเป้าหมาย', character: 'saving',
    metric: goals.length ? { label: 'เก็บแล้วทั้งหมด', value: formatCurrency(saved), note: `จากเป้ารวม ${formatCurrency(target)} · ${goalPercent(saved, target)}%` } : undefined,
    body, note: goals.length > MAX_LINE_ITEMS ? `แสดง ${MAX_LINE_ITEMS} จาก ${goals.length} เป้าหมาย · ดูที่เหลือในแอป` : undefined,
    footer: lineAppLink('/split', goals.length ? 'ดูเป้าหมายทั้งหมด' : 'ตั้งเป้าหมายในแอป'),
    altText: goals.length ? `เป้าหมาย ${goals.length} รายการ · เก็บแล้ว ${formatCurrency(saved)} จาก ${formatCurrency(target)}` : 'ยังไม่มีเป้าหมาย',
  });
}

const QUICK_ACTIONS: Record<string, (snapshot: DataSnapshot) => LineMessage> = {
  // เป้าหมาย only while the goals page is open (taken out 2026-12-14; shared/featureAvailability.ts).
  ...(isPhaseOneFeatureAvailable('split', false) ? { เป้าหมาย: buildGoalsMessage, ดูเป้าหมาย: buildGoalsMessage, เป้าหมายออม: buildGoalsMessage, เป้าหมายการเงิน: buildGoalsMessage } : {}),
  รอรับเงิน: buildUnpaidJobsMessage,
  งานค้างจ่าย: buildUnpaidJobsMessage,
  สรุปเดือนนี้: buildThisMonthSummaryMessage,
  งานสต็อก: buildWipJobsMessage,
  กำลังดำเนินการ: buildWipJobsMessage,
  กำลังดำเนินงาน: buildWipJobsMessage,
  งานเดือนนี้: buildThisMonthJobsMessage,
};

// Fallback for anything that isn't a Quick Reply command AND Claude couldn't answer (unconfigured
// or erroring, e.g. quota) -- a greeting, a random question, or anything else. Since there's no
// pending chat flow to get stuck in, this is always a safe, friendly fallback rather than a
// leftover mid-conversation prompt.
// Two short bubbles instead of one long block -- the button list used to be typed out again as
// plain text here too, which was redundant (the real tappable Quick Reply buttons already show
// up below every reply) and made this the longest, most wall-of-text-looking message in the bot.
function buildHelpText(name?: string): string {
  return [
    `สวัสดี${name ? `ครับคุณ${name}` : 'ครับ'}`,
    `บันทึกงานได้โดยพิมพ์ เช่น “${LINE_JOB_EXAMPLES[0]}” แล้วตรวจรายการก่อนยืนยันครับ หากต้องการคุยกับ AI ให้ขึ้นต้นด้วย “ถาม AI”`,
  ].join('\n\n');
}

// Builds a real Job record the same way JobsTab.tsx's add-job form does (WHT is not captured
// via chat, so it's left at 0 -- editable in-app afterward same as any other field).
export function buildJobFromDraft(draft: JobDraft): JobRow & { id: string; client: string; note: string; postDate: string; isPosted: boolean } {
  const today = bangkokDay();
  const valueNum = draft.value || 0;
  // Same formula as the app's job form (JobFormDrawer.tsx): whtAmount deducted from value first, then "received" for a
  // fully-paid job is the NET amount after tax, matching what actually lands in the bank -- not the gross contract value.
  const whtRate = draft.whtRate || 0;
  const whtAmount = whtAmountFor(valueNum, whtRate);
  const netReceivable = roundMoney(valueNum - whtAmount);
  const payment = draft.paymentStatus === 'paid' ? 'paid' : draft.paymentStatus === 'partial' ? 'partial'
    : draft.paymentStatus === 'installment' && (draft.installmentCount || 0) >= 2 ? 'installment' : 'pending';
  // Delivered today unless the chat said กำลังทำ; work in progress is delivered on its planned day (none: not set yet).
  const isPosted = draft.workStatus !== 'wip';
  // Money in that is not work (a gift, interest) is dated the day it came, not today.
  const deliveredOn = isPosted ? (draft.type === OTHER_INCOME_TYPE && draft.paidDate) || today : draft.deliveryDate || '';
  // Instalments as the app's planner splits them: the net in equal parts (the last takes the cents left), the first due on
  // the day said and each next one a month later; the first paid today when the chat said so.
  const count = payment === 'installment' ? draft.installmentCount! : 0;
  const installments: NonNullable<JobRow['installments']> = Array.from({ length: count }, (_value: unknown, index: number) => {
    const each = Math.floor((netReceivable / count) * 100) / 100;
    const amount = index === count - 1 ? roundMoney(netReceivable - each * (count - 1)) : each;
    const first = draft.installmentFirstPaid ? today : draft.installmentFirstDue || null;
    const paid = index === 0 && !!draft.installmentFirstPaid;
    return { id: `installment-${randomUUID()}`, label: `งวดที่ ${index + 1}`, amount,
      dueDate: first ? addMonthsTo(first, index) : null, paidAt: paid ? today : null, status: paid ? 'paid' as const : 'pending' as const };
  });
  const received = payment === 'paid' ? netReceivable : payment === 'partial' ? (draft.receivedAmount || 0)
    : roundMoney(installments.filter(row => row.status === 'paid').reduce((sum, row) => sum + row.amount, 0));
  const pending = Math.max(0, roundMoney(netReceivable - received));
  // A due day said in the chat is kept as it is; its term is the days from delivery, as the form saves a picked day.
  const pickedDue = (payment === 'pending' || payment === 'partial') && draft.dueDate ? draft.dueDate : null;
  const creditTerm = pickedDue && deliveredOn ? Math.max(0, Math.round((Date.parse(pickedDue) - Date.parse(deliveredOn)) / 86_400_000)) : draft.creditTerm ?? 0;
  const payDate = payment === 'installment' ? installments.filter(row => row.status !== 'paid' && row.dueDate).map(row => row.dueDate!).sort()[0] ?? null
    : payment === 'paid' ? draft.paidDate || today
    : pickedDue || calculatePayDate(deliveredOn, creditTerm, false);
  const status = payment === 'paid' ? 'done' : payment;
  return {
    id: randomUUID(),
    name: draft.name || 'งานใหม่จาก LINE',
    type: draft.type || 'ยังไม่ระบุ',
    client: draft.client || '',
    value: valueNum,
    received,
    pending,
    status,
    creditTerm,
    whtRate,
    whtAmount,
    postDate: deliveredOn,
    isPosted,
    payDate,
    paymentStatus: payment === 'paid' || (netReceivable > 0 && received >= netReceivable) ? 'paid' : received > 0 ? 'partial' : 'unpaid',
    ...(installments.length ? { installments } : {}),
    ...(payment === 'partial' && received > 0 ? { depositDate: today, depositAmount: received } : {}),
    note: draft.note || '',
  };
}

/** Today in Bangkok, YYYY-MM-DD. */
export function bangkokDay(now = Date.now()): string {
  return new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
}
function addMonthsTo(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

// A job or an expense typed in LINE goes into the connected sheet right after the reply (services/afterReply.ts; owner,
// 2026-12-17: it reached the sheet only once the app was opened). Outside a LINE reply (the LINE form) nothing is queued.
function sheetAfterReply(userId: string, kind: 'job' | 'expense', record: Record<string, unknown>): void {
  const copy = { ...record };
  afterReply(() => writeSavedRecordToSheet(userId, kind, copy));
}

export async function persistJob(user: UserRow, job: ReturnType<typeof buildJobFromDraft>): Promise<boolean> {
  try {
    if (user.operationId) job.id = createHash('sha256').update(`job:${user.user_id}:${user.operationId}`).digest('hex');
    // Its picture is given once, here, and stays with it (shared/jobPicture.ts).
    (job as { photo?: string }).photo = photoFor((user.jobs ?? []) as unknown as Pictured[], job as unknown as Pictured);
    validateChanges([{table:'cashflow_jobs',id:job.id,op:'set',version:null,data:job}]);
    const saved = await insertRecord('cashflow_jobs',user.user_id,job,!!user.operationId);
    user.lastWriteWasDuplicate = !saved.inserted;
    for (const key of Object.keys(job)) if (!Object.hasOwn(saved.record,key)) delete (job as any)[key];
    Object.assign(job,saved.record);
    if (saved.inserted) sheetAfterReply(user.user_id, 'job', job as unknown as Record<string, unknown>);
    return true;
  } catch { console.error('persistJob: insert failed'); return false; }
}

// Persist a draft before offering confirmation. Resolving a draft marks its identity
// instead of deleting the shared slot, which may already hold a newer concurrent draft.
// Every notif_settings writer here mutates `user.notif_settings` locally right after a successful
// write (instead of only writing to the DB) -- a single request can touch more than one of these
// keys in a row (e.g. a message that both introduces a name AND leaves a job draft incomplete),
// and each writer merges onto `user.notif_settings` as its base. Without updating that local
// object in between, a later writer in the same request would merge onto the original stale
// snapshot and silently drop whatever an earlier writer in this same request just saved.
async function saveJobDraft(user: UserRow, draft: JobDraft, fresh = false): Promise<void> {
  const previous = user.notif_settings?.pendingJobDraft;
  const stored = { draft, createdAt: new Date().toISOString(), operationKey: '' };
  stored.operationKey = !fresh && previous && isActiveLineDraft('job', previous, user.notif_settings || {})
    ? previous.operationKey || lineDraftKey('job', previous) : lineDraftKey('job', stored);
  const notif_settings = { ...(user.notif_settings || {}), pendingJobDraft: stored };
  await patchPrivate(user.user_id, { pendingJobDraft: notif_settings.pendingJobDraft });
  user.notif_settings = notif_settings;
}

export async function clearJobDraft(user: UserRow): Promise<void> {
  if (!user.notif_settings?.pendingJobDraft) return;
  const resolution = lineDraftResolution('job', user.notif_settings.pendingJobDraft, user.notif_settings);
  await patchPrivate(user.user_id, resolution.patch, resolution.remove);
  const next: NotifSettingsRow = { ...user.notif_settings, ...resolution.patch };
  for (const key of resolution.remove) delete next[key];
  user.notif_settings = next;
}

// Same shape as saveJobDraft/clearJobDraft, for an in-progress "add expense" that's missing a
// name or amount. Without this, a follow-up like "ชื่อรายการ คือ ตัดต่ออาร์คต" had nothing
// structured to complete -- it relied entirely on the model re-deriving the amount from chat
// history text, and worse, a *stale* pendingJobDraft (from an earlier, abandoned job) could hijack
// that short reply via the job-continuation prompt instruction below, misfiling it as a job.
async function saveExpenseDraft(user: UserRow, draft: ExpenseDraft, fresh = false): Promise<void> {
  const previous = user.notif_settings?.pendingExpenseDraft;
  const stored = { draft, createdAt: new Date().toISOString(), operationKey: '' };
  stored.operationKey = !fresh && previous && isActiveLineDraft('expense', previous, user.notif_settings || {})
    ? previous.operationKey || lineDraftKey('expense', previous) : lineDraftKey('expense', stored);
  const notif_settings = { ...(user.notif_settings || {}), pendingExpenseDraft: stored };
  await patchPrivate(user.user_id, { pendingExpenseDraft: notif_settings.pendingExpenseDraft });
  user.notif_settings = notif_settings;
}

export async function clearExpenseDraft(user: UserRow): Promise<void> {
  if (!user.notif_settings?.pendingExpenseDraft) return;
  const resolution = lineDraftResolution('expense', user.notif_settings.pendingExpenseDraft, user.notif_settings);
  await patchPrivate(user.user_id, resolution.patch, resolution.remove);
  const next: NotifSettingsRow = { ...user.notif_settings, ...resolution.patch };
  for (const key of resolution.remove) delete next[key];
  user.notif_settings = next;
}

// Persists the name once extracted from a message -- kept forever (no TTL, unlike the job draft)
// since remembering it is the whole point; a later message with a different name just overwrites it.
async function saveUserName(user: UserRow, name: string): Promise<void> {
  const notif_settings = { ...(user.notif_settings || {}), userName: name };
  await patchPrivate(user.user_id, { userName: name });
  user.notif_settings = notif_settings;
}

// Marks that we've asked for the user's name so the bot only ever asks once, even if they never
// answer -- same "never leave the user stuck or nagged" philosophy as the job draft TTL above.
async function markNameAsked(user: UserRow): Promise<void> {
  const notif_settings = { ...(user.notif_settings || {}), nameAskedAt: new Date().toISOString() };
  await patchPrivate(user.user_id, { nameAskedAt: notif_settings.nameAskedAt });
  user.notif_settings = notif_settings;
}

// Tacks a one-time, friendly ask for the user's name onto an outgoing plain-text reply -- never
// fires if the name is already known or has already been asked for once before, so it's a single
// gentle nudge rather than a recurring nag.
async function appendNameAskIfNeeded(user: UserRow, knowsName: boolean, alreadyAsked: boolean, replyText: string): Promise<string> {
  if (knowsName || alreadyAsked) return replyText;
  await markNameAsked(user);
  return `${replyText}\n\nขอทราบชื่อที่ให้เรียกได้ไหมครับ พิมพ์ชื่อมาได้เลย ครั้งต่อไปจะเรียกตามนั้นครับ`;
}

/** The memory with one more exchange, its oldest beyond CHAT_HISTORY_MAX_TURNS let go. Entries kept before `at` existed
 *  take the time of the last save, the closest known. */
export function withExchange(existing: ChatHistoryEntry[], updatedAt: string | undefined, userText: string, assistantText: string, now = new Date()): ChatHistoryEntry[] {
  const at = now.toISOString();
  return [
    ...existing.map(entry => (entry.at || !updatedAt ? entry : { ...entry, at: updatedAt })),
    { role: 'user' as const, text: userText, at },
    { role: 'assistant' as const, text: assistantText, at },
  ].slice(-CHAT_HISTORY_MAX_TURNS * 2);
}

// Best-effort, same mutate-local-on-success pattern as the other notif_settings writers above --
// trims to the last CHAT_HISTORY_MAX_TURNS turns (a "turn" = one user message + one reply).
export async function saveChatHistory(user: UserRow, userText: string, assistantText: string): Promise<void> {
  const now = new Date();
  const updated = withExchange(user.notif_settings?.chatHistory || [], user.notif_settings?.chatHistoryUpdatedAt, userText, assistantText, now);
  const notif_settings = { ...(user.notif_settings || {}), chatHistory: updated, chatHistoryUpdatedAt: now.toISOString() };
  await patchPrivate(user.user_id, { chatHistory: updated, chatHistoryUpdatedAt: notif_settings.chatHistoryUpdatedAt });
  user.notif_settings = notif_settings;
}

/** Cards cancelled by a tap (in LINE or the app) leave เลขา's LINE memory, the exchange that made them too when nothing else
 *  of it is left (ai/crossChannel.ts withoutCancelledCards). Only this account's own memory. */
export async function forgetCancelledCards(userId: string, state: { chatHistory?: ChatHistoryEntry[] } | undefined, ids: string[]): Promise<ChatHistoryEntry[] | null> {
  const { withoutCancelledCards } = await import('../ai/crossChannel.js');
  const kept = withoutCancelledCards(state?.chatHistory ?? [], ids);
  if (kept) await patchPrivate(userId, { chatHistory: kept });
  return kept;
}

/** One exchange of the app's LINE room in เลขา's LINE memory, so LINE knows what was said in the app (owner, 2026-12-15). */
export async function saveRoomMemory(userId: string, state: { chatHistory?: ChatHistoryEntry[]; chatHistoryUpdatedAt?: string } | undefined, userText: string, assistantText: string): Promise<void> {
  const now = new Date();
  await patchPrivate(userId, { chatHistory: withExchange(state?.chatHistory ?? [], state?.chatHistoryUpdatedAt, userText, assistantText, now), chatHistoryUpdatedAt: now.toISOString() });
}

/** ล้างประวัติ of the LINE room: เลขา's LINE memory goes with the messages (handlers/assistant.ts). */
export async function forgetRoomMemory(userId: string): Promise<void> {
  await patchPrivate(userId, {}, ['chatHistory', 'chatHistoryUpdatedAt']);
}

const bangkokTime = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** "14 ธ.ค. 10:30": when an older turn of the LINE room was said. */
export const saidWhen = (at: number) => bangkokTime.format(new Date(at)).replace(/\s+/g, ' ');

/**
 * เลขา's memory of the LINE room as the model reads it: every kept exchange, however long ago (the gateway keeps as many as
 * the app's chat does). A user turn older than MEMORY_FRESH_MS starts with when it was said, and every turn carries `at`.
 */
export function lineMemoryTurns(state: { chatHistory?: ChatHistoryEntry[]; chatHistoryUpdatedAt?: string } | undefined, now = Date.now()): ChatTurn[] {
  const lastSaved = state?.chatHistoryUpdatedAt ? Date.parse(state.chatHistoryUpdatedAt) : NaN;
  return (state?.chatHistory ?? []).map(entry => {
    const said = entry.at ? Date.parse(entry.at) : lastSaved;
    const at = Number.isFinite(said) ? said : undefined;
    const old = at !== undefined && now - at >= MEMORY_FRESH_MS;
    const text = String(entry.text || '');
    return { role: entry.role, text: old && entry.role === 'user' ? `[คุยไว้เมื่อ ${saidWhen(at)}] ${text}` : text, ...(at !== undefined ? { at } : {}) };
  });
}

// Shared tail for every conversational (plain-text) reply: appends the one-time name ask if due,
// records this exchange into short-term chat history for the next follow-up to reference, then
// splits into LINE bubbles.
async function finishConversationalReply(
  user: UserRow,
  userText: string,
  knowsName: boolean,
  alreadyAskedName: boolean,
  replyText: string
): Promise<LineMessage[]> {
  const finalText = await appendNameAskIfNeeded(user, knowsName, alreadyAskedName, replyText);
  await saveChatHistory(user, userText, finalText);
  return textBubbles(finalText);
}

// A plain heading keeps decorative icons and duplicate timestamps out of the report.
function buildTypeBadge(_icon: string, label: string, _color: string) {
  return { type: 'text', text: label, size: 'md', weight: 'bold', color: C.text, wrap: true };
}

function buildStatementRow(label: string, value: string, opts?: { size?: string; color?: string; bold?: boolean }) {
  return lineValueRow(label, value, opts);
}

// Minimal shape buildJobSavedMessage actually needs -- looser than buildJobFromDraft's return
// type so api/notify.ts can hand it a plain Job object straight from the web app (src/types.ts's
// Job satisfies this structurally) without going through the draft/chat flow.
export interface JobCardData {
  id: string;
  name: string;
  client: string;
  value: number;
  received?: number;
  pending?: number;
  status?: string;
  whtRate?: number;
  whtAmount?: number;
  isPosted?: boolean; // false = "สต็อกเตรียมผลิต" (WIP), same flag as JobsTab.tsx's formIsPosted
  payDate?: string | null;
  creditTerm?: number;
  postDate?: string | null; // delivered on, or to be
  workStage?: string | null;
  type?: string;
  installments?: Array<{ amount: number; status: string; dueDate: string | null }>;
}

/** "23 ม.ค. 2570 (เครดิต 30 วัน)", the days after delivery while it is still being worked on, or that nobody has said a day. */
function payDayWords(job: Pick<JobCardData, 'payDate' | 'creditTerm' | 'isPosted'>, today: string): string {
  const term = job.creditTerm || 0;
  if (job.payDate) return `${thaiDayText(job.payDate, today)}${term > 0 ? ` (เครดิต ${term} วัน)` : ''}`;
  return term > 0 && job.isPosted === false ? `${term} วันหลังส่งงาน` : 'ยังไม่กำหนด';
}

// Squirrel-branded Flex "receipt" card shown right after a job is saved -- styled like a bank
// transfer notification (big amount up top, clean label/value rows below) since that's the
// clearest, most familiar shape for this kind of confirmation. Falls back to a plain-text
// summary. monthNet, when given, adds
// a running "คงเหลือเดือนนี้" line -- receivedAfterVariableExpense from computeMonthlySummary
// (received minus already-logged variable expenses, not netFlow), matching the Dashboard's
// "คงเหลือหลังหักรายจ่าย" figure. Computed by the caller so this stays a pure display function.
/** `cover`: the job's photograph on the board (jobPictureOf), for work not paid yet. `settings`: the account's, for its statuses. */
export function buildJobSavedMessage(job: JobCardData, monthNet?: number, cover?: BoardCoverId | null, settings?: UserRow['settings'], today = bangkokDay()): LineMessage {
  const isWip = job.isPosted === false;
  const isDone = job.status === 'done';
  // Instalments (owner, 2026-11-14: "รับเป็นงวด"): how many, how many paid, and the next due day, never "มัดจำ".
  const rows = job.status === 'installment' ? job.installments ?? [] : [];
  const paidRows = rows.filter(row => row.status === 'paid').length;
  const isPartial = job.status === 'partial' || (job.status === 'installment' && (job.received || 0) > 0);
  const isPaidSome = isDone || isPartial;
  // Four distinct moments, four distinct badges: WIP (indigo), posted with nothing received yet
  // (teal "ดีลงาน"), a deposit landed but the job isn't fully paid (amber "ได้รับมัดจำ" -- kept
  // separate from full payment per direct feedback: a deposit shouldn't read as "รับเงินแล้ว" the
  // same way a completed payment does), and fully paid (green "รับเงินแล้ว"). Before this, "done"
  // and "partial" shared the same green badge and headline, so a card for a job that had only
  // gotten a deposit looked identical to one that was fully settled.
  const headerLabel = isWip ? 'งานใหม่' : isDone ? 'รับเงิน' : isPartial ? (rows.length ? 'รับงวดแรก' : 'รับมัดจำ') : 'มูลค่าดีล';
  const headerColor = isWip ? C.text : isDone ? C.positive : isPartial ? C.warning : C.text;
  // job.value is the full contract value, not what's actually landed -- for a partial payment
  // that's just the deposit, so show job.received (falling back to value if a caller doesn't send
  // it) instead of implying the whole contract amount arrived.
  const displayAmount = isPaidSome ? (job.received ?? job.value) : job.value;

  // A saved job in the look of the card of many records (owner, 2026-12-22: "การ์ดในการเพิ่มงานกูอยากให้มันดูมีสีสันมากกว่านี้หน่อย",
  // services/lineSavedCard.ts): money that came in has the money-in head, new work the work head; the amount large, the job by
  // name and client, what was saved under it, and the month's balance.
  const money = !isWip && isPaidSome && displayAmount > 0;
  // Work still to do is told by its price; what came in of it is on the การรับเงิน line (a deposit once stood there as มูลค่างาน).
  const shown = money ? displayAmount : job.value;
  // The job itself, to add what was not said (the old "เพิ่มรายละเอียด" tap, owner 2026-12-03: "บอกเพิ่มก็ได้").
  const open = job.id ? lineAppLink(`/jobs?job=${encodeURIComponent(job.id)}`, 'แก้ไขงาน') : lineAppLink('/jobs', 'เปิดในแอป');
  return lineSavedCard({
    kind: money ? 'income' : 'job', cover: money ? null : cover ?? null,
    altText: isWip ? `เพิ่มงาน \"${job.name}\" เป็นกำลังดำเนินการแล้วครับ` : `บันทึกงาน \"${job.name}\" สำเร็จแล้วครับ`,
    tag: { text: money ? (isDone ? 'รับเงินแล้ว' : rows.length ? 'รับงวดแรก' : 'รับมัดจำ') : 'งานใหม่' },
    amount: `${money ? '+' : ''}${formatCurrency(shown)}`, name: job.name,
    under: { text: job.client || 'ไม่มีชื่อลูกค้า', muted: !job.client },
    facts: [
      // As in the computer's table (owner, 2026-12-24); money that is not work has no status and no delivery.
      ...(job.type === OTHER_INCOME_TYPE ? [] : savedJobNow(jobNow(job as Parameters<typeof jobNow>[0], settings, today))),
      ...(rows.length ? [{ label: 'แบ่งงวด', value: `รับแล้ว ${paidRows} จาก ${rows.length} งวด` }] : []),
      ...(money && displayAmount !== job.value ? [{ label: 'มูลค่างาน', value: formatCurrency(job.value) }] : []),
      ...(job.whtRate ? [{ label: `หัก ณ ที่จ่าย ${job.whtRate}%`, value: `-${formatCurrency(job.whtAmount || 0)}` }] : []),
      // When the money comes (owner, 2026-12-24: "ก็ควรที่จะแจ้งด้วยว่าเงินจะได้วันที่เท่าไร"), beside the amount on a photograph.
      ...(!rows.length && !isDone && (job.pending || 0) > 0 ? [{ label: 'วันรับเงิน', value: payDayWords(job, today), day: !money }] : []),
      ...(rows.length && job.payDate ? [{ label: 'งวดถัดไป', value: thaiDayText(job.payDate, bangkokDay()) }] : []),
      ...(money && (job.pending || 0) > 0 ? [{ label: 'ค้างรับ', value: formatCurrency(job.pending || 0) }] : []),
    ],
    extra: money && monthNet != null ? [{ label: 'คงเหลือเดือนนี้', value: formatCurrency(Math.max(0, monthNet)), color: C.positive }] : undefined,
    buttons: open ? [{ label: open.label, action: { type: 'uri', uri: open.uri }, primary: true }] : [],
  });
}

// Builds a real Expense record the same way ExpenseRecordView.tsx's add-expense form does.
export function buildExpenseFromDraft(draft: ExpenseDraft): Expense {
  const today = (() => {
    const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
  })();

  return {
    id: randomUUID(),
    name: draft.name || 'รายจ่ายจาก LINE',
    category: draft.category || 'อื่นๆ',
    amount: draft.amount || 0,
    date: draft.date && /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date : today,
    note: draft.note || '',
  };
}

export async function persistExpense(user: UserRow, expense: Expense): Promise<boolean> {
  try {
    if (user.operationId) expense.id = createHash('sha256').update(`expense:${user.user_id}:${user.operationId}`).digest('hex');
    validateChanges([{table:'cashflow_expenses',id:expense.id,op:'set',version:null,data:expense}]);
    const saved = await insertRecord('cashflow_expenses',user.user_id,expense,!!user.operationId);
    user.lastWriteWasDuplicate = !saved.inserted;
    for (const key of Object.keys(expense)) if (!Object.hasOwn(saved.record,key)) delete (expense as any)[key];
    Object.assign(expense,saved.record);
    if (saved.inserted) sheetAfterReply(user.user_id, 'expense', expense as unknown as Record<string, unknown>);
    return true;
  } catch { console.error('persistExpense: insert failed'); return false; }
}

// "คงเหลือเดือนนี้" for the job/expense-saved cards, computed server-side (LINE chat-add and the
// LIFF form both persist straight to Supabase with no client-side app state to read it from).
// extraJob/extraExpense is the record that was JUST persisted -- user.jobs/user.expenses here is
// the snapshot fetched before that write, so it has to be prepended, same as the client's own
// monthNetSafe([newRecord]) pattern in App.tsx.
export function computeMonthNetForUser(user: UserRow, extraJob?: JobRow, extraExpense?: ExpenseRow): number | undefined {
  try {
    const jobs = extraJob ? [extraJob, ...(user.jobs || []).filter(j=>j.id!==extraJob.id)] : (user.jobs || []);
    const expenses = extraExpense ? [extraExpense, ...(user.expenses || []).filter(e=>(e as any).id!==(extraExpense as any).id)] : (user.expenses || []);
    return computeMonthlySummary(jobs, expenses, user.goals || [], user.settings || {}, currentMonthKey()).receivedAfterVariableExpense;
  } catch (err) {
    console.error('computeMonthNetForUser error:', err);
    return undefined;
  }
}

// Same squirrel-branded Flex "receipt" style as the job-saved card, but in the app's rust/clay
// accent (--pink-acc in src/index.css) instead of acorn orange, so income vs expense reads apart
// at a glance. No specific-record deep link yet (only jobs support ?job=<id> in App.tsx), so the
// card confirms the saved expense without adding a navigation button.
export function buildExpenseSavedMessage(expense: Expense, monthNet?: number): LineMessage {
  // The same card as a saved income (owner, 2026-12-12: "มันต้องขึ้นการ์ดแบบเดียวกันกับรายรับ"), in the look of the card of many
  // records (owner, 2026-12-22: "ถ้ารายจ่าย 1 รายการก็ไม่ค่อยมีสีสัน", services/lineSavedCard.ts): the expense head, the category
  // beside its pill, what was paid large in red, the expense by name, its day and account, the month's balance, then
  // ดูใบรับรองแทนใบเสร็จ and แก้ไข opening it in the app.
  const extra = expense as Expense & { account?: string };
  const edit = expense.id ? lineAppLink(`/incomeExpense?expense=${encodeURIComponent(expense.id)}`, 'แก้ไข') : lineAppLink('/incomeExpense', 'แก้ไข');
  const receipt = lineReceiptLink(expense.id);
  return lineSavedCard({
    kind: 'expense', altText: `บันทึกรายจ่าย "${expense.name}" ${formatCurrency(expense.amount)} แล้ว`,
    label: expense.category || null,
    amount: `−${formatCurrency(expense.amount)}`, name: expense.name,
    facts: [
      { label: 'วันที่จ่าย', value: expense.date ? fullThaiDate(expense.date) : '' },
      { label: 'จ่ายจากบัญชี', value: extra.account ?? '' },
      { label: 'หมายเหตุ', value: expense.note ?? '' },
    ],
    extra: monthNet != null ? [{ label: 'คงเหลือเดือนนี้', value: formatCurrency(Math.max(0, monthNet)), color: C.positive }] : undefined,
    buttons: [
      ...(receipt ? [{ label: receipt.label, action: { type: 'uri', uri: receipt.uri } }] : []),
      ...(edit ? [{ label: edit.label, action: { type: 'uri', uri: edit.uri }, primary: true }] : []),
    ],
  });
}

// LINE can't delete/unsend a message the bot already pushed -- there's no such API. This sends
// a follow-up "ยกเลิกแล้ว" card instead, so the chat at least shows the job was voided rather
// than leaving the original "บันทึกงานสำเร็จ" card looking like it's still active.
export function buildJobDeletedMessage(job: { name: string; client?: string; value: number; isPosted?: boolean }, monthNet?: number): LineMessage {
  const isWip = job.isPosted === false;
  // A slim grey slip (design B); no "เปิดแอป" button: the job is gone, there is nothing left in the app to open.
  return lineDoneCard({
    kind: 'cancelled', status: 'ยกเลิกงานแล้ว', altText: `ยกเลิกงาน "${job.name}" แล้วครับ`,
    rows: [{ name: job.client ? `${job.name} · ${job.client}` : job.name, lines: [`มูลค่า ${formatCurrency(job.value)}`] }],
    extra: !isWip && monthNet != null ? [{ label: 'คงเหลือเดือนนี้', value: formatCurrency(Math.max(0, monthNet)), color: C.positive }] : undefined,
  });
}

// Sent when a job is edited through JobsTab's edit form without that edit also being a full
// payment completion (that case already gets the "รับเงิน" card via buildJobSavedMessage, reused
// so a payment landing on an existing project reads the same as one landing on a brand-new job).
// Distinguishing "edited" from narrower internal onEditJob calls (marking a follow-up, bumping
// isPosted alone, a partial-deposit button) is the caller's job -- see App.tsx's handleEditJob,
// which only reaches this path when the payload looks like a real edit-form save.
export function buildJobEditedMessage(job: JobCardData, monthNet?: number): LineMessage {
  const isWip = job.isPosted === false;
  const statusLabel = isWip ? 'กำลังดำเนินการ' : job.status === 'done' ? 'จ่ายครบแล้ว' : job.status === 'installment' ? 'แบ่งชำระเป็นงวด' : job.status === 'partial' ? 'ได้รับมัดจำแล้ว' : 'ยังไม่ได้รับเงิน';
  const bodyContents = [
    buildTypeBadge('pencil', 'แก้ไขงาน', C.text),
    buildStatementRow('แก้ไขงาน', formatCurrency(job.value), { size: 'xl', color: C.text }),
    { type: 'separator', margin: 'md', color: C.border },
    buildStatementRow('ชื่องาน', job.name, { bold: false }),
    ...(job.client ? [buildStatementRow('ลูกค้า', job.client, { bold: false })] : []),
    buildStatementRow('สถานะ', statusLabel, { bold: false }),
    ...(!isWip && (job.pending || 0) > 0 ? [buildStatementRow('ยอดค้างรับ', formatCurrency(job.pending || 0), { bold: false, color: C.warning })] : []),
    ...(!isWip && monthNet != null ? [{ type: 'separator', margin: 'md', color: C.border }, buildStatementRow('คงเหลือเดือนนี้', formatCurrency(Math.max(0, monthNet)), { color: C.positive })] : []),
  ];
  return buildReceiptCard(bodyContents, `แก้ไขงาน "${job.name}" แล้วครับ`, 'working');
}

// Same idea as buildJobDeletedMessage, for a deleted variable expense.
export function buildExpenseDeletedMessage(expense: { name: string; category?: string; amount: number }, monthNet?: number): LineMessage {
  const bodyContents = [
    buildTypeBadge('trash', 'ลบรายจ่าย', C.muted),
    buildStatementRow('ลบรายจ่าย', formatCurrency(expense.amount), { size: 'xl', color: C.muted }),
    { type: 'separator', margin: 'md', color: C.border },
    buildStatementRow('รายการ', expense.name, { bold: false }),
    ...(expense.category ? [buildStatementRow('หมวด', expense.category, { bold: false })] : []),
    ...(monthNet != null ? [{ type: 'separator', margin: 'md', color: C.border }, buildStatementRow('คงเหลือเดือนนี้', formatCurrency(Math.max(0, monthNet)), { color: C.positive })] : []),
  ];
  return buildReceiptCard(bodyContents, `ลบรายจ่าย "${expense.name}" แล้วครับ`, 'cancelled');
}

export function buildGoalCreatedMessage(goal: { name: string; target: number; deadline?: string }): LineMessage {
  // Purple, not the job-edited card's blue -- goal creation gets its own color so the two never
  // read as the same type of event at a glance.
  const bodyContents = [
    buildTypeBadge('target', 'เป้าหมายใหม่', C.text),
    buildStatementRow('เป้าหมายใหม่', goal.name, { size: 'xl', color: C.text }),
    { type: 'separator', margin: 'md', color: C.border },
    buildStatementRow('ยอดเป้าหมาย', formatCurrency(goal.target), { bold: false }),
    ...(goal.deadline ? [buildStatementRow('กำหนดเสร็จ', goal.deadline, { bold: false })] : []),
  ];
  return buildReceiptCard(bodyContents, `สร้างเป้าหมายใหม่ "${goal.name}" แล้วครับ`, 'saving');
}

// Covers both deposit (ฝากเงินเพิ่ม) and withdraw (ดึงเงินออก) -- same card shape, colored and
// signed differently, so it's always obvious at a glance which direction the money moved and
// which goal it was into/out of.
export function buildGoalTransactionMessage(
  goal: { name: string; target: number; current: number },
  tx: { type: 'deposit' | 'withdraw'; amount: number; reason: string }
): LineMessage {
  const isDeposit = tx.type === 'deposit';
  const headerLabel = isDeposit ? 'ฝากเข้าเป้าหมาย' : 'ถอนจากเป้าหมาย';
  const headerColor = isDeposit ? C.positive : C.negative;
  const bodyContents = [
    isDeposit ? buildTypeBadge('acorn', headerLabel, headerColor) : buildTypeBadge('outbox', headerLabel, headerColor),
    buildStatementRow(headerLabel, `${isDeposit ? '+' : '-'}${formatCurrency(tx.amount)}`, { size: 'xl', color: headerColor }),
    { type: 'separator', margin: 'md', color: C.border },
    buildStatementRow('เป้าหมาย', goal.name, { bold: false }),
    ...(tx.reason ? [buildStatementRow('เหตุผล', tx.reason, { bold: false })] : []),
    buildStatementRow('ยอดสะสมล่าสุด', `${formatCurrency(goal.current)} / ${formatCurrency(goal.target)}`, { bold: false }),
  ];
  return buildReceiptCard(bodyContents, `${headerLabel} "${goal.name}" ${formatCurrency(tx.amount)} แล้วครับ`, isDeposit ? 'saving' : 'withdraw');
}

// Sent when a goal deposit/withdraw history entry is deleted (the trash icon on each row in the
// goal detail modal) -- same "cancelled" framing as buildJobDeletedMessage/buildExpenseDeletedMessage,
// since LINE has no API to delete/unsend a message the bot already sent for the original transaction.
export function buildGoalTransactionDeletedMessage(
  goal: { name: string; target: number; current: number },
  tx: { type: 'deposit' | 'withdraw'; amount: number; reason?: string }
): LineMessage {
  const wasDeposit = tx.type === 'deposit';
  const bodyContents = [
    buildTypeBadge('trash', 'ลบรายการ', C.muted),
    buildStatementRow('ลบรายการ', formatCurrency(tx.amount), { size: 'xl', color: C.muted }),
    { type: 'separator', margin: 'md', color: C.border },
    buildStatementRow('เป้าหมาย', goal.name, { bold: false }),
    buildStatementRow('ประเภทที่ลบ', wasDeposit ? 'ฝากเข้า' : 'ดึงเงินออก', { bold: false }),
    ...(tx.reason ? [buildStatementRow('เหตุผลเดิม', tx.reason, { bold: false })] : []),
    buildStatementRow('ยอดสะสมล่าสุด', `${formatCurrency(goal.current)} / ${formatCurrency(goal.target)}`, { bold: false }),
  ];
  return buildReceiptCard(bodyContents, `ลบรายการ "${goal.name}" ${formatCurrency(tx.amount)} แล้วครับ`, 'cancelled');
}

export function statusBehavior(statuses: StatusRow[], statusId: string): 'done' | 'partial' | 'pending' {
  return statuses.find((s) => s.id === statusId)?.behavior || 'pending';
}

// Entry point called from api/line-webhook.ts. Returns null when this LINE user isn't linked
// to any app account yet, so the caller can fall back to the link-code flow. Always returns an
// array (LINE's reply API takes one call with up to 5 message bubbles) -- a freeform text reply
// may be split into a few short bubbles by textBubbles, everything else is just one. The Quick
// Reply shortcuts are attached to the last bubble only, so they're always one tap away.
export interface LineAssistantDependencies {
  findUserByLineId: typeof findUserByLineId;
  checkLinkedAccountWriteAccess: typeof checkLinkedAccountWriteAccess;
  isProUser: typeof isProUser;
  saveJobDraft?: typeof saveJobDraft;
  saveExpenseDraft?: typeof saveExpenseDraft;
  /** The business profile a payment QR pays (lineQr.ts). */
  loadQrProfile?: typeof loadQrProfile;
  /** Keeps เลขา's questions still to ask (lineAiQuestions.ts). */
  keepAiQuestions?: (user: UserRow, state: PendingAiQuestions | null) => Promise<void>;
  clearJobDraft?: typeof clearJobDraft;
  clearExpenseDraft?: typeof clearExpenseDraft;
  persistJob?: typeof persistJob;
  /** เลขา's short history (saveChatHistory), for a turn the rules answered. */
  saveHistory?: typeof saveChatHistory;
  persistExpense?: typeof persistExpense;
  /** The light model's short guess of a category no rule knows (tests replace it); null when it cannot tell. */
  guessCategory?: (user: UserRow, name: string) => Promise<string | null>;
  /** Keeps a category of the account's own so the app and LINE offer it from then on (tests replace it). */
  rememberOwnChoice?: typeof rememberOwnChoice;
  /** Sets the category of an expense just saved (ai/lineBridge.ts lineEditSavedExpense); tests replace it. */
  editSavedExpense?: (user: UserRow, expenseId: string, fields: { category: string }) => Promise<unknown | null>;
  /** Whether a card shown earlier still waits (ai/lineBridge.ts lineCardWaiting); tests replace it. */
  cardWaiting?: (user: UserRow, cardId: string) => Promise<boolean>;
  classifyMessage?: typeof classifyMessage;
  listVaultFiles?: typeof listVaultFiles;
  findLineDocuments?: typeof findLineDocuments;
  /** A saved document's client link (documentClientLink.ts); tests replace it. */
  documentLink?: (ownerId: string, request: NonNullable<ReturnType<typeof parseDocumentLinkRequest>>) => Promise<LineMessage[] | null>;
  handleDueAction?: typeof handleDueAction;
  handleDeliverAction?: typeof handleDeliverAction;
  handlePieceAction?: typeof handlePieceAction;
  handleDeliveryTimeText?: (user: UserRow, text: string) => Promise<LineMessage | null>;
  commissionTurn?: (user: UserRow, text: string) => Promise<{ messages: LineMessage[]; text: string } | null>;
  handleWht50Action?: typeof handleWht50Action;
  handleDuePartialText?: typeof handleDuePartialText;
  /** Whether a not-yet-launched area (document vault, 50 ทวิ) is open to this account in LINE; tests replace it. */
  lineAreaOpen?: typeof lineAreaOpen;
  /** เลขากระรอก (ai/lineBridge.ts); tests replace it. null = the real เลขา is not on for this account. */
  assistantAnswer?: (user: UserRow, text: string, history: { role: 'user' | 'assistant'; text: string }[]) => Promise<{ messages: LineMessage[]; text: string; proposalIds?: string[]; unavailable?: 'consent' | 'daily' } | null>;
  assistantCommand?: (user: UserRow, command: { action: 'confirm' | 'cancel'; proposalId: string }) => Promise<LineMessage[]>;
  /** "ส่งงาน … แล้ว": the closest work marked delivered at once (ai/lineDelivered.ts); null when the words are not that. */
  deliveredTurn?: (user: UserRow, text: string) => Promise<{ messages: LineMessage[]; text: string } | null>;
  /** A paste of many records and the answers to its questions (ai/batchTurn.ts); null when the message is neither. */
  entryTurn?: (user: UserRow, text: string, options?: { always?: boolean }) => Promise<{ messages: LineMessage[]; text: string } | null>;
  /** One job typed with the day it is sent, saved with เลขา's tool (ai/lineBridge.ts lineDatedJob). */
  datedJob?: (user: UserRow, text: string) => Promise<{ messages: LineMessage[]; text: string } | null>;
  /** A paste of records the rules stepped away from, for เลขา to read (ai/lineBridge.ts linePastedForAssistant). */
  pastedForAssistant?: (user: UserRow, text: string) => Promise<boolean>;
  /** Drops the rule-made document draft once เลขา has prepared the document itself (tests replace the write). */
  clearDocument?: typeof clearDocumentDraft;
  /** A new quotation or invoice draft card (tests replace the account reads and writes). */
  startDocument?: (user: UserRow, draft: NonNullable<ReturnType<typeof parseLineDocumentCreate>>) => Promise<LineMessage | LineMessage[]>;
  documentCommand?: (user: UserRow, command: { action: 'create' | 'cancel'; key: string }) => Promise<LineMessage | LineMessage[]>;
  updateDocument?: (user: UserRow, stored: StoredDocumentDraft, draft: LineDocumentDraft) => Promise<LineMessage | LineMessage[]>;
}

// Loaded when first needed: the AI modules import this file (buildDataSnapshot), so a static import would be circular.
// A quotation or invoice from LINE: the draft card first, the document only on สร้างเอกสาร (lineDocumentDraft.ts).
const startLineDocument: NonNullable<LineAssistantDependencies['startDocument']> = async (user, draft) => {
  let issuer = null;
  let known = draft;
  // A client the account already has comes with its saved details: nothing to fill in again (fillKnownClient).
  try { const account = await loadDocumentAccount(user.user_id); issuer = account.issuer; known = fillKnownClient(draft, account.clients); }
  catch { console.error('line-document: issuer profile unavailable'); }
  const stored = newDocumentDraft(known);
  await saveDocumentDraft(user, stored);
  return buildDocumentDraftCard(stored, issuer);
};


/** The document draft is the most recent one (a job or expense draft started after it takes the typed details instead). */
function isNewestDraft(createdAt: string, state: NotifSettingsRow | undefined): boolean {
  const at = Date.parse(createdAt);
  return [state?.pendingJobDraft?.createdAt, state?.pendingExpenseDraft?.createdAt].every(other => !other || Date.parse(other) <= at);
}

const updateLineDocument: NonNullable<LineAssistantDependencies['updateDocument']> = async (user, stored, draft) => {
  // The same draft (its buttons and form link keep working), with the detail filled in and its time renewed.
  let issuer = null;
  let known = draft;
  // "ลูกค้า ร้านกาแฟ" typed for a client the account already has: its saved details come with the name.
  try { const account = await loadDocumentAccount(user.user_id); issuer = account.issuer; known = fillKnownClient(draft, account.clients); }
  catch { console.error('line-document: issuer profile unavailable'); }
  const next: StoredDocumentDraft = { ...stored, createdAt: new Date().toISOString(), draft: known };
  await saveDocumentDraft(user, next);
  return buildDocumentDraftCard(next, issuer);
};

const lineDocumentCommand: NonNullable<LineAssistantDependencies['documentCommand']> = async (user, command) => {
  const stored = user.notif_settings?.pendingDocumentDraft;
  if (!isActiveDocumentDraft(stored, command.key)) {
    return { type: 'text', text: 'การ์ดนี้หมดเวลาหรือมีแบบร่างใหม่แล้วครับ พิมพ์ “ทำใบเสนอราคา” หรือ “ออกใบแจ้งหนี้” เพื่อเริ่มใหม่ได้เลย' };
  }
  if (command.action === 'cancel') {
    await clearDocumentDraft(user);
    return lineCard({ title: 'ยกเลิกแบบร่างแล้ว', subtitle: 'เอกสารนี้ไม่ได้ถูกสร้าง', character: 'cancelled', compact: true, altText: 'ยกเลิกแบบร่างเอกสารแล้ว',
      body: [{ type: 'text', text: 'พิมพ์ “ทำใบเสนอราคา” หรือ “ออกใบแจ้งหนี้” เพื่อเริ่มใหม่ได้เลย', size: 'sm', color: C.muted, wrap: true }] });
  }
  const { issuer } = await loadDocumentAccount(user.user_id);
  // Something still missing (the issuer may have been cleared in the app meanwhile): the card again, with the form.
  const missing = documentMissing(stored.draft, issuer);
  if (missing.length) return [{ type: 'text', text: `ยังสร้างไม่ได้ครับ ขาด${missing.join(' และ ')} กด “กรอกข้อมูล” หรือพิมพ์มาได้เลย` }, buildDocumentDraftCard(stored, issuer)];
  const documentId = documentIdFor(stored.id);
  // Saved with its client link: under the card, a line saying which link it is, then the link (owner, 2026-12-09).
  const record = withClientLink(buildLineDocumentRecord(stored.draft, issuer, new Date(), documentId));
  try {
    if (!await saveLineDocument(user.user_id, record)) return { type: 'text', text: 'เอกสารจากแบบร่างนี้สร้างไว้แล้วครับ ดูได้ที่เมนู เอกสาร ในแอป' };
  } catch (error) {
    // The Free plan's monthly documents, or a value the app's checks refuse: the reason, as the app says it.
    if (error instanceof Error && 'status' in error && typeof (error as { status?: unknown }).status === 'number' && (error as { status: number }).status < 500) return { type: 'text', text: error.message };
    throw error;
  }
  try { await clearDocumentDraft(user); } catch { console.error('line-document: saved draft not cleared'); }
  // The page itself comes with the card (owner, 2026-12-08: every document made in LINE arrives as a picture).
  const picture = await documentPictureMessage(user.user_id, documentId, record as unknown as Record<string, unknown>);
  return [buildDocumentCreatedCard(record), ...buildDocumentLinkMessages(record), ...(picture ? [picture] : [])];
};

const lineAssistantAnswer: NonNullable<LineAssistantDependencies['assistantAnswer']> = async (user, text, history) =>
  (await import('../ai/lineBridge.js')).lineAssistantAnswer(user, text, history);
const lineAssistantCommand: NonNullable<LineAssistantDependencies['assistantCommand']> = async (user, command) =>
  (await import('../ai/lineBridge.js')).lineAssistantCommand(user, command);
const lineDeliveredTurn: NonNullable<LineAssistantDependencies['deliveredTurn']> = async (user, text) =>
  (await import('../ai/lineDelivered.js')).lineDeliveredTurn(user, text);
const lineEntryTurn: NonNullable<LineAssistantDependencies['entryTurn']> = async (user, text, options) =>
  (await import('../ai/lineBridge.js')).lineEntryTurn(user, text, options);
const lineDatedJob: NonNullable<LineAssistantDependencies['datedJob']> = async (user, text) =>
  (await import('../ai/lineBridge.js')).lineDatedJob(user, text);
const linePastedForAssistant: NonNullable<LineAssistantDependencies['pastedForAssistant']> = async (user, text) =>
  (await import('../ai/lineBridge.js')).linePastedForAssistant(user, text);
const LINE_AI_COMMAND = /^(ยืนยัน|ยกเลิก)รายการเลขา (p_[0-9a-f-]{36})$/;

const defaultLineAssistantDependencies: LineAssistantDependencies = {
  findUserByLineId,
  checkLinkedAccountWriteAccess,
  isProUser,
};

/**
 * The reads every assistant message starts with, done ahead of time. The webhook starts this at the same
 * moment it claims the event and checks the rate limit, so the three groups wait on the network together
 * instead of one after another (each round trip to the database is ~150-250 ms from a Worker). It only
 * reads; handleAssistantMessage uses the answers exactly where it used to make the same calls, so an
 * unlinked, closed or expired account is still stopped at the same step and a failed lookup still fails
 * closed. Never rejects: each result carries its own outcome.
 */
export interface LinkedContext {
  user: PromiseSettledResult<UserRow | null>;
  access?: PromiseSettledResult<Awaited<ReturnType<typeof checkLinkedAccountWriteAccess>>>;
  pro?: PromiseSettledResult<boolean>;
}

export function prefetchLinkedContext(
  lineUserId: string,
  dependencies: LineAssistantDependencies = defaultLineAssistantDependencies,
): Promise<LinkedContext> {
  return (async () => {
    const [user] = await Promise.allSettled([(async () => dependencies.findUserByLineId(lineUserId))()]);
    if (user.status === 'rejected' || !user.value) return { user };
    const id = user.value.user_id;
    const [access, pro] = await Promise.allSettled([
      (async () => dependencies.checkLinkedAccountWriteAccess(id))(),
      (async () => dependencies.isProUser(id))(),
    ]);
    return { user, access, pro };
  })();
}

const settledValue = <T,>(result: PromiseSettledResult<T>): T => {
  if (result.status === 'rejected') throw result.reason;
  return result.value;
};

/** Keeps เลขา's questions still to ask (null: none left), in the account's private state and in this request's copy. */
async function keepAiQuestions(user: UserRow, state: PendingAiQuestions | null): Promise<void> {
  const rest = { ...(user.notif_settings || {}) };
  if (state) { await patchPrivate(user.user_id, { pendingAiQuestions: state }); rest.pendingAiQuestions = state; }
  else { await patchPrivate(user.user_id, {}, ['pendingAiQuestions']); delete rest.pendingAiQuestions; }
  user.notif_settings = rest;
}

/** What the questions need from the account: today, its jobs (clients and their rates) and the draft's form. */
function questionContext(user: UserRow, editUrl?: string): QuestionContext {
  return { today: bangkokDay(), jobs: (user.jobs || []) as QuestionContext['jobs'], ownCategories: ownCategories(user.settings), ...(editUrl ? { editUrl } : {}) };
}

/** After a quick save: what else can be told, with a tap that opens the record to add it (owner, 2026-12-03). */
function addMoreNote(text: string, path: string): LineMessage {
  const edit = lineAppLink(path, 'เพิ่มรายละเอียด');
  return { type: 'text', text, ...(edit ? { quickReply: { items: [{ type: 'action', action: { type: 'uri', label: edit.label, uri: edit.uri } }] } } : {}) } as LineMessage;
}

/** Saves the job draft, then asks what is still essential, or saves the job at once when nothing essential is missing. */
async function continueJobDraft(user: UserRow, merged: JobDraft, fresh: boolean, dependencies: LineAssistantDependencies, said = ''): Promise<LineMessage | LineMessage[]> {
  const opening = fresh || !merged.asking;
  const draft: JobDraft = prefillJob({ ...merged }, questionContext(user));
  if (draft.name) draft.name = jobNameOf(draft.name);
  const next = essentialJobQuestion(draft);
  if (next) draft.asking = next; else delete draft.asking;
  await (dependencies.saveJobDraft ?? saveJobDraft)(user, draft, fresh);
  const stored = user.notif_settings!.pendingJobDraft!;
  if (!next) {
    // Saved as it was said: no client, no withholding and not paid yet unless the message said so. The work is sent unless it
    // was said not to be (owner, 2026-12-24: "กูไม่ได้บอกว่ายังไม่ส่ง"), so a credit term gives the day the money comes; with
    // neither a term nor a day said the money has no day yet, and nothing is called late before the person sets one.
    user.operationId = lineDraftOperationId('job', stored);
    const job = buildJobFromDraft({ ...draft, paymentStatus: draft.paymentStatus || 'pending',
      ...(!draft.workStatus && draft.deliveryDate && draft.deliveryDate > bangkokDay() ? { workStatus: 'wip' as const } : {}) });
    if (job.paymentStatus !== 'paid' && job.isPosted && !job.installments && draft.creditTerm === undefined && !draft.dueDate) job.payDate = null;
    if (!(await (dependencies.persistJob ?? persistJob)(user, job))) return [{ type: 'text', text: 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้งนะครับ' }, buildLineDraftReview('job', stored)];
    try { await (dependencies.clearJobDraft ?? clearJobDraft)(user); } catch { console.error('line-assistant: saved job draft resolution failed'); }
    // เลขา's short history learns the job just saved, by its id (owner, 2026-12-11, a screenshot: "บันทึกงานอิเวนต์" saved
    // here, then "ตั้งการแจ้งเตือนด้วย…" set the reminder on an older job, and "เตือนงานอิเวนต์สิ" found nothing: this turn
    // never reached the history). The mark is the one a confirmed card leaves (crossChannel.ts savedMark).
    try {
      const named = job.name ? (job.client && job.client !== 'ไม่ระบุ' ? `${job.name} · ${job.client}` : job.name) : null;
      await (dependencies.saveHistory ?? saveChatHistory)(user, said.slice(0, 200), `บันทึกงาน “${job.name || 'งาน'}” แล้วครับ\n${savedMark('เพิ่มงานแล้ว', named, `job_id=${job.id}`)}`.slice(0, 1000));
    } catch { console.error('line-assistant: chat history not saved'); }
    // The card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); its button opens the record to add more.
    return [buildJobSavedMessage(job, computeMonthNetForUser(user, job), jobPictureOf(user, job), user.settings)];
  }
  const question = jobQuestionMessage(next, draft, questionContext(user, lineDraftEditLink('job', stored)), opening);
  // "บันทึกงาน" alone still opens its empty card with the form (owner, 2026-10-30), and the first question under it.
  return fresh && !draft.name && !draft.value ? [buildLineDraftReview('job', stored), question] : question;
}

/** The light model's guess (ai/guessCategory.ts, about USD 0.0002) for an account that agreed to เลขา; null otherwise. */
async function guessLineCategory(user: UserRow, name: string): Promise<string | null> {
  try {
    const [{ aiConfig }, { guessCategory }, { hasConsent }] = await Promise.all([import('../ai/config.js'), import('../ai/guessCategory.js'), import('../repositories/consents.js')]);
    const config = aiConfig();
    if (!config.geminiKey || !(await hasConsent(user.user_id, 'ai'))) return null;
    // The light guess picks a list item over a name of its own: food with friends comes back as food for a client (fitCategory).
    return fitCategory((await guessCategory(config, name, allExpenseCategories(user.settings))).choice, name, user.settings);
  } catch { return null; }
}

async function continueExpenseDraft(user: UserRow, merged: ExpenseDraft, fresh: boolean, dependencies: LineAssistantDependencies, said = ''): Promise<LineMessage | LineMessage[]> {
  const draft: ExpenseDraft = { ...merged };
  // The category an everyday name already says (owner, 2026-11-15: "กะเพรา" is food, not a question); the card shows it.
  if (!draft.category && draft.name) { const guessed = fitCategory(guessExpenseCategory(draft.name), draft.name, user.settings); if (guessed) draft.category = guessed; }
  const next = essentialExpenseQuestion(draft);
  if (next) draft.asking = next; else delete draft.asking;
  await (dependencies.saveExpenseDraft ?? saveExpenseDraft)(user, draft, fresh);
  const stored = user.notif_settings!.pendingExpenseDraft!;
  if (!next) {
    // Saved at once, never a question (owner, 2026-12-03). A name no rule knows gets the light model's guess, which may be a
    // short category of its own (owner, 2026-12-10: "ไปเที่ยวที่ประเทศจีน ... หมวดหมู่ท่องเที่ยว"); none, and it goes under อื่นๆ.
    if (!draft.category && draft.name) draft.category = (await (dependencies.guessCategory ?? guessLineCategory)(user, draft.name)) ?? undefined;
    user.operationId = lineDraftOperationId('expense', stored);
    const expense = buildExpenseFromDraft({ ...draft, category: draft.category || 'อื่นๆ' });
    if (!(await (dependencies.persistExpense ?? persistExpense)(user, expense))) return [{ type: 'text', text: 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้งนะครับ' }, buildLineDraftReview('expense', stored)];
    if (!allExpenseCategories(user.settings).includes(expense.category)) await (dependencies.rememberOwnChoice ?? rememberOwnChoice)(user.user_id, user as never, { category: expense.category });
    try { await (dependencies.clearExpenseDraft ?? clearExpenseDraft)(user); } catch { console.error('line-assistant: saved expense draft resolution failed'); }
    // เลขา's short history learns the expense just saved, as it does a job (owner, 2026-12-21, a LINE screenshot: "เมื่อกี้คือ
    // รายรับ" right after this save was answered about an older card still waiting, since this turn never reached the history).
    try {
      await (dependencies.saveHistory ?? saveChatHistory)(user, said.slice(0, 200), `บันทึกรายจ่าย “${expense.name || 'รายจ่าย'}” ${bahtText(expense.amount)} แล้วครับ\n${savedMark('เพิ่มรายจ่ายแล้ว', expense.name || null, `expense_id=${expense.id}`)}`.slice(0, 1000));
    } catch { console.error('line-assistant: chat history not saved'); }
    // The card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); its button opens the record to add more.
    return [buildExpenseSavedMessage(expense, computeMonthNetForUser(user, undefined, expense))];
  }
  const question = expenseQuestionMessage(next, draft, questionContext(user, lineDraftEditLink('expense', stored)));
  return fresh && !draft.name && !draft.amount ? [buildLineDraftReview('expense', stored), question] : question;
}

const bahtText = (value: unknown) => `฿${(Number(value) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
/**
 * What the person says about the expense LINE has just saved (lineSavedRecord.ts, owner 2026-12-10): the category it
 * names is set at once, or said to be the one it already has, or "ตามที่เห็น" gets the slip's figures back. Rules and the
 * light guess only. Null when they cannot tell: เลขา answers then, with the record's id in the history.
 */
async function savedRecordTurn(user: UserRow, text: string, saved: SavedRef, draft: ExpenseDraft | undefined, dependencies: LineAssistantDependencies): Promise<{ messages: LineMessage[]; text: string } | null> {
  // "เมื่อกี้คือรายรับ": the record was money in, not a category: เลขา reads it, with the record's id in the history.
  if (saved.kind !== 'expense' || /[\d๐-๙]/u.test(text) || saysMoneyIn(text)) return null;
  const record = (user.expenses || []).find(expense => (expense as { id?: unknown }).id === saved.id) as { id: string; name?: string; amount?: number; category?: string } | undefined;
  if (!record) return null;
  const said = saidAboutIt(text);
  const was = record.category || 'อื่นๆ';
  const facts = [`รายการ: ${record.name || '—'}`, `ยอด: ${bahtText(record.amount)}`];
  // The record is named again in the history, so the next word about it still finds it.
  const mark = savedMark('รายจ่าย', record.name || null, `expense_id=${record.id}`);
  const answer = (lead: string, lines: string[]) => {
    const body = [lead, ...lines].join('\n');
    return { messages: [addMoreNote(body, `/incomeExpense?expense=${encodeURIComponent(record.id)}`)], text: `${body}\n${mark}` };
  };
  // A question about it ("อันนี้ค่าอะไร", "สลิปเมื่อกี้เท่าไหร่") gets its figures; nothing is changed or guessed.
  if (asksAboutIt(text)) {
    const named = fitCategory(categorySaid(text), said, user.settings);
    const change = named && named !== was ? [`ถ้าจะเปลี่ยนเป็นหมวด ${named} พิมพ์ว่า เปลี่ยนเป็นหมวด${named.split('/')[0]} ได้เลยครับ`] : [];
    return answer('รายการนี้บันทึกไว้แล้วครับ', [...facts, `หมวด: ${was}`, ...change]);
  }
  let category = categorySaid(text) ?? (draft?.name ? guessExpenseCategory(draft.name) : null);
  if (!category && !seesSlip(text) && said.length >= 2) category = await (dependencies.guessCategory ?? guessLineCategory)(user, said);
  if (category === 'อื่นๆ') category = null;
  category = fitCategory(category, said, user.settings);
  if (!category) return seesSlip(text) ? answer('สลิปนี้บันทึกไว้แล้วครับ', [...facts, `หมวด: ${was}`]) : null;
  if (category === record.category) return answer('รายการนี้อยู่ในหมวดนี้แล้วครับ', [...facts, `หมวด: ${was}`]);
  const edit = dependencies.editSavedExpense ?? (async (u: UserRow, id: string, fields: { category: string }) => (await import('../ai/lineBridge.js')).lineEditSavedExpense(u, id, fields));
  if (!(await edit(user, record.id, { category }))) return null;
  return answer('แก้หมวดให้แล้วครับ', [...facts, `หมวด: ${was} → ${category}`]);
}

/**
 * A word about the card just shown and still waiting ("อันนี้ค่าไรรู้ป่าว" after a slip with no bank QR, owner 2026-12-10):
 * what the card says, that it is not saved yet, and which button does what. Rules only; nothing is changed.
 */
function waitingCardTurn(text: string, card: WaitingCard): { messages: LineMessage[]; text: string } {
  const name = card.facts['รายการ'] ?? card.facts['งาน'] ?? card.facts['รายรับ'];
  const amount = card.facts['จำนวนเงิน'] ?? card.facts['มูลค่า'] ?? card.facts['รับแล้ว'];
  const was = card.facts['หมวดหมู่'];
  const facts = [name ? `รายการ: ${name}` : null, amount ? `ยอด: ${amount}` : null, was ? `หมวด: ${was}` : null].filter(Boolean);
  const named = fitCategory(categorySaid(text), saidAboutIt(text));
  const next = named && was && named !== was
    ? `ถ้าจะเปลี่ยนเป็นหมวด ${named} กด แก้ไข บนการ์ดแล้วเลือกหมวดนี้ได้เลยครับ`
    : 'ถ้าถูกต้อง กด ยืนยัน บนการ์ดได้เลยครับ ถ้าต้องเปลี่ยนยอดหรือหมวด กด แก้ไข';
  const body = ['รายการนี้ยังรอยืนยันอยู่ครับ ยังไม่ได้บันทึก', ...facts, next].join('\n');
  return { messages: [{ type: 'text', text: body } as LineMessage], text: `${body}\n${card.mark}` };
}

const HELLO = /^(?:สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|ดีคับ|ดีจ้า|ดีงับ|ดีจ้ะ|ดี|hello|hi|hey|ฮัลโหล|หวัด|ทัก|อรุณสวัสดิ์|ทักทาย)(?:\s*(?:ครับ|คับ|ค่ะ|คะ|จ้า|จ้ะ|งับ|ฮะ|นะ|น้า|เลขา|เลขากระรอก|น้อง|น้องกระรอก|กระรอก|ครับผม))*\s*[!！.~😊🙏👋]*$/iu;
/**
 * One short hello back for a message that is only a hello; null for anything else. In the way of talking the user chose
 * (Settings › วิธีพูดของเลขา, owner 2026-12-06); on auto polite, and casual to a casual hello once they are known to talk so.
 */
export function lineHelloReply(text: string, mode: TalkMode = 'auto', learned?: TalkLearned): string | null {
  const said = text.normalize('NFC').trim();
  if (!said || said.length > 40 || !HELLO.test(said)) return null;
  const morning = /อรุณ/.test(said);
  const casual = /^(?:หวัดดี|ดีจ้า|ดีงับ|ดีจ้ะ|ดี|hi|hey|หวัด)/iu.test(said) && !/ครับ|ค่ะ|คะ/u.test(said);
  return talkHello(mode, casual, morning, learned);
}

/** The expense in the user's last message of the short history ("กะเพรา 50 บาท"), with its name and amount. */
function earlierExpense(history: { role: string; text: string }[] | undefined): Pick<ClassifyResult, 'expenseName' | 'expenseAmount' | 'expenseCategory'> | null {
  const last = [...(history ?? [])].reverse().find(entry => entry.role === 'user')?.text?.trim();
  if (!last || last.length > 120) return null;
  const read = parseLineQuickDraft(last);
  if (read?.intent === 'add_expense' && read.expenseName && read.expenseAmount) {
    return { expenseName: read.expenseName, expenseAmount: read.expenseAmount, ...(read.expenseCategory ? { expenseCategory: read.expenseCategory } : {}) };
  }
  const answer = answerExpenseQuestion('name', last, {} as ExpenseDraft);
  if (!answer?.name || !answer.amount) return null;
  // Only a name that reads as spending: "ออกแบบโลโก้ 5000" said before is a job, not this expense.
  const category = fitCategory(guessExpenseCategory(answer.name), answer.name);
  return category ? { expenseName: answer.name, expenseAmount: answer.amount, expenseCategory: category } : null;
}

export async function handleAssistantMessage(
  lineUserId: string,
  text: string,
  operationId?: string,
  dependencies: LineAssistantDependencies = defaultLineAssistantDependencies,
  prefetched?: Promise<LinkedContext>,
): Promise<LineMessage[] | null> {
  const result = await handleAssistantMessageInner(lineUserId, text, operationId, dependencies, prefetched);
  if (result === null) return null;
  const messages = Array.isArray(result) ? result : [result];
  // Linked, handled, nothing to say: the webhook sends no reply (never the link-code answer).
  if (messages.length === 0) return [];
  const lastIndex = messages.length - 1;
  const withQuick = messages.map((m, i) => (i === lastIndex && !m.quickReply ? { ...m, quickReply: getQuickReply() } : m));
  return withQuick.slice(0, 5); // LINE's reply API accepts at most 5 messages per call
}

async function handleAssistantMessageInner(
  lineUserId: string,
  text: string,
  operationId: string | undefined,
  dependencies: LineAssistantDependencies,
  prefetched?: Promise<LinkedContext>,
): Promise<LineMessage | LineMessage[] | null> {
  const linked = prefetched ? await prefetched : undefined;
  let user: UserRow | null;
  try {
    user = linked ? settledValue(linked.user) : await dependencies.findUserByLineId(lineUserId);
  } catch (err) {
    // A real query error, not "this LINE user isn't linked" -- must never fall through to the
    // link-code flow, since that would wrongly tell an already-linked user they aren't linked.
    console.error('handleAssistantMessage: findUserByLineId failed:', err);
    return { type: 'text', text: 'ขอโทษครับ ระบบมีปัญหาชั่วคราวตอนนี้ ลองพิมพ์คำถามใหม่อีกครั้งครับ' };
  }
  if (!user) return null;

  // A LINE message has no app cookie, so lifecycle access must be checked from both Auth and
  // the durable pause/deletion row. Do this immediately after resolving the linked user: a
  // closed account or either lookup failing must not reach Pro checks, model calls, reads, or
  // financial writes. Treat an unexpected dependency rejection as unavailable too.
  try {
    const access = linked?.access ? settledValue(linked.access) : await dependencies.checkLinkedAccountWriteAccess(user.user_id);
    if (!access.allowed) return { type: 'text', text: access.error };
  } catch (err) {
    console.error('handleAssistantMessage: lifecycle lookup failed:', err);
    return { type: 'text', text: 'ไม่สามารถตรวจสอบสถานะบัญชีได้ กรุณาลองใหม่อีกครั้ง' };
  }
  user.operationId = operationId;

  // LINE chat is a Pro-only feature (per PlansTab's feature list) -- once the free trial and any
  // paid period have both lapsed, every message gets this renewal prompt instead of being
  // processed, so the bot never keeps working indefinitely for an expired account.
  // With the free monthly allowance on (owner, 2026-11-13), accounts without Pro chat too; เลขา's own token check stops
  // them when the month's tokens run out.
  // Every account chats with เลขา in LINE since 2026-12-03; what the model may answer is held by the hidden allowance, and
  // recording by rules and slips within the plan's count never stop.

  const trimmed = text.trim();
  // บันทึกทั้งหมด / ดูทีละใบ / ยกเลิกทั้งหมด on the one card for several pictures (lineFormat.ts cardGroupMessage).
  // ยืนยันรายรับ / รายจ่าย / งาน on the cards of a paste of many records (ai/lineEntries.ts): that kind only.
  const kindMatch = /^บันทึกกลุ่มเลขา (income|expense|job) (g[A-Za-z0-9]{6,40})$/.exec(trimmed);
  if (kindMatch) {
    try {
      return await (await import('../ai/lineBridge.js')).lineGroupCommand(user, { action: 'confirm', groupId: kindMatch[2], kind: kindMatch[1] as 'income' | 'expense' | 'job' });
    } catch {
      console.error('line-assistant: a group card command failed');
      return { type: 'text', text: 'บันทึกไม่สำเร็จ ลองกดอีกครั้งนะครับ' };
    }
  }
  // ลบ N ไฟล์ / ไม่ลบ on เลขา's ลบไฟล์ card (ai/lineFormat.ts vaultDeleteMessage).
  const vaultMatch = /^(ลบ|เก็บ)ไฟล์เลขา (g[A-Za-z0-9]{6,40})$/.exec(trimmed);
  if (vaultMatch) {
    try {
      return await (await import('../ai/lineBridge.js')).lineVaultDeleteCommand(user, { action: vaultMatch[1] === 'ลบ' ? 'delete' : 'keep', groupId: vaultMatch[2] });
    } catch {
      console.error('line-assistant: a delete card command failed');
      return { type: 'text', text: 'ลบไฟล์ไม่สำเร็จ ลองกดอีกครั้งนะครับ' };
    }
  }
  // 🗑 / ลบทั้งหมด on the card of pasted records and the card that asks first (ai/lineEntryDelete.ts): rules only, no model.
  const deleteMatch = /^(ลบ|ยืนยันลบ|ไม่ลบ)รายการเลขา (g[A-Za-z0-9]{6,40}) (\d{1,2}|all)$/.exec(trimmed);
  if (deleteMatch) {
    try {
      return await (await import('../ai/lineEntryDelete.js')).lineDeleteSaved(user, { action: deleteMatch[1] === 'ไม่ลบ' ? 'no' : 'yes', groupId: deleteMatch[2], which: deleteMatch[3] });
    } catch {
      console.error('line-assistant: deleting pasted records failed');
      return { type: 'text', text: 'ลบไม่สำเร็จ ลองกดอีกครั้งนะครับ' };
    }
  }
  const groupMatch = /^(บันทึก|ยกเลิก|ดู)ทั้งหมดเลขา (g[A-Za-z0-9]{6,40})$/.exec(trimmed);
  if (groupMatch) {
    try {
      return await (await import('../ai/lineBridge.js')).lineGroupCommand(user, { action: groupMatch[1] === 'บันทึก' ? 'confirm' : groupMatch[1] === 'ยกเลิก' ? 'cancel' : 'show', groupId: groupMatch[2] });
    } catch {
      console.error('line-assistant: a group card command failed');
      return { type: 'text', text: 'บันทึกไม่สำเร็จ ลองกดอีกครั้งนะครับ' };
    }
  }
  // แก้ไขเวลา on เลขา's reminder card (ai/lineAppointmentCard.ts): rules only, no model.
  const timeMatch = /^เปลี่ยนเวลานัดเลขา (apt-[a-z0-9]{4,40}) (\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(trimmed);
  if (timeMatch) {
    try {
      return await (await import('../ai/lineAppointmentCard.js')).lineAppointmentTimeCommand(user, { id: timeMatch[1]!, date: timeMatch[2]!, time: timeMatch[3]! });
    } catch {
      console.error('line-assistant: an appointment time was not changed');
      return { type: 'text', text: 'เปลี่ยนเวลาไม่สำเร็จ ลองกดแก้ไขเวลาอีกครั้งนะครับ' };
    }
  }
  const jobTimeMatch = /^เปลี่ยนเวลาเตือนงานเลขา ([A-Za-z0-9_-]{1,80}) (\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(trimmed);
  if (jobTimeMatch) {
    try {
      return await (await import('../ai/lineAppointmentCard.js')).lineJobReminderTimeCommand(user, { jobId: jobTimeMatch[1]!, date: jobTimeMatch[2]!, time: jobTimeMatch[3]! });
    } catch {
      console.error('line-assistant: a job reminder time was not changed');
      return { type: 'text', text: 'เปลี่ยนเวลาไม่สำเร็จ ลองกดแก้ไขเวลาอีกครั้งนะครับ' };
    }
  }
  // ยืนยัน / ยกเลิก on a เลขากระรอก confirmation card (the postback ai:confirm|cancel:<id>).
  const aiCommand = LINE_AI_COMMAND.exec(trimmed);
  if (aiCommand) {
    try {
      return await (dependencies.assistantCommand ?? lineAssistantCommand)(user, { action: aiCommand[1] === 'ยืนยัน' ? 'confirm' : 'cancel', proposalId: aiCommand[2] });
    } catch {
      console.error('line-assistant: confirming an AI proposal failed');
      return { type: 'text', text: 'บันทึกไม่สำเร็จ ลองกดยืนยันอีกครั้งนะครับ' };
    }
  }
  // The 08:00 reminder's payment buttons, and the amount typed after "ได้ไม่ครบ" (owner, 2026-10-22).
  // Deterministic: recorded without the model, after the same account and Pro checks as every message.
  const dueAction = decodeDueAction(trimmed);
  if (dueAction) return await (dependencies.handleDueAction ?? handleDueAction)(user, dueAction);
  // ส่งแล้ว / ยังไม่ส่ง under เตือนส่งงาน (owner, 2026-11-15), the same way.
  const deliverAction = decodeDeliverAction(trimmed);
  if (deliverAction) return await (dependencies.handleDeliverAction ?? handleDeliverAction)(user, deliverAction);
  // ตั้งสถานะ / ส่งแล้ว on the card of a งานย่อย (owner, 2026-12-25).
  const pieceAction = decodePieceAction(trimmed);
  if (pieceAction) return await (dependencies.handlePieceAction ?? handlePieceAction)(user, pieceAction);
  // ไม่ต้องตามใบนี้ / กลับมาติดตาม on the monthly 50 ทวิ card (owner, 2026-11-04), the same way.
  const wht50Action = decodeWht50Action(trimmed);
  if (wht50Action) return await (dependencies.handleWht50Action ?? handleWht50Action)(user, wht50Action);
  // Personal lending (owner, 2026-12-15, option ค): one polite line, before any rule can read it as records. No model, ฿0.
  if (isPersonalLending(trimmed)) {
    try { await saveChatHistory(user, trimmed.slice(0, 1000), PERSONAL_LENDING_REPLY); }
    catch { console.error('line-assistant: chat history not saved'); }
    return { type: 'text', text: PERSONAL_LENDING_REPLY };
  }
  const duePartial = await (dependencies.handleDuePartialText ?? handleDuePartialText)(user, trimmed);
  if (duePartial) return duePartial;
  // The payment reminder asked for under "ยังไม่ได้" (owner, 2026-11-27): written from the saved job, no model.
  const dueDraft = handleDueDraftText(user, trimmed);
  if (dueDraft) return dueDraft;
  // เวลาเตือนส่งงาน (owner, 2026-12-11: "สามารถบอกน้องใน LINE"): "เตือนส่งงานตอน 1 ทุ่ม" is saved by rules, no model
  // (lineDeliveryTime.ts); anything about one job or turning it off goes on to เลขา.
  const deliveryTimeAnswer = await (dependencies.handleDeliveryTimeText ?? handleDeliveryTimeText)(user, trimmed);
  if (deliveryTimeAnswer) return deliveryTimeAnswer;
  // The answer to a money-in slip's question ("เงินเข้า ฿… เป็นรายรับของอะไรครับ", ai/slipIncomeAnswer.ts) goes straight to
  // เลขา's turn, where code saves it with no model: never read as a new draft or a pasted record first.
  const slipAsk = activeSlipIncome((user.notif_settings as Record<string, unknown> | undefined)?.[SLIP_INCOME_KEY]);
  if (slipAsk && incomeAnswer(trimmed, slipAsk.items[0])) {
    try {
      const answered = await (dependencies.assistantAnswer ?? lineAssistantAnswer)(user, trimmed, []);
      if (answered) {
        try { await saveChatHistory(user, trimmed.slice(0, 200), answered.text.slice(0, 1000)); }
        catch { console.error('line-assistant: chat history not saved'); }
        return answered.messages;
      }
    } catch {
      console.error('line-assistant: the slip answer failed');
      return { type: 'text', text: 'บันทึกไม่สำเร็จ ลองพิมพ์อีกครั้งนะครับ' };
    }
  }
  // A page admin's commission (owner, 2026-12-16, "ทำเลย เวอร์ชันง่ายสุด"): "ร้านเอ คอม 0.6%" keeps the rate, "ร้านเอ 48,500"
  // adds the day's commission to one job per shop per month, "สรุปค่าคอม" answers the month (ai/lineCommission.ts). Before the
  // record rules, which would read "ร้านเอ 48,500" as a new job. Rules only, no model.
  try {
    const commission = await (dependencies.commissionTurn ?? lineCommissionTurn)(user, trimmed);
    if (commission) {
      try { await saveChatHistory(user, trimmed.slice(0, 200), commission.text.slice(0, 1000)); }
      catch { console.error('line-assistant: chat history not saved'); }
      return commission.messages;
    }
  } catch {
    console.error('line-assistant: the commission tally failed');
    return { type: 'text', text: 'จดค่าคอมไม่สำเร็จ ลองส่งยอดอีกครั้งนะครับ' };
  }
  // "ส่งงาน … แล้ว" (owner, 2026-12-13: "หาชื่อที่ใกล้เคียงและปรับสถานะให้เลย"): the closest work not yet delivered is marked
  // delivered at once; several close names are asked with a tap each (ai/lineDelivered.ts). Rules only, no model.
  try {
    const delivered = await (dependencies.deliveredTurn ?? lineDeliveredTurn)(user, trimmed);
    if (delivered) {
      try { await saveChatHistory(user, trimmed.slice(0, 200), delivered.text.slice(0, 1000)); }
      catch { console.error('line-assistant: chat history not saved'); }
      return delivered.messages;
    }
  } catch {
    console.error('line-assistant: marking work delivered failed');
  }
  // Many records pasted at once (owner, 2026-11-16), and the answers to its questions: every line read by rules, what a line
  // does not say asked one at a time with taps, then the summary, a card per kind and ยืนยันทั้งหมด. No model, no tokens.
  // A paste the rules are not sure of (names on lines of their own, lines with more than one amount; owner, 2026-12-15, a
  // customer's list read as 25 records and asked about one by one): เลขา reads the whole of it. The rules take it only when
  // เลขา is not there for this account (not on, no agreement yet, the day's fair use used up).
  let pastedForRules = false;
  try {
    if (await (dependencies.pastedForAssistant ?? linePastedForAssistant)(user, trimmed)) {
      pastedForRules = true;
      const answered = await (dependencies.assistantAnswer ?? lineAssistantAnswer)(user, trimmed, lineMemoryTurns(user.notif_settings));
      if (answered && !answered.unavailable) {
        // The list stays in the short history as far as เลขา reads an earlier turn (2,000 characters), so its one question
        // back ("เขายืมเรา หรือเรายืมเขา") can be answered without pasting the list again.
        try { await saveChatHistory(user, trimmed.slice(0, 2000), answered.text.slice(0, 1000)); }
        catch { console.error('line-assistant: chat history not saved'); }
        return answered.messages;
      }
    }
  } catch (error) {
    const failure = error as { name?: string; status?: number; code?: string } | null;
    console.error('line-assistant: AI answer failed', { name: failure?.name ?? 'unknown', status: failure?.status ?? null, code: typeof failure?.code === 'string' ? failure.code.slice(0, 40) : null });
    return { type: 'text', text: 'ขออภัยครับ เลขาอ่านรายการที่วางมาไม่ทันในตอนนี้ ยังไม่ได้บันทึกรายการใด ลองส่งใหม่อีกครั้งนะครับ' };
  }
  try {
    const entries = await (dependencies.entryTurn ?? lineEntryTurn)(user, trimmed, pastedForRules ? { always: true } : undefined);
    if (entries) {
      try { await saveChatHistory(user, trimmed.slice(0, 1000), entries.text.slice(0, 1000)); }
      catch { console.error('line-assistant: chat history not saved'); }
      return entries.messages;
    }
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    console.error('line-assistant: pasted records failed', { name: failure?.name ?? 'unknown', status: failure?.status ?? null });
    return { type: 'text', text: 'ขออภัยครับ อ่านรายการที่วางมาไม่สำเร็จ ลองส่งใหม่อีกครั้งนะครับ' };
  }
  // Quotations and invoices as cards, with no model call (owner, 2026-10-30): "ทำ/ออก/ขอ ใบเสนอราคา …" opens a draft
  // card, its form fills what is missing, and สร้างเอกสาร saves it. A lookup ("ขอใบเสนอราคา คุณเอ") still searches below.
  const documentCommand = parseDocumentCommand(trimmed);
  if (documentCommand) return await (dependencies.documentCommand ?? lineDocumentCommand)(user, documentCommand);
  // A saved document's client link (owner, 2026-12-10: "ถ้ากูขอต้องทำให้กูได้นะ"): "ลิงก์ใบเสนอราคา คุณเอ" answers with no model.
  // With no document named and several saved, เลขา answers below: the conversation says which one.
  const linkRequest = parseDocumentLinkRequest(trimmed);
  if (linkRequest) {
    try {
      const linked = await (dependencies.documentLink ?? lineDocumentLinkReply)(user.user_id, linkRequest);
      if (linked) return linked;
    } catch {
      console.error('line-document-link: unavailable');
      return { type: 'text', text: 'ตอนนี้ทำลิงก์ให้ลูกค้าไม่สำเร็จครับ ลองขออีกครั้ง หรือเปิดเอกสารในแอปแล้วกด แชร์ให้ลูกค้า' };
    }
  }
  const documentCreate = parseLineDocumentCreate(trimmed);
  if (documentCreate) return await (dependencies.startDocument ?? startLineDocument)(user, documentCreate);
  // A detail typed while a document draft is the latest one open fills it and shows the card again.
  const documentDraft = user.notif_settings?.pendingDocumentDraft;
  if (isActiveDocumentDraft(documentDraft) && isNewestDraft(documentDraft.createdAt, user.notif_settings)) {
    const filled = applyDocumentFollowUp(documentDraft.draft, trimmed);
    if (filled) return await (dependencies.updateDocument ?? updateLineDocument)(user, documentDraft, filled);
  }
  const documentRequest = parseLineDocumentRequest(trimmed);
  if (documentRequest) {
    if (documentRequest.query.length > 120) return buildLineDocumentMessages(documentRequest);
    try {
      const documents = await (dependencies.findLineDocuments ?? findLineDocuments)(user.user_id, documentRequest);
      return buildLineDocumentMessages(documentRequest, documents);
    } catch {
      console.error('LINE document lookup unavailable');
      return buildLineDocumentMessages(documentRequest);
    }
  }
  // The document vault and 50 ทวิ are not on the website for ordinary accounts yet: LINE does not offer them either.
  const shortcutArea = lineShortcutArea(trimmed);
  const vaultOpen = shortcutArea ? await (dependencies.lineAreaOpen ?? lineAreaOpen)(shortcutArea === 'wht50' ? 'wht50' : 'vault', user.user_id) : undefined;
  if (vaultOpen === false && shortcutArea !== 'menu') return { type: 'text', text: NOT_OPEN_TEXT };
  let vaultFiles;
  if (isLineWhtShortcut(trimmed)) {
    try { vaultFiles = await (dependencies.listVaultFiles ?? listVaultFiles)({ kind: 'user', id: user.user_id }); }
    catch { console.error('LINE WHT metadata unavailable'); }
  }
  const shortcut = buildLineFeatureShortcut(trimmed, user.jobs || [], new Date(), { vaultFiles, vaultOpen });
  if (shortcut && isLineReminderShortcut(trimmed)) {
    try { await saveChatHistory(user, trimmed, REMINDER_ASK_TEXT); } catch { console.error('line-assistant: chat history not saved'); }
  }
  if (shortcut) return shortcut;

  if (QUICK_ACTIONS[trimmed]) {
    return QUICK_ACTIONS[trimmed](buildDataSnapshot(user));
  }

  // A draft only counts if it's still within TTL -- an expired one is silently dropped rather
  // than resumed, so a message sent long after an abandoned "add job" attempt is never
  // mysteriously merged into it.
  const storedDraft = user.notif_settings?.pendingJobDraft;
  const pendingDraft = isActiveLineDraft('job', storedDraft, user.notif_settings || {})
    ? storedDraft?.draft
    : undefined;

  const storedExpenseDraft = user.notif_settings?.pendingExpenseDraft;
  const pendingExpenseDraft = isActiveLineDraft('expense', storedExpenseDraft, user.notif_settings || {})
    ? storedExpenseDraft?.draft
    : undefined;

  // A model may propose a financial write, but only this exact user action commits it.
  // Confirmation is checked before asking the model again so it cannot manufacture approval.
  const cancellation = /^ยกเลิกบันทึก(?: (job|expense) ([a-f0-9]{16}))?$/.exec(trimmed);
  if (cancellation) {
    if (cancellation[1]) {
      const kind = cancellation[1] as 'job' | 'expense';
      const stored = kind === 'job' ? storedDraft : storedExpenseDraft;
      const active = kind === 'job' ? pendingDraft : pendingExpenseDraft;
      if (!stored || !active || lineDraftKey(kind, stored) !== cancellation[2]) return { type: 'text', text: 'รายการนี้ไม่ได้รอยืนยันแล้วครับ กรุณาใช้การ์ดล่าสุด' };
      if (kind === 'job') await (dependencies.clearJobDraft ?? clearJobDraft)(user);
      else await (dependencies.clearExpenseDraft ?? clearExpenseDraft)(user);
    } else {
      if (!pendingDraft && !pendingExpenseDraft) return { type: 'text', text: 'ไม่มีรายการที่รอยืนยันครับ' };
      if (pendingDraft) await (dependencies.clearJobDraft ?? clearJobDraft)(user);
      if (pendingExpenseDraft) await (dependencies.clearExpenseDraft ?? clearExpenseDraft)(user);
    }
    // A finished card is a slim slip (design B, owner 2026-11-15).
    return lineDoneCard({ kind: 'cancelled', status: 'ยกเลิกรายการแล้ว',
      altText: 'ยกเลิกรายการที่รอยืนยันแล้วครับ ยังไม่ได้บันทึกเป็นรายรับหรือรายจ่าย',
      rows: [{ name: 'รายการร่างนี้ไม่ได้ถูกบันทึก', lines: ['พิมพ์รายการใหม่ได้เลย เมื่อพร้อมบันทึกอีกครั้ง'] }] });
  }
  const confirmation = /^ยืนยันบันทึก(งาน|รายจ่าย)(?: ([a-f0-9]{16}))?$/.exec(trimmed);
  if (confirmation) {
    const kind = confirmation[1] === 'งาน' ? 'job' : 'expense';
    const stored = kind === 'job' ? storedDraft : storedExpenseDraft;
    const draft = kind === 'job' ? pendingDraft : pendingExpenseDraft;
    if (!stored || !draft || (confirmation[2] && lineDraftKey(kind, stored) !== confirmation[2])) {
      return { type: 'text', text: 'รายการนี้หมดอายุหรือมีร่างใหม่แล้วครับ กรุณาใช้การ์ดล่าสุดหรือส่งรายละเอียดใหม่' };
    }
    // The draft identity, not the delivery/message identity, prevents double-clicks
    // from creating two records when separate confirmations arrive concurrently.
    user.operationId = lineDraftOperationId(kind, stored);
    if (kind === 'job') {
      // Still missing the name or the amount: what is missing, and the card with its form (no questions).
      const missing = [!pendingDraft?.name && 'ชื่องาน', !pendingDraft?.value && 'มูลค่างาน'].filter(Boolean);
      if (missing.length) return [{ type: 'text', text: `ยังบันทึกไม่ได้ครับ ขาด${missing.join(' และ ')} กด “เติมข้อมูล / แก้ไข” หรือพิมพ์มาได้เลย เช่น ยอด 5000` }, buildLineDraftReview('job', stored)];
      const job = buildJobFromDraft({ ...pendingDraft!, paymentStatus: pendingDraft!.paymentStatus || 'pending' });
      if (!(await (dependencies.persistJob ?? persistJob)(user, job))) return { type: 'text', text: 'บันทึกไม่สำเร็จ ลองยืนยันอีกครั้งนะครับ' };
      try { await (dependencies.clearJobDraft ?? clearJobDraft)(user); }
      catch { console.error('line-assistant: saved job draft resolution failed'); }
      return buildJobSavedMessage(job, computeMonthNetForUser(user, job), jobPictureOf(user, job), user.settings);
    }
    if (!pendingExpenseDraft?.name || !pendingExpenseDraft.amount) {
      const missing = [!pendingExpenseDraft?.name && 'ชื่อรายการ', !pendingExpenseDraft?.amount && 'จำนวนเงิน'].filter(Boolean);
      return [{ type: 'text', text: `ยังบันทึกไม่ได้ครับ ขาด${missing.join(' และ ')} กด “เติมข้อมูล / แก้ไข” หรือพิมพ์มาได้เลย` }, buildLineDraftReview('expense', stored)];
    }
    const expense = buildExpenseFromDraft(pendingExpenseDraft);
    if (!(await (dependencies.persistExpense ?? persistExpense)(user, expense))) return { type: 'text', text: 'บันทึกไม่สำเร็จ ลองยืนยันอีกครั้งนะครับ' };
    try { await (dependencies.clearExpenseDraft ?? clearExpenseDraft)(user); }
    catch { console.error('line-assistant: saved expense draft resolution failed'); }
    return buildExpenseSavedMessage(expense, computeMonthNetForUser(user, undefined, expense));
  }

  const existingName = user.notif_settings?.userName?.trim() || undefined;
  const alreadyAskedName = !!user.notif_settings?.nameAskedAt;

  // What the rules below may act on: only the last few exchanges of the last 20 minutes (CHAT_HISTORY_TTL_MS), as before
  // the memory grew, so "แก้เป็นหมวดอาหาร" can only ever mean a record from this sitting. เลขา itself reads the whole memory.
  const storedHistoryAt = user.notif_settings?.chatHistoryUpdatedAt;
  const recentHistory = storedHistoryAt && Date.now() - new Date(storedHistoryAt).getTime() < CHAT_HISTORY_TTL_MS
    ? user.notif_settings?.chatHistory?.slice(-CHAT_HISTORY_RULE_TURNS * 2)
    : undefined;

  // Quick entries ("เพิ่มงาน …", answers to a draft) stay on the deterministic path: free, instant, no tokens.
  // Everything else goes to เลขากระรอก, the same Gemini assistant as the app (owner, 2026-10-24), with or without
  // the old "ถาม AI" prefix. The earlier Claude path is no longer called (owner: Gemini only).
  // A job in everyday words becomes the same draft card (lineQuickDraft.ts parseLineJobRequest), never questions.
  // The answer to the question waiting about the record being written (lineJobQuestions.ts): rules only, no tokens. A
  // message that starts a new record is that record instead.
  // A hello gets one short hello back, with no model and nothing brought back from earlier (owner, 2026-12-03, a screenshot:
  // "สวัสดีครับ" answered with three bubbles about a job left half-told: "พูดมาเยอะมาก แล้วก็เลือนประเด็นอื่น").
  const talk = user.notif_settings as { talkMode?: unknown; talkLearned?: unknown } | undefined;
  const hello = lineHelloReply(trimmed, isTalkMode(talk?.talkMode) ? talk.talkMode : 'auto', readLearned(talk?.talkLearned));
  if (hello && !pendingDraft?.asking && !pendingExpenseDraft?.asking) {
    try { await saveChatHistory(user, trimmed.slice(0, 200), hello); } catch { console.error('line-assistant: chat history not saved'); }
    return { type: 'text', text: hello };
  }
  // "ขอ QR 5,000" (owner, 2026-12-14): the payment QR of the business profile with that amount, at once, by rules alone.
  const lastReply = [...(recentHistory ?? [])].reverse().find(entry => entry.role !== 'user')?.text;
  const qrAsked = !pendingDraft?.asking && !pendingExpenseDraft?.asking ? parseLineQrRequest(trimmed, user.jobs ?? []) ?? parseQrFollowUp(trimmed, lastReply) : null;
  // No amount and no job named: the total เลขา just worked out (owner, 2026-12-15: "10,800 + 1,000 = ฿11,800" then "ขอคิวอาร์หน่อย").
  const lastTotal = qrAsked && qrAsked.amount === null && !qrAsked.job && !qrAsked.missing && !qrAsked.paidUp ? totalFromReply(lastReply) : null;
  const qrRequest = qrAsked && lastTotal !== null ? { amount: lastTotal } : qrAsked;
  if (qrRequest) {
    try {
      const reply = await lineQrMessages(await (dependencies.loadQrProfile ?? loadQrProfile)(user.user_id), qrRequest);
      try { await saveChatHistory(user, trimmed.slice(0, 200), reply.text.slice(0, 1000)); } catch { console.error('line-assistant: chat history not saved'); }
      return reply.messages;
    } catch {
      console.error('line-assistant: payment QR not made');
      return { type: 'text', text: 'ทำ QR ไม่สำเร็จครับ ลองพิมพ์ใหม่อีกครั้งนะครับ' };
    }
  }
  // A word about the record just saved ("อันนี้กูไปตลาดมาจ่ายค่าอาหารไป" right after a slip, owner 2026-12-10) is about that
  // record, never a new one (lineSavedRecord.ts). Not while a draft waits for its answer, unless the answer is "ตามที่เห็น" to an
  // expense's amount: the slip's own figure, saved already.
  const savedRef = justSavedRecord(recentHistory);
  const draftAsking = Boolean(pendingDraft?.asking || pendingExpenseDraft?.asking);
  const aboutSaved = Boolean(savedRef && (pointsBack(trimmed) || shortQuestion(trimmed))
    && (!draftAsking || (seesSlip(trimmed) && pendingExpenseDraft?.asking === 'amount' && !pendingDraft?.asking)));
  if (savedRef && aboutSaved) {
    // An expense begun from a misread pointing word ("อันนี้ … ค่าอาหาร" with no amount) is dropped.
    if (pendingExpenseDraft && !pendingExpenseDraft.amount) {
      try { await (dependencies.clearExpenseDraft ?? clearExpenseDraft)(user); }
      catch { console.error('line-assistant: a misread expense draft was not cleared'); }
    }
    const settled = await savedRecordTurn(user, trimmed, savedRef, pendingExpenseDraft, dependencies)
      .catch(() => { console.error('line-assistant: the word about a saved record was not settled'); return null; });
    if (settled) {
      try { await saveChatHistory(user, trimmed.slice(0, 200), settled.text.slice(0, 1000)); }
      catch { console.error('line-assistant: chat history not saved'); }
      return settled.messages;
    }
  }
  // The same about a card just shown and still waiting: what it says, never a new record.
  const waitingCard = savedRef ? null : justWaitingCard(recentHistory);
  const aboutWaiting = Boolean(waitingCard && !draftAsking && (pointsBack(trimmed) || shortQuestion(trimmed)));
  if (waitingCard && aboutWaiting) {
    const still = await (dependencies.cardWaiting ?? (async (u: UserRow, id: string) => (await import('../ai/lineBridge.js')).lineCardWaiting(u, id)))(user, waitingCard.id)
      .catch(() => { console.error('line-assistant: a waiting card was not checked'); return false; });
    if (still) {
      const told = waitingCardTurn(trimmed, waitingCard);
      try { await saveChatHistory(user, trimmed.slice(0, 200), told.text.slice(0, 1000)); }
      catch { console.error('line-assistant: chat history not saved'); }
      return told.messages;
    }
  }
  // "น้องเอโอนมา 10" from someone with an open tab pays it (owner, 2026-12-27); it was saved as new money, the tab left open.
  const paysTab = tabsPaidBy(trimmed, (user.jobs ?? []) as { client?: string; pending?: number }[]).length > 0;
  const freshRecord = paysTab ? null : parseLineQuickDraft(trimmed) ?? parseLineJobRequest(trimmed);
  const questions = questionContext(user);
  const jobNewest = !storedExpenseDraft || !pendingExpenseDraft || (storedDraft?.createdAt || '') >= (storedExpenseDraft.createdAt || '');
  if (!aboutSaved && !freshRecord?.freshDraft && pendingDraft?.asking && jobNewest) {
    const answer = answerJobQuestion(pendingDraft.asking as JobQuestion, trimmed, pendingDraft, questions);
    if (answer) return continueJobDraft(user, { ...pendingDraft, ...answer }, false, dependencies, trimmed);
  }
  if (!aboutSaved && !freshRecord?.freshDraft && pendingExpenseDraft?.asking && (!pendingDraft || !jobNewest)) {
    const answer = answerExpenseQuestion(pendingExpenseDraft.asking as ExpenseQuestion, trimmed, pendingExpenseDraft, ownCategories(user.settings));
    if (answer) return continueExpenseDraft(user, { ...pendingExpenseDraft, ...answer }, false, dependencies, trimmed);
  }
  // About the record just saved and not settled above: เลขา answers it, with that record's id in the history.
  const quickDraft = aboutSaved || aboutWaiting || paysTab ? null : parseLineQuickDraft(trimmed, { pendingJob: pendingDraft, pendingExpense: pendingExpenseDraft }) ?? parseLineJobRequest(trimmed);
  if (!quickDraft) {
    let question = explicitLineAiText(trimmed) ?? trimmed;
    // เลขา's questions, asked one at a time (lineAiQuestions.ts): the next one with no model; after the last, all the
    // answers go to เลขา together. A message that is not an answer drops the questions and is answered as it is.
    const asked = activeAiQuestions(user.notif_settings?.pendingAiQuestions);
    if (asked) {
      const step = answerAiQuestion(asked, trimmed, bangkokDay());
      const keep = dependencies.keepAiQuestions ?? keepAiQuestions;
      try { await keep(user, step && 'next' in step ? step.state : null); }
      catch { console.error('line-assistant: questions state not saved'); }
      if (step && 'next' in step) return step.next;
      if (step) question = step.composed;
    }
    // A document draft card is open and this message was not one exact detail for it (owner, 2026-12-15: "บอกให้แก้นู่นแก้นั่น
    // มันก็ไม่ยอมแก้ให้ ... ต้องบอกหลายๆรอบ"): เลขา gets the draft as the last thing said, so it can prepare the document
    // itself, changed as asked. Once it has, the rule draft is gone: one document, not two.
    const openDocument = user.notif_settings?.pendingDocumentDraft;
    const handedDraft = isActiveDocumentDraft(openDocument) && isNewestDraft(openDocument.createdAt, user.notif_settings) ? openDocument : null;
    const turns = lineMemoryTurns(user.notif_settings);
    try {
      const answered = await (dependencies.assistantAnswer ?? lineAssistantAnswer)(user, question, handedDraft ? [...turns, { role: 'assistant' as const, text: documentDraftMark(handedDraft.draft) }] : turns);
      if (answered) {
        // Only when the card เลขา prepared is the document (its mark: "[การ์ดรอยืนยัน: สร้างใบแจ้งหนี้ INV-…"): another
        // card made meanwhile (a new job, an expense) leaves the draft and its buttons as they are.
        if (handedDraft && answered.proposalIds?.length && /\[การ์ดรอยืนยัน: สร้างใบ/.test(answered.text)) {
          try { await (dependencies.clearDocument ?? clearDocumentDraft)(user); }
          catch { console.error('line-document: the draft taken over by เลขา was not cleared'); }
        }
        // The exchange joins เลขา's memory right after the reply has gone out, first of what waits for it, so the answer is
        // not slower and the next message still reads it (owner, 2026-12-22: "บันทึกงานมันแอบจะช้าในไลน์").
        const keepHistory = () => saveChatHistory(user, question, answered.text.slice(0, 1000)).catch(() => console.error('line-assistant: chat history not saved'));
        if (!afterReply(keepHistory, { first: true })) await keepHistory();
        return answered.messages;
      }
    } catch (error) {
      // The kind of failure only (never the message), so a slow or broken step can be found in the Worker logs.
      const failure = error as { name?: string; status?: number; code?: string } | null;
      console.error('line-assistant: AI answer failed', { name: failure?.name ?? 'unknown', status: failure?.status ?? null, code: typeof failure?.code === 'string' ? failure.code.slice(0, 40) : null });
      return { type: 'text', text: 'ขออภัยครับ เลขาตอบไม่ทันในตอนนี้ ลองพิมพ์ใหม่อีกครั้งนะครับ' };
    }
    // The real เลขา is not on for this account yet: the earlier behaviour.
    if (pendingDraft && storedDraft) return [{ type:'text', text:'ยังไม่ได้แก้ร่างจากข้อความนี้ครับ แตะ “แก้ไขรายการ” เพื่อปรับข้อมูลได้เลย' },buildLineDraftReview('job',storedDraft)];
    if (pendingExpenseDraft && storedExpenseDraft) return [{ type:'text', text:'ยังไม่ได้แก้ร่างจากข้อความนี้ครับ แตะ “แก้ไขรายการ” เพื่อปรับข้อมูลได้เลย' },buildLineDraftReview('expense',storedExpenseDraft)];
    if (explicitLineAiText(trimmed)) return finishConversationalReply(user, trimmed, !!existingName, alreadyAskedName, buildHelpText(existingName));
    // No reply for a message the bot does not recognise (owner, 2026-10-22: the "เลขายังไม่เข้าใจครับ"
    // card is not needed). An empty list means handled with nothing to send; null still means not linked.
    return [];
  }
  const result = quickDraft;

  // A message can introduce the user's own name alongside anything else it's doing -- save it
  // right away and fold it into the in-memory `user` snapshot so it's already known name-wise for
  // the rest of this request (see the comment above saveJobDraft for why that mutation matters).
  if (result.userName && result.userName !== existingName) {
    await saveUserName(user, result.userName);
  }
  const knownName = result.userName || existingName;

  // A pending draft of the OTHER type, left over from an earlier abandoned attempt, must not
  // linger once the model has clearly classified this message as something else -- e.g. "อันนี้
  // เป็นค่าใช้จ่ายนะ" tags intent=add_expense, but a stale pendingJobDraft would otherwise still
  // steer a LATER short reply (just a name, just a number) back into the abandoned job via the
  // continuation instruction in the prompt above.
  if (result.intent === 'add_job' && pendingExpenseDraft) await (dependencies.clearExpenseDraft ?? clearExpenseDraft)(user);
  if (result.intent === 'add_expense' && pendingDraft) await (dependencies.clearJobDraft ?? clearJobDraft)(user);

  if (result.intent === 'add_job' && result.jobDeliveryDate) {
    // "ส่ง 8 ม.ค.": the card เลขา makes, with its reminder (owner, 2026-12-23). Not prepared: the draft below keeps the day.
    const dated = await (dependencies.datedJob ?? lineDatedJob)(user, trimmed)
      .catch(() => { console.error('line-assistant: a dated job was not prepared'); return null; });
    if (dated) {
      if (pendingDraft) { try { await (dependencies.clearJobDraft ?? clearJobDraft)(user); } catch { console.error('line-assistant: the older job draft was not cleared'); } }
      const keep = () => (dependencies.saveHistory ?? saveChatHistory)(user, trimmed.slice(0, 200), dated.text.slice(0, 1000)).catch(() => console.error('line-assistant: chat history not saved'));
      if (!afterReply(keep, { first: true })) await keep();
      return dated.messages;
    }
  }

  if (result.intent === 'add_job') {
    // Merge onto whatever was already captured from an earlier incomplete message -- a field
    // this message provides always overrides the stored one, but a field it doesn't mention
    // keeps its earlier value instead of the whole draft being thrown away and the user having
    // to repeat everything they already said.
    const merged: JobDraft = {
      ...(quickDraft?.freshDraft ? {} : pendingDraft),
      ...(result.jobName !== undefined && { name: result.jobName }),
      ...(result.jobClient !== undefined && { client: result.jobClient }),
      ...(result.jobType !== undefined && { type: result.jobType }),
      ...(result.jobValue !== undefined && { value: result.jobValue }),
      ...(result.jobCreditTerm !== undefined && { creditTerm: result.jobCreditTerm }),
      ...(result.jobPaymentStatus !== undefined && { paymentStatus: result.jobPaymentStatus }),
      ...(result.jobReceivedAmount !== undefined && { receivedAmount: result.jobReceivedAmount }),
      ...(result.jobInstallmentCount !== undefined && { installmentCount: result.jobInstallmentCount }),
      ...(result.jobWhtRate !== undefined && { whtRate: result.jobWhtRate }),
      ...(result.jobPaidDate !== undefined && { paidDate: result.jobPaidDate }),
      ...(result.jobDeliveryDate !== undefined && { deliveryDate: result.jobDeliveryDate }),
      ...(result.jobWorkStatus !== undefined && { workStatus: result.jobWorkStatus }),
    };
    // An explicit status change supersedes an earlier deposit amount.
    if (result.jobPaymentStatus === 'pending' || result.jobPaymentStatus === 'paid') delete merged.receivedAmount;

    // Safety net on top of Claude's own extraction: "มัดจำ<number>" is a common enough pattern
    // that it's worth catching directly in code rather than trusting the model to follow the
    // prompt's instruction every single time. Only fires when the model didn't already set a
    // payment status, so it never overrides a real extraction.
    if (!merged.paymentStatus) {
      const depositMatch = trimmed.match(/มัดจำ[^0-9]{0,15}([\d,]+(?:\.\d+)?)/);
      const depositAmount = depositMatch ? parseFloat(depositMatch[1].replace(/,/g, '')) : NaN;
      if (depositAmount > 0) {
        merged.paymentStatus = 'partial';
        merged.receivedAmount = depositAmount;
      }
    }

    // What is still missing is asked one short question at a time with taps, and the card comes once it is all there
    // (owner, 2026-11-14), the same questions as the app's job form (lineJobQuestions.ts).
    return continueJobDraft(user, merged, quickDraft?.freshDraft || false, dependencies, trimmed);
  }

  if (result.intent === 'add_expense') {
    // "รายจ่าย" alone, answering เลขา's "เก็บเป็นรายจ่ายไหม": the expense the user told a moment ago, not an empty card
    // (owner, 2026-12-06, a screenshot: "กระเพราะ 50 บาท" → "รายจ่าย" → a card with no name and no amount).
    if (quickDraft.freshDraft && result.expenseName === undefined && result.expenseAmount === undefined) {
      const said = earlierExpense(recentHistory);
      if (said) Object.assign(result, said);
    }
    // Same merge-onto-earlier-draft pattern as add_job above -- a field this message provides
    // always overrides the stored one, but a field it doesn't mention keeps its earlier value.
    const merged: ExpenseDraft = {
      ...(quickDraft?.freshDraft ? {} : pendingExpenseDraft),
      ...(result.expenseName !== undefined && { name: result.expenseName }),
      ...(result.expenseCategory !== undefined && { category: result.expenseCategory }),
      ...(result.expenseAmount !== undefined && { amount: result.expenseAmount }),
      ...(result.expenseDate !== undefined && { date: result.expenseDate }),
    };
    return continueExpenseDraft(user, merged, quickDraft?.freshDraft || false, dependencies, trimmed);
  }

  // Any intent's `answer` is usable here now, not just "question" -- lets a plain greeting or
  // name introduction (intent "other") get a real in-character reply instead of always falling
  // through to the generic buildHelpText below.
  if (result.answer) {
    return finishConversationalReply(user, trimmed, !!knownName, alreadyAskedName, result.answer);
  }

  return finishConversationalReply(user, trimmed, !!knownName, alreadyAskedName, buildHelpText(knownName));
}
