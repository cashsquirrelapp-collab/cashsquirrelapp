import { ErrorBoundary } from './components/ui/ErrorBoundary';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './app/App.tsx';
import { LanguageProvider } from './i18n/LanguageContext';
import { CookieConsent } from './components/consent/CookieConsent';
import './index.css';
import { startSeason } from './features/season/season';
import { clearLegacyFinancialCache } from './services/privateCache';
import { startUpdateWatch } from './app/appUpdate';
import { markLineBottomBar } from './app/lineBottomBar';
import { keepSignupSource } from './services/signupSource';

// Remove old financial browser caches before authentication finishes.
clearLegacyFinancialCache();

// An ad's campaign tag in the address (?utm_source=facebook) is kept, so a sign-up here can say where it came from.
keepSignupSource();

// New builds open without an error page or a new sign-in (app/appUpdate.ts). Production only.
if ((import.meta as any).env?.PROD) startUpdateWatch();

// iPhone Safari ignores user-scalable=no for pinching, so the pinch itself is stopped (owner, 2026-11-22: lock the UI like
// an app, the job sheet zoomed and slid sideways).
for (const name of ['gesturestart', 'gesturechange'] as const) document.addEventListener(name, event => event.preventDefault(), { passive: false });

// Inside LINE on an iPhone the bottom strip is covered by LINE's bar; the phone layout keeps clear of it.
markLineBottomBar();

// The Christmas theme, on and off by its dates.
startSeason();

// Register PWA service worker
if ('serviceWorker' in navigator && (import.meta as any).env?.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((reg) => {
        console.log('PWA ServiceWorker registered successfully:', reg.scope);
      })
      .catch((err) => {
        console.log('PWA ServiceWorker registration failed:', err);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary><LanguageProvider>
      <App />
      <CookieConsent />
    </LanguageProvider></ErrorBoundary>
  </StrictMode>,
);
