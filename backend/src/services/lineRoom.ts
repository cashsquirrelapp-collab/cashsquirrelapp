import { AsyncLocalStorage } from 'node:async_hooks';
import type { LineMessage } from './line.js';
import type { AssistantCard } from '../ai/types.js';
import type { StoredCard, StoredTurn } from '../ai/conversations.js';
import type { LineCardData, LineCategory, LineRow } from '../../../shared/lineInbox.js';

// The LINE room in the app (owner, 2026-12-15, after seeing another LINE assistant keep LINE and its app chat as one room:
// "แบบ Boba ทั้งหมด"). Every message someone sends Krarok in LINE and every answer it gets is kept in the account's LINE
// room (the app's pinned LINE chat, conversations.ts inboxConversationId), so the conversation can be read and carried on
// in the app. เลขา's own answers are kept as the app's chat keeps them, cards and all, so a card made in LINE can be
// confirmed in the app; anything else LINE was sent (a saved slip, a document's card, a QR) is kept as a LINE card of
// what it said. Pictures are kept by name only, as in the app's chats.
//
// The notes are gathered while one LINE event is answered (the webhook runs each event inside withLineRoom), so nothing has
// to be passed down every path that may answer it.

/** What one LINE event was answered with, gathered while it is answered. */
export interface RoomNote {
  /** The account the LINE chat is linked to, once a lookup has found it. */
  userId?: string;
  /** Every message sent back, in order. */
  sent: LineMessage[];
  /** เลขา's answers behind some of the sent messages, as the app's chat shows them. */
  answers: { messages: LineMessage[]; text: string; cards: AssistantCard[] }[];
}

const notes = new AsyncLocalStorage<RoomNote>();

/** Runs one LINE event's work with its note. */
export function withLineRoom<T>(run: (note: RoomNote) => Promise<T>): Promise<T> {
  const note: RoomNote = { sent: [], answers: [] };
  return notes.run(note, () => run(note));
}

/** The account a lookup found for this LINE chat (the first one counts). */
export function noteRoomUser(userId: string): void {
  const note = notes.getStore();
  if (note && !note.userId) note.userId = userId;
}

/** เลขา answered with these LINE messages: the app's room shows the answer itself instead of them. */
export function noteRoomAnswer(userId: string, messages: LineMessage[], answer: { text: string; cards: AssistantCard[] }): void {
  const note = notes.getStore();
  if (!note) return;
  noteRoomUser(userId);
  note.answers.push({ messages: [...messages], text: answer.text, cards: answer.cards });
}

/** Messages sent back for this event. */
export function noteRoomSent(messages: LineMessage[]): void {
  notes.getStore()?.sent.push(...messages);
}

// ---------- what is kept ----------

export interface RoomEvent { type?: string; message?: { type?: string; text?: string; fileName?: string } }

const MAX_TEXT = 4000;
/** A button's message ends with the id of what it acts on ("ยืนยันรายการเลขา p_…"): the room shows the words. */
const COMMAND_ID = /\s+(?:p_[\w-]{6,}|g[0-9a-f]{12,}|[0-9a-f]{16,})\s*$/i;

/** The person's side of the exchange: what they typed, or the file they sent (by name). Null for anything else. */
export function roomUserTurn(event: RoomEvent): StoredTurn | null {
  if (event.type !== 'message' || !event.message) return null;
  const { type } = event.message;
  if (type === 'text') {
    const text = String(event.message.text ?? '').replace(COMMAND_ID, '').trim();
    return text ? { role: 'user', text: text.slice(0, MAX_TEXT) } : null;
  }
  if (type === 'image') return { role: 'user', text: '', attachment: { name: 'รูปจาก LINE', kind: 'image' } };
  if (type === 'file') {
    const name = String(event.message.fileName || 'ไฟล์จาก LINE').slice(0, 120);
    return { role: 'user', text: '', attachment: { name, kind: /\.pdf$/i.test(name) ? 'pdf' : 'text' } };
  }
  return null;
}

type FlexNode = { type?: unknown; layout?: unknown; text?: unknown; contents?: unknown; [part: string]: unknown };
const textOf = (node: FlexNode): string => {
  if (typeof node.text === 'string' && node.text.trim()) return node.text.trim();
  return Array.isArray(node.contents) ? node.contents.map(span => (span && typeof (span as FlexNode).text === 'string' ? (span as FlexNode).text as string : '')).join('').trim() : '';
};
const MAX_ROWS = 6;

