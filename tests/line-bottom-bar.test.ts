import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isLineOnHomeBarIphone, withViewportCover } from '../frontend/src/app/lineBottomBar.ts';

// Inside LINE on an iPhone with a home bar, the page draws into the home-bar strip and the phone layout keeps clear of it
// by the real inset (owner, 2026-12-09: the tab bar was cut off in LINE; 2026-12-11: a fixed 34px lift on top of the
// visible-height layout left the tab bar floating over a white band).

const lineIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0';
const safariIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const lineAndroid = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Line/14.20.0';

test('LINE on an iPhone with a home bar is the only case that asks to draw into the strip', () => {
  assert.equal(isLineOnHomeBarIphone(lineIphone, 844), true);
  assert.equal(isLineOnHomeBarIphone(lineIphone, 932), true);
  assert.equal(isLineOnHomeBarIphone(lineIphone, 667), false, 'iPhone SE / 8 have no home bar');
  assert.equal(isLineOnHomeBarIphone(safariIphone, 844), false, 'Safari keeps the page above the home bar itself');
  assert.equal(isLineOnHomeBarIphone(lineAndroid, 915), false);
});

test('the viewport asks to draw to the edges without losing its other settings', () => {
  const ours = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
  assert.equal(withViewportCover(ours), `${ours}, viewport-fit=cover`);
  assert.equal(withViewportCover(`${ours},`), `${ours}, viewport-fit=cover`);
  assert.equal(withViewportCover('width=device-width, viewport-fit=auto'), 'width=device-width, viewport-fit=auto', 'a page that names a fit keeps it');
  assert.equal(withViewportCover(''), 'viewport-fit=cover');
});

test('the phone tab bar, its fade, sheets and the phone chat all lift by the real inset, never a fixed strip', () => {
  const css = fs.readFileSync(new URL('../frontend/src/features/mobile/mobile.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /safe-area-inset-bottom/, 'mobile.css uses var(--ksm-sab)');
  assert.match(css, /\.ksm-nav \{[^}]*margin: calc\(-84px - var\(--ksm-sab\)\) 12px calc\(16px \+ var\(--ksm-sab\)\)/);
  const root = fs.readFileSync(new URL('../frontend/src/index.css', import.meta.url), 'utf8');
  assert.match(root, /--ksm-sab: env\(safe-area-inset-bottom, 0px\);/);
  // LINE on an iPhone ends the page above its strip even with viewport-fit=cover, while env() reports 34 (owner's
  // screenshot, 2026-12-15: the tab bar 83pt up): the inset is not lifted a second time there, and never a fixed lift.
  assert.match(root, /html\.in-line-ios \{ --ksm-sab: 0px; \}/);
  assert.doesNotMatch(root, /in-line-ios[^{]*\{[^}]*--ksm-sab: [1-9]/, 'no fixed lift inside LINE');
  const index = fs.readFileSync(new URL('../frontend/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(index, /viewport-fit/, 'only LINE on an iPhone draws to the edges');
});
