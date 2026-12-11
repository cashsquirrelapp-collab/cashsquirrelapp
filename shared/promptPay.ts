// PromptPay QR on bills (owner, 2026-12-11: "เพิ่ม QR code ใส่ก็ดีนะ"). The Thai QR Payment standard (EMVCo
// merchant-presented QR, PromptPay credit transfer AID A000000677010111) for the issuer's own PromptPay number, with the
// bill's amount filled in. The client scans it in any Thai bank app and the money goes straight into the issuer's
// account: Krarok never holds it and charges nothing.

import type { InvoiceProfile } from './types.js';

export type PromptPayKind = 'phone' | 'id' | 'ewallet';
export interface PromptPayTarget { kind: PromptPayKind; value: string }

const onlyDigits = (input: string) => input.replace(/[^0-9]/g, '');

/** A Thai citizen ID or tax ID (13 digits) whose last digit checks out, so a mistyped number never becomes a QR. */
export function validThaiId(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(digits[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

/** Reads what a person typed as their PromptPay number: a mobile number (0812345678, 081-234-5678, +66 81 234 5678),
 * a citizen or tax ID (13 digits), or an e-wallet ID (15 digits). Anything else is not a PromptPay number. */
export function readPromptPay(input: string | null | undefined): PromptPayTarget | null {
  if (typeof input !== 'string') return null;
  const digits = onlyDigits(input);
  if (/^0[689]\d{8}$/.test(digits)) return { kind: 'phone', value: digits };
  if (/^66[689]\d{8}$/.test(digits)) return { kind: 'phone', value: `0${digits.slice(2)}` };
  if (validThaiId(digits)) return { kind: 'id', value: digits };
  if (/^\d{15}$/.test(digits)) return { kind: 'ewallet', value: digits };
  return null;
}

/** The PromptPay number a bill uses: the one saved for it, or, for people who already wrote "พร้อมเพย์" as their bank,
 * the number in their account field. A saved number that does not read as PromptPay gives no QR (never a guess). */
export function promptPayOf(issuer: Pick<InvoiceProfile, 'bankName' | 'bankAccount'> & { promptPayId?: string } | null | undefined): PromptPayTarget | null {
  if (!issuer) return null;
  if (issuer.promptPayId?.trim()) return readPromptPay(issuer.promptPayId);
  return /พร้อมเพย์|prompt\s*pay/i.test(issuer.bankName || '') ? readPromptPay(issuer.bankAccount) : null;
}

/** The number as people read it, hiding the middle: 081-xxx-5678, x-xxxx-xxxxx-12-3. */
export function maskedPromptPay(target: PromptPayTarget): string {
  const v = target.value;
  if (target.kind === 'phone') return `${v.slice(0, 3)}-xxx-${v.slice(6)}`;
  if (target.kind === 'id') return `x-xxxx-xxxxx-${v.slice(10, 12)}-${v.slice(12)}`;
  return `${'x'.repeat(11)}${v.slice(11)}`;
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, start 0xFFFF), as four upper-case hex digits: the QR's own check value. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** The text inside the QR. With an amount (in baht, above 0) the bank app fills it in; without one the client types it. */
export function promptPayPayload(target: PromptPayTarget, amount?: number): string {
  const account = target.kind === 'phone' ? field('01', `0066${target.value.slice(1)}`)
    : target.kind === 'id' ? field('02', target.value)
      : field('03', target.value);
  // toFixed first so 4.225 (422.49999… in floating point) rounds to 4.23 like the document's own totals.
  const cents = typeof amount === 'number' && Number.isFinite(amount) ? Math.round(Number((amount * 100).toFixed(6))) : 0;
  const money = cents > 0 ? field('54', (cents / 100).toFixed(2)) : '';
  const body = field('00', '01') + field('01', money ? '12' : '11') + field('29', field('00', 'A000000677010111') + account)
    + field('58', 'TH') + field('53', '764') + money + '6304';
  return body + crc16(body);
}
