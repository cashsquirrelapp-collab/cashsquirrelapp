import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { opensOnLanding, sessionOpen } from '../frontend/src/app/landingFirst';
import { englishLoaded, loadEnglish, tr } from '../frontend/src/i18n/tr';
import { setCurrentLanguage } from '../frontend/src/i18n/currentLanguage';

// The landing opens without the app (owner, 2026-12-09: "เอาเลย แก้ความเร็วหน้าแรก"): main.tsx shows it from its own small
// files when nothing says the browser is signed in, the English sentences are fetched only for English, and the landing's
// mascot pictures are small copies of the official ones.

const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

test('the bare home page, or with an ad\'s tags, opens on the landing; anything else opens the app', () => {
  assert.equal(opensOnLanding(at('/'), false, false), true);
  assert.equal(opensOnLanding(at('/', '?utm_source=facebook&utm_campaign=dec&fbclid=abc'), false, false), true);
  assert.equal(opensOnLanding(at('/', '', '#plans'), false, false), true);
  assert.equal(opensOnLanding(at('/'), true, false), false, 'signed in before');
  assert.equal(opensOnLanding(at('/'), false, true), false, 'the installed app');
  for (const path of ['/login', '/dashboard', '/app', '/privacy']) assert.equal(opensOnLanding(at(path), false, false), false, path);
  for (const query of ['?code=abc', '?authLinkError=1', '?line=linked', '?hint=new', '?utm_source=x&code=1']) assert.equal(opensOnLanding(at('/', query), false, false), false, query);
  assert.equal(opensOnLanding(at('/', '', '#access_token=abc&type=recovery'), false, false), false);
});

test('the session check: only a signed-in answer opens the app; errors and no answer keep the landing', async () => {
  const answer = (body: unknown, ok = true) => (async (url: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(url), '/api/auth');
    assert.equal(new Headers(init?.headers).get('X-CSRF-Protection'), '1');
    return { ok, json: async () => body } as Response;
  }) as typeof fetch;
  assert.equal(await sessionOpen(answer({ session: { user: { id: 'u1' } } })), true);
  assert.equal(await sessionOpen(answer({ session: null })), false);
  assert.equal(await sessionOpen(answer({ session: { user: { id: 'u1' } } }, false)), false);
  assert.equal(await sessionOpen((async () => { throw new TypeError('offline'); }) as typeof fetch), false);
});

test('English is its own download: Thai until it arrives, English after', async () => {
  setCurrentLanguage('en');
  try {
    if (!englishLoaded()) assert.equal(tr('ยกเลิก'), 'ยกเลิก');
    await loadEnglish();
    assert.equal(englishLoaded(), true);
    assert.equal(tr('ยกเลิก'), 'Cancel');
  } finally { setCurrentLanguage('th'); }
  assert.equal(tr('ยกเลิก'), 'ยกเลิก');
});

test('the landing never downloads the 1024 px mascot pictures; LINE\'s own heads are small copies of the official ones', () => {
  const v6 = 'frontend/src/features/marketing/v6', v7 = 'frontend/src/features/marketing/v7';
  const sources = [...['ChatStageLanding', 'LineChatWindow', 'lineParts', 'FeatureExamples', 'PlanCards'].map(name => `${v6}/${name}.tsx`), 'frontend/src/features/marketing/v5/CleanLanding.tsx',
    ...readdirSync(v7).filter(name => name.endsWith('.tsx')).map(name => `${v7}/${name}`)];
  const poses = new Set<string>();
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\/line\/mascot-v6-/, file);
    for (const [, pose] of text.matchAll(/\/landing-v6\/mascot\/([a-z]+)\.webp|<Head [^>]*pose="([a-z]+)"/g)) if (pose) poses.add(pose);
    for (const [, pose] of text.matchAll(/<Head [^>]*pose="([a-z]+)"/g)) poses.add(pose);
  }
  for (const pose of poses) {
    assert.ok(existsSync(`frontend/public/landing-v6/mascot/${pose}.webp`), pose);
    assert.ok(existsSync(`frontend/public/line/mascot-v6-${pose}.png`), `${pose}: copied from an official picture`);
  }
});

