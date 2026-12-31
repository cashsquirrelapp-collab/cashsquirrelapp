import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { FEEDBACK_ASK } from '../../../shared/lineFeedback.js';
import { nextGreetings, type FestivalGreeting } from '../../../shared/festivals.js';
import { newYearWish } from '../../../shared/newYearWishes.js';
import { REENGAGE_OFF } from '../../../shared/reengage.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { patchPrivate } from '../repositories/accounts.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { ownerUserId, systemRole } from '../repositories/roles.js';
import { canViewAdminAnalytics } from '../security/adminAnalyticsAccess.js';
import { callStop } from '../security/callCount.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { stagingLineAllowed } from '../security/staging.js';
import { adminRecipients, lineQuotaLeft, retryKey } from '../services/adminProfitReportRun.js';
import type { LineMessage, LineQuickReply } from '../services/line.js';
import { decodeDocumentImage, MAX_DOCUMENT_IMAGE_BYTES, storeDocumentImage } from '../services/lineDocumentImage.js';
import { sendFestivalGreeting, type GreetingDependencies, type GreetingLetter } from '../services/lineFestivals.js';
import { toneLineMessages } from '../services/lineTone.js';
import { ownerDeliveryDeps } from '../services/ownerAlerts.js';

// ส่งทาง LINE (owner, 2026-12-07: "พิมพ์ข้อความผ่านตรงแอดมินแล้วก็ส่งผ่านไลน์ได้อัตโนมัติ"): the owner types one message on the
// admin page and it goes to every account linked to LINE, as เลขา's own message. GET: how many would get it, and what was
// sent before. POST: send, after the page showed that number and the owner confirmed. Owner only (every message costs the
// OA's monthly allowance and cannot be taken back). Accounts paused or closing, and those that said ไม่ต้องทัก, are left out.
// LINE takes up to 500 people per multicast, so a few requests reach everyone.
// A picture (owner, 2026-12-11: "ส่งรูปภาพได้ด้วย ... ป้ายแบนเนอร์ป้ายโฆษณา"): the admin page shrinks it to a JPEG of at most
// 1 MB (LINE's preview limit), it is kept beside the LINE document pictures, and it goes out first with the words under it,
// in the same multicast, so it still counts as one message per person.
// Several pictures (owner, 2026-12-11: "เพิ่มได้แค่รูปเดียว ... อยากให้มันเพิ่มได้หลายรูป"): up to four, in the order chosen, then
// the words, still one message per person.
// A time to send (owner, 2026-12-11: "ตั้งเวลาลงได้ ... ลงโพสต์กูตั้งไว้ก่อน"): the pictures are kept at once and the post waits in
// the owner's private state (lineBroadcastQueue, no SQL); the minute run (send-job-reminders.ts) sends it when its time
// comes, to whoever is linked then, with the same once-only claim.
// Pictures as cards to swipe (owner, 2026-12-12: "ปัดขวาเพื่อดูรูปภาพ ... ไม่ส่งแบบรูปแบบมา ทำให้ดูเป็นมืออาชีพ"): two or
// more go out as one carousel of picture cards, all the shape of the first picture, then the words under it. One picture
// stays a plain LINE picture (it opens full size and can be saved).
// อวยพรวันเทศกาล (owner, 2026-12-25; shared/festivals.ts): the year's greetings stand in the same waiting list, sent by the same
// minute run and kept in the same history; one taken back is an id in the owner's lineGreetingsOff.

