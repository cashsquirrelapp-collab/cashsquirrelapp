import React from 'react';
import { Camera, Check, MessageSquareText, Receipt, Wallet, X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { MascotPeek } from '../../components/mascot/MascotPeek';
import { LineLogo } from '../../components/ui/LineLogo';
import './lineKv.css';

// The weekly invitation to connect LINE (owner, 2026-12-06: "แบนเนอร์รอบนี้ ... อยากจะชวนทุกคนเชื่อมไลน์ก่อน เพราะว่ายังมียูเซอร์เก่า
// ยังไม่ได้เชื่อมไลน์ ... แล้วก็ใช้ผ่านไลน์ได้"), drawn as an advertisement poster (owner, the same day: "แบนเนอร์มันจะต้องเป็นรูปที่
// เหมือนแบบโฆษณา", with a bank app's pop-up as the example): the poster, one button floating under it, ✕ on its corner.
// เลขากระรอก is the app's own MascotPeek, never redrawn, peeking out of a LINE-green box. Flat colours, no gradients
// (DESIGN.md). It took the place of the Pro poster, whose artwork carried an old price. Shown on the overview to an
// account with no LINE connected, at most once in 7 days (App keeps the date). เชื่อมเลย opens ตั้งค่า › เชื่อมต่อ LINE; ✕, Esc
// and a tap outside close it until next week.
// Two layouts: upright for phones and upright iPads, lying down for computers; each is scaled to fit the screen.

type Layout = { wide: boolean; w: number; h: number; scale: number };
// The size with the button under the card; `room` is the space ✕ and the floating slips need past the edges.
const TALL = { w: 400, h: 592, room: 56, max: 1.45 };
const WIDE = { w: 880, h: 532, room: 64, max: 1.25 };

function layoutFor(width: number, height: number): Layout {
  const wide = height / width <= 1.15;
  const size = wide ? WIDE : TALL;
  return { wide, w: size.w, h: size.h, scale: Math.min(size.max, (width - size.room) / size.w, (height - size.room) / size.h) };
}

function useLayout() {
  const [layout, setLayout] = React.useState(() => layoutFor(window.innerWidth, window.innerHeight));
  React.useEffect(() => {
    const onResize = () => setLayout(layoutFor(window.innerWidth, window.innerHeight));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return layout;
}

const CHIPS = [
  { icon: Camera, text: 'ส่งสลิป' },
  { icon: MessageSquareText, text: 'จดรายจ่าย' },
  { icon: Wallet, text: 'ถามยอดเงิน' },
] as const;

export default function LineKvBanner({ onClose, onConnect }: { onClose: () => void; onConnect: () => void }) {
  const { wide, w, h, scale } = useLayout();
  const cardRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // The squirrel's paws (64% down its artwork) rest on the green box's top edge.
  const peek = wide ? 260 : 230;
  const box = wide ? { left: 676, top: 316, width: 180 } : { left: 216, top: 428, width: 164 };
  return (
    <div className={`lkv ${wide ? 'is-wide' : 'is-tall'}`}>
      <div className="lkv-scrim" onClick={onClose} aria-hidden="true" />
      <div className="lkv-fit" style={{ width: w * scale, height: h * scale }}>
        <section ref={cardRef} tabIndex={-1} className="lkv-poster" role="dialog" aria-modal="true" aria-labelledby="line-kv-title"
          data-testid="line-kv" data-layout={wide ? 'wide' : 'tall'} style={{ width: w, height: h, transform: `scale(${scale})` }}>
          <div className="lkv-card">
            <span className="lkv-disc" aria-hidden="true" />
            <span className="lkv-ray is-1" aria-hidden="true" />
            <span className="lkv-ray is-2" aria-hidden="true" />
            <span className="lkv-logo" aria-hidden="true"><LineLogo size={34} /></span>
            <h2 id="line-kv-title" className="lkv-title">
              <span className="lkv-t1">{tr('ไม่ต้องเปิดแอป')}</span>
              <span className="lkv-t2">{tr('ทักกระรอกใน LINE')}</span>
            </h2>
            <p className="lkv-sub">{tr('พิมพ์บอกหรือส่งรูป เลขากระรอกบันทึกให้ในแชต')}</p>
            <ul className="lkv-chips">
              {CHIPS.map(({ icon: Icon, text }) => <li key={text}><i aria-hidden="true"><Icon size={14} strokeWidth={2.4} /></i>{tr(text)}</li>)}
            </ul>
            <p className="lkv-special"><span>{tr('เชื่อมครั้งเดียว')}</span><b>{tr('1 นาที')}</b><span>{tr('ใช้ได้ทุกแพ็กเกจ')}</span></p>
            {/* A picture of a LINE chat: bars only, no words. */}
            <span className="lkv-phone" aria-hidden="true">
              <span className="is-bar" />
              <span className="is-me" style={{ top: 50, width: '58%' }} />
              <span className="is-bot" style={{ top: 86, width: '66%' }} />
              <span className="is-me" style={{ top: 122, width: '44%' }} />
              <span className="is-bot" style={{ top: 158, width: '54%' }} />
            </span>
            <MascotPeek key={peek} size={peek} mood="excited" gear="headset" motion="peek"
              style={{ left: box.left + box.width / 2 - peek / 2, top: box.top - Math.round(peek * 0.64) + 1 }} />
            <span className="lkv-box" aria-hidden="true"><span><LineLogo size={40} /></span></span>
            {wide && <p className="lkv-note">{tr('เชื่อมได้ที่ ตั้งค่า › เชื่อมต่อ LINE')}</p>}
          </div>
          <span className="lkv-slip is-1" aria-hidden="true"><Receipt size={30} strokeWidth={2} /></span>
          <span className="lkv-slip is-2" aria-hidden="true"><Check size={30} strokeWidth={3} /></span>
          <button type="button" className="lkv-cta" onClick={onConnect}>{tr('เชื่อมเลย')}</button>
          <button type="button" className="lkv-close" onClick={onClose} aria-label={tr('ปิด')}><X size={20} strokeWidth={2.8} /></button>
        </section>
      </div>
    </div>
  );
}
