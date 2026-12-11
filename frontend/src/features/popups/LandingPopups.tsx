import { lazy, Suspense, useEffect, useState } from 'react';

// The website's banners (PopupBanners.tsx): the landing is the ads' first page and must stay quick, so nothing about them
// is fetched until the page has loaded and a moment has passed; only then the window's code and the list come.
const PopupBanners = lazy(() => import('./PopupBanners'));
const AFTER_LOAD_MS = 2500;

export function LandingPopups({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let timer = 0;
    const start = () => { timer = window.setTimeout(() => setOn(true), AFTER_LOAD_MS); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
    return () => { window.removeEventListener('load', start); window.clearTimeout(timer); };
  }, []);
  if (!on) return null;
  return <Suspense fallback={null}><PopupBanners place="web" ready onNavigate={onNavigate} /></Suspense>;
}