export const LINE_BROADCAST_MAX = 1000;
/** Pictures in one send (shown as cards to swipe when there are two or more). */
export const LINE_BROADCAST_PICTURES = 4;
/** How far ahead a send may be set, and how many may wait. */
export const LINE_BROADCAST_AHEAD_DAYS = 60;
const QUEUE_MAX = 20;
const MULTICAST = 500;
const HISTORY = 20;
/** The small copy of the picture kept in the history, so the admin page can show what went out (a data: JPEG). */
export const LINE_BROADCAST_THUMB_MAX = 12_000;
const imageSchema = z.string().max(Math.ceil(MAX_DOCUMENT_IMAGE_BYTES / 3) * 4);
const sendSchema = z.object({
  action: z.literal('send'), id: z.uuid(), body: z.string().trim().max(LINE_BROADCAST_MAX),
  /** One picture: the admin page before several were allowed. */
  image: imageSchema.optional(),
  images: z.array(imageSchema).min(1).max(LINE_BROADCAST_PICTURES).optional(),
  thumb: z.string().max(LINE_BROADCAST_THUMB_MAX).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/).optional(),
  expected: z.number().int().min(0),
  /** When to send (ISO); absent: now. */
  sendAt: z.iso.datetime({ offset: true }).optional(),
}).strict();
const cancelSchema = z.object({ action: z.literal('cancel'), id: z.union([z.uuid(), z.string().regex(/^greeting-[a-z]{1,30}-\d{4}$/)]) }).strict();

export interface LineBroadcastRecord { id: string; body: string; at: string; recipients: number; delivered: number; picture?: boolean; pictures?: number;
  thumb?: string; scheduledFor?: string }
/** A send waiting for its time; the pictures are already kept (signed links). */
export interface LineBroadcastScheduled { id: string; body: string; sendAt: string; imageUrls: string[]; thumb?: string; createdAt: string;
  /** The cards' shape (width:height) when there are two or more pictures; older items have none and use a square. */
  ratio?: string }

/** The taps under a message from the team: they need no model, and one stops these messages. */
function broadcastTaps(): LineQuickReply {
  return { items: [
    { type: 'action', action: { type: 'message', label: 'ส่งสลิป', text: 'ส่งสลิป' } },
    { type: 'action', action: { type: 'message', label: 'จดรายการ', text: 'บันทึก' } },
    // เสนอฟีเจอร์ (owner, 2026-12-11): the next message typed goes to the แจ้งปัญหา inbox (services/lineFeedback.ts).
    { type: 'action', action: { type: 'postback', label: 'เสนอฟีเจอร์', data: FEEDBACK_ASK, displayText: 'อยากเสนอฟีเจอร์' } },
    { type: 'action', action: { type: 'postback', label: 'ไม่ต้องทักนะ', data: REENGAGE_OFF, displayText: 'ไม่ต้องทักมาก่อนนะ' } },
  ] };
}

export function buildLineBroadcastMessage(body: string): LineMessage {
  return { type: 'text', text: body, quickReply: broadcastTaps() };
}

/** Width and height of a JPEG, from its frame header; null when it cannot be read. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) { at += 1; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { at += 2; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (bytes[at + 5]! << 8) | bytes[at + 6]!;
      const width = (bytes[at + 7]! << 8) | bytes[at + 8]!;
      return width && height ? { width, height } : null;
    }
    at += 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!);
  }
  return null;
}

/** The cards' shape for LINE ("width:height"): the first picture's, at most three times as tall as wide; square if unknown. */
export function lineCardRatio(size: { width: number; height: number } | null): string {
  if (!size) return '1:1';
  return `1000:${Math.min(3000, Math.max(1, Math.round((1000 * size.height) / size.width)))}`;
}

/** Two or more pictures as one row of cards to swipe; a tap opens the picture full size. */
function pictureCarousel(urls: string[], ratio: string): LineMessage {
  return {
    type: 'flex', altText: `รูปภาพ ${urls.length} รูป (ปัดเพื่อดูรูปถัดไป)`,
    contents: { type: 'carousel', contents: urls.map(url => ({
      type: 'bubble', size: 'giga',
      body: { type: 'box', layout: 'vertical', paddingAll: '0px', contents: [
        { type: 'image', url, size: 'full', aspectRatio: ratio, aspectMode: 'cover', action: { type: 'uri', label: 'ดูรูป', uri: url } },
      ] },
    })) },
  };
}

/** What goes out: the pictures first, in order, then the words; the taps sit on the last bubble (LINE shows them only there). */
export function lineBroadcastMessages(body: string, imageUrls: string | readonly string[] = [], ratio = '1:1'): LineMessage[] {
  const urls = (typeof imageUrls === 'string' ? [imageUrls] : [...imageUrls]).slice(0, LINE_BROADCAST_PICTURES);
  const images: LineMessage[] = urls.length > 1 ? [pictureCarousel(urls, ratio)]
    : urls.map(url => ({ type: 'image' as const, originalContentUrl: url, previewImageUrl: url }));
  if (body) return [...images, buildLineBroadcastMessage(body)];
  return images.map((image, index) => (index === images.length - 1 ? { ...image, quickReply: broadcastTaps() } : image));
}

