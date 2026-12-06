import React from 'react';
import type { StartBanner } from '../mobile/MobileStart';

// The overview's banner on computers and iPads (owner, 2026-12-07): one quiet card at the top of the right column,
// above เงินที่ต้องติดตาม, so the month's work value is never pushed down. The card stays put and only its words change
// by themselves every few seconds (no sliding, no close button); hovering or focusing holds them still for reading.
// The same entries as the phone's หน้าแรก banners.

const TICK_MS = 5000;

export function BannerTicker({ banners }: { banners: StartBanner[] }) {
  const [index, setIndex] = React.useState(0);
  const [held, setHeld] = React.useState(false);
  React.useEffect(() => {
    if (banners.length < 2 || held) return;
    const timer = window.setInterval(() => setIndex(value => (value + 1) % banners.length), TICK_MS);
    return () => window.clearInterval(timer);
  }, [banners.length, held]);
  if (!banners.length) return null;
  const at = index % banners.length;
  const banner = banners[at];
  const accent = banner.tone === 'pro' ? '#C9962E' : '#06C755';
  return (
    <button type="button" onClick={banner.onOpen} data-banner-ticker data-banner={banner.key} aria-live="polite"
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
      className="xm-card flex w-full cursor-pointer flex-col gap-2 rounded-[20px] border border-brand-border bg-brand-surface p-3.5 text-left transition-colors hover:bg-brand-faint">
      <span key={banner.key} className="banner-tick flex min-h-[48px] items-center gap-3">
        <img src={banner.art} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover object-top" style={{ background: accent }} />
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="text-[14px] font-semibold leading-[1.45] text-brand-text">{banner.title}</b>
          <span className="text-[12.5px] leading-[1.45] text-brand-muted">{banner.text}</span>
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 pl-[60px]">
        <span className="text-[12.5px] font-semibold leading-[1.5] text-[#E65F2B]">{banner.action}</span>
        {banners.length > 1 && (
          <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
            {banners.map((item, i) => <span key={item.key} className="h-1.5 rounded-full transition-all duration-300"
              style={{ width: i === at ? 14 : 6, background: i === at ? '#E65F2B' : 'rgba(120,113,108,0.35)' }} />)}
          </span>
        )}
      </span>
    </button>
  );
}
