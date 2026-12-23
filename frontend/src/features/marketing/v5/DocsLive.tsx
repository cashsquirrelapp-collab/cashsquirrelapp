import React from 'react';
import type { Invoice, InvoiceProfile } from '../../../../../shared/types';
import { A4_HEIGHT_PX, A4_WIDTH_PX, DOCUMENT_CSS, DOCUMENT_FONT_URL, DocumentA4 } from '../../invoices/DocumentA4';
import { tr, T } from '../../../i18n/tr';

// The landing's documents (owner, 2026-10-29: the pictures looked blurred, like screenshots; "สร้างมันขึ้นมาเองเลย"):
// the app's own A4 document, drawn live with sample data at its real size and scaled down, so every line stays sharp
// at any zoom. A quotation, the invoice issued from it, and its receipt. Since 2026-12-22 one sheet shows at a time, large
// enough to read, opened on the receipt with its total and ชำระแล้ว in view (owner: "เล็กจนอ่านไม่ออก ให้ซูมเห็นยอดเงินกับตรา");
// nothing plays by itself.

const ISSUER: InvoiceProfile = {
  name: 'สตูดิโอตัวอย่าง', address: '99/9 ถนนสุขุมวิท แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพฯ 10110', phone: '081-234-5678',
  email: 'hello@studio.example', taxId: '1234567890123', bankName: 'ธนาคารกสิกรไทย', bankAccount: '123-4-56789-0', bankAccountName: 'สตูดิโอตัวอย่าง',
};
const CLIENT: Invoice['client'] = {
  name: 'บริษัท แบรนด์เอ จำกัด', address: '88 ถนนพระราม 9 แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพฯ 10310', phone: '02-123-4567', email: 'team@brand-a.example',
  taxId: '0105561234567', contactName: 'คุณบี', branch: 'สำนักงานใหญ่',
};
const ITEMS: Invoice['items'] = [
  { id: 'i1', description: 'ถ่ายภาพสินค้า', detail: 'ถ่ายในสตูดิโอ พร้อมรีทัช 20 ภาพ', quantity: 1, unit: 'งาน', price: 6000 },
  { id: 'i2', description: 'ตัดต่อวิดีโอสั้น', detail: 'ความยาว 30 วินาที 1 ชิ้น', quantity: 1, unit: 'ชิ้น', price: 1500 },
];
const base = { issuer: ISSUER, client: CLIENT, items: ITEMS, vatRate: 0, whtRate: 0 };
/** The three documents, and where the money stands on each. */
const DOCS: { invoice: Invoice; label: string; state: string }[] = [
  { label: 'ใบเสนอราคา', state: T('รอลูกค้ายืนยัน'), invoice: { ...base, id: 'qt', documentType: 'quotation', documentNo: 'QT-2569-001', createdDate: '2026-10-01', responseDate: '2026-10-08',
    paymentTerm: 'ชำระเต็มจำนวนหลังส่งงาน', deliveryTerm: 'ส่งงานภายใน 7 วันหลังยืนยัน' } },
  { label: 'ใบแจ้งหนี้', state: T('รอรับเงิน'), invoice: { ...base, id: 'inv', documentType: 'invoice', documentNo: 'INV-2569-001', createdDate: '2026-10-10', dueDate: '2026-10-25', refNo: 'QT-2569-001' } },
  { label: 'ใบเสร็จ', state: T('ชำระแล้ว'), invoice: { ...base, id: 'rc', documentType: 'receipt', documentNo: 'RC-2569-001', createdDate: '2026-10-24', refNo: 'INV-2569-001',
    paidDate: '2026-10-24', paymentMethod: 'โอนเงิน' } },
];

/** The document type's own font and styles, once for the page. */
export function useDocumentStyles() {
  React.useEffect(() => {
    if (!document.getElementById('da4-font')) {
      const link = document.createElement('link');
      link.id = 'da4-font'; link.rel = 'stylesheet'; link.href = DOCUMENT_FONT_URL;
      document.head.appendChild(link);
    }
    if (!document.getElementById('da4-style-landing')) {
      const style = document.createElement('style');
      style.id = 'da4-style-landing'; style.textContent = DOCUMENT_CSS;
      document.head.appendChild(style);
    }
  }, []);
}

/** One A4 sheet at its real size, scaled to the width of its box (measured, so it follows the layout). */
export function Sheet({ invoice }: { invoice: Invoice }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(0.8);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / A4_WIDTH_PX || 0.8);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="cl-sheet v7-sheet" ref={box}>
      <div style={{ width: A4_WIDTH_PX, height: A4_HEIGHT_PX, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <DocumentA4 invoice={invoice} print />
      </div>
    </div>
  );
}

export function DocsLive() {
  useDocumentStyles();
  const [at, setAt] = React.useState(DOCS.length - 1);
  const { invoice } = DOCS[at];
  return (
    <div className="v7-papers">
      <div className="v7-tabs is-steps" role="group" aria-label={tr('ชนิดเอกสาร')}>
        {DOCS.map(({ label }, index) => (
          <React.Fragment key={label}>
            {index > 0 && <span className="v7-step-arrow" aria-hidden="true">→</span>}
            <button type="button" aria-pressed={index === at} onClick={() => setAt(index)}>{tr(label)}</button>
          </React.Fragment>
        ))}
      </div>
      <div className="v7-paper" role="img" aria-label={tr('ตัวอย่าง{0} ยอดรวม 7,500 บาท', tr(DOCS[at].label))}>
        <Sheet key={invoice.id} invoice={invoice} />
        <div className="v7-total">
          <span><small>{tr('ยอดรวม')}</small><b className="gl-num">฿7,500.00</b></span>
          <i className={at === DOCS.length - 1 ? 'v7-stamp' : 'v7-state'}>{tr(DOCS[at].state)}</i>
        </div>
      </div>
    </div>
  );
}
