import type { JobNow, PieceNow } from '../services/lineJobNow.js';
import type { MoneyChartCard } from './moneyChart.js';
import type { AskQuestion } from '../../../shared/askQuestions.js';
// เลขากระรอก AI Gateway: the shapes every part of the gateway shares. Nothing here calls a provider.

export type Route = 'chat' | 'action';
export type ProviderName = 'gemini' | 'openai' | 'anthropic';
export type Effort = 'minimal' | 'low' | 'medium';

/** A picture or PDF sent with one user turn (never stored). */
export interface ChatFile { name: string; mimeType: string; data: string }
/** `attachment`: one file with this user turn; `attachments`: up to 5 (owner, 2026-10-31: "ไม่เกิน 5 ภาพ ละไฟล์ล่ะ"). */
/** `at` (ms): when it was said, where the channel keeps it (LINE's room); routing continues only recent work. */
export interface ChatTurn { role: 'user' | 'assistant'; text: string; attachment?: ChatFile; attachments?: ChatFile[]; at?: number }
/** The files of a turn, whichever way they came. */
export const turnFiles = (turn: Pick<ChatTurn, 'attachment' | 'attachments'>): ChatFile[] => (turn.attachments?.length ? turn.attachments : turn.attachment ? [turn.attachment] : []);
/** When a turn has several files, each is named before it, so an answer and an attach card can say which one. */
export const fileLabel = (index: number, name: string) => `ไฟล์ที่ ${index + 1}: ${name}`;
/** A spreadsheet or document read into text on the person's device (attachment.ts): the models get it as text. */
export const isTextFile = (file: ChatFile) => file.mimeType === 'text/plain';
export const textOfFile = (file: ChatFile) => Buffer.from(file.data, 'base64').toString('utf8');
/** Pictures and PDFs only: the files the vault can keep (a spreadsheet's text is never attached to a job). */
export const isVaultFileName = (name: string) => /\.(jpe?g|png|webp|pdf)$/i.test(name);

/** A tool as the models see it: a name, what it is for, and a JSON-Schema object for its arguments. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
}

export interface ToolCall { id: string; name: string; args: Record<string, unknown> }

/** What a tool hands back: the data the model reads, plus anything the chat screen should draw. */
export interface ToolOutcome {
  result: unknown;
  /** note_from_file: what an attached file shows, carried into later messages (the file is not sent again). */
  memo?: string;
  /** A card for the chat (same kinds the screen already draws: summary, project, document, confirm). */
  card?: AssistantCard;
  /** More cards from the same tool call (several documents found). */
  extraCards?: AssistantCard[];
  /** Set by route_to_action: the chat model asks the gateway to hand the request to the action model. */
  handoff?: string;
  /**
   * The turn ends after this tool round (ask_user: the user answers next). The model's own words from the same
   * response are the reply; no further paid round only to write a lead-in line (cost brief, 2026-10-25).
   */
  endTurn?: boolean;
  /**
   * A card was prepared (owner, 2026-10-28: fewer tokens). When every call of a step closes it, the turn ends there:
   * the gateway shows the lines the model put in the call's say field, with no paid round only to write them.
   */
  closesTurn?: boolean;
}

/** A field the user may change on a confirmation card before confirming (owner, 2026-10-24: "แก้ไขยอดได้ในแชทเลย"). */
export interface EditField { field: string; label: string; type: 'text' | 'money' | 'date' | 'choice'; value: string; options?: string[] }
/** What LINE's reminder card shows of an appointment (lineAppointmentCard.ts). */
export interface AppointmentCardInfo {
  id: string; title: string; date: string; start: string | null;
  /** When the LINE reminder comes (Bangkok); null when it has none. */
  remindAt: string | null; remindTime: string | null;
  /** No time was given, so เลขา set UNTIMED_START (shared/appointments.ts). */
  timeSetForYou?: boolean;
  /** Why it has no reminder, when one was asked for and could not be set. */
  noReminder?: string;
  /** A change to one already on the calendar. */
  edited?: boolean;
  /** It comes every week: "ทุกวันเสาร์ อาทิตย์" (shared/appointments.ts repeatWords). */
  repeat?: string;
  /** Set when this is a job's reminder, not an appointment's: แก้ไขเวลา then moves the job's reminder. */
  jobId?: string;
  /** What a job's reminder is about ("ส่งงาน", "ลูกค้าชำระเงิน"). */
  about?: string;
}

