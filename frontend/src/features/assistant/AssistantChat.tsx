import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowUp, BarChart3, Bell, BellRing, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, FolderPlus, Image as ImageIcon, ListChecks, Lock, Mic, Plus, MoreHorizontal, PanelLeft, PanelLeftClose, Pencil, Pin, PinOff, RotateCcw, Search, Sparkles, SquarePen, Trash2, Wallet, X } from 'lucide-react';
import { Mascot } from '../../components/mascot/Mascot';
import { Modal } from '../../components/ui/Modal';
import { tr, trc } from '../../i18n/tr';
import { dateLocale } from '../../utils';
import { AssistantRequestError, createSampleTransport, splitMemo, tokenLevel, type AssistantTransport } from './assistantApi';
import { LINE_QUICK_REPLIES, arrivingNotice, dueDisplayText, laterReply, partialPrompt, receiptCard, type LineDueAction, type LineItem } from './lineMock';
import { LINE_THREAD_ID, NAP_AFTER_MS, PREVIEW_STATES, SAMPLE_TOKENS, SUGGESTIONS, afterReply, sampleConversations, isPendingConfirm, choiceSiblings, poseFor, statusFor, type AssistantMode, type ChatGroup, type ChatMessage, type ConfirmCard, type Conversation, type LineChatCard, type PreviewState, type SuggestionIcon, type TokenBalance } from './assistantMock';
import { CardsView, ChatCardView, type ConfirmState } from './ChatCards';
import { MascotSlot } from './MascotSlot';
import { Markdown } from './Markdown';
import type { PreparedFile } from './voice';
import { rememberChatFile } from './chatFiles';
import { WorkDone, WorkLive } from './ChatWorkSteps';
import { FileChecks } from './ChatFileCheck';
import { useWork } from './workSteps';
import { MAX_CHAT_FILES, addChatFiles, CHAT_FILE_ACCEPT, FILE_PROBLEM_TEXT, sentFiles, shownFiles, type FileProblem } from './chatUploads';
import { SentFiles, UploadTray, needsFileNotice, useFileNotice } from './ChatUploadViews';
import { AiConsentCard, useAiConsentNeeded } from './AiConsent';
import { messageFiles } from './assistantApi';
import { useDictation } from './useDictation';
import { VoiceComposer } from './VoiceComposer';
import { isPartialAmountText, type LineInboxApi } from './lineInbox';
import type { LineCardData, LineInbox, LineQuickKind } from '../../../../shared/lineInbox';

const QUICK_THAI: Record<LineQuickKind, string> = { unpaid: 'รอรับเงิน', month: 'สรุปเดือนนี้', wip: 'กำลังดำเนินการ' };
import { getCurrentAccount } from '../../services/api';
import { automaticNavigation, safeAssistantPath, savedCards, type NavigationContext, type NavigationMode } from './assistantNavigation';
import { confirmationCommand } from './assistantCommands';
import type { ChatHandoff } from './chatHandoff';
import { TokenRing } from './TokenRing';
import { MascotPeek } from '../../components/mascot/MascotPeek';
import { BriefingCard } from './BriefingCard';
import type { Briefing } from '../../../../shared/briefing';
import { greetingNow, noteQuestion } from './greeting';
import './assistant.css';
import { noteAssistantSent } from './proGuideEvents';
import { SheetAskProvider, useSheetAsk } from '../labs/SheetChatAsk';
import { onSheetAsk, takeSheetAsk } from '../labs/sheetAsk';
import { onTaxAsk, takeTaxAsk } from '../tax/taxAsk';
import { takeLineContinue } from './lineContinue';

/** The longest message เลขา takes (a pasted list is fine); the server allows the same (handlers/assistant.ts). */
const MAX_MESSAGE = 6000;

// เลขากระรอก, the chat workspace (owner's brief "KRAROK — AI SECRETARY CHAT UI BRIEF", 2026-10-23).
// ChatGPT/Dot-style conversation with Apple Liquid Glass used on purpose: the chat sidebar, the slim
// header, the floating composer and the popovers. It talks to an AssistantTransport (assistantApi.ts): the
// sample one (nothing leaves the browser) unless the app passes the live one once /api/assistant is switched on.

type Props = {
  mobile: boolean;
  isPro: boolean;
  /** Phones: back to the เมนู screen. */
  onBack?: () => void;
  /** Computers and iPads: leave the chat for the page you came from. */
  onExit?: () => void;
  /** Computers: the app's sidebar folds away while the chat is open, so the chat sits 12px from the window edges. */
  focus?: boolean;
  /** The real notification settings. */
  onOpenNotifications: () => void;
  onUpgrade: () => void;
  /** The account's first week (shared/firstWeek.ts): its usage says how much is left, with no plans button. */
  newcomer?: boolean;
  /** Open a page of the app from a link or card in an answer. */
  /** carry: computers and iPads, the chat to go on in the floating window on the page opened (owner, 2026-10-28). */
  onNavigate: (path: string, carry?: ChatHandoff) => void;
  /** The team's preview tools in the ⋯ menu (ดูตัวอย่างสถานะ, จำลองแจ้งเตือนเข้า): admins only, so members never
   *  see, for example, a "trial ended" notice that is not true for them. */
  previewTools?: boolean;
  /** Admins: play the squirrel's birth again on the overview. */
  onPreviewBirth?: () => void;
  /** The team: a practice run of the "เริ่มใช้ Pro" guide from step 1 (ProGuide.tsx). */
  onPreviewGuide?: () => void;
  /** The AI connection; defaults to the sample transport. */
  transport?: AssistantTransport;
  /** Drawn inside another page as a sample (the landing page): the phone chat does not lock that page's scrolling. */
  demo?: boolean;
  /** Admins only: why the real เลขา is not on for this account (shown under the composer). */
  liveNote?: string;
  /** The real notifications thread (this account's data); without it the thread is the labelled sample. */
  lineInbox?: LineInboxApi;
  accountId?: string;
  workspaceSlug?: string | null;
  fullFeatureAccess?: boolean;
  floating?: boolean;
  onExpand?: () => void;
  onAutoNavigate?: (path: string) => void;
  /** The small window's conversation (and draft), carried here by its expand button. */
  handoff?: ChatHandoff | null;
  /** The carried conversation is now this page's: the app forgets it. */
  onHandoff?: () => void;
  /** The app is still checking whether the real เลขา is on: nothing is answered with sample data meanwhile. */
  connecting?: boolean;
  /** Today's briefing, on computers and iPads, as in the floating window (owner, 2026-10-27). */
  briefing?: Briefing | null;
};

const SUGGESTION_ICONS: Record<SuggestionIcon, typeof FileText> = { add: Plus, summary: BarChart3, quote: FileText, collect: Bell };
const GROUPS: { id: ChatGroup; label: string }[] = [
  { id: 'today', label: "วันนี้" }, { id: 'yesterday', label: "เมื่อวาน" }, { id: 'week', label: "7 วันที่ผ่านมา" }, { id: 'earlier', label: "ก่อนหน้านี้" },
];
const SIDEBAR_KEY = 'krarok_assistant_sidebar';
const readSidebar = (): boolean | null => { try { const v = localStorage.getItem(SIDEBAR_KEY); return v === null ? null : v === 'open'; } catch { return null; } };
const saveSidebar = (open: boolean) => { try { localStorage.setItem(SIDEBAR_KEY, open ? 'open' : 'closed'); } catch { /* a convenience only */ } };

/** Computers: fill the window under the page's top edge. Phones: the whole screen, above the keyboard. */
function usePanelBox(mobile: boolean, ref: React.RefObject<HTMLElement | null>, bottomGap: number, demo = false) {
  const [box, setBox] = React.useState<React.CSSProperties>({});
  React.useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current; if (!el) return;
      if (mobile) {
        const vv = window.visualViewport;
        setBox({ position: 'fixed', left: 0, right: 0, top: vv ? vv.offsetTop : 0, height: vv ? vv.height : window.innerHeight });
      } else {
        const scroller = el.closest('#main-content');
        const top = el.getBoundingClientRect().top + (scroller?.scrollTop ?? 0);
        setBox({ height: Math.max(560, window.innerHeight - top - bottomGap) });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('scroll', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('scroll', measure);
    };
  }, [mobile, ref, bottomGap]);
  // Phones: the page under the full-screen chat does not move (owner, 2026-12-03, in LINE: a finger dragged on the chat
  // pulled the page and its Christmas band down from behind it). The chat's own list still scrolls.
  // A sample chat drawn inside another page (the landing page's phone) never locks that page: the visitor keeps scrolling.
  React.useEffect(() => {
    if (!mobile || demo) return;
    const root = document.documentElement;
    root.classList.add('asx-locked');
    return () => root.classList.remove('asx-locked');
  }, [mobile, demo]);
  return box;
}

/** Wide enough for the sidebar to sit beside the conversation (otherwise it slides over it). */
function useWide(ref: React.RefObject<HTMLElement | null>, mobile: boolean) {
  const [wide, setWide] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = ref.current; if (!el || mobile) { setWide(false); return; }
    const check = () => setWide(el.getBoundingClientRect().width >= 940);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, mobile]);
  return wide;
}

function useDismiss(open: boolean, close: () => void, refs: React.RefObject<HTMLElement | null>[]) {
  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!refs.some(ref => ref.current?.contains(event.target as Node))) close(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, close, refs]);
}

const popMotion = (reduce: boolean | null) => reduce
  ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 } }
  // The fill fades in quickly (so nothing behind ever shows through for long); the size settles with a spring.
  : { initial: { opacity: 0, scale: 0.94, y: -6 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.96, y: -4 }, transition: { default: { type: 'spring' as const, stiffness: 520, damping: 34 }, opacity: { duration: 0.12 } } };

/** The notifications thread with this account's real notices instead of the sample ones. */
/** What was said in the room before, kept in the account (2026-10-24): in LINE too since 2026-12-15, files by name. */
const keptThread = (inbox: LineInbox): ChatMessage[] => (inbox.history ?? []).map(message => ({
  id: message.id, from: message.role === 'user' ? 'me' as const : 'bot' as const, at: Date.parse(message.at), note: '',
  text: message.role === 'user' ? tr(message.text) : message.text,
  ...splitMemo(message.cards),
  ...(message.attachment?.files?.length ? { attachments: message.attachment.files } : message.attachment ? { attachment: { name: message.attachment.name, kind: message.attachment.kind } } : {}),
}));
/** Confirmation cards in the kept thread show what became of them, as in a stored chat. */
const keptStates = (messages: ChatMessage[]): Record<string, ConfirmState> => {
  const states: Record<string, ConfirmState> = {};
  for (const message of messages) for (const card of message.cards ?? []) {
    if (card.kind === 'confirm' && card.status && card.status !== 'pending') states[card.id] = card.status === 'applied' ? 'done' : card.status === 'cancelled' ? 'cancelled' : 'expired';
  }
  return states;
};

/**
 * A real account's notifications thread before its own notices arrive, or when they could not load: never the sample's
 * reminders and its "1 unread" (owner, 2026-10-27: the bell said 1, and there was nothing of theirs inside).
 */
function awaitingInbox(list: Conversation[], failed: boolean): Conversation[] {
  return list.map(conversation => (conversation.kind === 'line' && (conversation.sample || conversation.awaitingInbox)
    ? { ...conversation, sample: false, awaitingInbox: true, unread: 0, messages: [{ id: 'line-awaiting', from: 'bot' as const, at: Date.now(), note: '',
      text: failed ? tr("โหลดแจ้งเตือนของบัญชีนี้ไม่สำเร็จ กรุณาเปิดใหม่อีกครั้ง") : tr("กำลังโหลดแจ้งเตือนของบัญชีนี้…") }] }
    : conversation));
}

/** A server that has no notifications thread for this account answers without one: the labelled sample comes back. */
function sampleInbox(list: Conversation[]): Conversation[] {
  const sample = sampleConversations(Date.now()).find(conversation => conversation.kind === 'line');
  return sample ? list.map(conversation => (conversation.kind === 'line' && conversation.awaitingInbox ? { ...sample, id: conversation.id, title: conversation.title } : conversation)) : list;
}

