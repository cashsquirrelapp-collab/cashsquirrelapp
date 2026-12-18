import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { tr } from '../../i18n/tr';

// Notion's side peek on the computer calendar (owner, 2026-12-12: "กดเข้าไปดูเนื้อหางานได้แล้วก็ดูบรีฟได้ข้างใน"): a page that
// slides in from the right over the calendar, the calendar still in sight on the left. Escape, the close button or a click
// on the calendar side closes it. `expandable` (owner, 2026-12-18: "กูอยากให้มันเป็นแบบยืดได้") adds a button that makes the page
// wider for reading a long brief; the choice is kept on this computer.
const WIDE_KEY = 'krarok_side_page_wide';
export function SidePeek({ open, onClose, label, children, testId, expandable = false }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode; testId?: string; expandable?: boolean }) {
  const [wide, setWide] = React.useState(() => { try { return expandable && localStorage.getItem(WIDE_KEY) === '1'; } catch { return false; } });
  const toggle = () => { setWide(!wide); try { localStorage.setItem(WIDE_KEY, wide ? '0' : '1'); } catch { /* private mode: just don't remember */ } };
  const round = 'flex h-8 w-8 items-center justify-center rounded-full bg-[rgba(118,118,128,0.12)] text-brand-text/70 transition-colors hover:bg-[rgba(118,118,128,0.2)] hover:text-brand-text cursor-pointer';
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[215]" key="side-peek">
          <motion.div className="absolute inset-0 bg-black/15" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose} />
          <motion.aside role="dialog" aria-modal="true" aria-label={label} data-testid={testId}
            initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute inset-y-0 right-0 flex ${wide ? 'w-[min(920px,94vw)]' : 'w-[min(520px,100vw)]'} flex-col border-l border-brand-border bg-brand-white shadow-[-24px_0_60px_-30px_rgba(48,32,24,0.35)] transition-[width] duration-200 motion-reduce:transition-none dark:bg-[#1B1C20]`}>
            <div className="flex h-12 shrink-0 items-center justify-end gap-2 px-3">
              {expandable && (
                <button type="button" onClick={toggle} aria-pressed={wide} aria-label={wide ? tr("ย่อหน้านี้") : tr("ขยายหน้านี้")} title={wide ? tr("ย่อหน้านี้") : tr("ขยายหน้านี้")} className={round}>
                  {wide ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}</button>
              )}
              <button type="button" onClick={onClose} aria-label={tr("ปิด")} className={round}>
                <X className="h-4 w-4" strokeWidth={2.2} /></button>
            </div>
            {children}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** One property of the page, as Notion lists them: a muted label with its icon, the value beside it. */
export function PeekRow({ icon: Icon, label, htmlFor, children }: { icon: React.ComponentType<{ className?: string }>; label: string; htmlFor?: string; children: React.ReactNode }) {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div className="grid min-h-10 grid-cols-[132px_minmax(0,1fr)] items-start gap-3 py-1">
      <Label {...(htmlFor ? { htmlFor } : {})} className="flex items-center gap-2 pt-2.5 text-[13px] leading-5 text-brand-muted"><Icon className="h-4 w-4 shrink-0" aria-hidden="true" />{label}</Label>
      <div className="min-w-0 text-[14px] leading-6 text-brand-text">{children}</div>
    </div>
  );
}