/** One of a move's `lines` that is about งานย่อย: `now` when all of them stand alike, `words` for what the status and the day do not say. */
export interface TouchedPiece { line: string; /** The pieces the line is about. */ ids?: string[]; name: string; now?: PieceNow; words: string[] }
/** A status as its own page shows it: the word, and its colour (shared/workStages.ts tone). */
export interface BoardTag { label: string; tone?: number }
/** What LINE's board card shows (lineBoardCard.ts): the board as set up, or one job moved on it. */
export interface BoardCardInfo {
  about?: string; stages?: BoardTag[]; removed?: string[]; templates?: { name: string; pieces: string[] }[];
  /** `pieces`: the งานย่อย added; `lines`: what changed on them, or on the job's brief and files, a line each. */
  move?: { id?: string; name: string; status?: BoardTag; pieces?: string; lines?: string[];
    /** How the job stands once it is saved, for LINE's card (services/lineJobNow.ts), and its client. */
    now?: JobNow; client?: string;
    /** The งานย่อย changed, for the `lines` that are about them: how each stands now, and the words left to say. */
    touched?: TouchedPiece[] };
}

export type AssistantCard =
  | { kind: 'summary'; period: string; income: string; expense: string; balance: string;
      /** The money left against the month before (this month only): "+฿2,100 จากเดือนก่อน" (owner's design A, 2026-10-27). */
      previous?: { change: string; direction: 'up' | 'down' | 'same'; balance?: string; label?: string; current?: string };
      /** The part of the income spent, 0 and up (above 1 when more went out than came in); absent without income. */
      spentShare?: number;
      /** Still to come this month, and the money left if it all comes (owner's card design, 2026-11-26). */
      pending?: string; ifPaid?: string }
  | { kind: 'project'; name: string; client: string; amount: string; status: string }
  /** status: whether the client signed or acknowledged it (shared/quoteApproval.ts clientResponseText), when it has a client page. */
  | { kind: 'document'; docType: string; number: string; client: string; amount: string; path: string; status?: string }
  /** A saved document's client link (owner, 2026-12-10: "ถ้ากูขอต้องทำให้กูได้นะ"): the document, and its krarok.com/q/<code>
   *  made on the server (services/documentClientLink.ts), never a URL from a model. LINE: the intro, then the link alone. */
  | { kind: 'client_link'; url: string; intro: string; linkKind: 'sign' | 'acknowledge' | 'view'; docType: string; number: string; client: string; amount: string; path: string }
  | { kind: 'navigation'; label: string; path: string; autoOpen: boolean }
  /** LINE only: the account's PromptPay QR the payment_qr tool made (owner, 2026-12-15); LINE sends the picture. */
  | { kind: 'payment_qr'; imageUrl: string; amount: string; text: string }
  /** Past a plan's monthly count (owner, 2026-12-04: "แนะนำให้เติมโปรหรือเติมพลัสเลยในแชท"): Plus and/or Pro with their
   * price and a button each into the plans page. LINE shows its own plan cards instead (lineBridge.ts). */
  | UpgradeCard
  | { kind: 'confirm'; id: string; title: string; changes: { label: string; value: string }[]; edit?: EditField[];
      /** From a paste of many records (batchEntries.ts): the line it came from and what kind of record, for grouping. */
      entry?: { line: number; kind: 'income' | 'expense' | 'job' };
      /** Set when a stored chat is opened again, or when the app saved it at once (the user said to save): what became
       * of the proposal since. */
      status?: 'pending' | 'applied' | 'cancelled' | 'stale' | 'expired';
      /** Where the saved record opens in the app (a saved job opens in its form). */
      path?: string;
      /** Saved at once (money in or out, autoSave.ts): what was saved, for LINE's done card and its short history. */
      saved?: { kind: string; name?: string; client?: string; startDate?: string; photo?: string; ref?: string | null; sheetRow?: { fileId: string; tab: string; row: number } };
      /** An appointment's card (appointmentTools.ts): the appointment as it will be saved, for LINE's reminder card
       * (lineAppointmentCard.ts) once it is saved at once. */
      appointment?: AppointmentCardInfo;
      /** The work board set up, or a job moved on it (boardTools.ts): saved at once. */
      board?: BoardCardInfo;
      /** A new job as it is saved: its status, its day and its money, for LINE's card (services/lineJobNow.ts). */
      now?: JobNow;
      /** One of several cards to pick from (choices.ts): confirming one withdraws the rest of its group. */
      choice?: { group: string; of: number; label?: string; detail?: string; total?: number };
      /** A slip recorded before (same reference): the record it already is, so LINE's history can name it (crossChannel.ts). */
      repeatOf?: { kind: 'expense' | 'job'; id: string; name: string } }
  /** Tap-to-answer questions (owner, 2026-10-24: tick the answers instead of typing them), with a calendar, when the
   * client pays and a party's details where needed (shared/askQuestions.ts, 2026-10-25). */
  | { kind: 'questions'; id: string; questions: AskQuestion[] }
  /** Several months of money (financial_summary), drawn as a chart from the tool's own figures (moneyChart.ts). */
  | MoneyChartCard
  /** An official website (accounting/officialLinks.ts): chosen by id from a fixed list, never a URL from a model. */
  | { kind: 'official_link'; id: string; org: string; title: string; description: string; todo: string; url: string }
  /** Changing the account's name (owner, 2026-10-27: "อิงชื่อตามชื่อ account ... ให้มันเอาการ์ดมาแล้วก็ให้กรอกชื่อใหม่"): the user
   *  types or checks the name and saves it themselves through the profile API; เลขา only shows the card. */
  | { kind: 'rename'; current: string; suggested: string }
  /** Keep the file the user sent in the chat in the document vault, linked to one of their jobs or expenses (owner,
   *  2026-10-31: "ส่งสลิปเข้าแชท แล้วน้องแนบเข้าโปรเจกต์นั้นได้เลย"). The app opens the vault's own upload window with the
   *  file and the link filled in; the user saves it there. A name alone (a record prepared in this answer) is looked up
   *  in the app when the button is pressed. */
  | { kind: 'attach'; id: string; fileKind: 'wht50' | 'contract' | 'expense' | 'other'; fileName: string;
      jobId?: string; jobName?: string; client?: string; expenseId?: string; expenseName?: string }
  /** Files to delete from the document vault (owner, 2026-12-05: "ให้เลขาลบสลิปได้เลย"): every file is one the account has,
   *  checked by the tool; nothing is deleted until the user presses ลบ on the card, and the server checks the ids again. */
  | VaultDeleteCard
  /** The web pages an answer cites (owner, 2026-11-01: "แปะลิงก์อ้างอิงช่วงท้าย"): taken from the search provider's own
   *  citations, never a URL the model wrote; https/http only, at most five. */
  | SourcesCard
  /** A message for the user to copy and send themselves (owner, 2026-11-02: "ช่วยทวงเงิน"): the words come from fixed
   *  templates and saved figures (collections.ts), never from the model; เลขา never sends it. */
  | MessageDraftCard;
