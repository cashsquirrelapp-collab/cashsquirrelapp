import type { MascotAction, MascotMood } from '../../components/mascot/Mascot';
import type { FileCheck } from './fileCheck';
import type { FinishedWork } from './workSteps';
import { sampleRename } from './accountName';
import { tr, T } from '../../i18n/tr';
import { lineReplyFor, sampleLineNotices, type LineCardData } from './lineMock';
import type { NavigationCard } from './assistantNavigation';
import type { AskQuestion } from '../../../../shared/askQuestions';
import type { SheetAskCard } from '../labs/sheetAsk';

// เลขากระรอก chat (owner's brief "KRAROK — AI SECRETARY CHAT UI BRIEF", 2026-10-23): the screen only.
// Every conversation, card and token figure here is labelled sample data. A real AI replaces this file
// through the AssistantTransport in assistantApi.ts; the screen stays the same.

/** What the squirrel is doing (official mascot, existing moods and actions only). An answer that has arrived
 *  ('answered') is not a job done: 'awaiting' is an answer with a card still waiting for the user's yes, and
 *  'done' (proud) only follows a confirmed save (owner's brief "LIVING AI MASCOT SYSTEM", 2026-10-26). */
export type AssistantMode = 'greeting' | 'awake' | 'sleeping' | 'listening' | 'thinking' | 'working' | 'answered' | 'awaiting' | 'done' | 'failed';

export type ProjectCard = { kind: 'project'; name: string; client: string; amount: string; status: string };
export type DocumentCard = { kind: 'document'; docType: string; number: string; client: string; amount: string; path: string; status?: string };
/** A saved document's client link (owner, 2026-12-10: "ถ้ากูขอต้องทำให้กูได้นะ"): the document and its krarok.com/q/<code>, made
 *  on the server (search_documents client_link). */
export type ClientLinkCard = { kind: 'client_link'; url: string; intro: string; linkKind: 'sign' | 'acknowledge' | 'view'; docType: string; number: string; client: string; amount: string; path: string };
export type SummaryCard = { kind: 'summary'; period: string; income: string; expense: string; balance: string;
  /** The money left against last month (this month only), and the part of the income spent (design A, 2026-10-27). */
  previous?: { change: string; direction: 'up' | 'down' | 'same'; balance?: string; label?: string; current?: string }; spentShare?: number;
  /** Still to come this month and the money left if it all comes (owner's card design, 2026-11-26). */
  pending?: string; ifPaid?: string };
/** Several months of money, from financial_summary's own figures (backend/src/ai/moneyChart.ts). Amounts in baht. */
export type MoneyChartCard = { kind: 'money_chart'; title: string; period: string; omitted: number;
  months: { month: string; label: string; income: number; expense: number; net: number; partial: boolean }[];
  totals: { income: number; expense: number; net: number } };
/** `edit`: fields the user may change on the card before confirming (owner, 2026-10-24). */
export type EditField = { field: string; label: string; type: 'text' | 'money' | 'date' | 'choice'; value: string; options?: string[] };
/** A status on the work board: its word and its colour. */
export type BoardTag = { label: string; tone?: number };
/** `status`: what became of it, when a stored chat is opened again. */
export type ConfirmCard = { kind: 'confirm'; id: string; title: string; changes: { label: string; value: string }[]; edit?: EditField[]; status?: 'pending' | 'applied' | 'cancelled' | 'stale' | 'expired';
  /** From a paste of many records: the line it came from and its kind, so the chat groups the cards (รายรับ · รายจ่าย · งาน). */
  entry?: { line: number; kind: 'income' | 'expense' | 'job' };
  /** Set when the app saved the card at once (the user said to save): where the saved record opens. */
  path?: string;
  /** The work board เลขา set up, or a job moved on it (backend boardTools.ts): saved at once. */
  board?: { about?: string; stages?: BoardTag[]; removed?: string[]; templates?: { name: string; pieces: string[] }[]; move?: { name: string; status?: BoardTag; pieces?: string; lines?: string[] } };
  /** One of several cards to pick from (a money-in slip's jobs, owner 2026-12-08): confirming one withdraws the rest. */
  choice?: { group: string; of: number; label?: string; detail?: string; total?: number } };
