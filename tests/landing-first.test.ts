import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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

test('the landing shows small copies of the official mascot pictures, never the 1024 px originals', () => {
  const sources = ['frontend/src/features/marketing/v6/ChatStageLanding.tsx', 'frontend/src/features/marketing/v6/LineChatWindow.tsx', 'frontend/src/features/marketing/v6/lineParts.tsx', 'frontend/src/features/marketing/v5/CleanLanding.tsx'];
  const poses = new Set<string>();
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\/line\/mascot-v6-/, file);
    for (const [, pose] of text.matchAll(/\/landing-v6\/mascot\/([a-z]+)\.webp/g)) poses.add(pose);
  }
  for (const file of ['frontend/src/features/marketing/v6/LineChatWindow.tsx', 'frontend/src/features/marketing/v6/FeatureExamples.tsx']) {
    for (const [, pose] of readFileSync(file, 'utf8').matchAll(/<Head [^>]*pose="([a-z]+)"/g)) poses.add(pose);
  }
  assert.ok(poses.size >= 6);
  for (const pose of poses) {
    assert.ok(existsSync(`frontend/public/landing-v6/mascot/${pose}.webp`), pose);
    assert.ok(existsSync(`frontend/public/line/mascot-v6-${pose}.png`), `${pose}: copied from an official picture`);
  }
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
