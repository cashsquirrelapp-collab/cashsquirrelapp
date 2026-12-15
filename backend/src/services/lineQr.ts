import { createHmac } from 'node:crypto';
import { appOrigin, sessionSecret } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { usesBankQr, bankQrProblem, maskedPromptPay, promptPayOf, promptPayPayload, promptPayProblem } from '../../../shared/promptPay.js';
import type { InvoiceProfile } from '../../../shared/types.js';
import { documentIssuer } from './lineDocumentDraft.js';
import { qrAmountText, type QrPictureWords } from './qrPicture.js';
import type { LineMessage } from './line.js';

// "ขอ QR 5,000" in LINE (owner, 2026-12-14: "กูไม่ได้ขอใบแจ้งหนี้แต่กูบอกว่าขอ QR Code ในการชำระ 5,000 บาท มันก็จะขึ้นมาให้กู
// เลย"): the QR of the account's own PromptPay number or bank account (the business profile's QR รับเงิน) with that amount,
// as a picture to forward to the client. Rules only, no model, nothing paid. The picture's address carries the QR text
// sealed with a key only the server holds (AES-GCM), so it shows no account number and cannot be made for another one.

/** The most one QR asks for: the amount field of the Thai QR standard holds up to 13 characters. */
export const QR_MAX_AMOUNT = 9_999_999.99;

const QR_WORD = '(?:qr|คิว\\s*อา(?:ร์)?)(?:\\s*(?:code|โค้ด|โค๊ด))?';
const QR = new RegExp(QR_WORD, 'iu');
/** What comes right before the QR word when it is asked for ("ขอ QR", "ทำคิวอาร์"); "สแกน QR" is not a request. */
// "ขอยอดคิวอาร์ 2000" asks too (owner, 2026-12-14, a screenshot: it went to the AI, which said a QR was sent and none was).
const ASK = /(?:^|\s|ช่วย|รบกวน)(?:ขอ|ทำ|สร้าง|ออก|ส่ง|เอา|แก้|เปลี่ยน)(?:\s*(?:ยอด(?:เงิน)?|อีก|อัน|ใหม่|รูป|ภาพ|เป็น))*\s*$/u;
/** A document is asked for: the document's own flow puts the QR on it. */
const DOCUMENT = /ใบ\s*(?:แจ้งหนี้|เสนอราคา|เสร็จ|กำกับ|วางบิล|ส่งของ)|invoice|quotation|receipt/iu;
/** A question about QR, or a problem with one, is for the rest of เลขา. */
const QUESTION = /ยังไง|อย่างไร|ทำไม|อะไร|ที่ไหน|ไม่ได้|ไม่ขึ้น|\?/u;
/** Words that may come with a request and name nothing ("ขอ QR รับเงินหน่อยครับ", "ทำคิวอาร์มาหน่อย จะส่งให้ลูกค้าชำระ"). */
const FILLER = /(?:ช่วย|รบกวน|ขอ|ทำ|สร้าง|ออก|ส่ง|เอา|มา|จะ|ไป|ในการ|สำหรับ|เพื่อ|รับเงิน|ชำระ(?:เงิน)?|จ่าย(?:เงิน)?|โอน(?:เงิน)?|พร้อมเพย์|promptpay|ให้|ลูกค้า|ของ|งาน|โปรเจ(?:ค|กต์|กท์|ก)|project|หน่อย|ที|ด้วย|เลย|ด่วน|ตอนนี้|นะ|ครับ|คับ|ค่ะ|คะ|จ้า|จ้ะ|สิ|ซิ|ยอด(?:เงิน)?|เงิน|บาท|thb|อัน|ใหม่|code|โค้ด|โค๊ด|qr|คิว\s*อา(?:ร์)?)/giu;
const AMOUNT = /(?<![A-Za-z\d])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|K|พัน|หมื่น|แสน|ล้าน)?/u;
const TIMES: Record<string, number> = { k: 1_000, K: 1_000, พัน: 1_000, หมื่น: 10_000, แสน: 100_000, ล้าน: 1_000_000 };