/** A LINE notification card (LineCard.tsx), the same template the app sends to LINE. */
export type LineChatCard = { kind: 'line'; card: LineCardData };
/** Tap-to-answer questions from เลขา (owner, 2026-10-24: tick the answers instead of typing them). */
export type QuestionsCard = { kind: 'questions'; id: string; questions: AskQuestion[] };
/** An official website (Revenue Department, DBD, TFAC) from the server's fixed list (backend ai/accounting/officialLinks.ts). */
export type OfficialLinkCard = { kind: 'official_link'; id: string; org: string; title: string; description: string; todo: string; url: string };
/** Changing the account's name (2026-10-27): typed or checked on the card and saved by the user (accountName.ts). */
export type RenameCard = { kind: 'rename'; current: string; suggested: string };
/** Keep the file sent in the chat in the document vault, with a job or an expense (2026-10-31). */
export type VaultDeleteCard = { kind: 'vault_delete'; id: string; total: number;
  files: { id: string; fileName: string; fileKind: string; recordName?: string }[] };
export type AttachCard = { kind: 'attach'; id: string; fileKind: 'wht50' | 'contract' | 'expense' | 'other'; fileName: string;
  jobId?: string; jobName?: string; client?: string; expenseId?: string; expenseName?: string };
/** The web pages an answer cites (2026-11-01: "แปะลิงก์อ้างอิงช่วงท้าย"), from the search provider's citations (server-checked). */
export type SourcesCard = { kind: 'sources'; items: { title: string; url: string }[] };
/** A message to copy and send yourself (2026-11-02: "ช่วยทวงเงิน"): fixed courteous wording and saved figures (server). */
export type MessageDraftCard = { kind: 'message_draft'; id: string; title: string; text: string; note: string;
  /** Owner's card design (2026-11-26): who it is for, the amount large, what it is for. */
  to?: string; amount?: string; detail?: string };
/** SheetAskCard: เลขา's questions about a sheet just connected (labs/sheetAsk.ts), made on this device, never sent to or
 *  stored by the server. */
/** Past a plan's monthly count: Plus and/or Pro, each with its price and a button into the plans page (2026-12-04). */
export type UpgradeCard = { kind: 'upgrade'; what: 'bills' | 'excel' | 'tokens'; tiers: ('plus' | 'pro')[] };
export type ChatCard = UpgradeCard | ProjectCard | DocumentCard | ClientLinkCard | SummaryCard | MoneyChartCard | ConfirmCard | LineChatCard | NavigationCard | QuestionsCard | OfficialLinkCard | RenameCard | AttachCard | VaultDeleteCard | SourcesCard | MessageDraftCard | SheetAskCard;

/** `failed` + `question`: a send that did not go through, kept so it can be retried. */
/** `attachment`: the name and kind of a file sent with the message (the file itself is not kept). */
export type ChatMessage = { id: string; from: 'me' | 'bot'; text: string; cards?: ChatCard[]; at: number; failed?: boolean; question?: string; note?: string; attachment?: { name: string; kind: 'image' | 'pdf' | 'text'; preview?: string; summary?: string; check?: FileCheck }; attachments?: { name: string; kind: 'image' | 'pdf' | 'text'; preview?: string; summary?: string; check?: FileCheck }[]; work?: FinishedWork; textAuto?: boolean;
  /** เลขา's note of what an attached file showed: never drawn, sent with the chat's later messages (2026-10-24). */
  memo?: string;
  /** Made on this device from the account's own data (เลขา's sheet questions, labs/SheetChatAsk.tsx): real whatever the
   *  connection, and its bold names are never page links. */
  local?: true };
export type ChatGroup = 'today' | 'yesterday' | 'week' | 'earlier';
/** `kind: 'line'`: the pinned automatic-notifications thread, drawn like a LINE chat. */
/** `loaded: false`: a stored chat whose messages are fetched when it is opened. */
export type Conversation = { id: string; title: string; group: ChatGroup; sample: boolean; messages: ChatMessage[]; kind?: 'line'; unread?: number; pinned?: boolean; archived?: boolean; loaded?: boolean;
  /** The notifications thread of a real account whose own notices have not arrived (or could not load): no sample in it. */
  awaitingInbox?: boolean;
  /** Opened just now from LINE's ทำต่อในแอป (lineContinue.ts): the chat says it goes on from LINE. */
  fromLine?: boolean };