function withInbox(list: Conversation[], inbox: LineInbox, openId: string | null): Conversation[] {
  const cards = (card: LineCardData) => [{ kind: 'line' as const, card }];
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const messages: ChatMessage[] = [
    ...(!inbox.reminderOn ? [{ id: 'line-off', from: 'bot' as const, at: inbox.notices[0]?.at ?? Date.now(), note: '',
      text: inbox.lineLinked ? tr("แจ้งเตือนรับเงินทาง LINE ยังปิดอยู่ · เปิดได้ที่ ตั้งค่า > การแจ้งเตือน ด้านล่างคือสิ่งที่จะส่งให้จากข้อมูลบัญชีนี้") : tr("ยังไม่ได้เชื่อม LINE กับบัญชีนี้ · เชื่อมได้ที่ ตั้งค่า > เชื่อมต่อ LINE ด้านล่างคือสิ่งที่ LINE จะส่งให้จากข้อมูลบัญชีนี้") }] : []),
    ...inbox.notices.map(notice => ({ id: `line-${notice.id}`, from: 'bot' as const, text: '', at: notice.at, note: '', cards: cards(notice.card) })),
    ...keptThread(inbox),
  ].sort((a, b) => a.at - b.at);
  const unreadToday = inbox.notices.filter(notice => notice.at >= startOfToday.getTime() && notice.id.startsWith('reminder-')).length;
  return list.map(conversation => (conversation.kind === 'line' && (conversation.sample || conversation.awaitingInbox)
    ? { ...conversation, sample: false, awaitingInbox: false, messages, unread: openId === conversation.id ? 0 : unreadToday }
    : conversation));
}

/** What became of each confirmation card of a stored chat since (saved, cancelled, or no longer open). */
function storedCardStates(list: ChatMessage[]): Record<string, ConfirmState> {
  const states: Record<string, ConfirmState> = {};
  for (const message of list) for (const card of message.cards ?? []) {
    if (card.kind === 'confirm' && card.status && card.status !== 'pending') states[card.id] = card.status === 'applied' ? 'done' : card.status === 'cancelled' ? 'cancelled' : 'expired';
  }
  return states;
}

// What the empty box suggests on phones, in turn: the usual question first, then things เลขา can do.
const PHONE_HINTS = [() => tr("ถามเลขากระรอกได้เลย"), () => tr("บันทึกค่าข้าว 120 บาท"), () => tr("งานไหนยังไม่ได้รับเงิน"), () => tr("ออกใบเสนอราคาให้ลูกค้า"), () => tr("เดือนนี้รายได้เท่าไร")];

