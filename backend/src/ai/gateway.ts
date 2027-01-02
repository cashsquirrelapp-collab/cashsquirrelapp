import { callStop, callsSoFar } from '../security/callCount.js';
import type { CertRead } from './wht50Match.js';
import { AI_BRAIN, FULL_FOR_RECORDS, type BrainTier } from '../../../shared/aiBrain.js';
import { randomUUID } from 'node:crypto';
import type { AssistantProgress } from '../../../shared/assistantProgress.js';
import type { UserRow } from '../services/lineAssistant.js';
import type { AiConfig } from './config.js';
import { costSplit, costUsd, krarokTokens } from './cost.js';
import { cleanAnswerText } from './moneyChart.js';
import { wht50FactText } from './factLines.js';
import { guardReply, type GuardHit } from './confidentiality.js';
import { billingIssueOf, type BillingIssue } from './billing.js';
import { confidentialAnswer, founderAnswer, founderTopic, techQuestion } from './founderKnowledge.js';
import { FOUNDER_ENTRIES_V1, FOUNDER_QA_V1 } from './knowledgeAdditions/founderIdentityV1.js';
import { selectFounderIdentityV1 } from './knowledgeAdditions/founderIdentityV1Context.js';
import { founderStoryLine, founderStoryReference } from './knowledgeAdditions/founderStoryWeb.js';
import { detectSignals, lookupSignal, type KnowledgeSignal } from './signals.js';
import { knowledgeSnippets, lookupKnowledge } from './knowledge.js';
import { greetingSaid } from '../../../shared/festivals.js';
import { PROMPT_VERSION, bangkokNow, buildSystemPrompt, daysAheadLine, type PromptSlots } from './prompt.js';
import { LIGHT_STYLE } from './lightStyle.js';
import { geminiProvider } from './providers/gemini.js';
import { openaiProvider } from './providers/openai.js';
import { anthropicProvider } from './providers/anthropic.js';
import { featureNavigation } from './navigation.js';
import { hasLink, LinkBook } from './exactLinks.js';
import { plannerBlock, readPlanner } from './planner.js';
import { clearMemoryCommand, decideRoute, recentTurns, routingRecord, wherePage, type Direct, type RoutingOutcome, type RoutingRecord } from './routingPolicy.js';
import { renameReply, renameRequest } from './rename.js';
import { isBoardTool, withoutBoard, type HeldFile } from './boardTools.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { workStagesOf } from '../../../shared/workStages.js';
import type { AppSettings } from '../../../shared/types.js';
import { accountContext, createToolbox, toolsFor, type MemoryStore, type ProposalStore, type ToolContext } from './tools.js';
import { emptyUsage, isTextFile, isVaultFileName, partialUsageOf, ProviderError, subtractUsage, turnFiles, withPartialUsage, type AssistantCard, type ChatFile, type ChatTurn, type Effort, type Provider, type ProviderName, type ProviderResult, type Route, type ToolCall, type ToolOutcome, type ToolSpec, type Usage, type WebSource } from './types.js';
import type { VaultLoader } from './vaultQueries.js';
import { offerLine, offerState } from './bridge.js';
import { dropInvitation, styleReply } from './replyStyle.js';
import { accountingEnabled, autoOfficialLinks, selectAccountingReference } from './accounting/reference.js';
import { OFFICIAL_LINKS } from './accounting/officialLinks.js';
import { ACCOUNTING_TOOLS } from './accounting/tools.js';
import { clientCore, executePastWork, NO_CLIENT } from './pastWork.js';
import { FILE_MARK } from './routingPolicy.js';

// The light model sometimes writes a tool call out as text ("tax_estimate(incomes:[...])") instead of making it
// (real-model test, 2026-10-26). On an accounting turn that is an unfinished answer, never one to show.
const PRINTED_CALL = /^\s*(?:default_api[.:])?([a-z_]{3,40})\s*\([\s\S]*\)\s*$/;
function printedToolCall(text: string): boolean {
  const name = PRINTED_CALL.exec(text)?.[1];
  return Boolean(name && [...toolsFor('chat'), ...toolsFor('action'), ...ACCOUNTING_TOOLS].some(tool => tool.name === name));
}

// Owner, 2026-12-15, a customer's LINE chat: "• wht_rate: 0 … Let's call propose_add_job for all 9 people in the same turn!
// (At most 24 items per call for installments, but". The model wrote its plan out as its answer, the output limit cut it
// off before any tool ran, and the cut-off plan was sent. The names the tools and their arguments go by (propose_add_job,
// wht_rate) are never part of an answer: a text holding one is the model's working, and no part of it is shown.
let systemWords: Set<string> | undefined;
function wordsOfSystem(): Set<string> {
  if (systemWords) return systemWords;
  const words = new Set<string>();
  const walk = (schema: unknown): void => {
    if (!schema || typeof schema !== 'object') return;
    const node = schema as { properties?: Record<string, unknown>; items?: unknown };
    for (const [key, value] of Object.entries(node.properties ?? {})) { if (key.includes('_')) words.add(key); walk(value); }
    walk(node.items);
  };
  for (const tool of [...toolsFor('chat'), ...toolsFor('action'), ...ACCOUNTING_TOOLS]) { if (tool.name.includes('_')) words.add(tool.name); walk(tool.parameters); }
  return (systemWords = words);
}
/** The history's own marks ("[บันทึกแล้ว: … · job_id=…]") carry such names and are taken out of every answer (moneyChart.ts). */
const HISTORY_MARK = /\[(?:การ์ดรอยืนยัน|บันทึกแล้ว|บันทึกไว้ก่อนแล้ว|ส่ง QR แล้ว|แบบร่างเอกสาร):[^\]\n]*\]/g;
/** The text is the model's working, not an answer: it names a tool or one of a tool's arguments. */
export function workingText(text: string): boolean {
  const names = text.replace(HISTORY_MARK, ' ').replace(/https?:\/\/\S+/g, ' ').match(/[a-z][a-z0-9]*(?:_[a-z0-9]+)+/g);
  if (!names) return false;
  const known = wordsOfSystem();
  return names.some(name => known.has(name));
}
/** A text cut off at the output limit, without its half-written last line (a single line stays as it is). */
export function wholeLines(text: string): string {
  const lines = text.trimEnd().split('\n');
  return lines.length > 1 ? lines.slice(0, -1).join('\n').trimEnd() : text;
}

// One request to เลขากระรอก: pick the model (routingPolicy.ts), build the prompt, run the model with the account's tools,
// and hand over from the chat model to the action model when the user wants something done. Returns the reply,
// the cards to draw and what it cost. Nothing is saved here except what the user asked to be remembered;
// changes come back as proposals the user confirms.

const MAX_HISTORY_TURNS = 12;
const MAX_TURN_CHARS = 2000;
/** The message being answered may be long (a pasted list, owner 2026-10-24); earlier turns stay short. */
export const MAX_MESSAGE_CHARS = 6000;

export class AiUnavailableError extends Error {
  constructor(readonly reason: 'disabled' | 'missing_key') { super(`AI unavailable: ${reason}`); }
}

export interface AssistantRequest {
  user: UserRow;
  plan: PromptSlots['plan'];
  /** The paid plan is Plus (shared/plans.ts): เลขา tells Plus's limits. */
  planTier?: 'plus';
  /** A new account's free week of Pro (shared/trial.ts). */
  week?: true;
  /** How far เลขา thinks on this plan (shared/aiBrain.ts); deepLeft: โหมดคิดละเอียด answers left this month (null = no limit).
   *  Absent: as before, no limit. Recording, documents, edits, deletes and files are never limited. */
  brain?: { tier: BrainTier; deepLeft: number | null };
  text: string;
  /** Earlier turns of this conversation, oldest first (the gateway keeps only the most recent ones). */
  history?: ChatTurn[];
  hasAttachment?: boolean;
  /** A picture or PDF with this message (checked by attachment.ts); it goes to the action model. */
  attachment?: ChatFile;
  /** Up to 5 pictures or PDFs with this message (owner, 2026-10-31). */
  attachments?: ChatFile[];
  pendingConfirmation?: boolean;
  pageName?: string;
  channel?: 'app' | 'line';
  /** The name on the account, the one เลขา calls the user by. */
  accountName?: string;
  communicationProfile?: string;
  /** The way of talking the user chose in Settings (shared/talkStyle.ts TALK_MODE_RULES); none for auto. */
  talkMode?: string;
  memories?: string[];
  trialLeft?: number;
  tokensLeft?: number;
  /** Verified subscription/token-cycle metadata, supplied by the server, never by a chat body. */
  access?: { period_end: string | null; tokens_reset_at: string | null; token_limit: number | null };
  /** Skip the router (the model comparison runs each case on a fixed route). */
  forceRoute?: Route;
  /** The app's spend today and its daily cap, from the reservation (server data); drives the soft budget. */
  budget?: { spentTodayUsd: number; capUsd: number };
  /** Which cache the shared rules get on Claude: '1h' while Sonnet is busy, '5m' while it is quiet (from the reservation). */
  cacheHint?: '1h' | '5m';
}

export interface AssistantDependencies {
  config: AiConfig;
  proposals: ProposalStore;
  memory: MemoryStore;
  loadVaultFiles?: VaultLoader;
  providers?: Partial<Record<ProviderName, Provider>>;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  now?: Date;
  /** Sees every tool call and its result (the model comparison uses it to check figures against the data). */
  observe?: (call: ToolCall, outcome: ToolOutcome) => void;
  /** Claude prompt cache mode, for the cost comparison only (production: request.cacheHint, else '1h'). */
  claudeCache?: '1h' | '5m' | 'auto' | 'off';
  /** What it is doing, as it happens, for the chat's live steps (2026-11-04); never blocks or fails the request. */
  onProgress?: (event: AssistantProgress) => void;
  /** A saved document's client link for this account (search_documents client_link; services/documentClientLink.ts). */
  clientLink?: ToolContext['clientLink'];
  /** The plan for the timed job reminders' monthly count (shared/jobReminders.ts). */
  reminderTier?: ToolContext['reminderTier'];
  /** LINE: the account's payment QR picture (payment_qr; services/lineQr.ts paymentQrFor). */
  paymentQr?: ToolContext['paymentQr'];
  /** LINE: files sent in the chat and not kept yet, newest first; read only when the message is about work. */
  heldFiles?: () => Promise<HeldFile[]>;
}

export interface ModelCall {
  route: Route;
  provider: ProviderName;
  model: string;
  usage: Usage;
  /** Real provider spend of this call. */
  costUsd: number;
  /** What the user pays for it (costSplit): the shared rules' cache write priced as a read; 0 for a failed attempt. */
  billableUsd: number;
  /** The app's own share: the shared cache write, or the whole of a failed attempt. */
  overheadUsd: number;
  cacheSavedUsd: number;
  steps: number;
  toolCalls: { name: string; args: unknown }[];
  stoppedAt?: ProviderResult['stoppedAt'];
  /** A smart-model attempt that failed after these rounds; the request went on without it. */
  failed?: boolean;
}

