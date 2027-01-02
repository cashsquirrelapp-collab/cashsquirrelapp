import test from 'node:test';
import assert from 'node:assert/strict';
import { installWay, outsideLink, shareSpot, type InstallDevice } from '../frontend/src/services/install';

// เพิ่มไปหน้าจอโฮม (owner, 2027-01-02: "แอนดรอยด์กดทีเดียวเด้งติดตั้ง ไอโฟนมีป๊อปอัปลูกศรพากดปุ่มแชร์ ถ้าเปิดจากใน LINE หรือ TikTok
// บนไอโฟน ให้บอกเปิดใน Safari ก่อน").
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36';
const way = (agent: string, over: Partial<InstallDevice> = {}) => installWay({ agent, apple: /iPhone/.test(agent), tablet: false, standalone: false, prompt: false, ...over });

test('one press where the browser can install, the arrow on an iPhone, another app\'s browser first asks to leave it', () => {
  assert.equal(way(ANDROID, { prompt: true }), 'prompt');
  assert.equal(way(ANDROID), 'menu');
  assert.equal(way(`${IPHONE} Version/26.1 Mobile/15E148 Safari/604.1`), 'ios');
  assert.equal(way(`${IPHONE} Mobile/15E148 Safari Line/15.1.0`), 'in-line');
  for (const app of ['BytedanceWebview/d8a21c6', 'Instagram 360.0', '[FBAN/FBIOS;FBAV/500.0]']) assert.equal(way(`${IPHONE} Mobile/15E148 ${app}`), 'in-app', app);
  // Inside another app even an install prompt is not used; on the home screen already there is nothing to do.
  assert.equal(way(`${ANDROID} Line/15.1.0`, { prompt: true }), 'in-line');
  assert.equal(way(IPHONE, { standalone: true }), 'installed');
  assert.equal(way('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.0 Safari/605.1.15'), 'none');
});

test('the arrow points where the share button is', () => {
  assert.equal(shareSpot({ agent: `${IPHONE} Version/18.5 Mobile Safari/604.1`, tablet: false }), 'bottom');
  assert.equal(shareSpot({ agent: `${IPHONE} Version/26.1 Mobile Safari/604.1`, tablet: false }), 'bottom-more');
  assert.equal(shareSpot({ agent: `${IPHONE} CriOS/149.0 Mobile Safari/604.1`, tablet: false }), 'top');
  assert.equal(shareSpot({ agent: 'Mozilla/5.0 (iPad) Version/18.5 Safari/604.1', tablet: true }), 'top');
});

test('out of LINE by LINE\'s own link, out of TikTok on Android by Chrome\'s; an iPhone in TikTok has no link', () => {
  assert.equal(outsideLink('in-line', IPHONE, 'https://krarok.com'), 'https://krarok.com/?install=1&openExternalBrowser=1');
  assert.match(outsideLink('in-app', ANDROID, 'https://krarok.com')!, /^intent:\/\/krarok\.com\/\?install=1#Intent;scheme=https;package=com\.android\.chrome;end$/);
  assert.equal(outsideLink('in-app', IPHONE, 'https://krarok.com'), null);
});
