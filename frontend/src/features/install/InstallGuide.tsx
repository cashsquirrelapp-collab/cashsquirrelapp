import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Copy, Ellipsis, EllipsisVertical, Share, SquarePlus, X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { closeInstallGuide, installDevice, installWay, outsideLink, shareSpot, useInstallGuide } from '../../services/install';
import './install.css';

/** How to add Krarok to the home screen where the browser has no button of its own (services/install.ts): on an iPhone an
 *  arrow bounces at the share button's own place; inside LINE or TikTok it first opens the real browser. */
export function InstallGuide() {
  const open = useInstallGuide();
  const boxRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setCopied(false);
    const before = document.activeElement as HTMLElement | null;
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeInstallGuide(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, [open]);
  if (!open) return null;

  const device = installDevice();
  const way = installWay(device);
  const spot = shareSpot(device);
  const outside = way === 'in-line' || way === 'in-app';
  const link = outside ? outsideLink(way) : null;
  const copy = () => void navigator.clipboard?.writeText(window.location.origin).then(() => setCopied(true), () => undefined);
  const place = way === 'ios' ? spot : way === 'in-app' && !link ? 'top' : 'bottom-plain';
  const step = (icon: React.ReactNode, text: string) => <li><span className="ins-icon" aria-hidden="true">{icon}</span><span>{text}</span></li>;
  return createPortal(
    <div className={`ins-layer is-${place}`} data-testid="install-guide" data-way={way}>
      <div className="ins-scrim" onClick={closeInstallGuide} aria-hidden="true" />
      <div className="ins-box" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={boxRef}>
        <button type="button" className="ins-close" onClick={closeInstallGuide} aria-label={tr('ปิดหน้าต่าง')}><X size={18} strokeWidth={2.2} aria-hidden /></button>
        <img className="ins-app" src="/brand/home-v2/home-icon-192.png" width={56} height={56} alt="" />
        <h2 id={titleId}>{outside ? device.apple ? tr('เปิดใน Safari ก่อน') : tr('เปิดใน Chrome ก่อน') : tr('เพิ่ม Krarok ไปหน้าจอโฮม')}</h2>
        {outside ? (
          link ? <>
            <p>{tr('หน้านี้เปิดอยู่ในแอปอื่น จึงยังเพิ่มไปหน้าจอโฮมไม่ได้')}</p>
            <a className="ins-main" href={link}>{device.apple ? tr('เปิดใน Safari') : tr('เปิดใน Chrome')}</a>
          </> : <>
            <ol>
              {step(<Ellipsis size={20} strokeWidth={2.4} />, tr('กดปุ่มเมนูมุมขวาบน'))}
              {step(<Share size={18} strokeWidth={2.2} />, tr('เลือก เปิดในเบราว์เซอร์ หรือ เปิดใน Safari'))}
            </ol>
            <button type="button" className="ins-main is-quiet" onClick={copy} aria-live="polite"><Copy size={16} aria-hidden />{copied ? tr('คัดลอกแล้ว วางใน Safari ได้เลย') : tr('คัดลอกลิงก์ไปเปิดใน Safari')}</button>
          </>
        ) : way === 'ios' ? (
          <ol>
            {step(spot === 'bottom-more' ? <Ellipsis size={20} strokeWidth={2.4} /> : <Share size={18} strokeWidth={2.2} />, spot === 'bottom-more' ? tr('กดปุ่ม ⋯ ตรงลูกศร แล้วเลือก แชร์') : tr('กดปุ่มแชร์ตรงลูกศร'))}
            {step(<SquarePlus size={19} strokeWidth={2.1} />, tr('เลือก เพิ่มไปยังหน้าจอโฮม'))}
          </ol>
        ) : (
          <ol>
            {step(<EllipsisVertical size={20} strokeWidth={2.4} />, tr('กดเมนูของเบราว์เซอร์'))}
            {step(<SquarePlus size={19} strokeWidth={2.1} />, tr('เลือก ติดตั้งแอป หรือ เพิ่มลงในหน้าจอหลัก'))}
          </ol>
        )}
        {way === 'ios' && <p className="ins-after">{tr('จากนั้นเปิดจากไอคอนและเข้าสู่ระบบ แล้วเปิดการแจ้งเตือนได้เลย')}</p>}
      </div>
      {place !== 'bottom-plain' && <span className="ins-arrow" aria-hidden="true">{place === 'top' ? <ArrowUp size={30} strokeWidth={2.6} /> : <ArrowDown size={30} strokeWidth={2.6} />}</span>}
    </div>,
    document.body,
  );
}