type Db = ReturnType<typeof getSupabaseAdmin>;

interface BroadcastAccount { user_id: string;
  notif_settings: { lineUserId?: string | null; reengageOff?: boolean; userName?: unknown; talkMode?: unknown; talkLearned?: unknown } | null }

/** Accounts that may get it: linked, not paused or closing, not asked to stop; each LINE user once. */
async function broadcastAccounts(db: Db): Promise<{ lineUserId: string; account: BroadcastAccount }[]> {
  const rows: BroadcastAccount[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await db.from('cashflow_account_snapshot').select('user_id,notif_settings').not('notif_settings->>lineUserId', 'is', null)
      .order('user_id').range(offset, offset + 999);
    if (page.error) throw page.error;
    rows.push(...((page.data ?? []) as BroadcastAccount[]));
    if ((page.data ?? []).length < 1000) break;
  }
  const pauses = await db.from('cashflow_account_pauses').select('user_id').limit(10_000);
  if (pauses.error) throw pauses.error;
  const paused = new Set(((pauses.data ?? []) as { user_id: string }[]).map(row => row.user_id));
  const people = new Map<string, BroadcastAccount>();
  for (const row of rows) {
    const id = row.notif_settings?.lineUserId ?? '';
    if (paused.has(row.user_id) || row.notif_settings?.reengageOff === true || people.has(id) || !/^U[0-9a-f]{32}$/.test(id) || !stagingLineAllowed(id)) continue;
    people.set(id, row);
  }
  return [...people].map(([lineUserId, account]) => ({ lineUserId, account }));
}
/** The LINE users a send goes to. */
export const lineBroadcastRecipients = async (db: Db): Promise<string[]> => (await broadcastAccounts(db)).map(person => person.lineUserId);

const NAMES = 150;
/** A festival's greeting for everyone; New Year's by name, in each person's own way (shared/newYearWishes.ts). */
export async function greetingLetters(db: Db, greeting: FestivalGreeting): Promise<GreetingLetter[]> {
  if (!greeting.personal) return (await lineBroadcastRecipients(db)).map(to => ({ to, body: greeting.body }));
  const people = await broadcastAccounts(db);
  const names = new Map<string, unknown>();
  for (let at = 0; at < people.length; at += NAMES) {
    // The account's name, as เลขา calls them in the chat.
    const page = await db.from('cashflow_profiles').select('user_id,display_name').in('user_id', people.slice(at, at + NAMES).map(person => person.account.user_id));
    if (page.error) throw page.error;
    for (const row of (page.data ?? []) as { user_id: string; display_name: string | null }[]) names.set(row.user_id, row.display_name);
  }
  return people.map(({ lineUserId, account }) => ({ to: lineUserId, body: newYearWish({ name: names.get(account.user_id) ?? account.notif_settings?.userName,
    talkMode: account.notif_settings?.talkMode, talkLearned: account.notif_settings?.talkLearned }, greeting.eve === true, greeting.day.slice(0, 4)) }));
}

/** Calls left for the rest of the run, and how many go out side by side (LINE takes 200 multicasts a second). */
const LETTER_ROOM = 60;
const LETTERS_AT_ONCE = 8;
/** The people of one wording together, so each wording is one call; past the run's calls the rest get the general words. */
export function letterParts(letters: readonly GreetingLetter[], general: string, calls: number): { to: string[]; body: string }[] {
  const byBody = new Map<string, string[]>();
  for (const letter of letters) byBody.set(letter.body, [...(byBody.get(letter.body) ?? []), letter.to]);
  const all = [...byBody].map(([body, to]) => ({ body, to })), own = all.slice(0, Math.max(0, calls));
  const rest = all.slice(own.length).flatMap(part => part.to);
  return [...own, ...(rest.length ? [{ body: general, to: rest }] : [])]
    .flatMap(part => Array.from({ length: Math.ceil(part.to.length / MULTICAST) }, (_, index) => ({ body: part.body, to: part.to.slice(index * MULTICAST, (index + 1) * MULTICAST) })));
}

