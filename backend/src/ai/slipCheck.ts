import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
import { bankFromText, type SlipBank } from '../../../shared/slipAccounts.js';
import type { ChatFile } from './types.js';

// A first check of a transfer slip (owner, 2026-12-05: "ตรวจสลิปได้ไหมว่าอันนี้คือสลิปปลอมหรือสลิปจริง ... ถ้าสลิปปลอมเราก็จะบอก
// เตือน"; levels 1 and 2, no paid service). Every Thai bank prints a small verification QR on its slips: the sending bank's
// code and the transaction's reference. Read here, with no outside call:
// - no such QR on a bank's slip, or a QR that is not one: a warning;
// - the bank in the QR not the bank printed on the slip: a warning (a slip edited from another bank's);
// - its reference: kept for the duplicate check when the slip prints none.
// What it cannot see: an amount changed on the picture (the QR carries no amount). It never says a slip is genuine: the
// words are "ตรวจเบื้องต้น" and "น่าสงสัย" only. Checking with the bank itself is level 3, not built.

/** Thai bank codes as the slip QR carries them (the sending bank). Wallets and card companies print no such QR. */
export const SLIP_QR_BANKS: Record<string, SlipBank> = {
  '002': 'BBL', '004': 'KBANK', '006': 'KTB', '011': 'TTB', '014': 'SCB', '017': 'CITI', '020': 'SCBT', '022': 'CIMB', '024': 'UOB',
  '025': 'BAY', '030': 'GSB', '031': 'HSBC', '033': 'GHB', '034': 'BAAC', '035': 'EXIM', '066': 'ISBT', '067': 'TISCO', '069': 'KKP',
  '070': 'ICBC', '071': 'TCRB', '073': 'LHBANK', '098': 'SMED',
};
const BANKS_WITH_QR = new Set<string>(Object.values(SLIP_QR_BANKS));

export type SlipQr = { bank: SlipBank | null; bankCode: string; ref: string };
/** What the picture showed: a slip QR, another QR, no QR found, or nothing read (not a JPEG, too large, broken). */
export type QrLook = { found: 'slip'; qr: SlipQr } | { found: 'other' } | { found: 'none' } | { found: 'unknown' };

/** EMV-style tag-length-value fields: "00" + "06" + "000001" …; null when the text is not made of them. */
function fields(text: string): Map<string, string> | null {
  const out = new Map<string, string>();
  let at = 0;
  while (at < text.length) {
    const tag = text.slice(at, at + 2);
    const size = Number(text.slice(at + 2, at + 4));
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(text.slice(at + 2, at + 4)) || at + 4 + size > text.length) return null;
    out.set(tag, text.slice(at + 4, at + 4 + size));
    at += 4 + size;
  }
  return out;
}

/** The slip verification QR: tag 00 holds the API id (000001), the sending bank (01) and the reference (02); tag 51 is TH. */
export function parseSlipQr(text: string): SlipQr | null {
  const top = fields(text.trim());
  const inner = top?.get('00') ? fields(top.get('00')!) : null;
  const bankCode = inner?.get('01') ?? '';
  const ref = (inner?.get('02') ?? '').toUpperCase();
  if (!inner || inner.get('00') !== '000001' || !/^\d{3}$/.test(bankCode) || !/^[0-9A-Z]{6,40}$/.test(ref)) return null;
  if (top!.has('51') && top!.get('51') !== 'TH') return null;
  return { bank: SLIP_QR_BANKS[bankCode] ?? null, bankCode, ref };
}

const MAX_PIXELS = 16_000_000;
const QR_WIDTH = 1400;

/** Reads the QR on a slip picture (JPEG: every picture from LINE, and the chat's redrawn ones). Costs ~0.1–0.2 s of CPU. */
export function lookForSlipQr(file: Pick<ChatFile, 'mimeType' | 'data'>): QrLook {
  if (file.mimeType !== 'image/jpeg') return { found: 'unknown' };
  try {
    const bytes = Buffer.from(file.data, 'base64');
    const image = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 160 });
    if (image.width * image.height > MAX_PIXELS) return { found: 'unknown' };
    // A large photo is read at about 1,400 px wide: a slip's QR stays sharp, and the work stays small.
    const step = Math.max(1, Math.floor(image.width / QR_WIDTH));
    let pixels = new Uint8ClampedArray(image.data.buffer, image.data.byteOffset, image.data.byteLength);
    let width = image.width, height = image.height;
    if (step > 1) {
      width = Math.floor(image.width / step); height = Math.floor(image.height / step);
      const small = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
        const from = ((y * step) * image.width + x * step) * 4, to = (y * width + x) * 4;
        small[to] = pixels[from]; small[to + 1] = pixels[from + 1]; small[to + 2] = pixels[from + 2]; small[to + 3] = 255;
      }
      pixels = small;
    }
    const code = jsQR(pixels, width, height);
    if (!code?.data) return { found: 'none' };
    const qr = parseSlipQr(code.data);
    return qr ? { found: 'slip', qr } : { found: 'other' };
  } catch {
    return { found: 'unknown' };
  }
}

const BANK_SHORT: Partial<Record<SlipBank, string>> = { BBL: 'กรุงเทพ', KBANK: 'กสิกรไทย', KTB: 'กรุงไทย', TTB: 'ttb', SCB: 'ไทยพาณิชย์', BAY: 'กรุงศรี',
  GSB: 'ออมสิน', GHB: 'ธอส.', BAAC: 'ธ.ก.ส.', UOB: 'UOB', CIMB: 'CIMB', KKP: 'เกียรตินาคินภัทร', TISCO: 'ทิสโก้', LHBANK: 'LH Bank' };
const bankName = (bank: SlipBank) => BANK_SHORT[bank] ?? bank;

/**
 * The warnings a slip earns from its QR (none when nothing looks wrong, or when nothing could be checked). `printedBank`:
 * the sending bank as printed on the slip (the model copies it; the bank comes from the fixed table, never a guess).
 */
export function slipWarnings(look: QrLook, printedBank: string): string[] {
  const printed = bankFromText(printedBank);
  if (look.found === 'unknown') return [];
  if (look.found === 'slip') {
    if (printed && look.qr.bank && printed !== look.qr.bank) return [`ธนาคารใน QR ตรวจสอบ (${bankName(look.qr.bank)}) ไม่ตรงกับที่พิมพ์บนสลิป (${bankName(printed)}) สลิปอาจถูกแก้ไข ตรวจยอดในแอปธนาคารก่อนยืนยัน`];
    return [];
  }
  // Wallets and card companies print no bank QR: nothing to check on theirs, nor when the slip names no bank.
  if (!printed || !BANKS_WITH_QR.has(printed)) return [];
  return look.found === 'other'
    ? ['QR บนสลิปนี้ไม่ใช่ QR ตรวจสอบของธนาคาร สลิปอาจไม่ใช่ของจริง ตรวจยอดในแอปธนาคารก่อนยืนยัน']
    : ['ไม่พบ QR ตรวจสอบของธนาคารบนสลิปนี้ ตรวจยอดในแอปธนาคารก่อนยืนยัน'];
}

/** The card row a warning becomes (the LINE slip save leaves such a card to the person: lineSlipSave.ts). */
export const SLIP_CHECK_LABEL = 'ตรวจสลิป';
