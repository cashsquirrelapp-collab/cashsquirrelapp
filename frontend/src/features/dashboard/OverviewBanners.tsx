import React from 'react';
import { X } from 'lucide-react';
import type { StartBanner } from '../mobile/MobileStart';
import { tr } from '../../i18n/tr';

// Banners above the overview on computers and iPads (owner, 2026-12-06: "ทำแบนเนอร์บนคอมด้วย ... ให้มันไม่รก"). The same
// entries as the phone's หน้าแรก, laid out for a wide page: one quiet row, the first banner wider, each closable. A
// closed banner stays away for a week on this device, so the page is never crowded by something already read.
// A narrow banner (chat docked beside the page) drops the picture, then puts its button under the words, so the words
// never run under the button.

const HIDE_MS = 7 * 24 * 60 * 60 * 1000;
const storeKey = (key: string) => `krarok.banner.${key}`;
function hidden(key: string): boolean {
  try { return Date.now() - Number(localStorage.getItem(storeKey(key)) || 0) < HIDE_MS; } catch { return false; }
}

export function OverviewBanners({ banners }: { banners: StartBanner[] }) {
  const [closed, setClosed] = React.useState<string[]>([]);
  const shown = banners.filter(banner => !closed.includes(banner.key) && !hidden(banner.key));
  if (!shown.length) return null;
  const close = (key: string) => {
    try { localStorage.setItem(storeKey(key), String(Date.now())); } catch { /* storage blocked: closed for this visit */ }
    setClosed(list => [...list, key]);
  };
  return (
    <section aria-label={tr("ข่าวและข้อเสนอ")} data-overview-banners className={`grid gap-3 ${shown.length > 1 ? 'min-[1080px]:grid-cols-[1.35fr_1fr]' : ''}`}>
      {shown.map(banner => {
        const pro = banner.tone === 'pro';
        if (banner.picture) return (
          <div key={banner.key} data-banner={banner.key} className="relative overflow-hidden rounded-[20px] bg-brand-faint" style={{ aspectRatio: shown.length > 1 ? '12 / 5' : '4 / 1' }}>
            <button type="button" onClick={banner.onOpen} aria-label={`${banner.title} ${banner.action}`} className="block h-full w-full cursor-pointer">
              <img src={shown.length > 1 ? banner.picture.phone : banner.picture.desk} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
            <button type="button" onClick={() => close(banner.key)} aria-label={tr("ปิด")}
              className="absolute right-2 top-2 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-black/25 text-white hover:bg-black/40">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
        return (
          <div key={banner.key} data-banner={banner.key} className="@container relative flex min-h-[104px] overflow-hidden rounded-[20px] text-white"
            style={{ background: pro ? '#4E2A1C' : '#06C755' }}>
            <button type="button" onClick={banner.onOpen} className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 py-3.5 pl-5 pr-12 text-left @max-[400px]:flex-col @max-[400px]:items-start @max-[400px]:gap-2">
              <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                <span className="rounded-full px-2.5 text-[11px] font-semibold leading-[1.6]"
                  style={pro ? { background: 'rgba(255,209,102,0.2)', color: '#FFD166' } : { background: 'rgba(255,255,255,0.22)' }}>{banner.chip}</span>
                <b className="text-[17px] font-semibold leading-[1.45]">{banner.title}</b>
                <span className="text-[13px] leading-[1.5] opacity-90">{banner.text}</span>
              </span>
              <span className="shrink-0 rounded-full px-4 py-1.5 text-[13px] font-semibold leading-[1.5]"
                style={pro ? { background: '#FFD166', color: '#4E2A1C' } : { background: '#FFFFFF', color: '#1C1917' }}>{banner.action}</span>
              <img src={banner.art} alt="" loading="lazy" className="pointer-events-none -my-3.5 h-[104px] w-[104px] shrink-0 self-end object-contain object-bottom @max-[520px]:hidden" />
            </button>
            <button type="button" onClick={() => close(banner.key)} aria-label={tr("ปิด")}
              className="absolute right-2 top-2 grid h-8 w-8 cursor-pointer place-items-center rounded-full text-white/80 hover:bg-white/15 hover:text-white">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </section>
  );
}
