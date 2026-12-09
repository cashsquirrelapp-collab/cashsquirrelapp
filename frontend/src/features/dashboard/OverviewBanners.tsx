import React from 'react';
import type { StartBanner } from '../mobile/MobileStart';

// The overview's banner on computers and iPads: one card at the top of the right column, above เงินที่ต้องติดตาม, so the
// month's work value is never pushed down (owner, 2026-12-07). Owner, 2026-12-09: the banners slide here too, like the
// phone's หน้าแรก. A banner with a finished picture shows the picture; the others keep their worded card. They move
// on by themselves every few seconds; hovering or focusing holds them still for reading, the dots jump to one, and on
// an iPad a swipe moves them. A picture lifts off the page with the phone banner's shadow, light edge and sheen. The same
// entries as the phone's หน้าแรก banners.

const TICK_MS = 5000;
const SWIPE_PX = 40;

export function BannerTicker({ banners }: { banners: StartBanner[] }) {
  const [index, setIndex] = React.useState(0);
  const [held, setHeld] = React.useState(false);
  const touchX = React.useRef<number | null>(null);
  const swiped = React.useRef(false);
  React.useEffect(() => {
    if (banners.length < 2 || held) return;
    const timer = window.setInterval(() => setIndex(value => (value + 1) % banners.length), TICK_MS);
    return () => window.clearInterval(timer);
  }, [banners.length, held]);
  if (!banners.length) return null;
  const at = index % banners.length;
  const step = (by: number) => setIndex(value => (value % banners.length + by + banners.length) % banners.length);
  return (
    <div data-banner-ticker data-banner={banners[at].key}
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
      onTouchStart={event => { touchX.current = event.touches[0]?.clientX ?? null; swiped.current = false; }}
      onTouchEnd={event => {
        const start = touchX.current, end = event.changedTouches[0]?.clientX;
        touchX.current = null;
        if (start === null || end === undefined || Math.abs(end - start) < SWIPE_PX || banners.length < 2) return;
        swiped.current = true;
        step(end < start ? 1 : -1);
      }}
      // clip, not just hidden: focusing a dot or a slide must never scroll the box sideways (hidden still lets the
      // browser scroll it); browsers without clip keep overflow-hidden.
      style={{ overflow: 'clip' }}
      className={`xm-card relative w-full overflow-hidden rounded-[20px] border transition-[box-shadow,border-color] duration-300 ${banners[at].picture
        ? 'border-transparent shadow-[0_1px_2px_rgba(60,22,8,0.16),0_10px_22px_-8px_rgba(60,22,8,0.38)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.4),0_10px_24px_-8px_rgba(0,0,0,0.6)]'
        : 'border-brand-border'}`}>
      <div className="flex transition-transform duration-500 ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none"
        style={{ transform: `translateX(-${at * 100}%)` }}>
        {banners.map((banner, i) => {
          const shown = i === at;
          const open = () => { if (swiped.current) { swiped.current = false; return; } banner.onOpen(); };
          if (banner.picture) return (
            <button key={banner.key} type="button" onClick={open} aria-label={`${banner.title} ${banner.action}`} aria-hidden={!shown} tabIndex={shown ? 0 : -1}
              className="relative block aspect-[1080/400] w-full shrink-0 basis-full cursor-pointer bg-brand-faint">
              <img src={banner.picture.desk} alt="" loading={i === 0 ? 'eager' : 'lazy'} draggable={false} className="block h-full w-full object-cover" />
              {/* the same light edge and glass sheen as the phone's picture banners */}
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16),inset_0_1px_0_rgba(255,255,255,0.4)]"
                style={{ background: 'linear-gradient(155deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.05) 26%, rgba(255,255,255,0) 42%)' }} />
            </button>
          );
          const accent = banner.tone === 'pro' ? '#C9962E' : '#06C755';
          return (
            <button key={banner.key} type="button" onClick={open} aria-hidden={!shown} tabIndex={shown ? 0 : -1}
              className="flex min-h-[118px] w-full shrink-0 basis-full cursor-pointer flex-col justify-center gap-2 bg-brand-surface p-3.5 pb-6 text-left transition-colors hover:bg-brand-faint">
              <span className="flex min-h-[48px] items-center gap-3">
                <img src={banner.art} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover object-top" style={{ background: accent }} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="text-[14px] font-semibold leading-[1.45] text-brand-text">{banner.title}</b>
                  <span className="text-[12.5px] leading-[1.45] text-brand-muted">{banner.text}</span>
                </span>
              </span>
              <span className="pl-[60px] text-[12.5px] font-semibold leading-[1.5] text-[#E65F2B]">{banner.action}</span>
            </button>
          );
        })}
      </div>
      {banners.length > 1 && (
        <span className="absolute bottom-2 right-2.5 flex items-center gap-1 rounded-full bg-[rgba(28,25,23,0.32)] px-1.5 py-1">
          {banners.map((banner, i) => (
            <button key={banner.key} type="button" onClick={() => setIndex(i)} aria-label={banner.title} aria-current={i === at ? 'true' : undefined}
              className="h-1.5 cursor-pointer rounded-full transition-all duration-300 motion-reduce:transition-none"
              style={{ width: i === at ? 14 : 6, background: i === at ? '#FFFFFF' : 'rgba(255,255,255,0.55)' }} />
          ))}
        </span>
      )}
    </div>
  );
}