/** One multicast, tried twice with the same retry key (LINE then never sends it twice). */
async function multicast(to: string[], messages: LineMessage[], token: string, fetcher: typeof fetch = fetch): Promise<'sent' | 'refused' | 'unknown'> {
  const key = randomUUID();
  const body = JSON.stringify({ to, messages: toneLineMessages(messages) });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetcher('https://api.line.me/v2/bot/message/multicast', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Line-Retry-Key': key },
        signal: AbortSignal.timeout(15000), body,
      });
      if (response.ok || (response.status === 409 && response.headers.has('x-line-accepted-request-id'))) return 'sent';
      if (response.status >= 400 && response.status < 500) return 'refused';
    } catch { /* tried again below */ }
  }
  return 'unknown';
}

async function history(db: Db, userId: string): Promise<LineBroadcastRecord[]> {
  const result = await db.from('cashflow_private_state').select('value:data->lineBroadcasts').eq('user_id', userId).maybeSingle();
  if (result.error) throw result.error;
  const value = (result.data as { value?: unknown } | null)?.value;
  return Array.isArray(value) ? (value as LineBroadcastRecord[]).filter(item => item && typeof item.id === 'string').slice(0, HISTORY) : [];
}

const queueOf = (value: unknown): LineBroadcastScheduled[] => (Array.isArray(value)
  ? (value as LineBroadcastScheduled[]).filter(item => item && typeof item.id === 'string' && typeof item.sendAt === 'string' && Array.isArray(item.imageUrls))
  : []);

async function queue(db: Db, userId: string): Promise<LineBroadcastScheduled[]> {
  const result = await db.from('cashflow_private_state').select('value:data->lineBroadcastQueue').eq('user_id', userId).maybeSingle();
  if (result.error) throw result.error;
  return queueOf((result.data as { value?: unknown } | null)?.value).sort((a, b) => a.sendAt.localeCompare(b.sendAt));
}

