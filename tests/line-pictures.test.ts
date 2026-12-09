import test from 'node:test';
import assert from 'node:assert/strict';
import { fillLinePictures, LINE_PICTURE_AT, LINE_PICTURE_URL, lineAddress, lineCensus, pictureOf, picturesToAsk, type LinePictureDeps, type PictureUser } from '../backend/src/services/linePictures.js';
import { personOf } from '../backend/src/services/signupFeed.js';

// Owner, 2026-12-09: "คนที่สมัครในไลน์ทำให้เห็นโปรไฟล์ได้ด้วย". Made-up people and LINE ids only.
const NOW = Date.parse('2026-12-09T08:00:00Z');
const day = 24 * 3600_000;
const line = (n: number) => `U${String(n).padStart(32, '0')}`;
const pic = (name: string) => `https://profile.line-scdn.net/${name}`;
const google = 'https://lh3.googleusercontent.com/a/example';

test('Google comes first, then the LINE picture kept on the account; other hosts are never shown', () => {
  assert.equal(pictureOf({ id: 'a', user_metadata: { avatar_url: google }, app_metadata: { [LINE_PICTURE_URL]: pic('a') } }), google);
  assert.equal(pictureOf({ id: 'b', app_metadata: { [LINE_PICTURE_URL]: pic('b') } }), pic('b'));
  assert.equal(pictureOf({ id: 'c', app_metadata: { [LINE_PICTURE_URL]: 'https://example.com/me.png' } }), null);
  assert.equal(pictureOf({ id: 'd', user_metadata: { avatar_url: pic('person-set') } }), pic('person-set'));
  assert.equal(personOf({ id: 'e', email: 'someone@example.com', app_metadata: { [LINE_PICTURE_URL]: pic('e') } }, false).avatarUrl, pic('e'));
});

test('asks only linked accounts with no Google picture, never asked or asked over a week ago, never-asked first', () => {
  const users: PictureUser[] = [
    { id: 'fresh', app_metadata: { [LINE_PICTURE_AT]: new Date(NOW - 2 * day).toISOString() } },
    { id: 'old', app_metadata: { [LINE_PICTURE_AT]: new Date(NOW - 9 * day).toISOString() } },
    { id: 'never' },
    { id: 'google', user_metadata: { avatar_url: google } },
    { id: 'not-linked' },
  ];
  const lineOf = new Map([['fresh', line(1)], ['old', line(2)], ['never', line(3)], ['google', line(4)]]);
  assert.deepEqual(picturesToAsk(users, lineOf, NOW), [{ userId: 'never', lineUserId: line(3) }, { userId: 'old', lineUserId: line(2) }]);
  assert.equal(picturesToAsk(users, lineOf, NOW, 1).length, 1);
});

test('keeps what LINE gives, shows it on this load, and asks again next load when LINE could not answer', async () => {
  const users: PictureUser[] = [{ id: 'a', app_metadata: { signup_channel: 'line' } }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const lineOf = new Map([['a', line(1)], ['b', line(2)], ['c', line(3)], ['d', line(4)]]);
  const saved: [string, string | null][] = [];
  const answers: Record<string, string | null | undefined | Error> = { [line(1)]: pic('a'), [line(2)]: null, [line(3)]: undefined, [line(4)]: new Error('LINE down') };
  const deps: LinePictureDeps = {
    async ask(id) { const answer = answers[id]; if (answer instanceof Error) throw answer; return answer; },
    async save(user, url) { saved.push([user.id, url]); },
    now: () => NOW,
  };
  const found = await fillLinePictures(users, lineOf, deps);
  assert.deepEqual([...found], [['a', pic('a')]]);
  assert.deepEqual(saved.sort(), [['a', pic('a')], ['b', null]]);
  assert.equal(pictureOf(users[0]), pic('a'));
  assert.equal(users[0].app_metadata?.signup_channel, 'line', 'what was on the account stays');
  assert.equal(users[1].app_metadata?.[LINE_PICTURE_AT], new Date(NOW).toISOString(), 'no picture is remembered for a week');
  assert.equal(users[2].app_metadata, undefined, 'unanswered: nothing written, asked again next load');
  assert.deepEqual(picturesToAsk(users, lineOf, NOW).map(item => item.userId).sort(), ['c', 'd']);
});

test('a slow LINE never holds the page past the budget', async () => {
  const users: PictureUser[] = [{ id: 'slow' }];
  const started = Date.now();
  const found = await fillLinePictures(users, new Map([['slow', line(9)]]), {
    ask: () => new Promise(resolve => setTimeout(() => resolve(pic('slow')), 2000)),
    async save() { /* not reached in time */ },
    now: () => NOW,
  }, 50);
  assert.equal(found.size, 0);
  assert.ok(Date.now() - started < 1000);
});

test('LINE pictures on any of its picture hosts are kept and shown; other hosts never', () => {
  for (const host of ['profile.line-scdn.net', 'sprofile.line-scdn.net', 'obs.line-scdn.net']) {
    assert.equal(lineAddress(`https://${host}/0hExample`), `https://${host}/0hExample`);
    assert.equal(pictureOf({ id: 'x', app_metadata: { [LINE_PICTURE_URL]: `https://${host}/0hExample` } }), `https://${host}/0hExample`);
  }
  assert.equal(lineAddress('https://cdn.line-apps.com/p'), 'https://cdn.line-apps.com/p', 'kept, so it can be allowed later without asking LINE again');
  assert.equal(pictureOf({ id: 'y', app_metadata: { [LINE_PICTURE_URL]: 'https://cdn.line-apps.com/p' } }), null);
  assert.equal(lineAddress('https://example.com/p.png'), null);
  assert.equal(lineAddress('http://profile.line-scdn.net/p'), null);
});

test('accounts the first try marked with the old key are asked again', () => {
  const users: PictureUser[] = [{ id: 'old-try', app_metadata: { line_picture_at: new Date(NOW - day).toISOString() } }];
  assert.deepEqual(picturesToAsk(users, new Map([['old-try', line(5)]]), NOW), [{ userId: 'old-try', lineUserId: line(5) }]);
});

test('the census counts how linked accounts stand, never naming anyone', () => {
  const users: PictureUser[] = [
    { id: 'g', user_metadata: { avatar_url: google } },
    { id: 's', app_metadata: { [LINE_PICTURE_URL]: pic('s'), [LINE_PICTURE_AT]: new Date(NOW).toISOString() } },
    { id: 'h', app_metadata: { [LINE_PICTURE_URL]: 'https://cdn.line-apps.com/p', [LINE_PICTURE_AT]: new Date(NOW).toISOString() } },
    { id: 'n', app_metadata: { [LINE_PICTURE_AT]: new Date(NOW).toISOString() } },
    { id: 'v' },
    { id: 'not-linked' },
  ];
  const lineOf = new Map(['g', 's', 'h', 'n', 'v'].map((id, n) => [id, line(n + 10)] as const));
  assert.equal(lineCensus(users, lineOf, NOW), 'line-pictures census: linked 5, google 1, LINE picture shown 1, no picture 1, never asked 1, due 1, kept but not shown: cdn.line-apps.com 1');
});
