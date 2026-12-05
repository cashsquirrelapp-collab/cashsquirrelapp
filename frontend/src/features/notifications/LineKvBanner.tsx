import React from 'react';
import { ArrowRight, Check, ChevronLeft, ClipboardCheck, Gift, X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { MascotPeek } from '../../components/mascot/MascotPeek';
import './lineKv.css';

// The weekly invitation to connect LINE (owner, 2026-12-06: "แบนเนอร์รอบนี้ ... อยากจะชวนทุกคนเชื่อมไลน์ก่อน เพราะว่ายังมียูเซอร์เก่า
// ยังไม่ได้เชื่อมไลน์ ... แล้วก็ใช้ผ่านไลน์ได้"), drawn as an advertisement poster. Round 5 follows the owner's reference picture
// ("มีโทรศัพท์มือถือออกมาเป็นไลน์ของเรา ... ต้องเอา UI หรือโลโก้ของเรา แล้วก็น้องก็ทำการถือโลโก้ใหญ่ๆ ... พื้นหลังก็เป็น gradient
// แบบสวยๆ"): our logo, the headline with LINE in its green, a phone showing our own LINE chat and the card a new friend
// gets, เลขากระรอก (the app's own MascotPeek, never redrawn) holding a big LINE logo, a facts bar and the button. It took
// the place of the Pro poster, whose artwork carried an old price. Shown on the overview to an account with no LINE
// connected, at most once in 7 days (App keeps the date). เชื่อมเลย opens ตั้งค่า › เชื่อมต่อ LINE; ✕, Esc and a tap outside
// close it until next week. One upright poster on every device, scaled to fit the screen.

const W = 400;
const H = 624;
const ROOM = 48; // ✕ reaches past the corner
const fitScale = () => Math.min(1.3, (window.innerWidth - ROOM) / W, (window.innerHeight - ROOM) / H);
const PEEK = 204;

// LINE's speech bubble with its wordmark, white, for the big tile the squirrel holds (the same drawing as LineLogo).
const LineMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#FFFFFF" d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" /></svg>
);
const Spark = ({ className }: { className: string }) => (
  <svg className={`lkv-spark ${className}`} aria-hidden="true" width="34" height="30" viewBox="0 0 34 30" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"><path d="M5 26 9 14M17 24V6M29 26l-4-12" /></svg>
);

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
            <svg className="lkv-waves" aria-hidden="true" viewBox="0 0 400 592" preserveAspectRatio="none">
              <defs>
                <linearGradient id="lkv-w1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FF9A5C" /><stop offset="1" stopColor="#E65F2B" /></linearGradient>
                <linearGradient id="lkv-w2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD9BF" /><stop offset="1" stopColor="#FFB98C" /></linearGradient>
                <linearGradient id="lkv-w3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#CDEBCF" /><stop offset="1" stopColor="#E9F6E6" /></linearGradient>
              </defs>
              <path d="M290 0h110v150c-30 34-74 26-92-6-16-30 8-60-4-92-6-18-22-32-14-52z" fill="url(#lkv-w3)" opacity=".9" />
              <path d="M0 0h120C96 34 60 40 34 70 14 94 16 124 0 140z" fill="url(#lkv-w2)" opacity=".7" />
              <path d="M0 250c40-26 86-6 104 34 20 46-6 84 22 128 30 46 96 44 130 84 22 26 26 62 20 96H0z" fill="url(#lkv-w2)" />
              <path d="M0 330c34-10 62 12 72 46 12 42-4 78 26 112 34 38 92 30 126 64 12 12 18 26 20 40H0z" fill="url(#lkv-w1)" />
              <path d="M400 470c-36 6-58 34-92 44-40 12-78-4-112 18-20 14-30 36-34 60h238z" fill="url(#lkv-w1)" opacity=".92" />
            </svg>
            <p className="lkv-brand" aria-hidden="true"><BrandLogo size={28} /><span>{tr('กระรอก')}</span><b>{tr('ตุนเงิน')}</b></p>
            <p className="lkv-kicker" id="line-kv-kicker">{tr('ไม่ต้องเปิดแอป')}</p>
            <h2 id="line-kv-title" className="lkv-title" aria-label={tr('ทักกระรอกใน LINE')}><span aria-hidden="true">{tr('ทักกระรอกใน')}</span><b aria-hidden="true">LINE</b></h2>
            <p className="lkv-sub">{tr('บันทึกงาน รายจ่าย และสลิป ได้ในแชต LINE')}</p>
            <Spark className="is-1" />
            <Spark className="is-2" />
            {/* A picture of our chat (owner: "เหมือนมึงบันทึกงาน ... บันทึกงานตัดต่อ 3,000 บาท ซึ่งน้องก็บันทึกให้"): a job typed in, saved. */}
            <div className="lkv-phone" aria-hidden="true">
              <div className="lkv-screen">
                <span className="lkv-notch" />
                <div className="lkv-ph-head"><ChevronLeft size={15} strokeWidth={2.6} />{tr('กระรอก')}</div>
                <span className="lkv-ph-me">{tr('งานตัดต่อ 3,000 บาท')}</span>
                <span className="lkv-ph-bot">{tr('รับทราบครับ บันทึกให้แล้ว')}</span>
                <div className="lkv-ph-card">
                  <span className="lkv-ph-done"><i><Check size={11} strokeWidth={3.4} /></i>{tr('บันทึกงานแล้ว')}<em>{tr('งาน')}</em></span>
                  <span className="lkv-ph-name">{tr('งานตัดต่อ')}</span>
                  <span className="lkv-ph-sum">{tr('3,000 บาท')}</span>
                  <span className="lkv-ph-open">{tr('เปิดในแอป')}</span>
                </div>
              </div>
            </div>
            <div className="lkv-hold" aria-hidden="true">
              <span className="lkv-tile"><LineMark /></span>
              <MascotPeek size={PEEK} mood="happy" motion="peek" style={{ left: 0, top: 140 - Math.round(PEEK * 0.64) + 3 }} />
            </div>
            <ul className="lkv-facts">
              <li><ClipboardCheck size={34} strokeWidth={1.8} aria-hidden="true" /><span>{tr('เชื่อมครั้งเดียว')}<b>{tr('1 นาที')}</b></span></li>
              <li className="is-rule" aria-hidden="true" />
              <li><Gift size={34} strokeWidth={1.8} aria-hidden="true" /><span>{tr('ใช้ได้ทุก')}<b>{tr('แพ็กเกจ')}</b></span></li>
            </ul>
            <button type="button" className="lkv-cta" onClick={onConnect}>{tr('เชื่อมเลย')}<ArrowRight size={26} strokeWidth={3} aria-hidden="true" /></button>
          </div>
          <button type="button" className="lkv-close" onClick={onClose} aria-label={tr('ปิด')}><X size={20} strokeWidth={2.8} /></button>
        </section>
      </div>
    </div>
  );
}