const thaiDigits = (text: string) => text.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0e50));
const squash = (text: string) => text.normalize('NFC').toLowerCase().replace(/[\s​-‍﻿]+/g, '');

/** A job the QR may be for: its name, client and what is still to come in. */
export interface QrJob { id?: unknown; name?: unknown; client?: unknown; pending?: unknown; value?: unknown; received?: unknown; paymentStatus?: unknown; status?: unknown }
const owed = (job: QrJob) => {
  const pending = Number(job.pending);
  const left = Number.isFinite(pending) ? pending : Number(job.value) - Number(job.received || 0);
  return job.paymentStatus === 'paid' || !Number.isFinite(left) ? 0 : Math.max(0, Math.round(left * 100) / 100);
};

export interface QrAsk {
  /** What the QR asks for; null lets the client type it. */
  amount: number | null;
  /** The job named, when the amount comes from it (owner, 2026-12-14: "ขอยอดโปรเจคที่อยากให้จ่าย"). */
  job?: { name: string; client: string; count: number };
  /** A job named that was not found, or one already paid in full. */
  missing?: string;
  paidUp?: string;
}

/** The jobs a message names: by the whole job name, else by the client (whole name or its first word). */
function namedJobs(text: string, jobs: readonly QrJob[]): { jobs: QrJob[]; words: string } | null {
  const flat = squash(text);
  const named = (value: unknown) => typeof value === 'string' && squash(value).length >= 2 && flat.includes(squash(value));
  const byName = jobs.filter(job => named(job.name)).sort((a, b) => squash(String(b.name)).length - squash(String(a.name)).length);
  if (byName.length) {
    const longest = squash(String(byName[0].name)).length;
    const same = byName.filter(job => squash(String(job.name)).length === longest);
    const open = same.filter(job => owed(job) > 0);
    return { jobs: open.length ? [open[0]] : [same[0]], words: String(byName[0].name) };
  }
  for (const job of jobs) {
    const client = typeof job.client === 'string' ? job.client.trim() : '';
    const first = client.split(/\s+/)[0] || '';
    const word = named(client) ? client : squash(first).length >= 3 && named(first) ? first : '';
    if (word) {
      const theirs = jobs.filter(other => typeof other.client === 'string' && squash(other.client).includes(squash(word)));
      return { jobs: theirs, words: word };
    }
  }
  return null;
}

const removeWords = (text: string, words: string) => {
  const at = squash(text).indexOf(squash(words));
  if (at < 0) return text;
  // Map the squashed position back onto the text with its spaces.
  let seen = 0, from = -1, to = text.length;
  for (let i = 0; i < text.length; i += 1) {
    if (/[\s​-‍﻿]/.test(text[i])) continue;
    if (seen === at && from < 0) from = i;
    seen += 1;
    if (seen === at + squash(words).length) { to = i + 1; break; }
  }
  return from < 0 ? text : `${text.slice(0, from)} ${text.slice(to)}`;
};

/** Words around a new amount right after a QR was sent: "บอกว่าขอ 2000 บาท", "เอา 2,000", "แก้เป็น 2000", "2000 บาท". */
const AGAIN_WORDS = /(?:บอกว่า|ขอ|เอา|ทำ|แก้|เปลี่ยน|เป็น|ยอด(?:เงิน)?|อีก|อัน|ใหม่|ให้|หน่อย|ที|ด้วย|เลย|นะ|ครับ|คับ|ค่ะ|คะ|จ้า|สิ|ซิ|บาท|thb|ไม่ใช่|ผิด|แทน|qr|คิว\s*อา(?:ร์)?)/giu;

/** The mark LINE's short history keeps of a QR เลขา sent with an answer (crossChannel.ts lineHistoryText). */
export const QR_SENT_MARK = '[ส่ง QR แล้ว:';
/** เลขา's last message was a QR: the rules' own reply ("QR งาน …", "QR ยอด …") or an answer that sent one. */
const wasQr = (lastReply: string) => /^QR (?:งาน |ยอด |รับเงินครับ|[^\n]* รวม \d+ งาน )/u.test(lastReply) || lastReply.includes(QR_SENT_MARK);

