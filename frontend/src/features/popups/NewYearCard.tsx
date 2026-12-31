import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { newYearWish, wishAddress } from '../../../../shared/newYearWishes';
import { currentLanguage } from '../../i18n/currentLanguage';
import { tr } from '../../i18n/tr';
import { popupBannersApi } from '../../services/popupBanners';
import { markNewYearCard, NEW_YEAR_DAY } from './newYear';
import './popupBanner.css';
import './newYearCard.css';

// การ์ดอวยพรปีใหม่ 2570 (newYear.ts): a folded paper card in the brand's brick red. It arrives closed with the person's name on
// the front, opens by itself once, and holds the year, whose 0 is Krarok's own mark, above the wish. In the app the words are
// the person's own (shared/newYearWishes.ts, as in LINE); the website's are for everyone. Nothing is sold
// and nothing is counted. It takes its turn like every other window (PopupBanners.tsx) and goes before them.

const SETTLE_MS = 900;
const RETRY_MS = 1500;
const somethingOpen = () => document.visibilityState !== 'visible' || !!document.querySelector('[aria-modal="true"], [data-broadcast-open]');

export interface NewYearPerson { name?: string | null; talkMode?: unknown; talkLearned?: unknown }

/** The name on the front, the heading and the wish. */
export function newYearWords(person: NewYearPerson | null, now = Date.now()): { to: string; title: string; body: string } {
  const eve = now < NEW_YEAR_DAY, who = person ? wishAddress(person.name) : null;
  if (currentLanguage === 'en') {
    const name = who?.replace(/^คุณ\s*/u, '') ?? null;
    return { to: name ? tr('ถึง {0}', name) : tr('ถึงทุกคน'), title: name ? tr('สวัสดีปีใหม่ {0}', name) : tr('สวัสดีปีใหม่'),
      body: tr('ขอให้ปีนี้สุขภาพร่างกายแข็งแรง หน้าที่การงานก้าวหน้า มีอนาคตที่สดใส และเป็นที่รักของทุกคน') };
  }
  const [title, ...body] = newYearWish(person ?? {}, eve).split('\n');
  return { to: who ? tr('ถึง {0}', who) : tr('ถึงทุกคน'), title: title!, body: body.join('\n') };
}

/** Paper pieces round the year: place (%), size, turn and which of the four flat colours. */
const PAPER: readonly [left: number, top: number, w: number, h: number, turn: number, tone: number][] = [
  [7, 16, 14, 6, -24, 0], [19, 8, 7, 7, 18, 2], [31, 15, 6, 15, 34, 1], [45, 8, 15, 6, 12, 2], [60, 17, 7, 7, 40, 0], [73, 8, 6, 14, -30, 1], [82, 21, 13, 6, 28, 0],
  [5, 76, 6, 14, 22, 1], [17, 87, 14, 6, -16, 2], [34, 78, 7, 7, 30, 0], [52, 88, 6, 13, 50, 1], [66, 79, 14, 6, 14, 0], [82, 88, 7, 7, -20, 2], [93, 77, 6, 13, 16, 1],
];

export default function NewYearCard({ accountId, person = null, ready, onOpenChange, onDone }: {
  /** In the app: the account that is asked whether it has had the card on another device. */
  accountId?: string;
  person?: NewYearPerson | null;
  /** The page has settled and nothing else should come first. */
  ready: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Closed: the next window may take its turn. */
  onDone: () => void;
}) {
  const [words, setWords] = React.useState<{ to: string; title: string; body: string } | null>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  /** The account answered that this is its first: not asked again while the card waits its turn. */
  const askedRef = React.useRef(false);
  const latest = React.useRef(person);
  latest.current = person;
  const titleId = React.useId();

  React.useEffect(() => {
    if (!ready || words) return;
    let timer = 0, gone = false;
    const tryOpen = async () => {
      if (somethingOpen()) { timer = window.setTimeout(tryOpen, RETRY_MS); return; }
      // No answer counts as not seen: this device keeps it from coming twice.
      const first = accountId && !askedRef.current ? await popupBannersApi.firstCard(accountId).then(answer => answer.first !== false, () => true) : true;
      if (first) askedRef.current = true;
      if (!first) { markNewYearCard(); if (!gone) onDone(); return; }
      if (gone) return;
      if (somethingOpen()) { timer = window.setTimeout(tryOpen, RETRY_MS); return; }
      markNewYearCard();
      setWords(newYearWords(latest.current));
    };
    timer = window.setTimeout(tryOpen, SETTLE_MS);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [ready, words, accountId, onDone]);

  const open = words !== null;
  React.useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);
  React.useEffect(() => {
    if (!open) return;
    document.body.dataset.popupOpen = '1';
    const previous = document.activeElement as HTMLElement | null;
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => { delete document.body.dataset.popupOpen; window.removeEventListener('keydown', onKey); previous?.focus?.({ preventScroll: true }); };
  }, [open, onDone]);

  if (!words) return null;
  return createPortal(
    <div className="pop-layer" data-testid="new-year-card">
      <div className="pop-scrim" onClick={onDone} aria-hidden="true" />
      <div ref={boxRef} className="ny-box" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="ny-card">
          <div className="ny-half ny-lid">
            <div className="ny-face ny-year" aria-hidden="true">
              {PAPER.map(([left, top, w, h, turn, tone], index) => <i key={index} className={`ny-paper is-${tone}`} style={{ left: `${left}%`, top: `${top}%`, width: w, height: h, '--ny-turn': `${turn}deg` } as React.CSSProperties} />)}
              <span className="ny-digits">257<img src="/brand/logo01-v1/symbol-white.svg" alt="" /></span>
            </div>
            <div className="ny-face ny-front" aria-hidden="true">
              <img src="/brand/logo01-v1/symbol-white.svg" alt="" />
              <span>{words.to}</span>
            </div>
          </div>
          <div className="ny-half ny-letter">
            <h2 id={titleId} className="ny-title">{words.title}</h2>
            <p className="ny-wish">{words.body}</p>
            <p className="ny-from">{tr('จากเลขากระรอก และทีม Krarok')}</p>
            <button type="button" className="pop-cta ny-thanks" onClick={onDone}>{tr('ขอบคุณ')}</button>
          </div>
          <button type="button" className="pop-close" onClick={onDone} aria-label={tr('ปิด')}><X size={18} strokeWidth={2.6} aria-hidden="true" /></button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
