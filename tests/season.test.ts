import assert from 'node:assert/strict';
import test from 'node:test';
import { CHRISTMAS_FROM, CHRISTMAS_SWITCHED_OFF, CHRISTMAS_UNTIL, isChristmas } from '../frontend/src/features/season/season';

test('the Christmas theme comes and goes by itself, in Bangkok time; automated browsers only when they ask', () => {
  assert.equal(isChristmas(CHRISTMAS_FROM), false, 'never outside a browser');
  const root = globalThis as Record<string, unknown>;
  const kept = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let season: string | null = null;
  root.window = {}; root.document = {}; root.localStorage = { getItem: () => season };
  const browser = (webdriver: boolean) => Object.defineProperty(globalThis, 'navigator', { value: { webdriver }, configurable: true });
  try {
    browser(false);
    assert.equal(CHRISTMAS_SWITCHED_OFF, true, 'the owner switched it off on 2026-12-15');
    assert.equal(isChristmas(CHRISTMAS_FROM), false, 'off for everyone who did not ask for it');
    season = 'christmas';
    assert.equal(isChristmas(Date.parse('2026-11-30T16:59:59Z')), false);
    assert.equal(isChristmas(CHRISTMAS_FROM), true);
    assert.equal(isChristmas(Date.parse('2026-12-27T16:59:59Z')), true, 'all of 27 December');
    assert.equal(isChristmas(CHRISTMAS_UNTIL), false);
    season = null;
    browser(true);
    assert.equal(isChristmas(CHRISTMAS_FROM), false);
    season = 'christmas';
    assert.equal(isChristmas(CHRISTMAS_FROM), true);
  } finally {
    delete root.window; delete root.document; delete root.localStorage;
    if (kept) Object.defineProperty(globalThis, 'navigator', kept);
  }
});
