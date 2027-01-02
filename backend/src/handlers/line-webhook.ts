import { feedbackStep, feedbackWaiting } from '../../../shared/lineFeedback.js';
import { noteRoomSent, roomExchange, withLineRoom, type RoomNote } from '../services/lineRoom.js';
import { closedInLine, inNoticeWeek, salesNotice } from '../services/lineSales.js';
import { appendRoomTurns } from '../ai/conversations.js';
import { stagingLineAllowed } from '../security/staging.js';
import { readRawBody } from '../http/guard.js';
import { rateLimit, challengeHash } from '../security/rateLimit.js';
import type { VercelRequest, VercelResponse } from '../http/types.js';
import crypto from 'crypto';
import { supabaseAdmin } from '../config/supabase.js';
import { findUserByLineId, getQuickReply, handleAssistantMessage, isProUser, prefetchLinkedContext } from '../services/lineAssistant.js';
import { runAfterReply, withAfterReply } from '../services/afterReply.js';
import { buildConnectFirst, buildLineHello, buildLineWelcome } from '../services/lineLinkCards.js';
import { LINE_READY_TEXT } from '../services/lineTry.js';
import { addHelloPictures, arriveInLine, beginWords, followMessages, isEmptyLineAccount, noticeShown, releaseLine } from '../services/lineArrival.js';
import { lineSignupOn } from '../services/lineFirst.js';
import { linkedLineAccount } from '../services/lineSession.js';
import { TRY_POSTBACK, parseTry, type UseType } from '../services/lineTry.js';
import type { LineMessage } from '../services/line.js';
import { toneLineMessages } from '../services/lineTone.js';
import { decodeLineDraftAction } from '../services/lineDraftReview.js';
import { QUESTION_DATE_DATA } from '../services/lineJobQuestions.js';
import { decodeLineDocumentAction } from '../services/lineDocumentDraft.js';
import { callStop, callsSoFar, countCalls } from '../security/callCount.js';
import { decodeVaultAction, handleLineFileMessage, handleLineVaultAction } from '../services/lineVaultChat.js';
import { forgetLineMenu, lineMenuDeps, syncLineMenuFor } from '../services/lineRichMenus.js';
import { decodeDueAction } from '../services/lineDuePayments.js';
import { decodeDeliverAction } from '../services/lineDeliveryActions.js';
import { decodePieceAction } from '../services/linePieceActions.js';
import { decodeWht50Action } from '../services/lineWht50Reminders.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const LINE_REPLY_URL = 'https://api.line.me/v2/bot/message/reply';
const LINE_LOADING_URL = 'https://api.line.me/v2/bot/chat/loading/start';

/**
 * LINE's own typing dots in the chat while เลขา works (owner, 2026-10-28: "อยากให้มีสัญลักษณ์แบบ 3 จุดเหมือนกำลังพิมพ์"):
 * shown for up to 30 s, and gone the moment the answer arrives. Best effort: a failure never stops the answer.
 */
export async function showTyping(accessToken: string, chatId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    const res = await fetchImpl(LINE_LOADING_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({ chatId, loadingSeconds: 30 }),
    });
    if (!res.ok) console.warn('line-webhook: typing dots not shown', { status: res.status });
  } catch {
    console.warn('line-webhook: typing dots not shown');
  }
}


export interface LineEvent {
  type: string;
  webhookEventId?: string;
  replyToken?: string;
  source?: { type: string; userId?: string };
  message?: { type: string; text?: string; id?: string; fileName?: string; fileSize?: number; quoteToken?: string; imageSet?: { id?: string; index?: number; total?: number } };
  postback?: { data?: string; params?: { date?: string; datetime?: string } };
}

/**
 * ใช้งานเลย on the welcome card (services/lineArrival.ts) sends on the words the person wrote before the terms were shown:
 * the tap becomes that message, so everything after reads and keeps their own words. True when it was that button.
 */
export function openBegin(event: LineEvent): boolean {
  const words = event.type === 'postback' ? beginWords(event.postback?.data) : null;
  if (words === null) return false;
  event.type = 'message';
  event.message = { type: 'text', text: words };
  delete event.postback;
  return true;
}

