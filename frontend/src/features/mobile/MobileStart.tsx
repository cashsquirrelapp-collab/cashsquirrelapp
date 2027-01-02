import React from 'react';
import { KsIcon } from './icons';
import { GLYPHS, type StartGlyph } from './glyphs';
import type { MobileHomeNext } from './MobileHome';
import { DonutRing, REST_COLOR, SPEND_COLORS } from '../../components/ui/DonutRing';

import { tr } from '../../i18n/tr';
// "หน้าแรก" on phones (owner, 2026-12-06: "หน้าแรกเราต้องทำเป็นแบนเนอร์ ... แล้วก็เมนูต่างๆให้กด"): banners that slide, the two
// records people make most as large buttons, a grid of pages, one line of the month's money and the next date. The
// figures moved to the การเงิน tab (MobileHome). It only draws: App decides which banners and pages this account sees.
// Order from the owner's pick (2026-12-22, design ก): the menu on the rust header with its rounded bottom, then the month's
// money, the two record buttons, what the month's spending went to (opens รายงาน › หมวดหมู่), the banners and the next date.

export type StartBanner = {
  key: string; tone: 'pro' | 'line';
  chip: string; title: string; text: string; action: string;
  /** Official art already in /public (never redrawn). */
  art: string;
  /** A finished banner picture (owner's graphics, 2026-12-06): phones 1080×400, shown 128px tall and cropped from the
   *  middle (keep words and faces in the centre 760×360); computers 2400×600. When given it is the whole banner; the
   *  words above stay as its accessible name. */
  picture?: { phone: string; desk: string };
  onOpen: () => void;
};
export type StartTile = {
  key: string; label: string; onOpen: () => void;
  /** A two-tone glyph in the page's own colour, or a picture (เลขากระรอก in the plan's outfit). */
  glyph?: StartGlyph; image?: string;
  /** A count (red) or a word (dark) on the tile's corner. */
  badge?: string;
};

export interface MobileStartProps {
  /** Under the menu: the row that adds Krarok to the home screen (features/install/InstallStrip.tsx). */
  install?: React.ReactNode;
  banners: StartBanner[];
  tiles: StartTile[];
  /** รับเงินจริง of the month on show, already formatted. */
  received: string;
  next: MobileHomeNext | null;
  onAddIncome: () => void;
  onAddExpense: () => void;
  onFinance: () => void;
  onCalendar: () => void;
  /** The month's spending: its total, already formatted, and each category's amount, largest first. */
  spend: { total: string; parts: number[] };
  /** รายงาน › หมวดหมู่, when this account may open รายงาน. */
  onReport?: () => void;
}

