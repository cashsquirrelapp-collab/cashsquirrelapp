import React, { lazy, Suspense } from 'react';
import { tr } from '../../i18n/tr';
import { useLanguage } from '../../i18n/LanguageContext';
import { startPublicPixel } from '../../services/metaPixel';
import { openCookieSettings, readCookieConsent } from '../../services/cookieConsent';
import { pixelOn } from '../../../../shared/ads';
// The landing since 2026-10-29: clean and white with liquid glass cards, moved by GSAP (./v5). The first own-style
// landing of the same day is kept in ./v4, the 2026-10-20 SaaS landing in ./saas and the editorial one in ./editorial.
// Since 2026-12-08 it carries the LINE chat stage and the plan cards with examples from ./v6 (owner: the old pages stay).
const Landing = lazy(() => import('./v5/CleanLanding'));
export default function LandingPage(_props: { onNavigate: (path: string) => void }) {
  // Thai only since 2026-12-08 (owner: "เอาตัวเปลี่ยนภาษา ... ออก ตรงหน้า landing page เอาแค่ภาษาไทย"): the switch is gone and
  // a visitor who chose English earlier sees the landing in Thai. The English words stay in i18n for the app.
  const { language, setLanguage } = useLanguage();
  React.useEffect(() => { if (language !== 'th') setLanguage('th'); }, [language, setLanguage]);
  // Facebook ads (shared/ads.ts): with the Pixel on, a visitor who chose before ad cookies were named is asked once more,
  // and the Pixel runs only after "ยอมรับทั้งหมด". Without the Pixel, nothing here does anything.
  React.useEffect(() => {
    if (!pixelOn()) return;
    if (readCookieConsent()?.v === 1) openCookieSettings();
    return startPublicPixel();
  }, []);
  if (language !== 'th') return null;
  return <Suspense fallback={<div aria-label={tr("กำลังเปิดกระรอกตุนเงิน")} style={{minHeight:'100svh',background:'#FAF8F5'}} />}><Landing /></Suspense>;
}
