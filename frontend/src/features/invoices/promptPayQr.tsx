import React, { useMemo } from 'react';
import { maskedPromptPay, promptPayOf, promptPayPayload, readPromptPay, type PromptPayTarget } from '../../../../shared/promptPay';
import { tr } from '../../i18n/tr';
import type { Invoice } from '../../../../shared/types';
import { billPromptPay, qrSquares } from './billPromptPay';

export { billPromptPay };

// The PromptPay QR drawn as plain SVG squares (shared/promptPay.ts makes the text inside it). One path, no image
// requests, so it prints, turns into a PDF and is photographed for LINE exactly like the rest of the document.

export function PromptPayQr({ target, amount, size, className, title }: { target: PromptPayTarget; amount: number; size: number; className?: string; title: string }) {
  const { size: cells, path } = useMemo(() => qrSquares(promptPayPayload(target, amount)), [target.kind, target.value, amount]);
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${cells} ${cells}`} role="img" aria-label={title} shapeRendering="crispEdges">
      <rect width={cells} height={cells} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** The line under the PromptPay field: whether the number makes a QR, which number a bill will use, or what to type. */
export function promptPayHint(issuer: Pick<Invoice['issuer'], 'bankName' | 'bankAccount' | 'promptPayId'>): { tone: 'ok' | 'error' | 'muted'; text: string; empty: boolean; number?: string } {
  const typed = issuer.promptPayId?.trim();
  if (typed) {
    const target = readPromptPay(typed);
    return target
      ? { tone: 'ok', text: tr("ใบแจ้งหนี้จะมี QR พร้อมเพย์ {0} ให้ลูกค้าสแกนจ่าย", maskedPromptPay(target)), empty: false, number: maskedPromptPay(target) }
      : { tone: 'error', text: tr("ยังใช้ทำ QR ไม่ได้ กรุณาใส่เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน/เลขผู้เสียภาษี 13 หลัก"), empty: false };
  }
  const fromAccount = promptPayOf(issuer);
  return fromAccount
    ? { tone: 'ok', text: tr("ตอนนี้ใช้เลขพร้อมเพย์ในช่องเลขที่บัญชีทำ QR บนใบแจ้งหนี้"), empty: false }
    : { tone: 'muted', text: tr("ไม่บังคับ ใส่แล้วใบแจ้งหนี้จะมี QR ให้ลูกค้าสแกนจ่ายได้ทันที"), empty: true };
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

/** The QR as a picture to keep (PNG): the QR big enough to scan from a photo, with the amount, the account name and the
 * bill number under it, so the client can pick it in their bank app and still see what it pays. */
export async function promptPayPicture(bill: { target: PromptPayTarget; amount: number }, words: { title: string; amount: string; payee: string; document: string }): Promise<Blob> {
  const { size, path } = qrSquares(promptPayPayload(bill.target, bill.amount), 3);
  const cell = Math.floor(640 / size);
  const qrSide = cell * size;
  const width = qrSide + 96;
  const height = qrSide + 300;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.fillStyle = '#FFFFFF'; context.fillRect(0, 0, width, height);
  const font = '"IBM Plex Sans Thai", "Noto Sans Thai", sans-serif';
  context.fillStyle = '#1C1917'; context.textAlign = 'center';
  context.font = `600 34px ${font}`; context.fillText(words.title, width / 2, 70);
  context.save(); context.translate(48, 104); context.scale(cell, cell); context.fill(new Path2D(path)); context.restore();
  context.font = `700 40px ${font}`; context.fillText(words.amount, width / 2, 104 + qrSide + 70);
  context.font = `500 28px ${font}`; context.fillStyle = '#57534E';
  context.fillText(words.payee, width / 2, 104 + qrSide + 122, width - 48);
  if (words.document) context.fillText(words.document, width / 2, 104 + qrSide + 166, width - 48);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('png')), 'image/png'));
}