export default function AssistantChat({ mobile, isPro, onBack, onExit, focus = false, previewTools = false, onPreviewBirth, onPreviewGuide, onOpenNotifications, onUpgrade, newcomer = false, onNavigate, transport: given, liveNote, lineInbox, accountId, workspaceSlug, fullFeatureAccess, floating = false, onExpand, onAutoNavigate, handoff, onHandoff, connecting = false, briefing, demo = false }: Props) {
  const reduce = useReducedMotion();
  const rootRef = React.useRef<HTMLElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const dockRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const tokenBtnRef = React.useRef<HTMLButtonElement>(null);
  const tokenPopRef = React.useRef<HTMLDivElement>(null);
  const menuBtnRef = React.useRef<HTMLButtonElement>(null);
  const menuPopRef = React.useRef<HTMLDivElement>(null);
  const box = usePanelBox(mobile, rootRef, focus ? 12 : 24, demo);
  const wide = useWide(rootRef, mobile);

  const [preview, setPreview] = React.useState<PreviewState>('normal');
  const [balance, setBalance] = React.useState<TokenBalance>(SAMPLE_TOKENS);
  const previewRef = React.useRef(preview); previewRef.current = preview;
  const balanceRef = React.useRef(balance); balanceRef.current = balance;
  const transport = React.useMemo(() => given ?? createSampleTransport({
    failSends: () => previewRef.current === 'offline',
    failActions: () => previewRef.current === 'actionFails',
    tokens: () => balanceRef.current,
    instant: Boolean(reduce),
  }), [given, reduce]);
  const navigationContext: NavigationContext = { accountId, workspaceSlug, fullFeatureAccess };
  // Pages open only when the user taps เลขา's button (owner, 2026-10-26: the "เปิดหน้าที่เกี่ยวข้อง" choice is removed, so
  // nobody is moved to another page by itself, including accounts that had chosen "พาไปอัตโนมัติ" before).
  const navigationMode: NavigationMode = 'manual';
  const navigationRef = React.useRef({ navigationContext, navigationMode, transport });
  navigationRef.current = { navigationContext, navigationMode, transport };
  const go = (path: string) => {
    if (accountId && getCurrentAccount() !== accountId) return;
    const safe = safeAssistantPath(path, navigationContext, true); if (!safe) return;
    // Computers and iPads (owner, 2026-10-28: "แชทแบบย่อ ... เอา UI ที่น้องเกาะบนข้อความ"): the chat goes on in the floating
    // window with the perched squirrel, on the page just opened. Not while an answer or a save is still on its way.
    const chat = !mobile && !floating && current && !inLine && current.messages.length && !busy && !Object.values(confirmStates).includes('working')
      ? { id: current.id, title: current.title, messages: current.messages, confirmStates, confirmedPaths } : undefined;
    onNavigate(safe, chat ? { chat } : undefined);
  };

  const [conversations, setConversations] = React.useState<Conversation[] | null>(null);
  // The real notifications thread: what LINE sends this account (owner, 2026-10-24), loaded from the server.
  const [inbox, setInbox] = React.useState<LineInbox | null>(null);
  const inboxRef = React.useRef(inbox); inboxRef.current = inbox;
  const lineInboxRef = React.useRef(lineInbox); lineInboxRef.current = lineInbox;
  // The account's own notices: still loading, could not load, or the server has none for it (then the labelled sample).
  const [inboxState, setInboxState] = React.useState<'loading' | 'failed' | 'absent' | 'ready'>('loading');
  const inboxStateRef = React.useRef(inboxState); inboxStateRef.current = inboxState;
  const inboxFailed = inboxState === 'failed';
  /** Bumped to load the account's notices again (the thread opened after they could not load). */
  const [inboxTry, setInboxTry] = React.useState(0);
  const [currentId, setCurrentId] = React.useState<string | null>(null);
  const [opening, setOpening] = React.useState(false);
  const [mode, setMode] = React.useState<AssistantMode>('greeting');
  const [draft, setDraft] = React.useState('');
  // From the LINE menu's ส่งสลิป tile (?attach=slips, owner 2026-12-03: several slips at once go through this chat, which reads
  // them best): a light on the attach button and one line saying how, until a file is picked.
  const [slipHint, setSlipHint] = React.useState(() => { try { return new URLSearchParams(window.location.search).get('attach') === 'slips'; } catch { return false; } });
  // Phones (owner, 2026-11-22: a composer like ChatGPT's, with a small touch of fun): the empty box suggests what to ask.
  const [hintAt, setHintAt] = React.useState(0);
  React.useEffect(() => {
    if (!mobile || draft) return;
    const timer = window.setInterval(() => setHintAt(at => at + 1), 3600);
    return () => window.clearInterval(timer);
  }, [mobile, draft]);
  // A picture or PDF waiting to go with the next message (live เลขา only), and why the last pick failed.
  // Up to 5 pictures or PDFs with one message (owner, 2026-10-31).
  const [uploads, setUploads] = React.useState<PreparedFile[]>([]);
  const [fileProblem, setFileProblem] = React.useState<FileProblem | null>(null);
  // Pictures as pictures (owner, 2026-10-24: "เอาแบบเป็นพรีวิวขึ้นเหมือนที่ทำกับมึงเลย"): drag one in, see it above the
  // box before sending and in the chat after; a sent picture opens large.
  const [dropping, setDropping] = React.useState(false);
  const dragDepth = React.useRef(0);
  const [viewer, setViewer] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const onDraftRef = React.useRef<(value: string) => void>(() => {});
  // Recording stays on-device until stop. The transcript becomes an editable draft, never a sent message.
  const speechLang = dateLocale();
  const voice = useDictation({
    transport, language: speechLang,
    onText: text => {
      onDraftRef.current(text);
      requestAnimationFrame(() => {
        const input = inputRef.current;
        if (input) { input.focus(); input.style.height = 'auto'; input.style.height = `${Math.min(160, input.scrollHeight)}px`; input.setSelectionRange(text.length, text.length); }
      });
    },
    onCharged: () => { void transport.balance().then(setBalance).catch(() => {}); },
  });
  const [streamingId, setStreamingId] = React.useState<string | null>(null);
  const [readId, setReadId] = React.useState<string | null>(null);
  const [confirmStates, setConfirmStates] = React.useState<Record<string, ConfirmState>>({});
  const [confirmedPaths, setConfirmedPaths] = React.useState<Record<string, string>>({});
  const confirmControllers = React.useRef(new Set<AbortController>());
  const [query, setQuery] = React.useState('');
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [tokenOpen, setTokenOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [newBelow, setNewBelow] = React.useState(false);
  const [popAt, setPopAt] = React.useState<{ top: number; right: number }>({ top: 0, right: 0 });
  const [push, setPush] = React.useState<{ id: string; alt: string } | null>(null);
  // Deleted chats can come back for a few seconds (เลิกทำ); only then are they removed for good.
  // `line`: the LINE room's messages before ล้างประวัติ, put back by เลิกทำ (2026-12-15).
  const [undo, setUndo] = React.useState<{ key: number; label: string; removed: { conversation: Conversation; index: number }[]; line?: ChatMessage[] } | null>(null);
  const undoTimer = React.useRef<number | null>(null);
  // Try mode (owner, 2026-10-23): without Pro, the sample questions and buttons work, typing your own asks for Pro.
  const [upsell, setUpsell] = React.useState(false);
  // A ⋯ menu on each history row, as in ChatGPT (owner, 2026-10-23): rename, pin, share (soon), archive, delete.
  const [rowMenu, setRowMenu] = React.useState<{ id: string; at: React.CSSProperties } | null>(null);
  const rowBtnRef = React.useRef<HTMLElement | null>(null);
  const rowMenuRef = React.useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');
  const [showArchived, setShowArchived] = React.useState(false);
  const atBottom = React.useRef(true);
  const abortRef = React.useRef<AbortController | null>(null);
  const nextId = React.useRef(0);
  const id = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++nextId.current}`;

  const busy = mode === 'thinking' || mode === 'working';
  const work = useWork();
  // The start's greeting: the time of day and the person's habit, worked out again for each new chat.
  const hello = React.useMemo(() => greetingNow(accountId), [accountId, currentId === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const displayMode: AssistantMode = voice.phase === 'transcribing' ? 'thinking' : voice.active ? 'listening' : mode;
  const current = conversations?.find(conversation => conversation.id === currentId) ?? null;
  const messages = current?.messages ?? [];
  const currentIdRef = React.useRef(currentId); currentIdRef.current = currentId;
  // The pinned automatic-notifications thread, drawn like a LINE chat.
  const lineThread = conversations?.find(conversation => conversation.kind === 'line') ?? null;
  const unread = lineThread?.unread ?? 0;
  const inLine = current?.kind === 'line';
  // The room's last word under its name, as LINE's chat list shows it: a card's line, or the last thing said (2026-12-15).
  const lastNotice = lineThread && [...lineThread.messages].reverse().find(message => message.text.trim() || message.cards?.some(card => card.kind === 'line'));
  const lastNoticeText = lastNotice?.cards?.find((card): card is LineChatCard => card.kind === 'line')?.card.alt ?? lastNotice?.text.replace(/\s+/g, ' ').trim().slice(0, 80) ?? '';
  const effective: TokenBalance = preview === 'tokensLow' ? { ...balance, remaining: 64 } : preview === 'tokensEmpty' ? { ...balance, remaining: 0 } : balance;
  const level = tokenLevel(effective);
  // Pro that has ended still chats with the tokens left from its last month (owner, 2026-10-28); only its other Pro
  // features stop. The server decides (plan 'lapsed'); an empty pool still stops sending below. A friend given trial
  // tokens by the owner (plan 'trial', 2026-11-04) chats the same way until they run out.
  const lapsed = transport.plan === 'lapsed' || transport.plan === 'trial';
  const gate = preview === 'trialExpired' ? 'trial' : preview === 'proRequired' || (!isPro && !lapsed) ? 'pro' : null;
  // Without Pro the chat is a try mode: preset questions answer, typed questions ask for Pro. With Pro, an
  // empty token cycle stops sending.
  // Never stopped by the allowance (owner, 2026-12-03): recording, slips and confirming go on when it is used up; the
  // server says so for an open question only.
  const blocked = false as boolean;
  const pendingConfirmation = !inLine && confirmationCommand('ยืนยัน', messages, confirmStates) !== null;
  // The real เลขากระรอก (live transport): no sample labels. The trial has no refill date.
  const live = Boolean(transport.live);
  // Before the first message, voice or file: the consent card in place of the box (AiConsent.tsx, 2026-11-05).
  const consentNeeded = useAiConsentNeeded(accountId, live);
  const waiting = connecting && !live;
  const refillDate = new Date(effective.refillsOn);
  const refill = Number.isNaN(refillDate.getTime()) ? '' : refillDate.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const share = effective.total ? effective.remaining / effective.total : 0;

  // The chat carried from the small window (owner, 2026-10-27: "2 หน้านี้มันควรเป็นหน้าเดียวกัน"): it opens here as it
  // stood and stays first in the history once the account's chats load (the server keeps it under the same id).
  const carriedRef = React.useRef<Conversation | null>(null);
  // เลขา's questions about a sheet just connected (labs/SheetChatAsk.tsx) live on this device only: a history loaded
  // afterwards keeps them too.
  const localIds = React.useRef(new Set<string>());
  const withCarried = (list: Conversation[], current: Conversation[] | null) => {
    const carriedId = carriedRef.current?.id;
    const carried = carriedId ? current?.find(conversation => conversation.id === carriedId) ?? carriedRef.current : null;
    const all = carried ? [carried, ...list.filter(conversation => conversation.id !== carried.id)] : list;
    const local = (current ?? []).filter(conversation => localIds.current.has(conversation.id) && !all.some(item => item.id === conversation.id));
    return [...local, ...all];
  };
  React.useEffect(() => {
    if (!handoff) return;
    const chat = handoff.chat;
    if (chat) {
      const carried: Conversation = { id: chat.id, title: chat.title, group: 'today', sample: false, messages: chat.messages, loaded: true };
      carriedRef.current = carried;
      setConversations(list => [carried, ...(list ?? []).filter(conversation => conversation.id !== carried.id)]);
      setConfirmStates(states => ({ ...states, ...chat.confirmStates }));
      setConfirmedPaths(paths => ({ ...paths, ...chat.confirmedPaths }));
      setCurrentId(chat.id);
      atBottom.current = true;
      // A card still waiting for a yes keeps the squirrel waiting with it, as when the answer has just come.
      const last = [...chat.messages].reverse().find(message => message.from === 'bot');
      if (last?.cards?.some(card => card.kind === 'confirm' && isPendingConfirm(card, chat.confirmStates[card.id]))) setMode('awaiting');
    }
    if (handoff.draft) window.setTimeout(() => { onDraftRef.current(handoff.draft!); inputRef.current?.focus(); }, 0);
    onHandoff?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff]);

  // Load the history and the balance through the transport (the sample one answers at once).
  React.useEffect(() => {
    let live = true;
    transport.conversations().then(list => {
      if (live) setConversations(current => {
        const all = withCarried(list, current);
        if (inboxRef.current) return withInbox(all, inboxRef.current, currentIdRef.current);
        return lineInboxRef.current && inboxStateRef.current !== 'absent' ? awaitingInbox(all, inboxStateRef.current === 'failed') : all;
      });
    }).catch(() => { if (live) setConversations(current => withCarried([], current)); });
    transport.balance().then(value => { if (live) setBalance(value); }).catch(() => {});
    return () => { live = false; abortRef.current?.abort(); for (const controller of confirmControllers.current) controller.abort(); };
  }, [transport]);
  React.useEffect(() => {
    setInbox(null);
    setInboxState('loading');
    if (!lineInbox) return;
    setConversations(list => (list ? awaitingInbox(list, false) : list));
    const controller = new AbortController();
    let retry = 0;
    // A slow or failed read is tried again twice (the database can stall for a while); then the thread says so.
    const load = (attempt: number) => lineInbox.load(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(data?.notices) || !data.quick?.unpaid) {
        setInboxState('absent');
        setConversations(list => (list ? sampleInbox(list) : list));
        return;
      }
      setConfirmStates(current => ({ ...keptStates(keptThread(data)), ...current }));
      setInboxState('ready');
      setInbox(data);
    }).catch(() => {
      if (controller.signal.aborted) return;
      if (attempt < 2) { retry = window.setTimeout(() => { void load(attempt + 1); }, [3000, 10000][attempt]); return; }
      setInboxState('failed');
      setConversations(list => (list ? awaitingInbox(list, true) : list));
    });
    void load(0);
    return () => { controller.abort(); window.clearTimeout(retry); };
  }, [lineInbox, inboxTry]);
  // Put the real notices into the thread whichever arrives last: the inbox, or a (re)loaded history (the
  // transport can change once the real เลขา turns on, and its history brings the thread's place back).
  React.useEffect(() => {
    if (!inbox) return;
    setConversations(list => (list ? withInbox(list, inbox, currentIdRef.current) : list));
  }, [inbox]);
  // The sidebar starts open where it fits beside the conversation, and remembers the viewer's choice.
  React.useEffect(() => { setSidebarOpen(wide ? (readSidebar() ?? true) : false); }, [wide]);
  // A wave hello, then awake; a nap after a while with nothing happening.
  React.useEffect(() => { const t = window.setTimeout(() => setMode(m => (m === 'greeting' ? 'awake' : m)), 2400); return () => window.clearTimeout(t); }, []);
  React.useEffect(() => {
    if (mode !== 'awake' || draft || voice.active) return;
    const nap = window.setTimeout(() => setMode(m => (m === 'awake' ? 'sleeping' : m)), NAP_AFTER_MS);
    return () => window.clearTimeout(nap);
  }, [mode, draft, voice.active]);
  // The floating composer's height, so the last message always clears it. Measured right after each change
  // that resizes the dock (in the same frame, before it is painted) and by a ResizeObserver for the rest.
  const syncDock = React.useCallback(() => {
    const dock = dockRef.current; const root = rootRef.current; if (!dock || !root) return;
    root.style.setProperty('--asx-dock-h', `${Math.ceil(dock.getBoundingClientRect().height)}px`);
    const list = listRef.current;
    if (!list || !atBottom.current) return;
    // Instant, so a smooth scroll still on its way cannot leave text under the taller dock.
    list.scrollTo({ top: list.scrollHeight, behavior: 'instant' });
  }, []);
  React.useLayoutEffect(() => {
    const dock = dockRef.current; if (!dock) return;
    syncDock();
    const observer = new ResizeObserver(syncDock);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [syncDock]);
  React.useLayoutEffect(() => { syncDock(); }, [syncDock, upsell, gate, inLine, busy, level, draft, undo, uploads, fileProblem, voice.error, voice.phase, voice.review]);
  // Follow new messages only while the reader is at the bottom; otherwise offer a "new message" pill.
  React.useLayoutEffect(() => {
    const list = listRef.current; if (!list) return;
    if (atBottom.current) list.scrollTo({ top: list.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
    else setNewBelow(true);
  }, [messages, mode, reduce]);
  // A conversation opens at its latest message, as in LINE.
  React.useLayoutEffect(() => { if (opening) return; const list = listRef.current; if (list) list.scrollTop = list.scrollHeight; }, [opening, currentId]);
  // Only the reader scrolling up stops the follow. A smooth scroll on its way down while an answer grows passes
  // through spots far from the end; those must not count as "the reader left the bottom".
  const lastTop = React.useRef(0);
  const onScroll = () => {
    const list = listRef.current; if (!list) return;
    const top = list.scrollTop;
    if (list.scrollHeight - top - list.clientHeight < 80) atBottom.current = true;
    else if (top < lastTop.current - 4) atBottom.current = false;
    lastTop.current = top;
    if (atBottom.current) setNewBelow(false);
  };
  // A LINE-style banner for a notification that arrives while you are elsewhere; it leaves on its own.
  React.useEffect(() => { if (!push) return; const t = window.setTimeout(() => setPush(null), 6000); return () => window.clearTimeout(t); }, [push]);
  const toBottom = () => { const list = listRef.current; if (!list) return; atBottom.current = true; setNewBelow(false); list.scrollTo({ top: list.scrollHeight, behavior: reduce ? 'auto' : 'smooth' }); };

  // The popovers open in a portal, under their button: inside the glass header the browser would let the
  // conversation show through them.
  const placeUnder = (button: HTMLElement | null) => {
    if (!button) return;
    const r = button.getBoundingClientRect();
    setPopAt({ top: Math.round(r.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - r.right)) });
  };
  React.useEffect(() => {
    if (!tokenOpen && !menuOpen) return;
    const follow = () => placeUnder(tokenOpen ? tokenBtnRef.current : menuBtnRef.current);
    window.addEventListener('resize', follow);
    return () => window.removeEventListener('resize', follow);
  }, [tokenOpen, menuOpen]);
  const closeToken = React.useCallback(() => setTokenOpen(false), []);
  const closeMenu = React.useCallback(() => setMenuOpen(false), []);
  useDismiss(tokenOpen, closeToken, React.useMemo(() => [tokenBtnRef, tokenPopRef], []));
  useDismiss(menuOpen, closeMenu, React.useMemo(() => [menuBtnRef, menuPopRef], []));
  const closeRowMenu = React.useCallback(() => setRowMenu(null), []);
  useDismiss(Boolean(rowMenu), closeRowMenu, React.useMemo(() => [rowBtnRef, rowMenuRef], []));

  const patch = (conversationId: string, change: (list: ChatMessage[]) => ChatMessage[]) =>
    setConversations(list => list?.map(conversation => (conversation.id === conversationId ? { ...conversation, messages: change(conversation.messages) } : conversation)) ?? list);

  const time = (at: number) => new Date(at).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

  const ask = async (conversationId: string, text: string, history: ChatMessage[], files: PreparedFile[] = []) => {
    const botId = id('bot');
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setMode('thinking');
    // The live steps (2026-11-04): what the device did with the files, then each step the server reports.
    work.begin(files);
    let started = false;
    let responseCards: ChatMessage['cards'];
    let steps: ChatMessage['work'];
    const isCurrent = () => !controller.signal.aborted && navigationRef.current.transport === transport && navigationRef.current.navigationContext.accountId === accountId;
    try {
      const result = await transport.send({ conversationId, text, history, ...(files.length ? { attachments: sentFiles(files) } : {}),
        onProgress: event => { if (isCurrent()) work.progress(event); } }, textSoFar => {
        if (!isCurrent()) return;
        if (!started) {
          started = true;
          setStreamingId(botId);
          setMode('working');
          steps = work.finish();
          patch(conversationId, list => [...list, { id: botId, from: 'bot' as const, text: textSoFar, cards: responseCards, at: Date.now(), ...(steps ? { work: steps } : {}) }]);
        } else patch(conversationId, list => list.map(message => (message.id === botId ? { ...message, text: textSoFar } : message)));
      }, controller.signal, cards => {
        if (!isCurrent()) return;
        responseCards = cards;
        const state = navigationRef.current;
        const path = automaticNavigation(cards, state.navigationContext, state.navigationMode, getCurrentAccount());
        if (path) onAutoNavigate?.(path);
      });
      if (!isCurrent()) return;
      if (!started) steps = work.finish();
      patch(conversationId, list => (started ? list : [...list, { id: botId, from: 'bot' as const, text: '', at: Date.now(), ...(steps ? { work: steps } : {}) }])
        .map(message => (message.id === botId ? { ...message, text: result.text, cards: result.cards, ...(result.memo ? { memo: result.memo } : {}) } : message)));
      setBalance(value => ({ ...value, remaining: Math.max(0, value.remaining - result.tokensUsed) }));
      setStreamingId(null);
      // Cards the app saved at once (the user said to save): shown as saved, each opening its record.
      const saved = savedCards(result.cards, navigationRef.current.navigationContext);
      if (saved.ids.length) {
        setConfirmStates(states => ({ ...states, ...Object.fromEntries(saved.ids.map(id => [id, 'done' as const])) }));
        setConfirmedPaths(paths => ({ ...paths, ...saved.paths }));
      }
      // An answer is not a job done: a card still waiting for a yes keeps the squirrel waiting with it.
      const next = saved.ids.length && afterReply(result.cards) === 'answered' ? 'done' : afterReply(result.cards);
      setMode(next);
      if (next === 'done') window.setTimeout(() => setMode(m => (m === 'done' ? 'awake' : m)), 1600);
      if (next === 'answered') window.setTimeout(() => setMode(m => (m === 'answered' ? 'awake' : m)), 1600);
    } catch (error) {
      work.clear();
      if (controller.signal.aborted && !(error instanceof AssistantRequestError)) return;
      setStreamingId(null);
      patch(conversationId, list => [...list.filter(message => message.id !== botId), { id: botId, from: 'bot' as const, text: '', at: Date.now(), failed: true, question: text }]);
      if (files.length) retryFiles.current.set(botId, files);
      setMode('awake');
    }
  };

  // A failed send keeps its file here so ลองอีกครั้ง sends it again.
  const retryFiles = React.useRef(new Map<string, PreparedFile[]>());
  /** The real notifications thread answers its quick replies and typed amounts itself, as LINE does. */
  const lineThreadAnswer = (text: string): boolean => {
    if (!inLine || !lineInbox || !inbox || !currentId) return false;
    // Kept in Thai, as LINE's menu sends them; the thread shows them in the viewer's language.
    const kind: LineQuickKind | null = text === tr("รอรับเงิน") || text === 'รอรับเงิน' ? 'unpaid'
      : text === tr("สรุปเดือนนี้") || text === 'สรุปเดือนนี้' ? 'month'
      : text === tr("กำลังดำเนินการ") || text === 'กำลังดำเนินการ' ? 'wip' : null;
    const quick = kind ? inbox.quick[kind] : null;
    if (!quick && !isPartialAmountText(text)) return false;
    const conversationId = currentId;
    lineUserBubble(conversationId, text);
    setDraft('');
    if (inputRef.current) inputRef.current.style.height = '';
    if (kind && quick) {
      void lineInbox.keepQuick(kind, QUICK_THAI[kind]).catch(() => { /* answered already; only not kept */ });
      window.setTimeout(() => lineReply(conversationId, { card: quick }), reduce ? 0 : 450);
      return true;
    }
    setMode('working');
    lineInbox.partial(text)
      .then(reply => lineReply(conversationId, reply))
      .catch(() => lineReply(conversationId, { text: tr("บันทึกไม่สำเร็จ ลองกดอีกครั้ง หรือบันทึกในแอป") }))
      .finally(() => setMode('awake'));
    return true;
  };
  const fileNotice = useFileNotice(accountId);
  const send = (raw: string, preset = false) => {
    if (busy || voice.active || waiting) return;
    const command = !preset && !uploads.length && !inLine ? confirmationCommand(raw, messages, confirmStates) : null;
    if (command && currentId) {
      if (accountId && getCurrentAccount() !== accountId) return;
      voice.clearReview(); setDraft('');
      if (inputRef.current) inputRef.current.style.height = '';
      patch(currentId, list => [...list, { id: id('me'), from: 'me', text: raw.trim(), at: Date.now() }, ...(command.ambiguous ? [{ id: id('bot'), from: 'bot' as const, text: tr('มีหลายรายการที่รอยืนยัน กรุณากดปุ่มของรายการที่ต้องการก่อนครับ'), at: Date.now() }] : [])]);
      // Every card still waiting here (one, or all of them for ยืนยันทั้งหมด / ยกเลิกทั้งหมด).
      for (const card of command.cards) {
        if (command.action === 'confirm') void confirm(card);
        else { setConfirmStates(states => ({ ...states, [card.id]: 'cancelled' })); void transport.cancel?.(card); }
      }
      if (command.action === 'cancel' && command.cards.length) stopWaiting();
      return;
    }
    if (blocked) return;
    if (lineThreadAnswer(raw.trim())) { voice.clearReview(); return; }
    const files = preset ? [] : uploads;
    // A picture or PDF waits until the account has read what happens to it (useFileNotice).
    if (needsFileNotice(files) && !fileNotice.acked) return;
    const text = raw.trim() || (files.length > 1 ? tr("ช่วยดูไฟล์เหล่านี้หน่อย") : files.length ? tr("ช่วยดูไฟล์นี้หน่อย") : '');
    if (!text || text.length > MAX_MESSAGE) return;
    noteAssistantSent();
    voice.clearReview();
    if (gate && !preset) { setUpsell(true); return; }
    setUpsell(false);
    const mine: ChatMessage = { id: id('me'), from: 'me', text, at: Date.now(), ...(files.length && !raw.trim() ? { textAuto: true } : {}),
      ...(files.length > 1 ? { attachments: shownFiles(files) } : files.length ? { attachment: shownFiles(files)[0] } : {}) };
    noteQuestion(accountId, text);
    let conversationId = currentId;
    let history = messages;
    if (!conversationId) {
      // A real chat gets an id the server keeps it under (the account's history, 2026-10-24).
      conversationId = live && typeof crypto?.randomUUID === 'function' ? `c_${crypto.randomUUID()}` : id('chat');
      const created: Conversation = { id: conversationId, title: text.length > 42 ? `${text.slice(0, 42)}…` : text, group: 'today', sample: false, messages: [] };
      setConversations(list => [created, ...(list ?? [])]);
      setCurrentId(conversationId);
      history = [];
    }
    patch(conversationId, list => [...list, mine]);
    setReadId(null);
    window.setTimeout(() => setReadId(mine.id), 450);
    setDraft('');
    if (inputRef.current) inputRef.current.style.height = '';
    atBottom.current = true;
    if (files.length) { setUploads([]); setFileProblem(null); }
    // The files stay in memory for this tab, so an attach card can hand each to the vault.
    files.forEach(rememberChatFile);
    void ask(conversationId, text, [...history, mine], files);
  };

  // A confirmation card edited before confirming: the new card (new id) takes the old one's place.
  const revise = async (card: ConfirmCard, edits: Record<string, string>) => {
    const conversationId = currentId;
    const next = await transport.revise!(card, edits);
    if (!conversationId) return;
    patch(conversationId, list => list.map(message => (message.cards?.some(item => item.kind === 'confirm' && item.id === card.id)
      ? { ...message, cards: message.cards.map(item => (item.kind === 'confirm' && item.id === card.id ? next : item)) } : message)));
  };

  const retry = (message: ChatMessage) => {
    if (!currentId || !message.question || busy) return;
    patch(currentId, list => list.filter(item => item.id !== message.id));
    const files = retryFiles.current.get(message.id) ?? [];
    retryFiles.current.delete(message.id);
    void ask(currentId, message.question, messages.filter(item => item.id !== message.id), files);
  };

  // The proud squirrel only after the server says it saved; a failed save shows a worried one for a moment.
  const settled = (ok: boolean) => {
    setMode(ok ? 'done' : 'failed');
    window.setTimeout(() => setMode(m => (m === (ok ? 'done' : 'failed') ? 'awake' : m)), ok ? 1600 : 4000);
  };
  const stopWaiting = () => setMode(m => (m === 'awaiting' ? 'awake' : m));
  const confirm = async (card: ConfirmCard) => {
    if (confirmStates[card.id] === 'working' || confirmStates[card.id] === 'done') return;
    const conversationId = currentIdRef.current;
    const controller = new AbortController(); confirmControllers.current.add(controller);
    setConfirmStates(states => ({ ...states, [card.id]: 'working' }));
    try {
      const result = await transport.confirm(card, controller.signal);
      if (controller.signal.aborted || navigationRef.current.transport !== transport || navigationRef.current.navigationContext.accountId !== accountId) return;
      setConfirmStates(states => ({ ...states, [card.id]: result.ok ? 'done' : 'failed' }));
      // One picked among several (a money-in slip's jobs): the server withdrew the others; the chat shows them so.
      const others = result.ok ? choiceSiblings(messages, card) : [];
      if (others.length) setConfirmStates(states => ({ ...states, ...Object.fromEntries(others.filter(other => states[other] !== 'done').map(other => [other, 'cancelled' as const])) }));
      settled(result.ok);
      const path = result.ok ? safeAssistantPath(result.path, navigationRef.current.navigationContext) : null;
      if (path) {
        setConfirmedPaths(paths => ({ ...paths, [card.id]: path }));
        const state = navigationRef.current;
        const autoPath = automaticNavigation([{ kind: 'navigation', label: 'เอกสาร', path, autoOpen: true }], state.navigationContext, state.navigationMode, getCurrentAccount());
        if (autoPath && currentIdRef.current === conversationId) onAutoNavigate?.(autoPath);
      }
    } catch { if (!controller.signal.aborted) { setConfirmStates(states => ({ ...states, [card.id]: 'failed' })); settled(false); } }
    finally { confirmControllers.current.delete(controller); }
  };

  // ฟีเจอร์ทดลอง แผนที่ชีต (owner, 2026-11-14: "ย้ายคำถามไปขึ้นในหน้าแชทเลขาเลย"): a sheet picked in Settings is handed
  // over here; เลขา says what it read and asks one question at a time, on this device, with no tokens.
  const sheetAsk = useSheetAsk({
    accountId,
    newChatId: () => (live && typeof crypto?.randomUUID === 'function' ? `c_${crypto.randomUUID()}` : id('chat')),
    newId: id,
    open: chat => {
      localIds.current.add(chat.id);
      setConversations(list => [{ id: chat.id, title: chat.title, group: 'today', sample: false, messages: [], loaded: true }, ...(list ?? []).filter(item => item.id !== chat.id)]);
      openConversation(chat.id);
    },
    append: (chat, list) => patch(chat, messages => [...messages, ...list]),
    setMode: next => setMode(next),
    settled: ok => settled(ok),
  });
  const startSheetAsk = sheetAsk.start;
  React.useEffect(() => {
    if (!accountId) return;
    const take = () => { const pending = takeSheetAsk(accountId); if (pending) startSheetAsk(pending.fileName); };
    take();
    return onSheetAsk(take);
  }, [accountId, startSheetAsk]);

  // ถามเลขาเรื่องภาษี from the tax page (taxAsk.ts): the question lands in the box as a draft; nothing is sent until the
  // person presses send.
  React.useEffect(() => {
    if (!accountId) return;
    const take = () => {
      const text = takeTaxAsk(accountId);
      if (text === null) return;
      setDraft(text);
      window.setTimeout(() => { const el = inputRef.current; if (el) { el.focus(); el.style.height = 'auto'; el.style.height = `${Math.min(160, el.scrollHeight)}px`; } }, 60);
    };
    take();
    return onTaxAsk(take);
  }, [accountId]);

  // ทำต่อในแอป from LINE (lineContinue.ts, owner's plan item 4): the conversation LINE kept opens here as a chat of its own,
  // with the same cards to confirm. Nothing is sent to เลขา until the person writes; after analysis the box suggests the
  // detailed version. A link that is gone says so under the box.
  const [lineGone, setLineGone] = React.useState(false);
  React.useEffect(() => {
    if (!live || !accountId || !transport.continueFromLine) return;
    const pending = takeLineContinue();
    if (!pending) return;
    let alive = true;
    setOpening(true);
    transport.continueFromLine(pending).then(chat => {
      if (!alive) return;
      setConfirmStates(current => ({ ...storedCardStates(chat.messages), ...current }));
      const reopened = savedCards(chat.messages.flatMap(message => message.cards ?? []), navigationRef.current.navigationContext);
      if (Object.keys(reopened.paths).length) setConfirmedPaths(current => ({ ...reopened.paths, ...current }));
      const opened: Conversation = { id: chat.conversationId, title: chat.title, group: 'today', sample: false, messages: chat.messages, loaded: true, fromLine: true };
      // Kept first even when the history arrives after it (the server lists the same chat, not yet loaded).
      carriedRef.current = opened;
      setConversations(list => [opened, ...(list ?? []).filter(conversation => conversation.id !== opened.id)]);
      setCurrentId(opened.id);
      atBottom.current = true;
      const last = [...chat.messages].reverse().find(message => message.from === 'bot');
      if (last?.cards?.some(card => card.kind === 'confirm' && (!card.status || card.status === 'pending'))) setMode('awaiting');
      if (chat.why === 'detail') window.setTimeout(() => onDraftRef.current(tr("ขอแบบละเอียด")), 0);
    }).catch(() => { if (alive) setLineGone(true); }).finally(() => { if (alive) setOpening(false); });
    return () => { alive = false; };
  }, [live, accountId, transport]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * The LINE room again from the server, quietly, each time it is opened (owner, 2026-12-15: LINE and the app are one room):
   * what was said in LINE since the chat opened appears. Not while an answer is on its way, and not during an undo.
   */
  const refreshLineRoom = () => {
    const api = lineInboxRef.current;
    if (!api || inboxStateRef.current !== 'ready' || busy || undoRef.current?.line) return;
    void api.load().then(data => {
      if (!Array.isArray(data?.notices) || !data.quick?.unpaid || undoRef.current?.line) return;
      setConfirmStates(current => ({ ...keptStates(keptThread(data)), ...current }));
      setConversations(list => list?.map(conversation => (conversation.kind === 'line' ? { ...conversation, awaitingInbox: true } : conversation)) ?? list);
      setInbox(data);
    }).catch(() => { /* the room shows what it had */ });
  };
  const openConversation = (conversationId: string | null) => {
    voice.cancel(); voice.clearReview(); voice.clearError();
    abortRef.current?.abort();
    setStreamingId(null);
    setMode(m => (m === 'thinking' || m === 'working' || m === 'awaiting' ? 'awake' : m));
    setCurrentId(conversationId);
    setNewBelow(false);
    if (conversationId === LINE_THREAD_ID) {
      setPush(null);
      setConversations(list => list?.map(conversation => (conversation.id === LINE_THREAD_ID ? { ...conversation, unread: 0 } : conversation)) ?? list);
      if (inboxFailed) setInboxTry(n => n + 1);
      else refreshLineRoom();
    }
    atBottom.current = true;
    if (!wide) setSidebarOpen(false);
    const stored = conversationId ? conversations?.find(conversation => conversation.id === conversationId) : undefined;
    if (stored && stored.loaded === false && transport.loadMessages) {
      // A stored chat: its messages come from the account's history; confirmation cards show what became of them.
      setOpening(true);
      const target = conversationId!;
      void transport.loadMessages(target).then(list => {
        setConfirmStates(current => ({ ...storedCardStates(list), ...current }));
        const reopened = savedCards(list.flatMap(message => message.cards ?? []), navigationRef.current.navigationContext);
        if (Object.keys(reopened.paths).length) setConfirmedPaths(current => ({ ...reopened.paths, ...current }));
        setConversations(current => current?.map(conversation => (conversation.id === target ? { ...conversation, messages: list, loaded: true } : conversation)) ?? current);
      }).catch(() => {
        setConversations(current => current?.map(conversation => (conversation.id === target
          ? { ...conversation, messages: [{ id: `load-${Date.now()}`, from: 'bot' as const, text: tr("เปิดบทสนทนานี้ไม่ได้ในตอนนี้ ลองเปิดใหม่อีกครั้ง"), at: Date.now() }] } : conversation)) ?? current);
      }).finally(() => setOpening(false));
    } else if (conversationId) { setOpening(true); window.setTimeout(() => setOpening(false), reduce ? 0 : 450); }
    else window.setTimeout(() => inputRef.current?.focus(), 0);
  };
  const commitRemoval = React.useCallback((entry: { removed: { conversation: Conversation }[]; line?: ChatMessage[] }) => {
    if (entry.line) { void lineInboxRef.current?.clear().catch(() => {}); return; }
    const ids = entry.removed.map(item => item.conversation.id);
    if (ids.length) void transport.remove?.(ids).catch(() => {});
  }, [transport]);
  const undoRef = React.useRef(undo); undoRef.current = undo;
  React.useEffect(() => () => { if (undoTimer.current) window.clearTimeout(undoTimer.current); if (undoRef.current) commitRemoval(undoRef.current); }, [commitRemoval]);
  /** Delete chats from the history (never the pinned notifications thread), with a few seconds to undo. */
  const removeConversations = (ids: string[]) => {
    const list = conversations ?? [];
    const removed = list.map((conversation, index) => ({ conversation, index })).filter(entry => ids.includes(entry.conversation.id) && entry.conversation.kind !== 'line');
    if (!removed.length) return;
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    if (undo) commitRemoval(undo);
    const gone = new Set(removed.map(entry => entry.conversation.id));
    setConversations(current => current?.filter(conversation => !gone.has(conversation.id)) ?? current);
    if (currentId && gone.has(currentId)) openConversation(null);
    const label = removed.length === 1 ? tr("ลบแชตแล้ว") : tr("ลบประวัติแชต {0} รายการแล้ว", removed.length);
    setUndo({ key: Date.now(), label, removed });
    undoTimer.current = window.setTimeout(() => { commitRemoval({ removed }); setUndo(null); undoTimer.current = null; }, 6000);
  };
  /**
   * ล้างประวัติแชต LINE (owner, 2026-12-15: the room keeps everything said in LINE, so it can be cleared): what was said goes,
   * here and in เลขา's memory of LINE, after the same few seconds to undo; the notices built from the account's data stay.
   */
  const clearLineRoom = () => {
    const room = conversations?.find(conversation => conversation.kind === 'line');
    if (!room || !lineInbox) return;
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    if (undo) commitRemoval(undo);
    const entry = { key: Date.now(), label: tr("ล้างประวัติแชต LINE แล้ว"), removed: [], line: room.messages };
    setConversations(current => current?.map(conversation => (conversation.kind === 'line'
      ? { ...conversation, messages: conversation.messages.filter(message => message.id.startsWith('line-')) } : conversation)) ?? current);
    setUndo(entry);
    undoTimer.current = window.setTimeout(() => { commitRemoval(entry); setUndo(null); undoTimer.current = null; }, 6000);
  };
  const undoRemove = () => {
    if (!undo) return;
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    undoTimer.current = null;
    if (undo.line) {
      const back = undo.line;
      setConversations(current => current?.map(conversation => (conversation.kind === 'line' ? { ...conversation, messages: back } : conversation)) ?? current);
      setUndo(null);
      return;
    }
    const back = [...undo.removed].sort((a, b) => a.index - b.index);
    setConversations(current => {
      const next = [...(current ?? [])];
      for (const entry of back) next.splice(Math.min(entry.index, next.length), 0, entry.conversation);
      return next;
    });
    setUndo(null);
  };
  const removeCurrent = () => { if (currentId) removeConversations([currentId]); };
  const changeConversation = (conversationId: string, change: { title?: string; pinned?: boolean; archived?: boolean }) => {
    setConversations(list => list?.map(conversation => (conversation.id === conversationId ? { ...conversation, ...change } : conversation)) ?? list);
    void transport.update?.(conversationId, change).catch(() => {});
  };
  const openRowMenu = (conversationId: string, button: HTMLElement) => {
    if (rowMenu?.id === conversationId) { setRowMenu(null); return; }
    rowBtnRef.current = button;
    const r = button.getBoundingClientRect();
    const right = Math.max(8, Math.round(window.innerWidth - r.right));
    // Opens under its button, or above it near the bottom of the screen.
    const at: React.CSSProperties = r.bottom + 8 + 250 > window.innerHeight - 8 ? { bottom: Math.round(window.innerHeight - r.top + 8), right } : { top: Math.round(r.bottom + 8), right };
    setRowMenu({ id: conversationId, at });
  };
  const startRename = (conversation: Conversation) => { setRowMenu(null); setRenameDraft(conversation.title); setRenaming(conversation.id); };
  const commitRename = () => {
    if (!renaming) return;
    const title = renameDraft.trim().replace(/\s+/g, ' ').slice(0, 80);
    const before = conversations?.find(conversation => conversation.id === renaming)?.title;
    if (title && title !== before) changeConversation(renaming, { title });
    setRenaming(null);
  };
  const deletable = (conversations ?? []).filter(conversation => conversation.kind !== 'line');
  // The reminder card's buttons do what they do in LINE: ได้รับแล้ว / ยังไม่ได้ answer at once, ได้ไม่ครบ fills
  // the message box with the partial-payment line. Sample only: nothing is recorded.
  /** A reply in the real notifications thread: a LINE card or a message, from the server. */
  const lineReply = (conversationId: string, reply: { text?: string; card?: LineCardData; prompt?: string }) => {
    patch(conversationId, list => [...list, reply.card
      ? { id: id('bot'), from: 'bot' as const, text: '', at: Date.now(), note: '', cards: [{ kind: 'line' as const, card: reply.card }] }
      : { id: id('bot'), from: 'bot' as const, text: reply.text || '', at: Date.now(), note: '' }]);
    if (reply.prompt) { onDraft(reply.prompt); window.setTimeout(() => inputRef.current?.focus(), 0); }
  };
  const lineUserBubble = (conversationId: string, text: string) => {
    const mine: ChatMessage = { id: id('me'), from: 'me', text, at: Date.now() };
    atBottom.current = true;
    patch(conversationId, list => [...list, mine]);
    setReadId(null);
    window.setTimeout(() => setReadId(mine.id), 450);
  };
  const lineDue = (action: LineDueAction, item: LineItem) => {
    const conversationId = currentIdRef.current;
    if (!conversationId || busy || blocked) return;
    setUpsell(false);
    if (lineInbox && inbox) {
      // Real: the same recording as LINE's 08:00 buttons; ได้ไม่ครบ puts the code in the box for the amount.
      if (action === 'partial') {
        if (item.prompt) { onDraft(item.prompt); window.setTimeout(() => { const el = inputRef.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); }
        else lineReply(conversationId, { text: tr("งานแบ่งงวดบันทึกทีละงวดครับ กด \"ได้รับแล้ว\" ของงวดนั้น หรือแก้ยอดในแอป") });
        return;
      }
      const shown = dueDisplayText(action, item);
      lineUserBubble(conversationId, shown);
      setMode('working');
      lineInbox.due(action, item.id, shown)
        .then(reply => lineReply(conversationId, reply))
        .catch(() => lineReply(conversationId, { text: tr("บันทึกไม่สำเร็จ ลองกดอีกครั้ง หรือบันทึกในแอป") }))
        .finally(() => setMode('awake'));
      return;
    }
    if (action === 'partial') {
      onDraft(partialPrompt(item));
      window.setTimeout(() => { const el = inputRef.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
      return;
    }
    const mine: ChatMessage = { id: id('me'), from: 'me', text: dueDisplayText(action, item), at: Date.now() };
    atBottom.current = true;
    patch(conversationId, list => [...list, mine]);
    setReadId(null);
    window.setTimeout(() => setReadId(mine.id), 450);
    window.setTimeout(() => patch(conversationId, list => [...list, action === 'paid'
      ? { id: id('bot'), from: 'bot' as const, text: '', at: Date.now(), cards: [{ kind: 'line' as const, card: receiptCard(item) }], note: tr("ตัวอย่าง · ไม่มีการบันทึกจริง") }
      : { id: id('bot'), from: 'bot' as const, text: laterReply(item), at: Date.now(), note: tr("ตัวอย่าง · ไม่มีการบันทึกจริง") }]), reduce ? 0 : 700);
  };
  // Preview: a notification arrives (the overdue follow-up), with its banner when you are in another chat.
  const simulatePush = () => {
    setMenuOpen(false);
    window.setTimeout(() => {
      const card = arrivingNotice(Date.now());
      const message: ChatMessage = { id: id('line'), from: 'bot', text: '', at: Date.now(), cards: [{ kind: 'line', card }] };
      const here = currentIdRef.current === LINE_THREAD_ID;
      setConversations(list => list?.map(conversation => (conversation.id === LINE_THREAD_ID ? { ...conversation, messages: [...conversation.messages, message], unread: here ? 0 : (conversation.unread ?? 0) + 1 } : conversation)) ?? list);
      if (!here) setPush({ id: message.id, alt: card.alt });
    }, reduce ? 0 : 900);
  };
  const dayKey = (at: number) => new Date(at).toDateString();
  const dayLabel = (at: number) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(at); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
    return diff === 0 ? tr("วันนี้") : diff === 1 ? tr("เมื่อวาน") : new Date(at).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const toggleSidebar = () => setSidebarOpen(open => { const next = !open; if (wide) saveSidebar(next); return next; });

  const onDraft = (value: string) => {
    setDraft(value);
    if (!busy) setMode(value.trim() ? 'listening' : 'awake');
    const el = inputRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(160, el.scrollHeight)}px`; }
  };

  onDraftRef.current = onDraft;
  const toggleMic = () => {
    if (busy || blocked || voice.active) return;
    if (gate) { setUpsell(true); return; }
    void voice.start(draft);
  };
  const cancelVoice = () => { voice.cancel(); requestAnimationFrame(() => inputRef.current?.focus()); };
  // A file dropped anywhere on the chat never opens in the browser tab; it is attached only when attaching is possible.
  const hasFiles = (event: React.DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  const canDrop = (event: React.DragEvent) => live && !busy && !blocked && hasFiles(event);
  const pickFiles = async (list: FileList | File[] | null | undefined) => {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    setFileProblem(null);
    const { files, problem } = await addChatFiles(uploads, picked);
    setUploads(files);
    setFileProblem(problem);
    inputRef.current?.focus();
  };

  const q = query.trim().toLocaleLowerCase();
  const found = (conversations ?? []).filter(conversation => !q || conversation.title.toLocaleLowerCase().includes(q));
  const lastMine = [...messages].reverse().find(message => message.from === 'me')?.id;
  const welcome = !currentId;
  const overlaySidebar = !wide;

  const lineMatch = Boolean(lineThread && (!q || lineThread.title.toLocaleLowerCase().includes(q)));
  const listed = found.filter(conversation => conversation.kind !== 'line' && !conversation.archived);
  const pinnedChats = listed.filter(conversation => conversation.pinned);
  const archived = found.filter(conversation => conversation.kind !== 'line' && conversation.archived);
  const menuChat = rowMenu ? conversations?.find(conversation => conversation.id === rowMenu.id) ?? null : null;
  const row = (conversation: Conversation) => (
    <li key={conversation.id} className={`asx-side-row${rowMenu?.id === conversation.id ? ' is-menu-open' : ''}`}>
      {renaming === conversation.id ? (
        <form className="asx-side-rename" onSubmit={event => { event.preventDefault(); commitRename(); }}>
          <label className="asx-sr" htmlFor={`asx-rename-${conversation.id}`}>{tr("ชื่อแชต")}</label>
          <input id={`asx-rename-${conversation.id}`} autoFocus value={renameDraft} maxLength={80} onChange={event => setRenameDraft(event.target.value)} onBlur={commitRename}
            onFocus={event => event.currentTarget.select()} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setRenaming(null); } }} />
        </form>
      ) : (
        <>
          <button type="button" className={`asx-side-item${conversation.id === currentId ? ' is-active' : ''}`} aria-current={conversation.id === currentId ? 'page' : undefined} onClick={() => openConversation(conversation.id)}>
            <span className="asx-side-title">{conversation.title}</span>
            {conversation.sample && <span className="asx-side-tag">{tr("ตัวอย่าง")}</span>}
          </button>
          <span className="asx-side-actions">
            {!mobile && !conversation.archived && (
              <button type="button" className="asx-side-act" onClick={() => changeConversation(conversation.id, { pinned: !conversation.pinned })}
                aria-label={conversation.pinned ? tr("เลิกปักหมุด “{0}”", conversation.title) : tr("ปักหมุด “{0}”", conversation.title)} title={conversation.pinned ? tr("เลิกปักหมุด") : tr("ปักหมุด")}>
                {conversation.pinned ? <PinOff size={14} /> : <Pin size={14} />}
              </button>
            )}
            <button type="button" className="asx-side-act" onClick={event => openRowMenu(conversation.id, event.currentTarget)} aria-haspopup="menu" aria-expanded={rowMenu?.id === conversation.id}
              aria-label={tr("ตัวเลือกของ “{0}”", conversation.title)} title={tr("ตัวเลือก")}><MoreHorizontal size={16} /></button>
          </span>
        </>
      )}
    </li>
  );
  const sidebar = (
    <aside className={`asx-side lg-glass${sidebarOpen ? ' is-open' : ''}${overlaySidebar ? ' is-overlay' : ''}`} aria-label={tr("ประวัติแชต")} aria-hidden={!sidebarOpen || undefined} inert={!sidebarOpen || undefined}>
      <div className="asx-side-head">
        {!mobile && onExit
          ? <button type="button" className="asx-back" onClick={onExit} title={tr("ออกจากเลขากระรอก")}><ChevronLeft size={18} aria-hidden="true" />{tr("กลับ")}</button>
          : <b>{tr("เลขากระรอก")}</b>}
        <button type="button" className="asx-icon-btn" onClick={toggleSidebar} aria-label={tr("ย่อแถบประวัติแชต")} title={tr("ย่อแถบประวัติแชต")}>
          {overlaySidebar ? <X size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <button type="button" className="asx-new" onClick={() => openConversation(null)}><SquarePen size={17} />{tr("แชตใหม่")}</button>
      <label className="asx-side-search">
        <Search size={15} aria-hidden="true" />
        <span className="asx-sr">{tr("ค้นหาแชต")}</span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={tr("ค้นหาแชต")} />
      </label>
      <div className="asx-side-list">
        {lineMatch && lineThread && (
          <section aria-label={tr("แชตที่ปักหมุด")}>
            {pinnedChats.length > 0 && <h3>{tr("แชตที่ปักหมุด")}</h3>}
            <ul>
              <li>
                <button type="button" className={`asx-side-item is-line${currentId === LINE_THREAD_ID ? ' is-active' : ''}`} aria-current={currentId === LINE_THREAD_ID ? 'page' : undefined} onClick={() => openConversation(LINE_THREAD_ID)}>
                  <span className="asx-line-avatar" aria-hidden="true"><img src="/brand/logo01-v1/symbol-white.png" alt="" width={16} height={16} /></span>
                  <span className="asx-side-stack"><span className="asx-side-title">{lineThread.title}</span>{lastNoticeText && <span className="asx-side-preview">{lastNoticeText}</span>}</span>
                  {unread > 0 ? <span className="asx-badge is-inline" aria-label={tr("ยังไม่อ่าน {0}", unread)}>{unread}</span> : lineThread.sample ? <span className="asx-side-tag">{tr("ตัวอย่าง")}</span> : null}
                </button>
              </li>
              {pinnedChats.map(row)}
            </ul>
          </section>
        )}
        {!lineMatch && pinnedChats.length > 0 && (
          <section aria-label={tr("แชตที่ปักหมุด")}><h3>{tr("แชตที่ปักหมุด")}</h3><ul>{pinnedChats.map(row)}</ul></section>
        )}
        {conversations === null ? (
          <div className="asx-side-skeleton" aria-label={tr("กำลังโหลดประวัติแชต")} role="status">{[0, 1, 2].map(n => <i key={n} />)}</div>
        ) : !listed.length && !archived.length && !lineMatch ? (
          <p className="asx-side-empty">{q ? tr("ไม่พบแชตที่ตรงกับ “{0}”", query.trim()) : tr("ยังไม่มีประวัติแชต")}</p>
        ) : GROUPS.map(group => {
          const items = listed.filter(conversation => conversation.group === group.id && !conversation.pinned);
          if (!items.length) return null;
          return (
            <section key={group.id} aria-label={tr(group.label)}>
              <h3>{tr(group.label)}</h3>
              <ul>{items.map(row)}</ul>
            </section>
          );
        })}
        {archived.length > 0 && (
          <section className="asx-side-archive" aria-label={tr("เก็บถาวร")}>
            <button type="button" className="asx-side-archive-toggle" aria-expanded={showArchived || Boolean(q)} onClick={() => setShowArchived(open => !open)}>
              <Archive size={14} aria-hidden="true" /><span>{tr("เก็บถาวร · {0}", archived.length)}</span><ChevronDown size={15} aria-hidden="true" className={showArchived || q ? 'is-open' : ''} />
            </button>
            {(showArchived || Boolean(q)) && <ul>{archived.map(row)}</ul>}
          </section>
        )}
      </div>
      {createPortal(
      <AnimatePresence>
        {rowMenu && <motion.div key="scrim" className="asx-pop-scrim" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />}
        {rowMenu && menuChat && (
          <motion.div key="pop" ref={rowMenuRef} className={`asx-pop is-menu-list lg-glass is-menu${mobile ? '' : ' is-desk'}`} role="menu" aria-label={tr("ตัวเลือกของ “{0}”", menuChat.title)} style={rowMenu.at} {...popMotion(reduce)}>
            <button type="button" role="menuitem" onClick={() => startRename(menuChat)}><span>{tr("เปลี่ยนชื่อ")}</span><Pencil size={16} /></button>
            {!menuChat.archived && <button type="button" role="menuitem" onClick={() => { setRowMenu(null); changeConversation(menuChat.id, { pinned: !menuChat.pinned }); }}><span>{menuChat.pinned ? tr("เลิกปักหมุด") : tr("ปักหมุด")}</span>{menuChat.pinned ? <PinOff size={16} /> : <Pin size={16} />}</button>}
            <div className="asx-menu-sep" role="separator" />
            <button type="button" role="menuitem" onClick={() => { setRowMenu(null); changeConversation(menuChat.id, menuChat.archived ? { archived: false } : { archived: true, pinned: false }); }}>
              <span>{menuChat.archived ? tr("นำออกจากที่เก็บถาวร") : tr("เก็บถาวร")}</span>{menuChat.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
            </button>
            <button type="button" role="menuitem" className="is-danger" onClick={() => { setRowMenu(null); removeConversations([menuChat.id]); }}><span>{tr("ลบ")}</span><Trash2 size={16} /></button>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
      <p className="asx-side-note">{live ? tr("ประวัติแชตเก็บไว้ในบัญชีของคุณ") : tr("ประวัติแชตเป็นข้อมูลตัวอย่าง")}</p>
    </aside>
  );

  const perchMood = voice.active ? (voice.phase === 'transcribing' ? 'thinking' : 'checking') : poseFor(displayMode).mood;
  // Krarok Tokens: in the top-left corner on computers and iPads (as in the floating window), at the right on phones.
  const tokenAnchor = (
    <div className="asx-pop-anchor">
          <button ref={tokenBtnRef} type="button" className={`asx-token lg-glass is-${level}`} onClick={() => { placeUnder(tokenBtnRef.current); setTokenOpen(open => !open); setMenuOpen(false); }}
            aria-expanded={tokenOpen} aria-label={live ? tr("การใช้งานเลขาเหลือ {0}%", Math.round(share * 100)) : tr("การใช้งานเลขาเหลือ {0}% (ข้อมูลตัวอย่าง)", Math.round(share * 100))} title={tr("การใช้งานเลขา")}>
            {/* A share, never a number of tokens (owner, 2026-12-03: customers do not know what a token is). */}
            <TokenRing share={share} size={20} stroke={3} level={level} /><span>{Math.round(share * 100)}%</span>
          </button>
          {createPortal(
          <AnimatePresence>
            {tokenOpen && <motion.div key="scrim" className="asx-pop-scrim" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />}
            {tokenOpen && (
              <motion.div key="pop" ref={tokenPopRef} className={`asx-pop lg-glass is-menu${mobile ? '' : ' is-desk'}`} role="dialog" aria-label={tr("การใช้งานเลขา")} style={popAt} {...popMotion(reduce)}>
                <div className="asx-pop-head"><b>{tr("การใช้งานเลขา")}</b>{!live && <span className="asx-card-tag">{tr("ข้อมูลตัวอย่าง")}</span>}</div>
                <div className="asx-token-big">
                  <span className="asx-token-num">{Math.round(share * 100)}%</span>
                  <span className="asx-token-of">{tr("การใช้งานเลขาในรอบนี้")}</span>
                </div>
                <div className={`asx-meter is-${level}`} role="progressbar" aria-valuemin={0} aria-valuemax={effective.total} aria-valuenow={effective.remaining} aria-label={tr("การใช้งานเลขาที่เหลือ")}><i style={{ width: `${Math.round(share * 100)}%` }} /></div>
                <p className={`asx-token-state is-${level}`}>
                  {level === 'empty' ? tr("รอบนี้ใช้งานเลขาครบแล้ว") : level === 'low' ? tr("ใกล้ใช้งานครบสำหรับรอบนี้") : tr("เหลือ {0}% ของรอบนี้", Math.round(share * 100))}
                </p>
                {refill && <p className="asx-token-refill">{tr("เริ่มรอบใหม่ {0}", refill)}</p>}
                {!live && <p className="asx-pop-note">{tr("ตัวอย่างหน้าจอ · ยังไม่เชื่อมระบบชำระเงินจริง")}</p>}
                {level !== 'ok' && !newcomer && <button type="button" className="asx-pill-btn is-primary is-block" onClick={onUpgrade}>{tr("ดูแพ็กเกจ")}</button>}
              </motion.div>
            )}
          </AnimatePresence>, document.body)}
        </div>
  );
  return (
    <section ref={rootRef} className={`asx${mobile ? ' is-mobile' : ''}${wide ? ' is-wide' : ''}${sidebarOpen ? ' has-side' : ''}${floating ? ' is-following' : ''}`} style={floating ? { height: '100%' } : box} aria-labelledby="asx-title">
      {sidebar}
      {overlaySidebar && sidebarOpen && <button type="button" className="asx-scrim" aria-label={tr("ปิดแถบประวัติแชต")} onClick={() => setSidebarOpen(false)} />}
      <div className="asx-chat"
        onDragEnter={event => { if (!canDrop(event)) return; event.preventDefault(); dragDepth.current += 1; setDropping(true); }}
        onDragOver={event => { if (!hasFiles(event)) return; event.preventDefault(); event.dataTransfer.dropEffect = canDrop(event) ? 'copy' : 'none'; }}
        onDragLeave={event => { if (!canDrop(event)) return; dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDropping(false); }}
        onDrop={event => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth.current = 0; setDropping(false); if (canDrop(event)) void pickFiles(event.dataTransfer.files); }}>
        {dropping && <div className="asx-drop" aria-hidden="true"><span><ImageIcon size={18} />{tr("วางไฟล์ที่นี่")}</span></div>}
        <Modal open={Boolean(viewer)} onClose={() => setViewer(null)} label={tr("รูปที่แนบ")} width={760}>
          {viewer && <img className="asx-viewer-img" src={viewer} alt={tr("รูปที่แนบ")} />}
        </Modal>
        <div className="asx-aurora" aria-hidden="true"><i /><i /></div>
        {/* No bar across the top (owner: the glass bar blocked the view): round glass buttons at the sides and
            only the squirrel in the middle. The name and status stay for screen readers. */}
        <header className="asx-bar">
          <div className="asx-bar-side">
            {floating && <><button type="button" className="asx-icon-btn" onClick={onExit} aria-label={tr('ปิดแชต')}><X size={18} /></button><button type="button" className="asx-link-btn" onClick={onExpand}>{tr('แชตเต็ม')}</button></>}
            {/* Phones: back to the page the chat was opened from, หน้าแรก for the ask box (owner, 2026-12-07: it opened the menu, which looked like Settings). */}
            {!floating && mobile && onBack && <button type="button" className="asx-icon-btn lg-glass" onClick={onBack} aria-label={tr("กลับ")} title={tr("กลับ")}><ArrowLeft size={19} /></button>}
            {/* With the history hidden, the way out moves here, so the chat never traps anyone. */}
            {!floating && !mobile && onExit && (!sidebarOpen || overlaySidebar) && <button type="button" className="asx-icon-btn lg-glass" onClick={onExit} aria-label={tr("กลับ")} title={tr("ออกจากเลขากระรอก")}><ArrowLeft size={19} /></button>}
            {/* No usage meter (owner, 2026-12-03: "ไม่ต้องกำหนดโทเค็นแล้ว"): plans are told in bills, documents and space. */}
            {(!sidebarOpen || overlaySidebar) && (
              <button type="button" className="asx-icon-btn lg-glass asx-has-dot" onClick={toggleSidebar} aria-label={tr("ประวัติและค้นหาแชต")} title={tr("ประวัติและค้นหาแชต")} aria-expanded={sidebarOpen}><PanelLeft size={19} />{mobile && unread > 0 && <span className="asx-dot" aria-hidden="true" />}</button>
            )}
          </div>
          <div className="asx-bar-center">
            {/* The squirrel lives up here on the welcome too (owner, 2026-10-26: "ย้ายน้องกระรอกขึ้นไปข้างบน"), so the
                welcome below is only a line, a sentence and the questions. */}
            {/* Computers and iPads (owner, 2026-10-26: formal, for accountants): a round avatar with the headset only, no
                aura, glow or bounce; its face still shows what the chat is doing. Phones keep their squirrel. */}
            {/* Computers and iPads (owner, 2026-10-27: "ทำให้เหมือนตัวนี้เลย ทั้งแอนิเมชัน"): the floating window's squirrel, perched
                with its calm motion and its hologram while it works, and its name on the dark capsule under it. */}
            {/* Phones too since 2026-10-27 ("ทำในมือถือด้วยนะ"), smaller. */}
            <span className={`asx-perch${mobile ? ' is-phone' : ''}`} aria-hidden="true" data-mood={perchMood}>
                  <span className="asx-perch-box"><MascotPeek size={mobile ? 68 : 108} gear="headset" mood={perchMood} motion={reduce ? 'still' : 'calm'} holo={busy || voice.phase === 'transcribing'} thoughtDots={false} className="asx-perch-art" /></span>
                  <span className="asx-perch-name">{tr("เลขากระรอก")}</span>
                </span>
            <div className="asx-bar-text asx-sr">
              <span className="asx-bar-title"><h1 id="asx-title">{tr("เลขากระรอก")}</h1><span className="asx-pro">Pro</span></span>
              <span className={`asx-bar-status is-${displayMode}`} role="status" aria-live="polite"><i aria-hidden="true" />{voice.phase === 'transcribing' ? tr("กำลังถอดเสียงเป็นข้อความ…") : statusFor(displayMode)}</span>
            </div>
          </div>
          <div className="asx-bar-side is-end">
            {!mobile && lineThread && (
              <button type="button" className="asx-icon-btn lg-glass asx-bell" onClick={() => openConversation(LINE_THREAD_ID)}
                aria-label={unread ? tr("LINE · ยังไม่อ่าน {0}", unread) : tr("LINE")} title={tr("LINE")}>
                <Bell size={18} />{unread > 0 && <span className="asx-badge" aria-hidden="true">{unread}</span>}
              </button>
            )}

            <div className="asx-pop-anchor">
              <button ref={menuBtnRef} type="button" className="asx-icon-btn lg-glass" onClick={() => { placeUnder(menuBtnRef.current); setMenuOpen(open => !open); setTokenOpen(false); }} aria-expanded={menuOpen} aria-haspopup="menu" aria-label={tr("จัดการแชต")} title={tr("จัดการแชต")}>
                <MoreHorizontal size={19} />
              </button>
              {createPortal(
              <AnimatePresence>
                {menuOpen && <motion.div key="scrim" className="asx-pop-scrim" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />}
                {menuOpen && (
                  <motion.div key="pop" ref={menuPopRef} className={`asx-pop is-menu-list lg-glass is-menu${mobile ? '' : ' is-desk'}`} role="menu" aria-label={tr("จัดการแชต")} style={popAt} {...popMotion(reduce)}>
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); openConversation(null); }}><span>{tr("แชตใหม่")}</span><SquarePen size={16} /></button>
                    {currentId && currentId !== LINE_THREAD_ID && <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenuOpen(false); removeCurrent(); }}><span>{tr("ลบแชตนี้")}</span><Trash2 size={16} /></button>}
                    {currentId === LINE_THREAD_ID && lineInbox && inboxState === 'ready' && <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenuOpen(false); clearLineRoom(); }}><span>{tr("ล้างประวัติแชต LINE")}</span><Trash2 size={16} /></button>}
                    {deletable.length > 0 && <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenuOpen(false); removeConversations(deletable.map(conversation => conversation.id)); }}><span>{tr("ลบประวัติแชตทั้งหมด")}</span><Trash2 size={16} /></button>}
                    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenNotifications(); }}><span>{tr("ตั้งค่าการแจ้งเตือน")}</span><Bell size={16} /></button>
                    {previewTools && (
                      <>
                        <div className="asx-menu-sep" role="separator" />
                        <p className="asx-menu-label">{tr("ดูตัวอย่างสถานะ")}</p>
                        {PREVIEW_STATES.map(state => (
                          <button key={state.id} type="button" role="menuitemradio" aria-checked={preview === state.id} onClick={() => { setPreview(state.id); setMenuOpen(false); }}>
                            <span>{tr(state.label)}</span>{preview === state.id && <Check size={16} />}
                          </button>
                        ))}
                        <div className="asx-menu-sep" role="separator" />
                        <button type="button" role="menuitem" onClick={simulatePush}><span>{tr("จำลองแจ้งเตือนเข้า")}</span><BellRing size={16} /></button>
                        {onPreviewBirth && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onPreviewBirth(); }}><span>{tr("ดูตอนน้องเกิดอีกครั้ง")}</span><Sparkles size={16} /></button>}
                        {onPreviewGuide && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onPreviewGuide(); }}><span>{tr("ดูคู่มือเริ่มใช้ Pro อีกครั้ง")}</span><ListChecks size={16} /></button>}
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>, document.body)}
            </div>
          </div>
        </header>

        <div className="asx-push-wrap" aria-live="polite">
          <AnimatePresence>
            {push && (
              <motion.button key={push.id} type="button" className="asx-push lg-glass is-menu" onClick={() => openConversation(LINE_THREAD_ID)}
                initial={reduce ? false : { opacity: 0, y: -18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
                <span className="asx-push-icon" aria-hidden="true"><img src="/brand/logo01-v1/symbol-white.png" alt="" width={22} height={22} /></span>
                <span className="asx-push-text">
                  <span className="asx-push-head"><span className="asx-push-app">Krarok</span><span>{tr("ตอนนี้")}</span></span>
                  <span className="asx-push-body">{push.alt}</span>
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <SheetAskProvider value={sheetAsk.value}>
        <div ref={listRef} className="asx-scroll" onScroll={onScroll} role="log" aria-label={tr("บทสนทนากับเลขากระรอก")}>
          {welcome ? (
            <div className="asx-welcome">
              {/* The time of day and the person's habit, as the small window greets (owner, 2026-10-27), phones too. */}
              <h2>{tr(hello.title)}</h2>
              <p>{tr(hello.line)}</p>
              {!mobile && !blocked && briefing && briefing.items.length > 0 && <BriefingCard briefing={briefing} onOpen={go} />}
              {/* Computer and iPad: one iOS-style grouped list with a section title (owner, 2026-10-24); phones keep their tiles. */}
              {/* Owner's design (2026-11-26): the greeting in the middle on a soft glow, the four buttons down by the message box;
                  with no tokens left a red line says when they come back and the buttons stay, greyed. */}
              <h3 className="asx-prompts-head" aria-hidden="true">{tr("คำถามแนะนำ")}</h3>
              <div className="asx-prompts" role="group" aria-label={tr("คำถามแนะนำ")}>
                {SUGGESTIONS.map(({ label, ask, icon }) => {
                  const Icon = SUGGESTION_ICONS[icon];
                  return <button key={label} type="button" disabled={blocked} onClick={() => send(tr(ask), true)}><span className="asx-prompt-icon" aria-hidden="true"><Icon size={17} /></span><span className="asx-prompt-label">{tr(label)}</span><ChevronRight className="asx-prompt-go" size={17} aria-hidden="true" /></button>;
                })}
              </div>
            </div>
          ) : opening ? (
            <div className="asx-thread"><div className="asx-skeleton" role="status" aria-label={tr("กำลังโหลดบทสนทนา")}><i /><i /><i /><i /></div></div>
          ) : (
            <ol className="asx-thread">
              {current?.sample && <li className="asx-sample-banner">{tr("บทสนทนาตัวอย่าง · ข้อมูลทั้งหมดเป็นข้อมูลสมมติ")}</li>}
              {current?.fromLine && <li className="asx-day is-from-line" data-testid="from-line"><span>{tr("ต่อจากที่คุยใน LINE")}</span></li>}
              {messages.map((message, n) => [
                // LINE-style date chips between days.
                (n === 0 || dayKey(messages[n - 1].at) !== dayKey(message.at)) && <li key={`day-${message.id}`} className="asx-day"><span>{dayLabel(message.at)}</span></li>,
                message.from === 'me' ? (
                <li key={message.id} className="asx-msg is-me">
                  {/* As in LINE: อ่านแล้ว and the time sit beside the bubble, at its foot. */}
                  <div className="asx-me-row">
                    <span className="asx-meta is-side">{(message.id !== lastMine || readId === message.id) && <span>{tr("อ่านแล้ว")}</span>}<span>{time(message.at)}</span></span>
                    <div className="asx-me-stack">
                      <SentFiles files={messageFiles(message)} onView={setViewer} />
                      {!message.textAuto && <p className="asx-bubble">{message.text}</p>}
                    </div>
                  </div>
                </li>
              ) : message.cards?.length && !message.text && message.cards.every(card => card.kind === 'line') ? (
                <li key={message.id} className="asx-msg is-bot is-line">
                  <span className="asx-avatar" aria-hidden="true"><Mascot gear={mobile ? 'pro' : 'none'} mood="happy" animated={false} size={30} viewBox="12 8 76 76" /></span>
                  <div className="asx-line-row">
                    {message.cards.map((card, c) => <ChatCardView key={c} card={card} onConfirm={() => {}} onCancel={() => {}} onNavigate={go} onLineDue={lineDue} />)}
                    <span className="asx-meta is-side"><span>{message.note ?? tr("ตัวอย่าง")}</span><span>{time(message.at)}</span></span>
                  </div>
                </li>
              ) : inLine && !message.failed ? (
                <li key={message.id} className="asx-msg is-bot is-line">
                  <span className="asx-avatar" aria-hidden="true"><Mascot gear={mobile ? 'pro' : 'none'} mood="happy" animated={false} size={30} viewBox="12 8 76 76" /></span>
                  <div className="asx-line-row">
                    <div className="asx-bubble is-bot"><Markdown text={message.text} onNavigate={go} navigationContext={navigationContext} cards={message.cards} />{message.id === streamingId && <i className="asx-caret" aria-hidden="true" />}</div>
                    {message.id !== streamingId && <span className="asx-meta is-side"><span>{message.note ?? tr("ตัวอย่าง")}</span><span>{time(message.at)}</span></span>}
                  </div>
                </li>
              ) : message.failed ? (
                <li key={message.id} className="asx-msg is-bot">
                  <span className="asx-avatar" aria-hidden="true"><Mascot gear="pro" mood="worried" animated={false} size={30} viewBox="12 8 76 76" /></span>
                  <div className="asx-msg-body">
                    <div className="asx-error" role="alert">
                      <AlertCircle size={17} /><span>{tr("ส่งไม่สำเร็จ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง")}</span>
                      <button type="button" className="asx-pill-btn" onClick={() => retry(message)} disabled={busy}><RotateCcw size={14} />{tr("ลองอีกครั้ง")}</button>
                    </div>
                  </div>
                </li>
              ) : (
                <li key={message.id} className="asx-msg is-bot">
                  <span className="asx-avatar" aria-hidden="true"><Mascot gear={mobile ? 'pro' : 'none'} mood="happy" animated={false} size={30} viewBox="12 8 76 76" /></span>
                  <div className="asx-msg-body">
                    {message.work && <WorkDone work={message.work} />}
                    {(message.text || message.id === streamingId) && <Markdown text={message.text} onNavigate={message.local ? undefined : go} navigationContext={navigationContext} cards={message.cards} />}
                    {message.id === streamingId && <i className="asx-caret" aria-hidden="true" />}
                    <CardsView cards={message.cards} live={live} states={confirmStates} onConfirm={item => confirm(item)} renderCard={(card, c) => (
                      <ChatCardView key={c} live={live} card={card} confirmState={card.kind === 'confirm' ? confirmStates[card.id] : undefined} confirmedPath={card.kind === 'confirm' ? confirmedPaths[card.id] : undefined}
                        onConfirm={item => void confirm(item)} onCancel={item => { setConfirmStates(states => ({ ...states, [item.id]: 'cancelled' })); stopWaiting(); void transport.cancel?.(item); }} onNavigate={go} onLineDue={lineDue}
                        onAnswer={text => send(text)} answered={messages.slice(n + 1).some(later => later.from === 'me') || busy}
                        onAsk={text => send(text)}
                        onRevise={transport.revise ? (item, edits) => revise(item, edits) : undefined} />
                    )} />
                    {message.id !== streamingId && (
                      // No read-aloud button any more (owner, 2026-10-27: "เอาปุ่มที่กดฟังเสียงออก ที่มันเป็นโทรโข่ง").
                      <span className="asx-meta">{live || message.local ? time(message.at) : <>{time(message.at)} · {tr("คำตอบตัวอย่าง")}</>}</span>
                    )}
                  </div>
                </li>
              ),
              // A spreadsheet's check is เลขา's report, on its side of the chat (owner, 2026-11-04), right under the file.
              message.from === 'me' && messageFiles(message).some(file => file.check) && (
                <li key={`check-${message.id}`} className="asx-msg is-bot is-check">
                  <span className="asx-avatar" aria-hidden="true"><Mascot gear={mobile ? 'pro' : 'none'} mood="happy" animated={false} size={30} viewBox="12 8 76 76" /></span>
                  <div className="asx-msg-body"><FileChecks files={messageFiles(message)} /></div>
                </li>
              )])}
              {mode === 'thinking' && (
                <li className="asx-msg is-bot">
                  <span className="asx-avatar" aria-hidden="true"><Mascot gear="pro" mood="thinking" animated={false} size={30} viewBox="12 8 76 76" /></span>
                  {work.work?.heavy ? <WorkLive work={work.work} /> : <div className="asx-typing" role="img" aria-label={tr("เลขากระรอกกำลังคิด")}><i /><i /><i /></div>}
                </li>
              )}
            </ol>
          )}
        </div>
        </SheetAskProvider>

        {newBelow && !welcome && !undo && <button type="button" className="asx-newbelow lg-glass" onClick={toBottom}><ArrowDown size={15} />{tr("ข้อความใหม่")}</button>}
        <div className="asx-undo-wrap" aria-live="polite">
          <AnimatePresence>
            {undo && (
              <motion.div key="undo" className="asx-undo lg-glass is-menu" role="status"
                initial={reduce ? false : { opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
                <Trash2 size={15} aria-hidden="true" /><span>{undo.label}</span>
                <button type="button" className="asx-undo-btn" onClick={undoRemove}>{tr("เลิกทำ")}</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div ref={dockRef} className="asx-dock">
          {consentNeeded && accountId ? <AiConsentCard accountId={accountId} compact={floating || mobile} /> : <>
              {gate && upsell && (
                <div className="asx-upsell lg-glass is-menu" role="region" aria-label={tr("พิมพ์ถามเองได้เมื่อเป็นสมาชิก Pro")}>
                  <span className="asx-upsell-figure" aria-hidden="true"><Mascot gear="pro" mood="happy" animated={false} size={48} viewBox="12 8 76 76" /></span>
                  <div className="asx-upsell-body">
                    <b>{gate === 'trial' ? tr("ช่วงทดลองใช้ Pro สิ้นสุดแล้ว") : tr("พิมพ์ถามเองได้เมื่อเป็นสมาชิก Pro")}</b>
                    <p>{gate === 'trial' ? tr("สมัคร Pro เพื่อพิมพ์ถามเลขากระรอกต่อ ประวัติแชตยังอยู่ครบ ระหว่างนี้ลองกดคำถามตัวอย่างได้") : tr("อัปเกรดเป็น Pro เพื่อถามเรื่องงาน เอกสาร และเงินของคุณได้ทุกเรื่อง ระหว่างนี้ลองกดคำถามตัวอย่างได้ฟรี")}</p>
                    <div className="asx-upsell-try" role="group" aria-label={tr("ลองคำถามตัวอย่าง")}>
                      {SUGGESTIONS.map(({ label, ask }) => <button key={label} type="button" onClick={() => send(tr(ask), true)}>{tr(label)}</button>)}
                    </div>
                    <div className="asx-upsell-actions">
                      <button type="button" className="asx-pill-btn is-primary" onClick={onUpgrade}>{tr("ดูแพ็กเกจ Pro")}</button>
                      <button type="button" className="asx-pill-btn" onClick={() => setUpsell(false)}>{tr("ไว้ทีหลัง")}</button>
                    </div>
                  </div>
                </div>
              )}
              {gate && !upsell && (
                <p className="asx-notice is-try" role="status">
                  <Lock size={14} />
                  {gate === 'trial' ? tr("ช่วงทดลองใช้ Pro สิ้นสุดแล้ว · กดคำถามตัวอย่างได้ พิมพ์ถามเองต้องใช้ Pro") : tr("โหมดทดลอง · กดคำถามตัวอย่างได้ พิมพ์ถามเองต้องใช้ Pro")}
                  <button type="button" className="asx-link-btn" onClick={onUpgrade}>{tr("ดูแพ็กเกจ Pro")}</button>
                </p>
              )}
              {inLine && !busy && (
                <div className="asx-quick" role="group" aria-label={tr("ตอบกลับด่วน")}>
                  {LINE_QUICK_REPLIES.map(label => <button key={label} type="button" onClick={() => send(tr(label), true)}>{tr(label)}</button>)}
                </div>
              )}
              {(voice.error || fileProblem) && (
                <p className="asx-notice is-low" role="status">
                  <AlertCircle size={15} />
                  {fileProblem ? tr(FILE_PROBLEM_TEXT[fileProblem]) : voice.error}
                  <button type="button" className="asx-link-btn" onClick={() => { setFileProblem(null); voice.clearError(); }}>{tr("ปิด")}</button>
                </p>
              )}
              <UploadTray files={uploads} onView={setViewer} onRemove={index => setUploads(list => list.filter((_, at) => at !== index))} notice={fileNotice} />
              {draft.length > MAX_MESSAGE && <p className="asx-notice is-low" role="alert">{tr("ข้อความยาวเกิน 6,000 ตัวอักษร กรุณาย่อก่อนส่ง")}</p>}
              {voice.review && !voice.active && (
                <p className="asx-notice asx-voice-review" role="status"><Check size={14} />{tr("ถอดเสียงแล้ว ตรวจแก้ก่อนกดส่ง")}</p>
              )}
              {slipHint && live && !uploads.length && (
                <p className="asx-notice asx-slip-hint" role="status"><ImageIcon size={14} />{tr("กด + แล้วเลือกสลิปได้ครั้งละ {0} รูป เลขาอ่านและเตรียมบันทึกให้ทุกใบ", MAX_CHAT_FILES)}</p>
              )}
              <form data-guide-target="chat-composer" className={`asx-composer lg-glass is-menu${voice.active ? ' has-voice' : ''}${slipHint && !uploads.length ? ' has-slip-hint' : ''}`} onSubmit={event => { event.preventDefault(); send(draft); }} aria-disabled={(blocked && !pendingConfirmation) || undefined}>
                {voice.active ? (
                  <VoiceComposer phase={voice.phase} seconds={voice.seconds} levels={voice.levels} levelsAt={voice.levelsAt} reduce={Boolean(reduce)} onCancel={cancelVoice} onFinish={() => { void voice.finish(); }} />
                ) : <>
                {live ? (
                  <>
                    <input ref={fileRef} type="file" multiple accept={CHAT_FILE_ACCEPT} className="asx-sr" tabIndex={-1} aria-hidden="true"
                      onChange={event => { void pickFiles(event.target.files); event.target.value = ''; }} />
                    <button type="button" className="asx-icon-btn asx-attach-btn" onClick={() => { setSlipHint(false); fileRef.current?.click(); }} disabled={busy || blocked}
                      aria-label={tr("แนบไฟล์")} title={tr("แนบรูป, PDF, Excel, Word หรือไฟล์ข้อความ")}>{/* + on every screen (owner, 2026-12-03: the paperclip "ดูแก่") */}{mobile ? <Plus size={22} strokeWidth={2} /> : <Plus size={20} strokeWidth={2} />}</button>
                  </>
                ) : (
                  <button type="button" className="asx-icon-btn is-soon" aria-disabled="true" aria-label={tr("แนบไฟล์ · เร็ว ๆ นี้")} title={tr("แนบไฟล์ · เร็ว ๆ นี้")}>{/* + on every screen (owner, 2026-12-03: the paperclip "ดูแก่") */}{mobile ? <Plus size={22} strokeWidth={2} /> : <Plus size={20} strokeWidth={2} />}</button>
                )}
                <label htmlFor="asx-message" className="asx-sr">{tr("ข้อความถึงเลขากระรอก")}</label>
                <textarea id="asx-message" ref={inputRef} rows={1} value={draft} maxLength={MAX_MESSAGE} disabled={blocked && !pendingConfirmation}
                  placeholder={blocked && pendingConfirmation ? tr('พิมพ์ยืนยันหรือยกเลิกรายการ') : mobile && !blocked ? PHONE_HINTS[hintAt % PHONE_HINTS.length]() : tr("ถามเลขากระรอกได้เลย")}
                  onFocus={() => { if (mode === 'sleeping' || mode === 'greeting') setMode(draft ? 'listening' : 'awake'); }}
                  onChange={event => onDraft(event.target.value)}
                  onPaste={event => { const pasted = event.clipboardData?.files; if (pasted?.length && live && !busy && !blocked) { event.preventDefault(); void pickFiles(pasted); } }}
                  onKeyDown={event => { if (event.key === 'Escape' && upsell) { setUpsell(false); return; } if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !mobile) { event.preventDefault(); send(draft); } }} />
                {voice.supported ? (
                  <button type="button" className="asx-icon-btn asx-mic" onClick={toggleMic} disabled={busy || blocked}
                    aria-label={tr("พูดแทนการพิมพ์")} title={tr("อัดเสียงแล้วถอดเป็นข้อความ")}><Mic size={18} /></button>
                ) : (
                  <button type="button" className="asx-icon-btn is-soon" aria-disabled="true" aria-label={transport.transcribe ? tr("เบราว์เซอร์นี้ยังพูดแทนการพิมพ์ไม่ได้") : tr("ใช้เสียงได้เมื่อเชื่อมต่อเลขากระรอก")} title={transport.transcribe ? tr("เบราว์เซอร์นี้ยังพูดแทนการพิมพ์ไม่ได้") : tr("ใช้เสียงได้เมื่อเชื่อมต่อเลขากระรอก")}><Mic size={18} /></button>
                )}
                <button type="submit" className="asx-send" disabled={busy || waiting || (blocked && !confirmationCommand(draft, messages, confirmStates)) || draft.length > MAX_MESSAGE || (!draft.trim() && !uploads.length)} aria-label={tr("ส่งข้อความ")} title={tr("ส่งข้อความ")}><ArrowUp size={18} strokeWidth={2.4} /></button>
                </>}
              </form>
              <p className="asx-hint">{voice.active ? (voice.phase === 'transcribing' ? tr("ถอดข้อความเสร็จแล้วตรวจแก้ได้ก่อนส่ง") : tr("หยุดแล้วถอดข้อความ · สูงสุด 2 นาที")) : live ? (lapsed ? tr("Pro หมดอายุแล้ว ยังใช้เลขาได้จนครบสิทธิ์ที่เหลือ ต่ออายุเพื่อใช้ต่อทุกเดือน") : tr("เลขาตอบผิดได้บ้าง โปรดตรวจก่อนกดยืนยัน · คำตอบเป็นข้อมูลประกอบ ไม่ใช่คำปรึกษาทางภาษี บัญชี หรือกฎหมาย")) : waiting ? tr("กำลังเชื่อมต่อเลขากระรอก…") : tr("ตัวอย่างหน้าจอ · คำตอบเป็นข้อมูลตัวอย่าง ยังไม่ได้เชื่อมต่อเลขากระรอก")}</p>
              {lineGone && <p className="asx-hint" role="status" data-testid="line-continue-gone">{tr("ลิงก์จาก LINE หมดเวลาแล้ว พิมพ์บอกเลขาต่อได้เลย")}</p>}
              {!live && !waiting && liveNote && <p className="asx-hint is-admin" role="status">{tr("สำหรับแอดมิน: เลขา AI ยังไม่เปิดในบัญชีนี้ · {0}", liveNote)}</p>}
          </>}
        </div>
      </div>
    </section>
  );
}