/** The greetings the owner took back (their ids). */
async function greetingsOff(db: Db, userId: string): Promise<string[]> {
  const result = await db.from('cashflow_private_state').select('value:data->lineGreetingsOff').eq('user_id', userId).maybeSingle();
  if (result.error) throw result.error;
  const value = (result.data as { value?: unknown } | null)?.value;
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

/** The queue without `id`, read again just before writing so a send set meanwhile is kept; the key goes when it is empty. */
async function dropFromQueue(db: Db, userId: string, id: string): Promise<void> {
  const rest = (await queue(db, userId)).filter(item => item.id !== id);
  await patchPrivate(userId, rest.length ? { lineBroadcastQueue: rest } : {}, rest.length ? [] : ['lineBroadcastQueue']);
}

/** A send that reached nobody, kept in the history so the owner sees it. */
async function keepMissed(db: Db, userId: string, record: Omit<LineBroadcastRecord, 'at' | 'delivered'>): Promise<void> {
  try { await patchPrivate(userId, { lineBroadcasts: [{ ...record, at: new Date().toISOString(), delivered: 0 }, ...(await history(db, userId))].slice(0, HISTORY) }); }
  catch { console.error('line-broadcast: the refused send could not be kept in the history'); }
}

/** The people this month's LINE allowance still covers (owner, 2026-12-31: "โควต้าเหลือ 15 ข้อความ ... ก็ส่งไปแค่ 15 คน"); everyone when it cannot be read. */
async function withinAllowance(recipients: string[], token: string): Promise<string[]> {
  const { left } = await lineQuotaLeft(token);
  return left === null ? recipients : recipients.slice(0, left);
}

/** One send to every LINE user linked now, in parts of 500, then kept in the history. The caller holds its claim. Throws HttpError.
 *  `own`: each person's words instead of `body` (a New Year greeting), of how many people waiting, and who LINE refused; what went
 *  out in an earlier part of it is counted with it. */
async function deliver(db: Db, userId: string, send: { id: string; body: string; imageUrls: string[]; thumb?: string; scheduledFor?: string; ratio?: string; of?: number },
  token: string, recipients: string[], own?: { letters: readonly GreetingLetter[]; of: number; refused: string[]; delivered: number }): Promise<LineBroadcastRecord> {
  const letters = own?.letters;
  // With too little of the allowance for everyone, one call a person: LINE turns a call away whole when it holds one person too many.
  const alone = send.of !== undefined && send.of > recipients.length && recipients.length <= callStop(LETTER_ROOM);
  const parts = alone ? recipients.map(to => ({ to: [to], body: send.body }))
    : letterParts(letters ?? recipients.map(to => ({ to, body: send.body })), send.body, letters ? callStop(LETTER_ROOM) : 1);
  let delivered = 0;
  for (let at = 0; at < parts.length; at += LETTERS_AT_ONCE) {
    const sent = await Promise.all(parts.slice(at, at + LETTERS_AT_ONCE).map(async part => {
      const answer = await multicast(part.to, lineBroadcastMessages(part.body, send.imageUrls, send.ratio), token);
      if (answer === 'refused') own?.refused.push(...part.to);
      return answer === 'sent' ? part.to.length : 0;
    }));
    delivered += sent.reduce((sum, count) => sum + count, 0);
  }
  if (own) own.delivered = delivered;
  if (recipients.length && !delivered) throw new HttpError(502, 'LINE ไม่รับข้อความ กรุณาลองใหม่อีกครั้ง หรือตรวจโควตาข้อความใน LINE OA Manager');
  const pictures = send.imageUrls.length;
  const record: LineBroadcastRecord = {
    id: send.id, body: letters && parts.length > 1 ? `${send.body}\n(ส่งเป็นรายคน เรียกชื่อและใช้คำตามแต่ละคน)` : send.body,
    at: new Date().toISOString(), recipients: own?.of ?? send.of ?? recipients.length, delivered,
    ...(pictures ? { picture: true, pictures, ...(send.thumb ? { thumb: send.thumb } : {}) } : {}),
    ...(send.scheduledFor ? { scheduledFor: send.scheduledFor } : {}),
  };
  try {
    const past = await history(db, userId), earlier = own && past.find(item => item.id === record.id);
    if (earlier) { record.recipients += earlier.delivered; record.delivered += earlier.delivered; }
    await patchPrivate(userId, { lineBroadcasts: [record, ...past.filter(item => item !== earlier)].slice(0, HISTORY) });
  }
  catch { console.error('line-broadcast: sent, but the history could not be saved'); }
  return record;
}

/** One row a person for a New Year greeting, which may go out in two parts (services/lineFestivals.ts). */
const greetedKey = (greeting: FestivalGreeting, to: string) => `${greeting.id}:${to}`;
async function greetedAlready(db: Db, greeting: FestivalGreeting): Promise<Set<string>> {
  const had = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const page = await db.from('cashflow_delivery_claims').select('key').like('key', `${greeting.id}:%`).order('key').range(from, from + 999);
    if (page.error) throw page.error;
    const rows = (page.data ?? []) as { key: string }[];
    for (const row of rows) had.add(row.key.slice(greeting.id.length + 1));
    if (rows.length < 1000) return had;
  }
}
async function forgetGreeted(db: Db, greeting: FestivalGreeting, people: readonly string[]): Promise<void> {
  for (let at = 0; at < people.length; at += NAMES) {
    const result = await db.from('cashflow_delivery_claims').delete().in('key', people.slice(at, at + NAMES).map(to => greetedKey(greeting, to)));
    if (result.error) console.error('line-broadcast: a refused greeting could not be set to come again');
  }
}

