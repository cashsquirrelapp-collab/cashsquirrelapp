// The landing's app pictures since 2026-12-22 (v7/Story.tsx, v7/BigBoard.tsx, v6/FeatureExamples.tsx): ตารางงาน's four
// views, one job's page and the report, on a computer and a phone, photographed from the real app with made-up data only (plannerData.ts): every /api call
// is answered here. Build first, then look at the PNGs before committing:
//   npm run build && PLAYWRIGHT_EXECUTABLE_PATH=... npx tsx scripts/landing/planner-shots.ts [folder for the PNGs] [only these names]
import { chromium, type Page } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CONSENT_VERSIONS } from '../../shared/consents';
import { SUBSCRIPTION } from './sampleData';
import { PIN_FILES, PLANNER_NOW, type StoryAt, plannerSnapshot, plannerUser, plannerVersions } from './plannerData';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PNGS = path.resolve(process.argv[2] ?? path.join(ROOT, 'build/landing-shots'));
const only = process.argv.slice(3);
const TARGET = path.join(ROOT, 'frontend/public/landing-v7');
const PORT = process.env.CAPTURE_PORT || '3197', BASE = `http://127.0.0.1:${PORT}`;
fs.mkdirSync(PNGS, { recursive: true }); fs.mkdirSync(TARGET, { recursive: true });