export const LINE_THREAD_ID = 'line-notices';
export type TokenBalance = { remaining: number; total: number; refillsOn: string };

/** UI states the team can preview from the chat menu (brief §11). */
export type PreviewState = 'normal' | 'tokensLow' | 'tokensEmpty' | 'trialExpired' | 'proRequired' | 'offline' | 'actionFails';
export const PREVIEW_STATES: { id: PreviewState; label: string }[] = [
  { id: 'normal', label: T("ปกติ") },
  { id: 'tokensLow', label: T("ใกล้ใช้งานครบ") },
  { id: 'tokensEmpty', label: T("ใช้งานครบแล้ว") },
  { id: 'trialExpired', label: T("ช่วงทดลองใช้หมดอายุ") },
  { id: 'proRequired', label: T("ต้องใช้ Pro") },
  { id: 'offline', label: T("การเชื่อมต่อล้มเหลว") },
  { id: 'actionFails', label: T("ทำรายการไม่สำเร็จ") },
];

/** Sample only (the brief's example): no billing or token deduction is connected. */
export const SAMPLE_TOKENS: TokenBalance = { remaining: 1210, total: 1650, refillsOn: '2026-11-01' };
export const LOW_TOKENS = 100;
/** How long with nothing happening before the squirrel naps. */
export const NAP_AFTER_MS = 30_000;

export function poseFor(mode: AssistantMode): { mood: MascotMood; action: MascotAction } {
  switch (mode) {
    case 'greeting': return { mood: 'wave', action: 'wave' };
    case 'sleeping': return { mood: 'sleepy', action: 'sleep' };
    case 'listening': return { mood: 'checking', action: 'idle' };
    case 'thinking': return { mood: 'thinking', action: 'idle' };
    case 'working': return { mood: 'happy', action: 'typing' };
    case 'awaiting': return { mood: 'checking', action: 'hold-document' };
    case 'done': return { mood: 'proud', action: 'idle' };
    case 'failed': return { mood: 'worried', action: 'idle' };
    default: return { mood: 'happy', action: 'idle' };
  }
}

export function statusFor(mode: AssistantMode): string {
  switch (mode) {
    case 'greeting': return tr("สวัสดีครับ");
    case 'sleeping': return tr("งีบอยู่");
    case 'listening': return tr("กำลังฟังอยู่");
    case 'thinking': return tr("กำลังคิด");
    case 'working': return tr("กำลังพิมพ์คำตอบ");
    case 'answered': return tr("ตอบแล้ว");
    case 'awaiting': return tr("รอคุณยืนยัน");
    case 'done': return tr("บันทึกเรียบร้อยแล้ว");
    case 'failed': return tr("ยังไม่สำเร็จ");
    default: return tr("พร้อมช่วยแล้ว");
  }
}

/** A confirmation card that still waits for the user's yes (nothing saved, cancelled, failed or expired yet). */
export function isPendingConfirm(card: ChatCard, state?: string): card is ConfirmCard {
  return card.kind === 'confirm' && (!card.status || card.status === 'pending') && (!state || state === 'pending');
}

/** The other cards of the group a picked card belongs to (choices to pick one of): withdrawn by the server once one is
 *  confirmed, so the chat shows them cancelled. */
export function choiceSiblings(messages: { cards?: ChatCard[] }[], card: ConfirmCard): string[] {
  const group = card.choice?.group;
  if (!group) return [];
  return messages.flatMap(message => (message.cards ?? []).flatMap(item => (item.kind === 'confirm' && item.id !== card.id && item.choice?.group === group ? [item.id] : [])));
}
/** A card picked among several (two or more in its group). */
export const isPicking = (card: ConfirmCard) => (card.choice?.of ?? 0) >= 2;

/** The squirrel's mode once an answer has arrived: waiting for a yes when the answer brought a card to confirm. */
export function afterReply(cards?: ChatCard[]): AssistantMode {
  return cards?.some(card => isPendingConfirm(card)) ? 'awaiting' : 'answered';
}