export type MessageDraftCard = { kind: 'message_draft'; id: string; title: string; text: string; note: string; to?: string; amount?: string; detail?: string };
export type WebSource = { title: string; url: string };
export type SourcesCard = { kind: 'sources'; items: WebSource[] };

/**
 * cacheWriteTokens: Claude's prompt-cache writes, part of inputTokens, billed at 1.25× the input price for 5 minutes;
 * cacheWrite1hTokens: the part of them kept for an hour, billed at 2×.
 */
export interface Usage { inputTokens: number; cachedInputTokens: number; outputTokens: number; thinkingTokens: number; cacheWriteTokens?: number; cacheWrite1hTokens?: number;
  /** Of the 5-minute writes, the shared rules' part (estimated from their size; the 5-minute cache mode only). */
  sharedWrite5mTokens?: number;
  /** Web searches the provider ran (billed per search on top of the tokens). */
  webSearches?: number }

export interface ProviderRequest {
  apiKey: string;
  model: string;
  system: string;
  turns: ChatTurn[];
  tools: ToolSpec[];
  maxOutputTokens: number;
  effort?: Effort;
  execute: (call: ToolCall) => Promise<ToolOutcome>;
  /** Tool rounds before the gateway stops the loop (each round is one more paid call). */
  maxSteps?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  /** One model call that takes longer than this is abandoned and tried once more (default 12 s). */
  stallMs?: number;
  /** Called with the usage so far after each tool round: true stops before another paid call (per-message ceiling). */
  overBudget?: (usage: Usage) => boolean;
  /** Called each time the adapter sends the same call again (a stall or a busy answer), for the routing log. */
  onRetry?: () => void;
  /**
   * Claude prompt cache for the shared rules: '1h' (default) an hour, '5m' five minutes (cheaper to write; the gateway
   * picks it while Sonnet is quiet); the rest of the prompt always 5 minutes. 'auto' and 'off' are for the cost
   * comparison only (no shared breakpoint; no cache at all).
   */
  cacheMode?: '1h' | '5m' | 'auto' | 'off';
  /** The provider's own web search for this request (Claude only), at most this many searches; its citations come back
   *  as ProviderResult.sources. Absent: no web search. */
  webSearch?: { maxUses: number };
}