/** What a festival's greeting needs (services/lineFestivals.ts). Asked for only in the hour of one. */
function greetingDependencies(db: Db, token: string): GreetingDependencies {
  return {
    claim: claimDelivery, release: releaseDelivery,
    owner: async () => {
      const userId = await ownerUserId();
      if (!userId) throw new Error('line-broadcast: no owner account for the greeting');
      return { userId, off: await greetingsOff(db, userId) };
    },
    letters: async greeting => {
      const letters = await greetingLetters(db, greeting);
      if (!greeting.personal) return letters;
      const had = await greetedAlready(db, greeting);
      return letters.filter(letter => !had.has(letter.to));
    },
    mark: async (greeting, letters) => {
      if (!greeting.personal || !letters.length) return;
      const result = await db.from('cashflow_delivery_claims').upsert(letters.map(letter => ({ key: greetedKey(greeting, letter.to) })), { onConflict: 'key', ignoreDuplicates: true });
      if (result.error) throw result.error;
    },
    allowance: async () => (await lineQuotaLeft(token)).left,
    send: async (userId, greeting, letters, of) => {
      const recipients = letters.map(letter => letter.to), own = { letters, of, refused: [] as string[], delivered: 0 };
      try {
        await deliver(db, userId, { id: greeting.id, body: greeting.body, imageUrls: [], scheduledFor: greeting.sendAt }, token, recipients, own);
        // Refused for sure (the month's allowance ran out): theirs is still to come, tonight or in the morning.
        if (greeting.eve) await forgetGreeted(db, greeting, own.refused);
        return own.delivered;
      } catch {
        console.error('line-broadcast: a greeting was refused by LINE');
        if (greeting.eve) { await forgetGreeted(db, greeting, own.refused); return 0; }
        await keepMissed(db, userId, { id: greeting.id, body: greeting.body, recipients: recipients.length, scheduledFor: greeting.sendAt });
        return 0;
      }
    },
    missed: (userId, greeting, recipients) => keepMissed(db, userId, { id: greeting.id, body: greeting.body, recipients, scheduledFor: greeting.sendAt }),
    tellOwner: async (greeting, words) => {
      try {
        const deps = ownerDeliveryDeps();
        await Promise.all((await adminRecipients(deps)).map(owner => deps.push(owner.lineUserId, { type: 'text', text: words }, retryKey(greeting.id, owner.userId))));
      } catch { console.error('line-broadcast: the owner was not told about a greeting'); }
    },
  };
}

/** The minute run (send-job-reminders.ts): the earliest send whose time has come, at most one a run (one request when
 *  none waits). Sent to whoever is linked then; a send already claimed only leaves the queue; one LINE refused is kept in
 *  the history as reaching nobody, so the owner sees it, and is not tried every minute. With none waiting, a festival's
 *  greeting whose time has come. */
export async function sendDueLineBroadcasts(now = new Date()): Promise<{ due: number; sent: number; delivered: number }> {
  const db = getSupabaseAdmin();
  const found = await db.from('cashflow_private_state').select('user_id,value:data->lineBroadcastQueue').not('data->lineBroadcastQueue', 'is', null).limit(20);
  if (found.error) throw found.error;
  const due = ((found.data ?? []) as { user_id: string; value: unknown }[])
    .flatMap(row => queueOf(row.value).filter(item => Date.parse(item.sendAt) <= now.getTime()).map(item => ({ userId: String(row.user_id), item })))
    .sort((a, b) => a.item.sendAt.localeCompare(b.item.sendAt));
  const result = { due: due.length, sent: 0, delivered: 0 };
  const next = due[0];
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!next) {
    const greeting = token ? await sendFestivalGreeting(now, greetingDependencies(db, token)) : null;
    return greeting ? { due: 1, sent: 1, delivered: greeting.delivered } : result;
  }
  if (!token) { console.error('line-broadcast: a send is due but LINE is not set up'); return result; }
  const claimKey = `line-broadcast:${next.item.id}`;
  if (!await claimDelivery(claimKey)) { await dropFromQueue(db, next.userId, next.item.id); return result; }
  let recipients: string[];
  try { recipients = await lineBroadcastRecipients(db); }
  catch (error) { await releaseDelivery(claimKey).catch(() => undefined); throw error; }
  try {
    const covered = await withinAllowance(recipients, token);
    if (recipients.length && !covered.length) throw new Error('no LINE allowance left');
    const record = await deliver(db, next.userId, { ...next.item, scheduledFor: next.item.sendAt, of: recipients.length }, token, covered);
    result.sent = 1; result.delivered = record.delivered;
  } catch {
    console.error('line-broadcast: the timed send was refused by LINE');
    await releaseDelivery(claimKey).catch(() => undefined);
    await keepMissed(db, next.userId, { id: next.item.id, body: next.item.body, recipients: recipients.length,
      ...(next.item.imageUrls.length ? { picture: true, pictures: next.item.imageUrls.length, ...(next.item.thumb ? { thumb: next.item.thumb } : {}) } : {}),
      scheduledFor: next.item.sendAt });
  }
  await dropFromQueue(db, next.userId, next.item.id);
  return result;
}