/** A new amount for the QR just sent (owner, 2026-12-14: "ขอคิวอาร์ 2000 บาทต่อจาก 3000 มันก็ไม่ทำให้"): only when เลขา's
 * last message was a QR and this message is an amount with nothing else but those words. */
export function parseQrFollowUp(input: string, lastReply: string | undefined): QrAsk | null {
  if (typeof input !== 'string' || input.length > 60 || !lastReply || !wasQr(lastReply)) return null;
  const text = thaiDigits(input.normalize('NFC')).replace(/\s+/g, ' ').trim();
  if (DOCUMENT.test(text) || QUESTION.test(text)) return null;
  const typed = AMOUNT.exec(text);
  if (!typed) return null;
  const left = (text.slice(0, typed.index) + ' ' + text.slice(typed.index + typed[0].length)).replace(AGAIN_WORDS, ' ').replace(/[\s.,!?ๆ~:;"“”'‘’()-]+/g, ' ').trim();
  if (left) return null;
  const amount = (Number(typed[1].replace(/,/g, '')) + (typed[2] ? Number(`0.${typed[2]}`) : 0)) * (typed[3] ? TIMES[typed[3]] : 1);
  return Number.isFinite(amount) && amount > 0 ? { amount: Math.round(amount * 100) / 100 } : null;
}

/** A request for a payment QR: the amount typed, else what the named job still has to come in, else none (the client
 * types it). Null when the message is not one: a question about QR, a complaint, or a document that should carry it. */
export function parseLineQrRequest(input: string, jobs: readonly QrJob[] = []): QrAsk | null {
  if (typeof input !== 'string' || input.length > 160) return null;
  const text = thaiDigits(input.normalize('NFC')).replace(/\s+/g, ' ').trim();
  const word = QR.exec(text);
  if (!word || DOCUMENT.test(text) || QUESTION.test(text)) return null;
  const before = text.slice(0, word.index);
  if (before.trim() && !ASK.test(before)) {
    // "ORN ทำคิวอาร์มาหน่อย" asks; "สแกน QR แล้วจ่ายไป 300" does not.
    return null;
  }
  const found = namedJobs(text, jobs);
  const rest = found ? removeWords(text, found.words) : text;
  const typed = AMOUNT.exec(rest);
  const amount = typed ? (Number(typed[1].replace(/,/g, '')) + (typed[2] ? Number(`0.${typed[2]}`) : 0)) * (typed[3] ? TIMES[typed[3]] : 1) : null;
  if (amount !== null && !(Number.isFinite(amount) && amount > 0)) return null;
  const open = found ? found.jobs.filter(one => owed(one) > 0) : [];
  const shown = open[0] ?? found?.jobs[0];
  const job = found && shown ? { name: String(shown.name || found.words), client: String(shown.client || ''), count: Math.max(1, open.length) } : undefined;
  if (amount !== null) return { amount: Math.round(amount * 100) / 100, ...(job && job.count === 1 ? { job } : {}) };
  if (found) {
    const due = Math.round(open.reduce((sum, one) => sum + owed(one), 0) * 100) / 100;
    if (due <= 0) return { amount: null, paidUp: found.words };
    return { amount: due, job };
  }
  // Nothing found and no amount: only filler may be left, so a name that matches no job is said, never guessed.
  const left = rest.replace(FILLER, ' ').replace(/[\s.,!?ๆ~:;"“”'‘’()-]+/g, ' ').trim();
  return left ? { amount: null, missing: left } : { amount: null };
}

/** The total เลขา's last message worked out, for a QR asked with no amount right after it (owner, 2026-12-15, a screenshot:
 * "10,800 + 1,000 = ฿11,800" then "ขอคิวอาร์หน่อย" got a QR with no amount). Only a total it gave: after "=", "รวม" or
 * "ขอ QR", or the amount of a QR it just sent; null when it gave none, or several different ones. */
export function totalFromReply(lastReply: string | undefined): number | null {
  if (typeof lastReply !== 'string' || !lastReply) return null;
  const text = thaiDigits(lastReply.normalize('NFC'));
  const found = new Set<number>();
  for (const match of text.matchAll(/(?:=|ยอดรวม|รวม(?:ทั้งหมด|เป็น)?|ขอ\s*QR|QR[^\n]{0,30}?ยอด|ยอด QR)\s*฿?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?!\d|[,.]\d)(?!\s*(?:งาน|รายการ|คลิป|ชิ้น|%))/giu)) {
    const value = Number(match[1].replace(/,/g, '')) + (match[2] ? Number(`0.${match[2]}`) : 0);
    if (Number.isFinite(value) && value > 0 && value <= QR_MAX_AMOUNT) found.add(Math.round(value * 100) / 100);
  }
  return found.size === 1 ? [...found][0] : null;
}

/** The QR เลขา sends with an answer in LINE (the payment_qr tool): the picture's address and its line, or why none can be made. */
export async function paymentQrFor(userId: string, amount: number | null, note?: string): Promise<{ imageUrl?: string; text: string }> {
  const reply = await lineQrMessages(await loadQrProfile(userId), { amount, ...(note ? { job: { name: note, client: '', count: 1 } } : {}) });
  const image = reply.messages.find((message): message is Extract<LineMessage, { type: 'image' }> => message.type === 'image');
  return { ...(image ? { imageUrl: image.originalContentUrl } : {}), text: reply.text };
}

let sealing: Promise<CryptoKey> | null = null;
const key = () => (sealing ??= crypto.subtle.importKey('raw', createHmac('sha256', sessionSecret()).update('qr-picture').digest(), 'AES-GCM', false, ['encrypt', 'decrypt']).catch(error => { sealing = null; throw error; }));
const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));

/** The picture's sealed address part: the QR text, the amount it shows, and the words under it (who it pays, the job). */
export async function sealQr(payload: string, amount: number | null, words: QrPictureWords = { payee: { name: '', number: '' } }): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = JSON.stringify({ a: amount, p: payload, n: words.payee.name.slice(0, 60), m: words.payee.number.slice(0, 30), j: (words.note ?? '').slice(0, 60) });
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(plain)));
  const out = new Uint8Array(12 + sealed.length); out.set(iv); out.set(sealed, 12);
  return toBase64Url(out);
}

