import { AI_BRAIN, type BrainTier } from '../../../shared/aiBrain.js';
import { isPersonalLending, PERSONAL_LENDING_REPLY } from './personalLending.js';
import { APPOINTMENT_CARD_TITLE, APPOINTMENT_CHANGE_KEY, appointmentsOf, upsertAppointment, type AppointmentChange } from '../../../shared/appointments.js';
import type { DeleteRowsResult, SheetWriteResult } from '../services/sheetWrite.js';
import { deletedRowFromCard, type DeletedRecordRow } from '../../../shared/sheetRow.js';
import { randomUUID } from 'node:crypto';
import type { AssistantProgress } from '../../../shared/assistantProgress.js';
import { HttpError } from '../http/guard.js';
import type { PlanTier } from '../../../shared/plans.js';
import type { UserRow } from '../services/lineAssistant.js';
import type { AiConfig } from './config.js';
import { AiUnavailableError, failedRouting, runAssistant, type AssistantReply } from './gateway.js';
import { decideRoute, routingRecord, type RoutingRecord } from './routingPolicy.js';
import { CARD_AGAIN, CONTINUE_WINDOW_MS, continuationTurns, EXPLICIT_GO_AHEAD, GO_AHEAD, goAheadFits, mentionsCard, PENDING_WINDOW_MS, type ChannelTurn } from './crossChannel.js';
import { PROMPT_VERSION } from './prompt.js';
import { quickAnswer, quickKind } from './quickAnswers.js';
import { presetAnswer } from './presetAnswers.js';
import { billsLeftLine, countTurnFiles, fileReadsOf, fileReadsRefusal, pdfPagesRefusal, tierOfPlanInfo, type FileReads } from './fileReads.js';
import { presetPayment, presetRecord } from './presetRecord.js';
import { guessCategory } from './guessCategory.js';
import { saveEntries, type EntryDone } from './entrySave.js';
import { allExpenseCategories } from '../../../shared/expenseCategory.js';
import { featureNavigation } from './navigation.js';
import type { LabFeatureId } from '../../../shared/labs.js';
import { boardPath } from './lineBoardCard.js';
import { BOARD_CHANGE_KEY, boardAfterword, boardSavedText, filesOfCard, type HeldFile } from './boardTools.js';
import { setUpBoard, type BoardSetup } from '../../../shared/workBoard.js';
import { APPOINTMENT_AT_ONCE, appointmentSavedText, MONEY_AT_ONCE, SAVE_AT_ONCE, autoSaveCards, autoSaveText, enoughToSave, moneySavedText, savesAtOnce, wantsSaveNow } from './autoSave.js';
import { recordRef } from './crossChannel.js';
import { reminderKindOf, reminderKindWords } from '../../../shared/jobReminders.js';
import { SLIP_CHECK_LABEL } from './slipCheck.js';
import type { PromptSlots } from './prompt.js';
import { applyCardEdit, cardForStoredProposal, cardValue, createToolbox, EDITABLE_FIELDS, type MemoryStore, type Proposal, type ProposalStore } from './tools.js';
import { learnedPairs, learnFromConfirmed, mergePairs, pairFromCardEdit, type CorrectionDomain, type LearnPair } from './learning.js';
import type { KnowledgeSignal } from './signals.js';
import { detectProblem, stuckProblem, withProblem } from './problems.js';
import { CERT_TEXT, markSlipCard, NOT_MONEY_TEXT, slipFast, SUSPICIOUS_TEXT } from './slipFast.js';
import { krarokTokens } from './cost.js';
import { jobFields } from '../services/lineJobNow.js';
import { ProviderError, isTextFile, turnFiles, type AssistantCard, type BoardCardInfo, type ChatFile, type ChatTurn, type Provider, type ProviderName } from './types.js';
import type { VaultFile } from '../../../shared/vault.js';
import { bulkDeleteChanges, isDeleteAll, proposalBaseVersion, proposalChanges, proposalTarget } from './proposals.js';
import { photosToKeep, type Pictured } from '../../../shared/jobPicture.js';
import { validateChanges, type Change } from '../../../shared/validation.js';
import { documentPath } from './documentActions.js';
import { documentLinkIntro, documentLinkKind, documentLinkRecord, documentLinkUrl, type DocumentLinkKind } from '../../../shared/quoteApproval.js';
import { appOrigin } from '../config/env.js';
import type { DocumentLinkReply } from '../services/documentClientLink.js';
import type { AppSettings, Invoice } from '../../../shared/types.js';
import type { EntryBatch } from './batchEntries.js';
import { activeEntryBatch, ENTRY_BATCH_KEY, entryTurn, mayBeEntryTurn, openJobsOf } from './batchTurn.js';
import { isTalkMode, learnTalk, readLearned, talkInstruction, talkModeRequest, talkModeSetReply, type TalkLearned, type TalkMode } from '../../../shared/talkStyle.js';
import { choiceGroupOf, isChoiceCard } from './choices.js';
import { activeSlipIncome, answerSlipIncome, askIncomeText, SLIP_INCOME_KEY, type PendingSlipIncome } from './slipIncomeAnswer.js';
import { MEMORY_LIMIT, overLimit, replacedMemory, selectMemories, type MemoryKind, type MemoryRow } from './memory.js';
import { afterReply } from '../services/afterReply.js';

// What one เลขากระรอก request does around the model: who may use it, how many Krarok Tokens are left, charging the
// real cost after the answer, and applying a proposal when the user presses confirm. The database sits behind
// AssistantDb so the rules can be tested without one (the Supabase version is in supabaseDb.ts).

/** 'lapsed': Pro has ended, but tokens are left from its last month; เลขา chats until they run out (owner, 2026-10-28). */
export type AssistantPlan = 'pro' | 'trial' | 'admin' | 'lapsed' | 'none';
/** Tokens held while the model runs; the real cost replaces it afterwards (a request costs about 2). */
export const RESERVE_TOKENS = 5;

export interface StoredProposal extends Proposal { baseVersion: number | null }
export type ReserveResult =
  /** spentTodayUsd: the whole app's real AI spend today (20261025150000_ai_cost_accounting.sql; absent before it runs). */
  | { ok: true; usedTokens: number; usedRequests: number; spentTodayUsd?: number; smartLastHour?: number }
  | { ok: false; reason: 'tokens' | 'requests' | 'daily_cap' };

export interface AssistantDb {
  /** How many of today's turns (Bangkok day, from `since`) the model answered for this account: the hidden daily fair use. */
  aiTurnsSince?(userId: string, since: string): Promise<number>;
  /** โหมดคิดละเอียด answers to questions that only read since this time (routing.brain.deep; shared/aiBrain.ts). */
  deepTurnsSince?(userId: string, since: string): Promise<number>;
  /** True the first time it is asked on this Bangkok day (YYYY-MM-DD), then false: the line about the plans once a day. */
  brainNoteOnce?(userId: string, day: string): Promise<boolean>;
  /** How เลขา talks to this account (shared/talkStyle.ts): the mode chosen and what was learned, in the private state. */
  saveTalk?(userId: string, patch: { talkMode?: TalkMode; talkLearned?: TalkLearned }): Promise<void>;
  loadAccount(userId: string): Promise<{ user: UserRow; versions: Record<string, number>; absentRecords?: string[] }>;
  /** A saved document's client link, stamped on it when it has none that works (services/documentClientLink.ts). */
  documentClientLink?(userId: string, documentId: string): Promise<DocumentLinkReply | null>;
  /** The plan for the timed job reminders' monthly count (services/reminderPlan.ts reminderTierFor). */
  reminderTier?(userId: string): Promise<import('../../../shared/plans.js').PlanTier>;
  /** Read metadata only. Called lazily with the authenticated ID, never a model-supplied scope. */
  listVaultFiles?(userId: string): Promise<VaultFile[]>;
  /** The owner's button: Claude answers every message instead of Gemini (repositories/aiSwitch.ts). Absent means off. */
  smartForLight?(): Promise<boolean>;
  /** ฟีเจอร์ทดลอง: whether this account has the feature on (shared/labs.ts). Absent or failing means off. */
  labOn?(userId: string, feature: LabFeatureId): Promise<boolean>;
  /** A paste of many records waiting for its answers (ai/batchTurn.ts), kept in the account's private state; null clears it. */
  saveEntryBatch?(userId: string, batch: EntryBatch | null): Promise<void>;
  /** This month's files read by เลขา (fileReads.ts), kept in the account's private state. */
  saveFileReads?(userId: string, reads: FileReads): Promise<void>;
  /** The month's count changed by one run at a time, from the count stored now (owner, 2026-12-17: thirty slips sent at once
   *  still read ten on Free): `change` gets the fresh count and returns the new one, or null to leave it. Returns the
   *  fresh count, or null when the count could not be reached. */
  changeFileReads?(userId: string, change: (current: FileReads) => FileReads | null): Promise<FileReads | null>;
  /** บันทึกลงชีตของคุณ: writes a confirmed job or expense into the account's connected sheet (null: no sheet ready or
   *  the feature is off). Never throws for a sheet problem; the app's save stands either way. */
  writeSheet?(userId: string, proposalId: string, kind: 'job' | 'expense', record: Record<string, unknown>): Promise<SheetWriteResult | null>;
  /** A confirmed change to a job or an expense taken from the sheet: written over its row (null: no sheet or not from it). */
  writeSheetEdit?(userId: string, kind: 'job' | 'expense', record: Record<string, unknown>): Promise<unknown>;
  /** หน้างานและรายจ่ายจากชีต: a job or an expense deleted by a confirmed card is deleted from the connected sheet too (null: no
   *  sheet ready or the feature is off). Never throws for a sheet problem; the delete in the app stands either way. */
  deleteSheetRows?(userId: string, rows: DeletedRecordRow[]): Promise<DeleteRowsResult | null>;
  /** The record just written into the sheet learns its row (services/sheetLinkSave.ts), so a delete anywhere removes the row. */
  linkSheetRow?(userId: string, kind: 'job' | 'expense', recordId: string, place: { fileId?: string; tab: string; row: number; gid?: number }): Promise<number>;
  /** An expense deleted by a confirmed card takes its slips out of คลังเอกสาร (services/vault.ts). Never costs the delete. */
  dropExpenseSlips?(userId: string, expenseId: string): Promise<number>;
  /** Keeps a category or job type a confirmed card made up, so the app, LINE and เลขา offer it from then on. Never fails. */
  keepOwnChoice?(userId: string, choice: { category?: string; jobType?: string }): Promise<void>;
  /** Deletes the files kept with a job deleted through เลขา (owner, 2026-12-06). */
  dropJobFiles?(userId: string, jobId: string): Promise<number>;
  /** Files sent in LINE and not kept yet, newest first; and keeping some of them with a job (services/lineWorkFiles.ts). */
  heldFiles?(userId: string): Promise<HeldFile[]>;
  keepWorkFiles?(userId: string, fileIds: string[], job: { id: string; name: string; client?: string | null }): Promise<void>;
  /** Slips of fixed costs no longer in the list: moved or deleted (vault.ts settleFixedCostSlips). */
  settleFixedSlips?(userId: string, items: { id: string; name: string }[]): Promise<{ deleted: number; moved: number }>;
  reserve(input: { userId: string; cycle: string; requestId: string; tokens: number; tokenLimit: number | null; requestLimit: number | null; dailyCapUsd: number }): Promise<ReserveResult>;
  /**
   * Replace the reservation with what the request cost: tokens charged and the real spend (also when released, so the
   * daily cap counts a failed request's finished rounds). With cycle and tokenLimit, the database never charges more
   * than the account has left (cashflow_ai_settle_capped) and returns what it charged.
   */
  settle(input: { userId: string; requestId: string; tokens: number; costUsd: number; model: string | null; route: string | null; promptVersion: string | null; release: boolean; cycle?: string; tokenLimit?: number | null }): Promise<number | void>;
  usage(userId: string, cycle: string): Promise<{ tokens: number; requests: number }>;
  saveProposal(proposal: StoredProposal): Promise<void>;
  /** The cards of one list in one write, all or none (optional: without it they are written one by one). */
  saveProposals?(proposals: StoredProposal[]): Promise<void>;
  claimProposal(userId: string, id: string): Promise<StoredProposal | null>;
  finishProposal(userId: string, id: string, status: 'applied' | 'pending' | 'cancelled' | 'stale'): Promise<void>;
  cancelProposal(userId: string, id: string): Promise<boolean>;
  /** Withdraws the other cards of a group to pick from once one is confirmed (choices.ts); how many went. */
  cancelChoices?(userId: string, group: string, exceptId: string): Promise<number>;
  /** A job of this money-in slip's group was already picked (choices.ts). */
  choiceTaken?(userId: string, group: string): Promise<boolean>;
  /** The money-in slip question waiting for a typed answer (slipIncomeAnswer.ts); null clears it. */
  keepSlipIncome?(userId: string, state: PendingSlipIncome | null): Promise<void>;
  /** A pending, unexpired proposal of this user, with the tool call that prepared it (null when not editable). */
  getProposal?(userId: string, id: string): Promise<StoredProposal | null>;
  /** The app's own save (cashflow_apply_changes): false when the job changed since the version given. */
  applyChanges(userId: string, changes: unknown[]): Promise<boolean>;
  /** The account's jobs exactly as they are saved, each with its version (keeping their pictures: `withPhotosKept` below). */
  savedJobs?(userId: string): Promise<{ jobs: Record<string, unknown>[]; versions: Record<string, number> }>;
  memories(userId: string): Promise<MemoryRow[]>;
  remember(userId: string, kind: string, value: string, limit: number): Promise<void>;
  /** Memory v2 (20261025090000_ai_learning.sql): save or replace one memory with its history; evict the given rows. */
  saveMemory?(userId: string, input: { kind: string; value: string; source: 'explicit' | 'correction'; channel: 'app' | 'line'; replace?: MemoryRow & { version?: number }; evict?: MemoryRow[] }): Promise<string | null>;
  /** Delete these memories of this user (the user asked), with their history's text. Returns how many. */
  forgetMemories?(userId: string, rows: MemoryRow[], channel: 'app' | 'line'): Promise<number>;
  /** The memories one message used: last used now (retention, least used go first). */
  touchMemories?(userId: string, ids: string[]): Promise<void>;
  /** A correction the user confirmed, for the account's correction history (package B). */
  saveCorrection?(userId: string, input: LearnPair & { proposalId: string; memoryId: string | null }): Promise<void>;
  /** The answers this subject was corrected to in the last 60 days, newest first. */
  recentCorrections?(userId: string, domain: CorrectionDomain, subject: string): Promise<string[]>;
  /** Feature knowledge signals for the owner's report (package D). */
  saveSignals?(userId: string, signals: KnowledgeSignal[], channel: 'app' | 'line', promptVersion: string): Promise<void>;
  /** Why the request went to which model, per-model cost and the outcome, on its usage row (routing V2). */
  saveRouting?(userId: string, requestId: string, routing: RoutingRecord): Promise<void>;
  /** The app chat's latest turns since then, from one conversation, newest last (package E). */
  recentAppTurns?(userId: string, sinceIso: string): Promise<{ turns: ChannelTurn[]; lastAt: number | null }>;
  /** This account's cards still waiting for confirmation, prepared since then (package E). */
  pendingProposals?(userId: string, sinceIso: string): Promise<StoredProposal[]>;
  /** The name on the account (its profile), the name เลขา calls the user by (owner, 2026-10-27). */
  accountName?(userId: string): Promise<string | null>;
}

