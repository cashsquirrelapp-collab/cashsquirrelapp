import './index.css';
import { startSeason } from './features/season/season';
import { clearLegacyFinancialCache } from './services/privateCache';
import { startUpdateWatch } from './app/appUpdate';
import { markLineBottomBar } from './app/lineBottomBar';
import { watchVisibleHeight } from './app/visibleHeight';
import { keepSignupSource } from './services/signupSource';
import { landingFirst, sessionOpen } from './app/landingFirst';
import { start } from './app/boot';
// Listens for the browser's install prompt from the first moment (services/install.ts).
import './services/install';

// Since 2026-12-09 (owner: "เอาเลย แก้ความเร็วหน้าแรก") the app is its own download: this file does the start-up work
// below, decides whether this visit opens on the landing (app/landingFirst.ts) and draws the page (app/boot.tsx).

// Remove old financial browser caches before authentication finishes.
clearLegacyFinancialCache();

// An ad's campaign tag in the address (?utm_source=facebook) is kept, so a sign-up here can say where it came from.
keepSignupSource();

// New builds open without an error page or a new sign-in (app/appUpdate.ts). Production only.
if ((import.meta as any).env?.PROD) startUpdateWatch();

// iPhone Safari ignores user-scalable=no for pinching, so the pinch itself is stopped (owner, 2026-11-22: lock the UI like
// an app, the job sheet zoomed and slid sideways).
for (const name of ['gesturestart', 'gesturechange'] as const) document.addEventListener(name, event => event.preventDefault(), { passive: false });

// Inside LINE on an iPhone the page draws into the home-bar strip and keeps its tab bar clear of it (app/lineBottomBar.ts).
markLineBottomBar();
// The phone layout's height from what is really visible, for browsers whose toolbar covers part of 100dvh (app/visibleHeight.ts).
watchVisibleHeight();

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

const onLanding = landingFirst();
// The session check starts now, beside the page's download, not after it.
const session = onLanding ? sessionOpen() : null;
// A visitor's landing page starts downloading now, beside the session check. (Tried 2026-12-09: making this file tiny
// and fetching everything in one batch was slower on a slow phone connection, 6.4 s against 5.1 s to the LINE button,
// because this file's own download then waited for the stylesheets.)
if (onLanding) void import('./features/marketing/v5/CleanLanding').catch(() => { /* LandingPage asks again and shows the error */ });
start({ onLanding, session });