export default withGuard(async (req, res) => {
  if (!['GET', 'POST'].includes(req.method || '')) throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  if (!canViewAdminAnalytics(user, await systemRole(user.id))) throw new HttpError(403, 'ส่งทาง LINE ได้เฉพาะเจ้าของระบบเท่านั้น');
  const db = getSupabaseAdmin();

  if (req.method === 'GET') {
    await rateLimit('line-broadcast-read', user.id, 30, 60);
    const [recipients, sent, waiting, off, quota] = await Promise.all([lineBroadcastRecipients(db), history(db, user.id), queue(db, user.id), greetingsOff(db, user.id),
      lineQuotaLeft(process.env.LINE_CHANNEL_ACCESS_TOKEN)]);
    const greetings = nextGreetings(new Date()).filter(item => !off.includes(item.id)).map(({ id, body, sendAt }) => ({ id, body, sendAt, pictures: 0 }));
    res.json({ recipients: recipients.length, left: quota.left, history: sent,
      scheduled: [...waiting.map(({ id, body, sendAt, imageUrls, thumb }) => ({ id, body, sendAt, pictures: imageUrls.length, ...(thumb ? { thumb } : {}) })), ...greetings]
        .sort((a, b) => a.sendAt.localeCompare(b.sendAt)) });
    return;
  }

  // A timed send taken back before its time.
  const cancel = cancelSchema.safeParse(req.body);
  if (cancel.success) {
    if (cancel.data.id.startsWith('greeting-')) {
      if (!nextGreetings(new Date()).some(item => item.id === cancel.data.id)) throw new HttpError(404, 'ไม่พบข้อความที่ตั้งเวลาไว้ อาจส่งไปแล้ว');
      await patchPrivate(user.id, { lineGreetingsOff: [...new Set([...(await greetingsOff(db, user.id)), cancel.data.id])].slice(-20) });
      res.json({ ok: true });
      return;
    }
    if (!(await queue(db, user.id)).some(item => item.id === cancel.data.id)) throw new HttpError(404, 'ไม่พบข้อความที่ตั้งเวลาไว้ อาจส่งไปแล้ว');
    await dropFromQueue(db, user.id, cancel.data.id);
    res.json({ ok: true });
    return;
  }

  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) {
    const wrongPicture = parsed.error.issues.some(issue => issue.path[0] === 'image' || issue.path[0] === 'images' || issue.path[0] === 'thumb');
    const wrongTime = parsed.error.issues.some(issue => issue.path[0] === 'sendAt');
    if (wrongTime) throw new HttpError(400, 'เวลาส่งไม่ถูกต้อง กรุณาเลือกวันและเวลาใหม่');
    throw new HttpError(400, wrongPicture ? 'รูปภาพต้องเป็นไฟล์ JPEG ขนาดไม่เกิน 1 MB กรุณาเลือกรูปใหม่' : `กรุณาพิมพ์ข้อความไม่เกิน ${LINE_BROADCAST_MAX.toLocaleString('th-TH')} ตัวอักษร`);
  }
  // Every picture must be a real JPEG within LINE's limit, checked before anything is claimed, kept or sent.
  const sources = parsed.data.images ?? (parsed.data.image !== undefined ? [parsed.data.image] : []);
  const pictures = sources.map(decodeDocumentImage);
  if (pictures.some(picture => !picture)) throw new HttpError(400, 'รูปภาพต้องเป็นไฟล์ JPEG ขนาดไม่เกิน 1 MB กรุณาเลือกรูปใหม่');
  if (!parsed.data.body && !pictures.length) throw new HttpError(400, 'กรุณาพิมพ์ข้อความหรือเลือกรูปภาพก่อนส่ง');
  const ratio = pictures.length > 1 ? lineCardRatio(jpegSize(pictures[0]!)) : undefined;
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) throw new HttpError(503, 'ยังไม่ได้ตั้งค่า LINE');
  await rateLimit('line-broadcast-send', user.id, 5, 3600);
  const keep = async () => {
    const urls: string[] = [];
    for (const [index, picture] of pictures.entries()) urls.push(await storeDocumentImage(user.id, `broadcast-${parsed.data.id}${index ? `-${index + 1}` : ''}`, picture!));
    return urls;
  };

  // A time to send: the pictures are kept now, the send waits for the minute run.
  if (parsed.data.sendAt) {
    const sendAt = new Date(parsed.data.sendAt);
    if (sendAt.getTime() < Date.now() + 60_000) throw new HttpError(400, 'เวลาส่งต้องอยู่ในอนาคตอย่างน้อย 1 นาที');
    if (sendAt.getTime() > Date.now() + LINE_BROADCAST_AHEAD_DAYS * 86_400_000) throw new HttpError(400, `ตั้งเวลาส่งล่วงหน้าได้ไม่เกิน ${LINE_BROADCAST_AHEAD_DAYS} วัน`);
    const waiting = await queue(db, user.id);
    if (waiting.some(item => item.id === parsed.data.id)) throw new HttpError(409, 'ตั้งเวลาข้อความนี้ไว้แล้ว');
    if (waiting.length >= QUEUE_MAX) throw new HttpError(409, `ตั้งเวลาไว้ได้ไม่เกิน ${QUEUE_MAX} ข้อความ กรุณายกเลิกข้อความที่ไม่ใช้ก่อน`);
    let imageUrls: string[];
    try { imageUrls = await keep(); }
    catch { throw new HttpError(502, 'บันทึกรูปภาพไม่สำเร็จ ยังไม่ได้ตั้งเวลา กรุณาลองใหม่อีกครั้ง'); }
    const item: LineBroadcastScheduled = { id: parsed.data.id, body: parsed.data.body, sendAt: sendAt.toISOString(), imageUrls,
      ...(parsed.data.thumb && imageUrls.length ? { thumb: parsed.data.thumb } : {}), ...(ratio ? { ratio } : {}), createdAt: new Date().toISOString() };
    await patchPrivate(user.id, { lineBroadcastQueue: [...(await queue(db, user.id)), item].sort((a, b) => a.sendAt.localeCompare(b.sendAt)) });
    res.status(201).json({ ok: true, scheduled: true, id: item.id, sendAt: item.sendAt, pictures: imageUrls.length });
    return;
  }

  const recipients = await lineBroadcastRecipients(db);
  // The number the owner confirmed must still be right: if many more joined since, show the new number first.
  if (recipients.length > parsed.data.expected + 5) throw new HttpError(409, `จำนวนผู้รับเปลี่ยนเป็น ${recipients.length} คน กรุณากดส่งอีกครั้ง`);
  const covered = await withinAllowance(recipients, token);
  if (recipients.length && !covered.length) throw new HttpError(409, 'โควตาข้อความ LINE ของเดือนนี้หมดแล้ว จึงยังไม่ได้ส่งข้อความ กรุณาส่งอีกครั้งเมื่อเริ่มโควตาเดือนใหม่');
  // The same send (a double tap, a retried request) goes out once.
  const claimKey = `line-broadcast:${parsed.data.id}`;
  if (!await claimDelivery(claimKey)) throw new HttpError(409, 'ข้อความนี้ส่งไปแล้ว');
  let imageUrls: string[] = [];
  try { imageUrls = await keep(); }
  catch {
    await releaseDelivery(claimKey).catch(() => undefined);
    throw new HttpError(502, 'บันทึกรูปภาพไม่สำเร็จ ยังไม่ได้ส่งข้อความ กรุณาลองใหม่อีกครั้ง');
  }
  let record: LineBroadcastRecord;
  try { record = await deliver(db, user.id, { id: parsed.data.id, body: parsed.data.body, imageUrls, thumb: parsed.data.thumb, ratio, of: recipients.length }, token, covered); }
  catch (error) { await releaseDelivery(claimKey).catch(() => undefined); throw error; }
  res.status(201).json({ ok: true, ...record });
}, { csrf: true });
