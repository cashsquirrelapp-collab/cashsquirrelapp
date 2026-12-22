// The document examples on the landing's plan cards, drawn with the app's own sheet (<DocumentA4/>, the same drawing
// as the PDF, the client's link and the picture in LINE): a quotation, an invoice and a receipt; the same sheet in each
// brand colour the app offers; and the client's sign-off link (/q/<code>, QuoteApprovalPage) from typing a name to the
// signature landing on the quotation (owner, 2026-12-08: "เอาเอกสารจริงๆของเรามาใส่ ... ส่งลิงก์ให้คนอื่นเซ็นได้").
// Loaded only when one of these examples is opened, so the landing itself stays light.
import React from 'react';
import { Check, CheckCircle2, Lock } from 'lucide-react';
import type { DocumentType, Invoice } from '../../../../../shared/types';
import { DOCUMENT_COLORS } from '../../../../../shared/documentColors';
import { quoteRevision } from '../../../../../shared/quoteApproval';
import { A4_WIDTH_PX, DOCUMENT_CSS, DOCUMENT_FONT_URL, DocumentA4 } from '../../invoices/DocumentA4';
import { tr } from '../../../i18n/tr';

const svg = (body: string, w: number, h: number) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
/** A made-up studio's mark, so no real business is shown. */
const LOGO = svg('<circle cx="60" cy="60" r="56" fill="#1F1B18"/><text x="60" y="74" font-family="Georgia,serif" font-size="40" font-weight="700" fill="#fff" text-anchor="middle">PS</text>', 120, 120);
/** The signature the example client draws (also animated on the sign page). */
const SIGN_PATH = 'M14 62c10-22 22-40 30-38 9 2-8 40-2 42 7 2 16-30 24-30 7 0 1 26 8 26 6 0 12-18 18-18 5 0 4 14 10 14 8 0 14-12 22-16 6-3 10 4 16 2 8-3 14-10 24-12';
const SIGNATURE = svg(`<path d="${SIGN_PATH}" fill="none" stroke="#1F1B18" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`, 200, 90);

const ISSUER = {
  name: 'ปาร์ค สตูดิโอ', address: '88/12 ถนนสุขุมวิท แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพฯ 10110', phone: '081-234-5678', email: 'hello@parkstudio.example',
  taxId: '0105566001234', bankName: 'กสิกรไทย', bankAccount: '123-4-56789-0', bankAccountName: 'บจก. ปาร์ค สตูดิโอ',
};
const ITEMS = [
  { id: 'a', description: 'ถ่ายภาพสินค้า', detail: 'ถ่ายในสตูดิโอ 20 ภาพ พร้อมรีทัช', quantity: 1, unit: 'งาน', price: 12000 },
  { id: 'b', description: 'ตัดต่อคลิปรีวิว', detail: 'ความยาว 60 วินาที แนวตั้ง', quantity: 2, unit: 'คลิป', price: 3500 },
  { id: 'c', description: 'ค่าเดินทางและอุปกรณ์', quantity: 1, unit: 'งาน', price: 1500 },
];
const NUMBERS: Record<string, string> = { quotation: 'QT-2569-0012', invoice: 'INV-2569-0034', receipt: 'RE-2569-0029' };

function sample(type: DocumentType, extra: { docColor?: string; logo?: boolean; signed?: boolean } = {}): Invoice {
  const invoice: Invoice = {
    id: `landing-${type}`, documentType: type, documentNo: NUMBERS[type] ?? 'QT-2569-0012', createdDate: '2026-12-08',
    dueDate: type === 'quotation' ? '2026-12-22' : type === 'invoice' ? '2026-12-31' : undefined,
    issuer: { ...ISSUER, docColor: extra.docColor, logoUrl: extra.logo === false ? undefined : LOGO, logoHeight: 64 },
    client: { name: 'บริษัท ร้านกาแฟตัวอย่าง จำกัด', address: '45 ถนนนิมมานเหมินท์ ตำบลสุเทพ อำเภอเมือง เชียงใหม่ 50200', phone: '053-111-222', email: '', taxId: '0505567009876', contactName: 'คุณสมชาย ใจดี' },
    items: ITEMS, vatRate: 7, whtRate: 3,
    note: type === 'quotation' ? 'ราคานี้ยืนราคา 14 วัน แก้ไขงานได้ 2 ครั้ง' : undefined,
    paymentTerm: type === 'receipt' ? undefined : 'ชำระ 50% เมื่อยืนยัน ส่วนที่เหลือเมื่อส่งงาน',
    refNo: type === 'quotation' ? undefined : 'QT-2569-0012',
    paidDate: type === 'receipt' ? '2026-12-08' : undefined, paymentMethod: type === 'receipt' ? 'โอนเงิน' : undefined,
  };
  if (extra.signed) invoice.approval = { status: 'accepted', name: 'สมชาย ใจดี', signatureUrl: SIGNATURE, at: '2026-12-08T07:32:00.000Z', revision: quoteRevision(invoice) };
  return invoice;
}

