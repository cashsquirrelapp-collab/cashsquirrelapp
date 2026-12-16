import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPdf, openPdfHandoff, pdfFileName, PDF_HANDOFF_MS, storePdfHandoff, type PdfHandoffStore } from '../backend/src/services/pdfHandoff.js';
import { createPdfHandoffHandler, type PdfHandoffDeps } from '../backend/src/handlers/pdf-handoff.js';
import { routeHandler } from '../backend/src/http/router.js';
import { inLineBrowser } from '../frontend/src/services/pdfHandoff.js';

// Saving a PDF from LINE's own browser (owner, 2026-12-16: "LINE ไม่สามารถบันทึก PDF ได้ในการ์ด"): the page sends the PDF,
// gets a 15-minute link, and LINE opens that link in Safari or Chrome, where the file downloads.

process.env.APP_URL = 'https://staging.krarok.com';
process.env.SESSION_SECRET ??= 'test-secret-only-'.repeat(4);
const USER = '11111111-2222-4333-8444-555555555555';
const PDF = Buffer.from('%PDF-1.4\n% test file\n%%EOF\n');

function memoryStore() {
  const files = new Map<string, Uint8Array>();
  const swept: string[] = [];
  const store: PdfHandoffStore = {
    put: async (path, bytes) => { files.set(path, bytes); },
    get: async path => files.get(path) ?? null,
    sweep: async userId => { swept.push(userId); },
  };
  return { store, files, swept };
}

function response() {
  const res: any = { statusCode: 200, headers: {} as Record<string, unknown>, body: undefined as unknown };
  res.status = (code: number) => { res.statusCode = code; return res; };
  res.json = (body: unknown) => { res.body = body; return res; };
  res.send = (body: unknown) => { res.body = body; return res; };
  res.setHeader = (name: string, value: unknown) => { res.headers[name.toLowerCase()] = value; };
  res.getHeader = (name: string) => res.headers[name.toLowerCase()];
  res.end = () => res;
  return res;
}
const post = (body: Buffer, name = 'QT-2569-002.pdf') => ({ method: 'POST', body, query: {},
  headers: { 'x-csrf-protection': '1', origin: 'https://staging.krarok.com', host: 'staging.krarok.com', 'x-file-name': encodeURIComponent(name) } }) as any;
const get = (t: unknown) => ({ method: 'GET', query: { t }, headers: { host: 'staging.krarok.com' } }) as any;

function deps(store: PdfHandoffStore, now = { at: 1_000_000 }): PdfHandoffDeps {
  return { user: async () => ({ id: USER }), limit: async () => undefined as any, store, now: () => now.at };
}