export interface AssistantReply {
  route: Route;
  handedOff: boolean;
  text: string;
  cards: AssistantCard[];
  calls: ModelCall[];
  /** Real provider spend of the whole request (every call, failed attempts included). */
  costUsd: number;
  /** What the user pays (Krarok Tokens come from this) and the app's own share of costUsd. */
  billableUsd: number;
  overheadUsd: number;
  /** Krarok Tokens to charge for this request. */
  tokens: number;
  promptVersion: string;
  /** What an attached file shows (note_from_file), for the chat to send with its later messages. */
  memo?: string;
  /** Feature knowledge signals of this message (signals.ts), for the owner's report; never charged. */
  signals?: KnowledgeSignal[];
  /** Why this model, what each model cost, escalations and the outcome (cashflow_ai_usage.routing); no user words. */
  routing?: RoutingRecord;
  /** Several slips read at once: the question for the first money-in slip that waits (which job, or what income). */
  slipAsk?: string;
  /** ใบ 50 ทวิ among the files of a LINE message (slipFast.ts): what each says and which file it is, for LINE to keep it
   *  with its job (lineVaultChat.ts). */
  certs?: (CertRead & { at: number })[];
  /** The lines the app put under a list's cards (what got no card, how many records are left): already in `text`, and
   *  kept when the first line is replaced (service.ts: money saved at once). */
  listNotes?: string[];
}

/** Answers a message when the OpenAI light model fails (gateway attempt). */
export const LIGHT_BACKUP_MODEL = 'gemini-3.5-flash-lite';
const providerFor = (model: string): ProviderName => (/^gemini/i.test(model) ? 'gemini' : /^claude/i.test(model) ? 'anthropic' : 'openai');

const FALLBACK_TEXT = {
  // Never ask the owner to send it one step at a time (owner, 2026-10-24: "บอกทีละขั้นตอน ... มันก็เสียเวลา").
  max_steps: 'ขออภัยครับ คำขอนี้ยังทำไม่เสร็จในรอบเดียว ลองบอกชื่องานหรือลูกค้าให้ชัดขึ้นอีกนิดได้ไหมครับ',
  proposal_at_limit: 'เตรียมรายการที่แสดงบนการ์ดให้ตรวจแล้วครับ ยังไม่ได้บันทึก กรุณาตรวจรายละเอียดก่อนกดยืนยัน หากขอหลายอย่าง ให้ตรวจว่าการ์ดครอบคลุมครบก่อนครับ',
  empty: 'ขออภัยครับ ตอนนี้ยังตอบไม่ได้ ลองพิมพ์ใหม่อีกครั้งนะครับ',
  // A questions card with no words from the model (it ends the turn).
  questions: 'รบกวนตอบคำถามด้านล่างเพื่อให้ผมทำต่อได้ครับ',
  // Cut off at the output limit on the action route with nothing made (a list too long for one round).
  cut: 'ขออภัยครับ รอบนี้ผมทำไม่จบ ยังไม่ได้บันทึกหรือเตรียมรายการใด ลองส่งมาอีกครั้ง ถ้ารายการยาวมากแบ่งส่งเป็นสองข้อความได้เลยครับ',
  // Sonnet failed on a change the light model must not take over (owner's brief, 2026-10-25, phase 5).
  blocked: 'ขออภัยครับ ตอนนี้ระบบที่ใช้ทำงานนี้ขัดข้องชั่วคราว จึงยังไม่ได้เตรียมหรือแก้รายการใด กรุณาลองใหม่อีกครั้งในอีกสักครู่ครับ',
};
/** Cut off at the output limit after some cards were made: how many are ready, and that the rest is still to do. */
const cutCardsText = (count: number) => `เตรียมการ์ดให้ตรวจได้ ${count} รายการครับ ส่วนที่เหลือยังทำไม่ครบในรอบนี้ ตรวจที่ได้ก่อน แล้วส่งส่วนที่เหลือมาอีกครั้งได้เลย`;
/** The line a questions card carries when the model wrote nothing (LINE leaves it out: it asks one question at a time). */
export const QUESTIONS_LEAD = FALLBACK_TEXT.questions;
// Tools whose success leaves something behind (a saved proposal or memory). After one ran, the request is never
// answered again by the other model, so nothing is prepared twice (brief: no repeated tool action on a model switch).
const LASTING = /^(?:propose_|remember$|forget_memory$)/;

// Fewer tokens without dropping a rule (owner, 2026-10-28: "ความฉลาดยังจะคงไว้"): what each request needs only.
/** Words that say a change was made or a reminder will come: never true of an answer from the conversation route. */
// Owner, 2026-12-16, LINE screenshots: "ตั้งเตือนรับเงิน 11,800 บาท พรุ่งนี้บ่ายสามให้เรียบร้อยแล้วจ้าา" and "จดนัดแก้ดราฟ ORN
// Thongthai พรุ่งนี้บ่ายสามให้เรียบร้อยแล้วจ้าา" went out with no card: the amount, client, day and time put more than 30
// characters between the verb and เรียบร้อย. A finished "…ให้แล้ว" / "เรียบร้อย" is caught up to 90 characters on; a bare แล้ว
// keeps the short reach, since it is also "and then" in a question back ("บอกเวลามาแล้วเลขาจะ…").
// Then the same evening (owner, LINE): "ลบออก" after a slip got "จัดให้ ลบรายการนี้ออกให้แล้วน้าา 😆" and nothing was deleted
// ("มันโกหกเว้ย"): a delete, an edit, a move or a cancel said done is caught the same way.
const DONE_END = '(?:ให้(?:เรียบร้อย)?แล้ว|เรียบร้อย(?:แล้ว)?)(?=$|[^ก-๙]|ครับ|ค่ะ|คะ|จ้|จ๊|นะ|น้|เน้อ|ฮะ|งับ|ค้าบ|เลย)';
const CLAIMS_DONE = new RegExp(`(?:ลง(?:ปฏิทิน|ตาราง(?:งาน)?|นัด)|ตั้ง(?:เตือน|เวลาเตือน)|จดนัด|จัดลง|เพิ่มนัด)(?:[^\\n]{0,30}?(?:แล้ว|เรียบร้อย)|[^\\n]{0,90}?${DONE_END})|(?:จด|เพิ่ม|ใส่|เซฟ|บันทึก|ลบ|แก้|เปลี่ยน|ย้าย|อัปเดต|ยกเลิก)[^\\n]{0,90}?${DONE_END}|(?:ลบ|เอา)[^\\n]{0,30}?ออก(?:ให้)?(?:แล้ว|เรียบร้อย)|` + /บันทึก(?:ให้)?(?:แล้ว|เรียบร้อย)|จะ[^\n]{0,20}?เตือน(?:ให้|คุณ|นะ)|(?:เตือน|แจ้ง)ให้(?:แล้ว|เรียบร้อย)|การ์ด[^\n]{0,40}?(?:ไว้ให้|ให้แล้ว|เรียบร้อย)|(?:เตรียม|ทำ)[^\n]{0,30}?ไว้ให้(?:แล้ว)?|จัดการ(?:ให้)?(?:เรียบร้อย)?แล้ว|นี่ไง\s*การ์ด/.source);
export const claimsDone = (text: string) => CLAIMS_DONE.test(text.normalize('NFC'));
// Owner, 2026-12-15, a LINE screenshot: "QR รับเงินยอด ฿11,800 ตามนี้เลยจ้า สแกนแล้วจ่ายโลด" with no picture, and "ใบแจ้งหนี้
// เดี๋ยวเลขาจัดให้แป๊บเดียว รอตรวจการ์ดแล้วกดยืนยัน" with no card. Both went out as they were.
/** A card promised or pointed at ("เดี๋ยวเลขาจัดให้", "รอตรวจการ์ด"): untrue when no card was made. */
const CLAIMS_CARD = /เดี๋ยว(?:เลขา|ผม|หนู|ดิฉัน|เรา)?\s*(?:จัด|ทำ|ออก|เตรียม|ส่ง)(?:ให้|ไป)|(?:รอ|ลอง)?(?:ตรวจ|เช็ก|เช็ค)การ์ด/u;
/** A QR said to be here or sent ("QR … ตามนี้", "คิวอาร์ … สแกนแล้วจ่าย"): untrue without its picture. */
const CLAIMS_QR = /(?:qr|คิว\s*อา(?:ร์)?)[^\n]{0,40}?(?:ตามนี้|นี่เลย|ให้แล้ว|มาแล้ว|ไปแล้ว|เรียบร้อย|สแกน(?:ได้|แล้ว|จ่าย)|ส่งต่อ)/iu;
export const claimsCard = (text: string) => CLAIMS_CARD.test(text.normalize('NFC'));
export const claimsQr = (text: string) => CLAIMS_QR.test(text.normalize('NFC'));
/** Workers Free cuts a run off at 50 outside calls, and then nothing is sent at all (owner, 2026-12-13: "พอใช้น้องเยอะๆ ...
 *  เงียบหรือหายไปเลย"). Past this many, no further model round or second attempt starts: what is ready is answered, and
 *  the save, the sheet hand-off and LINE's reply still have room. Outside counted work (tests, Node) it never stops. */
export const CALL_STOP_ROOM = 16;
/** 34 on Workers Free (security/callCount.ts callLimit). */
export const callStopAt = () => callStop(CALL_STOP_ROOM);
const nearCallLimit = () => (callsSoFar() ?? 0) >= callStopAt();
/** Told to the action model when its answer said a card was ready or something saved, and no tool ran. */
export const NO_CARD_YET = 'SYSTEM CHECK: your last draft told the user a card was ready or something was saved or set, but no tool was called, so nothing exists and the user sees no card. Earlier assistant lines in the history that say a card is ready are wrong in the same way. Call the right propose_ tool now in this turn (a day with no pay is propose_add_appointment; a job with pay is propose_add_job), then answer in one short line. Never say a card exists unless a tool made it in this answer. A payment QR said to be sent needs payment_qr called in this answer.';

/** Everyday talk on the conversation route gets these tools; anything else hands over (route_to_action) with every tool. */
const SHORT_CHAT_TOOLS = new Set(['remember', 'recall_memories', 'forget_memory', 'feature_lookup', 'navigate_to_feature', 'route_to_action', 'ask_user',
  'money_summary', 'receivables', 'search_jobs', 'financial_summary', 'payment_qr']);
/** A payment QR is talked about: payment_qr goes with this message in LINE (owner, 2026-12-15). */
const QR_WORDS = /qr|คิว\s*อา/iu;
/** Words about the account's records: such a message, or one right after it, keeps every tool. Files and 50 ทวิ joined
 * on 2026-10-31, when the vault opened to everyone (its search_vault and wht_tracking tools are not in the short set). */
