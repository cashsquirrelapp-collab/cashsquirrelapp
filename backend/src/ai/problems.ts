import { maskPersonalText } from '../../../shared/privacyMask.js';
import type { ProblemKind, ProblemRecord } from '../../../shared/assistantProblems.js';
import type { RoutingRecord } from './routingPolicy.js';
import type { KnowledgeSignal } from './signals.js';
import type { AssistantCard, ChatTurn } from './types.js';

// ปัญหาเลขา (owner, 2026-12-14; shared/assistantProblems.ts): each answer is read by rules after it is ready, and a message
// that went wrong keeps a short record on the routing record of its own usage row (written by the same call as always, so
// no extra request). Rules only, nothing paid. Words are masked (shared/privacyMask.ts) and cut short. It errs on the side
// of saying nothing: a clarifying question, a yes/no answer or a correct refusal by a plan's limit is not a problem.

const SAID_MAX = 200;
const REPLY_MAX = 240;
const BEFORE_MAX = 160;
/** The routing column holds at most 8000 characters as Postgres writes it (spaces after colons and commas); keep room. */
const ROUTING_ROOM = 7000;

const clean = (text: string) => text.replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim();
/** A short masked piece of what was said. */
export function snippet(text: string | undefined | null, max: number): string {
  const value = clean(maskPersonalText(clean(text ?? '')));
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

// เลขา's own words.
/** It says it did not understand, or asks for the message again ("หากยังไม่เข้าใจ ถามเพิ่มได้" is an offer, not one). */
const NOT_UNDERSTOOD = /(?:ขอโทษ|ขออภัย)[^\n]{0,12}?ไม่(?:ค่อย)?เข้าใจ|ไม่(?:ค่อย)?เข้าใจ(?:คำถาม|ข้อความ|ที่พิมพ์|ที่(?:คุณ)?บอก|ที่(?:คุณ)?ต้องการ|ความหมาย|ว่าหมายถึง|ว่าต้องการ)|(?:ผม|ดิฉัน|เลขา)(?:ยัง)?ไม่(?:ค่อย)?เข้าใจ|ยังไม่เข้าใจ(?:ครับ|ค่ะ)|ไม่แน่ใจว่าหมายถึง|หมายถึงอะไร|หมายความว่าอะไร|(?:ช่วย|รบกวน|ลอง)พิมพ์(?:มา)?ใหม่|พิมพ์ใหม่อีกครั้ง|ลองถามใหม่|ถามใหม่อีกครั้ง|อ่านไม่ออก|ฟังไม่ออก|ฟังไม่ชัด/;
/** It says it cannot do what was asked. */
const CANT = /ยังทำ(?:ให้)?ไม่ได้|ทำ(?:ให้)?ไม่ได้|ยังไม่รองรับ|ไม่รองรับ|ยังไม่สามารถ|ไม่สามารถ(?:ทำ|ช่วย|บันทึก|สร้าง|ลบ|แก้|ตั้ง|ส่ง|ออก|เปิด|อ่าน|ดู|เพิ่ม)|ยังไม่มี(?:ฟีเจอร์|เมนู|ระบบ)|ยังไม่เปิดให้ใช้|ไม่อยู่ในขอบเขต|นอกขอบเขต/;
/** It says something failed. */
const FAILED = /ไม่สำเร็จ|ล้มเหลว|ขัดข้อง|ระบบมีปัญหา|เกิดข้อผิดพลาด|ผิดพลาดชั่วคราว|ตอบไม่ทัน|ลองใหม่อีกครั้ง/;
/** It says a change was made ("บันทึกให้แล้ว", "ตั้งเตือนให้เรียบร้อย", "ลบเรียบร้อยแล้ว"). */
const DONE = /(?:บันทึก|จด|เพิ่ม|ตั้ง(?:การ)?(?:แจ้ง)?เตือน|ตั้งนัด|ลบ|แก้ไข|เปลี่ยน|ย้าย|สร้าง|ออกใบ|ทำใบ|ยกเลิก|อัปเดต)[^\n.!?]{0,40}?(?:ให้(?:แล้ว|เรียบร้อย)|เรียบร้อยแล้ว|เสร็จแล้ว)/;
/** It is waiting on the person: a card to confirm or check, a draft. */
const WAITING = /ยืนยัน|กดปุ่ม|กด\s|การ์ด|ตรวจ|ร่าง|เตรียม/;
/** It asks something back (a clarifying question is how it should work); "ถ้ามีอะไรให้ช่วย บอกได้เลย" does not. */
const ASKS = /[?？]|(?:ไหม|มั้ย|หรือเปล่า|รึเปล่า|หรือไม่|หรือยัง|ใช่ไหม|ยังไง|อย่างไร|เท่าไร|เท่าไหร่|อะไร|ไหน|เมื่อไร|เมื่อไหร่|กี่\S{0,6}|หรือ)(?:ครับ|คะ|ค่ะ|คับ|นะครับ|นะคะ|\s*$)/;

// The person's words.
const HOW_TO = /ยังไง|อย่างไร|ตรงไหน|ที่ไหน|อยู่ไหน|หาไม่เจอ|วิธี|\bhow\b|\bwhere\b/i;
/** A question about what is there ("บันทึกหรือยัง", "มีงานค้างไหม"); "บันทึกให้หน่อยได้ไหม" is still a request. */
const USER_QUESTION = /หรือยัง|รึยัง|แล้วหรือ|หรือเปล่า|รึเปล่า|(?:มี|ใช่)(?:ไหม|มั้ย)/;
/** A correction of the answer before; "ไม่ใช่" alone is a fair answer to a yes/no question, so it needs a plain answer before it. */
const WRONG_SOFT = /^(?:ไม่ใช่|ไม่ถูก)/;
const WRONG = /^(?:ผิด|มั่ว|ตอบผิด|ไม่ได้(?:บอก|สั่ง|ให้|ถาม|หมายถึง|ต้องการ|พูด)|บอกแล้ว|ก็บอกว่า|ก็บอกแล้ว|กูบอกว่า|เราบอกว่า|ผมบอกว่า|ฉันบอกว่า|ที่บอกคือ|ที่ถามคือ)|เข้าใจผิด|ไม่ใช่(?:แบบนี้|อันนี้|อย่างนี้|ที่สั่ง|ที่บอก|ที่ถาม)|ไม่ตรง(?:กับ)?ที่(?:สั่ง|บอก|ถาม)|ผิดแล้ว|ผิดอีกแล้ว|ทำไม(?:ยัง)?ไม่(?:บันทึก|ลบ|แก้|เพิ่ม|ตั้ง|ทำ|ขึ้น|ส่ง|ตอบ|เตือน|จด)|ไม่ได้ตามที่|ยังไม่(?:ได้)?(?:บันทึก|ลบ|แก้|เพิ่ม|ตั้งเตือน)(?:ให้)?(?:เลย|อีก|หรอ|เหรอ)/;
/** Frustration with เลขา or the app (not with a client: "ลูกค้าจ่ายช้า" is not here). */
const UNHAPPY = /งง(?:มาก|อ่ะ|อะ|ไปหมด|เลย|ว่ะ|วะ|จัง)|อะไรวะ|อะไรเนี่ย|อะไรของ|ไรวะ|ไรเนี่ย|ห่วย|โง่|ควาย|ไม่ได้เรื่อง|ไร้สาระ|เสียเวลา|เฮงซวย|รำคาญ|หงุดหงิด|เซ็ง|ตอบไม่ตรง|ไม่ตรงคำถาม|ไม่ตอบ(?:หรอ|เหรอ|อะไร|เลยหรอ)|ทำไมไม่ตอบ|ไม่ยอมตอบ|ตอบช้า|พูดไม่รู้เรื่อง|ฟังไม่รู้เรื่อง|ไม่รู้เรื่องเลย|ใช้ไม่ได้|ใช้งานไม่ได้|แอปพัง|ระบบพัง|พังอีก|บั๊ก|\bbug\b|\berror\b|เออเร่อ|[?？]{3,}/i;

/** Asking to change something: a new record, a payment, an edit, a deletion or a document. */
const USER_ACTION = /บันทึก|จด|เพิ่ม|ตั้ง|เตือน|นัด|ลบ|แก้|เปลี่ยน|ย้าย|สร้าง|ออกใบ|ทำใบ|ยกเลิก/;
const ACTION_INTENTS = new Set(['create', 'payment', 'update', 'delete', 'document']);
/** Cards that mean something was prepared, done or offered: a plan's limit and a page to open count, a chart does not. */
const DOING_CARDS = new Set(['confirm', 'questions', 'document', 'client_link', 'payment_qr', 'attach', 'message_draft', 'vault_delete', 'upgrade', 'navigation', 'official_link', 'rename']);

const ORDER: ProblemKind[] = ['stuck', 'cut_off', 'claimed', 'failed', 'no_card', 'not_understood', 'cant', 'wrong', 'unhappy'];

/** The cards in a few words: "รอยืนยัน 2 · บันทึกแล้ว 1 · คำถาม". */
export function cardsLine(cards: AssistantCard[] = []): string {
  const confirms = cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
  const parts: string[] = [];
  const applied = confirms.filter(card => card.status === 'applied').length;
  const waiting = confirms.filter(card => !card.status || card.status === 'pending').length;
  const other = confirms.length - applied - waiting;
  if (waiting) parts.push(`รอยืนยัน ${waiting}`);
  if (applied) parts.push(`บันทึกแล้ว ${applied}`);
  if (other) parts.push(`ยกเลิกหรือหมดอายุ ${other}`);
  const kinds = [...new Set(cards.filter(card => card.kind !== 'confirm').map(card => card.kind))];
  return [...parts, ...kinds].join(' · ').slice(0, 120);
}

export interface ProblemInput {
  text: string;
  history?: ChatTurn[];
  files?: number;
  reply: { text: string; cards?: AssistantCard[] };
  routing?: (Pick<RoutingRecord, 'intent' | 'tier' | 'outcome' | 'tool_calls'> & Pick<Partial<RoutingRecord>, 'guard'>) | null;
  signals?: KnowledgeSignal[];
}

/** What went wrong with one answer, or null. Rules only; the main kind first, at most two more. */
export function detectProblem(input: ProblemInput): ProblemRecord | null {
  const said = clean(input.text);
  const answer = clean(input.reply.text);
  const cards = input.reply.cards ?? [];
  const routing = input.routing ?? null;
  const direct = routing?.tier === 'direct' || routing?.outcome === 'direct';
  const memory = routing?.intent === 'memory' || (routing?.tool_calls ?? []).some(name => name === 'remember' || name === 'forget_memory');
  const found = new Set<ProblemKind>();

  const applied = cards.some(card => card.kind === 'confirm' && card.status === 'applied') || cards.some(card => card.kind === 'document' || card.kind === 'client_link');
  const waitingCards = cards.some(card => card.kind === 'confirm' && (!card.status || card.status === 'pending'));
  const doing = cards.some(card => DOING_CARDS.has(card.kind));

  // The model's working text or a cut-off answer, held back by the gateway (routing.guard): the person got the plain
  // "could not finish" line, or only the whole lines of a longer answer.
  if (routing?.guard?.some(hit => hit === 'working' || hit === 'cut')) found.add('cut_off');
  // Asked for a change (not how to make one): "บันทึกไว้เรียบร้อยแล้ว" is a fair answer to "บันทึกหรือยัง".
  const wantsChange = Boolean(said) && !HOW_TO.test(said) && !USER_QUESTION.test(said) && (ACTION_INTENTS.has(routing?.intent ?? '') || USER_ACTION.test(said));
  // Said it was done, and nothing was: no saved card and nothing waiting that the words point to.
  if (!direct && !memory && wantsChange && DONE.test(answer) && !applied && !(waitingCards && WAITING.test(answer))) found.add('claimed');
  if (FAILED.test(answer)) found.add('failed');
  // Asked to change something and got neither a card nor a question back.
  if (!direct && routing && ACTION_INTENTS.has(routing.intent) && wantsChange && !doing && routing.outcome !== 'questions'
    && !ASKS.test(answer.slice(-120)) && !found.has('claimed') && !found.has('failed')) found.add('no_card');
  if (NOT_UNDERSTOOD.test(answer)) found.add('not_understood');
  if (CANT.test(answer) || (input.signals ?? []).some(signal => signal.kind === 'not_available')) {
    // A plan's limit is a fair answer, not เลขา failing.
    if (!cards.some(card => card.kind === 'upgrade')) found.add('cant');
  }

  // The person's reaction to the answer before.
  const history = input.history ?? [];
  const lastBot = [...history].reverse().find(turn => turn.role === 'assistant');
  const lastUser = [...history].reverse().find(turn => turn.role === 'user');
  const afterAnswer = Boolean(lastBot) && history.lastIndexOf(lastBot!) > (lastUser ? history.lastIndexOf(lastUser) : -1);
  if (afterAnswer && said) {
    const askedBack = ASKS.test(clean(lastBot!.text).slice(-120));
    if (WRONG.test(said) || (!askedBack && WRONG_SOFT.test(said))) found.add('wrong');
  }
  if (said && UNHAPPY.test(said)) found.add('unhappy');
  if (!found.size) return null;

  const kinds = ORDER.filter(kind => found.has(kind));
  const reacting = (kinds.includes('wrong') || kinds.includes('unhappy')) && afterAnswer;
  return {
    kind: kinds[0],
    ...(kinds.length > 1 ? { also: kinds.slice(1, 3) } : {}),
    said: snippet(said, SAID_MAX),
    reply: snippet(answer, REPLY_MAX),
    ...(reacting ? { before: { said: snippet(lastUser?.text, BEFORE_MAX), reply: snippet(lastBot?.text, BEFORE_MAX) } } : {}),
    ...(cards.length ? { cards: cardsLine(cards) } : {}),
    ...(input.files ? { files: input.files } : {}),
  };
}

/** No answer: the request broke (provider, time, our own error). */
export function stuckProblem(text: string, files: number, code: string | undefined): ProblemRecord {
  return { kind: 'stuck', said: snippet(text, SAID_MAX), ...(files ? { files } : {}), code: (code || 'error').replace(/[^a-z0-9_:.-]/gi, '').slice(0, 40) || 'error' };
}

/** The routing record with the problem on it, kept inside the column's size: the words shrink before the record would. */
export function withProblem<T extends object>(routing: T, problem: ProblemRecord | null): T & { problem?: ProblemRecord } {
  if (!problem) return routing;
  const size = (value: ProblemRecord) => JSON.stringify({ ...routing, problem: value }).length;
  let fitted: ProblemRecord = problem;
  if (size(fitted) > ROUTING_ROOM) { const { before: _before, ...rest } = fitted; fitted = rest; }
  if (size(fitted) > ROUTING_ROOM) fitted = { ...fitted, said: snippet(fitted.said, 80), reply: snippet(fitted.reply, 80) };
  if (size(fitted) > ROUTING_ROOM) fitted = { kind: fitted.kind, ...(fitted.also ? { also: fitted.also } : {}), said: '', ...(fitted.code ? { code: fitted.code } : {}) };
  if (size(fitted) > ROUTING_ROOM) return routing;
  return { ...routing, problem: fitted };
}
