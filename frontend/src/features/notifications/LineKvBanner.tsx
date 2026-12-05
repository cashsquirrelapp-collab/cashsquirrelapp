import React from 'react';
import { Camera, Check, MessageSquareText, Receipt, Wallet, X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { MascotPeek } from '../../components/mascot/MascotPeek';
import { LineLogo } from '../../components/ui/LineLogo';
import './lineKv.css';

// The weekly invitation to connect LINE (owner, 2026-12-06: "แบนเนอร์รอบนี้ ... อยากจะชวนทุกคนเชื่อมไลน์ก่อน เพราะว่ายังมียูเซอร์เก่า
// ยังไม่ได้เชื่อมไลน์ ... แล้วก็ใช้ผ่านไลน์ได้"), drawn as an advertisement poster (owner, the same day: "แบนเนอร์มันจะต้องเป็นรูปที่
// เหมือนแบบโฆษณา ... กราฟิกมันต้องดึงดูดสายตาคน", with a bank app's pop-up as the example): a picture poster, one button
// floating under it, ✕ on its corner. The picture is a stage with LINE-green boxes (public/kv/line-connect-v1.jpg, no
// words and no character in it); เลขากระรอก is the app's own MascotPeek, never redrawn, peeking out of the open box.
// It took the place of the Pro poster, whose artwork carried an old price. Shown on the overview to an account with no
// LINE connected, at most once in 7 days (App keeps the date). เชื่อมเลย opens ตั้งค่า › เชื่อมต่อ LINE; ✕, Esc and a tap
// outside close it until next week. One upright poster on every device, scaled to fit the screen.

const W = 400;
const H = 592; // the card (520) and the button under it
const ROOM = 60; // ✕ and the floating slips reach past the edges
const fitScale = () => Math.min(1.3, (window.innerWidth - ROOM) / W, (window.innerHeight - ROOM) / H);

const CHIPS = [
  { icon: Camera, text: 'ส่งสลิป' },
  { icon: MessageSquareText, text: 'จดรายจ่าย' },
  { icon: Wallet, text: 'ถามยอดเงิน' },
] as const;

// The open box in the picture: its front top edge, in the poster's own pixels. The squirrel's paws rest on it.
const BOX = { centre: 230, top: 386 };
const PEEK = 200;

export default function LineKvBanner({ onClose, onConnect }: { onClose: () => void; onConnect: () => void }) {
  const [scale, setScale] = React.useState(fitScale);
  const cardRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    const onResize = () => setScale(fitScale());
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); };
  }, [onClose]);
  return (
    <div className="lkv">
      <div className="lkv-scrim" onClick={onClose} aria-hidden="true" />
      <div className="lkv-fit" style={{ width: W * scale, height: H * scale }}>
        <section ref={cardRef} tabIndex={-1} className="lkv-poster" role="dialog" aria-modal="true" aria-labelledby="line-kv-title"
          data-testid="line-kv" style={{ transform: `scale(${scale})` }}>
          <div className="lkv-card">
            <img className="lkv-bg" src="/kv/line-connect-v1.jpg" alt="" />
            <span className="lkv-shade" aria-hidden="true" />
            <span className="lkv-logo" aria-hidden="true"><LineLogo size={30} /></span>
            <h2 id="line-kv-title" className="lkv-title">
              <span className="lkv-t1">{tr('ไม่ต้องเปิดแอป')}</span>
              <span className="lkv-t2">{tr('ทักกระรอกใน LINE')}</span>
            </h2>
            <ul className="lkv-chips">
              {CHIPS.map(({ icon: Icon, text }) => <li key={text}><i aria-hidden="true"><Icon size={13} strokeWidth={2.4} /></i>{tr(text)}</li>)}
            </ul>
            <p className="lkv-special"><span>{tr('เชื่อมครั้งเดียว')}</span><b>{tr('1 นาที')}</b><span>{tr('ใช้ได้ทุกแพ็กเกจ')}</span></p>
            <MascotPeek size={PEEK} mood="excited" gear="headset" motion="peek" style={{ left: BOX.centre - PEEK / 2, top: BOX.top - Math.round(PEEK * 0.64) }} />
          </div>
          <span className="lkv-slip is-1" aria-hidden="true"><Receipt size={28} strokeWidth={2} /></span>
          <span className="lkv-slip is-2" aria-hidden="true"><Check size={28} strokeWidth={3} /></span>
          <button type="button" className="lkv-cta" onClick={onConnect}>{tr('เชื่อมเลย')}</button>
          <button type="button" className="lkv-close" onClick={onClose} aria-label={tr('ปิด')}><X size={20} strokeWidth={2.8} /></button>
        </section>
      </div>
    </div>
  );
}