/** Welcome buttons (2 × 2) above the message box (owner's design, 2026-11-26: บันทึกงาน · สรุปการเงิน · ใบเสนอราคา · ทวงเงิน):
 *  a short label on the button; tapping it asks the full sentence. */
export type SuggestionIcon = 'add' | 'summary' | 'quote' | 'collect';
export const SUGGESTIONS: { label: string; ask: string; icon: SuggestionIcon }[] = [
  { label: T("บันทึกงาน"), ask: T("ช่วยบันทึกงานใหม่ให้หน่อย"), icon: 'add' },
  { label: T("สรุปการเงิน"), ask: T("สรุปการเงินเดือนนี้ให้หน่อย"), icon: 'summary' },
  { label: T("ใบเสนอราคา"), ask: T("ช่วยทำใบเสนอราคาให้หน่อย"), icon: 'quote' },
  { label: T("ทวงเงิน"), ask: T("ช่วยร่างข้อความทวงเงินลูกค้าที่ยังไม่จ่ายให้หน่อย"), icon: 'collect' },
];

type Intent = 'today' | 'quote' | 'howto' | 'add' | 'unpaid' | 'other';
export function intentOf(text: string): Intent {
  const q = text.toLowerCase();
  if (/วิธี|อธิบาย|how/.test(q)) return 'howto';
  if (/ยังไม่ได้รับ|รอรับ|ค้าง|ทวง|unpaid|owed/.test(q)) return 'unpaid';
  if (/ใบเสนอราคา|เอกสาร|ใบแจ้งหนี้|ใบเสร็จ|quot|invoice|document/.test(q)) return 'quote';
  if (/เพิ่มงาน|เพิ่มโปรเจกต์|add/.test(q)) return 'add';
  if (/สรุป|วันนี้|summary|today/.test(q)) return 'today';
  return 'other';
}

const cards = {
  summary: (): SummaryCard => ({ kind: 'summary', period: tr("ตุลาคม 2569"), income: '฿11,640', expense: '-฿1,990', balance: '฿9,650', previous: { change: '+฿2,100', direction: 'up' }, spentShare: 0.171 }),
  quote: (): DocumentCard => ({ kind: 'document', docType: tr("ใบเสนอราคา"), number: 'QT-2569-008', client: tr("บริษัท ตัวอย่าง จำกัด"), amount: '฿12,000', path: '/invoice' }),
  project: (): ProjectCard => ({ kind: 'project', name: tr("ถ่ายภาพแคมเปญ"), client: tr("บริษัท ตัวอย่าง จำกัด"), amount: '฿8,000', status: tr("รอยืนยัน") }),
  confirm: (id: string): ConfirmCard => ({ kind: 'confirm', id, title: tr("เพิ่มงานใหม่ 1 งาน"), changes: [
    { label: tr("งาน"), value: tr("ถ่ายภาพแคมเปญ") }, { label: tr("ลูกค้า"), value: tr("บริษัท ตัวอย่าง จำกัด") },
    { label: tr("ค่าจ้าง"), value: '฿8,000' }, { label: tr("ครบกำหนดรับเงิน"), value: tr("30 วันหลังส่งงาน") },
  ] }),
};