/** The sheet at a given width, cut to `height` (scaled px) from the top; `mark` rings one part of it (a selector). */
function Sheet({ invoice, width, height, mark }: { invoice: Invoice; width: number; height: number; mark?: string }) {
  const scale = width / A4_WIDTH_PX;
  const win = React.useRef<HTMLDivElement>(null);
  const [ring, setRing] = React.useState<{ left: number; top: number; width: number; height: number } | null>(null);
  React.useLayoutEffect(() => {
    const target = mark ? win.current?.querySelector<HTMLElement>(mark) : null;
    if (!target || !win.current) { setRing(null); return; }
    const box = win.current.getBoundingClientRect(), part = target.getBoundingClientRect();
    setRing({ left: part.left - box.left - 4, top: part.top - box.top - 3, width: part.width + 8, height: part.height + 6 });
  }, [mark, invoice, width]);
  React.useEffect(() => {
    if (!document.getElementById('da4-font')) {
      const link = Object.assign(document.createElement('link'), { id: 'da4-font', rel: 'stylesheet', href: DOCUMENT_FONT_URL });
      document.head.appendChild(link);
    }
  }, []);
  return (
    <div ref={win} className="fx6-sheet-win" style={{ width, height }}>
      <div style={{ width: A4_WIDTH_PX, transform: `scale(${scale})`, transformOrigin: 'top left' }}><DocumentA4 invoice={invoice} /></div>
      {ring ? <span className="fx6-ring" style={ring} aria-hidden="true" /> : null}
    </div>
  );
}
const SheetStyle = () => <style>{DOCUMENT_CSS}</style>;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Turns `count` steps every `ms` until the visitor picks one. */
function useCycle(count: number, ms: number) {
  const [index, setIndex] = React.useState(0);
  const [held, setHeld] = React.useState(false);
  React.useEffect(() => {
    if (held || reduced()) return;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % count), ms);
    return () => window.clearInterval(timer);
  }, [held, count, ms]);
  return [index, (next: number) => { setHeld(true); setIndex(next); }] as const;
}

/* ---------- quotation, invoice, receipt ---------- */
const KINDS: { type: DocumentType; label: string }[] = [{ type: 'quotation', label: 'ใบเสนอราคา' }, { type: 'invoice', label: 'ใบแจ้งหนี้' }, { type: 'receipt', label: 'ใบเสร็จรับเงิน' }];
export function DocsExample() {
  const [index, pick] = useCycle(KINDS.length, 2600);
  const docs = React.useMemo(() => KINDS.map(kind => sample(kind.type)), []);
  return (
    <div className="fx6-docs">
      <SheetStyle />
      <div className="fx6-seg" role="tablist" aria-label={tr('ชนิดเอกสาร')}>
        {KINDS.map((kind, i) => <button key={kind.type} type="button" role="tab" aria-selected={i === index} className={i === index ? 'is-on' : undefined} onClick={() => pick(i)}>{tr(kind.label)}</button>)}
      </div>
      <div className="fx6-paper" key={index}><Sheet invoice={docs[index]} width={318} height={450} /></div>
      <p className="fx6-brand-note">{tr('หน้าตาเดียวกับไฟล์ PDF ที่ส่งลูกค้า และรูปที่เลขาส่งมาใน LINE')}</p>
    </div>
  );
}