/** "label  value" lines of a card: a row of two or more words side by side. */
function rowsOf(node: unknown, rows: LineRow[]): void {
  if (!node || typeof node !== 'object' || rows.length >= MAX_ROWS) return;
  const flex = node as FlexNode;
  if (flex.type === 'bubble') {
    for (const part of ['header', 'body', 'footer']) rowsOf(flex[part], rows);
    return;
  }
  if (flex.type !== 'box' || !Array.isArray(flex.contents)) return;
  const words = flex.contents.filter((child): child is FlexNode => Boolean(child) && (child as FlexNode).type === 'text').map(textOf).filter(Boolean);
  if ((flex.layout === 'horizontal' || flex.layout === 'baseline') && words.length >= 2) {
    const label = words[0].slice(0, 40);
    if (!rows.some(row => row.label === label)) rows.push({ label, value: words[words.length - 1].slice(0, 60) });
    return;
  }
  for (const child of flex.contents) rowsOf(child, rows);
}

/** The band a kept card gets, from what it says. */
function categoryOf(alt: string): LineCategory {
  if (/รับเงิน|ได้รับ|โอนเข้า|เงินเข้า/.test(alt)) return 'received';
  if (/สรุป|รายงาน|ภาพรวม/.test(alt)) return 'report';
  if (/เตือน|นัด|ครบกำหนด|เกินกำหนด/.test(alt)) return 'reminder';
  return 'working';
}

/** A LINE card as the app's room keeps it: what LINE showed in the chat list (its altText) and its label/value lines. */
export function flexRoomCard(message: Extract<LineMessage, { type: 'flex' }>): StoredCard {
  const alt = String(message.altText || 'การ์ดจาก LINE').slice(0, 160);
  const contents = message.contents as FlexNode | undefined;
  const bubbles = contents?.type === 'carousel' && Array.isArray(contents.contents) ? contents.contents.slice(0, 3) : [contents];
  const rows: LineRow[] = [];
  for (const bubble of bubbles) rowsOf(bubble, rows);
  const card: LineCardData = { category: categoryOf(alt), title: alt, blocks: rows.length ? [{ kind: 'rows', rows }] : [], alt };
  return { kind: 'line', card };
}

/**
 * เลขา's side of the exchange: each answer of เลขา's once, as the app's chat keeps it, and every other message as LINE
 * showed it (words, a card, a picture by name).
 */
/** The message as sent, without the quick-reply buttons LINE adds to the last one (lineAssistant.ts copies it to add them). */
const bare = (message: LineMessage): string => { const { quickReply: _buttons, ...rest } = message as LineMessage & { quickReply?: unknown }; return JSON.stringify(rest); };
const sameMessage = (sent: LineMessage, answered: LineMessage) => sent === answered || bare(sent) === bare(answered);

export function roomAnswerTurns(note: Pick<RoomNote, 'sent' | 'answers'>): StoredTurn[] {
  const turns: StoredTurn[] = [];
  const shown = new Set<RoomNote['answers'][number]>();
  for (const message of note.sent) {
    const answer = note.answers.find(item => item.messages.some(answered => sameMessage(message, answered)));
    if (answer) {
      if (shown.has(answer)) continue;
      shown.add(answer);
      if (answer.text.trim() || answer.cards.length) turns.push({ role: 'assistant', text: answer.text.slice(0, MAX_TEXT), ...(answer.cards.length ? { cards: answer.cards } : {}) });
      continue;
    }
    if (message.type === 'text') {
      if (message.text.trim()) turns.push({ role: 'assistant', text: message.text.slice(0, MAX_TEXT) });
    } else if (message.type === 'flex') {
      turns.push({ role: 'assistant', text: '', cards: [flexRoomCard(message)] });
    } else if (message.type === 'image') {
      turns.push({ role: 'assistant', text: 'ส่งรูปภาพใน LINE (เปิดดูรูปได้ในแชต LINE)' });
    }
  }
  return turns;
}

/** The exchange to keep for one LINE event, or nothing when no answer was sent. */
export function roomExchange(event: RoomEvent, note: Pick<RoomNote, 'sent' | 'answers'>): StoredTurn[] {
  const answers = roomAnswerTurns(note);
  if (!answers.length) return [];
  const said = roomUserTurn(event);
  return said ? [said, ...answers] : answers;
}
