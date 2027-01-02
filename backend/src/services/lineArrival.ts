import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { claimDelivery } from '../repositories/deliveries.js';
import { rateLimit } from '../security/rateLimit.js';
import { isLineOnlyEmail } from '../../../shared/lineAccount.js';
import type { LineMessage } from './line.js';
import { lineKeyOf } from './lineActivity.js';
import { lineSignupOn } from './lineFirst.js';
import { BEGIN_PREFIX, BEGIN_WORDS_MAX, buildLineNotice } from './lineLinkCards.js';
import { linkedLineAccount } from './lineSession.js';
import { lineSignupDeps, signUpFromLine } from './lineSignup.js';
import { helloPictures, putHelloPictures } from './lineHello.js';
import { ASK_NAME_TEXT, askName, givenName, isGreeting, metText, USE_LINE_NAME } from './lineName.js';
import { LINE_READY_TEXT } from './lineTry.js';

// Adding the LINE account and using it at once (owner, 2026-12-23: "กูจะลดขั้นตอนในการใช้ไลน์ไม่ต้องกรอก สามารถใช้งานได้เลย"):
// the follow brings one welcome card with the short terms (lineLinkCards.ts buildLineNotice), and the first thing the
// person sends makes the account. The one thing asked, and asked first, is what to call them (same day: "ถ้าอันแรกให้ตั้งชื่อพออันเดียว",
// lineName.ts): a name is kept and greeted; anything else is answered like any other message, under the LINE name. No form and
// nothing to record first; the kind of work is asked in the chat a day or more later (lineNudges.ts).
// Nothing a person writes is read by the assistant before the terms were shown in that chat: someone who added the account
// before this gets the card first, with one button that agrees and sends their own words on.

/** A new wording of the terms gets a new number, and everyone without an account sees it again. */
export const NOTICE_VERSION = 2;
const noticeKey = (lineUserId: string) => `line-notice:${NOTICE_VERSION}:${lineKeyOf(lineUserId)}`;
const beginKey = (lineUserId: string) => `line-begin:${NOTICE_VERSION}:${lineKeyOf(lineUserId)}`;
const openKey = (lineUserId: string) => `line-open:${lineKeyOf(lineUserId)}`;
const askedKey = (lineUserId: string) => `line-name:${NOTICE_VERSION}:${lineKeyOf(lineUserId)}`;
const helloKey = (lineUserId: string) => `line-hello:${NOTICE_VERSION}:${lineKeyOf(lineUserId)}`;
const setKey = (lineUserId: string, set: string) => `line-notice-set:${lineKeyOf(lineUserId)}:${set.slice(0, 60)}`;

export const LINE_NAME_FALLBACK = 'ผู้ใช้ LINE';

/** The name LINE shows for the person, fit to be the account's own; the fallback when there is none to use. */
export function lineAccountName(value: unknown): string {
  const clean = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u200b\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  let name = '';
  for (const char of clean) { if (name.length + char.length > 60) break; name += char; }
  return name.trim().length >= 2 ? name.trim() : LINE_NAME_FALLBACK;
}