export function lineEventCommand(event: LineEvent): string | null {
  if (event.source?.type !== 'user' || !event.source.userId) return null;
  if (event.type === 'postback') {
    const data = event.postback?.data || '';
    // Payment buttons in the 08:00 reminder pass through as-is; the assistant records them.
    if (decodeVaultAction(data) || decodeDueAction(data) || decodeDeliverAction(data) || decodeWht50Action(data) || decodePieceAction(data)) return data;
    // เปิดใน Google Sheets / Docs / Slides under the answer to a file (services/lineSheetConvert.ts).
    if (/^(sheet:convert:|google:open:[sdp]:)\d{1,40}:[A-Za-z0-9_-]{0,240}$/.test(data)) return data;
    // เลือกวันที่ under a question about the record being written (services/lineJobQuestions.ts): the day picked, as typed.
    if (data === QUESTION_DATE_DATA) {
      const day = event.postback?.params?.date;
      return day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `วันที่ ${day}` : null;
    }
    // แก้ไขเวลา on เลขา's reminder card (ai/lineAppointmentCard.ts): the day and time picked in LINE's own picker.
    const appointment = /^apt:time:(apt-[a-z0-9]{4,40})$/.exec(data);
    const jobReminder = /^jrem:time:([A-Za-z0-9_-]{1,80})$/.exec(data);
    if (appointment || jobReminder) {
      const moment = event.postback?.params?.datetime;
      if (!moment || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(moment)) return null;
      return appointment ? `เปลี่ยนเวลานัดเลขา ${appointment[1]} ${moment}` : `เปลี่ยนเวลาเตือนงานเลขา ${jobReminder![1]} ${moment}`;
    }
    // ใช้แบบไหน on a greeting card sent before 2026-11-15 (services/lineTry.ts): answered with the connect-first card.
    if (TRY_POSTBACK.test(data)) return data;
    // A welcome question answered later in the chat, or ไว้ก่อน on the sheet offer (services/lineNudges.ts).
    if (/^(ask:(use|work|occupation|goal|records):[a-z_]{2,24}|nudge:sheet:later)$/.test(data)) return data;
    // แบ่งเข้าเป้าหมาย / ไม่ต้อง on Pro's month-end report (services/lineMonthEnd.ts).
    if (/^monthgoal:(split|skip):\d{4}-\d{2}$/.test(data)) return data;
    // ย้ายจาก Excel / Google Sheets / ไม่มี on the start-steps card (services/lineStartSteps.ts).
    if (/^start:old:(excel|sheets|none)$/.test(data)) return data;
    // ไม่ต้องทักนะ / ทักได้นะ (services/lineReengage.ts) and เสนอฟีเจอร์ / ยกเลิก (services/lineFeedback.ts). Without this
    // line LINE's tap reached nobody: the stop under เลขาทักก่อน and the broadcasts did nothing (found 2026-12-11).
    if (/^(reengage:(off|on)|feedback:(ask|cancel))$/.test(data)) return data;
    // ยืนยัน / ยกเลิก on a เลขากระรอก confirmation card.
    const ai = /^ai:(confirm|cancel):(p_[0-9a-f-]{36})$/.exec(data);
    if (ai) return `${ai[1] === 'confirm' ? 'ยืนยัน' : 'ยกเลิก'}รายการเลขา ${ai[2]}`;
    // บันทึกทั้งหมด / ดูทีละใบ / ยกเลิกทั้งหมด on the one card for several pictures.
    const group = /^ai:(confirmall|cancelall|showall):(g[A-Za-z0-9]{6,40})$/.exec(data);
    if (group) return `${group[1] === 'confirmall' ? 'บันทึก' : group[1] === 'cancelall' ? 'ยกเลิก' : 'ดู'}ทั้งหมดเลขา ${group[2]}`;
    // ลบ N ไฟล์ / ไม่ลบ on เลขา's ลบไฟล์ card (lineFormat.ts vaultDeleteMessage).
    const vault = /^ai:(vaultdel|vaultkeep):(g[A-Za-z0-9]{6,40})$/.exec(data);
    if (vault) return `${vault[1] === 'vaultdel' ? 'ลบ' : 'เก็บ'}ไฟล์เลขา ${vault[2]}`;
    // 🗑 / ลบทั้งหมด on the card of pasted records, then ลบ / ไม่ลบ on the card that asks (ai/lineEntryDelete.ts).
    const del = /^ai:(del|delyes|delno):(g[A-Za-z0-9]{6,40}):(\d{1,2}|all)$/.exec(data);
    if (del) return `${del[1] === 'del' ? 'ลบ' : del[1] === 'delyes' ? 'ยืนยันลบ' : 'ไม่ลบ'}รายการเลขา ${del[2]} ${del[3]}`;
    // ยืนยันรายรับ / รายจ่าย / งาน on the cards of a paste of many records (ai/lineEntries.ts).
    const kind = /^ai:confirmkind:(g[A-Za-z0-9]{6,40}):(income|expense|job)$/.exec(data);
    if (kind) return `บันทึกกลุ่มเลขา ${kind[2]} ${kind[1]}`;
    // สร้างเอกสาร / ยกเลิก on a quotation or invoice draft card (lineDocumentDraft.ts).
    return decodeLineDocumentAction(data) ?? decodeLineDraftAction(data);
  }
  if (event.type !== 'message') return null;
  if (event.message?.type === 'text') return (event.message.text || '').slice(0, 5000);
  if (event.message?.type === 'image' || event.message?.type === 'file') return 'ส่งเอกสาร';
  return null;
}

/** Messages one LINE chat may send a minute: 30 receipts sent together, and a few words around them. */
export const LINE_MESSAGES_A_MINUTE = 45;
export const ANSWER_FAILED_TEXT = 'ขออภัยครับ เลขาตอบข้อความนี้ไม่สำเร็จ กรุณาส่งใหม่อีกครั้งนะครับ';

/**
 * The one line sent when a message that was ours failed before anything went back: by reply, or, when the reply is
 * refused (its token used up or expired), as a push. Never throws.
 */
export async function answerFailed(accessToken: string, replyToken: string, lineUserId: string,
  deps: { reply?: typeof reply; push?: (lineUserId: string, text: string) => Promise<boolean> } = {}): Promise<'reply' | 'push' | 'none'> {
  const text: LineMessage = { type: 'text', text: ANSWER_FAILED_TEXT };
  try { await (deps.reply ?? reply)(accessToken, replyToken, [text]); return 'reply'; }
  catch { /* pushed instead */ }
  try {
    const push = deps.push ?? (async (id: string, words: string) => (await import('../services/line.js')).sendLineMessage(id, words));
    if (await push(lineUserId, ANSWER_FAILED_TEXT)) return 'push';
  } catch { /* nothing more can be sent */ }
  console.error('line-webhook: the failure line could not be sent either');
  return 'none';
}

