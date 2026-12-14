import { createHmac } from 'node:crypto';
import { appOrigin, sessionSecret } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { bankQrProblem, maskedPromptPay, promptPayOf, promptPayPayload, promptPayProblem, type PromptPayTarget } from '../../../shared/promptPay.js';
import type { InvoiceProfile } from '../../../shared/types.js';
import { documentIssuer } from './lineDocumentDraft.js';
import { qrAmountText } from './qrPicture.js';
import type { LineMessage } from './line.js';

// "ขอ QR 5,000" in LINE (owner, 2026-12-14: "กูไม่ได้ขอใบแจ้งหนี้แต่กูบอกว่าขอ QR Code ในการชำระ 5,000 บาท มันก็จะขึ้นมาให้กู
// เลย"): the QR of the account's own PromptPay number or bank account (the business profile's QR รับเงิน) with that amount,
// as a picture to forward to the client. Rules only, no model, nothing paid. The picture's address carries the QR text
// sealed with a key only the server holds (AES-GCM), so it shows no account number and cannot be made for another one.

/** The most one QR asks for: the amount field of the Thai QR standard holds up to 13 characters. */
export const QR_MAX_AMOUNT = 9_999_999.99;

const QR_WORD = '(?:qr|คิว\\s*อา(?:ร์)?)(?:\\s*(?:code|โค้ด|โค๊ด))?';
const START = new RegExp(`^(?:(?:ช่วย|รบกวน)\\s*)?(?:(?:ขอ|ทำ|สร้าง|ออก|ส่ง|เอา)\\s*)?${QR_WORD}`, 'iu');
/** A document is asked for: the document's own flow puts the QR on it. */
const DOCUMENT = /ใบ\s*(?:แจ้งหนี้|เสนอราคา|เสร็จ|กำกับ|วางบิล|ส่งของ)|invoice|quotation|receipt/iu;
/** Words that may come with "ขอ QR" and still ask for nothing else ("ขอ QR รับเงินหน่อยครับ"). */
const FILLER = /(?:ในการ|สำหรับ|เพื่อ|รับเงิน|ชำระ(?:เงิน)?|จ่าย(?:เงิน)?|โอน(?:เงิน)?|พร้อมเพย์|promptpay|ให้(?:ลูกค้า)?|ลูกค้า|หน่อย|ที|ด้วย|นะ|ครับ|คับ|ค่ะ|คะ|จ้า|จ้ะ|ยอด(?:เงิน)?|เงิน|บาท|thb|อัน|ใหม่|code|โค้ด)/giu;
const AMOUNT = /(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|K|พัน|หมื่น|แสน|ล้าน)?/u;
const TIMES: Record<string, number> = { k: 1_000, K: 1_000, พัน: 1_000, หมื่น: 10_000, แสน: 100_000, ล้าน: 1_000_000 };

const thaiDigits = (text: string) => text.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0e50));

/** A request for a payment QR, with the amount when one is given (null: the client types it). Null when the message is
 * not one: a question about QR, or a document that should carry it, goes on to the rest of เลขา. */
export function parseLineQrRequest(input: string): { amount: number | null } | null {
  if (typeof input !== 'string' || input.length > 120) return null;
  const text = thaiDigits(input.normalize('NFC')).replace(/\s+/g, ' ').trim();
  const start = START.exec(text);
  if (!start || DOCUMENT.test(text)) return null;
  const rest = text.slice(start[0].length);
  const found = AMOUNT.exec(rest);
  if (found) {
    const amount = (Number(found[1].replace(/,/g, '')) + (found[2] ? Number(`0.${found[2]}`) : 0)) * (found[3] ? TIMES[found[3]] : 1);
    return Number.isFinite(amount) && amount > 0 ? { amount: Math.round(amount * 100) / 100 } : null;
  }
  // Without an amount only filler may follow, so "QR ใช้ยังไง" stays a question.
  return rest.replace(FILLER, '').replace(/[\s.,!?ๆ~:;-]/g, '') ? null : { amount: null };
}

let sealing: Promise<CryptoKey> | null = null;
const key = () => (sealing ??= crypto.subtle.importKey('raw', createHmac('sha256', sessionSecret()).update('qr-picture').digest(), 'AES-GCM', false, ['encrypt', 'decrypt']));
const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));

/** The picture's sealed address part: the QR text and the amount it shows. */
export async function sealQr(payload: string, amount: number | null): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(`${amount ?? ''}|${payload}`)));
  const out = new Uint8Array(12 + sealed.length); out.set(iv); out.set(sealed, 12);
  return toBase64Url(out);
}