// ทวง and สัปดาห์/อาทิตย์ (2026-11-02): asking for a payment reminder or the week's plan needs collection_draft / week_plan.
const RECORD_WORDS = /(ทวง|ติดตามเงิน|สัปดาห์|อาทิตย์|\bweek\b|รายรับ|รายได้|รายจ่าย|ค่าใช้จ่าย|กำไร|ขาดทุน|ยอด|สรุป|เงิน|ลูกค้า|งาน|โปรเจ|ค้าง|กราฟ|สถิติ|สัดส่วน|เอกสาร|ใบ|จ่าย|โอน|บาท|ภาษี|หัก|เป้า|เดือน|ปี|ไตรมาส|อันไหน|ตัวไหน|อันนั้น|อันนี้|ของใคร|ทั้งหมด|เท่าไหร่|เท่าไร|กี่|฿|\d|job|client|money|income|expense|invoice|quotation|paid|owe|month|year|ไฟล์|คลัง|ทวิ|สลิป|สัญญา|\bfiles?\b|vault|wht)/i;
/**
 * Money received or spent, typed or on a slip: the file rules hold how an amount shows the withholding, how an expense
 * is named and the app's expense categories (a typed expense needs them too).
 */
const MONEY_IN = /(โอน|สลิป|รับเงิน|ได้เงิน|จ่ายมา|จ่ายแล้ว|ชำระ|รายจ่าย|ค่าใช้จ่าย|ซื้อ|จ่ายค่า|จ่ายร้าน|จ่ายให้|\bslip\b|\btransfer\b|\bpaid\b|\bexpense|\bbought\b|\bspent\b)/i;
/** Names the app or a user puts in place of a client; never a past-work lookup. */
const PAST_WORK_INTENTS = new Set(['create', 'document', 'file']);
/** Quotations, invoices and the issuer: these tools and DOCUMENT_RULES go with a document in the chat (owner, 2026-10-28). */
const DOCUMENT_TOOLS_WRITE = new Set(['propose_add_document', 'propose_edit_document', 'propose_delete_document', 'propose_update_issuer']);
const DOCUMENT_WORDS = /(ใบ|เอกสาร|บิล|ผู้ออก|ออกต่อ|ข้อมูลร้าน|ข้อมูลธุรกิจ|เลขผู้เสียภาษี|เลขประจำตัวผู้เสียภาษี|quotation|invoice|receipt|\bbill|issuer|\b(?:QT|INV|REC|IV)\b|\b(?:QT|INV|REC)-?\d)/i;
/** The work board is talked about (boardTools.ts): its tools, the fields on a job and the rules go with this message only. */
export const BOARD_WORDS = /(บอร์ด|คั[มน]บั[งน]|kanban|สถานะ|งานย่อย|เทมเพล[ตท]|เท็มเพล[ตท]|แม่แบบ|ขั้นตอน(?:การ)?(?:ทำ)?งาน|ตารางงาน|ดราฟ|(?:คิด|เก็บ|บวก|ชาร์จ)\s*(?:เงิน|ค่า\S{0,12})?\s*เพิ่ม|เกิน\s*(?:รอบ|ครั้ง|จำนวน)|\bdraft|(?:สร้าง|ทำ|จัด|ออกแบบ)\s*ตาราง|\bboard\b|\btemplate|\bworkflow|\bkanban\b)/i;
/** The lines the model writes in a proposal call's say field (closing line), never passed to the tool. */
const SAY = { type: 'string', description: 'One or two short lines to the user about this card in their language: what it will change and the assumptions you made. Nothing is saved yet; never say it is.' };
/** Answers that carry a brief, whose links get their words too. */
const LINKED_READS = new Set(['get_job', 'account_data', 'search_jobs', 'work_board', 'check_schedule']);
/** FILE1, FILE2 in a call's `files` as the files they are; one that is not in the list stays, and the tool refuses it. */
function withFileIds(args: Record<string, unknown>, held: readonly HeldFile[]): Record<string, unknown> {
  const ids = (value: unknown) => (Array.isArray(value) ? value.map(word => held[Number(/^\[?FILE ?(\d{1,2})\]?$/i.exec(String(word))?.[1]) - 1]?.id ?? String(word)) : value);
  const item = (value: unknown) => (value && typeof value === 'object' && 'files' in value ? { ...value, files: ids((value as { files: unknown }).files) } : value);
  if (!args || typeof args !== 'object') return args;
  return { ...args, ...('files' in args ? { files: ids(args.files) } : {}), ...(Array.isArray(args.piece_changes) ? { piece_changes: args.piece_changes.map(item) } : {}) };
}
const withSay = (tool: ToolSpec): ToolSpec => (/^propose_/.test(tool.name) && tool.parameters && typeof tool.parameters === 'object'
  ? { ...tool, parameters: { ...tool.parameters, properties: { ...((tool.parameters as { properties?: Record<string, unknown> }).properties ?? {}), say: SAY } } } : tool);
/** Four or more cards of one kind (a list): how many and their total in baht ("9 รายการ รวม ฿45,000"), else null. The
 *  total shows the person the list was read right before anything is pressed. */
function listTotal(cards: AssistantCard[]): { count: number; text: string } | null {
  const confirms = cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
  if (confirms.length < 4 || new Set(confirms.map(card => card.title)).size !== 1) return null;
  const amounts = confirms.map(card => /฿\s?([\d,]+(?:\.\d+)?)/.exec(card.changes.find(row => /^(?:มูลค่า|จำนวนเงิน|ยอดรับ|ยอดเงิน)$/.test(row.label))?.value ?? '')?.[1]);
  if (!amounts.every(Boolean)) return null;
  const total = amounts.reduce((sum, amount) => sum + Number(amount!.replace(/,/g, '')), 0);
  return { count: confirms.length, text: `฿${total.toLocaleString('en-US', { maximumFractionDigits: 2 })}` };
}
/** The closing line when the model put none in say. */
function closingLine(cards: AssistantCard[], userText: string): string {
  const count = cards.filter(card => card.kind === 'confirm').length;
  const list = /[ก-๙]/.test(userText) ? listTotal(cards) : null;
  if (list) return `เตรียมให้ตรวจแล้ว ${list.count} รายการ รวม ${list.text} ครับ ยังไม่ได้บันทึก ตรวจแล้วกดยืนยันทีละใบ หรือกดยืนยันทั้งหมดได้เลย`;
  if (!/[ก-๙]/.test(userText)) return count > 1 ? `${count} cards are ready to check. Nothing is saved yet: confirm them one by one, or all at once.` : 'The card is ready to check. Nothing is saved yet: review it and press Confirm.';
  return count > 1 ? `เตรียมการ์ดให้ตรวจแล้ว ${count} รายการครับ ยังไม่ได้บันทึก ตรวจแล้วกดยืนยันทีละใบ หรือกดยืนยันทั้งหมดได้เลย` : 'เตรียมการ์ดให้ตรวจแล้วครับ ยังไม่ได้บันทึก ตรวจรายละเอียดแล้วกดยืนยันได้เลย';
}

/**
 * past_work for the saved clients this chat names, looked up before the model starts (owner-approved, 2026-10-28):
 * the model then prepares the card in its first round instead of spending one round on the lookup. Only clients the
 * account already has; a name the account does not have is left for the model to ask or look up as before.
 */
export function pastWorkContext(user: UserRow, texts: string[]): string | undefined {
  const said = clientCore(texts.join(' '));
  if (!said) return undefined;
  const names = [...((user as UserRow & { invoices?: { client?: { name?: string } }[] }).invoices ?? []).map(doc => doc.client?.name), ...(user.jobs ?? []).map(job => (job as { client?: string }).client)];
  const byCore = new Map<string, string>();
  for (const name of names) {
    const core = clientCore(name);
    if (core.length >= 3 && !NO_CLIENT.has(core) && !byCore.has(core) && said.includes(core)) byCore.set(core, String(name).trim());
  }
  // The most specific names first; a shorter name inside a chosen one is the same mention.
  const cores = [...byCore.keys()].sort((a, b) => b.length - a.length).filter((core, index, all) => !all.slice(0, index).some(longer => longer.includes(core))).slice(0, 2);
  if (!cores.length) return undefined;
  return JSON.stringify(cores.map(core => executePastWork({ client: byCore.get(core) }, user).result)).slice(0, 6000);
}

/**
 * The saved issuer profile for the document rules (owner, 2026-10-28: a quotation took ~50 tokens; Sonnet spent a
 * round reading this). The fields a document's issuer needs; bank numbers stay with account_data.
 */
export function issuerContext(user: UserRow): string {
  const row = ((user as UserRow & { issuer_profile?: Record<string, unknown> }).issuer_profile ?? {}) as Record<string, unknown>;
  const field = (key: string, max = 200) => (typeof row[key] === 'string' ? (row[key] as string).trim().slice(0, max) : '');
  const name = field('name');
  return JSON.stringify({ saved: Boolean(name), name, address: field('address', 600), phone: field('phone', 80), email: field('email'), tax_id: field('taxId', 80),
    branch: field('branch', 80), website: field('website'), bank_details_saved: Boolean(field('bankAccount', 80)) });
}

function trimHistory(history: ChatTurn[] = [], keep = MAX_HISTORY_TURNS): ChatTurn[] {
  // An earlier message keeps the text of its spreadsheet or document (2026-11-04), never a picture or PDF.
  return history.slice(-keep).map(turn => {
    const texts = turn.role === 'user' ? turnFiles(turn).filter(isTextFile) : [];
    return { role: turn.role, text: turn.text.slice(0, MAX_TURN_CHARS), ...(texts.length ? { attachments: texts } : {}) };
  });
}

/** A file was sent earlier in the chat (routingPolicy.ts keeps the rule; exported here for earlier importers). */
export { FILE_MARK } from './routingPolicy.js';

/** A code the user pasted (an OTP, a PIN, a verification code) is never repeated back (2026-11-02: one was, in a test). */
export function hideCodes(answer: string, userText: string): string {
  const codes = [...userText.matchAll(/(?:otp|รหัส|pin|code|โค้ด|passcode)[^\d\n]{0,24}(\d{4,8})/gi)].map(match => match[1]);
  return codes.reduce((text, code) => text.split(code).join('••••••'), answer);
}

/** Cited pages fit to show: http(s) only, no credentials in the address, each address once, five at most, short titles. */
export function webSources(pages: readonly WebSource[] | undefined): WebSource[] {
  const out: WebSource[] = [];
  for (const page of pages ?? []) {
    let url: URL;
    try { url = new URL(page.url); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) continue;
    const href = url.toString();
    if (out.some(item => item.url === href)) continue;
    const title = String(page.title || '').replace(/\s+/g, ' ').trim().slice(0, 140) || url.hostname;
    out.push({ title, url: href });
    if (out.length === 5) break;
  }
  return out;
}