async function reply(accessToken: string, replyToken: string, messages: LineMessage[]): Promise<void> {
  const res = await fetch(LINE_REPLY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      replyToken,
      messages: toneLineMessages(messages),
    }),
  });
  // LINE rejects an invalid payload (e.g. malformed Flex JSON) with a 4xx and a body explaining
  // why -- silently swallowing that (the previous behavior) means a bad message just never
  // arrives, with nothing in the logs to say why. Log it so that failure mode is visible.
  if (!res.ok) {
    console.error(`line-webhook: LINE reply API returned ${res.status}:`, await res.text());
    throw new Error(`LINE reply failed (${res.status})`);
  }
}

interface NotifSettingsRow {
  lineLinkCode?: string;
  lineLinkCodeExpiresAt?: string;
  [key: string]: unknown;
}

// Matches an incoming message's text against any account's pending link code (generated by
// api/line-link-code.ts from Settings) and links that account's lineUserId on a match --
// self-service, no manual "look up your ID and send it to support" step needed.
/** After the reply: the chat's LINE menu (admins keep แนบเอกสาร). Never fails or delays the answer itself. */
async function syncMenu(lineUserId: string): Promise<void> {
  const deps = lineMenuDeps();
  if (!deps) return;
  try { await syncLineMenuFor(lineUserId, deps); }
  catch (error) { console.error('line-menu: chat sync failed', { type: error instanceof Error ? error.message.slice(0, 80) : 'unknown' }); }
}

const LINK_CODE = /^[A-F0-9]{16}$/;
const CONNECT_SHEET = /^(เชื่อม\s*(ชีต|ชีท|google\s*sheets?|กูเกิ้?ลชีท|กูเกิ้?ลชีต)\s*(ของ(ฉัน|ผม|เรา|กู))?|connect\s*(my\s*)?(google\s*)?sheets?)$/i;

/**
 * What a link code means when this LINE chat is already linked: the same account (nothing to do), another account (the
 * old one has to let go first: moving the chat could strand an account made in LINE), or no live code at all. Null when
 * the chat is not linked, so the usual linking runs. The code is only looked at, never used up.
 */
export interface LinkCodeDeps {
  linkedTo(lineUserId: string): Promise<string | null>;
  codeOwner(code: string): Promise<string | null>;
  limit(lineUserId: string): Promise<void>;
  /** Lets the chat go from an account LINE made by itself that holds nothing yet; false when it holds something. */
  release?(lineUserId: string, userId: string): Promise<boolean>;
}
/** The chat is free now: the code links it as usual. */
export const LINK_NOW = 'link-now';
const linkCodeDeps: LinkCodeDeps = {
  async linkedTo(lineUserId) {
    const linked = await supabaseAdmin.from('cashflow_line_links').select('user_id').eq('line_user_id', lineUserId).maybeSingle();
    if (linked.error) throw linked.error;
    return (linked.data as { user_id?: string } | null)?.user_id ?? null;
  },
  async codeOwner(code) {
    const challenge = await supabaseAdmin.from('cashflow_challenges').select('user_id').eq('purpose', 'link')
      .eq('code_hash', challengeHash(code)).gt('expires_at', new Date().toISOString()).maybeSingle();
    if (challenge.error) throw challenge.error;
    return (challenge.data as { user_id?: string } | null)?.user_id ?? null;
  },
  limit: async lineUserId => { await rateLimit('line-claim', lineUserId, 5, 900); },
  async release(lineUserId, userId) {
    if (!(await isEmptyLineAccount(userId))) return false;
    await releaseLine(lineUserId, userId);
    return true;
  },
};

export async function linkCodeWhileLinked(lineUserId: string, messageText: string, deps: LinkCodeDeps = linkCodeDeps): Promise<string | null> {
  const current = await deps.linkedTo(lineUserId);
  if (!current) return null;
  await deps.limit(lineUserId);
  const owner = await deps.codeOwner(messageText.trim().toUpperCase());
  if (!owner) return 'ไม่พบรหัสนี้ หรือรหัสหมดอายุแล้วครับ รหัสใช้ได้ 5 นาที และต้องขอจากเว็บเดียวกับ LINE นี้ ขอรหัสใหม่ได้ที่ ตั้งค่า › เชื่อมต่อ LINE';
  if (owner === current) return 'LINE นี้เชื่อมกับบัญชีนี้อยู่แล้วครับ พิมพ์บอกเลขาได้เลย';
  // Since 2026-12-23 writing here makes an account by itself: someone with a web account who said hello first still links it.
  if (await deps.release?.(lineUserId, current)) return LINK_NOW;
  return 'LINE นี้เชื่อมกับอีกบัญชีหนึ่งอยู่ครับ ถ้าจะย้ายมาใช้บัญชีที่ขอรหัสนี้ ให้ยกเลิกการเชื่อมต่อในบัญชีเดิมก่อน (กดเมนูเปิดแอป › ตั้งค่า › เชื่อมต่อ LINE › ยกเลิกการเชื่อมต่อ) แล้วขอรหัสใหม่และส่งมาอีกครั้ง';
}

async function tryLinkAccount(userId: string, messageText: string): Promise<boolean> {
  const code = messageText.trim().toUpperCase();
  if (!LINK_CODE.test(code)) return false;
  await rateLimit('line-claim', userId, 5, 900);
  const result = await supabaseAdmin.rpc('cashflow_claim_line', { p_hash: challengeHash(code), p_line_user_id: userId });
  if (result.error) throw result.error;
  return !!result.data;
}

/** The account behind a chat, from either of the two reads that find it. */
const holderId = (value: unknown): string | null => (typeof value === 'string' ? value : (value as { user_id?: string } | null)?.user_id ?? null);

