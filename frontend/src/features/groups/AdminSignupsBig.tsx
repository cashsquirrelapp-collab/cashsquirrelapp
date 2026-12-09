import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { SignupFeed } from '../../../../shared/signupFeed';
import { BrandLockup } from '../../components/brand/BrandLogo';
import { Odometer } from '../marketing/v5/SignupCount';

// The sign-up total on its own, full screen (owner, 2026-12-09: "ย้ายเป็นเลขตัวใหญ่ๆ โดยที่ไม่เห็นข้อมูลของผู้ใช้ ... เอาไว้
// ดูยอดแล้วก็เอาไว้ถ่ายรูป"). Only the count, today's new accounts and when it was read: no name, picture, Public ID or
// address, so a photo of it shows nobody. It keeps counting with the card behind it (every 15 seconds while in view).
// Computers, iPads and phones; Esc or the close button goes back.

type Copy = (th: string, en: string) => string;

export default function AdminSignupsBig({ feed, failed, copy, locale, onClose }: {
  feed: SignupFeed; failed: boolean; copy: Copy; locale: string; onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; opener?.focus(); };
  }, [onClose]);
  const at = new Date(feed.at);
  const day = at.toLocaleDateString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'long', year: 'numeric' });
  const time = at.toLocaleTimeString(locale, { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
  return createPortal(
    <div className="asb" role="dialog" aria-modal="true" aria-label={copy('จำนวนบัญชีที่สมัคร', 'Accounts signed up')} data-testid="signups-big">
      <button ref={closeButton} type="button" className="asb-close" onClick={onClose} aria-label={copy('ปิดตัวเลขเต็มจอ', 'Close full screen')}><X size={20} aria-hidden="true" /></button>
      <div className="asb-body">
        <BrandLockup size={40} />
        <p className="asb-label">{copy('บัญชีที่สมัครแล้ว', 'Accounts signed up')}</p>
        <p className="asb-count" aria-label={copy(`${feed.total.toLocaleString(locale)} บัญชี`, `${feed.total.toLocaleString(locale)} accounts`)} data-testid="signups-big-count"><Odometer value={feed.total} /></p>
        <p className={`asb-today${feed.today ? '' : ' is-zero'}`} data-testid="signups-big-today">{copy(`วันนี้ +${feed.today.toLocaleString(locale)}`, `Today +${feed.today.toLocaleString(locale)}`)}</p>
      </div>
      <p className="asb-foot" data-testid="signups-big-time">
        <span className={`aact-live-dot${failed ? ' is-paused' : ''}`} aria-hidden="true" />
        {failed ? copy('เชื่อมต่อไม่ได้ชั่วคราว จะลองใหม่เอง', 'Connection lost, retrying') : copy(`ข้อมูล ณ ${day} เวลา ${time} น.`, `As of ${day}, ${time}`)}
      </p>
    </div>,
    document.body,
  );
}