/* ---------- brand colour and logo ---------- */
export function BrandExample() {
  const [index, pick] = useCycle(DOCUMENT_COLORS.length, 1500);
  const colour = DOCUMENT_COLORS[index];
  const docs = React.useMemo(() => DOCUMENT_COLORS.map(c => sample('invoice', { docColor: c.key })), []);
  const step = 360 / DOCUMENT_COLORS.length;
  const wheel = `conic-gradient(from ${-step / 2}deg, ${DOCUMENT_COLORS.map((c, i) => `${c.accent} ${i * step}deg ${(i + 1) * step}deg`).join(', ')})`;
  return (
    <div className="fx6-brand">
      <SheetStyle />
      <div className="fx6-brand-top">
        <div className="fx6-wheel" role="radiogroup" aria-label={tr('เลือกสีเอกสาร')} style={{ background: wheel }}>
          <span className="fx6-wheel-core" style={{ color: colour.accent }}>{tr(colour.name)}</span>
          {DOCUMENT_COLORS.map((c, i) => {
            const angle = (i / DOCUMENT_COLORS.length) * Math.PI * 2 - Math.PI / 2;
            return <button key={c.key} type="button" role="radio" aria-checked={i === index} aria-label={tr(c.name)} className={`fx6-dot${i === index ? ' is-on' : ''}`}
              style={{ left: `${50 + Math.cos(angle) * 38}%`, top: `${50 + Math.sin(angle) * 38}%` }} onClick={() => pick(i)} />;
          })}
        </div>
        <div className="fx6-logo-chip"><img src={LOGO} alt="" /><span>{tr('โลโก้ของคุณ')}</span></div>
      </div>
      <div className="fx6-paper"><Sheet invoice={docs[index]} width={318} height={300} /></div>
      <p className="fx6-brand-note">{tr('กดสีบนวงกลมเพื่อลองเปลี่ยนสีเอกสาร · Free ใช้สีส้มมาตรฐานและไม่มีโลโก้')}</p>
    </div>
  );
}

/* ---------- the client's sign-off link ---------- */
const SIGNER = 'สมชาย ใจดี';
// The steps of one run (ms from the start): open, type the name, sign, tick, press, confirmed; then it starts again.
const STEPS = [0, 900, 2300, 3700, 4400, 5100];
const RUN_MS = 10_500;
export function SignExample() {
  const [step, setStep] = React.useState(reduced() ? STEPS.length - 1 : 0);
  const [run, setRun] = React.useState(0);
  React.useEffect(() => {
    if (reduced()) return;
    setStep(0);
    const timers = STEPS.slice(1).map((at, i) => window.setTimeout(() => setStep(i + 1), at));
    timers.push(window.setTimeout(() => setRun(current => current + 1), RUN_MS));
    return () => timers.forEach(window.clearTimeout);
  }, [run]);
  const quote = React.useMemo(() => sample('quotation'), []);
  const signed = React.useMemo(() => sample('quotation', { signed: true }), []);
  const done = step >= 5;
  return (
    <div className="fx6-sign">
      <SheetStyle />
      <div className="fx6-sign-bar"><Lock size={11} aria-hidden="true" /><span>krarok.com/q/aB3kQ9xLm2Tp</span></div>
      {done ? (
        <div className="fx6-sign-body is-done" key={`done-${run}`}>
          <div className="fx6-sign-ok"><CheckCircle2 size={22} aria-hidden="true" /><div><b>{tr('ยืนยันแล้ว')}</b><span>{tr('โดย {0}', SIGNER)} · 8 ธ.ค. 2569 14:32</span></div></div>
          <div className="fx6-paper is-flat is-signed"><Sheet invoice={signed} width={250} height={354} mark=".da4-sig > div:nth-child(4)" /></div>
          <p className="fx6-sign-small">{tr('ลายเซ็นลูกค้าขึ้นในช่องผู้อนุมัติ และในแอปของคุณทันที')}</p>
        </div>
      ) : (
        <div className="fx6-sign-body" key={`form-${run}`}>
          <div className="fx6-sign-head"><b>{tr('ใบเสนอราคา')} QT-2569-0012</b><span>{tr('จาก {0}', ISSUER.name)}</span></div>
          <div className="fx6-paper is-flat"><Sheet invoice={quote} width={286} height={128} /></div>
          <label className="fx6-sign-label">{tr('ชื่อผู้อนุมัติ')}</label>
          <div className="fx6-sign-input">{step >= 1 ? <span className="fx6-typed">{SIGNER}</span> : <span className="fx6-ph">{tr('ชื่อ-นามสกุล หรือชื่อบริษัท')}</span>}</div>
          <label className="fx6-sign-label">{tr('ลายเซ็น')}</label>
          <div className="fx6-sign-pad">
            {step >= 2 ? <svg viewBox="0 0 200 90" aria-hidden="true"><path className="fx6-ink" d={SIGN_PATH} pathLength={1} /></svg> : null}
          </div>
          <div className={`fx6-sign-tick${step >= 3 ? ' is-on' : ''}`}><span>{step >= 3 ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}</span>{tr('ข้าพเจ้าตรวจรายการและยอดเงินในใบเสนอราคานี้แล้ว และยืนยันการสั่งซื้อหรือว่าจ้างตามใบเสนอราคานี้')}</div>
          <div className={`fx6-sign-btn${step >= 4 ? ' is-pressed' : ''}`}>{step >= 4 ? tr('กำลังยืนยัน…') : tr('ยืนยันใบเสนอราคา')}</div>
        </div>
      )}
    </div>
  );
}