/** What a sealed part holds, or null when it was not made here (or was changed). */
export async function openQr(token: unknown): Promise<{ payload: string; amount: number | null; words: QrPictureWords } | null> {
  if (typeof token !== 'string' || token.length < 40 || token.length > 1200 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const bytes = fromBase64Url(token);
    const plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, await key(), bytes.subarray(12)));
    if (plain.startsWith('{')) {
      const data = JSON.parse(plain) as { a: unknown; p: unknown; n: unknown; m: unknown; j: unknown };
      const text = (value: unknown) => (typeof value === 'string' ? value : '');
      if (!text(data.p).startsWith('000201')) return null;
      return { payload: text(data.p), amount: typeof data.a === 'number' ? data.a : null, words: { payee: { name: text(data.n), number: text(data.m) }, note: text(data.j) || undefined } };
    }
    // Addresses sent before the words were sealed in (2026-12-14) still open.
    const bar = plain.indexOf('|');
    const amount = plain.slice(0, bar), payload = plain.slice(bar + 1);
    if (bar < 0 || !payload.startsWith('000201')) return null;
    return { payload, amount: amount ? Number(amount) : null, words: { payee: { name: '', number: '' } } };
  } catch { return null; }
}

/** The account's business profile, read on its own (one row): where its QR pays. */
export async function loadQrProfile(userId: string): Promise<InvoiceProfile> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_documents').select('data').eq('user_id', userId).eq('id', 'issuer_profile').maybeSingle();
  if (error) throw error;
  return documentIssuer((data as { data?: unknown } | null)?.data);
}

const SET_UP = 'ไปที่ ตั้งค่า > โปรไฟล์ธุรกิจ > พร้อมเพย์สำหรับ QR รับเงิน ใส่เบอร์มือถือหรือเลขบัตรประชาชนที่ผูกพร้อมเพย์ไว้ แล้วพิมพ์ “ขอ QR 300” ได้เลยครับ';

