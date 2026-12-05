import React from 'react';
import { Camera, Check, ChevronLeft, MessageSquareText, Wallet, X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { LineLogo } from '../../components/ui/LineLogo';
import './lineKv.css';

// The weekly invitation to connect LINE (owner, 2026-12-06: "แบนเนอร์รอบนี้ ... อยากจะชวนทุกคนเชื่อมไลน์ก่อน เพราะว่ายังมียูเซอร์เก่า
// ยังไม่ได้เชื่อมไลน์ ... แล้วก็ใช้ผ่านไลน์ได้"), drawn as an advertisement poster: the picture, one button floating under it,
// ✕ on its corner. Round 4, from the owner's own materials ("ลองเอา UI แชทไปทำ ละก็เอาการ์ดที่เวลาแอดไป ... ขอโลโก้ไลน์ชัดๆ
// ใหญ่ ละเปลี่ยนตัวละครน้องใหม่ อันนี้ติดส้มเกิน"): a phone showing the LINE chat with the card a new friend gets, a big LINE
// logo, and the brown squirrel of the LINE cards (the existing picture files, never redrawn). It took the place of the
// Pro poster, whose artwork carried an old price. Shown on the overview to an account with no LINE connected, once on
// every load of the app (owner, 2026-12-06: shows on every refresh). เชื่อมเลย opens ตั้งค่า › เชื่อมต่อ LINE; ✕, Esc and a tap outside close it until the
// next refresh. One upright poster on every device, scaled to fit the screen. The owner chose this green poster over the cream
// one of round 5 ("กูชอบแบบนี้มากกว่า แค่เปลี่ยนโทรศัพท์"): the phone now shows a job being saved.

const W = 400;
const H = 592; // the card (520) and the button under it
const ROOM = 60; // ✕ and the floating bubbles reach past the edges
// Computers (a screen wider than it is tall, 1024 px and up) keep it about phone size and never more than 70% of the
// height (owner, 2026-12-06: "UI ในคอมแบนเนอร์ที่ขึ้นมาเด้งมามันใหญ่ไป"); phones and upright iPads let it grow.
const fitScale = () => {
  const computer = window.innerWidth >= 1024 && window.innerWidth > window.innerHeight;
  const max = computer ? Math.min(0.95, (window.innerHeight * 0.7) / H) : 1.3;
  return Math.min(max, (window.innerWidth - ROOM) / W, (window.innerHeight - ROOM) / H);
};

const CHIPS = [
  { icon: Camera, text: 'ส่งสลิป' },
  { icon: MessageSquareText, text: 'จดรายจ่าย' },
  { icon: Wallet, text: 'ถามยอดเงิน' },
] as const;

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
            <span className="lkv-disc" aria-hidden="true" />
            <span className="lkv-disc is-2" aria-hidden="true" />
            <span className="lkv-logo" aria-hidden="true"><LineLogo size={66} /></span>
            <h2 id="line-kv-title" className="lkv-title">
              <span className="lkv-t1">{tr('ไม่ต้องเปิดแอป')}</span>
              <span className="lkv-t2">{tr('ทักกระรอก')}</span>
              <span className="lkv-t3">{tr('ใน LINE ได้เลย')}</span>
            </h2>
            <ul className="lkv-chips">
              {CHIPS.map(({ icon: Icon, text }) => <li key={text}><i aria-hidden="true"><Icon size={13} strokeWidth={2.4} /></i>{tr(text)}</li>)}
            </ul>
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
            <p className="lkv-badge"><span>{tr('เชื่อมครั้งเดียว')}</span><b>{tr('1 นาที')}</b><span>{tr('ใช้ได้ทุกแพ็กเกจ')}</span></p>
            <img className="lkv-mascot" src="/line/mascot-v6-guide.png" alt="" />
          </div>
          <span className="lkv-pop is-1" aria-hidden="true"><Check size={16} strokeWidth={3.2} />{tr('บันทึกแล้ว')}</span>
          <span className="lkv-pop is-2" aria-hidden="true">{tr('ค่ากาแฟ 60')}</span>
          <button type="button" className="lkv-cta" onClick={onConnect}>{tr('เชื่อมเลย')}</button>
          <button type="button" className="lkv-close" onClick={onClose} aria-label={tr('ปิด')}><X size={20} strokeWidth={2.8} /></button>
        </section>
      </div>
    </div>
  );
}