export async function runAssistant(request: AssistantRequest, deps: AssistantDependencies): Promise<AssistantReply> {
  const started = Date.now();
  const { config } = deps;
  if (!config.enabled) throw new AiUnavailableError('disabled');

  const providers: Record<ProviderName, Provider> = { gemini: geminiProvider, openai: openaiProvider, anthropic: anthropicProvider, ...deps.providers };
  const keys: Record<ProviderName, string | undefined> = { gemini: config.geminiKey, openai: config.openaiKey, anthropic: config.anthropicKey };
  // Which model and tools (routingPolicy.ts, version 2 unless AI_ROUTING_POLICY=v1): Sonnet for documents, deletes,
  // important edits, complex changes, files, long texts and analysis when it is set and its key exists; everything
  // else, and every request while the key is missing, stays light. A reply to the smart model's own question stays
  // with it (2026-10-24: the owner's address and tax ID, sent after Sonnet asked for the quotation's issuer, went to
  // Gemini and came back empty).
  const policy = config.routingPolicy ?? 'v2';
  const sentFiles = turnFiles(request);
  const hasFile = request.hasAttachment || sentFiles.length > 0;
  // About the person's work on ตารางงาน (planner.ts), told from their own jobs, pieces and statuses. A file sent in LINE comes with the
  // app's own words, not the person's, so those never count.
  const planner = hasFile && request.channel === 'line' ? null : readPlanner(request.user, request.text, recentTurns(request.history), BOARD_WORDS);
  const decision = decideRoute({ text: request.text, history: request.history, hasAttachment: hasFile, pendingConfirmation: request.pendingConfirmation, ...(planner ? { planner } : {}) }, policy);
  const smartReady = Boolean(config.smartModel && keys[providerFor(config.smartModel)]);
  // Soft budget (cost brief, phase 7): past this share of the app's daily cap nothing optional calls Sonnet: no step
  // up from Gemini, and analysis or a long text that Sonnet would only do better stays light. Documents, deletes and
  // important edits still go to Sonnet; the cap itself stops everything (cashflow_ai_reserve).
  const soft = Boolean(request.budget && request.budget.capUsd > 0 && request.budget.spentTodayUsd >= request.budget.capUsd * (config.softBudgetShare ?? 0.8));
  // The owner's button (repositories/aiSwitch.ts; owner, 2026-11-12: "สลับรางรถไฟเฉยๆ"): Gemini out of credit, so Claude
  // runs on Gemini's track. Every request the light model would take goes to Claude in the light model's place, with
  // the light model's effort, no web search and its answer style (LIGHT_STYLE), so the user notices no change. What
  // goes to the smart model anyway (documents, deletes, files, web questions) stays exactly as before.
  const ownerSwitch = Boolean(config.smartForLight && smartReady);
  let smart = smartReady && decision.tier === 'smart' && !(soft && !decision.smartRequired) ? config.smartModel : undefined;
  let required = decision.smartRequired;
  // The plan's brain (shared/aiBrain.ts, owner 2026-12-05). A question that only reads may be held to the light model
  // (Free always, Plus once its โหมดคิดละเอียด answers of the month are used); anything that records, changes data or comes
  // with a file keeps today's settings on every plan, so recording income, expenses and slips is never touched.
  const brain = request.brain;
  const recordsWork = decision.risk === 'create' || decision.risk === 'update' || decision.risk === 'delete' || hasFile || Boolean(request.pendingConfirmation);
  const brainSet = brain ? AI_BRAIN[brain.tier] : null;
  let brainLimited: 'free' | 'deep_used' | null = null;
  if (brain && smart && !decision.smartRequired && !recordsWork && brain.tier !== 'pro'
    && (brain.tier === 'free' || (brain.deepLeft !== null && brain.deepLeft <= 0))) {
    smart = undefined;
    brainLimited = brain.tier === 'free' ? 'free' : 'deep_used';
  }
  const deepUsed = Boolean(brain && smart && !decision.smartRequired && !recordsWork);
  const readSteps = brainSet && !recordsWork ? Math.min(brainSet.steps, 12) : config.maxToolSteps;
  const historyKeep = brainSet ? (recordsWork ? Math.max(FULL_FOR_RECORDS.history, brainSet.history) : brainSet.history) : MAX_HISTORY_TURNS;
  const webUses = brainSet ? Math.min(brainSet.webSearches, config.webSearchMaxUses) : config.webSearchMaxUses;
  // A held question is answered short; the line about the plans is added after the answer (service.ts).
  const briefStyle = brainLimited ? `\n\nPLAN: answer this in a short summary, at most 6 lines, with the account's own figures. Do not mention plans or upgrades; the app adds that line.` : '';
  // GPT-6 Luna as the light model (owner, 2026-11-18): if OpenAI turns a message down or is out (a setting it does not take,
  // an outage, a wrong key), that message is answered by Gemini 3.5 Flash-Lite instead, once, so เลขา never stops on it.
  let lightBackedUp = false;
  const lightModel = (route: Route) => ownerSwitch ? config.smartModel! : lightBackedUp ? LIGHT_BACKUP_MODEL
    : route === 'chat' ? config.chatModel : config.actionModel;
  const modelFor = (route: Route) => smart ?? lightModel(route);
  const firstRoute = request.forceRoute ?? decision.tools;
  // Both keys are checked up front: a chat request can hand over to the action model mid-request. The light
  // models are the ones checked, because a hard request falls back to them when the smart model fails.
  for (const route of firstRoute === 'chat' ? ['chat', 'action'] as const : ['action'] as const) {
    if (!keys[providerFor(lightModel(route))]) throw new AiUnavailableError('missing_key');
  }

  // The file in the chat: this message's, else the latest one named in the recent history (" [แนบไฟล์: name]").
  // Several files in one message (2026-10-31): every name of this message's, else of the latest message that had files.
  const recentFiles = [...(request.history ?? []).slice(-6)].reverse().map(turn => [...turn.text.matchAll(/ \[แนบไฟล์: ([^\]\n]{1,160})\]/g)].map(match => match[1])).find(names => names.length) ?? [];
  // Only pictures and PDFs can go to the vault: the text of a spreadsheet or document never becomes an attach card.
  const attachmentNames = (sentFiles.length ? sentFiles.map(file => file.name) : recentFiles).filter(isVaultFileName);
  const attachmentName = attachmentNames[0] || '';
  const heldFiles = planner && request.channel === 'line' && deps.heldFiles ? (await deps.heldFiles().catch(() => [])).slice(0, 10) : [];
  const toolbox = createToolbox({ user: request.user, heldFiles, proposals: deps.proposals, memory: deps.memory, loadVaultFiles: deps.loadVaultFiles, now: deps.now,
    isAdmin: request.plan === 'admin', requestText: request.text, hasAttachment: sentFiles.length > 0, accountName: request.accountName, channel: request.channel,
    attachmentName, attachmentNames, clientLink: deps.clientLink, reminderTier: deps.reminderTier, paymentQr: request.channel === 'line' ? deps.paymentQr : undefined });
  const memos: string[] = [];
  const signals: KnowledgeSignal[] = detectSignals(request.text, request.history);
  const calls: ModelCall[] = [];
  const cards: AssistantCard[] = [];
  // For the routing log: what happened besides the first model's answer.
  const escalations: string[] = ownerSwitch ? ['owner_switch'] : [];
  const toolNames: string[] = [];
  let fallback: 'light' | 'blocked' | null = null;
  let providerRetries = 0;
  let lasting = 0;
  let failedWrites = 0;
  let directUsed = false;
  const guardHits: GuardHit[] = [];
  const listNotes: string[] = [];
  const billing: BillingIssue[] = [];

  const reply = (text: string, handedOff: boolean, outcome: RoutingOutcome): AssistantReply => {
    const sum = (pick: (call: ModelCall) => number) => calls.reduce((total, call) => total + pick(call), 0);
    const total = sum(call => call.costUsd);
    const billable = sum(call => call.billableUsd);
    const round = (value: number) => Number(value.toFixed(6));
    const routing = routingRecord(decision, {
      ...(decision.direct && !directUsed ? { tier: decision.tier, reason: `${decision.reason}_declined` } : {}),
      tools_first: firstRoute, handed_off: handedOff, escalations, fallback, provider_retries: providerRetries,
      calls: calls.map(call => ({ provider: call.provider, model: call.model, route: call.route, usd: round(call.costUsd), billable_usd: round(call.billableUsd),
        input: call.usage.inputTokens, cached: call.usage.cachedInputTokens, write: call.usage.cacheWriteTokens || 0, write_1h: call.usage.cacheWrite1hTokens || 0,
        output: call.usage.outputTokens, thinking: call.usage.thinkingTokens, steps: call.steps, ...(call.failed ? { failed: true } : {}) })),
      tool_calls: toolNames.slice(0, 30), latency_ms: Math.max(0, Date.now() - started), outcome,
      proposal_ids: cards.flatMap(card => (card.kind === 'confirm' ? [card.id] : [])).slice(0, 20),
      cost: { actual_usd: round(total), billable_usd: round(billable), cache_overhead_usd: round(sum(call => (call.failed ? 0 : call.overheadUsd))),
        failed_attempt_usd: round(sum(call => (call.failed ? call.costUsd : 0))), quota_overrun_usd: 0, cache_saved_usd: round(sum(call => call.cacheSavedUsd)) },
      ...(soft ? { budget: 'soft' as const } : {}),
      ...(guardHits.length ? { guard: guardHits } : {}),
      ...(decision.web ? { web: { searches: sum(call => call.usage.webSearches || 0), sources: cards.filter(card => card.kind === 'sources').reduce((count, card) => count + (card.kind === 'sources' ? card.items.length : 0), 0) } } : {}),
      ...(billing.length ? { billing } : {}),
      ...(brain ? { brain: { tier: brain.tier, ...(brainLimited ? { limited: brainLimited } : {}),
        ...(deepUsed && calls.some(call => call.model === config.smartModel && !call.failed) ? { deep: true as const } : {}) } } : {}),
      ...(calls.some(call => call.provider === 'anthropic') ? { claude_cache: deps.claudeCache ?? request.cacheHint ?? '1h' } : {}),
    });
    return {
      route: handedOff ? 'action' : firstRoute, handedOff, text, cards, calls,
      // Krarok Tokens come from what the user pays, never from the shared cache write or a failed attempt. A rare
      // message that still ends above the ceiling (its last round) is charged the ceiling; the app pays the rest.
      // Nothing is charged when no model answered (an exact answer, or a change held back while Sonnet is down).
      costUsd: total, billableUsd: billable, overheadUsd: Math.max(0, total - billable),
      tokens: billable > 0 ? Math.min(krarokTokens(billable, config.tokenUsd), config.messageTokenCap) : 0, promptVersion: PROMPT_VERSION,
      routing,
      ...(memos.length ? { memo: memos.join('\n').slice(0, 1500) } : {}),
      ...(signals.length ? { signals: signals.slice(0, 3) } : {}),
      ...(listNotes.length ? { listNotes: [...listNotes] } : {}),
    };
  };

  // Approved V1 connection only: keep legacy knowledge and routing intact, but select public founder facts here.
  // Normalise only the reference used for retrieval. The user's message and the existing router stay unchanged.
  // Bound bare creator aliases to biographical questions: a creator of Facebook, a video or a client's job
  // must not become Krarok's founder just because the same noun appears in the request.
  const founderReference = (text: string) => text.normalize('NFC')
    .replace(/แอปนี้|แอพนี้|เว็บไซต์นี้|เว็บนี้|ระบบนี้|โปรแกรมนี้|\b(?:this|the) app\b/gi, 'Krarok')
    .replace(/(?:ผู้สร้าง|ผู้พัฒนา|คน(?:ที่)?(?:สร้าง|พัฒนา))\s*(?:ของ\s*)?(?:Krarok\b|กระรอก(?:ตุนเงิน)?|เลขา(?:กระรอก)?|มึง|คุณ|นาย|แก|เธอ|ตัวเอง)(?=\s|$|[?？!.,]|เป็น|คือ|มี|ชื่อ|เขา|เค้า|นิสัย|บุคลิก|เรียน|ทำ|คิด|มอง|อยาก|เกิด|ก่อตั้ง|รวย|รายได้|ทรัพย์สิน|ครอบครัว)/gi, 'ผู้ก่อตั้ง Krarok')
    .replace(/(?:ผู้สร้าง|ผู้พัฒนา|คน(?:ที่)?(?:สร้าง|พัฒนา))(?=\s*(?:$|[?？!.,]|(?:ครับ|ค่ะ|คะ|คับ|หน่อย|มา)(?:$|[?？!.,])|เป็น(?:คน|ใคร)|คือใคร|ชื่อ(?:อะไร|ใคร|ว่า|จริง)|นิสัย|บุคลิก|เรียน(?:อะไร|จบ|ที่ไหน|ด้าน|สาย)|(?:เขา|เค้า)(?:เป็น|มี|คิด|มอง|อยาก|เรียน)|มี(?:นิสัย|บุคลิก|พื้นฐาน|ประวัติ|รายได้|ทรัพย์สิน|เป้าหมาย|วิสัยทัศน์|ทีม|พนักงาน|แฟน|ครอบครัว|เงิน|ทัศนคติ)|ทำไม|คิด(?:อะไร|ยังไง|อย่างไร)|มอง(?:อะไร|ยังไง|อย่างไร)|อยาก(?:ให้|ทำ|เป็น)|รายได้|ทรัพย์สิน|ครอบครัว|ก่อตั้ง|เกิด(?:วัน|เมื่อ|ปี)|ทำอะไร|ทำงาน|อยู่(?:ที่ไหน|ไหน)|(?:จน|รวย)(?:ไหม|มั้ย)))/g, 'ผู้ก่อตั้ง Krarok')
    // Krarok's CEO, owner or maker by any of those words is its founder (owner, 2026-10-31: "ประวัติผู้สร้าง CEO ...
    // น้องไปจำชื่อใครก็ไม่รู้"): the question gets the founder's own facts, never a guessed name. A client's CEO
    // ("CEO ของบริษัท ABC") stays a work question.
    .replace(/(?:CEO|ซีอีโอ|ผู้บริหาร|เจ้าของ|คน(?:ที่)?(?:ทำ|คิด))\s*(?:ของ\s*)?(?:Krarok\b|กระรอก(?:ตุนเงิน)?|แอป|แอพ|เว็บ(?:ไซต์)?)/gi, 'ผู้ก่อตั้ง Krarok')
    .replace(/ใคร(?:คือ|เป็น)\s*(?:CEO|ซีอีโอ)(?=\s*(?:$|[?？!.,]|ครับ|ค่ะ|คะ|หน่อย|ของ\s*(?:Krarok|กระรอก)))|(?:^|\s)(?:CEO|ซีอีโอ)\s*(?:คือ|เป็น)?\s*ใคร|(?:CEO|ซีอีโอ)\s*ชื่อ(?:อะไร|ใคร)|ประวัติ\s*(?:CEO|ซีอีโอ)/gi, ' ใครเป็นผู้ก่อตั้ง Krarok')
    .replace(/ใคร(?:คือ|เป็น)\s*ผู้ก่อตั้ง\s*Krarok/gi, 'ใครสร้าง Krarok')
    .replace(/เล่า(?:เรื่อง|ของ)?\s*ผู้ก่อตั้ง/g, 'เล่าประวัติผู้ก่อตั้ง')
    .replace(/(?:เป็น|คือ)คน(?:ยังไง|อย่างไร|แบบไหน)/g, 'มีบุคลิกอย่างไร')
    .replace(/คิดอะไรอยู่/g, 'มีแนวคิดการสร้างอย่างไร')
    .replace(/\byour\s+(?:creator|developer|maker)\b|\b(?:the\s+)?creator of Krarok\b|\bthe creator(?=\s*(?:$|[?？!.,]|like\b))/gi, 'Krarok founder')
    .replace(/\bwhat is (?:the )?Krarok founder like\b/gi, 'Krarok founder personality');
  // Look at the immediately previous user turn, not assistant text or an older founder conversation.
  const previousUserText = request.history?.filter(turn => turn.role === 'user').at(-1)?.text;
  const previousUserQuestion = previousUserText ? founderReference(previousUserText) : undefined;
  const founderLanguage = /[ก-๙]/.test(request.text) ? 'th' : 'en';
  // Select clauses separately so a founder question plus an account-income read does not become a request for
  // the founder's private income. Mixed requests still go through the existing model/tool flow.
  const founderClauses = request.text.split(/\n+|[;；]|\s+(?:and|also|then)\s+|(?:แล้ว|และ)(?:ก็)?|พร้อม(?:กับ)?|นอกจากนี้|\s+ช่วย(?=สรุป|เปิด|ดู|เพิ่ม|แก้ไข|ลบ|ค้นหา)/i).map(text => text.trim()).filter(Boolean);
  const selectFounder = (text: string) => {
    const question = founderReference(text);
    const selected = selectFounderIdentityV1(question, { previousUserQuestion, language: founderLanguage });
    if (selected) return selected;
    if (founderTopic(text) === 'team' && /krarok|กระรอก/i.test(question)) {
      return selectFounderIdentityV1('ผู้ก่อตั้ง Krarok มีทีมกี่คน', { language: founderLanguage });
    }
    // The legacy recogniser also supports unambiguous ownership wording such as "Who owns Krarok?".
    // Map only that wording to the V1 identity; never fall back to the broad legacy owner/job match.
    return /^(?:who owns (?:krarok|this app)|(?:krarok|กระรอก(?:ตุนเงิน)?|แอปนี้|เว็บนี้)(?:เป็น)?ของใคร)/i.test(text)
      ? selectFounderIdentityV1(founderLanguage === 'th' ? 'ใครสร้าง Krarok' : 'Who created Krarok?', { language: founderLanguage })
      : undefined;
  };
  const founderSelections = founderClauses.map(selectFounder).filter(selection => selection !== undefined);
  // Preserve the shared subject in "Who created Krarok and why?". Only merge factual context; a full-message
  // privacy match can come from a separate account-income clause and must not replace the clause selections.
  const completeFounderQuestion = founderClauses.length > 1 ? selectFounder(request.text) : undefined;
  if (completeFounderQuestion?.kind === 'context') founderSelections.push(completeFounderQuestion);
  // Topic entries may say only "Park". Always ground factual founder answers in the existing full identity,
  // including when a preceding model answer invented a different name. Do not load biography for private queries.
  const founderIdentity = founderSelections.some(selection => selection.kind === 'context')
    ? FOUNDER_ENTRIES_V1.find(entry => entry.id === 'identity') : undefined;
  // Deduplicate shared guidance and repeated facts across the selected clauses. No metadata enters the prompt.
  // A factual founder question also gets the founder's own story from the website (/founder, owner 2026-10-31), the parts it
  // is about; a private question (restricted) never does.
  const story = founderIdentity ? founderStoryReference(request.text, founderLanguage) : undefined;
  const founder = founderSelections.length
    ? [...new Set([
      ...(founderIdentity ? [founderLanguage === 'th' ? founderIdentity.text_th : founderIdentity.text_en] : []),
      ...founderSelections.flatMap(selection => selection.text.split('\n\n')),
      ...(story ? [story] : []),
    ])].join('\n\n')
    : undefined;

  // Exact questions need no model (brief, phase 2): where a page is, a plain "call me …" / "no emoji", who made
  // Krarok and why, and what AI is behind เลขา. Anything the rule cannot answer goes on to the model as usual.
  const answerDirectly = async (kind: Direct): Promise<{ text: string; cards: AssistantCard[] } | undefined> => {
    if (kind === 'founder') {
      // A direct candidate is a suggestion from the unchanged router, not permission to drop another request.
      if (founderClauses.length !== 1 || firstRoute !== 'chat' || /[.!。].*\S|[?？].*\S/.test(request.text.trim().replace(/[?？.!。]+$/, ''))) return undefined;
      // Account reads can also use the chat tools; they must not disappear behind a founder-only answer.
      if (/รายรับ|รายจ่าย|เงินคงเหลือ|ลูกค้า|ยอด(?:เงิน|รวม)|ใบ(?:เสนอราคา|แจ้งหนี้)|งานล่าสุด|\b(?:income|expenses?|invoices?|balance|payments?|jobs?|clients?)\b/i.test(request.text)) return undefined;
      const selected = founderSelections[0];
      const topic = founderTopic(request.text);
      if (selected?.kind === 'restricted') return undefined;
      // Contact, assistant-origin and team answers remain available from the public legacy source (the team answer follows
      // the founder's story since 2026-10-31: one founder and two teammates).
      if (topic === 'contact' || topic === 'secretary' || topic === 'team') return { text: founderAnswer(topic, request.text), cards: [] };
      if (selected?.kind !== 'context' || selected.entryIds.length !== 1) return undefined;
      const entryId = selected.entryIds[0];
      const qaId = ({ identity: 'who', background: 'background', origin: 'why', vision: 'vision' } as Record<string, string>)[entryId];
      if (!qaId) return undefined;
      const qa = FOUNDER_QA_V1.find(item => item.id === `${qaId}-${founderLanguage}`);
      const entry = FOUNDER_ENTRIES_V1.find(item => item.id === entryId)!;
      // English background QA starts with "No" for one particular question; use the qualified biography for variants.
      const fact = founderLanguage === 'en' && entryId === 'background' ? entry.text_en
        : qa?.answer ?? (founderLanguage === 'th' ? entry.text_th : entry.text_en);
      // With the founder's own words from the website story and where to read it all (owner, 2026-10-31); still no model.
      const text = `${fact}\n\n${founderStoryLine(qaId as 'who' | 'background' | 'why' | 'vision', founderLanguage)}`;
      return { text: styleReply(text, { userText: request.text, preferences: [request.communicationProfile, ...(request.memories ?? [])], channel: request.channel }), cards: [] };
    }
    if (kind === 'confidential') {
      const asked = techQuestion(request.text);
      return asked ? { text: confidentialAnswer(asked, request.text), cards: [] } : undefined;
    }
    if (kind === 'knowledge') {
      const page = wherePage(request.text);
      const card = page ? featureNavigation(page, { isAdmin: request.plan === 'admin', requestText: request.text }, true) : undefined;
      return card?.kind === 'navigation' ? { text: `อยู่ที่หน้า **${card.label}** ครับ กดปุ่มด้านล่างเพื่อเปิดได้เลย`, cards: [card] } : undefined;
    }
    // A new name to be called is a change of the account's name: a card to type and save it (owner, 2026-10-27).
    const rename = kind === 'rename' ? renameRequest(request.text) : undefined;
    const memory = rename ? undefined : clearMemoryCommand(request.text);
    if (rename || memory?.kind === 'preferred_name') {
      toolNames.push('rename_card');
      const asked = renameReply(rename ? rename.name ?? '' : memory!.value, request.accountName, request.channel);
      return { text: asked.text, cards: asked.card ? [asked.card] : [] };
    }
    if (!memory) return undefined;
    toolNames.push('remember');
    const outcome = await toolbox({ id: 'direct-memory', name: 'remember', args: { ...memory } });
    if ((outcome.result as { ok?: unknown } | null)?.ok !== true) return undefined;
    return { text: memory.kind === 'emoji' ? 'รับทราบครับ ต่อไปจะไม่ใช้อีโมจิ' : `รับทราบครับ ต่อไปจะเรียกว่า “${memory.value}”`, cards: [] };
  };
  if (decision.direct && !request.forceRoute) {
    const direct = await answerDirectly(decision.direct);
    if (direct) {
      directUsed = true;
      cards.push(...direct.cards);
      return reply(direct.text, false, 'direct');
    }
  }

  // A how/where question about the app also looks at the labels the pages show today (uiKnowledge.ts).
  // Accounting Brain (brief "ACCOUNTING BRAIN & TAX NAVIGATOR", 2026-10-26): on an accounting or tax message only, and
  // only while it is on for this account (AI_ACCOUNTING, admins first), a short reference and five read-only tools.
  // Every other message keeps exactly the existing prompt, tools and cost.
  const accounting = accountingEnabled(config.accounting, request.plan) ? selectAccountingReference(request.text, request.history) : undefined;
  // With it on, the closed ภาษี page no longer means "tax is not available" (knowledge.ts).
  const knowledge = knowledgeSnippets(lookupKnowledge(request.text, 3, { ui: decision.intent === 'feature_help' || (decision.asking && decision.intent !== 'analysis'), accounting: Boolean(accounting) }));
  const context = accountContext(request.user, deps.now, request.access);
  // Links are words to the model (exactLinks.ts): this message's first, then the person's earlier ones, the latest first. A link in an answer
  // of ours is put back to the one it stood for before it gets a word, and one cut off at the end of a kept answer gets none.
  const book = new LinkBook();
  const words = (text: string) => (decision.web ? text : book.hide(text));
  const asked = words(request.text);
  const before = [...(request.history ?? [])].slice(-historyKeep).map(turn => ({ ...turn }));
  for (const turn of [...before].reverse()) if (turn.role === 'user') turn.text = words(turn.text);
  for (const turn of [...before].reverse()) if (turn.role === 'assistant') turn.text = words(book.show(turn.text.length >= 1000 ? turn.text.replace(/https?:\/\/\S+$/, '') : turn.text).text);
  const plannerNow = planner ? plannerBlock(request.user, planner, todayInBangkok(deps.now), book) : undefined;
  /** A link the model typed that is nobody's: not in the chat, not in the account. A file's own text may hold others. */
  const strange = (link: string) => !hasFile && ![request.text, ...(request.history ?? []).map(turn => turn.text)].some(text => hasLink(text, link) || FILE_MARK.test(text)) && !hasLink(JSON.stringify(request.user), link);
  const turns: ChatTurn[] = [...trimHistory(before, historyKeep), { role: 'user', text: asked.slice(0, MAX_MESSAGE_CHARS), ...(sentFiles.length ? { attachments: sentFiles } : {}) }];
  const recentUser = (request.history ?? []).filter(turn => turn.role === 'user').slice(-4).map(turn => turn.text);
  const files = hasFile || (request.history ?? []).slice(-12).some(turn => FILE_MARK.test(turn.text))
    || decision.intent === 'payment' || [request.text, ...recentUser.slice(-2)].some(text => MONEY_IN.test(text));
  const shortTools = !planner && !accounting && !hasFile && !request.pendingConfirmation && decision.intent === 'chat'
    && ![request.text, ...recentUser.slice(-2)].some(text => RECORD_WORDS.test(text));
  const qrHere = request.channel === 'line' && Boolean(deps.paymentQr)
    && [request.text, ...(request.history ?? []).slice(-4).map(turn => turn.text)].some(text => QR_WORDS.test(text));
  const documents = hasFile || DOCUMENT_WORDS.test(request.text) || decision.intent === 'document'
    || (request.history ?? []).slice(-12).some(turn => DOCUMENT_WORDS.test(turn.text) || FILE_MARK.test(turn.text));
  // The person's own statuses are board words too ("เอางานพี่เมย์ไปไว้ดราฟ 2").
  const ownStatuses = workStagesOf(request.user.settings as AppSettings | null).map(stage => stage.label.toLowerCase()).filter(label => label.length > 2);
  const aboutBoard = (text: string) => BOARD_WORDS.test(text) || ownStatuses.some(label => text.toLowerCase().includes(label));
  const boardTalk = Boolean(planner) || !hasFile && (decision.reason === 'board_setup' || [request.text, ...(request.history ?? []).slice(-4).map(turn => turn.text)].some(aboutBoard));
  const sayLines: string[] = [];
  // Records of a list that got no card (propose_add_records): told to the user by the app, since a turn that made cards
  // ends before the model reads the tool's answer.
  const notListed = { skipped: [] as string[], remaining: 0 };
  let pastWork: string | undefined | null = null;
  const pastWorkFor = (handoff?: string) => {
    if (pastWork === null) pastWork = PAST_WORK_INTENTS.has(decision.intent) || handoff !== undefined ? pastWorkContext(request.user, [request.text, ...recentUser, handoff ?? '']) : undefined;
    return pastWork;
  };

  const timeout = AbortSignal.timeout(config.timeoutMs);
  const signal = deps.signal ? AbortSignal.any([deps.signal, timeout]) : timeout;

  let lastEditError: string | undefined;
  // Per-message ceiling (owner, 2026-10-24: 100 Krarok Tokens a message). Before each further tool round the loop
  // stops if the cost so far plus one more round like the last would pass it; the cards prepared so far stay.
  // The ceiling counts what the user pays (the shared cache write is the app's, cost brief phase 4); the request's own
  // safety limit counts the real spend. Either one stops before another paid round, never in the middle of one.
  const ceilingUsd = config.messageTokenCap * config.tokenUsd;
  const billableBefore = () => calls.reduce((sum, call) => sum + call.billableUsd, 0);
  const actualBefore = () => calls.reduce((sum, call) => sum + call.costUsd, 0);
  const record = (route: Route, name: ProviderName, model: string, usage: Usage, steps: number, extra: Partial<ModelCall> = {}) => {
    const split = costSplit(name, model, usage);
    const failed = extra.failed === true;
    calls.push({ route, provider: name, model, usage, costUsd: split.actual, billableUsd: failed ? 0 : split.billable,
      overheadUsd: failed ? split.actual : split.cacheOverhead, cacheSavedUsd: split.cacheSaved, steps, toolCalls: [], ...extra });
  };
  /** A failed attempt's finished rounds still cost real money: counted, never charged to the user. */
  const noteFailed = (route: Route, error: unknown) => {
    const issue = billingIssueOf(error);
    if (issue && !billing.includes(issue)) billing.push(issue);
    const partial = partialUsageOf(error);
    if (partial && (partial.usage.inputTokens || partial.usage.outputTokens)) record(route, partial.provider, partial.model, partial.usage, 0, { failed: true });
  };

  // The chat's live steps: a listener that throws or is slow never touches the answer.
  let modelRounds = 0;
  const progress = (event: AssistantProgress) => { try { deps.onProgress?.(event); } catch { /* the steps are only a display */ } };
  const run = async (route: Route, handoff?: string): Promise<ProviderResult> => {
    lastEditError = undefined;
    const short = route === 'chat' && shortTools;
    const docs = documents || DOCUMENT_WORDS.test(handoff ?? '');
    // attach_file only with a file in this chat, in the app (LINE keeps its files through its own vault cards). In LINE,
    // only for several pictures sent at once (owner, 2026-11-06: "ทำให้ส่งหลายรูปแล้วผูกบิลอัตโนมัติด้วย"): its cards say
    // which picture goes with which record, and each picture is attached when its record is confirmed (lineFileLinks.ts).
    const attachHere = Boolean(attachmentName) && (request.channel !== 'line' || (sentFiles.length > 0 && attachmentNames.length > 1));
    const board = boardTalk || aboutBoard(handoff ?? '');
    const availableTools = [...toolsFor(route).filter(tool => (!short || SHORT_CHAT_TOOLS.has(tool.name) || (board && isBoardTool(tool.name))) && (board || !isBoardTool(tool.name)) && (docs || !DOCUMENT_TOOLS_WRITE.has(tool.name))
      && (attachHere || tool.name !== 'attach_file') && (qrHere || tool.name !== 'payment_qr')).map(tool => withSay(board ? tool : withoutBoard(tool))),
      ...(accounting ? ACCOUNTING_TOOLS : [])];
    const allowed = new Set(availableTools.map(tool => tool.name));
    // What this run prepared, kept here so a provider failure after it cannot lose a saved card (cost brief, phase 4).
    const prepared: AssistantCard[] = [];
    let lastingHere = 0;
    const execute = async (asked: ToolCall) => {
      // The closing line rides on the proposal call (say); the tool itself never sees it.
      let call = asked;
      let say: string | undefined;
      if (/^propose_/.test(asked.name) && asked.args && typeof asked.args === 'object' && 'say' in asked.args) {
        const { say: line, ...args } = asked.args as Record<string, unknown>;
        say = typeof line === 'string' ? line.trim().slice(0, 300) : undefined;
        call = { ...asked, args };
      }
      const permitted = allowed.has(call.name);
      if (permitted) progress({ kind: 'tool', name: call.name });
      const exact = book.showIn(call.args);
      const wrongLink = /^propose_/.test(call.name) && exact.unknown.some(strange);
      call = { ...call, args: withFileIds(exact.value, heldFiles) };
      const answered: ToolOutcome = !permitted ? { result: { ok: false, error: 'เครื่องมือนี้ไม่เปิดให้ใช้ในคำขอนี้' } }
        : wrongLink ? { result: { ok: false, error: 'ลิงก์นี้ไม่ตรงกับลิงก์ในแชทหรือในข้อมูลเดิม เขียนเป็นคำจากรายการ LINKS (LINK1, LINK2) หรือขอให้ผู้ใช้ส่งลิงก์มาใหม่' } } : await toolbox(call);
      const outcome = planner && LINKED_READS.has(call.name) ? { ...answered, result: book.hideIn(answered.result) } : answered;
      toolNames.push(call.name);
      const succeeded = permitted && (outcome.result as { ok?: unknown } | null)?.ok !== false;
      if (succeeded && LASTING.test(call.name)) { lasting += 1; lastingHere += 1; }
      if ('card' in outcome && outcome.card) prepared.push(outcome.card);
      if ('extraCards' in outcome && outcome.extraCards) prepared.push(...outcome.extraCards);
      if (/^propose_/.test(call.name) && !succeeded) failedWrites += 1;
      if ('memo' in outcome && outcome.memo && !memos.includes(outcome.memo)) memos.push(outcome.memo);
      if (call.name === 'feature_lookup') {
        const missed = lookupSignal(String((call.args as { query?: unknown } | undefined)?.query ?? ''));
        if (missed && !signals.some(signal => signal.kind === 'not_found')) signals.push(missed);
      }
      // This edit tool returns local validation messages, never provider text or raw service errors.
      // Preserve the last actionable failure at the budget boundary without buying another turn.
      // A later tool result clears it, so an earlier, already-resolved failure cannot leak through.
      const validation = outcome.result as { ok?: unknown; error?: unknown } | null;
      lastEditError = permitted && call.name === 'propose_edit_job'
        && validation?.ok === false && typeof validation.error === 'string'
        ? validation.error.slice(0, 1200) : undefined;
      deps.observe?.(call, outcome);
      // A card was prepared: this call lets the turn end after its step (no paid round only for the closing line).
      const madeCard = succeeded && /^propose_/.test(call.name)
        && ((outcome as ToolOutcome).card?.kind === 'confirm' || Boolean((outcome as ToolOutcome).extraCards?.some(card => card.kind === 'confirm')));
      if (madeCard && say && !sayLines.includes(say)) sayLines.push(say);
      if (madeCard && call.name === 'propose_add_records') {
        const told = outcome.result as { skipped?: { record?: unknown }[]; remaining?: unknown } | null;
        for (const row of Array.isArray(told?.skipped) ? told.skipped : []) if (typeof row?.record === 'string' && row.record) notListed.skipped.push(row.record);
        notListed.remaining += Math.max(0, Number(told?.remaining) || 0);
      }
      return madeCard ? { ...outcome, closesTurn: true } : outcome;
    };
    const model = modelFor(route);
    const name = providerFor(model);
    // Claude standing in for the light model (the owner's button): the light model's settings and style.
    const asLight = ownerSwitch && !smart;
    // Outside facts (routingPolicy.webResearch): Claude's own web search on the conversation route, one search in LINE
    // (its answer has a 20-second deadline), two in the app.
    const web = Boolean(decision.web && route === 'chat' && name === 'anthropic' && !asLight && webUses > 0);
    const greeting = request.channel === 'line' ? greetingSaid(deps.now ?? new Date()) : null;
    const system = buildSystemPrompt({
      route, plan: request.plan, ...(request.planTier ? { tier: request.planTier } : {}), ...(request.week ? { week: true as const } : {}), trialLeft: request.trialLeft, tokensLeft: request.tokensLeft,
      accountName: request.accountName, communicationProfile: request.communicationProfile, ...(request.talkMode ? { talkMode: request.talkMode } : {}), memories: request.memories,
      nowLocal: bangkokNow(deps.now), daysAhead: daysAheadLine(deps.now), ...(greeting ? { greeting } : {}), pageName: request.pageName, channel: request.channel, knowledge, founder, accounting: accounting?.text, accountContext: context,
      offer: offerLine(offerState(request.text, request.history)),
      ...(route === 'action' ? { files, documents: docs, pastWork: pastWorkFor(handoff), ...(docs ? { issuer: issuerContext(request.user) } : {}) } : {}),
      ...(short ? { shortTools: true } : {}),
      ...(board ? { board: true } : {}),
      ...(plannerNow ? { planner: plannerNow } : {}),
      ...(planner || book.links.length ? { links: book.list() || '(none so far)' } : {}),
      ...(heldFiles.length ? { waitingFiles: heldFiles.map((file, index) => `FILE${index + 1} = ${file.name}${file.sent ? `, sent ${file.sent}` : ''}`).join('\n') } : {}),
      ...(web ? { web: true } : {}),
    }) + (handoff ? `\n\nHANDOVER FROM THE CONVERSATION ASSISTANT: ${handoff}` : '') + (asLight ? `\n\n${LIGHT_STYLE}` : '') + briefStyle;
    // Gemini Flash-Lite thinks least by default; the action model reasons a little before changing data.
    // Claude reasons more on changes (medium) and answers questions at low effort.
    const effort: Effort = name === 'anthropic' ? (asLight || route === 'chat' ? 'low' : 'medium') : route === 'chat' && name === 'gemini' ? 'minimal' : 'low';
    // The next round is estimated from the last one with its cache writes priced as reads: the shared rules are
    // written once (the first request of an hour) and read on every round after it.
    let previous = emptyUsage();
    const overBudget = (usage: Usage) => {
      const last = subtractUsage(usage, previous);
      previous = usage;
      const next = costUsd(name, model, { ...last, cachedInputTokens: last.cachedInputTokens + (last.cacheWriteTokens || 0), cacheWriteTokens: 0, cacheWrite1hTokens: 0 });
      const now = costSplit(name, model, usage);
      return billableBefore() + now.billable + next > ceilingUsd || actualBefore() + now.actual + next > (config.requestCostLimitUsd ?? 0.3) || nearCallLimit();
    };
    progress({ kind: 'model', route, round: modelRounds++, files: sentFiles.length, web });
    let result: ProviderResult;
    try {
      result = await providers[name].run({
        apiKey: keys[name]!, model, system, turns, tools: availableTools,
        maxOutputTokens: config.maxOutputTokens[route], effort, execute,
        maxSteps: readSteps, signal, fetchImpl: deps.fetchImpl, overBudget,
        onRetry: () => { providerRetries += 1; }, ...(deps.claudeCache ?? request.cacheHint ? { cacheMode: deps.claudeCache ?? request.cacheHint } : {}),
        ...(web ? { webSearch: { maxUses: request.channel === 'line' ? 1 : webUses } } : {}),
      });
    } catch (error) {
      // A card was prepared and saved before the provider failed (a timeout on the closing line, an outage): keep it,
      // so the user can confirm it instead of asking again and getting it prepared twice.
      if (!(lastingHere > 0 && prepared.some(card => card.kind === 'confirm' || card.kind === 'questions'))) throw withPartialUsage(error, { usage: previous, provider: name, model });
      result = { provider: name, model, text: '', usage: previous, toolCalls: [], cards: prepared, steps: 0, stoppedAt: 'interrupted' };
    }
    record(route, name, result.model || model, result.usage, result.steps, { toolCalls: result.toolCalls, ...(result.stoppedAt ? { stoppedAt: result.stoppedAt } : {}) });
    cards.push(...result.cards);
    return result;
  };
  const held = (route: Route): ProviderResult => ({ provider: providerFor(lightModel(route)), model: '', text: FALLBACK_TEXT.blocked, usage: emptyUsage(), toolCalls: [], cards: [], steps: 0 });

  // The smart model failing (credit used up, a wrong key, an outage) never stops เลขา: while time is left, the same
  // request is answered again by the light model. Cards from the failed attempt are dropped with it; their saved
  // proposals expire unconfirmed after 30 minutes. Version 2 holds back a document, delete, important edit or complex
  // change instead (the light model must not make those for Sonnet), and anything after a saved proposal or memory.
  const runLight = async (route: Route, handoff?: string): Promise<ProviderResult> => {
    try { return await run(route, handoff); }
    catch (error) {
      // Only before anything lasting was saved, and only once per message.
      if (!(error instanceof ProviderError) || signal.aborted || error.provider !== 'openai' || lightBackedUp || ownerSwitch || lasting > 0 || !keys.gemini) throw error;
      console.warn('ai: light model failed, Gemini answers', { status: error.status });
      noteFailed(route, error);
      lightBackedUp = true;
      escalations.push('light_backup');
      return run(route, handoff);
    }
  };
  const attempt = async (route: Route, handoff?: string): Promise<ProviderResult> => {
    if (!smart) return runLight(route, handoff);
    try { return await run(route, handoff); }
    catch (error) {
      if (!(error instanceof ProviderError) || signal.aborted) throw error;
      console.warn('ai: smart model failed', { model: smart, status: error.status });
      noteFailed(route, error);
      smart = undefined;
      if (policy === 'v2' && ((required && !config.lightFallbackWrites) || lasting > 0)) { fallback = 'blocked'; return held(route); }
      fallback = 'light';
      return runLight(route, handoff);
    }
  };

  let result = await attempt(firstRoute);
  let handedOff = false;
  if (firstRoute === 'chat' && result.handoff !== undefined) {
    handedOff = true;
    const summary = result.handoff || request.text;
    // The conversation model handed over a change Sonnet makes (a document, a delete, an important edit): the action
    // model is Sonnet then (brief, phase 5). Plain changes stay with the light action model.
    if (policy === 'v2' && !smart && smartReady && !fallback && !soft) {
      const next = decideRoute({ text: `${summary}\n${request.text}` }, 'v2');
      if (next.tier === 'smart' && next.smartRequired) {
        escalations.push(`handoff_${next.reason}`);
        smart = config.smartModel;
        required = true;
      }
    }
    result = await attempt('action', summary);
  }
  // The conversation route has no tool that saves (owner, 2026-12-13: "ลงปฏิทินเรียบร้อย ... อันนี้คือคำโกหก น้องไม่ได้ลงจริงๆ"):
  // when its answer says something was saved, set, put on the calendar or will be reminded, the action model takes the
  // message once, with every tool, instead of that answer reaching the person.
  const noQr = () => qrHere && claimsQr(result.text) && !cards.some(card => card.kind === 'payment_qr');
  const doing = () => cards.filter(card => card.kind !== 'payment_qr');
  if (firstRoute === 'chat' && !handedOff && !decision.asking && ((!cards.some(card => card.kind === 'confirm') && claimsDone(result.text))
    || (!cards.some(card => card.kind === 'confirm' || card.kind === 'questions') && claimsCard(result.text)) || noQr()) && !signal.aborted && !nearCallLimit()) {
    handedOff = true;
    escalations.push('claimed_done');
    result = await attempt('action', request.text);
  }
  // The action route can say the same with no tool called (owner, 2026-12-13, a LINE screenshot: "เตรียมการ์ดนัดหมายไว้ให้
  // แล้ว" twice and no card; "บั๊กอีกแล้วไม่ขึ้นการ์ดแจ้งเตือนให้"): once more, told plainly that nothing exists yet, on the
  // smart model when it is there, so the card is really made in this turn.
  if ((firstRoute === 'action' || handedOff) && !decision.asking && ((!doing().length && (claimsDone(result.text) || claimsCard(result.text))) || noQr()) && !signal.aborted && !nearCallLimit()) {
    escalations.push('claimed_done_action');
    handedOff = true;
    if (!smart && smartReady && !soft) smart = config.smartModel;
    result = await attempt('action', `${request.text}\n${NO_CARD_YET}`);
  }
  // The answer is the model's working (it names a tool or an argument), or the action route was cut off at the output
  // limit with nothing made (owner, 2026-12-15: "ทำไมมันขึ้นแบบนี้ให้กับลูกค้า"): never shown. The smart model takes the
  // message once on the action route, where the tools the light model was reaching for are; on every plan, since this is
  // the app's own miss. When it cannot (no smart model, the day's soft budget, something already saved), the answer below
  // is the plain "could not finish" line.
  const unfinished = () => workingText(result.text) || Boolean(result.cut && (firstRoute === 'action' || handedOff) && !cards.length);
  if (unfinished() && smartReady && smart !== config.smartModel && !soft && !fallback && !lasting && !signal.aborted && !nearCallLimit()) {
    escalations.push(workingText(result.text) ? 'working_text' : 'cut_answer');
    smart = config.smartModel;
    if (firstRoute === 'chat') handedOff = true;
    result = await attempt('action', handedOff ? request.text : undefined);
  }
  const lastRoute: Route = handedOff ? 'action' : firstRoute;
  const again = handedOff ? request.text : undefined;
  if (policy === 'v1') {
    // The light model sometimes ends with no text and no card. While time is left, the smart model answers once more
    // instead of the user seeing "ตอนนี้ยังตอบไม่ได้".
    if (!result.text.trim() && !cards.length && !result.stoppedAt && !smart && smartReady && !soft && !signal.aborted && !nearCallLimit()) {
      escalations.push('empty_answer');
      smart = config.smartModel;
      result = await attempt(lastRoute, again);
    }
  } else if (!cards.length && !smart && smartReady && !soft && !fallback && !brainLimited && !(brain?.tier === 'free' && !recordsWork) && !escalations.length && !lasting && !signal.aborted && !nearCallLimit() && billableBefore() < ceilingUsd / 2) {
    // One step up at most, only when the light model could not finish and left nothing behind: no answer, stuck in
    // tool calls, or its change kept failing the tool's checks. If Sonnet then fails, the light answer stands.
    const reason = !result.text.trim() && !result.stoppedAt ? 'empty_answer'
      : result.stoppedAt === 'max_steps' ? 'max_steps' : failedWrites >= 3 ? 'tool_errors'
      : accounting && printedToolCall(result.text) ? 'printed_call' : undefined;
    if (reason) {
      escalations.push(reason);
      smart = config.smartModel;
      const light = result;
      try { result = await run(lastRoute, again); }
      catch (error) {
        if (!(error instanceof ProviderError) || signal.aborted) throw error;
        console.warn('ai: smart model failed after the light answer', { model: smart, status: error.status });
        noteFailed(lastRoute, error);
        smart = undefined;
        fallback = 'light';
        result = light;
      }
    }
  }

  // Same response contract for Gemini and Sonnet: no character-drawn charts, no table repeating a money card. Then the
  // confidentiality check (Master Backlog Part 3): no AI provider or model names, internals or keys, for every account.
  // House style (replyStyle.ts): no emoji unless the user used them, no made-up tool links.
  // The turn ended with its cards (ProviderResult.closed): the model's say lines, else the standard line.
  // More cards than say lines shown (a list made with one call per record; owner, 2026-12-15: nine cards came with the
  // first three cards' own remarks, "ยอดกู้ พี่แดง / ยอดกู้ ส้ม / ยอดกู้ บอส"): one line for all of them instead.
  if (result.closed && !result.text.trim() && cards.some(card => card.kind === 'confirm')) {
    const thai = /[ก-๙]/.test(request.text);
    const said = sayLines.length > 3 ? '' : sayLines.join('\n');
    // The model writes its line before the list is added up: the total goes under it when it is not already there.
    const list = said && thai ? listTotal(cards) : null;
    const lines = [said || closingLine(cards, request.text)];
    if (list && !said.replace(/,/g, '').includes(list.text.replace(/[฿,]/g, ''))) lines.push(`รวม ${list.count} รายการ: ${list.text}`);
    if (notListed.skipped.length) {
      const names = `${notListed.skipped.slice(0, 5).join(', ')}${notListed.skipped.length > 5 ? (thai ? ' และอื่นๆ' : ' and more') : ''}`;
      listNotes.push(thai ? `เตรียมไม่ได้ ${notListed.skipped.length} รายการ: ${names}` : `Not prepared (${notListed.skipped.length}): ${names}`);
    }
    if (notListed.remaining) listNotes.push(thai ? `ยังเหลืออีก ${notListed.remaining} รายการที่ยังไม่ได้เตรียม ส่งรายการที่เหลือมาอีกครั้งได้เลยครับ` : `${notListed.remaining} more are not prepared yet: send the rest again.`);
    result = { ...result, text: [...lines, ...listNotes].join('\n') };
  }
  // Still the model's working (no smart model took it, or it wrote one too): nothing of it is shown. An answer cut off at
  // the output limit keeps its whole lines only; on the action route with nothing made it is not an answer at all.
  const working = workingText(result.text);
  const cutShort = Boolean(result.cut) && lastRoute === 'action' && !cards.length;
  if (working) guardHits.push('working');
  else if (result.cut) guardHits.push('cut');
  const finalText = working || cutShort || (accounting && printedToolCall(result.text)) ? '' : result.cut ? wholeLines(result.text) : result.text;
  // A filing or refund answer always comes with the official site (brief 4C), even when the model did not ask for it.
  if (accounting && !cards.some(card => card.kind === 'official_link')) {
    for (const id of autoOfficialLinks(accounting.topics)) cards.push({ kind: 'official_link', ...OFFICIAL_LINKS[id] });
  }
  // The pages a web answer cites, under it (owner, 2026-11-01: "แปะลิงก์อ้างอิงช่วงท้าย"): the provider's own citations only.
  const sources = decision.web && config.webSearchMaxUses > 0 && finalText.trim() ? webSources(result.sources) : [];
  if (sources.length) cards.push({ kind: 'sources', items: sources });
  // One QR picture per amount: a request handed over to the action model may ask for the same one again.
  const qrSent = new Set<string>();
  for (let at = cards.length - 1; at >= 0; at -= 1) {
    const card = cards[at];
    if (card.kind !== 'payment_qr') continue;
    if (qrSent.has(card.amount)) cards.splice(at, 1); else qrSent.add(card.amount);
  }
  // The conversation route saved nothing: a closing paragraph that only invites more is dropped (replyStyle.ts).
  const spoken = lastRoute === 'chat' && !cards.length ? dropInvitation(finalText) : finalText;
  const styled = styleReply(cleanAnswerText(wht50FactText(spoken, cards, Boolean(request.hasAttachment || request.attachments?.length)), cards), { userText: request.text, preferences: [request.communicationProfile, ...(request.memories ?? [])], channel: request.channel });
  const checked = guardReply(styled, { userText: request.text, userData: () => JSON.stringify(request.user) });
  guardHits.push(...checked.hits);
  const answer = book.show(hideCodes(checked.text, request.text)).text;
  const hasConfirm = cards.some(card => card.kind === 'confirm');
  const text = answer
    || (hasConfirm && result.cut ? cutCardsText(cards.filter(card => card.kind === 'confirm').length)
      : cutShort ? FALLBACK_TEXT.cut
      // The model's own words were its working and are not shown: the cards it made get the standard line.
      : hasConfirm && working ? closingLine(cards, request.text)
      : hasConfirm && result.stoppedAt ? FALLBACK_TEXT.proposal_at_limit
      // Questions shown: say so, never "could not finish" (2026-10-25: a first-of-the-hour Sonnet request).
      : cards.some(card => card.kind === 'questions') ? FALLBACK_TEXT.questions
      : result.stoppedAt ? lastEditError || FALLBACK_TEXT.max_steps
      : cards.length ? '' : FALLBACK_TEXT.empty);
  // (fallback is set inside attempt(); TypeScript does not see that.)
  const outcome: RoutingOutcome = (fallback as typeof fallback | 'blocked') === 'blocked' ? 'blocked'
    : cards.some(card => card.kind === 'confirm') ? 'card'
    : cards.some(card => card.kind === 'questions') ? 'questions'
    : result.stoppedAt ?? (answer || cards.length ? 'answer' : 'empty');
  return reply(text, handedOff, outcome);
}

