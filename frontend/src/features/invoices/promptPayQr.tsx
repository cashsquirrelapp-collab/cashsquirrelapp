import React, { useMemo } from 'react';
import { maskedPromptPay, promptPayOf, promptPayPayload, readPromptPay, type PromptPayTarget } from '../../../../shared/promptPay';
import { tr } from '../../i18n/tr';
import type { Invoice } from '../../../../shared/types';
import { billPromptPay, qrDrawing } from './billPromptPay';
import { LOGO_MARK } from '../../components/brand/logoMark';

export { billPromptPay };

// The PromptPay QR as inline SVG (shared/promptPay.ts makes the text inside it; billPromptPay.ts the shapes). Paths
// only, no image requests, so it prints, turns into a PDF and is photographed for LINE exactly like the rest of the page.
const INK = '#1C1917';
const ORANGE = '#E65F2B';

export function PromptPayQr({ target, amount, size, margin, className, title }: { target: PromptPayTarget; amount: number; size: number; margin?: number; className?: string; title: string }) {
  const drawing = useMemo(() => qrDrawing(promptPayPayload(target, amount), margin), [target.kind, target.value, amount, margin]);
  const { mark } = drawing;
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${drawing.size} ${drawing.size}`} role="img" aria-label={title}>
      <rect width={drawing.size} height={drawing.size} fill="#fff" />
      <path d={drawing.modules} fill={INK} />
      <path d={drawing.eyes} fill={INK} fillRule="evenodd" />
      <path d={drawing.badge} fill={ORANGE} />
      <path d={LOGO_MARK} fill="#fff" fillRule="evenodd" transform={`translate(${mark.x} ${mark.y}) scale(${mark.scale})`} />
    </svg>
  );
}

/** The brand mark on its own, orange, for the heading above a QR. */
export function PromptPayMark({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 1000 1000" aria-hidden="true" focusable="false"><path d={LOGO_MARK} fill={ORANGE} fillRule="evenodd" /></svg>;
}

/** The line under the PromptPay field: whether the number makes a QR, which number a bill will use, or what to type. */
export function promptPayHint(issuer: Pick<Invoice['issuer'], 'bankName' | 'bankAccount' | 'promptPayId'>): { tone: 'ok' | 'error' | 'muted'; text: string; empty: boolean; number?: string } {
  const typed = issuer.promptPayId?.trim();
  if (typed) {
    const target = readPromptPay(typed);
    return target
      ? { tone: 'ok', text: tr("ใบเสนอราคาและใบแจ้งหนี้จะมี QR พร้อมเพย์ {0} ให้ลูกค้าสแกนจ่าย", maskedPromptPay(target)), empty: false, number: maskedPromptPay(target) }
      : { tone: 'error', text: tr("ยังใช้ทำ QR ไม่ได้ กรุณาใส่เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน/เลขผู้เสียภาษี 13 หลัก"), empty: false };
  }
  const fromAccount = promptPayOf(issuer);
  return fromAccount
    ? { tone: 'ok', text: tr("ตอนนี้ใช้เลขพร้อมเพย์ในช่องเลขที่บัญชีทำ QR บนใบเสนอราคาและใบแจ้งหนี้"), empty: false }
    : { tone: 'muted', text: tr("ไม่บังคับ ใส่แล้วใบเสนอราคาและใบแจ้งหนี้จะมี QR ให้ลูกค้าสแกนจ่ายได้ทันที"), empty: true };
}

/** The hint's words, keeping the masked number on one line (it broke at its dashes on phones). */
export function HintWords({ hint }: { hint: ReturnType<typeof promptPayHint> }) {
  if (!hint.number || !hint.text.includes(hint.number)) return <>{hint.text}</>;
  const [before, after] = hint.text.split(hint.number);
  return <>{before}<span style={{ whiteSpace: 'nowrap' }}>{hint.number}</span>{after}</>;
}

/** The PromptPay hint as text for the computer forms: muted, or expense red with how to fix it. */
export function PromptPayHintText({ issuer }: { issuer: Parameters<typeof promptPayHint>[0] }) {
  const hint = promptPayHint(issuer);
  return <span className={hint.tone === 'error' ? 'text-[#C43A3A] dark:text-[#F19A9A]' : 'text-brand-muted'} role={hint.tone === 'error' ? 'alert' : undefined} data-testid="promptpay-hint"><HintWords hint={hint} /></span>;
}

/** The QR as a picture to keep (PNG), laid out like the card on the client's page: the mark and title, the QR big
 * enough to scan from a photo, the amount, who it pays and the bill number, so the client can pick it in their bank
 * app and still see what it pays. */
export async function promptPayPicture(bill: { target: PromptPayTarget; amount: number }, words: { title: string; amount: string; payee: string; document: string }): Promise<Blob> {
  const drawing = qrDrawing(promptPayPayload(bill.target, bill.amount));
  const font = '"IBM Plex Sans Thai", "Noto Sans Thai", sans-serif';
  await Promise.all([`600 32px ${font}`, `700 64px ${font}`, `500 28px ${font}`].map(spec => document.fonts?.load(spec).catch(() => undefined)));
  const width = 720, side = 600, left = (width - side) / 2, qrTop = 128;
  const amountY = qrTop + side + 84, payeeY = amountY + 54, ruleY = payeeY + 36, documentY = ruleY + 52;
  const height = documentY + 52;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.fillStyle = '#FFFFFF'; context.fillRect(0, 0, width, height);
  // The mark and the title, centred as one line.
  context.font = `600 32px ${font}`;
  const markSide = 40, gap = 14;
  const titleWidth = context.measureText(words.title).width;
  const lineLeft = (width - markSide - gap - titleWidth) / 2;
  context.save(); context.translate(lineLeft, 46); context.scale(markSide / 1000, markSide / 1000);
  context.fillStyle = ORANGE; context.fill(new Path2D(LOGO_MARK), 'evenodd'); context.restore();
  context.fillStyle = INK; context.textAlign = 'left'; context.textBaseline = 'alphabetic';
  context.fillText(words.title, lineLeft + markSide + gap, 78);
  // The QR, drawn from the same shapes as the SVG.
  context.save(); context.translate(left, qrTop); context.scale(side / drawing.size, side / drawing.size);
  context.fillStyle = INK; context.fill(new Path2D(drawing.modules)); context.fill(new Path2D(drawing.eyes), 'evenodd');
  context.fillStyle = ORANGE; context.fill(new Path2D(drawing.badge));
  context.translate(drawing.mark.x, drawing.mark.y); context.scale(drawing.mark.scale, drawing.mark.scale);
  context.fillStyle = '#FFFFFF'; context.fill(new Path2D(LOGO_MARK), 'evenodd');
  context.restore();
  context.textAlign = 'center';
  context.fillStyle = INK; context.font = `700 64px ${font}`; context.fillText(words.amount, width / 2, amountY, width - 64);
  context.fillStyle = '#57534E'; context.font = `500 28px ${font}`; context.fillText(words.payee, width / 2, payeeY, width - 64);
  context.fillStyle = '#EEE9E3'; context.fillRect(left, ruleY, side, 2);
  if (words.document) { context.fillStyle = '#78716C'; context.font = `500 26px ${font}`; context.fillText(words.document, width / 2, documentY, width - 64); }
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('png')), 'image/png'));
}