/** Why this profile cannot make a QR yet, in เลขา's words. */
function notReady(profile: InvoiceProfile): string {
  if (usesBankQr(profile)) {
    const problem = bankQrProblem(profile.bankName, profile.bankAccount);
    const why = problem === 'bank_unsupported' ? 'ธนาคารที่บันทึกไว้ยังทำ QR ไม่ได้' : problem === 'account_length' ? 'เลขที่บัญชีที่บันทึกไว้มีจำนวนหลักไม่ถูกต้อง' : 'ยังไม่ได้ใส่ธนาคารหรือเลขที่บัญชี';
    return `ยังทำ QR ไม่ได้ครับ ${why}\n${SET_UP}`;
  }
  if (profile.promptPayId?.trim() && promptPayProblem(profile.promptPayId)) return `ยังทำ QR ไม่ได้ครับ เลขพร้อมเพย์ที่บันทึกไว้ไม่ถูกต้อง\n${SET_UP}`;
  return `ยังไม่ได้ตั้งค่า QR รับเงินครับ\n${SET_UP}`;
}

/** The reply to "ขอ QR …": the QR picture and one short line, or how to set it up. */
export async function lineQrMessages(profile: InvoiceProfile, ask: QrAsk | number | null): Promise<{ messages: LineMessage[]; text: string }> {
  const request: QrAsk = typeof ask === 'object' && ask !== null ? ask : { amount: ask };
  const amount = request.amount;
  const say = (text: string) => ({ messages: [{ type: 'text', text }] as LineMessage[], text });
  if (request.missing) return say(`ยังหางาน “${request.missing}” ไม่เจอครับ พิมพ์ชื่องานให้ตรงกับในแอป หรือพิมพ์ “ขอ QR” ตามด้วยยอด เช่น ขอ QR 1,500`);
  if (request.paidUp) return say(`งาน “${request.paidUp}” รับเงินครบแล้วครับ ถ้าจะทำ QR ยอดอื่น พิมพ์ “ขอ QR” ตามด้วยยอดได้เลย`);
  const target = promptPayOf(profile);
  if (!target) { const text = notReady(profile); return { messages: [{ type: 'text', text }], text }; }
  if (amount !== null && amount > QR_MAX_AMOUNT) {
    const text = `ยอดต่อ QR สูงสุด ${qrAmountText(QR_MAX_AMOUNT)} ครับ ลองแบ่งเป็นหลาย QR ได้เลย`;
    return { messages: [{ type: 'text', text }], text };
  }
  // The words under the QR, as on the picture the app saves (owner, 2026-12-14: "ชอบคิวอาแลบนี้มากว่า"): who it pays, then the job.
  const words: QrPictureWords = {
    payee: { name: profile.bankAccountName?.trim() || profile.name?.trim() || '', number: maskedPromptPay(target) },
    note: request.job ? (request.job.count > 1 ? `${request.job.client} · ${request.job.count} งาน` : request.job.name) : undefined,
  };
  const url = `${appOrigin()}/api/qr-picture?t=${await sealQr(promptPayPayload(target, amount ?? undefined), amount, words)}`;
  // One short line, like a person would send it (owner, 2026-12-14: "ย่นข้อความให้มันสั้นลง ... เหมือนคุยกันตัวต่อตัว").
  const money = amount !== null ? `ยอด ${qrAmountText(amount)} ` : '';
  const what = request.job ? request.job.count > 1 ? `QR ${request.job.client} รวม ${request.job.count} งาน ` : `QR งาน ${request.job.name} ` : 'QR ';
  const text = amount !== null ? `${what}${money}ครับ ส่งต่อให้ลูกค้าได้เลย` : 'QR รับเงินครับ ลูกค้าใส่ยอดเองตอนสแกน ส่งต่อได้เลย';
  return { messages: [{ type: 'image', originalContentUrl: url, previewImageUrl: url }, { type: 'text', text }], text };
}
