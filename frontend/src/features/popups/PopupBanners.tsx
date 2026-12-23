import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { pickPopup, popupLinkKind, type PopupNotice, type PopupViewer } from '../../../../shared/popupBanners';
import { tr } from '../../i18n/tr';
import { markShown, popupBannersApi, readShown } from '../../services/popupBanners';
import './popupBanner.css';

// แบนเนอร์/โฆษณา (shared/popupBanners.ts; owner, 2026-12-11): the owner's picture in one centred window when the app or
// the website opens, on phones and computers alike. One at a time, the highest priority first; it waits until the page
// has settled and no other window is open (the welcome questions, a guide, the LINE poster, the team's message), and the
// cookie banner steps aside while it is open. ✕, Esc and a tap outside close it; the button opens its link.

type Card = Pick<PopupNotice, 'title' | 'body' | 'buttonLabel' | 'buttonLink' | 'width' | 'height' | 'picture'>;

/** The card itself: the real window and the admin page's preview. */
export function PopupCard({ banner, onClose, onOpen, titleId, preview = false }: {
  banner: Card;
  onClose?: () => void;
  onOpen?: () => void;
  titleId?: string;
  /** The admin page's preview: drawn in place, nothing to tap. */
  preview?: boolean;
}) {
  const hasText = !!(banner.title || banner.body || banner.buttonLabel);
  const action = !preview && banner.buttonLink ? onOpen : undefined;
  const ratio = `${Math.max(16, banner.width)} / ${Math.max(16, banner.height)}`;
  return (
    <div className={`pop-card${hasText ? ' has-text' : ''}${preview ? ' is-preview' : ''}`} style={{ '--pop-ratio': `${banner.width / banner.height}` } as React.CSSProperties}>
      <div className="pop-picture" style={{ aspectRatio: ratio }}>
        {banner.picture
          ? (action
            // A tap on the picture does what the button does (the button is the one keyboards and screen readers use).
            ? <div className="pop-picture-link" onClick={action}><img src={banner.picture} alt={banner.title || tr('ประกาศจากทีมกระรอก')} /></div>
            : <img src={banner.picture} alt={banner.title || tr('ประกาศจากทีมกระรอก')} />)
          : <span className="pop-picture-empty">{tr('รูปแบนเนอร์จะแสดงตรงนี้')}</span>}
      </div>
      {hasText && (
        <div className="pop-text">
          {banner.title && <h2 id={titleId} className="pop-title">{banner.title}</h2>}
          {banner.body && <p className="pop-body">{banner.body}</p>}
          {banner.buttonLabel && (preview
            ? <span className="pop-cta" aria-hidden="true">{banner.buttonLabel}</span>
            : <button type="button" className="pop-cta" onClick={onOpen}>{banner.buttonLabel}</button>)}
        </div>
      )}
      {onClose && <button type="button" className="pop-close" onClick={onClose} aria-label={tr('ปิด')}><X size={18} strokeWidth={2.6} aria-hidden="true" /></button>}
    </div>
  );
}

