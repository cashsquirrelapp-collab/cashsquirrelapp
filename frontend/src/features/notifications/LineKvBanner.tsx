import React from 'react';
import { Camera, MessageSquareText, Wallet, X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { MascotPeek } from '../../components/mascot/MascotPeek';
import { LineLogo } from '../../components/ui/LineLogo';

// The weekly invitation to connect LINE (owner, 2026-12-06: "แบนเนอร์รอบนี้ ... อยากจะชวนทุกคนเชื่อมไลน์ก่อน เพราะว่ายังมียูเซอร์เก่า
// ยังไม่ได้เชื่อมไลน์ ... แล้วก็ใช้ผ่านไลน์ได้"). It took the place of the Pro poster, whose artwork carried an old price.
// Shown on the overview to an account with no LINE connected, at most once in 7 days (App keeps the date). Flat brick on
// a neutral card, no gradients (DESIGN.md); เลขากระรอก is the app's own MascotPeek, never redrawn. เชื่อม LINE opens
// ตั้งค่า › เชื่อมต่อ LINE; ✕ and ไว้ทีหลัง close it until next week. Only what every plan can do in LINE is promised.

const POINTS = [
  { icon: Camera, text: 'ส่งรูปสลิปหรือบิลในแชต เลขากระรอกบันทึกเป็นรายจ่ายให้' },
  { icon: MessageSquareText, text: 'พิมพ์บอกงานหรือรายจ่าย บันทึกให้โดยไม่ต้องเปิดแอป' },
  { icon: Wallet, text: 'ถามยอดเงินรอรับและงานที่ค้างได้ในแชต' },
] as const;

export default function LineKvBanner({ onClose, onConnect }: { onClose: () => void; onConnect: () => void }) {
  const cardRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <section ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="line-kv-title" data-testid="line-kv"
        className="relative w-full max-w-[400px] overflow-hidden rounded-3xl bg-brand-white text-brand-text shadow-[0_24px_60px_rgba(28,25,23,0.28)] outline-none">
        {/* The flat brick band; the squirrel holds on to the top edge of the white part below it. */}
        <div className="relative h-[132px] bg-[#E65F2B]">
          <span className="absolute left-5 top-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-white"><LineLogo size={30} /></span>
          <button type="button" onClick={onClose} aria-label={tr('ปิด')}
            className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30">
            <X size={18} strokeWidth={2.6} />
          </button>
        </div>
        <div className="relative px-6 pb-6 pt-5">
          <MascotPeek size={176} mood="happy" gear="headset" motion="peek" style={{ right: 28, bottom: 'calc(100% - 1px)' }} />
          <h2 id="line-kv-title" className="text-[22px] font-bold leading-[1.45]">{tr('เชื่อม LINE ใช้กระรอกในแชตได้เลย')}</h2>
          <p className="mt-1 text-[14px] leading-[1.6] text-brand-muted">{tr('บัญชีนี้ยังไม่ได้เชื่อม LINE เชื่อมครั้งเดียว ใช้เวลาไม่ถึง 1 นาที')}</p>
          <ul className="mt-4 grid gap-3">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-[14px] leading-[1.6]">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFF1E8] text-[#C24A16] dark:bg-[#E65F2B]/15 dark:text-[#FFA473]" aria-hidden="true"><Icon size={16} strokeWidth={2.2} /></span>
                <span className="min-w-0">{tr(text)}</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onConnect}
            className="mt-5 min-h-12 w-full cursor-pointer rounded-xl bg-[#E65F2B] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#D35221]">
            {tr('เชื่อม LINE')}
          </button>
          <button type="button" onClick={onClose}
            className="mt-2 min-h-11 w-full cursor-pointer rounded-xl px-4 text-[14px] font-medium text-brand-muted transition-colors hover:bg-brand-faint">
            {tr('ไว้ทีหลัง')}
          </button>
        </div>
      </section>
    </div>
  );
}