test('only LINE\'s own browser takes the long way; Safari, Chrome and other apps save straight away', () => {
  assert.equal(inLineBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0'), true);
  assert.equal(inLineBrowser('Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Line/14.19.1/IAB'), true);
  assert.equal(inLineBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), false);
  assert.equal(inLineBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'), false);
  assert.equal(inLineBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36 [FBAN/FB4A;FBAV/490.0]'), false);
});

test('a file is a PDF by its first bytes, and keeps a safe name ending in .pdf', () => {
  assert.equal(isPdf(PDF), true);
  assert.equal(isPdf(Buffer.from('<html><body>not a pdf</body></html>')), false);
  assert.equal(isPdf(Buffer.from('%PDF')), false);
  assert.equal(pdfFileName(encodeURIComponent('QT-2569-002.pdf')), 'QT-2569-002.pdf');
  assert.equal(pdfFileName(encodeURIComponent('ใบรับรองแทนใบเสร็จ-2026-12.pdf')), 'ใบรับรองแทนใบเสร็จ-2026-12.pdf');
  assert.equal(pdfFileName('../../etc/passwd'), '....etcpasswd.pdf');
  assert.equal(pdfFileName('INV"\r\n<1>'), 'INV1.pdf');
  assert.equal(pdfFileName(''), 'document.pdf');
  assert.equal(pdfFileName(undefined), 'document.pdf');
  assert.equal(pdfFileName('%E0%A4'), '%E0%A4.pdf', 'a broken encoding is kept as typed');
});

test('a link opens its file for 15 minutes, in the phone\'s own browser, and a changed or old link opens nothing', async () => {
  const { store, files, swept } = memoryStore();
  const url = await storePdfHandoff(USER, PDF, 'QT-2569-002.pdf', store, 1_000_000);
  assert.match(url, /^https:\/\/staging\.krarok\.com\/api\/pdf-handoff\?t=[A-Za-z0-9_-]+&openExternalBrowser=1$/);
  assert.deepEqual(swept, [USER], 'older files of the account are cleared first');
  const [path] = [...files.keys()];
  assert.match(path, new RegExp(`^${USER}/[A-Za-z0-9_-]{24}\\.pdf$`));
  assert.ok(!url.includes(path) && !url.includes(USER), 'the address does not show the account or where the file is kept');
  const token = new URL(url).searchParams.get('t');
  assert.deepEqual(openPdfHandoff(token, 1_000_000 + PDF_HANDOFF_MS - 1), { path, name: 'QT-2569-002.pdf' });
  assert.equal(openPdfHandoff(token, 1_000_000 + PDF_HANDOFF_MS), null, 'too old');
  const middle = Math.floor(token!.length / 2);
  const changed = `${token!.slice(0, middle)}${token![middle] === 'A' ? 'B' : 'A'}${token!.slice(middle + 1)}`;
  assert.equal(openPdfHandoff(changed, 1_000_000), null, 'changed');
  assert.equal(openPdfHandoff('not-a-token', 1_000_000), null);
  assert.equal(openPdfHandoff(undefined, 1_000_000), null);
  await assert.rejects(storePdfHandoff('../other', PDF, 'a.pdf', store), /invalid account/);
});

test('the route keeps a signed-in account\'s PDF and hands it over as a download; anything else is refused', async () => {
  const { store } = memoryStore();
  const now = { at: 1_000_000 };
  const made = response();
  await createPdfHandoffHandler(deps(store, now))(post(PDF), made);
  assert.equal(made.statusCode, 201, JSON.stringify(made.body));
  const url = new URL(made.body.url);
  assert.equal(url.searchParams.get('openExternalBrowser'), '1');

  const opened = response();
  await createPdfHandoffHandler(deps(store, now))(get(url.searchParams.get('t')), opened);
  assert.equal(opened.statusCode, 200);
  assert.equal(opened.headers['content-type'], 'application/pdf');
  assert.equal(opened.headers['content-disposition'], `attachment; filename="QT-2569-002.pdf"; filename*=UTF-8''QT-2569-002.pdf`);
  assert.equal(opened.headers['cache-control'], 'private, no-store');
  assert.deepEqual(Buffer.from(opened.body as Buffer), PDF);

  const thai = response();
  await createPdfHandoffHandler(deps(store, now))(post(PDF, 'ใบรับรอง-2026-12.pdf'), thai);
  const thaiOpened = response();
  await createPdfHandoffHandler(deps(store, now))(get(new URL(thai.body.url).searchParams.get('t')), thaiOpened);
  assert.match(String(thaiOpened.headers['content-disposition']), /^attachment; filename="_+-2026-12\.pdf"; filename\*=UTF-8''%E0%B9%83/);

  now.at += PDF_HANDOFF_MS;
  const late = response();
  await createPdfHandoffHandler(deps(store, now))(get(url.searchParams.get('t')), late);
  assert.equal(late.statusCode, 410);
  assert.match(String(late.headers['content-type']), /^text\/plain/);
  assert.match(String(late.body), /หมดอายุ/);

  const notPdf = response();
  await createPdfHandoffHandler(deps(store, now))(post(Buffer.from('<html>hello</html>')), notPdf);
  assert.equal(notPdf.statusCode, 400);

  const signedOut = response();
  await createPdfHandoffHandler({ ...deps(store, now), user: async () => { throw Object.assign(new Error('Unauthorized'), { status: 401 }); } })(post(PDF), signedOut);
  assert.notEqual(signedOut.statusCode, 201);

  const crossSite = response();
  await createPdfHandoffHandler(deps(store, now))({ ...post(PDF), headers: { origin: 'https://evil.example', host: 'staging.krarok.com' } }, crossSite);
  assert.equal(crossSite.statusCode, 403, 'a page on another site cannot store files in the account');
});

test('the router sends the raw PDF to the route instead of refusing it as not JSON', async () => {
  const raw = response();
  await routeHandler('pdf-handoff')({ ...post(PDF), headers: { ...post(PDF).headers, 'content-type': 'application/octet-stream' } }, raw);
  assert.notEqual(raw.statusCode, 415, 'not refused as "Expected application/json"');
  assert.equal(raw.statusCode, 401, 'and the route itself asks for a signed-in account');
});
