import React, { useMemo, useState } from 'react';
import { ImageDown, ScanLine, XCircle } from 'lucide-react';
import { BANK_QR_ON, usesBankQr, bankQrProblem, bankQrTarget, maskedPromptPay, promptPayOf, promptPayPayload, promptPayProblem, readPromptPay, type PromptPayTarget, type QrProblem } from '../../../../shared/promptPay';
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

type HintIssuer = Pick<Invoice['issuer'], 'bankName' | 'bankAccount' | 'promptPayId' | 'qrSource'>;
export interface QrHint { tone: 'ok' | 'error' | 'muted'; text: string; empty: boolean; number?: string; target?: PromptPayTarget }

/** How to fix a number that cannot make a QR (owner, 2026-12-14: a wrong number is refused at once, saying why). */
function problemWords(problem: QrProblem): string {
  switch (problem) {
    case 'phone_prefix': return tr("เบอร์มือถือต้องขึ้นต้นด้วย 06, 08 หรือ 09");
    case 'phone_length': return tr("เบอร์มือถือต้องมี 10 หลัก");
    case 'id_check': return tr("เลขบัตรประชาชนหรือเลขผู้เสียภาษีไม่ถูกต้อง กรุณาตรวจสอบทีละหลัก");
    case 'bank_missing': return tr("กรุณาเลือกธนาคารของบัญชีรับเงินก่อน");
    case 'bank_unsupported': return tr("ธนาคารนี้ยังทำ QR ไม่ได้ กรุณาใช้พร้อมเพย์แทน");
    case 'account_missing': return tr("กรุณาใส่เลขที่บัญชีรับเงินก่อน");
    case 'account_length': return tr("เลขที่บัญชีต้องมี 10 ถึง 15 หลัก");
    default: return tr("ต้องเป็นเบอร์มือถือ 10 หลัก เลขบัตรประชาชนหรือเลขผู้เสียภาษี 13 หลัก หรือเลข e-Wallet 15 หลัก");
  }
}

/** The line under the QR field: the QR is ready (and where it pays), refused with how to fix it, or what to type. */
export function promptPayHint(issuer: HintIssuer): QrHint {
  if (usesBankQr(issuer)) {
    const problem = bankQrProblem(issuer.bankName, issuer.bankAccount);
    if (problem) return { tone: 'error', text: problemWords(problem), empty: false };
    const target = bankQrTarget(issuer.bankName, issuer.bankAccount)!;
    return { tone: 'ok', text: tr("ใบเสนอราคาและใบแจ้งหนี้จะมี QR โอนเข้าบัญชี {0} ให้ลูกค้าสแกนจ่าย", maskedPromptPay(target)), empty: false, number: maskedPromptPay(target), target };
  }
  const typed = issuer.promptPayId?.trim();
  if (typed) {
    const target = readPromptPay(typed);
    return target
      ? { tone: 'ok', text: tr("ใบเสนอราคาและใบแจ้งหนี้จะมี QR พร้อมเพย์ {0} ให้ลูกค้าสแกนจ่าย", maskedPromptPay(target)), empty: false, number: maskedPromptPay(target), target }
      : { tone: 'error', text: problemWords(promptPayProblem(typed) ?? 'length'), empty: false };
  }
  const fromAccount = promptPayOf(issuer);
  return fromAccount
    ? { tone: 'ok', text: tr("ตอนนี้ใช้เลขพร้อมเพย์ในช่องเลขที่บัญชีทำ QR บนใบเสนอราคาและใบแจ้งหนี้"), empty: false, target: fromAccount }
    : { tone: 'muted', text: tr("ไม่บังคับ ใส่แล้วใบเสนอราคาและใบแจ้งหนี้จะมี QR ให้ลูกค้าสแกนจ่ายได้ทันที"), empty: true };
}

/** The hint's words, keeping the masked number on one line (it broke at its dashes on phones). A refused number
 * starts with "ปฏิเสธ" (owner's word, 2026-12-14). */
export function HintWords({ hint }: { hint: QrHint }) {
  const refused = hint.tone === 'error' ? <><b className="qr-refused">{tr("ปฏิเสธ")}</b>{' '}</> : null;
  if (!hint.number || !hint.text.includes(hint.number)) return <>{refused}{hint.text}</>;
  const [before, after] = hint.text.split(hint.number);
  return <>{before}<span style={{ whiteSpace: 'nowrap' }}>{hint.number}</span>{after}</>;
}

/** The QR hint as text for the computer forms: muted, or expense red with how to fix it. */
export function PromptPayHintText({ issuer }: { issuer: HintIssuer }) {
  const hint = promptPayHint(issuer);
  return <span className={hint.tone === 'error' ? 'text-[#C43A3A] dark:text-[#F19A9A]' : 'text-brand-muted'} role={hint.tone === 'error' ? 'alert' : undefined} data-testid="promptpay-hint"><HintWords hint={hint} /></span>;
}

