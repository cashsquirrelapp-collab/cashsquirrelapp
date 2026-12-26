import { expect, test, type Page } from '@playwright/test';

// The landing opens without the app (owner, 2026-12-09: "เอาเลย แก้ความเร็วหน้าแรก"): a visitor downloads the landing's own
// files, not the app's (about 370 KB compressed) or the 1024 px mascot pictures (about 2 MB); anyone the server or this
// browser knows as signed in still gets the app at the home page. Every account here is made up.

test.use({ serviceWorkers: 'block' });

const HERO = 'ผู้ช่วยจัดการงานของฟรีแลนซ์'; // tightened 2026-12-23 (owner: "มันยาวไป มันเยอะไป")

function watch(page: Page) {
  const urls: string[] = [];
  page.on('request', request => urls.push(new URL(request.url()).pathname));
  return {
    urls,
    app: () => urls.some(path => /^\/assets\/App-[\w-]+\.js$/.test(path)),
    bigMascots: () => urls.filter(path => path.startsWith('/line/mascot-v6-')),
  };
}

test('a visitor gets the landing from its own files: no app, no 1024 px mascot pictures', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
  const seen = watch(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?utm_source=facebook&utm_campaign=dec');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(HERO);
  await expect(page.locator('a[href^="https://line.me/"]').first()).toBeVisible();
  // Down the whole page, so every lazy picture has its turn.
  for (let y = 0; y < 21000; y += 700) { await page.evaluate(top => window.scrollTo(0, top), y); await page.waitForTimeout(60); }
  await page.waitForTimeout(800);
  expect(seen.app()).toBe(false);
  expect(seen.bigMascots()).toEqual([]);
  // The app's pictures: a phone gets the phone's, and of the computer's only the big board's four views, the two small drawings pinned to the cover to try (owner's new landing, 2026-12-22), and the two close-ups of "ต่างจากจดเองอย่างไร" (40 KB together, 2026-12-23).
  const shots = seen.urls.filter(path => path.startsWith('/landing-v7/')).map(path => path.slice('/landing-v7/'.length));
  expect(shots).toEqual(expect.arrayContaining(['phone-board.webp', 'phone-edit.webp', 'phone-calendar.webp', 'board.webp']));
  expect(shots.filter(name => !name.startsWith('phone-') && !['qr.webp', 'board.webp', 'calendar.webp', 'table.webp', 'timeline.webp', 'pins/camera.webp', 'pins/sea.webp', 'better-board.webp', 'better-month.webp'].includes(name))).toEqual([]);
});

test('signed in on the server but not yet in this browser (back from Google sign-in at /): the app opens, not the landing', async ({ page }) => {
  const user = { id: '00000000-0000-4000-8000-00000000c0de', email: 'mali.speed@example.com', created_at: '2026-01-02T00:00:00Z' };
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-2222222222', displayName: 'mali' } }));
  const seen = watch(page);
  await page.goto('/');
  await expect.poll(seen.app, { timeout: 15_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await expect(page.getByRole('heading', { level: 1, name: HERO })).toHaveCount(0);
  await expect(page.locator('.cl-bar')).toHaveCount(0);
});

for (const [name, key, value] of [['signed in before', 'cashflow_signed_in', '1'], ['trying the app as a guest', 'cashflow_guest_session', JSON.stringify({ user: { id: 'guest', email: 'guest@example.com' }, isGuest: true })]] as const) {
  test(`${name} in this browser: the home page goes straight to the app`, async ({ page }) => {
    await page.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch { /* private window */ } }, [key, value]);
    await page.route('**/api/**', route => route.fulfill({ json: { session: null } }));
    const seen = watch(page);
    await page.goto('/');
    await expect.poll(seen.app, { timeout: 15_000 }).toBe(true);
  });
}

test('English chosen in the app before: the landing reads Thai and the choice stays for the app', async ({ page }) => {
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cashflow_language', 'en'); sessionStorage.setItem('seeded', '1'); } } catch { /* private window */ } });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(HERO);
  expect(await page.evaluate(() => localStorage.getItem('cashflow_language'))).toBe('en');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('th');
});
