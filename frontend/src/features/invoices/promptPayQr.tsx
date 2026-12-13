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
  // No margin inside the drawing: the QR fills its square exactly, so its edges line up with the rule and the text under it
  // (owner, 2026-12-13: "ไม่ค่อยเต็ม เหมือนมันแค่ซูม"). The white around it is the quiet zone bank apps need (over 4 modules).
  const drawing = qrDrawing(promptPayPayload(bill.target, bill.amount), 0);
  const font = '"IBM Plex Sans Thai", "Noto Sans Thai", sans-serif';
  await Promise.all([`600 32px ${font}`, `700 76px ${font}`, `500 28px ${font}`].map(spec => document.fonts?.load(spec).catch(() => undefined)));
  const width = 720, pad = 60, side = width - pad * 2, qrTop = 132;
  const amountY = qrTop + side + 104, payeeY = amountY + 56, ruleY = payeeY + 40, documentY = ruleY + 56;
  const height = documentY + 56;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.fillStyle = '#FFFFFF'; context.fillRect(0, 0, width, height);
  context.textAlign = 'left'; context.textBaseline = 'alphabetic';
  // Every line centred by measuring it, never with textAlign 'center' and a max width: Safari and LINE's browser drew those
  // from the middle to the right edge, cutting off the amount and the payee (owner's screenshot, 2026-12-13). A line wider
  // than the QR gets a smaller font instead.
  const centred = (text: string, weight: number, size: number, y: number, color: string) => {
    context.font = `${weight} ${size}px ${font}`;
    const measured = context.measureText(text).width;
    const fit = measured > side ? Math.floor(size * side / measured) : size;
    context.font = `${weight} ${fit}px ${font}`;
    context.fillStyle = color;
    context.fillText(text, Math.round((width - context.measureText(text).width) / 2), y);
  };
  // The mark and the title, centred as one line.
  context.font = `600 32px ${font}`;
  const markSide = 40, gap = 14;
  const titleWidth = context.measureText(words.title).width;
  const lineLeft = Math.round((width - markSide - gap - titleWidth) / 2);
  context.save(); context.translate(lineLeft, 48); context.scale(markSide / 1000, markSide / 1000);
  context.fillStyle = ORANGE; context.fill(new Path2D(LOGO_MARK), 'evenodd'); context.restore();
  context.fillStyle = INK; context.fillText(words.title, lineLeft + markSide + gap, 80);
  // The QR, drawn from the same shapes as the SVG.
  context.save(); context.translate(pad, qrTop); context.scale(side / drawing.size, side / drawing.size);
  context.fillStyle = INK; context.fill(new Path2D(drawing.modules)); context.fill(new Path2D(drawing.eyes), 'evenodd');
  context.fillStyle = ORANGE; context.fill(new Path2D(drawing.badge));
  context.translate(drawing.mark.x, drawing.mark.y); context.scale(drawing.mark.scale, drawing.mark.scale);
  context.fillStyle = '#FFFFFF'; context.fill(new Path2D(LOGO_MARK), 'evenodd');
  context.restore();
  centred(words.amount, 700, 76, amountY, INK);
  centred(words.payee, 500, 28, payeeY, '#57534E');
  context.fillStyle = '#EEE9E3'; context.fillRect(pad, ruleY, side, 2);
  if (words.document) centred(words.document, 500, 26, documentY, '#78716C');
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('png')), 'image/png'));
}