async function askLineName(lineUserId: string): Promise<string> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !/^U[0-9a-f]{32}$/.test(lineUserId)) return LINE_NAME_FALLBACK;
  try {
    const response = await fetch(`https://api.line.me/v2/bot/profile/${lineUserId}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(2500) });
    return response.ok ? lineAccountName((await response.json() as { displayName?: unknown }).displayName) : LINE_NAME_FALLBACK;
  } catch { return LINE_NAME_FALLBACK; }
}

export interface ArrivalDeps {
  linked(lineUserId: string): Promise<string | null>;
  /** Keeps a mark once: true for the first time. Keyed hashes only, never the LINE ID. */
  claim(key: string): Promise<boolean>;
  has(key: string): Promise<boolean>;
  forget(keys: string[]): Promise<void>;
  wait(ms: number): Promise<void>;
  limit(lineUserId: string): Promise<void>;
  name(lineUserId: string): Promise<string>;
  /** Makes the account with its agreements and links this chat (lineSignup.ts); the same account on a retry. */
  open(lineUserId: string, name: string): Promise<{ userId: string; created: boolean }>;
  /** The name the person gave, on an account that is already there. */
  rename(userId: string, name: string): Promise<void>;
  /** No start-steps card later: nobody is asked to try a record first. */
  settled(userId: string): Promise<void>;
}
export const arrivalDeps: ArrivalDeps = {
  linked: linkedLineAccount,
  claim: claimDelivery,
  async has(key) {
    const { data, error } = await getSupabaseAdmin().from('cashflow_delivery_claims').select('key').eq('key', key).maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },
  async forget(keys) {
    const { error } = await getSupabaseAdmin().from('cashflow_delivery_claims').delete().in('key', keys);
    if (error) throw error;
  },
  wait: ms => new Promise(resolve => { setTimeout(resolve, ms); }),
  limit: async lineUserId => { await rateLimit('line-signup', lineUserId, 6, 3600); },
  name: askLineName,
  open: (lineUserId, name) => signUpFromLine(lineUserId, { name, skippedAtStep: 2 }, lineSignupDeps),
  rename: lineSignupDeps.profile,
  settled: userId => patchPrivate(userId, { lineStart: { firstShown: true } }),
};

/** The welcome card was shown in this chat (after a follow). */
export async function noticeShown(lineUserId: string, deps: Pick<ArrivalDeps, 'claim'> = arrivalDeps): Promise<void> {
  await deps.claim(noticeKey(lineUserId));
}

/** A chat that was disconnected chooses again: the card, not a new account by itself. Never fails what it follows. */
export async function forgetNotice(lineUserId: string, deps: Pick<ArrivalDeps, 'forget'> = arrivalDeps): Promise<void> {
  try { await deps.forget([noticeKey(lineUserId), beginKey(lineUserId), openKey(lineUserId), askedKey(lineUserId), helloKey(lineUserId)]); }
  catch { console.error('line-arrival: the notice mark was not cleared'); }
}

/** Pictures sent together, or lines typed fast, come as events at the same moment: one makes the account, the rest wait for
 *  it. If it never comes (that run broke), the next makes it; making it again finds the same account (lineSignup.ts). */
async function openAccount(lineUserId: string, deps: ArrivalDeps, given?: string): Promise<string> {
  if (!(await deps.claim(openKey(lineUserId)))) {
    for (let turn = 0; turn < 20; turn += 1) {
      const linked = await deps.linked(lineUserId);
      if (linked) return linked;
      await deps.wait(400);
    }
  }
  try {
    await deps.limit(lineUserId);
    const { userId, created } = await deps.open(lineUserId, given ?? await deps.name(lineUserId));
    if (created) await deps.settled(userId).catch(() => console.error('line-arrival: the start card was not switched off'));
    return userId;
  } catch (error) {
    await deps.forget([openKey(lineUserId)]).catch(() => undefined);
    throw error;
  }
}

/** The account behind this chat, for a page opened inside LINE: made now when the terms were shown in the chat, else null
 *  (the page then shows them itself, /line-start). */
export async function accountForLine(lineUserId: string, deps: ArrivalDeps = arrivalDeps): Promise<string | null> {
  const linked = await deps.linked(lineUserId);
  if (linked || !lineSignupOn() || !(await deps.has(noticeKey(lineUserId)))) return linked;
  return openAccount(lineUserId, deps);
}

/** What adding the account sends (or adding it again). A new friend gets the card, then the four pictures once they have a name; someone
 *  whose account is already here has no name to give, so the pictures come under their card at once (owner, 2026-12-27: "เวลากูแอดไปแล้ว
 *  ... ขึ้นแค่ยินดีต้อนรับ แล้วรูปภาพที่เลื่อนไปทางซ้ายได้หายไปหมด"). */
export function followMessages(linked: boolean): LineMessage[] {
  const card = buildLineNotice({ liffId: process.env.LIFF_ID, linked });
  if (linked) return [card, ...helloPictures()];
  return process.env.LIFF_ID ? [card] : [card, askName()];
}

/** What a chat without an account sent. */
export interface ArrivalEvent {
  /** Words to answer; null for a picture, a file, a sticker or a tap. */
  words: string | null;
  /** A tap on an old card: never makes an account by itself. */
  tap?: boolean;
  file?: boolean;
  /** Pictures sent together come one event each; one card answers them all. */
  set?: string | null;
  /** ใช้งานเลย on the card. */
  agreed?: boolean;
}
const NO_WORDS = /^(คุยกับเลขา|เริ่มใช้งาน)$/;

/**
 * Null: the account is there now, answer the message as usual. Otherwise the messages to send instead (none when another
 * picture of the same set is answered with the card).
 */
export async function arriveInLine(lineUserId: string, event: ArrivalEvent, deps: ArrivalDeps = arrivalDeps): Promise<LineMessage[] | null> {
  const ready: LineMessage[] = [{ type: 'text', text: LINE_READY_TEXT }];
  const words = event.words?.trim() || null;
  // Nothing to do in them yet: a hello, a sticker, ใช้งานเลย with no words of their own. The name is asked.
  const idle = !words || NO_WORDS.test(words) || isGreeting(words);
  if (event.agreed) {
    if (await deps.linked(lineUserId)) return ready;
    await deps.claim(noticeKey(lineUserId));
    if (idle) { await deps.claim(askedKey(lineUserId)); return [askName()]; }
    await openAccount(lineUserId, deps);
    // Once: two taps at the same moment must not record the same words twice.
    return await deps.claim(beginKey(lineUserId)) ? null : ready;
  }
  const card = (carried: string | null) => [buildLineNotice({ liffId: process.env.LIFF_ID, agree: { words: carried, file: event.file === true } })];
  if (event.tap) return card(null);
  if (!(await deps.has(noticeKey(lineUserId)))) {
    if (event.set && !(await deps.claim(setKey(lineUserId, event.set)))) return [];
    await deps.claim(noticeKey(lineUserId));
    return card(words && !NO_WORDS.test(words) && words.length <= BEGIN_WORDS_MAX ? words : null);
  }
  if (event.set && await deps.has(setKey(lineUserId, event.set))) return [];
  if (words === USE_LINE_NAME) {
    const name = await deps.name(lineUserId);
    await openAccount(lineUserId, deps, name);
    return [{ type: 'text', text: metText(name === LINE_NAME_FALLBACK ? null : name) }, ...helloPictures()];
  }
  const given = words ? givenName(words) : null;
  if (given) {
    // Another message sent at the same moment may have made the account under the LINE name.
    await deps.rename(await openAccount(lineUserId, deps, given), given);
    return [{ type: 'text', text: metText(given) }, ...helloPictures()];
  }
  if (!words && !event.file) return [askName()];
  // A hello is met with the question once more; a second one is answered, so nobody is held at it.
  if (idle && !event.file && await deps.claim(askedKey(lineUserId))) return [askName(`สวัสดีครับ ${ASK_NAME_TEXT}`)];
  await openAccount(lineUserId, deps);
  return null;
}

/**
 * The answer to the first thing a person sent instead of a name (a menu button, a record, a slip) brings the four pictures too,
 * once (owner, 2026-12-26, of a new friend who pressed ตั้งแจ้งเตือน and never saw them: "รูปที่เราทำอย่าลืมเอาลงด้วย").
 * Added to the same list, which may carry work for after the answer; never fails the answer.
 */
export async function addHelloPictures(lineUserId: string, messages: LineMessage[], deps: Pick<ArrivalDeps, 'claim'> = arrivalDeps): Promise<void> {
  if (!messages.length) return;
  try { if (await deps.claim(helloKey(lineUserId))) putHelloPictures(messages); }
  catch { console.error('line-arrival: the pictures were left out of the first answer'); }
}

/** The words ใช้งานเลย carries, '' when it carries none; null when the tap is not that button. */
export const beginWords = (data: string | undefined): string | null => (data?.startsWith(BEGIN_PREFIX) ? data.slice(BEGIN_PREFIX.length) : null);

// ---- A web account whose owner already wrote here ----

/** Whether the account behind a chat was made in LINE and holds nothing yet, so another account may take the chat. */
export async function isEmptyLineAccount(userId: string): Promise<boolean> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw error;
  if (!isLineOnlyEmail(data.user?.email)) return false;
  const count = (table: string) => db.from(table).select('user_id', { count: 'exact', head: true }).eq('user_id', userId);
  const found = await Promise.all([
    count('cashflow_jobs'), count('cashflow_expenses'), count('cashflow_goals'), count('cashflow_invoices'), count('cashflow_vault_files'), count('subscriptions'), count('cashflow_payments'),
    count('cashflow_documents').not('id', 'in', '("settings","job_types")'),
  ]);
  // Appointments live in the settings document.
  const dated = await db.from('cashflow_documents').select('appointments:data->appointments').eq('user_id', userId).eq('id', 'settings').maybeSingle();
  for (const result of [...found, dated]) if (result.error) throw result.error;
  const appointments = (dated.data as { appointments?: unknown } | null)?.appointments;
  return found.every(result => result.count === 0) && !(Array.isArray(appointments) && appointments.length);
}

/** Lets the chat go from an account; the account and what it holds stay as they are. */
export async function releaseLine(lineUserId: string, userId: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from('cashflow_line_links').delete().eq('user_id', userId).eq('line_user_id', lineUserId);
  if (error) throw error;
}
