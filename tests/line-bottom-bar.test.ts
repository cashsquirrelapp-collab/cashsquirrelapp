import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isLineOnHomeBarIphone } from '../frontend/src/app/lineBottomBar.ts';

// Inside LINE on an iPhone with a home bar, the phone layout keeps clear of the strip LINE covers (owner, 2026-12-09:
// the tab bar was cut off in LINE).

const lineIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0';
const safariIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const lineAndroid = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Line/14.20.0';

test('LINE on an iPhone with a home bar is the only case that reserves the strip', () => {
  assert.equal(isLineOnHomeBarIphone(lineIphone, 844), true);
  assert.equal(isLineOnHomeBarIphone(lineIphone, 932), true);
  assert.equal(isLineOnHomeBarIphone(lineIphone, 667), false, 'iPhone SE / 8 have no home bar');
  assert.equal(isLineOnHomeBarIphone(safariIphone, 844), false, 'Safari keeps the page above the home bar itself');
  assert.equal(isLineOnHomeBarIphone(lineAndroid, 915), false);
});

test('the phone tab bar, its fade, sheets and the phone chat all read the shared bottom value', () => {
  const css = fs.readFileSync(new URL('../frontend/src/features/mobile/mobile.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /safe-area-inset-bottom/, 'mobile.css uses var(--ksm-sab)');
  assert.match(css, /\.ksm-nav \{[^}]*margin: calc\(-84px - var\(--ksm-sab\)\) 12px calc\(16px \+ var\(--ksm-sab\)\)/);
  const root = fs.readFileSync(new URL('../frontend/src/index.css', import.meta.url), 'utf8');
  assert.match(root, /html\.in-line-ios \{ --ksm-sab: max\(34px, env\(safe-area-inset-bottom, 0px\)\); \}/);
});
