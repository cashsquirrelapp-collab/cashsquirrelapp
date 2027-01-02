import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { LanguageProvider, useLanguage } from '../i18n/LanguageContext';
import { CookieConsent } from '../components/consent/CookieConsent';
import LandingPage from '../features/marketing/LandingPage';
import { FullPageLoader } from '../components/ui/FullPageLoader';
import { LandingPopups } from '../features/popups/LandingPopups';
import { useDelayedLoader } from '../hooks/useDelayedLoader';
import { hideSplash } from './splash';
import { addToHomeScreen, useInstallGuide } from '../services/install';

// Draws the page: the landing or the app (app/landingFirst.ts decides which first). Part of main.tsx's own file.

// The app is its own download; the landing does not wait for it.
export const loadApp = () => import('./App.tsx');
const App = lazy(loadApp);
const InstallGuide = lazy(() => import('../features/install/InstallGuide').then(module => ({ default: module.InstallGuide })));

/** The add-to-home-screen guide, over the landing or the app. ?install=1 (the link out of LINE or TikTok) opens it by itself. */
function InstallHelp() {
  const open = useInstallGuide();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('install') !== '1') return;
    params.delete('install'); params.delete('openExternalBrowser');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`);
    void addToHomeScreen();
  }, []);
  return open ? <Suspense fallback={null}><InstallGuide /></Suspense> : null;
}


type Start = { onLanding: boolean; session: Promise<boolean> | null };

/** The landing, or the app. A landing visit waits for the session check main.tsx started (a person just back from
 *  Google or Facebook sign-in has a session this browser cannot see yet) and opens the app if there is one; after 4
 *  seconds without an answer the landing shows, and a late "signed in" still opens the app. */
function Root({ onLanding, session }: Start) {
  const [mode, setMode] = useState<'checking' | 'landing' | 'app'>(onLanding ? 'checking' : 'app');
  const { language, setLanguage } = useLanguage();
  // The landing opened in Thai without saving it; a signed-in person gets the app in the language they chose.
  useEffect(() => {
    if (!onLanding || mode !== 'app') return;
    let saved: string | null = null;
    try { saved = window.localStorage.getItem('cashflow_language'); } catch { /* none */ }
    if (saved === 'en' && language !== 'en') setLanguage('en');
  }, [onLanding, mode, language, setLanguage]);
  useEffect(() => {
    if (!onLanding || !session) return;
    let alive = true;
    const late = window.setTimeout(() => { if (alive) setMode(current => (current === 'checking' ? 'landing' : current)); }, 4000);
    void session.then(open => { if (alive) setMode(open ? 'app' : current => (current === 'app' ? current : 'landing')); });
    return () => { alive = false; window.clearTimeout(late); };
  }, [onLanding, session]);
  useEffect(() => { if (mode === 'landing') hideSplash(); }, [mode]);
  // A slow session check shows the logo, as the app did before (owner, 2026-11-02); a quick one shows nothing.
  const slowCheck = useDelayedLoader(mode === 'checking');
  if (mode === 'app') return <Suspense fallback={null}><App /></Suspense>;
  if (mode === 'checking') return slowCheck ? <FullPageLoader /> : null;
  // The owner's banners for the website (owner, 2026-12-11), a while after the page has loaded. The cookie question is
  // asked here only (owner, 2026-12-16: "เอาไว้หน้า landing page ก็ได้ ... แอปเราไม่ต้องถาม มันเสียมูด"): the app never
  // shows it, and with no choice made it counts statistics on, as usageStatsAllowed() says.
  // The banner comes first, so it is listening before LandingPage asks a version-1 visitor again.
  return <><CookieConsent /><LandingPage onNavigate={path => { window.location.assign(path); }} /><LandingPopups onNavigate={path => { window.location.assign(path); }} /></>;
}

export function start({ onLanding, session }: Start): void {
  if (!onLanding) void loadApp();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary><LanguageProvider initial={onLanding ? 'th' : undefined}>
        <Root onLanding={onLanding} session={session} />
        <InstallHelp />
      </LanguageProvider></ErrorBoundary>
    </StrictMode>,
  );
}
