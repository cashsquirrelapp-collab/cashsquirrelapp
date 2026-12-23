import React from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Download, FileSignature, PenLine, X } from 'lucide-react';
import type { AppSettings, Expense } from '../../../../shared/types';
import {
  SUBSTITUTE_RECEIPT_FILE_PREFIX, SUBSTITUTE_RECEIPT_STATEMENT, SUBSTITUTE_RECEIPT_TITLE, SIGNER_MAX, expenseHasReceipt, isSubstituteReceiptFile,
  planStoredReceipts, receiptExpenses, signersOf, storedReceiptsSince,
  substituteReceiptFileName, substituteReceiptFromExpense, substituteReceiptMissing, type ReceiptSigners, type SubstituteReceipt,
} from '../../../../shared/substituteReceipt';
import { thaiBahtText } from '../invoices/documentMath';
import { DOCUMENT_FONT_URL, A4_WIDTH_PX, A4_HEIGHT_PX } from '../invoices/DocumentA4';
import { savePdf } from '../invoices/documentPdf';
import { useVaultMaybe } from '../vault/VaultProvider';
import { expenseFiles } from '../vault/vaultStatus';
import { uiInput, uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { toLocalDateKey } from '../../utils';
import { useMobileLayout } from '../mobile/useMobileLayout';
import { tr } from '../../i18n/tr';

// ใบรับรองแทนใบเสร็จรับเงิน (shared/substituteReceipt.ts): every expense has one, made by itself from the saved record
// (owner, 2026-12-06: "ต้องทำให้เขาอัตโนมัติ"). The expense's panel shows it; opening it shows the A4 page and the names on it
// (set once for every receipt), and downloads it as a PDF. LINE's ใบรับรองแทนใบเสร็จ button on a saved expense opens it
// (/incomeExpense?expense=<id>&receipt=1); the export menu downloads a month's receipts in one PDF. Plain black on white
// (owner: "กระดาษขาวเลย ... ไม่ต้องเอาสีอะไรทั้งนั้น"). The document itself stays in Thai, as the Revenue Department reads it.

const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const thaiLongDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!match) return value || '';
  return `${Number(match[3])} ${THAI_MONTHS[Number(match[2]) - 1] ?? ''} ${Number(match[1]) + 543}`;
};
const money = (value: number) => value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SR_CSS = `
.sr-page{width:${A4_WIDTH_PX}px;height:${A4_HEIGHT_PX}px;box-sizing:border-box;padding:64px 64px 56px;background:#fff;color:#000;
  font-family:'Sarabun',sans-serif;font-size:15px;line-height:1.6;display:flex;flex-direction:column}
.sr-page *{box-sizing:border-box}
.sr-title{text-align:center;font-size:22px;font-weight:700;margin:0}
.sr-sub{text-align:center;font-size:13px;margin:2px 0 26px}
.sr-meta{display:grid;grid-template-columns:1fr auto;gap:6px 24px;margin-bottom:16px}
.sr-meta b{font-weight:600}
.sr-line{border-bottom:1px dotted #000;padding:0 6px;min-height:24px;display:inline-block}
.sr-table{width:100%;border-collapse:collapse;font-size:14px}
.sr-table th{font-weight:600;border:1px solid #000;padding:8px 10px;text-align:center}
.sr-table td{border:1px solid #000;padding:9px 10px;vertical-align:top;line-height:1.5}
.sr-table td.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.sr-table td.c{text-align:center;white-space:nowrap}
.sr-table tr.blank td{height:38px}
.sr-table tr.total td{font-weight:600}
.sr-words{margin-top:8px;font-size:14px}
.sr-payee{margin-top:10px;font-size:14px}
.sr-statement{margin:24px 0 0;text-indent:40px;line-height:1.75}
.sr-signs{display:grid;grid-template-columns:repeat(2,1fr);gap:48px;margin-top:64px;padding:0 40px}
.sr-sign{text-align:center;font-size:14px;line-height:1.7}
.sr-sign .dots{border-bottom:1px dotted #000;height:40px;margin:0 8px 6px}
.sr-sign .role{font-weight:600;margin-top:2px}
.sr-sign .name{min-height:23px}
.sr-sign .when{margin-top:8px;font-size:13px}
`;

