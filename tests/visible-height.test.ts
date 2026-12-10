import test from 'node:test';
import assert from 'node:assert/strict';
import { pinnedHeight, VISIBLE_HEIGHT_VAR } from '../frontend/src/app/visibleHeight';

// The phone layout's height comes from a pinned top:0/bottom:0 box (owner, 2026-12-10: a browser toolbar hid the bottom
// bar). Only a real, positive height is used; anything else leaves 100dvh in charge.
const box = (height: number) => ({ getBoundingClientRect: () => ({ height }) as DOMRect });

test('the pinned box gives whole CSS pixels; nothing usable leaves 100dvh in charge', () => {
  assert.equal(VISIBLE_HEIGHT_VAR, '--ksm-vh');
  assert.equal(pinnedHeight(box(774)), 774);
  assert.equal(pinnedHeight(box(773.6)), 774);
  for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(pinnedHeight(box(bad)), null, String(bad));
});
