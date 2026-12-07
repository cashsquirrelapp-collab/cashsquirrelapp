import { getSupabaseAdmin } from '../config/supabase.js';
import type { LineMessage } from './line.js';
import { decodeDocumentImage, documentImageMessage, storeDocumentImage } from './lineDocumentImage.js';

// The picture of every document made in the LINE chat (owner, 2026-12-08: "ทำใบเสนอราคาเสร็จแล้วทุกใบ ถ้าสั่งในไลน์ ... ต้อง
// ส่งรูปภาพใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ใบกำกับภาษี มาในไลน์เลย"). The LINE form already sends one, drawn by the phone; a
// document made by typing (the draft card's สร้างเอกสาร, or ยืนยัน on เลขา's card) has no phone page to draw it, so the
// Worker opens Cloudflare's browser (the BROWSER binding), loads the very same drawing (/liff-document-image.js, the
// app's <DocumentA4/>), and sends the page back with the reply. Anything that goes wrong only leaves the picture out:
// the document is saved already and its card still goes.

/** Cloudflare's browser binding, set by cloudflare/worker.ts; absent under Node (local runs), which simply skips it. */
const browserBinding = () => (globalThis as { __krarokBrowser?: unknown }).__krarokBrowser;
const RENDER_MS = 15_000;
const KEEP_ALIVE_MS = 60_000;

export interface DocumentPictureDeps {
  render?: (record: Record<string, unknown>) => Promise<Uint8Array | null>;
  store?: typeof storeDocumentImage;
  load?: (userId: string, documentId: string) => Promise<Record<string, unknown> | null>;
}

/** Draws the document's first page as a JPEG in Cloudflare's browser, or null when the browser is not there or fails. */
export async function renderDocumentPicture(record: Record<string, unknown>): Promise<Uint8Array | null> {
  const binding = browserBinding();
  const origin = (process.env.APP_URL || '').replace(/\/$/, '');
  if (!binding || !/^https:\/\//.test(origin)) return null;
  const { default: puppeteer } = await import('@cloudflare/puppeteer');
  // The free plan opens one new browser per 20 seconds: an idle one kept from the last document is taken first, and a new
  // one is kept alive a minute for the next (disconnect, not close).
  const reuse = async () => {
    const idle = (await puppeteer.sessions(binding as never).catch(() => [])).find(session => !session.connectionId);
    return idle ? puppeteer.connect(binding as never, idle.sessionId).catch(() => null) : null;
  };
  // A browser just let go takes a moment to show as free: when a new one is refused (429), look once more.
  const live = await reuse() ?? await puppeteer.launch(binding as never, { keep_alive: KEEP_ALIVE_MS })
    .catch(async (error: unknown) => { await new Promise(done => setTimeout(done, 2500)); const again = await reuse(); if (again) return again; throw error; });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let page: Awaited<ReturnType<typeof live.newPage>> | undefined;
  try {
    const work = (async () => {
      page = await live.newPage();
      await page.setViewport({ width: 1100, height: 1600 });
      // Our own address first: the site's files are same-origin only (Cross-Origin-Resource-Policy), as in the LINE form.
      await page.goto(`${origin}/robots.txt`);
      await page.setContent('<!doctype html><html lang="th"><head><meta charset="utf-8"></head><body style="margin:0;background:#fff"></body></html>');
      await page.addScriptTag({ url: '/liff-document-image.js' });
      return page.evaluate(async (input) => {
        const api = (window as unknown as { KrarokDocumentImage?: { render: (value: unknown) => Promise<string> } }).KrarokDocumentImage;
        return api ? api.render(input) : '';
      }, record as never) as Promise<string>;
    })();
    const timeout = new Promise<string>((_, reject) => { timer = setTimeout(() => reject(new Error('document picture timed out')), RENDER_MS); });
    return decodeDocumentImage(await Promise.race([work, timeout]));
  } finally {
    if (timer) clearTimeout(timer);
    await page?.close().catch(() => {});
    await live.disconnect().catch(() => {});
  }
}

/** The saved document as the app keeps it (the record the LINE form draws), only when it is this account's. */
export async function loadOwnDocument(userId: string, documentId: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_invoices').select('data').eq('user_id', userId).eq('id', documentId).maybeSingle();
  if (error) throw error;
  const record = (data as { data?: unknown } | null)?.data;
  return record && typeof record === 'object' ? { ...(record as Record<string, unknown>), id: documentId } : null;
}

/** The picture message for a document just made in LINE, or null (never throws: the reply goes without it). */
export async function documentPictureMessage(userId: string, documentId: string, record?: Record<string, unknown> | null, deps: DocumentPictureDeps = {}): Promise<LineMessage | null> {
  try {
    const doc = record ?? await (deps.load ?? loadOwnDocument)(userId, documentId);
    if (!doc) return null;
    const bytes = await (deps.render ?? renderDocumentPicture)(doc);
    if (!bytes) return null;
    const url = await (deps.store ?? storeDocumentImage)(userId, documentId, bytes);
    return documentImageMessage(url);
  } catch (error) {
    console.error('line-document-picture: not sent', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}