// Owner, 2026-12-22: "Don't draw a new squirrel. Go back to our original squirrel mascot, the one the app already uses ... use that same squirrel
// everywhere on the landing page". The page's squirrel is the app's own Mascot, in four of its own poses, from one place, and every
// picture of the app that the page names is there.
test('the app\'s own squirrel on the whole landing, in four poses; the app\'s pictures all exist', () => {
  const page = 'frontend/src/features/marketing';
  const squirrel = readFileSync(`${page}/v7/SiteSquirrel.tsx`, 'utf8');
  assert.deepEqual([...squirrel.matchAll(/^  (\w+): \{ mood/gm)].map(match => match[1]), ['wave', 'stand', 'check', 'baht']);
  assert.match(squirrel, /from '\.\.\/\.\.\/\.\.\/components\/mascot\/Mascot'/);
  assert.match(squirrel, /<Mascot \{\.\.\.POSES\[pose\]\} outfit="none" size=\{200\} \/>/);
  assert.doesNotMatch(squirrel, /<svg|<path|gear=/, 'nothing of it is drawn for the landing');
  // The one that moves (2026-12-22: "ให้กระรอกตัวเดิมขยับได้ด้วย") is the same Mascot in the same poses, with its own walk and jump.
  const live = readFileSync(`${page}/v7/LiveSquirrel.tsx`, 'utf8');
  assert.match(live, /from '\.\.\/\.\.\/\.\.\/components\/mascot\/Mascot'/);
  assert.match(live, /import \{ POSES, type SquirrelPose \} from '\.\/SiteSquirrel'/);
  assert.match(live, /<Mascot [^>]*outfit="none" size=\{200\}/);
  assert.doesNotMatch(live, /<svg|<path|gear=/, 'nothing of it is drawn for the landing');
  for (const file of ['v5/CleanLanding.tsx', 'v5/SignupCount.tsx', 'v6/PlanCards.tsx', 'v7/Hero.tsx', 'v7/Story.tsx', 'v7/BigBoard.tsx']) {
    const text = readFileSync(`${page}/${file}`, 'utf8');
    assert.match(text, /<(?:Site|Live)Squirrel\b/, file);
    assert.doesNotMatch(text, /<Mascot\b|\/plans\/outfit-|landing-v6\/profile\.png/, `${file} shows the squirrel through SiteSquirrel or LiveSquirrel`);
  }
  const names = new Set<string>();
  for (const file of ['v7/Hero.tsx', 'v7/Story.tsx', 'v7/views.ts', 'v6/FeatureExamples.tsx']) for (const [, name] of readFileSync(`${page}/${file}`, 'utf8').matchAll(/(?:<Shot name=|\bshot: |\bpc: |\bphone: )["']([a-z-]+)["']/g)) names.add(name);
  assert.ok(names.size >= 9, [...names].join(' '));
  for (const name of names) assert.ok(existsSync(`frontend/public/landing-v7/${name}.webp`), name);
  // the two close-ups beside "ดีกว่าจดเองยังไง" (v7/Better.tsx, 2026-12-23), cut from the app by the same script
  const better = readFileSync(`${page}/v7/Better.tsx`, 'utf8');
  for (const name of ['better-board', 'better-month']) { assert.ok(better.includes(`'${name}'`), name); assert.ok(existsSync(`frontend/public/landing-v7/${name}.webp`), name); }
  // no picture left behind that nothing shows
  const shown = ['v7/Hero.tsx', 'v7/Story.tsx', 'v7/views.ts', 'v7/Frames.tsx', 'v7/Better.tsx', 'v6/FeatureExamples.tsx', 'v6/LineChatWindow.tsx', 'v6/lineSamples.json'].map(file => readFileSync(`${page}/${file}`, 'utf8')).join('\n');
  for (const file of readdirSync('frontend/public/landing-v7').filter(name => name !== 'pins')) assert.ok(shown.includes(file.replace('.webp', '').replace(/^phone-(?=job-)/, '')), file);
  // the photographs pinned to the cover to try (v7/DressStage.tsx)
  const pinned = readFileSync(`${page}/v7/DressStage.tsx`, 'utf8');
  for (const file of readdirSync('frontend/public/landing-v7/pins')) assert.ok(pinned.includes(`'${file.replace('.webp', '')}'`), file);
});

test('the landing\'s first download leaves out the app, and the typefaces load beside the stylesheet', () => {
  const main = readFileSync('frontend/src/main.tsx', 'utf8');
  const boot = readFileSync('frontend/src/app/boot.tsx', 'utf8');
  assert.doesNotMatch(main, /from '\.\/app\/App/);
  assert.doesNotMatch(boot, /^import [^\n]*from '\.\/App/m);
  assert.match(boot, /lazy\(loadApp\)/);
  assert.doesNotMatch(readFileSync('frontend/src/i18n/tr.ts', 'utf8'), /^import [^\n]*from '\.\/en'/m);
  assert.doesNotMatch(readFileSync('frontend/src/index.css', 'utf8'), /@import url\('https:\/\/fonts\.googleapis\.com/);
  assert.equal(readFileSync('frontend/index.html', 'utf8').match(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com/g)?.length, 4);
});