/** 'YYYY-MM' in Bangkok: the calendar month, for admins (no renewal date). */
export const tokenCycle = (now = new Date()) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 7);

const BANGKOK = 7 * 3600_000;
/** The same day of the month as the anchor, `months` later (31 Jan + 1 month = 28/29 Feb). Bangkok dates. */
function shiftMonths(anchor: { y: number; m: number; d: number }, months: number) {
  const first = new Date(Date.UTC(anchor.y, anchor.m + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(anchor.d, last)) - BANGKOK);
}

/**
 * Pro tokens renew every month on the renewal day (owner's choice, 2026-10-24): a plan renewing on the 15th resets
 * on the 15th of every month, also for 6-month and yearly plans. Returns the cycle's start date (Bangkok, the key
 * the usage rows are filed under) and when the next one starts.
 */
export function renewalCycle(periodEnd: string, now = new Date()): { cycle: string; resetsAt: Date } {
  const end = new Date(new Date(periodEnd).getTime() + BANGKOK);
  const anchor = { y: end.getUTCFullYear(), m: end.getUTCMonth(), d: end.getUTCDate() };
  // Months from the anchor back (negative) or forward to the cycle that contains now.
  let k = (now.getUTCFullYear() - anchor.y) * 12 + (now.getUTCMonth() - anchor.m) + 1;
  while (shiftMonths(anchor, k).getTime() > now.getTime()) k -= 1;
  while (shiftMonths(anchor, k + 1).getTime() <= now.getTime()) k += 1;
  const start = shiftMonths(anchor, k);
  return { cycle: new Date(start.getTime() + BANGKOK).toISOString().slice(0, 10), resetsAt: shiftMonths(anchor, k + 1) };
}

/**
 * The last renewal month a Pro period paid for: the one that ends on the day the period ends. Tokens renew at 00:00
 * Bangkok on the renewal day, so the moment just before the period's end can already sit in a month it never paid for.
 */
export function lastPaidCycle(periodEnd: string): string {
  const local = new Date(Date.parse(periodEnd) + BANGKOK);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BANGKOK;
  return renewalCycle(periodEnd, new Date(dayStart - 1)).cycle;
}

/**
 * Pro the owner gives by hand (an admin grant, no end date) does not refill (owner, 2026-10-30: "คนที่ให้ Pro เองไม่รี"):
 * one allowance, used up = used up. Its use is filed under the month it started counting, so what was used in October
 * 2026 still counts; the usage table's cycle_key accepts 'YYYY-MM'.
 */
export const GRANT_TOKEN_BUCKET = '2026-10';

export interface PlanInfo {
  plan: AssistantPlan; periodEnd?: string | null;
  /** A paid plan that is Plus (shared/plans.ts): เลขา chats as on Pro, on Plus's allowance, and tells Plus's limits. */
  tier?: 'plus';
  /** Tokens a month for the plan this account paid for (shared/proTokens.ts); none = the default allowance. */
  tokens?: number;
  /** A trial counted in a bucket of its own (testers.ts): the usage table's cycle key. */
  bucket?: string;
  /** Tokens the owner gave this account (shared/tokenGrants.ts): each is added to the cycle it was given in. */
  grants?: { tokens: number; at: string }[];
  /** The account uses เลขา only because of given tokens (no plan of its own). */
  granted?: true;
  /** A new account's free tokens (signupTokens.ts). */
  signup?: true;
  /** An account without Pro on the free monthly allowance (services/lineFirst.ts). */
  free?: true;
  /** A new account's week of Pro (shared/trial.ts WEEK_TRIAL_FROM): everything Pro has. */
  week?: true;
  /** That account is in its first week (shared/firstWeek.ts): nothing mentions the plans by itself. */
  fresh?: true;
}
/** Words with pictures in the app's chat that mean "these are slips" (the short read takes them). */
const APP_SLIP_WORDS = /สลิป|ใบเสร็จ|บิล|โอน|จ่าย|รายจ่าย|บันทึก|จด|ลง|เก็บ|slip|receipt/i;
const asPlan = (value: AssistantPlan | PlanInfo): PlanInfo => (typeof value === 'string' ? { plan: value } : value);

/**
 * Given tokens counted in a cycle (owner, 2026-11-04): an allowance that never refills (the trial, a tester, Pro given by
 * hand, given tokens alone) takes every grant; a monthly one takes the grants given in the month that is running, so what
 * is left of them goes when the month renews, as the month's own tokens do.
 */
function grantBonus(grants: PlanInfo['grants'], counts: (at: Date) => boolean): number {
  let total = 0;
  for (const grant of grants ?? []) {
    const at = new Date(grant.at);
    if (Number.isFinite(at.getTime()) && Number.isInteger(grant.tokens) && grant.tokens > 0 && counts(at)) total += grant.tokens;
  }
  return total;
}

/**
 * Limits for a plan: Pro has a monthly token allowance (by the plan paid for, else the default), the trial one small
 * allowance for the whole trial. Admins get the default Pro allowance for the calendar month (owner, 2026-10-27:
 * "จำกัดโทเค็นแอดมิน ... เอาเท่ากับยูเซอร์"), so using เลขา costs them what it costs a member and shows whether it is enough.
 */
export function allowance(value: AssistantPlan | PlanInfo, config: AiConfig, now = new Date()) {
  const { plan, periodEnd, tokens, bucket, grants } = asPlan(value);
  const all = () => grantBonus(grants, () => true);
  // The trial: one allowance that never refills; a tester's in its own bucket with its own amount (testers.ts).
  // A plain trial never takes a plan's tokens; only a tester's own bucket carries its own amount.
  if (plan === 'trial') return { cycle: bucket ?? 'trial', resetsAt: null, tokenLimit: (bucket && tokens !== undefined ? tokens : config.trialTokens) + all(), requestLimit: null };
  if (plan === 'lapsed') {
    // Pro has ended (owner, 2026-10-28: "ถ้าหมดโปรไป เขายังเหลือ 500 โทเค็น ให้เขาใช้จนหมดก่อน"): the last paid month's
    // allowance, with what was used in it; nothing renews until Pro does. Tokens given in that month or since are added.
    const ended = periodEnd ? Date.parse(periodEnd) : NaN;
    if (!Number.isFinite(ended)) return { cycle: 'lapsed', resetsAt: null, tokenLimit: 0, requestLimit: null };
    const cycle = lastPaidCycle(periodEnd!);
    const bonus = grantBonus(grants, at => at.getTime() >= ended || renewalCycle(periodEnd!, at).cycle === cycle);
    return { cycle, resetsAt: null, tokenLimit: (tokens ?? config.proTokensPerCycle) + bonus, requestLimit: null };
  }
  const month = () => {
    const local = new Date(now.getTime() + BANGKOK);
    return { cycle: tokenCycle(now), resetsAt: new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - BANGKOK) };
  };
  // Pro given by hand: one allowance that never refills (see GRANT_TOKEN_BUCKET).
  if (plan === 'pro' && !periodEnd) return { cycle: GRANT_TOKEN_BUCKET, resetsAt: null, tokenLimit: (tokens ?? config.proTokensPerCycle) + all(), requestLimit: null };
  const period = plan === 'pro' && periodEnd ? renewalCycle(periodEnd, now) : month();
  if (plan === 'admin') {
    // A reset (AI_ADMIN_TOKENS_RESET_AT) counts admins' use from then on in a bucket of its own, named after the reset's
    // Bangkok day: the usage table accepts 'YYYY-MM-DD' keys, and admins have no renewal-day cycles. What was used before
    // stays recorded under the month, so costs and reports keep it.
    const reset = config.adminTokensResetAt;
    const fresh = reset !== undefined && reset <= now.getTime() && tokenCycle(new Date(reset)) === period.cycle;
    const cycle = fresh ? new Date(reset + BANGKOK).toISOString().slice(0, 10) : period.cycle;
    // Given tokens count in the calendar month they were given; with a reset, only those given since it.
    const bonus = grantBonus(grants, at => tokenCycle(at) === period.cycle && (!fresh || at.getTime() >= reset!));
    return { ...period, cycle, tokenLimit: config.proTokensPerCycle + bonus, requestLimit: null };
  }
  const bonus = periodEnd ? grantBonus(grants, at => renewalCycle(periodEnd, at).cycle === period.cycle) : 0;
  return { ...period, tokenLimit: (tokens ?? config.proTokensPerCycle) + bonus, requestLimit: null };
}