const server = spawn('node', ['build/backend/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, NODE_ENV: 'production', APP_URL: 'https://cash-squirrel.test', PORT, HOST: '127.0.0.1' } });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });

type Shot = { name: string; path: string; width: number; height: number; scale: number; past?: true; at?: StoryAt; before?: (page: Page) => Promise<void>; clip?: (page: Page) => Promise<{ x: number; y: number; width: number; height: number }>; quality?: number; still?: true; resize?: [number, number] };
const PC = { width: 1440, height: 800, scale: 2, clip: async () => ({ x: 268, y: 14, width: 1156, height: 772 }) }, PHONE = { width: 390, height: 844, scale: 3 };
const peek = (id: string) => async (page: Page) => {
  await page.locator(`[data-testid="board-card"][data-job="${id}"] .wb-card-open`).first().click();
  await page.getByTestId('calendar-job-peek').waitFor();
  await page.clock.runFor(1500);
  await page.waitForTimeout(400);
};
/** A job's page on a phone, scrolled to one part of it. */
const phoneJob = (id: string, part: string) => async (page: Page) => {
  await page.locator(`[data-testid="board-card"][data-job="${id}"] .wb-card-open`).first().click();
  await page.clock.runFor(1500);
  await page.waitForTimeout(400);
  await page.getByText(part, { exact: true }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
};
const peekBox = async (page: Page) => (await page.getByTestId('calendar-job-peek').boundingBox())!;
const categories = async (page: Page) => {
  await page.getByRole('tab', { name: 'หมวดหมู่', exact: true }).click();
  await page.clock.runFor(1500);
  await page.waitForTimeout(300);
};
/** The board on a phone from its top, the whole cover and the first job; its card's place is what DropCard cuts out (v7/Frames.tsx, v7.css). */
const nearCover = async (page: Page) => {
  await page.evaluate(() => { for (const el of [document.scrollingElement!, ...document.querySelectorAll('#main-content, main')]) (el as HTMLElement).scrollTop = 0; });
  await page.clock.runFor(1500);
  await page.waitForTimeout(400);
  const { x, y, width, height } = (await page.locator('[data-testid="board-card"][data-job="job-story"]').boundingBox())!;
  console.log('job-story lies at', [x * 3, y * 3, width * 3, height * 3].map(Math.round).join(', '), 'of 1170 x 2532');
};
const dressPanel = async (page: Page) => {
  await page.getByRole('button', { name: 'แต่งบอร์ด' }).first().click();
  await page.getByRole('dialog', { name: 'แต่งบอร์ด' }).waitFor();
  await page.waitForTimeout(900);
};
/** For "ดีกว่าจดเองยังไง" (v7/Better.tsx), small and cut close so they read at a third of a screen: the story's job in its column with the
 *  column before it, from their heads into the second row of cards; and the month's money in and out, the sums on the left of the report's card. */
const twoColumns = async (page: Page) => {
  const mine = page.locator('.wb-col', { has: page.locator('[data-job="job-story"]') });
  const [before, own] = [(await mine.locator('xpath=preceding-sibling::section[1]').boundingBox())!, (await mine.boundingBox())!];
  const width = own.x + own.width - before.x;
  return { x: before.x, y: before.y, width, height: Math.round(width * 0.567) };
};
const monthMoney = async (page: Page) => {
  const sums = page.locator('section[aria-label^="รายรับ รายจ่าย"] > :first-child');
  const [side, first, last] = [(await sums.boundingBox())!, (await sums.locator(':scope > *').first().boundingBox())!, (await sums.locator(':scope > *').last().boundingBox())!];
  return { x: side.x - 18, y: first.y - 22, width: side.width + 38, height: last.y + last.height - first.y + 44 };
};
const SHOTS: Shot[] = [
  // The dressed board wants more room under its cover: a larger window, made as large as the other three views' pictures.
  { name: 'board', path: '/calendar?view=board', width: 1600, height: 907, scale: 2, clip: async () => ({ x: 268, y: 14, width: 1316, height: 879 }), resize: [2312, 1544] },
  { name: 'calendar', path: '/calendar?view=calendar', ...PC },
  { name: 'table', path: '/calendar?view=table', ...PC },
  { name: 'timeline', path: '/calendar?view=timeline', ...PC },
  { name: 'job-parts', path: '/calendar?view=board', width: 1440, height: 1000, scale: 2, before: peek('job-lot'), clip: peekBox },
  { name: 'job-extra', path: '/calendar?view=board', width: 1440, height: 1000, scale: 2, before: peek('job-review'), clip: peekBox },
  { name: 'report', path: '/report', ...PC, past: true, before: categories },
  { name: 'phone-report', path: '/report', ...PHONE, past: true, before: categories },
  { name: 'better-board', path: '/calendar?view=board', width: 1600, height: 907, scale: 2, clip: twoColumns, resize: [720, 0] },
  { name: 'better-month', path: '/report', ...PC, past: true, before: categories, clip: monthMoney, resize: [720, 0], quality: 90 },
  { name: 'phone-job-parts', path: '/calendar?view=board', ...PHONE, before: phoneJob('job-lot', 'งานย่อย') },
  { name: 'phone-job-extra', path: '/calendar?view=board', ...PHONE, before: phoneJob('job-review', 'คิดเงินเพิ่ม') },
  // the story's phone (v7/Story.tsx): the board in the morning, the job while it is edited
  { name: 'phone-board', path: '/calendar?view=board', ...PHONE, at: 'morning', before: nearCover },
  { name: 'phone-dress', path: '/calendar?view=board', ...PHONE, still: true, before: dressPanel },
  { name: 'phone-calendar', path: '/calendar?view=calendar', ...PHONE, at: 'morning' },
  { name: 'phone-list', path: '/calendar?view=list', ...PHONE, at: 'morning' },
  { name: 'phone-timeline', path: '/calendar?view=timeline', ...PHONE, at: 'morning' },
  { name: 'phone-edit', path: '/calendar?view=board', ...PHONE, at: 'edits', before: phoneJob('job-story', 'หัก ณ ที่จ่าย') },
];

try {
  for (let tries = 0; tries < 60; tries++) { if (await fetch(BASE).then(answer => answer.ok).catch(() => false)) break; await new Promise(done => setTimeout(done, 250)); }
  const queue = SHOTS.filter(item => !only.length || only.includes(item.name));
  const take = async (shot: Shot) => {
    const phone = shot.width < 600;
    const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, deviceScaleFactor: shot.scale, locale: 'th-TH', timezoneId: 'Asia/Bangkok', isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    // A panel that slides in needs the real clock running to finish (still); the rest have it moved on by hand.
    if (shot.still) await page.clock.setFixedTime(new Date(PLANNER_NOW)); else await page.clock.install({ time: new Date(PLANNER_NOW) });
    await page.addInitScript(([email, id, consent]) => {
      const today = new Date().toISOString().split('T')[0];
      localStorage.setItem('cashflow_dark_mode', 'false');
      localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true }));
      localStorage.setItem('krarok_consent', JSON.stringify({ [id]: JSON.parse(consent) }));
      localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 2, stats: false, ads: false, at: new Date().toISOString() }));
      localStorage.setItem(`cashflow_promo_last_shown_${email}`, today);
      localStorage.setItem(`cashflow_pro_banner_last_shown_${email}`, String(Date.now()));
      sessionStorage.setItem(`cashflow_queue_checked_${email}_${today}`, '1');
    }, [plannerUser.email, plannerUser.id, JSON.stringify(CONSENT_VERSIONS)] as const);
    await page.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' || /fonts\.(googleapis|gstatic)\.com$/.test(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
    await page.route('**/api/**', route => route.fulfill({ json: {} }));
    await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user: plannerUser } } }));
    await page.route('**/api/profile', route => route.fulfill({ json: { userId: plannerUser.id, publicId: 'SQ-0000000001', displayName: 'มิ้นท์', lineLinked: true } }));
    await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
    await page.route('**/api/vault-file*', route => { const id = new URL(route.request().url()).searchParams.get('id') as keyof typeof PIN_FILES; return route.fulfill({ contentType: 'image/webp', path: path.join(TARGET, 'pins', `${PIN_FILES[id]}.webp`) }); });
    await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
    await page.route('**/api/data*', route => (route.request().method() === 'GET'
      ? route.fulfill({ json: { snapshot: plannerSnapshot(shot.past, shot.at), versions: plannerVersions(shot.past), subscription: SUBSCRIPTION.free } })
      : route.fulfill({ json: { ok: true } })));
    await page.goto(`${BASE}${shot.path}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (!shot.still) await page.clock.runFor(9000); // the corner squirrel's morning words come and go
    await page.waitForTimeout(500);
    // the corner helper stands over the page's edge; the pictures show the page itself
    await page.addStyleTag({ content: '.asx-buddy, .asx-buddy-wrap, [data-testid="assistant-buddy"] { display: none !important } [data-testid="calendar-job-peek"], :has(> [data-testid="calendar-job-peek"]) { opacity: 1 !important; transform: none !important }' });
    await shot.before?.(page);
    const png = path.join(PNGS, `${shot.name}.png`);
    await page.screenshot({ path: png, clip: await shot.clip?.(page) });
    execFileSync('cwebp', ['-quiet', '-q', String(shot.quality ?? 86), '-m', '6', ...(shot.resize ? ['-resize', ...shot.resize.map(String)] : []), png, '-o', path.join(TARGET, `${shot.name}.webp`)]);
    console.log(shot.name, Math.round(fs.statSync(path.join(TARGET, `${shot.name}.webp`)).size / 1024), 'KB');
    await context.close();
  };
  await Promise.all(Array.from({ length: 4 }, async () => { for (let shot = queue.shift(); shot; shot = queue.shift()) await take(shot); }));
} finally { await browser.close(); server.kill(); }