/** What a sealed part holds, or null when it was not made here (or was changed). */
export async function openQr(token: unknown): Promise<{ payload: string; amount: number | null } | null> {
  if (typeof token !== 'string' || token.length < 40 || token.length > 400 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const bytes = fromBase64Url(token);
    const plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, await key(), bytes.subarray(12)));
    const bar = plain.indexOf('|');
    const amount = plain.slice(0, bar), payload = plain.slice(bar + 1);
    if (bar < 0 || !payload.startsWith('000201')) return null;
    return { payload, amount: amount ? Number(amount) : null };
  } catch { return null; }
}

/** The account's business profile, read on its own (one row): where its QR pays. */
export async function loadQrProfile(userId: string): Promise<InvoiceProfile> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_documents').select('data').eq('user_id', userId).eq('id', 'issuer_profile').maybeSingle();
  if (error) throw error;
  return documentIssuer((data as { data?: unknown } | null)?.data);
}

const SET_UP = 'ไปที่ ตั้งค่า > โปรไฟล์ธุรกิจ > QR รับเงินเข้าทาง เลือกพร้อมเพย์หรือบัญชีธนาคาร แล้วพิมพ์ “ขอ QR 300” ได้เลยครับ';

/** Why this profile cannot make a QR yet, in เลขา's words. */
function notReady(profile: InvoiceProfile): string {
  if (profile.qrSource === 'bank') {
    const problem = bankQrProblem(profile.bankName, profile.bankAccount);
    const why = problem === 'bank_unsupported' ? 'ธนาคารที่บันทึกไว้ยังทำ QR ไม่ได้' : problem === 'account_length' ? 'เลขที่บัญชีที่บันทึกไว้มีจำนวนหลักไม่ถูกต้อง' : 'ยังไม่ได้ใส่ธนาคารหรือเลขที่บัญชี';
    return `ยังทำ QR ไม่ได้ครับ ${why}\n${SET_UP}`;
  }
  if (profile.promptPayId?.trim() && promptPayProblem(profile.promptPayId)) return `ยังทำ QR ไม่ได้ครับ เลขพร้อมเพย์ที่บันทึกไว้ไม่ถูกต้อง\n${SET_UP}`;
  return `ยังไม่ได้ตั้งค่า QR รับเงินครับ\n${SET_UP}`;
}

const payTo = (target: PromptPayTarget, profile: InvoiceProfile) => {
  const who = profile.bankAccountName?.trim() || profile.name?.trim();
  const where = target.kind === 'bank' ? `${profile.bankName.trim()} ${maskedPromptPay(target)}` : `พร้อมเพย์ ${maskedPromptPay(target)}`;
  return who ? `${where} (${who})` : where;
};

/** The reply to "ขอ QR …": the QR picture and one short card of facts, or how to set it up. */
export async function lineQrMessages(profile: InvoiceProfile, amount: number | null): Promise<{ messages: LineMessage[]; text: string }> {
  const target = promptPayOf(profile);
  if (!target) { const text = notReady(profile); return { messages: [{ type: 'text', text }], text }; }
  if (amount !== null && amount > QR_MAX_AMOUNT) {
    const text = `ยอดต่อ QR สูงสุด ${qrAmountText(QR_MAX_AMOUNT)} ครับ ลองแบ่งเป็นหลาย QR ได้เลย`;
    return { messages: [{ type: 'text', text }], text };
  }
  const url = `${appOrigin()}/api/qr-picture?t=${await sealQr(promptPayPayload(target, amount ?? undefined), amount)}`;
  // Facts as lines (owner's rule): one sentence, then one "label: value" line per fact.
  const text = [
    'QR รับเงินพร้อมแล้วครับ กดค้างที่รูปแล้วเลือกส่งต่อให้ลูกค้าได้เลย',
    `ยอด: ${amount !== null ? qrAmountText(amount) : 'ลูกค้าใส่เองในแอปธนาคาร'}`,
    `เข้า: ${payTo(target, profile)}`,
    'ก่อนส่งครั้งแรก ลองสแกนเองแล้วดูว่าชื่อผู้รับเป็นชื่อคุณนะครับ',
  ].join('\n');
  return { messages: [{ type: 'image', originalContentUrl: url, previewImageUrl: url }, { type: 'text', text }], text };
}
