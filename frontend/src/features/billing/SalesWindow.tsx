import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import '../popups/popupBanner.css';
import './salesWindow.css';

/** Something new was pressed on an account the lock holds (shared/salesSystem.ts). The lock is switched off; kept for when the
 *  owner starts charging for the website. It opens the plans page, where paying is. */
export default function SalesWindow({ onPlans, onClose }: { onPlans: () => void; onClose: () => void }) {
  const titleId = React.useId();
  const boxRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    document.body.dataset.popupOpen = '1';
    const before = document.activeElement as HTMLElement | null;
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { delete document.body.dataset.popupOpen; window.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="pop-layer" data-testid="sales-window">
      <div className="pop-scrim" onClick={onClose} aria-hidden="true" />
      <div className="pop-box" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={boxRef}>
        <div className="pop-card sw-card">
          <button type="button" className="sw-close" onClick={onClose} aria-label={tr('ปิดหน้าต่าง')}><X size={18} strokeWidth={2.2} aria-hidden /></button>
          <h2 id={titleId}>{tr('บัญชีนี้เพิ่มรายการใหม่ไม่ได้')}</h2>
          <p>{tr('งานและข้อมูลเดิมยังอยู่ครบ เปิดดูและแก้ไขได้ตามปกติ')}</p>
          <button type="button" className="pop-cta" onClick={onPlans}>{tr('ดูแพ็กเกจ')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
