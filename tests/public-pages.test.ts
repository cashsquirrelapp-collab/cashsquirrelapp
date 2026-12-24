import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { askInFull, fileAnswer, isFileAddress, isHiddenPage, isPublicPage, isSpareHost, ownershipFileRequest, toOneAddress } from '../cloudflare/publicPages';
import { SEO_PAGES } from '../shared/seo';

// How the site answers search engines (SEO plan, 2026-12-24): every public page has one address, the app's own pages are
// not for search results, and an address that is no file says so instead of answering with the app's page.

const site = 'https://krarok.com';
const page = (status = 200, type = 'text/html; charset=utf-8') => new Response(status === 304 ? null : '<div id="root"></div>', { status, headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"x"' } });

test('a public page written another way goes to its one address, with its query', () => {
  const to = (address: string, init?: RequestInit) => toOneAddress(new Request(site + address, init));
  for (const [from, target] of [['/founder/', '/founder'], ['/Guides', '/guides'], ['/guides/', '/guides'], ['/GUIDES/Quotation/', '/guides/quotation'],
    ['/privacy/', '/privacy'], ['/guides/?utm_source=line&x=A', '/guides?utm_source=line&x=A'], ['/Login?next=/Jobs', '/login?next=/Jobs']]) {
    const answer = to(from)!;
    assert.equal(answer.status, 301, from);
    assert.equal(answer.headers.get('Location'), site + target, from);
  }
  // Already there, a workspace or a page of the app, a private link, or something being sent: left alone.
  for (const address of ['/', '/?ref=ABC', '/founder', '/guides/quotation', '/Jobs', '/jobs/', '/My-Studio/Jobs', '/q/AbC123/', '/Guides/nothing-here', '/api/Auth/'])
    assert.equal(to(address), null, address);
  assert.equal(to('/founder/', { method: 'POST', body: 'x' }), null);
});

test('the move never leaves the site', () => {
  for (const address of ['//evil.example/founder/', '/\\evil.example/guides/', '//evil.example/']) {
    const answer = toOneAddress(new Request(site + address));
    if (answer) assert.equal(new URL(answer.headers.get('Location')!).origin, site, address);
  }
});

test('public pages may be listed; the app\'s own pages may not', () => {
  for (const path of [...Object.keys(SEO_PAGES), '/privacy', '/terms']) { assert.ok(isPublicPage(path), path); assert.equal(isHiddenPage(path), false, path); }
  for (const path of ['/dashboard', '/jobs', '/jobs/x', '/ร้านของฉัน/jobs', '/app', '/recover', '/zz-anything', '/liff-add', '/liff-add.html', '/line-start', '/guides/nothing-here', '/toString', '/__proto__'])
    assert.equal(isHiddenPage(path), true, path);
  // Pictures, scripts and the server's own answers are not pages.
  for (const path of ['/og/krarok-share-v2.png', '/assets/index-abc.js', '/robots.txt', '/sitemap.xml', '/api/auth', '/favicon.ico']) assert.equal(isHiddenPage(path), false, path);
});

test('an address of a file is told from a page of the app', () => {
  for (const path of ['/assets/index-abc.js', '/assets/anything', '/.env', '/.git/config', '/wp-login.php', '/a/b.json', '/og/x.png', '/zz.PHP', '/x.html']) assert.ok(isFileAddress(path), path);
  for (const path of ['/', '/jobs', '/jobs/งาน-v1.5', '/my-shop/calendar', '/q/abc.js', '/guides/quotation', '/liff-add']) assert.equal(isFileAddress(path), false, path);
  // Every file the site really has is known as one, except pages kept as files (they are answered without .html).
  const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]);
  for (const file of files('frontend/public')) {
    const path = file.slice('frontend/public'.length);
    if (path !== '/_headers' && !path.endsWith('.DS_Store')) assert.ok(isFileAddress(path), path);
  }
});

test('a file that is not there is "not found"; a built file is kept for a year; other files are as they were', async () => {
  for (const status of [200, 304]) {
    const missing = fileAnswer(page(status), '/assets/index-old.js');
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('Cache-Control'), 'no-store');
    assert.equal(missing.headers.get('ETag'), null);
    assert.equal(await missing.text(), 'Not found');
  }
  for (const status of [200, 304]) {
    const built = fileAnswer(page(status, 'text/javascript'), '/assets/index-abc.js');
    assert.equal(built.status, status);
    assert.equal(built.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    assert.equal(built.headers.get('ETag'), '"x"');
  }
  const picture = page(200, 'image/png');
  assert.equal(fileAnswer(picture, '/og/krarok-share-v2.png'), picture);
  // The store's own redirects (/privacy.html to /privacy) and errors pass through.
  const moved = new Response(null, { status: 307, headers: { Location: '/privacy' } });
  assert.equal(fileAnswer(moved, '/privacy.html'), moved);
});

test('Search Console\'s proof file is answered at its own address', () => {
  const asked = ownershipFileRequest(new Request(`${site}/google575796ef6fa0c758.html`), '/google575796ef6fa0c758.html')!;
  assert.equal(asked.url, `${site}/google575796ef6fa0c758`);
  assert.equal(ownershipFileRequest(new Request(`${site}/privacy.html`), '/privacy.html'), null);
  for (const other of ['/google-x.html', '/google0000000000000000.html']) assert.equal(ownershipFileRequest(new Request(site + other), other), null);
  assert.ok(readdirSync('frontend/public').includes('google575796ef6fa0c758.html'));
});

test('an answer given another status is asked for in full', () => {
  const asked = askInFull(new Request(`${site}/guides/x`, { headers: { 'If-None-Match': '"x"', 'If-Modified-Since': 'x', Accept: 'text/html' } }));
  assert.equal(asked.headers.get('If-None-Match'), null);
  assert.equal(asked.headers.get('If-Modified-Since'), null);
  assert.equal(asked.headers.get('Accept'), 'text/html');
});

test('only the site\'s own address belongs in search results', () => {
  assert.ok(isSpareHost('krarok-production.someone.workers.dev'));
  for (const host of ['krarok.com', 'staging.krarok.com', 'workers.dev.example.com', 'localhost']) assert.equal(isSpareHost(host), false, host);
});

test('the Worker asks these in the right order', () => {
  const worker = readFileSync(new URL('../cloudflare/worker.ts', import.meta.url), 'utf8');
  const order = ['const liffPage = liffPageRequest(request, path)', 'ownershipFileRequest(request, path)', "path === '/sitemap.xml'", "path.startsWith('/q/')) return quotePage",
    'fileAnswer(await env.ASSETS.fetch(request), path)', "path.startsWith('/guides/') && !isPublicPage(path)", '!seoPage(path)) return env.ASSETS.fetch(request)'].map(words => worker.indexOf(words));
  assert.ok(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])), String(order));
  assert.match(worker, /Boolean\(env\.STAGING_MODE\) \|\| isSpareHost\(hostname\)/);
  assert.match(worker, /else if \(isHiddenPage\(path\)\) headers\.set\('X-Robots-Tag', 'noindex'\)/);
});