/** The sample answer for a question. A real AI replaces this; the shape (markdown text + cards) stays. */
export function sampleReply(text: string, confirmId: string): { text: string; cards?: ChatCard[] } {
  // Quick reply messages get the card LINE itself answers with.
  const line = lineReplyFor(text, Date.now());
  if (line) return { text: '', cards: [{ kind: 'line', card: line }] };
  // A new name to be called is a change of the account's name, as in the real เลขา.
  const rename = sampleRename(text);
  if (rename) return { text: rename.name ? tr("เปลี่ยนชื่อบัญชีเป็น “{0}” ใช่ไหมครับ ตรวจชื่อแล้วกดบันทึกได้เลย ต่อไปผมจะเรียกตามชื่อบัญชี", rename.name) : tr("พิมพ์ชื่อใหม่ที่ต้องการแล้วกดบันทึกได้เลยครับ ต่อไปผมจะเรียกตามชื่อบัญชี"), cards: [{ kind: 'rename', current: '', suggested: rename.name }] };
  switch (intentOf(text)) {
    case 'today': return { text: tr("วันนี้มี **3 งาน** ที่ต้องติดตามครับ\n\n| งาน | ลูกค้า | สถานะ |\n|---|---|---|\n| ถ่ายภาพแคมเปญ | บริษัท ตัวอย่าง จำกัด | ครบกำหนดพรุ่งนี้ |\n| ตัดต่อวิดีโอโปรโมต | สตูดิโอตัวอย่าง | เลยกำหนด 3 วัน |\n| ออกแบบโลโก้ | ร้านตัวอย่าง | กำลังทำ |\n\nดูทั้งหมดได้ที่ [หน้างาน](/jobs)"), cards: [cards.summary()] };
    case 'quote': return { text: tr("เจอแล้วครับ ใบเสนอราคาล่าสุดของ **บริษัท ตัวอย่าง จำกัด** อยู่ในหน้าเอกสาร"), cards: [cards.quote()] };
    case 'howto': return { text: tr("เพิ่มโปรเจกต์ได้ใน 3 ขั้นตอนครับ\n\n1. ไปที่ [หน้างาน](/jobs) แล้วกด **เพิ่มงาน**\n2. ใส่ชื่องาน ลูกค้า และค่าจ้าง\n3. ตั้งวันครบกำหนดรับเงิน แล้วกด **บันทึก**\n\nถ้าบอกรายละเอียดมา ผมจะเตรียมรายการให้กดยืนยันในแชตได้เลย") };
    case 'add': return { text: tr("นี่คือรายละเอียดที่จะบันทึกครับ ตรวจสอบก่อนกดยืนยันได้เลย"), cards: [cards.project(), cards.confirm(confirmId)] };
    case 'unpaid': return { text: tr("มี **2 งาน** ที่ยังไม่ได้รับเงิน รวม **฿23,000**\n\n1. **ตัดต่อวิดีโอโปรโมต** — ฿15,000 · เลยกำหนด 3 วัน\n2. **ถ่ายภาพแคมเปญ** — ฿8,000 · ครบกำหนดพรุ่งนี้\n\nแนะนำให้ส่งข้อความถึงลูกค้างานแรกวันนี้ครับ ดูรายละเอียดได้ที่ [เงินรอรับ](/receivables)") };
    default: return { text: tr("ตอนนี้เป็นหน้าจอตัวอย่างครับ เมื่อเชื่อมต่อแล้ว เลขากระรอกจะตอบจากข้อมูลงาน เอกสาร และการเงินของคุณ") };
  }
}

/** The sidebar's sample history: each one says it is a sample. */
export function sampleConversations(now: number): Conversation[] {
  const min = 60_000;
  const turn = (id: string, ask: string, ago: number): ChatMessage[] => {
    const reply = sampleReply(ask, `${id}-confirm`);
    return [
      { id: `${id}-q`, from: 'me', text: ask, at: now - ago },
      { id: `${id}-a`, from: 'bot', text: reply.text, cards: reply.cards, at: now - ago + min },
    ];
  };
  const notices: Conversation = {
    id: LINE_THREAD_ID, title: tr("LINE"), group: 'today', sample: true, kind: 'line', unread: 1,
    messages: sampleLineNotices(now).map(notice => ({ id: notice.id, from: notice.from, text: notice.text, at: notice.at, ...(notice.line ? { cards: [{ kind: 'line' as const, card: notice.line }] } : {}) })),
  };
  return [
    notices,
    { id: 'today-summary', title: tr("สรุปงานของวันนี้"), group: 'today', sample: true, messages: turn('today-summary', tr("สรุปงานของวันนี้ให้หน่อย"), 40 * min) },
    { id: 'quote', title: tr("ใบเสนอราคาของบริษัท ตัวอย่าง"), group: 'today', sample: true, messages: turn('quote', tr("ใบเสนอราคาของบริษัท ตัวอย่าง อยู่ตรงไหน"), 95 * min) },
    { id: 'add-project', title: tr("เพิ่มงานถ่ายภาพแคมเปญ"), group: 'yesterday', sample: true, messages: turn('add-project', tr("เพิ่มงานถ่ายภาพแคมเปญให้บริษัท ตัวอย่าง ค่าจ้าง 8,000 บาท"), 26 * 60 * min) },
    { id: 'unpaid', title: tr("งานที่ยังไม่ได้รับเงิน"), group: 'week', sample: true, messages: turn('unpaid', tr("ตรวจงานที่ยังไม่ได้รับเงิน"), 4 * 24 * 60 * min) },
  ];
}