/** Where the QR sends the money: the PromptPay number, or the bank account typed above (owner, 2026-12-14). */
/** The QR on bills is PromptPay only (owner, 2026-12-14: "แค่พิมพ์รีมาร์กว่าอันนี้เป็นของแบบพร้อมเพย์"); a bank-account QR scans but cannot be paid. */
export function PromptPayOnlyNote() {
  return <p className="qr-only">{tr("หมายเหตุ: QR รับเงินใช้ได้กับพร้อมเพย์เท่านั้น")}</p>;
}

export function QrSourceSwitch({ value, onChange, phone = false }: { value: Invoice['issuer']['qrSource']; onChange: (source: 'promptpay' | 'bank') => void; phone?: boolean }) {
  if (!BANK_QR_ON) return null;
  const current = value === 'bank' ? 'bank' : 'promptpay';
  return (
    <div className={`qr-source${phone ? ' is-phone' : ''}`} role="radiogroup" aria-label={tr("QR รับเงินเข้าทาง")}>
      {(['promptpay', 'bank'] as const).map(source => (
        <button key={source} type="button" role="radio" aria-checked={current === source} className={current === source ? 'is-on' : ''} onClick={() => onChange(source)}>
          {source === 'bank' ? tr("บัญชีธนาคาร") : tr("พร้อมเพย์")}
        </button>
      ))}
    </div>
  );
}

/** Check before the first real use (owner, 2026-12-14: "ให้ลูกค้าลองสแกนดูก่อนว่าเป็นเลขบัญชีของตัวเองจริงๆไหม"): a QR with
 * no amount to scan in the person's own bank app, where the receiver's name shows before anything is paid. On a phone the
 * picture is saved and picked from the bank app's photo scan. */
export function QrCheck({ issuer, phone = false }: { issuer: HintIssuer; phone?: boolean }) {
  const hint = promptPayHint(issuer);
  const [problem, setProblem] = useState('');
  if (hint.tone !== 'ok' || !hint.target) return null;
  const target = hint.target;
  const save = async () => {
    setProblem('');
    try {
      const picture = await promptPayPicture({ target, amount: 0 }, { title: tr("QR ทดสอบ"), amount: tr("สแกนดูชื่อผู้รับ"), payee: maskedPromptPay(target), document: tr("ไม่ต้องกดโอน") });
      const file = new File([picture], 'krarok-qr-test.png', { type: 'image/png' });
      if (window.matchMedia?.('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => undefined);
      else { const url = URL.createObjectURL(picture); const link = document.createElement('a'); link.href = url; link.download = file.name; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch { setProblem(tr("บันทึกรูป QR ไม่สำเร็จ กรุณาลองใหม่")); }
  };
  return (
    <div className={`qr-check${phone ? ' is-phone' : ''}`} data-testid="qr-check">
      <PromptPayQr target={target} amount={0} size={phone ? 76 : 88} margin={2} className="qr-check-code" title={tr("QR ทดสอบ")} />
      <div className="qr-check-words">
        <p className="qr-check-title"><ScanLine size={15} aria-hidden="true" />{tr("ตรวจชื่อผู้รับก่อนใช้จริง")}</p>
        <p className="qr-check-text">{phone
          ? tr("บันทึกรูป QR นี้ แล้วเปิดแอปธนาคาร เลือกสแกนจากรูปภาพ ดูว่าชื่อผู้รับเป็นชื่อคุณ ไม่ต้องกดโอน")
          : tr("สแกน QR นี้ด้วยแอปธนาคารของคุณ แล้วดูว่าชื่อผู้รับเป็นชื่อคุณ ไม่ต้องกดโอน")}</p>
        <button type="button" className="qr-check-save" onClick={() => void save()}><ImageDown size={15} aria-hidden="true" />{tr("บันทึกรูป QR ทดสอบ")}</button>
        {problem ? <p className="qr-check-problem" role="alert"><XCircle size={14} aria-hidden="true" />{problem}</p> : null}
      </div>
    </div>
  );
}

/** Words for where a QR pays, for the line beside it on a document and the client page. */
export const qrPayWords = (target: PromptPayTarget) => target.kind === 'bank'
  ? { scan: tr("สแกนจ่ายด้วยแอปธนาคาร"), title: tr("ชำระเงินด้วย QR"), label: (amount: string) => tr("QR ชำระเงิน {0} บาท", amount) }
  : { scan: tr("สแกนจ่ายด้วยพร้อมเพย์"), title: tr("ชำระเงินด้วยพร้อมเพย์"), label: (amount: string) => tr("QR พร้อมเพย์ {0} บาท", amount) };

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