export const thaiDay = (date: Date) => {
  const local = new Date(date.getTime() + BANGKOK);
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${local.getUTCDate()} ${months[local.getUTCMonth()]} ${local.getUTCFullYear() + 543}`;
};

const NO_ACCESS = 'เลขากระรอกเป็นสิทธิ์ของสมาชิก Pro';

// Unlimited เลขา with a hidden fair use (owner, 2026-12-03: "ทำให้เขาใช้ได้ไม่จำกัด ... ตัวไหนที่ต้องใช้ความฉลาดของน้อง AI ก็ให้
// มันใช้ในส่วนนั้น"): no monthly allowance stops anyone; past this many model-answered turns in a Bangkok day, the rest of
// the day is rules only (recording, slips within the plan, ready answers, confirming). Admins have none.
export const DAILY_AI_TURNS = { free: 50, plus: 150, pro: 300 } as const;
/** Money cards of one answer saved in this run; more than this go through entrySave.ts (one save is about six outside calls). */
const MONEY_SAVED_HERE = 2;
/** The heavy work a Free account leaves to Plus and Pro: analysis, research on the web, long reads, statements. */
// Analysis and web questions on Free get a short answer from the light model and one line about the plans since 2026-12-05
// (shared/aiBrain.ts); long reads and statements still stay with Plus and Pro.
export const FREE_HEAVY_ROUTES = new Set(['long_context', 'statements']);
const FREE_HEAVY_TEXT = 'การวิเคราะห์หรือสรุปเชิงลึกแบบนี้ใช้ได้ในแพ็กเกจ Plus และ Pro ครับ ส่วนการบันทึกงาน รายจ่าย บิล สลิป และถามยอดง่าย ๆ ใช้ได้ตามปกติ';
const DAILY_TEXT = 'วันนี้เลขาตอบคำถามทั่วไปครบแล้ว พรุ่งนี้ใช้ได้ตามปกติ ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ เช่น ค่ากาแฟ 60 ยังใช้ได้เลย';
export const bangkokDayStart = (now: Date) => { const local = new Date(now.getTime() + BANGKOK); return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BANGKOK); };
/** The plan's brain (shared/aiBrain.ts): Free accounts and a Pro that ended think as Free; Plus as Plus; Pro, admins, the
 *  trial, testers and given tokens as Pro. */
export function brainTierOf(value: AssistantPlan | PlanInfo): BrainTier {
  const info = asPlan(value);
  if (info.plan === 'admin') return 'pro';
  if (info.plan === 'pro') return info.tier === 'plus' ? 'plus' : 'pro';
  if (info.free || info.plan === 'lapsed') return 'free';
  return 'pro';
}
const brainDay = (now: Date) => new Date(now.getTime() + BANGKOK).toISOString().slice(0, 10);
const bangkokMonthStart = (now: Date) => { const local = new Date(now.getTime() + BANGKOK); return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - BANGKOK); };
/** The line under a held answer, once a day (owner-approved wording, 2026-12-05). */
export function brainNote(limited: 'free' | 'deep_used', channel: 'app' | 'line'): string {
  const where = channel === 'line' ? ' ดูรายละเอียดแพ็กเกจได้ในแอป' : '';
  return limited === 'free'
    ? `ℹ️ การวิเคราะห์แบบละเอียดและการเช็กข้อมูลล่าสุดจากเว็บ ใช้ได้ในแพ็กเกจ Plus และ Pro${where}`
    : `ℹ️ เดือนนี้ใช้โหมดคิดละเอียดครบ ${AI_BRAIN.plus.deepPerMonth} ครั้งแล้ว ครั้งนี้เลขาตอบด้วยโหมดปกติ โหมดคิดละเอียดกลับมาวันที่ 1 หรือใช้ได้ทุกครั้งในแพ็กเกจ Pro${where}`;
}
function dailyTier(value: AssistantPlan | PlanInfo): keyof typeof DAILY_AI_TURNS | null {
  const info = asPlan(value);
  if (info.plan === 'admin') return null;
  if (info.plan === 'pro') return info.tier === 'plus' ? 'plus' : 'pro';
  // The week of Pro: 150 a day, far past real use, so one new account cannot run up the AI bill.
  return info.week ? 'plus' : 'free';
}
export function refuse(reason: 'tokens' | 'requests' | 'daily_cap', resetsAt: Date | null, trial = false, lapsed = false, signup = false): never {
  // A new account's free tokens (signupTokens.ts) are gone: said as what they were, with the way on.
  if (reason === 'tokens' && signup) throw new HttpError(402, 'เลขาตอบคำถามทั่วไปครบสิทธิ์ของบัญชีใหม่แล้ว ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ ยังใช้ได้ตามปกติ หรืออัปเกรดเป็น Plus หรือ Pro', 'ai_trial_used');
  // Free tokens used up: said without the word ทดลองใช้ (owner, 2026-10-30: customers never see a trial).
  if (reason === 'requests' || (reason === 'tokens' && trial)) throw new HttpError(402, 'เดือนนี้เลขาตอบคำถามทั่วไปครบสิทธิ์ของบัญชีฟรีแล้ว ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ เช่น ค่ากาแฟ 60 ยังใช้ได้ตามปกติ หรืออัปเกรดเป็น Plus หรือ Pro', 'ai_trial_used');
  if (reason === 'tokens' && lapsed) throw new HttpError(402, 'เลขาตอบคำถามทั่วไปครบสิทธิ์ที่เหลือจาก Pro แล้ว ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ ยังใช้ได้ตามปกติ ต่ออายุเพื่อให้เลขาตอบคำถามได้ทุกเดือน', 'ai_tokens_used');
  // With no refill date (Pro given by hand): said plainly, with where to ask for more.
  if (reason === 'tokens' && !resetsAt) throw new HttpError(402, 'เลขาตอบคำถามทั่วไปครบสิทธิ์ที่ได้รับแล้ว ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ ยังใช้ได้ตามปกติ', 'ai_tokens_used');
  if (reason === 'tokens') throw new HttpError(402, `เลขาตอบคำถามทั่วไปครบสำหรับรอบนี้แล้ว ใช้ได้อีกครั้งวันที่ ${thaiDay(resetsAt!)} ส่งบิล สลิป หรือพิมพ์บันทึกสั้น ๆ ยังใช้ได้ตามปกติ`, 'ai_tokens_used');
  throw new HttpError(503, 'เลขากระรอกพักการใช้งานชั่วคราว กรุณาลองใหม่ภายหลัง', 'ai_daily_cap');
}

/** One burst limit per account for เลขา messages, shared by the app and LINE (same scope and key). */
export const MESSAGE_RATE = { scope: 'assistant-message', limit: 20, seconds: 60 } as const;

export interface UsageStatus { enabled: boolean; plan: AssistantPlan; tokensLeft: number | null; trialLeft: number | null; resetsAt: string | null; tokenLimit: number | null; requestLimit: number | null }
export async function usageStatus(db: AssistantDb, config: AiConfig, userId: string, value: AssistantPlan | PlanInfo, now = new Date()): Promise<UsageStatus> {
  const { plan } = asPlan(value);
  if (!config.enabled || plan === 'none') return { enabled: config.enabled, plan, tokensLeft: null, trialLeft: null, resetsAt: null, tokenLimit: null, requestLimit: null };
  const limits = allowance(value, config, now);
  const used = await db.usage(userId, limits.cycle);
  const left = limits.tokenLimit === null ? null : Math.max(0, limits.tokenLimit - used.tokens);
  // Pro ended and its last month's allowance is gone: an ordinary account again, which still has เลขา for recording, slips
  // and the ready answers (owner, 2026-12-03), like every Free account.
  if (plan === 'lapsed' && !left) return { enabled: true, plan: 'trial', tokensLeft: 0, trialLeft: null, resetsAt: null, tokenLimit: 0, requestLimit: null };
  return {
    enabled: true, plan,
    tokensLeft: left,
    trialLeft: limits.requestLimit === null ? null : Math.max(0, limits.requestLimit - used.requests),
    resetsAt: limits.resetsAt ? limits.resetsAt.toISOString() : null,
    tokenLimit: limits.tokenLimit, requestLimit: limits.requestLimit,
  };
}

export interface MessageInput { text: string; history?: ChatTurn[]; pageName?: string; channel?: 'app' | 'line'; attachment?: ChatFile; attachments?: ChatFile[];
  /** Typed in the app's LINE room (2026-12-15): the history is LINE's own memory already, so nothing is carried from LINE. */
  room?: 'line';
  /** LINE, one picture or PDF sent by itself: a transfer slip of money paid out is read the short way (slipFast.ts). */
  slipFast?: boolean }
export interface MessageDeps {
  config: AiConfig; providers?: Partial<Record<ProviderName, Provider>>; fetchImpl?: typeof fetch; now?: Date; signal?: AbortSignal;
  /** A provider answered with a billing problem (out of credit, billing, over quota): tell the owner at once. Best effort. */
  onBillingIssue?: (issues: NonNullable<RoutingRecord['billing']>) => Promise<unknown>;
  /** The chat's live steps (2026-11-04): what the model is doing, as it happens. */
  onProgress?: (event: AssistantProgress) => void;
  /** LINE's payment QR maker (tests stand in for services/lineQr.ts paymentQrFor). */
  paymentQr?: (amount: number | null, note?: string) => Promise<{ imageUrl?: string; text: string }>;
}
export interface MessageResult extends Pick<AssistantReply, 'text' | 'cards' | 'route' | 'tokens' | 'memo' | 'slipAsk' | 'certs'> { tokensLeft: number | null; trialLeft: number | null;
  /** Every picture had nothing to do with money (slipFast.ts level 1): nothing was prepared, LINE drops the kept picture. */
  notMoney?: true;
  /** The model did not take this message: the day's fair use is used up (the text says so). LINE lets its rules take a paste then. */
  unavailable?: 'daily' }

/** How many more bills than this turn's the month's count must have room for before a slip is read ahead of the count (the
 *  other pictures of a set counted at the same moment). Free (10 a month) reads ahead up to its fifth bill; a set arriving
 *  past that may pay for a few reads the count then refuses, a few satang each, never charged to the account. */
const SLIP_READ_SPARE = 4;

export async function handleMessage(db: AssistantDb, deps: MessageDeps, userId: string, value: AssistantPlan | PlanInfo, input: MessageInput): Promise<MessageResult> {
  const { config } = deps;
  const { plan } = asPlan(value);
  if (!config.enabled) throw new HttpError(503, 'เลขากระรอกยังไม่เปิดให้ใช้งาน', 'ai_disabled');
  if (plan === 'none') throw new HttpError(403, NO_ACCESS, 'ai_pro_only');
  const limits = allowance(value, config, deps.now);
  const requestId = randomUUID();
  // What the model's turn reads besides the account, started together with the reservation instead of one after another
  // (owner, 2026-12-22: "บันทึกงานมันแอบจะช้าในไลน์"). A typed message only: a picture's short read needs none of them.
  const typed = turnFiles(input).length === 0;
  const tier = dailyTier(value);
  const usedTodayRead = tier && db.aiTurnsSince ? db.aiTurnsSince(userId, bangkokDayStart(deps.now ?? new Date()).toISOString()).catch(() => 0) : Promise.resolve(0);
  const smartForLightRead = typed && db.smartForLight ? db.smartForLight().catch(() => false) : null;
  const deepCapEarly = AI_BRAIN[brainTierOf(value)].deepPerMonth;
  const deepUsedRead = typed && deepCapEarly && db.deepTurnsSince
    ? db.deepTurnsSince(userId, bangkokMonthStart(deps.now ?? new Date()).toISOString()).catch(() => 0) : null;
  let reserved = await db.reserve({ userId, cycle: limits.cycle, requestId, tokens: limits.requestLimit !== null ? 0 : RESERVE_TOKENS,
    tokenLimit: limits.tokenLimit, requestLimit: limits.requestLimit, dailyCapUsd: config.dailyCostCapUsd });
  // Past the hidden AI allowance (owner, 2026-12-03: "ต้องให้เขาใช้เหมือนเดิม เพราะว่าเราต้องบันทึกบิลในเลขากระรอก"): recording by rules,
  // slips within the plan's count, the ready answers and confirming cards all go on; only an open question for the model
  // stops (below). The turn keeps a usage row without a limit, so what a slip read costs is still counted, and charges 0.
  let over: 'tokens' | 'requests' | null = null;
  if (!reserved.ok && (reserved.reason === 'tokens' || reserved.reason === 'requests')) {
    over = reserved.reason;
    reserved = await db.reserve({ userId, cycle: limits.cycle, requestId, tokens: 0, tokenLimit: null, requestLimit: null, dailyCapUsd: config.dailyCostCapUsd });
  }
  // The monthly allowance no longer stops the model (2026-12-03): it only stays the usage record. The day's fair use does.
  const usedToday = await usedTodayRead;
  const dailyOver = Boolean(tier && usedToday >= DAILY_AI_TURNS[tier]);
  if (!reserved.ok) refuse(reserved.reason, limits.resetsAt, plan === 'trial' && !asPlan(value).granted, plan === 'lapsed', Boolean(asPlan(value).signup));
  // Hard stop before the start (cost brief, phase 4/7): a request that could take the app past its daily cap is refused
  // now, instead of being started and cut off. Sonnet requests can reach about $0.12 (a first-of-the-hour cache write).
  if (reserved.spentTodayUsd !== undefined && config.dailyCostCapUsd > 0) {
    const smartPossible = Boolean(config.smartModel && config.anthropicKey)
      && decideRoute({ text: input.text, history: input.history, hasAttachment: turnFiles(input).length > 0 }, config.routingPolicy ?? 'v2').tier === 'smart';
    const worst = smartPossible ? 0.12 : 0.02;
    if (reserved.spentTodayUsd + worst > config.dailyCostCapUsd) {
      await db.settle({ userId, requestId, tokens: 0, costUsd: 0, model: null, route: null, promptVersion: null, release: true }).catch(() => undefined);
      console.warn('ai: daily cap reached before start', { spentTodayUsd: reserved.spentTodayUsd, capUsd: config.dailyCostCapUsd });
      refuse('daily_cap', limits.resetsAt);
    }
    if (reserved.spentTodayUsd >= config.dailyCostCapUsd * (config.softBudgetShare ?? 0.8)) {
      // Soft alert in the Worker logs; the gateway also stops optional Sonnet use for this request.
      console.warn('ai: daily spend past the soft budget', { spentTodayUsd: reserved.spentTodayUsd, capUsd: config.dailyCostCapUsd });
    }
  }

  let reply: AssistantReply;
  let preset: ReturnType<typeof presetAnswer> = null;
  let record: Awaited<ReturnType<typeof presetRecord>> = null;
  let paid: Awaited<ReturnType<typeof presetPayment>> = null;
  let guessUsd = 0;
  let selected: ReturnType<typeof selectMemories> | undefined;
  // The way this user types, learned before this message (shared/talkStyle.ts); null when nothing is to be learned from it.
  let talkBefore: TalkLearned | null = null;
  let chosenTalk: string | undefined;
  let talkAsked: TalkMode | null = null;
  const started = Date.now();
  // When the model's turn began and how long it took, for the LINE timing line below (numbers only, never words).
  let modelAt = 0;
  let modelMs = 0;
  // The kind each card of this answer was prepared as, so what is being recorded is saved at once when the user says so.
  const preparedKinds = new Map<string, Proposal['kind']>();
  // ...and its record, to tell money (saved at once, autoSave.ts) from the rest.
  const preparedRecords = new Map<string, Record<string, unknown> | null>();
  const channel = input.channel === 'line' ? 'line' as const : 'app' as const;
  // This turn's files as counted (fileReads.ts): the count before, to give back if the read breaks, and the bills after.
  let fileTier: PlanTier | null = null;
  let readsBefore: FileReads | null = null;
  let giveBack: () => Promise<void> = async () => undefined;
  let billsAfter: number | null = null;
  let notMoney = false;
  // One file in LINE that is a ใบ 50 ทวิ, read by เลขา because the account has no job yet: LINE keeps it as a certificate.
  let certHint: NonNullable<AssistantReply['certs']> = [];
  // Jobs still to deliver, for the line under a board just set up (boardTools.ts).
  let hasOpenJobs = false;
  try {
    const nowMs = (deps.now ?? new Date()).getTime();
    // The short slip read: one picture in LINE, or up to five pictures in the app's chat sent with no words or with words
    // about slips (owner, 2026-12-03: the cost of a slip read in the app chat was several times LINE's).
    const turnPictures = turnFiles(input);
    const appSlips = channel === 'app' && turnPictures.length > 0 && turnPictures.length <= 5 && turnPictures.every(file => !isTextFile(file))
      && (!input.text.trim() || APP_SLIP_WORDS.test(input.text));
    // LINE: one picture, or a set of up to five sent at once (owner, 2026-12-08: a client's slip finds its job in LINE too,
    // "ต้องทำในไลน์ด้วย"), each read the short way like the app's.
    const slipFiles = input.slipFast && channel === 'line' && turnPictures.length >= 1 && turnPictures.length <= 5 ? turnPictures : appSlips ? turnPictures : [];
    const slipReady = Boolean(slipFiles.length && slipFiles.every(file => !isTextFile(file)) && config.anthropicKey && config.smartModel && /^claude/i.test(config.smartModel));
    const recentTurns = () => (db.recentAppTurns ? db.recentAppTurns(userId, new Date(nowMs - CONTINUE_WINDOW_MS).toISOString()).catch(() => undefined) : Promise.resolve(undefined));
    const [{ user, versions, absentRecords }, accountName, ...early] = await Promise.all([db.loadAccount(userId),
      db.accountName ? db.accountName(userId).catch(() => null) : Promise.resolve(null),
      slipReady ? Promise.resolve(null) : db.memories(userId), slipReady ? Promise.resolve(null) : recentTurns()] as const);
    if (user.user_id !== userId) throw new HttpError(403, 'ข้อมูลบัญชีไม่ตรงกับผู้ใช้งาน', 'ai_account_mismatch');
    hasOpenJobs = (user.jobs ?? []).some(job => (job as { isPosted?: boolean }).isPosted === false);
    const noted = (proposal: Parameters<ProposalStore['save']>[0]) => {
      preparedKinds.set(proposal.id, proposal.kind);
      preparedRecords.set(proposal.id, proposal.record ?? null);
      return { ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) };
    };
    const proposals: ProposalStore = { save: proposal => db.saveProposal(noted(proposal)),
      // A list เลขา read (propose_add_records): its cards in one write, so a long list stays inside the run's outside calls.
      ...(db.saveProposals ? { saveMany: list => db.saveProposals!(list.map(noted)) } : {}) };
    // One picture sent in LINE (owner, 2026-12-03: slips must be saved faster and for sure): read once into fixed fields,
    // then prepared by code. Anything but a slip of money paid out, or a read that fails, goes to เลขา below as before; what
    // the read cost is charged either way.
    // Files are counted against the plan (fileReads.ts, owner 2026-12-03): bills and slips, Excel files. Past the month's
    // count the turn is answered with what the plan allows, and nothing is read.
    const files = turnFiles(input);
    // A PDF counts one bill per page and each plan reads at most so many pages of one (owner, 2026-12-04).
    const { longestPdf, ...adding } = countTurnFiles(files);
    const reads = fileReadsOf(user.notif_settings, deps.now ?? new Date());
    fileTier = tierOfPlanInfo(asPlan(value));
    const tierNow = fileTier;
    const refusalOf = (current: FileReads) => pdfPagesRefusal(tierNow, longestPdf) ?? fileReadsRefusal(tierNow, current, adding, Boolean(longestPdf));
    const countedOf = (current: FileReads) => ({ ...current, bills: current.bills + adding.bills, excel: current.excel + adding.excel });
    let filesRefused = files.length ? refusalOf(reads) : null;
    // The short slip read, started before the month's count is raised when the count stored has room to spare: pictures sent
    // together raise it one run at a time, and their reads waited in that line, up to two seconds for the last of eight (owner,
    // 2026-12-21: "บันทึกขึ้นการ์ดมาแบบที่กูไม่ต้องรอนาน"). Near the limit the count comes first, so nothing past it is read.
    let readsAt = 0;
    const readSlips = () => {
      readsAt = Date.now();
      return Promise.all(slipFiles.map(file => slipFast({ user, accountName, file, apiKey: config.anthropicKey!, model: config.smartModel!, tokenUsd: config.tokenUsd, now: deps.now ?? new Date(),
        execute: createToolbox({ user, proposals, memory: { remember: async () => undefined }, now: deps.now, channel, choices: true }),
        provider: deps.providers?.anthropic, fetchImpl: deps.fetchImpl, signal: deps.signal, cert: channel === 'line' })
        .catch(() => { console.warn('assistant: the short slip read failed, เลขา reads it instead'); return null; })));
    };
    const roomy = slipReady && !filesRefused && !refusalOf({ ...reads, bills: reads.bills + SLIP_READ_SPARE });
    const earlyReads = roomy ? readSlips() : null;
    if (files.length && !filesRefused && db.changeFileReads) {
      // Pictures sent together in LINE each run at the same moment: the count is checked and raised by one run at a time,
      // from the count stored now, so the month's limit holds however many arrive at once.
      let refusedNow: string | null = null;
      const fresh = await db.changeFileReads(userId, current => { refusedNow = refusalOf(current); return refusedNow ? null : countedOf(current); })
        .catch(() => null);
      if (refusedNow) filesRefused = refusedNow;
      else if (fresh) { readsBefore = fresh; if (adding.bills) billsAfter = countedOf(fresh).bills; }
      else console.error('ai: file reads not counted');
    } else if (files.length && !filesRefused) {
      const counted = countedOf(reads);
      await db.saveFileReads?.(userId, counted).then(() => { readsBefore = reads; if (adding.bills) billsAfter = counted.bills; },
        () => console.error('ai: file reads not counted'));
    }
    // What this run added, taken off again (a read that broke, or pictures with nothing about money): only this run's own.
    giveBack = async () => {
      if (!readsBefore) return;
      const before = readsBefore;
      readsBefore = null;
      if (db.changeFileReads) await db.changeFileReads(userId, current => ({ ...current, bills: Math.max(0, current.bills - adding.bills), excel: Math.max(0, current.excel - adding.excel) }));
      else await db.saveFileReads?.(userId, before);
    };
    let slipTry: { reply: AssistantReply | null; costUsd: number } | null = null;
    let slipWarningsOne: string[] = [];
    if (slipReady && !filesRefused) {
      const counted = Date.now();
      const slipReads = await (earlyReads ?? readSlips());
      const costUsd = slipReads.reduce((sum, read) => sum + (read?.costUsd ?? 0), 0);
      // How long before the short read started and how long it took (owner, 2026-12-21: "กว่าจะบันทึกได้คือใช้เวลานานมาก").
      console.info('assistant: slip read', { beforeMs: readsAt - started, countMs: counted - started, readMs: Date.now() - readsAt, early: Boolean(earlyReads), pictures: slipFiles.length, answered: slipReads.filter(read => read?.reply).length });
      const done = slipReads.every(read => read?.reply) ? slipReads.map(read => read!.reply!) : null;
      slipWarningsOne = slipFiles.length === 1 ? slipReads[0]?.check?.warnings ?? [] : [];
      const strays = slipReads.filter(read => read?.notMoney).length;
      notMoney = strays > 0 && strays === slipReads.length;
      // Pictures with nothing about money are not counted against the month's bills (owner, 2026-12-05).
      if (notMoney && readsBefore) { await giveBack().catch(() => undefined); billsAfter = null; }
      const papers = done?.filter((_, at) => !slipReads[at]?.notMoney) ?? [];
      // Money-in slips asked about (which job, or what the income is): the typed answer is saved by code, one slip at a time.
      const asks = done ? slipReads.flatMap(read => (read?.pending ? [read.pending] : [])) : [];
      if (asks.length) await db.keepSlipIncome?.(userId, { at: new Date(nowMs).toISOString(), items: asks }).catch(() => console.error('ai: the slip question was not kept'));
      const suspicious = papers.some(item => item.text === SUSPICIOUS_TEXT);
      // ใบ 50 ทวิ among them (LINE): not slips, nothing prepared; LINE keeps each with its job (lineVaultChat.ts).
      const certs = done ? slipReads.flatMap((read, at) => (read?.cert ? [{ at, ...read.cert }] : [])) : [];
      const slips = papers.length - certs.length;
      if (slipFiles.length === 1 && slipReads[0]?.cert && !slipReads[0].reply) certHint = [{ at: 0, ...slipReads[0].cert }];
      // Every picture a slip of money paid out: their cards together. Otherwise เลขา reads them all, as before.
      slipTry = { costUsd, reply: !done ? null : done.length === 1 ? done[0] : {
        ...done[0], text: notMoney ? NOT_MONEY_TEXT : !slips && certs.length ? CERT_TEXT
          : `อ่านสลิปแล้ว ${slips} ใบ ${papers.some(item => item.routing?.reason?.startsWith('slip_income')) ? 'เตรียมรายการให้ครับ' : 'เตรียมรายจ่ายให้ครับ'}${strays ? ` อีก ${strays} รูปไม่ใช่สลิปหรือเอกสารการเงิน เลยไม่ได้บันทึก` : ''}${suspicious ? ' บางใบตรวจเบื้องต้นพบจุดน่าสงสัย ตรวจบนการ์ดก่อนยืนยันนะครับ' : ''}${asks.length ? `\n\n${askIncomeText(asks[0])}` : ''}`,
        // LINE keeps each card with the picture it was read from, to attach that picture when it is saved (lineVaultChat.ts).
        cards: done.flatMap((item, at) => (channel === 'line' ? item.cards.map(card => ({ ...card, slipFileAt: at })) : item.cards)),
        ...(channel === 'line' && asks.length ? { slipAsk: askIncomeText(asks[0]) } : {}),
        ...(certs.length ? { certs } : {}),
        costUsd, billableUsd: costUsd, tokens: done.reduce((sum, item) => sum + item.tokens, 0),
        routing: { ...done[0].routing!, proposal_ids: done.flatMap(item => item.routing?.proposal_ids ?? []) } as AssistantReply['routing'] } };
    }
    // What only เลขา's own answer needs (the account's memories, the app's recent turns) is read when the short path did not
    // take the slip: two calls fewer for every saved slip (the server allows 50 for one message).
    let memories = early[0] ?? [];
    let appRecent = early[1] ?? undefined;
    if (slipReady && !slipTry?.reply) [memories, appRecent] = await Promise.all([db.memories(userId), recentTurns()]);
    // Memory v2 (owner, 2026-10-25): the same thing said again replaces the old one, over 40 the least used go, and
    // every change is kept in the memory's history. Before the migration runs, the old save is used.
    let current: MemoryRow[] = memories;
    const memory: MemoryStore = {
      remember: async (owner, kind, value) => {
        if (!db.saveMemory) { await db.remember(owner, kind, value, MEMORY_LIMIT); return { ok: true }; }
        const replace = replacedMemory(current, kind as MemoryKind, value);
        const stamp = new Date().toISOString();
        const next = replace ? current.map(row => (row.id === replace.id ? { ...row, value, updated_at: stamp } : row)) : [{ id: 'new', kind, value, updated_at: stamp }, ...current];
        const evict = overLimit(next).filter(row => row.id !== 'new');
        const id = await db.saveMemory(owner, { kind, value, source: 'explicit', channel, ...(replace ? { replace } : {}), ...(evict.length ? { evict } : {}) });
        current = next.filter(row => !evict.includes(row)).map(row => (row.id === 'new' ? { ...row, id: id ?? 'new' } : row));
        return { ok: true, replaced: Boolean(replace) };
      },
      list: async () => current.filter(row => row.id !== 'new'),
      forget: async (owner, rows) => {
        if (!db.forgetMemories) return 0;
        const count = await db.forgetMemories(owner, rows, channel);
        current = current.filter(row => !rows.some(gone => gone.id === row.id));
        return count;
      },
    };
    selected = selectMemories(memories, input.text, undefined, { hasAttachment: turnFiles(input).length > 0 });
    // How to talk to this user (owner, 2026-12-05): the mode they chose, or what was learned from the way they type.
    const talkState = (user.notif_settings ?? {}) as Record<string, unknown>;
    const talkMode: TalkMode = isTalkMode(talkState.talkMode) ? talkState.talkMode : 'auto';
    const learnedTalk = readLearned(talkState.talkLearned);
    if (!turnFiles(input).length) talkBefore = learnedTalk;
    const talkLine = talkInstruction(talkMode, learnedTalk);
    // A chosen mode is its own TALK MODE line in the prompt (it replaces VOICE's tone rules); what was learned stays a hint
    // in COMMUNICATION PROFILE (owner, 2026-12-06: the modes must sound clearly different).
    if (talkMode !== 'auto') chosenTalk = talkLine;
    else selected = { ...selected, communicationProfile: [talkLine, selected.communicationProfile].filter(Boolean).join(' · ') };
    talkAsked = !turnFiles(input).length && db.saveTalk ? talkModeRequest(input.text) : null;
    // Package E: a task left unfinished in the other channel continues here (crossChannel.ts).
    const lineState = user.notif_settings as { chatHistory?: { role: 'user' | 'assistant'; text: string }[]; chatHistoryUpdatedAt?: string } | undefined;
    const lineTurns = (lineState?.chatHistory ?? []).map(turn => ({ role: turn.role, text: String(turn.text || '') }));
    const appTurns = appRecent?.turns ?? [];
    const goAhead = GO_AHEAD.test(input.text.trim()) && !turnFiles(input).length;
    const askAgain = !goAhead && CARD_AGAIN.test(input.text.trim()) && !turnFiles(input).length;
    // The cards still waiting, read only when they matter: for a typed go-ahead, a "send the card again", or when the
    // other channel ended on a card.
    const pending = db.pendingProposals && (goAhead || askAgain || mentionsCard((channel === 'line' ? appTurns : lineTurns).at(-1)))
      ? await db.pendingProposals(userId, new Date(nowMs - PENDING_WINDOW_MS).toISOString()).catch(() => undefined) : undefined;
    const carried = input.room === 'line' ? undefined : continuationTurns({ channel, appTurns, appAt: appRecent?.lastAt ?? null, lineTurns,
      lineAt: lineState?.chatHistoryUpdatedAt ? Date.parse(lineState.chatHistoryUpdatedAt) || null : null, now: nowMs,
      waitingIds: pending ? new Set(pending.map(proposal => proposal.id)) : undefined });
    const history = carried ? [...(input.history ?? []), ...carried.turns] : input.history;
    // "ยืนยัน" with cards still waiting (from either channel): show them here to confirm, without a model call. Not when
    // เลขา's last word was a question: then "ใช่" is an answer for เลขา.
    const ownLast = [...(input.history ?? [])].reverse().find(turn => turn.role === 'assistant');
    const lastSeen = carried ? carried.last : ownLast ? { role: 'assistant' as const, text: ownLast.text } : undefined;
    // A confirm in so many words always applies (owner, 2026-10-28: "ไม่ใช่มาถามกูหรือวนมาถามกูอีกรอบ"); a bare "ใช่" or
    // "ได้เลย" only when เลขา's last word was not a question.
    // Cards to pick from are never confirmed together by a typed go-ahead (choices.ts): each is tapped.
    const waiting = goAhead && pending?.length && (EXPLICIT_GO_AHEAD.test(input.text.trim()) || goAheadFits(lastSeen)) ? pending.filter(proposal => !choiceGroupOf(proposal.args)) : [];
    // Many records pasted at once, and the answers to its questions (batchTurn.ts, owner 2026-11-16): every line read by rules,
    // what a line does not say asked first, then a card per line from the same tools. No model call, no tokens. LINE runs the
    // same turn from its own handler, with taps.
    const batchState = (user.notif_settings as Record<string, unknown> | undefined)?.[ENTRY_BATCH_KEY];
    // Personal lending (owner, 2026-12-15, option ค): not looked after, answered in one line before any rule reads it as records.
    const lending = !turnFiles(input).length && !(askAgain && pending?.length) && !waiting.length && isPersonalLending(input.text);
    // A paste the rules are not sure of goes to the model below (batchEntries.ts unsureEntries); past the day's fair use the
    // model cannot take it, so the rules keep it as before.
    const entry = !lending && channel === 'app' && !turnFiles(input).length && !(askAgain && pending?.length) && !waiting.length && mayBeEntryTurn(input.text, batchState, deps.now, { always: dailyOver })
      ? await entryTurn({ text: input.text, user, now: deps.now ?? new Date(), channel, always: dailyOver,
        execute: createToolbox({ user, proposals, memory: { remember: async () => undefined }, now: deps.now, channel, reminderTier: db.reminderTier ? () => db.reminderTier!(userId) : undefined }),
        confirm: id => confirmProposal(db, userId, id, { channel }),
        saveMany: ids => saveEntries(ids, { userId, channel, confirm: id => confirmProposal(db, userId, id, { channel }) }),
        guess: dailyOver ? undefined : async name => { const guessed = await guessCategory(config, name, allExpenseCategories(user.settings), { fetchImpl: deps.fetchImpl, signal: deps.signal }); guessUsd += guessed.costUsd; return guessed.choice; } })
      : null;
    if (entry || activeEntryBatch(batchState, deps.now)) {
      // A message that is not an answer drops the questions and is answered as it is.
      const keep = entry && !('cleared' in entry) ? entry.state : null;
      await db.saveEntryBatch?.(userId, keep).catch(() => console.error('ai: the pasted records were not kept'));
    }
    // The answer typed to a money-in slip's question ("เป็นรายรับของอะไรครับ", or which job): saved by code, no model, in the
    // app and LINE (slipIncomeAnswer.ts). A message that is not an answer drops the question and is answered as it is.
    const slipAsk = !lending && !turnFiles(input).length && !talkAsked && !entry
      ? activeSlipIncome((user.notif_settings as Record<string, unknown> | undefined)?.[SLIP_INCOME_KEY], nowMs) : null;
    const slipAnswer = slipAsk ? await answerSlipIncome(slipAsk, input.text, {
      execute: createToolbox({ user, proposals, memory: { remember: async () => undefined }, now: deps.now, channel, reminderTier: db.reminderTier ? () => db.reminderTier!(userId) : undefined }),
      confirm: id => confirmProposal(db, userId, id, { channel }),
      cancelGroup: (group, exceptId) => (db.cancelChoices ? db.cancelChoices(userId, group, exceptId) : Promise.resolve(0)),
      taken: group => (db.choiceTaken ? db.choiceTaken(userId, group) : Promise.resolve(false)),
    }).catch(() => { console.error('ai: the slip answer was not saved'); return null; }) : null;
    if (slipAsk) await db.keepSlipIncome?.(userId, slipAnswer ? slipAnswer.state : null).catch(() => console.error('ai: the slip question was not kept'));
    if (filesRefused) {
      reply = { route: 'chat', handedOff: false, calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: filesRefused,
        // Plus / Pro offered right in the chat (owner, 2026-12-04); LINE shows its plan cards for it (lineBridge.ts).
        cards: fileTier === 'pro' ? [] : [{ kind: 'upgrade', what: /บิล|PDF/.test(filesRefused) ? 'bills' : 'excel', tiers: fileTier === 'free' ? ['plus', 'pro'] : ['pro'] }],
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'file_quota', outcome: 'direct' }) };
    } else if (lending) {
      reply = { route: 'chat', handedOff: false, cards: [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: PERSONAL_LENDING_REPLY,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'personal_lending', outcome: 'direct' }) };
    } else if (talkAsked) {
      // "พูดสุภาพหน่อย", "ขอโหมดกวน ๆ": the way of talking is set by rules, in the app and LINE, no model, no tokens.
      await db.saveTalk!(userId, { talkMode: talkAsked });
      talkBefore = null;
      reply = { route: 'chat', handedOff: false, cards: [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: talkModeSetReply(talkAsked, channel),
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'talk_mode', outcome: 'direct' }) };
    } else if (entry) {
      const cards = 'cleared' in entry ? [] : entry.cards;
      reply = { route: 'chat', handedOff: false, cards, calls: [], costUsd: guessUsd, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION, text: entry.text,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'entry_batch', outcome: 'direct',
          proposal_ids: cards.flatMap(card => (card.kind === 'confirm' ? [card.id] : [])) }) };
    } else if (slipAnswer) {
      // LINE says it in words (its cards carry buttons); the app shows the saved card.
      reply = { route: 'action', handedOff: false, cards: channel === 'app' ? slipAnswer.cards : [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: slipAnswer.text,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'slip_income_answer', outcome: 'direct', proposal_ids: slipAnswer.savedId ? [slipAnswer.savedId] : [] }) };
    } else if (askAgain && pending?.length) {
      // "ขอการ์ดอีกรอบ", "การ์ดไม่ขึ้น": the same cards again, no model call, no tokens.
      const cards = pending.map(proposal => cardForStoredProposal(proposal, user));
      reply = { route: 'chat', handedOff: false, cards, calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: cards.length === 1 ? 'ส่งการ์ดให้อีกครั้งครับ ตรวจรายละเอียดแล้วกดยืนยัน หรือพิมพ์ "ยืนยัน" ได้เลย'
          : `ส่งการ์ดให้อีกครั้ง ${cards.length} ใบครับ ตรวจรายละเอียดแล้วกดยืนยันทั้งหมด หรือพิมพ์ "ยืนยันทั้งหมด" ได้เลย`,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'cards_again', outcome: 'direct', proposal_ids: cards.map(card => (card as { id: string }).id) }) };
    } else if (waiting.length) {
      // The typed go-ahead is the permission itself, in the app and in LINE (owner, 2026-10-28: "แค่อนุญาตในแชทก็
      // สามารถดำเนินการได้เลย", then "ทำให้ LINE พิมพ์ยืนยันทั้งหมดได้ด้วย"): every card still waiting is applied through the
      // same confirm as a tap, no model call, no tokens. LINE gets the list in words (its cards carry buttons).
      const cards = waiting.map(proposal => cardForStoredProposal(proposal, user));
      const doneTitles: string[] = [];
      let failed = 0;
      for (const card of cards) {
        if (card.kind !== 'confirm') continue;
        try {
          const applied = await confirmProposal(db, userId, card.id, { channel });
          card.status = 'applied';
          if (applied.path) card.path = applied.path;
          doneTitles.push(card.title);
        } catch { failed += 1; }
      }
      const done = doneTitles.length;
      const list = channel === 'line' && done ? `\n${doneTitles.slice(0, 10).map(title => `• ${title}`).join('\n')}${done > 10 ? `\nและอีก ${done - 10} รายการ` : ''}` : '';
      reply = { route: 'chat', handedOff: false, cards: channel === 'app' ? cards : [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: done ? `ทำรายการให้แล้ว ${done} รายการครับ${list}${failed ? `\nอีก ${failed} รายการยังทำไม่ได้ ตรวจรายละเอียดบนการ์ดแล้วกดยืนยันได้เลย` : ''}`
          : 'รายการที่รอยืนยันทำต่อไม่ได้แล้วครับ ขอให้เลขาเตรียมใหม่ได้เลย',
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'go_ahead_applied', outcome: 'direct', proposal_ids: cards.map(card => (card as { id: string }).id) }) };
    } else if (!turnFiles(input).length && quickKind(input.text, input.history) === 'filing' && (await db.labOn?.(userId, 'filingCalendar').catch(() => false)) === true) {
      // "เดือนนี้ต้องยื่นอะไรบ้าง" (ฟีเจอร์ทดลอง ปฏิทินยื่นภาษี): the next 30 days from the filing calendar, in the app and LINE,
      // no model, no tokens. Without the lab the question goes to the AI as before.
      reply = { route: 'chat', handedOff: false, cards: [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: quickAnswer('filing', user),
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'quick_filing', outcome: 'direct' }) };
    } else if (channel === 'app' && !turnFiles(input).length && quickKind(input.text, input.history) && quickKind(input.text, input.history) !== 'filing') {
      // "กำลังดำเนินการ" / "รอรับเงิน" (the window's buttons, or typed in the app; LINE has its own quick replies): the
      // list from the account's jobs, no model, no tokens.
      const kind = quickKind(input.text, input.history)!;
      reply = { route: 'chat', handedOff: false, cards: [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: quickAnswer(kind, user),
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: `quick_${kind}`, outcome: 'direct' }) };
    } else if (!turnFiles(input).length && !waiting.length && !(askAgain && pending?.length) && (preset = presetAnswer(input.text, channel))) {
      // "ทำอะไรได้บ้าง" / "หน้าภาพรวมคืออะไร" / "บันทึกงานยังไง": answered from the feature knowledge, no model, no tokens
      // (owner, 2026-12-03). A question about the account's own figures still goes to เลขา.
      const open = preset.feature && channel === 'app' ? featureNavigation(preset.feature.id, { isAdmin: false, requestText: '' }) : undefined;
      reply = { route: 'chat', handedOff: false, cards: open ? [open] : [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: preset.text,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: preset.feature ? `preset_${preset.feature.id}` : 'preset_capabilities', outcome: 'direct' }) };
    } else if (!turnFiles(input).length && !waiting.length && !(askAgain && pending?.length)
      && (paid = await presetPayment(input.text, openJobsOf(user), createToolbox({ user, proposals, memory: { remember: async () => undefined }, now: deps.now, channel })))) {
      // "ยอด 600 ลูกค้าชำระแล้วนะ": money for a job already here, matched by rules, in the app and LINE, no model (owner, 2026-12-03).
      reply = { route: paid.card ? 'action' : 'chat', handedOff: false, cards: paid.card ? [paid.card] : [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: paid.text,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'preset_payment', outcome: 'direct', proposal_ids: paid.card ? [(paid.card as { id: string }).id] : [] }) };
    } else if (channel === 'app' && !turnFiles(input).length && !waiting.length && !(askAgain && pending?.length)
      && (record = await presetRecord(input.text, createToolbox({ user, proposals, memory: { remember: async () => undefined }, now: deps.now, channel, reminderTier: db.reminderTier ? () => db.reminderTier!(userId) : undefined }), undefined,
        dailyOver ? undefined : async name => { const guessed = await guessCategory(config, name, allExpenseCategories(user.settings), { fetchImpl: deps.fetchImpl, signal: deps.signal }); guessUsd += guessed.costUsd; return guessed.choice; }))) {
      // One clear record typed in the chat ("บันทึกงานตัดต่อ 3000", "ค่ากาแฟ 60"): the card from the rules, no model (owner,
      // 2026-12-03); a category the rules could not tell is the light model's short guess (guessCategory.ts).
      reply = { route: 'action', handedOff: false, cards: [record.card], calls: [], costUsd: guessUsd, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: record.text,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'preset_record', outcome: 'direct', proposal_ids: [(record.card as { id: string }).id] }) };
    } else if (slipTry?.reply) {
      reply = slipTry.reply;
    } else if (dailyOver || (tier === 'free' && FREE_HEAVY_ROUTES.has(decideRoute({ text: input.text, history: input.history, hasAttachment: turnFiles(input).length > 0 }, config.routingPolicy ?? 'v2').reason))) {
      // Past the day's fair use, or heavy work on Free: said in a line, no model, nothing charged.
      reply = { route: 'chat', handedOff: false, cards: [], calls: [], costUsd: 0, billableUsd: 0, overheadUsd: 0, tokens: 0, promptVersion: PROMPT_VERSION,
        text: dailyOver ? DAILY_TEXT : FREE_HEAVY_TEXT,
        routing: routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: dailyOver ? 'daily_fair_use' : 'free_heavy', outcome: 'direct' }) };
    } else {
    const tokensLeft = limits.tokenLimit === null ? undefined : Math.max(0, limits.tokenLimit - reserved.usedTokens + RESERVE_TOKENS);
    // Off unless the owner pressed the button; a read error counts as off.
    const smartForLight = (await (smartForLightRead ?? db.smartForLight?.().catch(() => false))) === true;
    const brainTier = brainTierOf(value);
    const deepCap = AI_BRAIN[brainTier].deepPerMonth;
    const deepLeft = deepCap === null ? null : deepCap === 0 ? 0
      : Math.max(0, deepCap - (await (deepUsedRead ?? db.deepTurnsSince?.(userId, bangkokMonthStart(deps.now ?? new Date()).toISOString()).catch(() => 0)) ?? 0));
    modelAt = Date.now();
    reply = await runAssistant({
      brain: { tier: brainTier, deepLeft },
      user, plan, ...(asPlan(value).tier ? { planTier: asPlan(value).tier } : {}), text: input.text, history, pageName: input.pageName, channel: input.channel, attachments: turnFiles(input),
      // The account's name, never a remembered nickname: an old "เรียกผมว่า…" kept winning over a newer one.
      accountName: accountName ?? undefined, communicationProfile: selected.communicationProfile, ...(chosenTalk ? { talkMode: chosenTalk } : {}), memories: selected.memories,
      trialLeft: limits.requestLimit === null ? undefined : Math.max(0, limits.requestLimit - reserved.usedRequests),
      tokensLeft,
      access: { period_end: asPlan(value).periodEnd ?? null, tokens_reset_at: limits.resetsAt?.toISOString() ?? null, token_limit: limits.tokenLimit },
      ...(reserved.spentTodayUsd !== undefined ? { budget: { spentTodayUsd: reserved.spentTodayUsd, capUsd: config.dailyCostCapUsd } } : {}),
      // The 1-hour cache for the shared rules pays off only when Sonnet answers twice or more an hour (cost brief,
      // 2026-10-25): the last hour's count picks it; while Sonnet is quiet, the 5-minute cache costs less.
      ...(reserved.smartLastHour !== undefined ? { cacheHint: reserved.smartLastHour >= 2 ? '1h' as const : '5m' as const } : {}),
    }, { config: smartForLight ? { ...config, smartForLight: true } : config, proposals, memory, providers: deps.providers, fetchImpl: deps.fetchImpl, now: deps.now, signal: deps.signal,
      loadVaultFiles: db.listVaultFiles ? () => db.listVaultFiles!(userId) : undefined, onProgress: deps.onProgress,
      clientLink: db.documentClientLink ? documentId => db.documentClientLink!(userId, documentId) : undefined,
      heldFiles: db.heldFiles ? () => db.heldFiles!(userId) : undefined,
      reminderTier: db.reminderTier ? () => db.reminderTier!(userId) : undefined,
      // The payment QR เลขา sends itself in LINE (owner, 2026-12-15); the app's chat has none.
      paymentQr: input.channel === 'line' ? deps.paymentQr ?? (async (amount, note) => (await import('../services/lineQr.js')).paymentQrFor(userId, amount, note)) : undefined });
    modelMs = Date.now() - modelAt;
    if (carried && reply.routing) reply.routing = { ...reply.routing, continued_from: carried.from };
    // The first slip check (slipCheck.ts) on what เลขา prepared from the one picture: its warnings on each card, and said.
    if (slipWarningsOne.length && reply.cards.some(card => card.kind === 'confirm')) {
      reply = { ...reply, cards: reply.cards.map(card => markSlipCard(card, slipWarningsOne)), text: `${reply.text.trim()}\n\nตรวจเบื้องต้นพบจุดน่าสงสัยในสลิปนี้ ตรวจรายละเอียดบนการ์ดก่อนยืนยันนะครับ`.trim() };
    }
    // The short slip read that handed over to เลขา was still paid for.
    if (slipTry && slipTry.costUsd > 0) reply = { ...reply, costUsd: reply.costUsd + slipTry.costUsd, billableUsd: reply.billableUsd + slipTry.costUsd, tokens: reply.tokens + krarokTokens(slipTry.costUsd, config.tokenUsd) };
    }
  } catch (error) {
    // A failed answer costs the user nothing. Its finished rounds still cost the app real money: they stay on the row
    // (cost_usd), so the daily cap and the reports count them.
    let failed: ReturnType<typeof failedRouting> | undefined;
    try { failed = { ...failedRouting(input, config, error, Date.now() - started), channel }; } catch { failed = undefined; }
    // ปัญหาเลขา (ai/problems.ts): no answer, kept with the person's words masked, on the same routing write.
    if (failed) failed = withProblem(failed, stuckProblem(input.text, turnFiles(input).length, failed.error));
    await db.settle({ userId, requestId, tokens: 0, costUsd: failed?.cost?.actual_usd ?? 0, model: null, route: null, promptVersion: null, release: true }).catch(() => undefined);
    // A read that broke on our side gives its bills and files back (owner, 2026-12-04): the month's count goes back to before.
    if (readsBefore) await giveBack().catch(() => console.error('ai: file reads not given back'));
    // Which route the failed request had, and how it failed (no user words); best effort like the release above.
    if (failed) await db.saveRouting?.(userId, requestId, failed).catch(() => undefined);
    // Out of credit or over quota: the owner hears at once, and the user is told plainly that it is paused (no tokens).
    if (failed?.error?.startsWith('billing_')) {
      await deps.onBillingIssue?.([failed.error.slice(8) as NonNullable<RoutingRecord['billing']>[number]])?.catch(() => undefined);
      throw new HttpError(503, 'เลขากระรอกพักให้บริการชั่วคราว ทีมงานได้รับแจ้งแล้ว กรุณาลองใหม่ภายหลัง ไม่มีการหักโทเคน', 'ai_paused');
    }
    if (error instanceof AiUnavailableError) throw new HttpError(503, 'เลขากระรอกยังไม่พร้อมใช้งาน', 'ai_unavailable');
    if (error instanceof ProviderError || (error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError') {
      throw new HttpError(503, 'เลขากระรอกตอบไม่ทันในตอนนี้ กรุณาลองใหม่อีกครั้ง', 'ai_provider');
    }
    throw error;
  }

  // Two bills or fewer left this month: said under the answer that read them (owner, 2026-12-04: "เดือนนี้เหลืออีก N ใบ").
  const leftLine = billsAfter !== null && fileTier ? billsLeftLine(fileTier, billsAfter) : null;
  if (leftLine) reply = { ...reply, text: reply.text.trim() ? `${reply.text.trim()}\n\n${leftLine}` : leftLine };
  // A question held to the light model by the plan (shared/aiBrain.ts): one line about the plans under it, once a day;
  // never in an account's first week (owner, 2026-12-27: "ให้เขาใช้ไว้สักอาทิตย์หนึ่งก่อน").
  const held = reply.routing?.brain?.limited;
  if (held && !asPlan(value).fresh && reply.text.trim() && (await db.brainNoteOnce?.(userId, brainDay(deps.now ?? new Date())).catch(() => false))) {
    reply = { ...reply, text: `${reply.text.trim()}\n\n${brainNote(held, channel === 'line' ? 'line' : 'app')}` };
  }
  // One more message learned from (shared/talkStyle.ts): counted by rules, nothing paid; a failure never costs the answer.
  if (talkBefore && input.text.trim()) {
    const after = learnTalk(talkBefore, input.text);
    const keepTalk = async () => { await db.saveTalk?.(userId, { talkLearned: after }).catch(() => console.warn('ai: talk style not learned')); };
    // In LINE after the reply has gone out (services/afterReply.ts); the answer never waits for it.
    if (after.n !== talkBefore.n && !afterReply(keepTalk)) await keepTalk();
  }

  // "บันทึกให้หน่อย" (owner, 2026-10-28): the new jobs, money received and expenses this answer prepared are saved now,
  // through the same confirm as a tap, with every check it runs. A card that does not pass stays to confirm by hand.
  // Off since 2026-11-04 (SAVE_AT_ONCE): the cards wait for แก้ไข / บันทึกงาน, or a typed บันทึกทั้งหมด.
  // Money in and out (owner, 2026-12-12: "บันทึกได้เลยไม่ต้องกดยืนยัน"), both channels: saved now through the same confirm as
  // a tap; a card that is not sure, or fails a check, keeps its button. Files go the slip way (LINE: lineSlipSave.ts).
  const asked = reply.cards?.some(card => card.kind === 'questions');
  if (MONEY_AT_ONCE && reply.cards?.length && !asked && !turnFiles(input).length) {
    const confirms = reply.cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
    const sure = confirms.filter(card => (!card.status || card.status === 'pending') && savesAtOnce(preparedKinds.get(card.id), preparedRecords.get(card.id), channel) && !isChoiceCard(card) && enoughToSave(card)
      && !card.changes.some(row => row.label === SLIP_CHECK_LABEL || row.label === 'สลิปซ้ำ'));
    let saved = 0, reminded = 0;
    const applied = (card: (typeof sure)[number], done: EntryDone) => {
      card.status = 'applied';
      if (done.path) card.path = done.path;
      card.saved = { kind: done.kind, ...(done.name ? { name: done.name } : {}), ...(done.client ? { client: done.client } : {}), ...(done.startDate ? { startDate: done.startDate } : {}), ...(done.photo ? { photo: done.photo } : {}), ref: recordRef(done), ...(done.sheetRow ? { sheetRow: done.sheetRow } : {}) };
      // A new job's delivery-day reminder, as saved: LINE shows the reminder capsule with แก้ไขเวลา under its done slip.
      const reminder = (done as { reminder?: { at: string; time: string; about?: string } }).reminder;
      if (channel === 'line' && reminder && done.jobId && done.kind === 'add_job') {
        card.appointment = { id: done.jobId, jobId: done.jobId, title: done.name || 'งาน', date: reminder.at, start: reminder.time, remindAt: reminder.at, remindTime: reminder.time,
          ...(reminder.about ? { about: reminder.about } : {}) };
        reminded += 1;
      }
      saved += 1;
    };
    if (sure.length > MONEY_SAVED_HERE) {
      // A list เลขา read (propose_add_records): saved in runs of their own, like a paste read by the rules (entrySave.ts), so
      // Workers Free's 50 outside calls a run are not used up by this answer. What is not saved keeps its card.
      const done = await saveEntries(sure.map(card => card.id), { userId, channel, confirm: id => confirmProposal(db, userId, id, { channel }) }).catch(() => new Map<string, EntryDone>());
      for (const card of sure) { const one = done.get(card.id); if (one) applied(card, one); }
    } else {
      for (const card of sure) {
        try { applied(card, await confirmProposal(db, userId, card.id, { channel, sheetAfterReply: channel === 'line' })); }
        catch { console.error('ai: money was not saved at once, its card stays'); }
      }
    }
    // Under it, what a list left without a card (gateway.ts listNotes): the records not prepared and how many are still to send.
    if (saved) reply = { ...reply, text: [moneySavedText(saved, confirms.filter(card => card.status !== 'applied' && !(APPOINTMENT_AT_ONCE && (card.appointment && /^(เพิ่มนัด|แก้ไขนัด)/.test(card.title) || isReminderOnlyEdit(card, preparedKinds.get(card.id))))).length, reminded), ...(reply.listNotes ?? [])].join('\n') };
  }
  // A reminder on the calendar (owner, 2026-12-12: "ทำการ์ดเวลาตั้งเตือนขึ้นมาต่างหาก"): saved at once in both channels, with
  // its time changeable from LINE's card; deleting one keeps its card.
  if (APPOINTMENT_AT_ONCE && reply.cards?.length && !asked) {
    const confirms = reply.cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
    const pending = (card: Extract<AssistantCard, { kind: 'confirm' }>) => !card.status || card.status === 'pending';
    // A job's reminder set or moved by itself ("ฝากเตือนส่งงานด้วยนะ", owner 2026-12-13: the reply said it was set while its
    // card still waited) is saved the same way and shows the same reminder card.
    for (const card of confirms) {
      const record = preparedRecords.get(card.id);
      if (!pending(card) || card.appointment || preparedKinds.get(card.id) !== 'edit_job' || !record) continue;
      if (!card.changes.some(row => row.label === 'เตือนใน LINE') || !card.changes.every(row => JOB_REMINDER_ROWS.has(row.label))) continue;
      if (typeof record.remindAt !== 'string' || typeof record.remindTime !== 'string' || !record.remindTime) continue;
      card.appointment = { id: String(record.id ?? ''), jobId: String(record.id ?? ''), title: String(record.name || 'งาน'), date: record.remindAt.slice(0, 10), start: record.remindTime,
        remindAt: record.remindAt.slice(0, 10), remindTime: record.remindTime,
        about: reminderKindWords(reminderKindOf(record as { remindKind?: string; isPosted?: boolean; pending?: number }), (record.remindNote as string | null) ?? null) };
    }
    const ready = confirms.filter(card => pending(card) && card.appointment && (card.appointment.jobId ? true : /^(เพิ่มนัด|แก้ไขนัด)/.test(card.title)));
    const done: NonNullable<Extract<AssistantCard, { kind: 'confirm' }>['appointment']>[] = [];
    const applied = (card: (typeof ready)[number], result: { path?: string; kind?: string; recordId?: string; jobId?: string }) => {
      card.status = 'applied';
      card.path = result.path || (card.appointment!.jobId ? '/jobs' : '/calendar');
      card.saved = { kind: card.appointment!.jobId ? 'reminder' : 'appointment', name: card.appointment!.title, ref: card.appointment!.jobId ? recordRef(result) : null };
      done.push(card.appointment!);
    };
    const missed = (card: (typeof ready)[number]) => {
      if (card.appointment?.jobId) delete card.appointment;
      console.error('ai: the reminder was not saved at once, its card stays');
    };
    if (ready.length > 1) {
      // Several in one message (owner, 2026-12-15 log: three appointments took 49 of Workers Free's 50 outside calls, saved
      // one by one here, and LINE's reply was refused, so no card came): saved in a run of their own (entrySave.ts), in order,
      // for one call from this run. What is not saved keeps its card.
      const saved = await saveEntries(ready.map(card => card.id), { userId, channel, confirm: id => confirmProposal(db, userId, id, { channel }) }).catch(() => new Map<string, EntryDone>());
      for (const card of ready) { const one = saved.get(card.id); if (one) applied(card, one); else missed(card); }
    } else {
      for (const card of ready) {
        try { applied(card, await confirmProposal(db, userId, card.id, { channel })); }
        catch { missed(card); }
      }
    }
    if (done.length) {
      const money = confirms.some(card => card.status === 'applied' && card.saved && card.saved.kind !== 'appointment' && card.saved.kind !== 'reminder');
      const words = appointmentSavedText(done);
      reply = { ...reply, text: money ? `${reply.text} ${words}` : words };
    }
  }
  // The work board set up, and jobs moved on it (owner, 2026-12-19): saved at once in both channels, the set-up first so the
  // jobs find their status. Neither touches money or a delivery; what is not saved keeps its card.
  if (reply.cards?.length && !asked) {
    const ready = reply.cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm' && Boolean(card.board) && (!card.status || card.status === 'pending'))
      .sort((one, other) => Number(Boolean(one.board!.move)) - Number(Boolean(other.board!.move)));
    const done: BoardCardInfo[] = [];
    const applied = (card: (typeof ready)[number], result: { kind?: string; recordId?: string; jobId?: string }) => {
      const info = card.board!;
      card.status = 'applied'; card.path = boardPath(info.move);
      card.saved = { kind: 'board', name: info.move ? [info.move.name, info.move.status?.label, info.move.pieces, ...(info.move.lines ?? [])].filter(Boolean).join(' · ').slice(0, 400) : (info.stages ?? []).map(stage => stage.label).join(', ').slice(0, 300), ref: info.move ? recordRef(result) : null };
      done.push(info);
    };
    const setups = ready.filter(card => !card.board!.move), moves = ready.filter(card => card.board!.move);
    for (const card of moves.length > 3 ? setups : ready) {
      try { applied(card, await confirmProposal(db, userId, card.id, { channel })); } catch { console.error('ai: the board was not saved at once, its card stays'); }
    }
    if (moves.length > 3) {
      const saved = await saveEntries(moves.map(card => card.id), { userId, channel, confirm: id => confirmProposal(db, userId, id, { channel }) }).catch(() => new Map<string, EntryDone>());
      for (const card of moves) { const one = saved.get(card.id); if (one) applied(card, one); }
    }
    if (done.length) {
      const others = reply.cards.some(card => card.kind === 'confirm' && !card.board), words = boardSavedText(done, others || hasOpenJobs);
      const after = others ? '' : boardAfterword(reply.text);
      reply = { ...reply, text: others ? `${reply.text}\n${words.split('\n')[0]}` : after && !words.includes('\n') ? `${words}\n${after}` : words };
    }
  }
  if (SAVE_AT_ONCE && channel === 'app' && reply.cards?.length && wantsSaveNow(input.text, input.history)) {
    const { save, others } = autoSaveCards(reply.cards, preparedKinds);
    let saved = 0;
    let failed = 0;
    for (const card of save) {
      try {
        const done = await confirmProposal(db, userId, card.id, { channel });
        card.status = 'applied';
        if (done.path) card.path = done.path;
        saved += 1;
      } catch { failed += 1; }
    }
    if (saved) reply = { ...reply, text: autoSaveText({ saved, failed, waiting: others }) };
  }

  // Pro and the trial pay what the request cost them in Krarok Tokens (a request-count limit, if set, charges nothing),
  // never more than the account has left this cycle: the last message of a cycle cannot take it past its allowance;
  // the app pays that rest (quota_overrun_usd). The database caps it again under the account's lock.
  const reservedTokens = limits.requestLimit !== null ? 0 : RESERVE_TOKENS;
  // Past the allowance (a row kept without a limit) nothing more is charged; the usage record still has the cost.
  const leftBefore = over ? 0 : limits.tokenLimit === null ? Infinity : Math.max(0, limits.tokenLimit - (reserved.usedTokens - reservedTokens));
  const wanted = limits.requestLimit !== null ? 0 : reply.tokens;
  const last = reply.calls.filter(call => !call.failed).at(-1) ?? reply.calls.at(-1);
  const settled = await db.settle({ userId, requestId, tokens: Math.min(wanted, leftBefore), costUsd: reply.costUsd, model: last?.model ?? null, route: reply.route,
    promptVersion: reply.promptVersion, release: false, cycle: limits.cycle, tokenLimit: limits.tokenLimit });
  const charged = typeof settled === 'number' ? settled : Math.min(wanted, leftBefore);
  // The routing log rides on the same usage row, written separately so that it can never block the charge above
  // (before 20261025130000_ai_routing_log.sql runs, the column is missing and this does nothing).
  // The bookkeeping after the charge goes together (one wait, not four), so the answer reaches the user sooner; each
  // one is best effort and never blocks or fails the answer.
  const bookkeeping: Promise<unknown>[] = [];
  // ปัญหาเลขา (owner, 2026-12-14; ai/problems.ts): the finished answer read by rules; a message that went wrong rides the
  // same routing write with its words masked. Never charged, never blocks.
  let problem: ReturnType<typeof detectProblem> = null;
  try {
    problem = detectProblem({ text: input.text, history: input.history, files: turnFiles(input).length, reply: { text: reply.text, cards: reply.cards },
      routing: reply.routing, signals: reply.signals });
  } catch { console.error('ai: the answer could not be checked for problems'); }
  const routing = reply.routing ?? (problem ? routingRecord(decideRoute({ text: input.text }, config.routingPolicy ?? 'v2'), { tier: 'direct', reason: 'unrouted', outcome: 'direct' }) : undefined);
  if (routing) {
    const overrun = Math.max(0, wanted - charged) * config.tokenUsd;
    const cost = routing.cost ? { ...routing.cost, quota_overrun_usd: Number(overrun.toFixed(6)) } : undefined;
    bookkeeping.push(db.saveRouting?.(userId, requestId, withProblem({ ...routing, channel, ...(cost ? { cost } : {}) }, problem))?.catch(() => undefined) ?? Promise.resolve());
    if (routing.billing?.length) bookkeeping.push(deps.onBillingIssue?.(routing.billing)?.catch(() => undefined) ?? Promise.resolve());
  }
  // The memories this answer used stay fresh (unused ones expire after 12 months); a failure here costs nothing.
  const used = (selected?.rows ?? []).map(row => row.id).filter(id => /^[0-9a-f-]{36}$/.test(id));
  if (used.length) bookkeeping.push(db.touchMemories?.(userId, used)?.catch(() => undefined) ?? Promise.resolve());
  // What the feature knowledge missed, for the owner's weekly report (package D); never charged, never blocks.
  if (reply.signals?.length) bookkeeping.push(db.saveSignals?.(userId, reply.signals, input.channel === 'line' ? 'line' : 'app', reply.promptVersion)?.catch(() => undefined) ?? Promise.resolve());
  // In LINE the bookkeeping finishes after the reply has gone out (services/afterReply.ts); elsewhere it is waited for here.
  const kept = Promise.all(bookkeeping);
  if (!afterReply(() => kept)) await kept;
  // Where a LINE answer's time went (owner, 2026-12-22: "บันทึกงานมันแอบจะช้าในไลน์"), numbers and model names only.
  if (channel === 'line') console.info('ai: timing', { ms: Date.now() - started, beforeModelMs: modelAt ? modelAt - started : null, modelMs: modelAt ? modelMs : null,
    afterModelMs: modelAt ? Date.now() - modelAt - modelMs : null, route: reply.route, handedOff: reply.handedOff, models: reply.calls.map(call => call.model).slice(0, 6) });
  return {
    text: reply.text, cards: reply.cards, route: reply.route, tokens: charged, ...(reply.memo ? { memo: reply.memo } : {}), ...(reply.slipAsk ? { slipAsk: reply.slipAsk } : {}), ...(notMoney ? { notMoney: true as const } : {}),
    ...(reply.certs?.length ? { certs: reply.certs } : certHint.length ? { certs: certHint } : {}),
    ...(reply.routing?.reason === 'daily_fair_use' ? { unavailable: 'daily' as const } : {}),
    tokensLeft: limits.tokenLimit === null ? null : Math.max(0, limits.tokenLimit - (reserved.usedTokens - RESERVE_TOKENS + charged)),
    trialLeft: limits.requestLimit === null ? null : Math.max(0, limits.requestLimit - reserved.usedRequests),
  };
}

/**
 * The user changed fields on a confirmation card (owner, 2026-10-24: "แก้ไขยอดได้ในแชทเลย"). The same tool prepares
 * the card again from the original call with those fields changed, with every check it always runs; no model call,
 * no tokens. The new card replaces the old one, which is cancelled.
 */
export async function reviseProposal(db: AssistantDb, userId: string, proposalId: string, edits: Record<string, string | number>, options: { isAdmin?: boolean } = {}): Promise<{ card: AssistantCard }> {
  const stored = await db.getProposal?.(userId, proposalId);
  const allowed = stored?.tool ? EDITABLE_FIELDS[stored.tool] : undefined;
  if (!stored || stored.userId !== userId || !stored.tool || !stored.args || !allowed) {
    throw new HttpError(409, 'รายการนี้แก้ในการ์ดไม่ได้แล้ว บอกเลขาได้ว่าจะแก้อะไร', 'ai_revise_unavailable');
  }
  const args: Record<string, unknown> = { ...stored.args };
  const earlier = learnedPairs(stored.args);
  delete args.__learn;
  const was: Record<string, unknown> = {};
  for (const [field, raw] of Object.entries(edits)) {
    if (!allowed.includes(field)) throw new HttpError(400, 'แก้ช่องนี้ในการ์ดไม่ได้', 'ai_revise_field');
    was[field] = cardValue(stored.tool, args, stored.record as Record<string, unknown> | null, field);
    applyCardEdit(stored.tool, args, field, String(raw ?? '').trim().slice(0, 200));
  }
  // What the user changed on เลขา's card is a lesson, learned only if they then confirm it (package B).
  const lessons = mergePairs(earlier, Object.keys(edits).map(field => pairFromCardEdit(stored.tool!, field, was[field], cardValue(stored.tool!, args, null, field), args))
    .filter((pair): pair is LearnPair => Boolean(pair)));
  // An edited quotation keeps its number (the old card is cancelled, so the number was never used).
  const number = (stored.record as { documentNo?: unknown } | null)?.documentNo;
  if (stored.tool === 'propose_add_document' && typeof number === 'string' && number && !args.document_no) args.document_no = number;
  const { user, versions, absentRecords } = await db.loadAccount(userId);
  if (user.user_id !== userId) throw new HttpError(403, 'ข้อมูลบัญชีไม่ตรงกับผู้ใช้งาน', 'ai_account_mismatch');
  const proposals: ProposalStore = { save: proposal => db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }) };
  const toolbox = createToolbox({ user, proposals, memory: { remember: async () => undefined }, isAdmin: options.isAdmin, learn: lessons });
  const outcome = await toolbox({ id: 'revise', name: stored.tool, args });
  if (outcome.card?.kind !== 'confirm') {
    const result = outcome.result as { error?: string; missing?: string[] } | null;
    throw new HttpError(422, result?.error || (result?.missing?.length ? `ยังขาด: ${result.missing.join(', ')}` : 'แก้รายการนี้ไม่สำเร็จ'), 'ai_revise_invalid');
  }
  await db.cancelProposal(userId, proposalId).catch(() => false);
  return { card: outcome.card };
}

export type ConfirmResult = { status: 'applied'; kind: Proposal['kind']; jobId?: string; recordId?: string; documentId?: string; path?: string; allJobs?: true; count?: number;
  /** A new document's link for its client (krarok.com/q/<code>), the line telling the user which link it is, and what the client can do. */
  clientLink?: { url: string; intro: string; kind: DocumentLinkKind };
  /** A job added or edited, as saved: what LINE's card needs to say how it stands (services/lineJobNow.ts). */
  job?: Record<string, unknown>;
  /** The saved job's or expense's name, so LINE's "แก้ไขงานแล้ว" card says which one (owner, 2026-11-15). */
  name?: string;
  /** Confirmed with `sheet: false`: the row still to write in the sheet. */
  sheetLater?: { kind: 'job' | 'expense'; record: Record<string, unknown> };
  /** Its client, so a name such as "คลิปที่ 1" still says which project. */
  client?: string;
  /** When a new job begins: with the jobs around it, what picks its photograph (shared/jobPicture.ts). */
  startDate?: string;
  /** The picture a new job was given (shared/jobPicture.ts). */
  photo?: string;
  /** A job's LINE reminder as saved (Bangkok day and time). */
  reminder?: { at: string; time: string; about?: string };
  /** บันทึกลงชีตของคุณ (ฟีเจอร์ทดลอง sheetWrite): the same record written into the account's connected sheet. */
  sheet?: SheetWriteResult;
  /** A saved goal's figures, for LINE's progress bar (goals open to all, 2026-12-07). */
  goal?: { current: number; target: number };
  /** The card's own title, for an appointment (เพิ่มนัด / แก้ไขนัด / ลบนัด), so LINE says which was done. */
  title?: string };

/** Where a saved job opens: the jobs page with that job's form (a deleted one has none to open). */
export const jobPath = (kind: Proposal['kind'], jobId: string) => (proposalTarget(kind).op === 'delete' ? '/jobs' : `/jobs?job=${encodeURIComponent(jobId)}`);

/**
 * Delete every job a delete-all card counted, with the versions the account has now, in one save (all or nothing).
 * The user's go-ahead in the chat is enough (owner, 2026-10-28: "ไม่จำเป็นต้องใส่รหัสแล้ว แค่อนุญาตในแชท"). A job edited
 * between reading and saving gets one retry.
 */
async function applyDeleteAll(db: AssistantDb, userId: string, proposal: StoredProposal): Promise<ConfirmResult> {
  let deleted = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let changes;
    try {
      const { user, versions } = await db.loadAccount(userId);
      if (user.user_id !== userId) throw new HttpError(403, 'ข้อมูลบัญชีไม่ตรงกับผู้ใช้งาน', 'ai_account_mismatch');
      changes = bulkDeleteChanges(proposal, versions);
    } catch (error) {
      await db.finishProposal(userId, proposal.id, 'pending').catch(() => undefined);
      if (error instanceof HttpError) throw error;
      throw new HttpError(409, 'ข้อมูลที่เตรียมไว้ไม่ผ่านการตรวจของแอป กรุณาขอให้เลขาเตรียมใหม่', 'ai_proposal_invalid');
    }
    deleted = changes.length;
    if (!changes.length) break;
    let applied: boolean;
    try { applied = await db.applyChanges(userId, changes); }
    catch (error) { await db.finishProposal(userId, proposal.id, 'pending').catch(() => undefined); throw error; }
    if (applied) break;
    if (attempt === 1) {
      await db.finishProposal(userId, proposal.id, 'pending').catch(() => undefined);
      throw new HttpError(409, 'มีการแก้ไขงานระหว่างลบ กรุณากดลบอีกครั้ง', 'ai_proposal_stale');
    }
  }
  await db.finishProposal(userId, proposal.id, 'applied');
  return { status: 'applied', kind: proposal.kind, allJobs: true, count: deleted, path: '/jobs' };
}

/** Apply a proposal the user confirmed, through the app's own save with the version the AI read. */
/** The rows of a job edit that only sets or moves its LINE reminder (tools.ts applyJobReminder): saved at once. */
const JOB_REMINDER_ROWS = new Set(['งาน', 'ลูกค้า', 'วันที่เตือนติดตาม', 'เตือนใน LINE', 'เตือนเรื่อง', 'เหลือโควต้าเตือน']);
const isReminderOnlyEdit = (card: Extract<AssistantCard, { kind: 'confirm' }>, kind: Proposal['kind'] | undefined) =>
  kind === 'edit_job' && card.changes.some(row => row.label === 'เตือนใน LINE') && card.changes.every(row => JOB_REMINDER_ROWS.has(row.label));

/** Which appointment a card changes (appointmentTools.ts), or null for every other card. */
function appointmentChangeOf(proposal: Proposal): AppointmentChange | null {
  const change = proposal.kind === 'edit_settings' ? proposal.record?.[APPOINTMENT_CHANGE_KEY] as AppointmentChange | undefined : undefined;
  return change && (change.op === 'upsert' || change.op === 'delete') && typeof change.id === 'string' ? change : null;
}

/** What a board card sets up (boardTools.ts), or null for every other card. */
function boardChangeOf(proposal: Proposal): BoardSetup | null {
  const change = proposal.kind === 'edit_settings' ? proposal.record?.[BOARD_CHANGE_KEY] as BoardSetup | undefined : undefined;
  return change && typeof change === 'object' ? change : null;
}
/** The same set-up over the settings as they are now (another card of the same answer was saved first). */
async function rebasedBoardChanges(db: AssistantDb, userId: string, proposal: Proposal, change: BoardSetup) {
  const { user, versions, absentRecords } = await db.loadAccount(userId);
  if (user.user_id !== userId) return null;
  const settings = (user.settings && typeof user.settings === 'object' ? user.settings : {}) as Record<string, unknown>;
  const record = { ...settings, ...setUpBoard(settings as unknown as AppSettings, change).patch };
  return proposalChanges({ ...proposal, record }, proposalBaseVersion({ ...proposal, record }, versions, absentRecords));
}

/** An appointment card whose calendar changed after it was prepared (another card of the same message was saved first):
 *  its one appointment put on the calendar as it is now, the rest of the settings untouched. */
async function rebasedAppointmentChanges(db: AssistantDb, userId: string, proposal: Proposal, change: AppointmentChange) {
  const { user, versions, absentRecords } = await db.loadAccount(userId);
  if (user.user_id !== userId) return null;
  const settings = (user.settings && typeof user.settings === 'object' ? user.settings : {}) as Record<string, unknown>;
  const now = appointmentsOf(settings);
  let list = now.filter(item => item.id !== change.id);
  if (change.op === 'upsert') {
    const item = appointmentsOf(proposal.record).find(entry => entry.id === change.id);
    if (!item) return null;
    list = upsertAppointment(now, item, new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10));
  }
  const record = { ...settings, appointments: list };
  return proposalChanges({ ...proposal, record }, proposalBaseVersion({ ...proposal, record }, versions, absentRecords));
}

/**
 * A picture never changes by itself (owner, 2026-12-23: "ถ้าบัญชีไหนปรับปกหรือโปรไฟล์เป็นยังไง ก็ควรเป็นอย่างนั้น ... อย่าเปลี่ยนรูปไปเรื่อย"). Jobs from before
 * pictures were kept on them have theirs worked out among themselves until the app saves them (shared/jobPicture.ts), so one of them
 * removed, renamed or moved to another day in LINE or by เลขา moved the pictures of those after it. Such a change now saves, in the
 * same save, the picture each of them shows: all of them or none, since keeping only some would move the rest. Null: nothing to keep,
 * or it cannot be done safely, and the change is saved as it always was.
 */
/** The read for the pictures never holds a change up: an account that does not answer within this has its change saved alone, as before. */
const PHOTOS_READ_MS = 3000;
async function withPhotosKept(db: AssistantDb, userId: string, proposal: StoredProposal, changes: Change[]): Promise<Change[] | null> {
  if (!db.savedJobs || (proposal.kind !== 'delete_job' && proposal.kind !== 'edit_job')) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const slow = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('slow')), PHOTOS_READ_MS); });
    const { jobs, versions } = await Promise.race([db.savedJobs(userId), slow]);
    const keep = photosToKeep(jobs as unknown as Pictured[]) as unknown as (Record<string, unknown> & { id: string; photo: string })[];
    if (!keep.length) return null;
    const own = keep.find(job => job.id === proposal.jobId)?.photo;
    const others = keep.filter(job => job.id !== proposal.jobId);
    if (others.some(job => !Number.isInteger(versions[job.id]))) return null;
    return validateChanges([
      ...changes.map(change => (own && change.op === 'set' && change.table === 'cashflow_jobs' && change.id === proposal.jobId
        ? { ...change, data: { ...(change.data as Record<string, unknown>), photo: own } } : change)),
      // Jobs from before `type` and `note` were asked of every job get them the way a job the assistant edits does (tools.ts).
      ...others.map(job => ({ table: 'cashflow_jobs', id: job.id, op: 'set', version: versions[job.id], data: { ...job, type: job.type ?? 'ยังไม่ระบุ', note: job.note ?? '' } })),
    ]);
  } catch { return null; } finally { clearTimeout(timer); }
}

/** `sheet: false`: the sheet row is not written here; the result hands back what to write (`sheetLater`), so many pasted
 *  records go into the sheet in one go afterwards (entrySave.ts) instead of one slow write each. */
export async function confirmProposal(db: AssistantDb, userId: string, proposalId: string, options: { channel?: 'app' | 'line'; sheet?: boolean; sheetAfterReply?: boolean } = {}): Promise<ConfirmResult> {
  const proposal = await db.claimProposal(userId, proposalId);
  if (!proposal) throw new HttpError(409, 'รายการนี้ยืนยันไปแล้วหรือหมดเวลา กรุณาขอให้เลขาเตรียมใหม่', 'ai_proposal_gone');
  if (proposal.userId !== userId) throw new HttpError(403, 'ข้อมูลบัญชีไม่ตรงกับผู้ใช้งาน', 'ai_account_mismatch');
  if (isDeleteAll(proposal)) return applyDeleteAll(db, userId, proposal);
  // A new document is saved with its client link (owner, 2026-12-09: "ส่งเป็นลิงก์ให้กับ user เลย"), handed back below.
  const clientLink = proposal.kind === 'add_document' && proposal.record ? documentLinkRecord(proposal.record as unknown as Invoice) : null;
  // An appointment card's marker is never saved with the settings.
  const appointmentChange = appointmentChangeOf(proposal);
  const boardChange = boardChangeOf(proposal);
  const saving = appointmentChange || boardChange ? { ...proposal, record: Object.fromEntries(Object.entries(proposal.record ?? {}).filter(([key]) => key !== APPOINTMENT_CHANGE_KEY && key !== BOARD_CHANGE_KEY)) } : proposal;
  let changes;
  try {
    changes = proposalChanges(clientLink ? { ...saving, record: { ...saving.record, approvalLink: clientLink } } : saving, proposal.baseVersion);
  } catch {
    await db.finishProposal(userId, proposalId, 'stale');
    throw new HttpError(409, 'ข้อมูลที่เตรียมไว้ไม่ผ่านการตรวจของแอป กรุณาขอให้เลขาเตรียมใหม่', 'ai_proposal_invalid');
  }
  // Deleting a job or an expense taken from the connected sheet: its row goes too (owner, 2026-11-17). The card kept where
  // the row was when it was prepared (tools.ts, recordActions.ts).
  const sheetRow = proposal.kind === 'delete_job' || proposal.kind === 'delete_expense' ? deletedRowFromCard(proposal.record) : null;
  let applied: boolean;
  try {
    // With the pictures of the other jobs first; a job of theirs saved from elsewhere meanwhile, and the change goes alone as before.
    const kept = await withPhotosKept(db, userId, proposal, changes);
    applied = kept ? await db.applyChanges(userId, kept) : false;
    if (!applied) applied = await db.applyChanges(userId, changes);
    if (!applied && appointmentChange) {
      const again = await rebasedAppointmentChanges(db, userId, saving, appointmentChange);
      if (again) applied = await db.applyChanges(userId, again);
    }
    if (!applied && boardChange) {
      const again = await rebasedBoardChanges(db, userId, saving, boardChange);
      if (again) applied = await db.applyChanges(userId, again);
    }
  }
  catch (error) {
    // Not applied: the user may press confirm again.
    await db.finishProposal(userId, proposalId, 'pending').catch(() => undefined);
    throw error;
  }
  if (!applied) {
    await db.finishProposal(userId, proposalId, 'stale');
    throw new HttpError(409, 'รายการนี้ถูกแก้ไขจากอีกช่องทางหลังเลขาเตรียมไว้ กรุณาขอให้เลขาเตรียมใหม่', 'ai_proposal_stale');
  }
  await db.finishProposal(userId, proposalId, 'applied');
  // One of several cards to pick from (a money-in slip's jobs, choices.ts): the others go, so the slip is recorded once.
  const group = choiceGroupOf(proposal.args);
  if (group && db.cancelChoices) await db.cancelChoices(userId, group, proposalId).catch(() => console.error('assistant: the other choices were not withdrawn'));
  // A confirmed correction becomes this account's rule (package B); learning never costs the confirmation.
  await learnFromConfirmed(db, userId, proposal, options.channel ?? 'app').catch(() => console.warn('assistant: correction not learned'));
  const target = proposalTarget(proposal.kind);
  // The customer's sheet too (owner, 2026-11-12: "ลงชีต + ในแอปด้วย"): saved in the app already, so the sheet never costs it.
  const rowKind = proposal.kind === 'add_job' ? 'job' as const : proposal.kind === 'add_expense' ? 'expense' as const : null;
  const later = options.sheet === false && rowKind && proposal.record ? { sheetLater: { kind: rowKind, record: proposal.record } } : {};
  const writeRow = async () => {
    const written = await db.writeSheet!(userId, proposalId, rowKind!, proposal.record!).catch(() => null);
    if (written?.status === 'written' && db.linkSheetRow) await db.linkSheetRow(userId, rowKind!, proposal.jobId, written).catch(() => 0);
    return written;
  };
  // `sheetAfterReply` (money saved at once in LINE, whose answer never shows the row): the row is written once LINE's reply
  // has gone out (services/afterReply.ts), so the answer does not wait for Google (owner, 2026-12-22: "บันทึกงานมันแอบจะช้าในไลน์").
  const sheetDue = Boolean(rowKind && proposal.record && db.writeSheet && options.sheet !== false);
  const sheet = sheetDue && !(options.sheetAfterReply && afterReply(writeRow)) ? await writeRow() : null;
  if (sheetRow && db.deleteSheetRows) await db.deleteSheetRows(userId, [sheetRow]).catch(() => null);
  if (proposal.kind === 'delete_expense' && db.dropExpenseSlips) await db.dropExpenseSlips(userId, proposal.jobId).catch(() => 0);
  // A category or job type of เลขา's own on the card (owner, 2026-12-10: "มึงสามารถสร้างหมวดหมู่ขึ้นมาได้เอง"): the account keeps it.
  const ownChoice = proposal.kind === 'add_expense' || proposal.kind === 'edit_expense' ? { category: proposal.record?.category }
    : proposal.kind === 'add_job' || proposal.kind === 'edit_job' ? { jobType: proposal.record?.type } : null;
  if (ownChoice && db.keepOwnChoice) {
    const choice = Object.fromEntries(Object.entries(ownChoice).filter(([, value]) => typeof value === 'string' && value.trim())) as { category?: string; jobType?: string };
    if (Object.keys(choice).length) await db.keepOwnChoice(userId, choice).catch(() => undefined);
  }
  // Files sent in LINE and put on this job or one of its pieces (boardTools.ts): kept with the job now that it is saved.
  const chatFiles = proposal.kind === 'add_job' || proposal.kind === 'edit_job' ? filesOfCard(proposal.args) : [];
  if (chatFiles.length && db.keepWorkFiles) await db.keepWorkFiles(userId, chatFiles, { id: proposal.jobId, name: String(proposal.record?.name ?? ''), client: String(proposal.record?.client ?? '') }).catch(() => console.error('assistant: a chat file was not kept with its job'));
  if (proposal.kind === 'delete_job' && !isDeleteAll(proposal) && db.dropJobFiles) await db.dropJobFiles(userId, proposal.jobId).catch(() => 0);
  // A fixed cost taken out of the list takes its slips with it (owner, 2026-12-05); a month already paid keeps them on its expense.
  const appointment = proposal.kind === 'edit_settings' && APPOINTMENT_CARD_TITLE.test(proposal.title);
  const fixedItems = proposal.kind === 'edit_settings' && !appointment && !boardChange ? proposal.record?.fixedExpenseItems : undefined;
  if (Array.isArray(fixedItems) && db.settleFixedSlips) {
    await db.settleFixedSlips(userId, fixedItems.filter((item): item is { id: string; name: string } => typeof item?.id === 'string' && typeof item?.name === 'string')).catch(() => null);
  }
  // A change to a record taken from the sheet (a payment, an edit): its row gets the new values (owner, 2026-11-18).
  const editKind = target.op === 'set' && !target.insert && proposal.record ? (target.table === 'cashflow_jobs' ? 'job' as const : target.table === 'cashflow_expenses' ? 'expense' as const : null) : null;
  if (editKind && db.writeSheetEdit) await db.writeSheetEdit(userId, editKind, proposal.record!).catch(() => null);
  const named = {
    ...(typeof proposal.record?.name === 'string' && proposal.record.name.trim() ? { name: proposal.record.name.trim().slice(0, 120) } : {}),
    ...(typeof proposal.record?.client === 'string' && proposal.record.client.trim() ? { client: proposal.record.client.trim().slice(0, 120) } : {}),
    ...(proposal.kind === 'add_job' && typeof proposal.record?.startDate === 'string' ? { startDate: proposal.record.startDate } : {}),
    ...(proposal.kind === 'add_job' && typeof proposal.record?.photo === 'string' ? { photo: proposal.record.photo } : {}),
  };
  const appointmentName = appointment ? proposal.changes.find(change => change.label === 'นัด')?.value : undefined;
  const withSheet = { ...(sheet ? { sheet } : {}), ...later, ...named, ...(appointment ? { title: proposal.title, ...(appointmentName ? { name: appointmentName } : {}) } : {}) };
  // The job's LINE reminder as saved, so LINE's done card says when it comes (owner, 2026-12-13).
  const reminderAt = proposal.record?.remindAt, reminderTime = proposal.record?.remindTime;
  // Only a new job, or an edit that set or moved the reminder, shows it again (owner, 2026-12-13: the capsule under เพิ่มงานแล้ว).
  const reminderShown = proposal.kind === 'add_job' || proposal.changes.some(change => change.label === 'เตือนใน LINE');
  const reminder = target.table === 'cashflow_jobs' && reminderShown && typeof reminderAt === 'string' && typeof reminderTime === 'string' && reminderTime
    ? { reminder: { at: reminderAt.slice(0, 10), time: reminderTime,
      about: reminderKindWords(reminderKindOf(proposal.record as { remindKind?: string; isPosted?: boolean; pending?: number }), (proposal.record?.remindNote as string | null) ?? null) } } : {};
  if (target.table === 'cashflow_jobs') return { status: 'applied', kind: proposal.kind, jobId: proposal.jobId, path: jobPath(proposal.kind, proposal.jobId), ...withSheet, ...reminder,
    ...(options.channel === 'line' && (proposal.kind === 'add_job' || proposal.kind === 'edit_job') && proposal.record ? { job: jobFields(proposal.record) } : {}) };
  const path = target.table === 'cashflow_invoices' ? (target.op === 'delete' ? '/invoice' : documentPath({ id: proposal.jobId, documentType: proposal.record!.documentType as 'quotation' | 'invoice' }))
    : target.table === 'cashflow_expenses' ? (target.op === 'delete' ? '/incomeExpense' : `/incomeExpense?expense=${encodeURIComponent(proposal.jobId)}`)
    : target.table === 'cashflow_goals' ? '/split' : proposal.kind === 'edit_issuer_profile' ? '/invoice' : appointment ? '/calendar' : boardChange ? '/calendar?view=board' : '/settings';
  const goal = target.table === 'cashflow_goals' && target.op !== 'delete' && Number(proposal.record?.target) > 0
    ? { goal: { current: Number(proposal.record?.current) || 0, target: Number(proposal.record?.target) } } : {};
  return { status: 'applied', kind: proposal.kind, recordId: proposal.jobId, path,
    ...(target.table === 'cashflow_invoices' && target.op !== 'delete' ? { documentId: proposal.jobId } : {}), ...withSheet, ...goal,
    ...(clientLink ? clientLinkResult(proposal.record as unknown as Invoice, clientLink.code) : {}) };
}

/** The client's link of a document just saved, on the app's own site, and the line that says which link it is. */
function clientLinkResult(record: Invoice, code: string): Pick<ConfirmResult, 'clientLink'> {
  try {
    const url = documentLinkUrl(appOrigin(), code);
    return { clientLink: { url, intro: documentLinkIntro(record), kind: documentLinkKind(record.documentType) } };
  } catch { return {}; }
}
