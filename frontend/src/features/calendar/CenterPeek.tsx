import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { useRemoval, type Removal } from './RemoveMenu';
import { tr } from '../../i18n/tr';

// A job or an appointment on computers (owner, 2026-12-18: "เวลากูกดงานไหน มึงต้องขึ้นเป็นจอสี่เหลี่ยมตรงกลาง ... มีปุ่มขยาย
// ก็จะกลายเป็นจอใหญ่ทันที"): a window in the middle of the screen over the page. It always opens there; `expandable` adds the
// button that makes it fill the screen. Until that day it slid in from the right side. Escape, the close button or a press
// outside closes it, unless another dialog is open on top of it.
export function CenterPeek({ open, onClose, label, children, testId, bar, tools, covered = false, expandable = false }: {
  open: boolean; onClose: () => void; label: string; children: React.ReactNode; testId?: string; expandable?: boolean;
  /** What the top line says, beside the buttons. */
  bar?: React.ReactNode;
  /** Before the window's own buttons. */
  tools?: React.ReactNode;
  /** A picture stands across the top of the page inside, and the buttons stand on it (owner, 2026-12-23: "จะต้องเห็นปกข้างบนด้วย"). */
  covered?: boolean;
}) {
  const panel = React.useRef<HTMLDivElement>(null);
  const [full, setFull] = React.useState(false);
  React.useLayoutEffect(() => { if (open) setFull(false); }, [open]);
  // The parts of the page stand elsewhere in the other size: start at its top, not half way down one of them.
  React.useLayoutEffect(() => { panel.current?.querySelector('.wb-page')?.scrollTo(0, 0); }, [full]);
  const round = 'flex h-8 w-8 items-center justify-center rounded-full bg-[rgba(118,118,128,0.12)] text-brand-text/70 transition-colors hover:bg-[rgba(118,118,128,0.2)] hover:text-brand-text cursor-pointer pointer-coarse:h-11 pointer-coarse:w-11';
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] === panel.current) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key="center-peek" className={`fixed inset-0 z-[215] flex items-center justify-center bg-black/40 ${full ? '' : 'p-6'}`}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
          onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
          <motion.div ref={panel} role="dialog" aria-modal="true" aria-label={label} data-testid={testId} data-full={full || undefined}
            initial={{ opacity: 0, scale: 0.98, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 8 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`flex min-h-0 flex-col overflow-hidden bg-brand-white dark:bg-[#1B1C20] ${full
              ? 'h-full w-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
              : 'max-h-[min(100%,900px)] w-full max-w-[760px] rounded-2xl border border-brand-border shadow-xl'}`}>
            <div className={`flex min-h-12 shrink-0 items-center justify-end gap-2 py-2 pl-7 pr-3${covered ? ' peek-top' : ''}`}>
              <div className="min-w-0 flex-1">{bar}</div>
              {tools}
              {expandable && (
                <button type="button" onClick={() => setFull(!full)} aria-pressed={full} aria-label={full ? tr("ย่อกลับเป็นกล่อง") : tr("ขยายเต็มจอ")} title={full ? tr("ย่อกลับเป็นกล่อง") : tr("ขยายเต็มจอ")} className={round}>
                  {full ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}</button>
              )}
              <button type="button" onClick={onClose} aria-label={tr("ปิด")} className={round}>
                <X className="h-4 w-4" strokeWidth={2.2} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** One property of the page, as Notion lists them: a muted label with its icon, the value beside it. */
export function PeekRow({ icon: Icon, label, htmlFor, clear, ownButton = false, more, children }: {
  icon: React.ComponentType<{ className?: string }>; label: string; htmlFor?: string; children: React.ReactNode;
  /** Empties the field, when there is something in it: a right click on the row, or its ✕. */
  clear?: Removal | null | false;
  /** The field has a ✕ of its own. */
  ownButton?: boolean;
  /** Beside the label: what can be done to the field itself (a column of the person's own). */
  more?: React.ReactNode;
}) {
  const take = useRemoval();
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div className="wb-prop grid min-h-10 grid-cols-[132px_minmax(0,1fr)] items-start gap-3 py-1" {...(clear ? take.rightClick(label, () => [clear]) : {})}>
      <Label {...(htmlFor ? { htmlFor } : {})} className="flex items-center gap-2 pt-2.5 text-[13px] leading-5 text-brand-muted"><Icon className="h-4 w-4 shrink-0" aria-hidden="true" />{more ? <span className="min-w-0 truncate" title={label}>{label}</span> : label}{more}</Label>
      <div className={`min-w-0 text-[14px] leading-6 text-brand-text${clear && !ownButton ? ' wb-clearable' : ''}`}>{children}{clear && !ownButton && <button type="button" className="wb-iconbtn" onClick={clear.run} aria-label={clear.label} title={clear.label}><X aria-hidden="true" /></button>}</div>
      {take.menu}
    </div>
  );
}