/** The window: the scrim, the card, Esc to close; the cookie banner steps aside while it is open. */
export function PopupWindow({ banner, onClose, onOpen }: { banner: Card; onClose: () => void; onOpen: () => void }) {
  const titleId = React.useId();
  const boxRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    document.body.dataset.popupOpen = '1';
    const previous = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector<HTMLButtonElement>('.pop-close')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      delete document.body.dataset.popupOpen;
      window.removeEventListener('keydown', onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  return createPortal(
    <div className="pop-layer" data-testid="popup-banner" data-real-money>
      <div className="pop-scrim" onClick={onClose} aria-hidden="true" />
      <div ref={boxRef} className="pop-box" role="dialog" aria-modal="true" {...(banner.title ? { 'aria-labelledby': titleId } : { 'aria-label': tr('ประกาศจากทีมกระรอก') })}>
        <PopupCard banner={banner} onClose={onClose} onOpen={onOpen} titleId={titleId} />
      </div>
    </div>,
    document.body,
  );
}

/** Another window, guide or poster is on screen (every one of them is an aria-modal dialog), or the page is hidden. */
const somethingOpen = () => document.visibilityState !== 'visible' || !!document.querySelector('[aria-modal="true"], [data-broadcast-open]');

const SETTLE_MS = 1500;
const RETRY_MS = 2000;
/** An app left open asks again when it comes back on screen after this long. */
const RECHECK_MS = 30 * 60_000;

export default function PopupBanners({ place, viewer = null, ready, onNavigate, onOpenChange }: {
  place: 'app' | 'web';
  /** The signed-in person (the app); the website has none. */
  viewer?: PopupViewer | null;
  /** The page has loaded and nothing else should come first. */
  ready: boolean;
  /** A link to a page of this site (/plans); an https:// link opens in a new tab. */
  onNavigate: (path: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [list, setList] = React.useState<PopupNotice[] | null>(null);
  const [open, setOpen] = React.useState<{ banner: PopupNotice; device: string } | null>(null);
  const [visit, setVisit] = React.useState(0);
  const checkedAt = React.useRef(0);
  const shownThisVisit = React.useRef(false);

  // Asked once the page is ready, and again when an app left open comes back after a while (a new visit).
  React.useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && checkedAt.current && Date.now() - checkedAt.current > RECHECK_MS) {
        shownThisVisit.current = false; setList(null); setVisit(value => value + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  React.useEffect(() => {
    if (!ready || list) return;
    const controller = new AbortController();
    checkedAt.current = Date.now();
    popupBannersApi.showing(place, controller.signal)
      .then(result => { if (!controller.signal.aborted) setList(Array.isArray(result?.popups) ? result.popups : []); })
      .catch(() => { if (!controller.signal.aborted) setList([]); });
    return () => controller.abort();
  }, [ready, list, place, visit]);

  const chosen = React.useMemo(() => (list ? pickPopup(list, { place, viewer, shown: readShown() }) : null),
    // The viewer's facts are compared, not the object the page makes again on every render.
    [list, place, viewer?.plan, viewer?.lineLinked, viewer?.createdAt]);

  // The picture is fetched first, so the window opens whole; then it waits for a quiet moment.
  React.useEffect(() => {
    if (!chosen || !ready || open || shownThisVisit.current) return;
    let alive = true;
    let timer = 0;
    const image = new Image();
    const tryOpen = () => {
      if (!alive) return;
      if (somethingOpen()) { timer = window.setTimeout(tryOpen, RETRY_MS); return; }
      shownThisVisit.current = true;
      const device = markShown(chosen.id);
      setOpen({ banner: chosen, device });
      popupBannersApi.event(chosen.id, 'view', device);
    };
    image.onload = () => { timer = window.setTimeout(tryOpen, SETTLE_MS); };
    image.onerror = () => { /* no picture, no window */ };
    image.src = chosen.picture;
    return () => { alive = false; window.clearTimeout(timer); image.onload = null; };
  }, [chosen, ready, open]);

  React.useEffect(() => { onOpenChange?.(!!open); }, [open, onOpenChange]);

  const close = React.useCallback(() => {
    if (open) popupBannersApi.event(open.banner.id, 'close', open.device);
    setOpen(null);
  }, [open]);
  if (!open) return null;
  const follow = () => {
    const { banner, device } = open;
    popupBannersApi.event(banner.id, 'click', device);
    setOpen(null);
    const kind = popupLinkKind(banner.buttonLink);
    if (kind === 'url') window.open(banner.buttonLink, '_blank', 'noopener,noreferrer');
    else if (kind === 'path') onNavigate(banner.buttonLink);
  };
  return <PopupWindow banner={open.banner} onClose={close} onOpen={follow} />;
}