/** The client's own box on the signed quotation, brought up to the width of its frame (measured, so it follows the layout). */
function SignatureZoom({ invoice }: { invoice: Invoice }) {
  const frame = React.useRef<HTMLDivElement>(null);
  const page = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const box = frame.current, sheet = page.current;
    if (!box || !sheet) return;
    const fit = () => {
      sheet.style.transform = 'none';
      const part = sheet.querySelector<HTMLElement>('.da4-sig > div:nth-child(4)');
      if (!part || !box.clientWidth) return;
      const from = sheet.getBoundingClientRect(), at = part.getBoundingClientRect();
      const unit = from.width / A4_WIDTH_PX || 1; // an ancestor's zoom
      const scale = (box.clientWidth * 0.94) / (at.width / unit);
      sheet.style.transform = `translate(${box.clientWidth * 0.03 - ((at.left - from.left) / unit) * scale}px, ${14 - ((at.top - from.top) / unit) * scale}px) scale(${scale})`;
      box.style.height = `${(at.height / unit) * scale + 28}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    document.fonts?.ready.then(fit).catch(() => undefined);
    return () => observer.disconnect();
  }, [invoice]);
  return <div className="v7-signature" ref={frame}><div ref={page} style={{ width: A4_WIDTH_PX, transformOrigin: '0 0' }}><DocumentA4 invoice={invoice} /></div></div>;
}

/** The same link for the landing (owner, 2026-12-22: "เป็นกล่องขาวเปล่าหลายวินาที ให้โชว์ภาพเสร็จตั้งแต่แรก ขยับแค่จุดเล็ก"): what the client
 *  filled in and the signed quotation, both there from the start. Only the signature's own line draws, once it is seen. */
export function SignedExample({ drawing }: { drawing: boolean }) {
  const signed = React.useMemo(() => sample('quotation', { signed: true }), []);
  return (
    <div className="v7-signed">
      <SheetStyle />
      <div className="fx6-sign">
        <div className="fx6-sign-bar"><Lock size={11} aria-hidden="true" /><span>krarok.com/q/aB3kQ9xLm2Tp</span></div>
        <div className="fx6-sign-body">
          <div className="fx6-sign-head"><b>{tr('ใบเสนอราคา')} QT-2569-0012</b><span>{tr('จาก {0}', ISSUER.name)}</span></div>
          <label className="fx6-sign-label">{tr('ชื่อผู้อนุมัติ')}</label>
          <div className="fx6-sign-input"><span>{SIGNER}</span></div>
          <label className="fx6-sign-label">{tr('ลายเซ็น')}</label>
          <div className="fx6-sign-pad"><svg viewBox="0 0 200 90" aria-hidden="true"><path className={`v7-ink${drawing ? ' is-drawing' : ''}`} d={SIGN_PATH} pathLength={1} /></svg></div>
          <div className="fx6-sign-tick is-on"><span><Check size={12} strokeWidth={3} aria-hidden="true" /></span>{tr('ข้าพเจ้าตรวจรายการและยอดเงินในใบเสนอราคานี้แล้ว และยืนยันการสั่งซื้อหรือว่าจ้างตามใบเสนอราคานี้')}</div>
          <div className="fx6-sign-btn">{tr('ยืนยันใบเสนอราคา')}</div>
        </div>
      </div>
      <div className="v7-signed-result">
        <div className="fx6-sign-ok"><CheckCircle2 size={22} aria-hidden="true" /><div><b>{tr('ยืนยันแล้ว')}</b><span>{tr('โดย {0}', SIGNER)} · 8 ธ.ค. 2569 14:32</span></div></div>
        <SignatureZoom invoice={signed} />
      </div>
    </div>
  );
}