export function SubstituteReceiptA4({ receipt }: { receipt: SubstituteReceipt }) {
  const dash = (value: string) => value.trim() || ' ';
  return (
    <div className="sr-page" data-testid="substitute-receipt-a4">
      <h1 className="sr-title">{SUBSTITUTE_RECEIPT_TITLE}</h1>
      <p className="sr-sub">ใช้เป็นหลักฐานรายจ่าย กรณีจ่ายเงินแล้วไม่สามารถเรียกใบเสร็จรับเงินได้</p>
      <div className="sr-meta">
        <div><b>ชื่อกิจการ / ผู้จ่ายเงิน</b> <span className="sr-line" style={{ minWidth: 300 }}>{dash(receipt.business)}</span></div>
        <div><b>วันที่</b> <span className="sr-line">{thaiLongDate(receipt.date)}</span></div>
      </div>
      <table className="sr-table">
        <thead>
          <tr><th style={{ width: 120 }}>วัน เดือน ปี</th><th>รายละเอียดรายจ่าย</th><th style={{ width: 160 }}>ผู้รับเงิน</th><th style={{ width: 120 }}>จำนวนเงิน (บาท)</th></tr>
        </thead>
        <tbody>
          <tr>
            <td className="c">{thaiLongDate(receipt.date)}</td>
            <td>{dash(receipt.detail)}</td>
            <td>{receipt.payee.trim() || '-'}</td>
            <td className="num">{money(receipt.amount)}</td>
          </tr>
          {[0, 1, 2].map(row => <tr key={row} className="blank"><td /><td /><td /><td /></tr>)}
          <tr className="total"><td colSpan={3} style={{ textAlign: 'right' }}>รวมทั้งสิ้น</td><td className="num">{money(receipt.amount)}</td></tr>
        </tbody>
      </table>
      <p className="sr-words">ตัวอักษร <span className="sr-line" style={{ minWidth: 320 }}>({thaiBahtText(receipt.amount)})</span></p>
      {receipt.payeeAddress.trim() && <p className="sr-payee">ที่อยู่ / เบอร์โทรผู้รับเงิน <span className="sr-line" style={{ minWidth: 420 }}>{receipt.payeeAddress}</span></p>}
      <p className="sr-statement">
        ข้าพเจ้า <span className="sr-line" style={{ minWidth: 200 }}>{dash(receipt.payer)}</span> (ผู้เบิกจ่าย) {SUBSTITUTE_RECEIPT_STATEMENT.replace(/^ข้าพเจ้า/, '')}
      </p>
      <div className="sr-signs">
        {([['ผู้เบิกจ่าย', receipt.payer], ['ผู้อนุมัติ', receipt.approver]] as const).map(([role, name]) => (
          <div key={role} className="sr-sign">
            <div className="dots" />
            <div className="name">({dash(name)})</div>
            <div className="role">{role}</div>
            <div className="when">วันที่ {thaiLongDate(receipt.date)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const ensureFont = () => {
  if (document.getElementById('da4-font')) return;
  const link = document.createElement('link');
  link.id = 'da4-font'; link.rel = 'stylesheet'; link.href = DOCUMENT_FONT_URL;
  document.head.appendChild(link);
};

/** The forms as one A4 PDF, a page each, drawn in the browser the same way documents are (documentPdf.tsx). */
export async function renderSubstituteReceiptPdf(receipts: SubstituteReceipt[], { scale = 2, quality = 0.9 }: { scale?: number; quality?: number } = {}): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);
  ensureFont();
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.dataset.realMoney = ''; // the eye covers the screen, never a document
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${A4_WIDTH_PX}px;pointer-events:none;z-index:-1;background:#fff`;
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<><style>{SR_CSS}</style>{receipts.map((receipt, at) => <SubstituteReceiptA4 key={at} receipt={receipt} />)}</>));
    await document.fonts.ready;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    for (const [at, page] of Array.from(host.querySelectorAll<HTMLElement>('.sr-page')).entries()) {
      const canvas = await html2canvas(page, { scale, backgroundColor: '#ffffff', logging: false });
      if (at > 0) pdf.addPage('a4', 'portrait');
      pdf.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    pdf.setProperties({ title: SUBSTITUTE_RECEIPT_TITLE });
    return pdf.output('blob');
  } finally {
    root.unmount();
    host.remove();
  }
}

/** The A4 page scaled to the width it is given. */
function Preview({ receipt }: { receipt: SubstituteReceipt }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(0.5);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / A4_WIDTH_PX));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="w-full">
      <div style={{ width: A4_WIDTH_PX * scale, height: A4_HEIGHT_PX * scale }} className="mx-auto overflow-hidden rounded-[6px] shadow-[0_1px_3px_rgba(33,29,26,0.12),0_8px_24px_rgba(33,29,26,0.10)]">
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: A4_WIDTH_PX }}>
          <style>{SR_CSS}</style>
          <SubstituteReceiptA4 receipt={receipt} />
        </div>
      </div>
    </div>
  );
}

