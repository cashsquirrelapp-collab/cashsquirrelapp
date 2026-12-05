import assert from 'node:assert/strict';
import test from 'node:test';
import { activeRound, isLucky, isRenewal, readMemberRound, readMemberRoundSetting, roundNumber, roundPlaces, type MemberPayment } from '../shared/memberRound.ts';

const round = { id: 'r-test', name: 'รอบปีใหม่', startsAt: '2027-01-01T00:00:00+07:00', endsAt: '2027-01-15T00:00:00+07:00', lucky: [25] };
const pay = (user_id: string, tier: 'plus' | 'pro', paid_at: string): MemberPayment => ({ user_id, tier, paid_at });
const payments: MemberPayment[] = [
  pay('old', 'pro', '2026-12-31T23:59:00+07:00'),     // before the round: no round number
  pay('a', 'pro', '2027-01-01T00:05:00+07:00'),
  pay('b', 'pro', '2027-01-02T09:00:00+07:00'),
  pay('a', 'pro', '2027-01-03T09:00:00+07:00'),       // a's second payment in the round does not take a second place
  pay('c', 'plus', '2027-01-02T10:00:00+07:00'),      // Plus counts on its own
  pay('old', 'pro', '2027-01-05T08:00:00+07:00'),     // a renewal in the round gets a place
  pay('late', 'pro', '2027-01-15T00:00:00+07:00'),    // the end is not in the round
];

test('a round counts each account once, from 1, by its first payment in the round, per plan', () => {
  assert.deepEqual(roundPlaces(payments, 'pro', round).map(p => [p.user_id, p.no]), [['a', 1], ['b', 2], ['old', 3]]);
  assert.equal(roundNumber(payments, 'c', 'plus', round), 1);
  assert.equal(roundNumber(payments, 'late', 'pro', round), null);
  assert.equal(roundNumber(payments, 'c', 'pro', round), null);
});

test('a round runs from its start until its end', () => {
  assert.equal(activeRound(round, new Date('2026-12-31T16:59:59Z')), null);
  assert.equal(activeRound(round, new Date('2027-01-01T00:00:00+07:00'))?.id, 'r-test');
  assert.equal(activeRound(round, new Date('2027-01-15T00:00:00+07:00')), null);
  assert.equal(activeRound(null), null);
});

test('lucky numbers: 9, one repeated digit, a power of ten from 100, and the round’s own', () => {
  for (const n of [9, 11, 99, 777, 999, 9999, 1_111_111, 100, 1000, 1_000_000, 25]) assert.equal(isLucky(n, round.lucky), true, String(n));
  for (const n of [1, 2, 8, 10, 12, 98, 101, 1001, 26, 0, -9, 1.5]) assert.equal(isLucky(n, round.lucky), false, String(n));
});

test('a renewal is a later payment for the same plan, days after the first', () => {
  assert.equal(isRenewal(payments, 'old', 'pro'), true);
  assert.equal(isRenewal(payments, 'a', 'pro'), false);   // two days apart: the same start
  assert.equal(isRenewal(payments, 'c', 'plus'), false);
  assert.equal(isRenewal([...payments, pay('c', 'plus', '2027-02-02T10:00:00+07:00')], 'c', 'plus'), true);
});

test('only a well-formed round is read', () => {
  assert.deepEqual(readMemberRound({ ...round, lucky: [25, 25, -1, 2.5, 7] })?.lucky, [7, 25]);
  assert.equal(readMemberRound({ ...round, endsAt: round.startsAt }), null);
  assert.equal(readMemberRound({ ...round, name: '' }), null);
  assert.equal(readMemberRound({ ...round, id: 'Bad Id!' }), null);
  assert.equal(readMemberRoundSetting({ round: null, at: '2027-01-01T00:00:00Z' })?.round, null);
  assert.equal(readMemberRoundSetting({ round, at: 'nope' }), null);
});