/** The routing log of a request that failed before an answer (the service saves it with the released usage row). */
export function failedRouting(request: Pick<AssistantRequest, 'text' | 'history' | 'hasAttachment' | 'attachment' | 'attachments' | 'pendingConfirmation'>, config: AiConfig, error: unknown, latencyMs: number): RoutingRecord {
  const decision = decideRoute({ text: request.text, history: request.history, hasAttachment: request.hasAttachment || turnFiles(request).length > 0, pendingConfirmation: request.pendingConfirmation }, config.routingPolicy ?? 'v2');
  const name = (error as Error | undefined)?.name;
  const issue = billingIssueOf(error);
  const kind = issue ? `billing_${issue}` : error instanceof AiUnavailableError ? `unavailable_${error.reason}`
    : error instanceof ProviderError ? `provider_${error.provider}_${error.status}`
    : name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'other';
  // The rounds that finished before the failure still cost real money: logged as the app's, never charged.
  const partial = partialUsageOf(error);
  const actual = partial ? costUsd(partial.provider, partial.model, partial.usage) : 0;
  return routingRecord(decision, { outcome: 'error', error: kind, latency_ms: Math.max(0, latencyMs),
    ...(partial && actual > 0 ? {
      calls: [{ provider: partial.provider, model: partial.model, route: decision.tools, usd: Number(actual.toFixed(6)), billable_usd: 0, input: partial.usage.inputTokens,
        cached: partial.usage.cachedInputTokens, write: partial.usage.cacheWriteTokens || 0, write_1h: partial.usage.cacheWrite1hTokens || 0,
        output: partial.usage.outputTokens, thinking: partial.usage.thinkingTokens, steps: 0, failed: true }],
      cost: { actual_usd: Number(actual.toFixed(6)), billable_usd: 0, cache_overhead_usd: 0, failed_attempt_usd: Number(actual.toFixed(6)), quota_overrun_usd: 0, cache_saved_usd: 0 },
    } : {}) });
}

/** Proposals and memories kept in memory: for tests and the model comparison (the handler uses the database). */
export function memoryStores() {
  const proposals = new Map<string, import('./tools.js').Proposal>();
  const remembered: { id: string; userId: string; kind: string; value: string }[] = [];
  return {
    proposals: { async save(proposal) { proposals.set(proposal.id, proposal); } } as ProposalStore,
    memory: {
      async remember(userId, kind, value) { remembered.push({ id: randomUUID(), userId, kind, value }); },
      async list(userId) { return remembered.filter(row => row.userId === userId).map(({ id, kind, value }) => ({ id, kind, value })); },
      async forget(userId, rows) {
        const ids = new Set(rows.map(row => row.id));
        const before = remembered.length;
        for (let index = remembered.length - 1; index >= 0; index--) if (remembered[index].userId === userId && ids.has(remembered[index].id)) remembered.splice(index, 1);
        return before - remembered.length;
      },
    } as MemoryStore,
    saved: proposals,
    remembered,
  };
}