export interface ProviderResult {
  provider: ProviderName;
  model: string;
  text: string;
  usage: Usage;
  toolCalls: { name: string; args: unknown }[];
  cards: AssistantCard[];
  handoff?: string;
  steps: number;
  /** interrupted: the provider failed after a card was prepared; the gateway kept the card (no action repeated). */
  stoppedAt?: 'max_steps' | 'budget' | 'interrupted';
  /** Every call of the last step prepared its card, so the turn ended there (ToolOutcome.closesTurn). */
  closed?: boolean;
  /** The web pages the answer cites (webSearch), in the order first cited, without repeats. */
  sources?: WebSource[];
  /** The provider stopped before the answer was whole (its output limit, or a tool call it could not finish): the text is
   *  only the part written so far, never a finished answer (owner, 2026-12-15: a cut-off plan reached a customer in LINE). */
  cut?: boolean;
}

export interface Provider {
  name: ProviderName;
  run(request: ProviderRequest): Promise<ProviderResult>;
}

/** A provider answered with an error the gateway should surface as "try again" (never a success). */
export class ProviderError extends Error {
  constructor(message: string, readonly status: number, readonly provider: ProviderName, readonly retryable: boolean) { super(message); }
}

/**
 * What a provider call had already used when it failed (the rounds that finished), carried on the error so the real
 * spend is still counted (cost brief: real API cost never disappears from the reports).
 */
export interface PartialUsage { usage: Usage; provider: ProviderName; model: string }
export function withPartialUsage(error: unknown, partial: PartialUsage): unknown {
  if (error && typeof error === 'object' && !('partialUsage' in error)) {
    Object.defineProperty(error, 'partialUsage', { value: partial, enumerable: false });
  }
  return error;
}
export function partialUsageOf(error: unknown): PartialUsage | undefined {
  return error && typeof error === 'object' ? (error as { partialUsage?: PartialUsage }).partialUsage : undefined;
}

export const emptyUsage = (): Usage => ({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, thinkingTokens: 0 });
/** What one round added: running usage after it minus the running usage before it. */
export const subtractUsage = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens - b.inputTokens, cachedInputTokens: a.cachedInputTokens - b.cachedInputTokens,
  outputTokens: a.outputTokens - b.outputTokens, thinkingTokens: a.thinkingTokens - b.thinkingTokens,
  cacheWriteTokens: (a.cacheWriteTokens || 0) - (b.cacheWriteTokens || 0), cacheWrite1hTokens: (a.cacheWrite1hTokens || 0) - (b.cacheWrite1hTokens || 0),
  sharedWrite5mTokens: (a.sharedWrite5mTokens || 0) - (b.sharedWrite5mTokens || 0),
  webSearches: (a.webSearches || 0) - (b.webSearches || 0),
});
export const addUsage = (a: Usage, b: Usage): Usage => {
  const cacheWriteTokens = (a.cacheWriteTokens || 0) + (b.cacheWriteTokens || 0);
  const cacheWrite1hTokens = (a.cacheWrite1hTokens || 0) + (b.cacheWrite1hTokens || 0);
  const sharedWrite5mTokens = (a.sharedWrite5mTokens || 0) + (b.sharedWrite5mTokens || 0);
  const webSearches = (a.webSearches || 0) + (b.webSearches || 0);
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    thinkingTokens: a.thinkingTokens + b.thinkingTokens,
    // Only Claude writes to its cache; other providers' usage keeps its four fields.
    ...(cacheWriteTokens ? { cacheWriteTokens } : {}),
    ...(cacheWrite1hTokens ? { cacheWrite1hTokens } : {}),
    ...(sharedWrite5mTokens ? { sharedWrite5mTokens } : {}),
    ...(webSearches ? { webSearches } : {}),
  };
};

export type UpgradeCard = { kind: 'upgrade'; what: 'bills' | 'excel' | 'tokens'; tiers: ('plus' | 'pro')[] };

export type VaultDeleteCard = { kind: 'vault_delete'; id: string; total: number;
  files: { id: string; fileName: string; fileKind: string; recordName?: string }[] };