export function SubstituteReceiptDialog({ expense, settings, ownName, onUpdateSettings, onClose, triggerAlert }: {
  expense: Expense;
  settings: AppSettings;
  /** The account's own name: payer and approver until other names are set. */
  ownName: string;
  onUpdateSettings: (settings: AppSettings) => void;
  onClose: () => void;
  triggerAlert: (title: string, message: string) => void;
}) {
  const phone = useMobileLayout();
  const [receipt, setReceipt] = React.useState<SubstituteReceipt>(() => substituteReceiptFromExpense(expense, settings.receiptSigners, toLocalDateKey(), ownName));
  const [same, setSame] = React.useState(() => receipt.approver === receipt.payer);
  const [busy, setBusy] = React.useState(false);
  const [showNames, setShowNames] = React.useState(false);
  const shown = same ? { ...receipt, approver: receipt.payer } : receipt;
  const missing = substituteReceiptMissing(shown);
  const set = <K extends keyof SubstituteReceipt>(key: K, value: SubstituteReceipt[K]) => setReceipt(current => ({ ...current, [key]: value }));
  const remember = () => {
    // A name left as the business profile's is not kept as a name of its own, so it follows the profile when that changes.
    const named = signersOf(shown);
    const own = ownName.replace(/\s+/g, ' ').trim();
    const payer = named.payer && named.payer !== own ? named.payer : undefined;
    const next: ReceiptSigners = {
      business: named.business && named.business !== own ? named.business : undefined,
      payer,
      approver: named.approver && named.approver !== (payer || own) ? named.approver : undefined,
    };
    const before = settings.receiptSigners || {};
    if (next.business !== before.business || next.payer !== before.payer || next.approver !== before.approver) onUpdateSettings({ ...settings, receiptSigners: next });
  };
  const close = () => { if (busy) return; remember(); onClose(); };
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const download = async () => {
    if (missing.length || busy) { setShowNames(true); return; }
    setBusy(true);
    try {
      remember();
      await savePdf(await renderSubstituteReceiptPdf([shown]), substituteReceiptFileName(shown));
    } catch {
      triggerAlert(tr("ทำไฟล์ไม่สำเร็จ"), tr("กรุณาลองใหม่อีกครั้ง"));
    } finally {
      setBusy(false);
    }
  };

  const label = 'mb-1.5 block text-[13px] font-medium text-brand-text';
  const field = (key: 'business' | 'payee' | 'payeeAddress' | 'payer' | 'approver', title: string, placeholder?: string) => (
    <div>
      <label htmlFor={`sr-${key}`} className={label}>{tr(title)}</label>
      <input id={`sr-${key}`} value={receipt[key]} maxLength={SIGNER_MAX} placeholder={placeholder ? tr(placeholder) : undefined}
        onChange={(e) => set(key, e.target.value)} className={`${uiInput} h-11 w-full border-brand-border`} />
    </div>
  );
  const names = (
    <div className="space-y-4">
      <p className="text-[13px] leading-[1.5] text-brand-muted">{tr("ชื่อเหล่านี้ใช้กับใบรับรองของทุกรายจ่าย แก้ครั้งเดียวพอ")}</p>
      {field('business', 'ชื่อกิจการหรือผู้จ่ายเงิน', 'เช่น ชื่อร้าน ชื่อบริษัท หรือชื่อคุณเอง')}
      {field('payer', 'ผู้เบิกจ่าย')}
      <label className="flex items-center gap-2 text-[13px] leading-[1.5] text-brand-text cursor-pointer">
        <input type="checkbox" checked={same} onChange={(e) => { setSame(e.target.checked); if (!e.target.checked && receipt.approver === receipt.payer) set('approver', ''); }} className="h-4 w-4 accent-[#E65F2B]" />
        {tr("ผู้อนุมัติเป็นคนเดียวกับผู้เบิกจ่าย")}
      </label>
      {!same && field('approver', 'ผู้อนุมัติ')}
      <div className="border-t border-brand-border pt-4">
        <p className="mb-3 text-[13px] leading-[1.5] text-brand-muted">{tr("เฉพาะใบนี้ ไม่ต้องกรอกก็ได้")}</p>
        <div className="space-y-4">
          {field('payee', 'ผู้รับเงิน', 'เช่น ร้านป้าแดง ตลาดนัด')}
          {field('payeeAddress', 'ที่อยู่หรือเบอร์โทรผู้รับเงิน')}
        </div>
      </div>
      {missing.length > 0 && (
        <p role="alert" className="rounded-[10px] bg-[#FFF0F0] px-3 py-2.5 text-[13px] leading-[1.5] text-[#C43A3A] dark:bg-rose-950/40 dark:text-rose-300">
          {tr("ใส่ชื่อผู้เบิกจ่ายก่อนดาวน์โหลด")}</p>
      )}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[220]">
      <div className="absolute inset-0 bg-[rgba(33,29,26,0.35)]" onClick={close} />
      <div role="dialog" aria-modal="true" aria-labelledby="sr-title" data-testid="substitute-receipt-dialog"
        className={phone
          ? 'absolute inset-0 flex flex-col bg-brand-white dark:bg-stone-900'
          : 'absolute left-1/2 top-1/2 flex max-h-[calc(100vh-48px)] w-[min(1000px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] bg-brand-white shadow-[0_24px_60px_rgba(33,29,26,0.22)] dark:bg-stone-900'}>
        <div className="flex items-start justify-between gap-3 border-b border-brand-border px-6 py-5">
          <div className="min-w-0">
            <h2 id="sr-title" className="text-lg font-semibold leading-[1.45] text-brand-text">{tr("ใบรับรองแทนใบเสร็จรับเงิน")}</h2>
            <p className="mt-0.5 text-[13px] leading-[1.5] text-brand-muted">{tr("สร้างให้อัตโนมัติจากรายจ่าย \"{0}\"", expense.name)}</p>
          </div>
          <button type="button" onClick={close} disabled={busy} aria-label={tr("ปิด")} className="rounded-lg p-1.5 text-brand-muted hover:bg-brand-faint hover:text-brand-text cursor-pointer"><X className="h-5 w-5" /></button>
        </div>
        {phone ? (
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <Preview receipt={shown} />
            <button type="button" onClick={() => setShowNames(v => !v)} data-testid="substitute-receipt-names"
              className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#C24A16] dark:text-[#FF9A6B] cursor-pointer">
              <PenLine className="h-4 w-4" />{showNames ? tr("ซ่อนการแก้ชื่อ") : tr("แก้ชื่อบนใบรับรอง")}</button>
            {showNames && <div className="mt-4">{names}</div>}
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(300px,360px)_1fr]">
            <div className="overflow-y-auto border-r border-brand-border px-6 py-5">{names}</div>
            <div className="overflow-y-auto bg-[#F4F1EE] px-6 py-6 dark:bg-stone-950"><Preview receipt={shown} /></div>
          </div>
        )}
        <div className="flex gap-3 border-t border-brand-border px-6 py-4" style={phone ? { paddingBottom: 'max(16px, env(safe-area-inset-bottom))' } : undefined}>
          <button type="button" onClick={close} disabled={busy} className={`${uiSecondaryButton} h-11 px-5`}>{tr("ปิด")}</button>
          <button type="button" onClick={download} disabled={busy} data-testid="substitute-receipt-download" className={`${uiPrimaryButton} h-11 flex-1 gap-1.5 disabled:opacity-70`}>
            <Download className="h-4 w-4" />{busy ? tr("กำลังทำไฟล์…") : tr("ดาวน์โหลด PDF")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Every month's receipts in one PDF (one page per expense), from the page's export menu. */
export async function downloadMonthReceipts(expenses: Expense[], settings: AppSettings, ownName: string, monthKey: string): Promise<boolean> {
  const list = receiptExpenses(expenses);
  if (!list.length) return false;
  const today = toLocalDateKey();
  const blob = await renderSubstituteReceiptPdf(list.map(item => substituteReceiptFromExpense(item, settings.receiptSigners, today, ownName)));
  await savePdf(blob, `${SUBSTITUTE_RECEIPT_FILE_PREFIX}-${monthKey}.pdf`);
  return true;
}

/** The expense panel's row: the receipt is kept in the vault by itself, or not needed when the expense has its own. */
export function SubstituteReceiptRow({ expense, onOpen }: { expense: Expense; onOpen: () => void }) {
  const vault = useVaultMaybe();
  const files = vault?.available ? expenseFiles(expense, vault.files) : [];
  const kept = files.some(file => isSubstituteReceiptFile(file.fileName));
  const ownReceipt = vault?.available ? expenseHasReceipt(expense, files) : false;
  // An expense with its own receipt or slip shows no row at all (owner, 2026-12-07: as on LINE's card, nothing about a
  // substitute receipt when one is not needed).
  if (ownReceipt) return null;
  const line = kept ? tr("เก็บไว้ในคลังเอกสารกับรายจ่ายนี้แล้ว")
      : tr("สร้างให้อัตโนมัติ ใช้เป็นหลักฐานเมื่อไม่มีใบเสร็จ");
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-brand-border px-4 py-3" data-testid="substitute-receipt-row">
      <FileSignature className="h-5 w-5 shrink-0 text-brand-muted" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-[1.5] text-brand-text">{tr("ใบรับรองแทนใบเสร็จ")}</p>
        <p className="text-xs leading-[1.5] text-brand-muted">{line}</p>
      </div>
      <button type="button" onClick={onOpen} data-testid="substitute-receipt-open"
        className="shrink-0 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#C24A16] hover:bg-[#FFF5EE] cursor-pointer dark:text-[#FF9A6B] dark:hover:bg-[#E65F2B]/10">
        {tr("ดูใบรับรอง")}</button>
    </div>
  );
}

/** Keeps the vault in step with the expenses, quietly, one file at a time (shared/substituteReceipt.ts
 *  planStoredReceipts): a substitute receipt for every expense since January last year that has no receipt of its own,
 *  remade when the expense or the names change, removed when a real receipt is attached. It stops for the visit when the
 *  vault is full or a save fails. Automated browsers run it only with localStorage krarok.autoReceipts = '1'. */
export function SubstituteReceiptKeeper({ expenses, settings, ownName, enabled }: { expenses: Expense[]; settings: AppSettings; ownName: string; enabled: boolean }) {
  const vault = useVaultMaybe();
  const latest = React.useRef({ expenses, settings, ownName, vault });
  latest.current = { expenses, settings, ownName, vault };
  const running = React.useRef(false);
  const stopped = React.useRef(false);
  const failed = React.useRef(new Set<string>());
  const tabId = React.useRef(Math.random().toString(36).slice(2));
  const automated = typeof navigator !== 'undefined' && navigator.webdriver && localStorage.getItem('krarok.autoReceipts') !== '1';
  const on = enabled && !automated && Boolean(vault?.available && vault.ready);

  React.useEffect(() => {
    if (!on || running.current || stopped.current) return;
    const timer = window.setTimeout(async () => {
      if (running.current) return;
      running.current = true;
      const pause = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));
      // One browser tab at a time; another device is caught by reading the list again before each new file.
      const LOCK = 'krarok.receiptKeeper';
      const lockedElsewhere = () => { const at = Number(localStorage.getItem(LOCK) || 0); return at > Date.now() - 20_000 && localStorage.getItem(`${LOCK}.tab`) !== tabId.current; };
      if (lockedElsewhere()) { running.current = false; return; }
      const hold = () => { localStorage.setItem(LOCK, String(Date.now())); localStorage.setItem(`${LOCK}.tab`, tabId.current); };
      try {
        let fresh: Awaited<ReturnType<NonNullable<typeof vault>['reload']>> | null = null;
        for (let round = 0; round < 500 && !stopped.current; round += 1) {
          hold();
          const { expenses: list, settings: now, ownName: name, vault: box } = latest.current;
          if (!box?.available || !box.ready) break;
          const plan = planStoredReceipts(list, fresh ?? box.files, now.receiptSigners, name, storedReceiptsSince(toLocalDateKey()));
          fresh = null;
          const drop = plan.drop.find(file => !failed.current.has(file.id));
          if (drop) {
            try { await box.removeQuietly(drop); } catch { failed.current.add(drop.id); }
            await pause(400);
            continue;
          }
          const next = plan.make.find(item => !failed.current.has(item.expense.id));
          if (!next) break;
          // Read the list again first: if another device kept this receipt meanwhile, plan again instead of adding a copy.
          try {
            const now2 = await box.reload();
            const again = planStoredReceipts(list, now2, now.receiptSigners, name, storedReceiptsSince(toLocalDateKey()));
            if (!again.make.some(item => item.expense.id === next.expense.id && item.fileName === next.fileName)) { fresh = now2; continue; }
          } catch { /* plan with what is known */ }
          try {
            const blob = await renderSubstituteReceiptPdf([next.receipt], { scale: 1.5, quality: 0.75 });
            const result = await box.attachToExpense({ id: next.expense.id, name: next.expense.name }, [new File([blob], next.fileName, { type: 'application/pdf' })]);
            if (result.proRequired) { stopped.current = true; break; }
            if (!result.saved) { failed.current.add(next.expense.id); if (failed.current.size >= 3) { stopped.current = true; break; } continue; }
            for (const old of next.replace) { try { await latest.current.vault?.removeQuietly(old); } catch { /* the next pass tries again */ } }
          } catch {
            failed.current.add(next.expense.id);
            if (failed.current.size >= 3) { stopped.current = true; break; }
          }
          await pause(1200);
        }
      } finally {
        running.current = false;
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [on, expenses, settings.receiptSigners, ownName, vault?.files]);
  return null;
}
