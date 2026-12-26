import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import { tr, trc } from '../../i18n/tr';
import { COOKIE_SETTINGS_EVENT, readCookieConsent, saveCookieConsent } from '../../services/cookieConsent';
import { pixelOn } from '../../../../shared/ads';
import './cookieConsent.css';

// The cookie banner (owner, 2026-11-02): on the first visit to the landing (only there since 2026-12-16), until a choice is made; the footer's
// ตั้งค่าคุกกี้ brings it back. It says what the site really does (services/cookieConsent.ts) and offers the one real
// choice: everything, or essential cookies only (no usage statistics).
// One low strip since 2026-12-27 (owner: "ขอเป็นแถบเล็กๆสั้นๆ อย่าเอามาบังเยอะขนาดนั้น ... ประสบการณ์ครั้งแรกที่เห็นมันไม่ดี"): the card with the whole
// explanation covered a quarter to a third of a phone's first screen.
export function CookieConsent() {
  useLanguage(); // re-render in the language the visitor switches to
  const [open, setOpen] = React.useState(() => readCookieConsent() === null);
  React.useEffect(() => {
    const reopen = () => setOpen(true);
    window.addEventListener(COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, reopen);
  }, []);
  // The LINE sign-up page has its own agreements step and must not be covered (features/onboarding/LineStartPage.tsx).
  if (!open || window.location.pathname === '/line-start') return null;
  const choose = (stats: boolean) => { saveCookieConsent(stats); setOpen(false); };
  return (
    <section className="ck-banner" role="dialog" aria-modal="false" aria-label={tr('เว็บไซต์นี้ใช้คุกกี้')} aria-describedby="ck-text">
      <p id="ck-text">
        {/* Once the Facebook Pixel is on (shared/ads.ts), the strip names the ads too; "ยอมรับทั้งหมด" allows them and "เฉพาะที่จำเป็น" allows
            neither those nor the statistics. Which cookies, Meta's by name, and what is never sent are on the policy's own part. */}
        <span className="ck-long">{pixelOn() ? tr('เว็บไซต์นี้ใช้คุกกี้เก็บสถิติและวัดผลโฆษณา') : tr('เว็บไซต์นี้ใช้คุกกี้เก็บสถิติการใช้งาน')}</span>
        <span className="ck-short">{pixelOn() ? tr('คุกกี้สถิติและโฆษณา') : tr('คุกกี้เก็บสถิติ')}</span>{' '}
        <a href="/privacy#cookies" target="_blank" rel="noopener noreferrer">{trc('cookies', 'รายละเอียด')}</a>
      </p>
      <button type="button" className="ck-btn is-secondary" onClick={() => choose(false)}>{tr('เฉพาะที่จำเป็น')}</button>
      <button type="button" className="ck-btn is-primary" onClick={() => choose(true)}>{tr('ยอมรับทั้งหมด')}</button>
    </section>
  );
}
