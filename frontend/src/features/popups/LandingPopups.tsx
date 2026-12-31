import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { newYearCardDue } from './newYear';

// The website's banners (PopupBanners.tsx): the landing is the ads' first page and must stay quick, so nothing about them
// is fetched until the page has loaded and a moment has passed; only then the window's code and the list come.
const PopupBanners = lazy(() => import('./PopupBanners'));
const NewYearCard = lazy(() => import('./NewYearCard'));
const AFTER_LOAD_MS = 2500;
/** The New Year card comes sooner: it is what the visit opens with, and it settles a moment itself. */
const CARD_AFTER_LOAD_MS = 300;

export function LandingPopups({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [on, setOn] = useState(false);
  const [card, setCard] = useState(() => newYearCardDue('web'));
  const cardDone = useCallback(() => setCard(false), []);
  useEffect(() => {
    let timer = 0;
    const start = () => { timer = window.setTimeout(() => setOn(true), card ? CARD_AFTER_LOAD_MS : AFTER_LOAD_MS); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
    return () => { window.removeEventListener('load', start); window.clearTimeout(timer); };
    // Only the first answer sets the pace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!on) return null;
  // A key of its own: without one React keeps the closed card alive, hidden, while the banners' code is fetched.
  if (card) return <Suspense key="new-year" fallback={null}><NewYearCard place="web" ready onDone={cardDone} /></Suspense>;
  return <Suspense fallback={null}><PopupBanners place="web" ready onNavigate={onNavigate} /></Suspense>;
}