/** Rough count for the sample token figures. */
export const estimateTokens = (text: string): number => Math.max(8, Math.ceil(text.trim().length / 6));

/** เลขากระรอกติดตัว (AssistantBuddy.tsx, owner 2026-10-23): what each page is for, in the app's own words (the
 *  phone เมนู's descriptions), so "หน้านี้ใช้ทำอะไร" answers truthfully wherever the squirrel is. */
export const PAGE_ABOUT: Record<string, string> = {
  dashboard: T("ภาพรวมรายรับ รายจ่าย และงานที่ต้องติดตามของเดือนนี้"),
  jobs: T("งานทั้งหมด สถานะ และการรับเงินของแต่ละงาน"),
  calendar: T("วันรับเงินและรายการที่ต้องติดตาม"),
  receivables: T("ยอดตามวันครบกำหนด ยอดค้างจากเดือนก่อน และเตือนตามเงิน"),
  incomeExpense: T("บันทึกและดูรายการรายจ่าย"),
  invoice: T("ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ใบกำกับภาษี"),
  vault: T("สัญญา สลิป และหลักฐานแนบงาน"),
  wht50: T("ใบรับรองหัก ณ ที่จ่ายของแต่ละงาน"),
  report: T("รายรับ ลูกค้า ประเภท และจังหวะรับเงิน"),
  tax: T("รายได้ ค่าใช้จ่าย ลดหย่อน และสรุป"),
  split: T("เป้าหมาย การแบ่งเงิน ฝาก ถอน โอน"),
  groups: T("กลุ่ม คำเชิญ และบทบาท"),
  settings: T("ผู้ออกเอกสาร สำรองข้อมูล และอื่น ๆ"),
  feedback: T("แจ้งปัญหา เสนอไอเดีย หรือติดต่อทีมงาน"),
  plans: T("ราคาและสถานะแพ็กเกจ Pro"),
};
export const PAGE_HELP = T("หน้านี้ใช้ทำอะไร");
/** Three questions that fit the page you are on. */
export function buddyPrompts(page: string): string[] {
  switch (page) {
    case 'dashboard': return [PAGE_HELP, T("สรุปเดือนนี้"), T("ตรวจงานที่ยังไม่ได้รับเงิน")];
    case 'jobs': return [T("ช่วยเพิ่มงานใหม่ให้หน่อย"), T("ตรวจงานที่ยังไม่ได้รับเงิน"), PAGE_HELP];
    case 'calendar': return [T("สรุปงานของวันนี้"), T("รอรับเงิน"), PAGE_HELP];
    case 'receivables': return [T("รอรับเงิน"), T("ตรวจงานที่ยังไม่ได้รับเงิน"), PAGE_HELP];
    case 'incomeExpense': return [T("สรุปเดือนนี้"), PAGE_HELP, T("สรุปงานของวันนี้")];
    case 'invoice': case 'vault': case 'wht50': return [T("ใบเสนอราคาอยู่ตรงไหน"), PAGE_HELP, T("สรุปงานของวันนี้")];
    default: return [PAGE_HELP, T("สรุปงานของวันนี้"), T("ตรวจงานที่ยังไม่ได้รับเงิน")];
  }
}
/** The sample answer to "หน้านี้ใช้ทำอะไร" on a page. */
export function pageHelpReply(page: string, pageName: string): string {
  const about = PAGE_ABOUT[page];
  return about
    ? tr("หน้า**{0}**ใช้ดู{1}ครับ ติดตรงไหนถามได้เลย หรือพิมพ์ให้ผมช่วยทำแทนก็ได้", pageName, tr(about))
    : tr("ตอนนี้คุณอยู่หน้า**{0}**ครับ ติดตรงไหนถามได้เลย", pageName);
}