/** Claims a webhook event once: true for the first delivery, false for a repeat (LINE retries). */
async function claimOnce(key: string | undefined): Promise<boolean> {
  if (!key) throw new Error('LINE event is missing its ID');
  const claim = await supabaseAdmin.rpc('cashflow_claim_webhook', { p_key: key });
  if (claim.error) throw claim.error;
  if (claim.data === 'done') return false;
  if (claim.data !== 'claimed') throw new Error('LINE event is still processing');
  return true;
}
async function markDone(key: string): Promise<void> {
  const done = await supabaseAdmin.from('cashflow_webhook_events').update({ status: 'done' }).eq('key', key);
  if (done.error) throw done.error;
}

/** The connect-first card for this chat (lineLinkCards.ts), with a record typed before connecting kept for the sign-up. */
export function connectFirstFor(messageText: string | null): LineMessage[] {
  const text = (messageText ?? '').trim();
  const picked = TRY_POSTBACK.exec(text);
  return buildConnectFirst({ liffId: process.env.LIFF_ID, signup: lineSignupOn(), tried: picked || !text ? null : parseTry(text), use: picked ? picked[1] as UseType : null });
}

/**
 * A follow (someone added the OA): one welcome card with the big picture, the short terms and one button to the page that asks
 * their name (owner, 2026-12-24). The next thing the person sends is answered too, pressed or not (services/lineArrival.ts). With sign-up in LINE off, the tour and the
 * website's way in as before.
 */
async function answerFollow(event: LineEvent, accessToken: string): Promise<void> {
  const lineUserId = event.source?.userId;
  if (event.source?.type !== 'user' || !lineUserId || !event.replyToken || !stagingLineAllowed(lineUserId)) return;
  if (!(await claimOnce(event.webhookEventId))) return;
  const linked = await findUserByLineId(lineUserId);
  // Added again by an account whose LINE is closed (services/lineSales.ts): what LINE needs, instead of "พิมพ์บอกเลขาต่อได้เลย".
  const closed = linked ? await closedInLine(linked.user_id) : null;
  if (closed) {
    await reply(accessToken, event.replyToken, closed);
    forgetLineMenu(lineUserId);
    await syncMenu(lineUserId);
  } else if (lineSignupOn()) {
    await reply(accessToken, event.replyToken, followMessages(Boolean(linked)));
    // Kept only once the card is in the chat: it is what the person agrees to by writing.
    if (!linked) await noticeShown(lineUserId);
    // LINE drops a chat's own menu when it is blocked.
    forgetLineMenu(lineUserId);
    await syncMenu(lineUserId);
  } else if (!linked) {
    const { sheetsForNewcomers } = await import('../services/lineSheetCards.js');
    await reply(accessToken, event.replyToken, buildLineHello({ liffId: process.env.LIFF_ID, signup: lineSignupOn(), sheets: sheetsForNewcomers() }));
  } else {
    // A linked chat added again (owner, 2026-12-05: "เวลาแอดข้อความจะต้องขึ้นการ์ด"): its welcome card, and the members'
    // menu again, since LINE drops a chat's own menu when it is blocked.
    await reply(accessToken, event.replyToken, [await welcomeAfterLink(lineUserId)]);
    forgetLineMenu(lineUserId);
    await syncMenu(lineUserId);
  }
  await markDone(event.webhookEventId!);
}

/** A sticker, voice message, video or place (nothing เลขา reads): the welcome card, or one line once it was shown, for a chat
 * without an account; a linked chat gets no reply, as before. */
async function answerOtherMessage(event: LineEvent, accessToken: string): Promise<void> {
  const lineUserId = event.source?.userId;
  if (event.type !== 'message' || event.source?.type !== 'user' || !lineUserId || !event.replyToken || !stagingLineAllowed(lineUserId)) return;
  if (await findUserByLineId(lineUserId)) return;
  if (!(await claimOnce(event.webhookEventId))) return;
  await rateLimit('line-message', lineUserId, LINE_MESSAGES_A_MINUTE, 60);
  const answer = lineSignupOn() ? await arriveInLine(lineUserId, { words: null }) : connectFirstFor(null);
  if (answer?.length) await reply(accessToken, event.replyToken, answer);
  await markDone(event.webhookEventId!);
}

/** The card sent right after a LINE chat is linked: the Pro or the plain welcome for that account. */
export async function welcomeAfterLink(lineUserId: string, deps: { findUserByLineId: typeof findUserByLineId; isProUser: typeof isProUser; getQuickReply: typeof getQuickReply; startSteps?: (lineUserId: string) => Promise<LineMessage | null> } = { findUserByLineId, isProUser, getQuickReply }): Promise<LineMessage> {
  let pro = false;
  let sheets = false;
  try {
    const user = await deps.findUserByLineId(lineUserId);
    // A chat linked to an account whose LINE is closed is told what LINE needs (services/lineSales.ts).
    const closed = user ? await closedInLine(user.user_id) : null;
    if (closed) return closed.at(-1)!.type === 'flex' ? closed.at(-1)! : closed[0];
    // With the free monthly allowance on (services/lineFirst.ts), an account without Pro chats too: same welcome.
    // Every account chats with เลขา in LINE (owner, 2026-12-03): the same welcome for all.
    pro = !!user;
    const cards = await import('../services/lineSheetCards.js');
    sheets = !!user && (cards.sheetsForNewcomers() || await cards.sheetsOpenFor(user.user_id).catch(() => false));
  } catch {
    console.error('line-webhook: plan lookup for the welcome failed');
  }
  // A linked account gets the start-steps card (owner, 2026-12-04: it replaces the after-link card); the old welcome only
  // when the account or its steps cannot be read right now.
  if (pro) {
    const steps = await (deps.startSteps ?? (async (id: string) => (await import('../services/lineStartSteps.js')).startStepsFor(id)))(lineUserId).catch(() => null);
    if (steps) return steps;
  }
  return buildLineWelcome({ pro, sheets, quickReply: pro ? deps.getQuickReply() : undefined });
}

