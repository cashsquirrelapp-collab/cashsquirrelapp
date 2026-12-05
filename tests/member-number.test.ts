import assert from 'node:assert/strict';
import test from 'node:test';
import { memberNumber } from '../backend/src/services/memberNumber.ts';

const rows = [
  { user_id: 'a', tier: null, paid_at: '2026-11-01T10:00:00Z' },          // the first Pro (an order from before Plus)
  { user_id: 'b', tier: 'plus', paid_at: '2026-11-02T10:00:00Z' },
  { user_id: 'c', tier: 'pro', paid_at: '2026-11-03T10:00:00Z' },
  { user_id: 'a', tier: 'pro', paid_at: '2026-12-01T10:00:00Z' },         // a renewal does not move a back
  { user_id: 'd', tier: 'plus', paid_at: '2026-11-04T10:00:00Z' },
  { user_id: 'b', tier: 'pro', paid_at: '2026-12-02T10:00:00Z' },         // b moved up to Pro later
];

test('the place among everyone who paid for the plan, by first payment', () => {
  assert.equal(memberNumber(rows, 'a', 'pro'), 1);
  assert.equal(memberNumber(rows, 'c', 'pro'), 2);
  assert.equal(memberNumber(rows, 'b', 'pro'), 3);
  assert.equal(memberNumber(rows, 'b', 'plus'), 1);
  assert.equal(memberNumber(rows, 'd', 'plus'), 2);
});

test('no number for an account that never paid for that plan', () => {
  assert.equal(memberNumber(rows, 'c', 'plus'), null);
  assert.equal(memberNumber(rows, 'zz', 'pro'), null);
  assert.equal(memberNumber([{ user_id: 'x', tier: 'pro', paid_at: null }], 'x', 'pro'), null);
});
