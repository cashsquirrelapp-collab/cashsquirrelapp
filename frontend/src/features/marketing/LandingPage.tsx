import React, { lazy, Suspense } from 'react';
import { tr } from '../../i18n/tr';
import { useLanguage } from '../../i18n/LanguageContext';
// The landing since 2026-12-08: design 2 "แชตกลางเวที" (./v6), a LINE chat in the middle of a CI stage, then the plans.
// The 2026-10-29 clean landing with liquid glass cards is kept in ./v5, the first own-style one in ./v4, the 2026-10-20
// SaaS landing in ./saas and the editorial one in ./editorial.
const Landing = lazy(() => import('./v6/ChatStageLanding'));
export default function LandingPage(_props: { onNavigate: (path: string) => void }) {
  // A new language draws the landing afresh (owner, 2026-10-30: the English switch beside เข้าสู่ระบบ), so its words,
  // their motion and the pinned scene are all set up in that language rather than swapped under running animations.
  const { language } = useLanguage();
  return <Suspense fallback={<div aria-label={tr("กำลังเปิดกระรอกตุนเงิน")} style={{minHeight:'100svh',background:'#FAF8F5'}} />}><Landing key={language} /></Suspense>;
}