export function MobileStart(props: MobileStartProps) {
  const railRef = React.useRef<HTMLDivElement>(null);
  const [shown, setShown] = React.useState(0);
  const onScroll = () => {
    const rail = railRef.current;
    const first = rail?.firstElementChild as HTMLElement | null;
    if (!rail || !first) return;
    setShown(Math.min(props.banners.length - 1, Math.max(0, Math.round(rail.scrollLeft / (first.offsetWidth + 10)))));
  };
  return (
    <div className="ksm ksm-start">
      <h2 id="dashboard-title" className="ksm-sr-only">{tr("หน้าแรก")}</h2>

      {/* The menu on the header's rust, white discs in a rounded block that the page scrolls on under (owner's pick, design ก). */}
      <section className="ksm-start-hero" aria-label={tr("เมนู")}>
        <StartMenu tiles={props.tiles} label={tr("เมนู")} className="is-on-hero" />
      </section>

      {props.install}
      <button type="button" className="ksm-start-money" onClick={props.onFinance}>
        <span className="ksm-start-money-icon" aria-hidden="true">
          {/* A banknote coming in, filled like the menu's glyphs (owner, 2026-12-06: the thin coins icon looked weak). */}
          <svg width="26" height="26" viewBox="0 0 24 24">
            <rect x="2" y="6" width="17" height="11" rx="2.6" fill="currentColor" opacity=".35" />
            <rect x="4" y="8" width="17" height="11" rx="2.6" fill="currentColor" />
            <circle cx="12.5" cy="13.5" r="2.6" fill="#fff" />
            <circle cx="12.5" cy="13.5" r="1.1" fill="currentColor" />
            <circle cx="19" cy="6" r="4.2" fill="#C17817" stroke="var(--ksm-page)" strokeWidth="1.6" />
            <path d="M19 3.9v3.6m-1.6-1.5L19 7.6 20.6 6" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="ksm-grow"><small>{tr("เดือนนี้รับเงินแล้ว")}</small><b>{props.received}</b></span>
        <span className="ksm-start-money-link">{tr("ดูการเงิน")}<KsIcon name="chevron" size={16} /></span>
      </button>

      {/* What people record most: money in is the page's one filled button, money out the same size in white. */}
      <section className="ksm-start-quick" aria-label={tr("ทางลัดทำรายการ")}>
        <button type="button" className="ksm-start-add is-in" onClick={props.onAddIncome}>
          <span className="ksm-start-add-icon"><KsIcon name="arrowUp" size={22} /></span>
          <span className="ksm-grow"><b>{tr("เพิ่มรายรับ")}</b><small>{tr("งานหรือเงินเข้า")}</small></span>
        </button>
        <button type="button" className="ksm-start-add is-out" onClick={props.onAddExpense}>
          <span className="ksm-start-add-icon"><KsIcon name="arrowDown" size={22} /></span>
          <span className="ksm-grow"><b>{tr("เพิ่มรายจ่าย")}</b><small>{tr("จดหรือส่งสลิป")}</small></span>
        </button>
      </section>

      {/* Where the month's money went, as one ring (owner's pick, 2026-12-22); the card opens รายงาน › หมวดหมู่. */}
      {(() => {
        const body = (
          <>
            <DonutRing values={props.spend.parts} colors={props.spend.parts.map((_, index) => (index >= SPEND_COLORS.length ? REST_COLOR : SPEND_COLORS[index]))}
              size={76} stroke={11} />
            <span className="ksm-grow">
              <small>{tr("เดือนนี้ใช้ไป")}</small><b>{props.spend.total}</b>
              {props.onReport && <span className="ksm-start-spend-link">{tr("ดูรายงานหมวดหมู่")}<KsIcon name="chevron" size={16} /></span>}
            </span>
          </>
        );
        return props.onReport
          ? <button type="button" className="ksm-start-spend" onClick={props.onReport}>{body}</button>
          : <div className="ksm-start-spend">{body}</div>;
      })()}

      {props.banners.length > 0 && (
        <section className="ksm-banners" aria-label={tr("ข่าวและข้อเสนอ")}>
          <div className={`ksm-banner-rail${props.banners.length === 1 ? ' is-single' : ''}`} ref={railRef} onScroll={onScroll}>
            {props.banners.map(banner => (
              banner.picture ? (
                <button key={banner.key} type="button" className="ksm-banner is-picture" onClick={banner.onOpen} aria-label={`${banner.title} ${banner.action}`}>
                  <img src={banner.picture.phone} alt="" loading="lazy" />
                </button>
              ) : <button key={banner.key} type="button" className={`ksm-banner is-${banner.tone}`} onClick={banner.onOpen}>
                <span className="ksm-banner-words">
                  <span className="ksm-banner-chip">{banner.chip}</span>
                  <b>{banner.title}</b>
                  <span className="ksm-banner-text">{banner.text}</span>
                  <span className="ksm-banner-action">{banner.action}</span>
                </span>
                <img src={banner.art} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          {props.banners.length > 1 && (
            <div className="ksm-banner-dots" aria-hidden="true">
              {props.banners.map((banner, index) => <i key={banner.key} className={index === shown ? 'is-on' : undefined} />)}
            </div>
          )}
        </section>
      )}


      <div className="ksm-section-title">
        <h3>{tr("กำหนดถัดไป")}</h3>
        <button type="button" className="ksm-link" onClick={props.onCalendar}>{tr("ปฏิทิน")}{' '}<KsIcon name="chevron" size={17} /></button>
      </div>
      {props.next ? (
        <button type="button" className="ksm-agenda" onClick={props.next.onOpen}>
          <span className="ksm-date"><b>{props.next.day}</b><small>{props.next.month}</small></span>
          <span className="ksm-agenda-body">
            <span className="ksm-grow"><small><i aria-hidden="true" />{props.next.caption}</small><b>{props.next.title}</b></span>
            <KsIcon name="chevron" size={17} />
          </span>
        </button>
      ) : <p className="ksm-quiet">{tr("ยังไม่มีกำหนดที่จะถึงในเดือนนี้")}</p>}
    </div>
  );
}

/** The menu's round discs; หน้าแรก's menu and การเงิน's money pages (owner, 2026-12-15) share them. */
export function StartMenu({ tiles, label, className }: { tiles: StartTile[]; label: string; className?: string }) {
  return (
    <nav className={`ksm-start-grid${className ? ` ${className}` : ''}`} aria-label={label}>
      {tiles.map(tile => {
        const glyph = tile.glyph ? GLYPHS[tile.glyph] : null;
        const isCount = Boolean(tile.badge && /^\d+\+?$/.test(tile.badge));
        return (
          <button key={tile.key} type="button" className="ksm-start-tile" onClick={tile.onOpen}>
            <span className="ksm-start-disc">
              {tile.image
                ? <img src={tile.image} alt="" loading="lazy" />
                : glyph && <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: glyph.body }} />}
              {tile.badge && <i className={isCount ? 'is-count' : 'is-word'}>{tile.badge}</i>}
            </span>
            <span className="ksm-start-label">{tile.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