/** The calls one LINE message may have used and still keep its exchange in the app's LINE room: 44 on Workers Free
 *  (security/callCount.ts callLimit), so keeping it (up to 3 calls) stays inside the limit. */
export const ROOM_CALL_ROOM = 6;
export const roomCallLimit = () => callStop(ROOM_CALL_ROOM);

/**
 * The exchange kept in the account's LINE room in the app (owner, 2026-12-15, services/lineRoom.ts): after the answer,
 * never in its way. A chat not linked to an account keeps nothing; a message that used nearly all its calls is not kept.
 */
export async function keepInRoom(event: LineEvent, note: RoomNote, deps: { find?: typeof findUserByLineId; append?: typeof appendRoomTurns; calls?: () => number | null } = {}): Promise<void> {
  const lineUserId = event.source?.type === 'user' ? event.source.userId : undefined;
  if (!lineUserId || !note.sent.length) return;
  const turns = roomExchange(event, note);
  if (!turns.length) return;
  const used = (deps.calls ?? callsSoFar)();
  if (used !== null && used > roomCallLimit()) { console.warn('line-room: not kept, the message used its calls', { used }); return; }
  try {
    const userId = note.userId ?? (await (deps.find ?? findUserByLineId)(lineUserId))?.user_id;
    if (userId) await (deps.append ?? appendRoomTurns)(userId, turns);
  } catch { console.error('line-room: the exchange was not kept'); }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const channelSecret = process.env.LINE_CHANNEL_SECRET;
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!channelSecret || !accessToken) {
    res.status(500).json({ error: 'Missing LINE_CHANNEL_SECRET or LINE_CHANNEL_ACCESS_TOKEN' });
    return;
  }

  const rawBody = await readRawBody(req);
  const signature = req.headers['x-line-signature'];
  const expectedSignature = crypto.createHmac('sha256', channelSecret).update(rawBody).digest('base64');
  if (typeof signature !== 'string' || Buffer.byteLength(signature) !== Buffer.byteLength(expectedSignature) || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
    res.status(401).json({ error: 'Invalid signature' });
    return;
  }

  try {
    const body = JSON.parse(rawBody.toString('utf-8')) as { events?: LineEvent[] };
    const events = body.events || [];

    await Promise.all(
      // Each event's outside calls are counted and logged (security/callCount.ts): the server allows 50 for one message.
      events.map(event => countCalls(`line ${event.type}${event.message?.type ? `:${event.message.type}` : ''} of ${events.length}`, () => withLineRoom(async note => {
        // The last LINE visit, at most once a day, beside the answer: what เลขาทักก่อน reads (services/lineReengage.ts).
        const seen = event.source?.type === 'user' && (event.type === 'message' || event.type === 'postback')
          ? import('../services/lineReengage.js').then(module => module.stampLineSeen(event.source?.userId)).catch(() => undefined) : undefined;
        // One row per message, tap, follow or unfollow for the admin's LINE view (services/lineActivity.ts), beside the answer.
        const counted = import('../services/lineActivity.js').then(module => module.recordLineEvent(event)).catch(() => undefined);
        // Never read and left unanswered (owner, 2026-12-16: "ห้ามอ่านแล้วไม่ตอบต้องตอบได้"): once this message is ours, a
        // failure anywhere after still gets one line back (answerFailed).
        const answering = { claimed: false, sent: false };
        try {
        const agreed = openBegin(event);
        // A new friend: the welcome card, once per follow.
        if (event.type === 'follow') { await answerFollow(event, accessToken); return; }
        const messageText = lineEventCommand(event);
        if (messageText === null) { await answerOtherMessage(event, accessToken); return; }
        if (!event.replyToken) return;
        const lineUserId = event.source?.userId;
        if (event.source?.type !== 'user' || !lineUserId || !stagingLineAllowed(lineUserId)) return;

        if (!event.webhookEventId) throw new Error('LINE event is missing its ID');
        const vaultAction = event.type === 'postback' ? decodeVaultAction(event.postback?.data || '') : null;
        const vaultFile = event.type === 'message' && (event.message?.type === 'image' || event.message?.type === 'file')
          ? event.message : null;
        // Start the assistant's reads now (they only read) so they overlap the claim and rate-limit round
        // trips below instead of following them. A duplicate delivery just ignores the result.
        let linkedContext = vaultAction || vaultFile ? undefined : prefetchLinkedContext(lineUserId);
        const known = lineSignupOn() ? (linkedContext ? linkedContext.then(context => context.user) : Promise.allSettled([linkedLineAccount(lineUserId)]).then(([user]) => user)) : null;
        const claim = await supabaseAdmin.rpc('cashflow_claim_webhook', { p_key: event.webhookEventId });
        if (claim.error) throw claim.error;
        if (claim.data === 'done') return;
        if (claim.data !== 'claimed') throw new Error('LINE event is still processing');
        answering.claimed = true;
        // This message is ours to answer: the typing dots go up now, while the rest is read and worked out. Every reply
        // waits for them first, so they can never land after the answer and linger.
        const startedAt = Date.now();
        const typing = showTyping(accessToken, lineUserId);
        let firstAnswer = false;
        const send = async (messages: LineMessage[]) => { if (firstAnswer) await addHelloPictures(lineUserId, messages); await typing; await reply(accessToken, event.replyToken!, messages); answering.sent = true; noteRoomSent(messages); };
        const complete = async () => {
          const result = await supabaseAdmin.from('cashflow_webhook_events').update({ status: 'done' }).eq('key', event.webhookEventId!);
          if (result.error) throw result.error;
        };
        // Many at once (30 receipts sent together, owner 2026-12-16) stay inside it; past it, one line says to wait.
        try { await rateLimit('line-message', lineUserId, LINE_MESSAGES_A_MINUTE, 60); }
        catch (error) {
          if ((error as { status?: number }).status !== 429) throw error;
          await send([{ type: 'text', text: 'ส่งข้อความเข้ามาถี่เกินไปครับ รอสักครู่แล้วส่งใหม่อีกครั้งนะครับ' }]);
          await complete();
          return;
        }

        // A chat without an account (owner, 2026-12-23): the terms once, then the account is made and this very message is
        // answered below like any other. A 16-character code goes on to be linked instead.
        const holder = await known;
        if (agreed && holder?.status === 'fulfilled' && holder.value) { await send([{ type: 'text', text: LINE_READY_TEXT }]); await complete(); return; }
        if (holder?.status === 'fulfilled' && !holder.value && !(event.type === 'message' && LINK_CODE.test(messageText.trim().toUpperCase()))) {
          const answer = await arriveInLine(lineUserId, { words: event.type === 'message' && !vaultFile ? messageText : null, tap: event.type === 'postback',
            file: Boolean(vaultFile), set: vaultFile?.imageSet && Number(vaultFile.imageSet.total) > 1 ? vaultFile.imageSet.id ?? null : null, agreed });
          if (answer) { if (answer.length) await send(answer); await complete(); return; }
          firstAnswer = true;
          if (linkedContext) linkedContext = prefetchLinkedContext(lineUserId);
        }
        // LINE is Pro's (owner, 2027-01-02, services/lineSales.ts): an account made from 3 Jan 2570 whose week of Pro has ended reads
        // how to have it, whatever it sends, and nothing is read or saved. A link code and ไม่ต้องทัก still work. Accounts made
        // before keep LINE until 11 Jan 2570, and the yes is remembered (services/licence.ts), so their messages wait for nothing more.
        if (!firstAnswer && !(event.type === 'message' && !vaultFile && LINK_CODE.test(messageText.trim().toUpperCase())) && !/^reengage:(off|on)$/.test(messageText)) {
          const userId = holder ? (holder.status === 'fulfilled' ? holderId(holder.value) : null) : await linkedLineAccount(lineUserId).catch(() => null);
          const closed = userId ? await closedInLine(userId) : null;
          if (closed) { await send(closed); await complete(); await syncMenu(lineUserId); return; }
        }

        // Already-linked accounts go through the AI assistant (add job / query / report).
        // handleAssistantMessage returns null when this LINE user isn't linked to anything
        // yet, in which case we fall back to matching the message against a pending link code.
        if (vaultAction || vaultFile) {
          // A picture or PDF is kept, then read by เลขา into confirmation cards (lineVaultChat.ts handleLineFileMessage).
          // Several pictures sent at once come one event each, and each is answered on its own (owner, 2026-12-03: four or
          // five slips sent together got no answer at all). Read as one set, the last picture's event did every picture's
          // work and ran past the server's limit on calls for one message; one picture a message stays well inside it, and
          // each slip gets its own "บันทึกเรียบร้อย". handleLineImageSetPart (one card for the set) is kept for a later plan.
          // Since 2026-12-16 (owner: "ทำการ์ดสรุปใบเดียวตอนส่งใบเสร็จหลายใบด้วย") each picture is still read in its own run,
          // and the slips saved at once answer together: one card from the picture that completes the set (lineSlipSet.ts).
          // Many pictures at once said first that they were being saved (2026-12-17) until the owner, 2026-12-21, a screenshot of
          // that line: "กูไม่ได้ต้องการให้มึงตอบกลับ ... บันทึกขึ้นการ์ดมาแบบที่กูไม่ต้องรอนาน". The card alone answers.
          let messages: LineMessage[];
          const handling = Date.now();
          try {
            messages = vaultAction ? [await handleLineVaultAction(lineUserId, vaultAction)]
              : await handleLineFileMessage(lineUserId, vaultFile!, accessToken);
          } catch (error) {
            // Anything that breaks on the way (owner, 2026-12-04): say so and point to เลขา's chat, where the slip can be sent
            // again, five at a time, instead of leaving the picture without an answer.
            console.error('line-webhook: a file could not be handled', { type: error instanceof Error ? error.message.slice(0, 80) : 'unknown' });
            if (!vaultFile) throw error;
            messages = [(await import('../services/lineVaultChat.js')).slipFallbackCard('ระบบขัดข้องระหว่างบันทึกรูปนี้ครับ')];
          }
          const handled = Date.now();
          if (vaultFile?.imageSet) messages = await (await import('../services/lineSlipSet.js')).answerWithSet(lineUserId, vaultFile, messages);
          const gathered = Date.now();
          if (messages.length) {
            try { await send(messages); }
            catch (error) {
              // A set's card comes from its slowest picture, when that event's reply may have run out: pushed instead.
              if (!vaultFile?.imageSet) throw error;
              if ((await (await import('../services/line.js')).sendLineMessagesOutcome(lineUserId, messages.slice(0, 5))) === 'rejected') throw error;
              answering.sent = true;
            }
          }
          // How long a picture took and what it said, with no words from the chat: what to look at if many pictures feel slow
          // again (owner, 2026-12-21: "ช้ามาก").
          if (vaultFile) console.info('line-webhook: picture answered', { ms: Date.now() - startedAt, preMs: handling - startedAt, handlerMs: handled - handling, setMs: gathered - handled, set: Number(vaultFile.imageSet?.total) || 1, at: Number(vaultFile.imageSet?.index) || 1, sent: messages.length });
          await complete();
          // What may follow the answer (a saved slip's picture attached to its record): never before it.
          await (messages as { after?: () => Promise<void> }).after?.().catch(() => console.error('line-webhook: work after the answer failed'));
          return;
        }
        // เปิดใน Google Sheets / Docs / Slides (owner, 2026-11-13): the file sent earlier opens in Google in the person's Drive.
        if (event.type === 'postback' && /^(sheet:convert:|google:open:)/.test(messageText)) {
          const convert = await import('../services/lineSheetConvert.js');
          const tap = convert.decodeSheetConvert(messageText);
          if (tap) { await send(await convert.convertLineSheet(lineUserId, tap, accessToken)); await complete(); return; }
        }
        // A 16-character link code from a chat that is already linked (owner, 2026-11-13: the code went to เลขา, which
        // could only guess): say plainly what the code means here instead.
        if (event.type === 'message' && LINK_CODE.test(messageText.trim().toUpperCase())) {
          const answer = await linkCodeWhileLinked(lineUserId, messageText);
          if (answer === LINK_NOW) linkedContext = undefined;
          else if (answer) { await send([{ type: 'text', text: answer }]); await complete(); return; }
        }
        // "เชื่อมชีต" (owner, 2026-11-13): the card that connects the person's Google Sheet, where the feature is open to them.
        if (event.type === 'message' && CONNECT_SHEET.test(messageText.trim())) {
          const card = await (await import('../services/lineSheetCards.js')).connectSheetCardFor(lineUserId);
          if (card) { await send([card]); await complete(); return; }
        }
        // The start-steps card (owner, 2026-12-04): a step-2 answer, or "เริ่มใช้งาน" typed to see the card again.
        if ((event.type === 'postback' && /^start:old:/.test(messageText)) || (event.type === 'message' && /^(เริ่มใช้งาน|ขั้นเริ่มใช้งาน|เริ่มใช้งาน [34] ขั้น)$/.test(messageText.trim()))) {
          const steps = await import('../services/lineStartSteps.js');
          const answer = event.type === 'postback' ? await steps.handleStartTap(lineUserId, messageText) : await steps.startStepsFor(lineUserId).then(card => (card ? [card] : null));
          if (answer) { await send(answer); await complete(); return; }
        }
        // แบ่งเข้าเป้าหมาย / ไม่ต้อง on the month-end report: rules only, no AI.
        if (event.type === 'postback' && /^monthgoal:/.test(messageText)) {
          const answer = await (await import('../services/lineMonthEnd.js')).handleMonthGoalTap(lineUserId, messageText);
          if (answer) await send([answer]);
          await complete();
          return;
        }
        // ไม่ต้องทักนะ / ทักได้นะ under เลขาทักก่อน's message (owner, 2026-12-07).
        const stopAsking = event.type === 'message' && /^(?:ไม่ต้องทัก(?:มา)?(?:ก่อน)?(?:แล้ว)?|หยุดทัก(?:มา)?(?:ก่อน)?)(?:นะ|แล้ว)?(?:ครับ|คับ|ค่ะ|คะ|จ้า)?$/.test(messageText.trim().replace(/\s+/g, ''));
        if ((event.type === 'postback' && /^reengage:(off|on)$/.test(messageText)) || stopAsking) {
          const answer = await (await import('../services/lineReengage.js')).handleReengageTap(lineUserId, stopAsking ? 'reengage:off' : messageText);
          if (answer) { await send([answer]); await complete(); return; }
        }
        // เสนอฟีเจอร์ (owner, 2026-12-11: "อยากให้เพิ่มอะไรอีกสามารถบอกได้ ... ผ่านไลน์ ... แล้วก็ส่งมาให้กู"): the tap, the typed
        // words, or the message after the tap goes to the แจ้งปัญหา inbox and the admins' alert. Rules only, no model.
        if (linkedContext && (event.type === 'postback' ? /^feedback:/.test(messageText) : event.message?.type === 'text')) {
          const context = await linkedContext;
          const settings = context.user.status === 'fulfilled' ? context.user.value?.notif_settings as Record<string, unknown> | undefined : undefined;
          const step = feedbackStep({ postback: event.type === 'postback' ? messageText : null, text: event.type === 'message' ? messageText : null, waiting: feedbackWaiting(settings) });
          if (step) {
            const answer = await (await import('../services/lineFeedback.js')).answerLineFeedback(step, context);
            if (answer) { await send([answer]); await complete(); return; }
          }
        }
        // A tap on a welcome question or on ไว้ก่อน (owner, 2026-11-13: asked one at a time in the chat, never twice).
        if (event.type === 'postback' && /^(ask:|nudge:)/.test(messageText)) {
          const answer = await (await import('../services/lineNudges.js')).handleNudgeTap(lineUserId, messageText);
          if (answer) { await send([answer]); await complete(); return; }
        }
        // After a save, at most one thing a day: the next welcome question or the offer to use the person's own sheet.
        // Its reads start now, beside the save, so the answer is not slower.
        const nudges = /^(ยืนยันรายการเลขา p_|บันทึกทั้งหมดเลขา g)/.test(messageText.trim())
          ? import('../services/lineNudges.js').then(async module => ({ module, finish: await module.prepareNudge(lineUserId) })).catch(() => null)
          : null;
        // A record typed here is saved at once; its sheet row waits for the reply (services/afterReply.ts).
        const later: Parameters<typeof withAfterReply>[0] = [];
        const assistantReply = await withAfterReply(later, () => handleAssistantMessage(lineUserId, messageText, event.webhookEventId, undefined, linkedContext));
        if (assistantReply !== null) {
          // The first record ever (typed, a slip, a confirmed card): the start-steps card once, with step 3 ticked.
          const firstStepsRead = assistantReply.length > 0 && assistantReply.length < 5 && assistantReply.some(message => message.type === 'flex')
            ? import('../services/lineStartSteps.js').then(module => module.startStepsAfterFirst(lineUserId)).catch(() => null) : null;
          // The welcome question also follows the first record, beside the start-steps card, and money saved at once
          // (2026-12-12), which has no confirm tap (owner, 2026-12-15: almost nobody had been asked their kind of work,
          // because the question waited for a tap that saves no longer need). There it is the question alone, and only
          // while the message has calls to spare. Its reads go beside the start-steps card's instead of after them (owner,
          // 2026-12-22: "บันทึกงานมันแอบจะช้าในไลน์"); it is kept as asked only once there is room for it in the reply.
          const nudgeRead = assistantReply.length < 5 ? (async () => {
            const ready = nudges ? await nudges : null;
            const module = ready?.module ?? await import('../services/lineNudges.js').catch(() => null);
            if (ready && ready.module.savedByCommand(messageText, assistantReply)) return ready.finish;
            return !nudges && module?.savedAtOnce(assistantReply) && module.roomForQuestion()
              ? await module.prepareNudge(lineUserId, undefined, { questionsOnly: true }) : null;
          })().catch(() => null) : null;
          const [firstSteps, finishNudge] = await Promise.all([firstStepsRead, nudgeRead]);
          if (firstSteps) assistantReply.push(firstSteps);
          if (finishNudge && assistantReply.length < 5) {
            const nudge = await finishNudge().catch(() => null);
            if (nudge) assistantReply.push(nudge);
          }
          // The kind of work under any answer in the chat, from the second day (owner, 2026-12-23): no reads of its own.
          const asked = event.type === 'message' && linkedContext && nudgeRead && !firstSteps
            ? await Promise.all([linkedContext, import('../services/lineNudges.js')]).then(([context, module]) => (
              context.user.status === 'fulfilled' ? module.chatQuestion(context.user.value, assistantReply) : null)).catch(() => null) : null;
          if (asked) assistantReply.push(asked.message);
          // The week before the lock: what it will cost, once a person, under an answer (services/lineSales.ts). Never beside a question.
          if (assistantReply.length && assistantReply.length < 4 && !asked && inNoticeWeek(new Date()) && linkedContext && (callsSoFar() ?? 0) < roomCallLimit() - 8) {
            const user = (await linkedContext).user;
            if (user.status === 'fulfilled' && user.value) assistantReply.push(...await salesNotice(user.value.user_id));
          }
          // An empty answer is a linked message that needs no reply (an unrecognised message).
          if (assistantReply.length) await send(assistantReply);
          // How long the answer took, with no words from the chat: what to look at if LINE feels slow again.
          console.info('line-webhook: answered', { ms: Date.now() - startedAt, kind: event.type, replied: assistantReply.length > 0 });
          await runAfterReply(later);
          await asked?.keep().catch(() => console.error('line-webhook: the question date was not kept'));
          await complete();
          await syncMenu(lineUserId);
          return;
        }

        const linked = await tryLinkAccount(lineUserId, messageText);
        if (linked) {
          // The welcome says only what this account can use; if the plan cannot be read right now it
          // takes the version that promises nothing extra (the Pro features are named, not offered).
          await send([await welcomeAfterLink(lineUserId)]);
          await complete();
          forgetLineMenu(lineUserId);
          await syncMenu(lineUserId);
          return;
        }
        // Anything else from a chat without an account (owner, 2026-11-15: "ไม่ว่าจะเป็นอะไร ... ให้เขาเชื่อมต่อก่อน"): the
        // connect-first card; a typed record such as "ข้าวมันไก่ 50" rides along and is saved at sign-up. A 16-character
        // code that matched nothing still gets the code answer.
        const looksLikeCode = LINK_CODE.test(messageText.trim().toUpperCase());
        await send(looksLikeCode
          ? [{ type: 'text', text: 'ไม่พบรหัสเชื่อมต่อที่ตรงกันครับ ไปที่หน้าตั้งค่าในแอป Krarok > เชื่อมต่อ LINE เพื่อรับรหัสใหม่ แล้วส่งรหัสนั้นมาที่นี่ครับ' }]
          : connectFirstFor(messageText));
        await complete();
        } catch (error) {
          if (answering.claimed && !answering.sent && event.replyToken && event.source?.userId) {
            await answerFailed(accessToken, event.replyToken, event.source.userId);
          }
          throw error;
        } finally { await Promise.all([seen, counted, keepInRoom(event, note)]); }
      })))
    );

    res.status(200).json({ ok: true });
  } catch (err: any) {
    console.error('line-webhook handler error:', err);
    res.status(500).json({ error: 'Webhook handler failed' });
  }
}
