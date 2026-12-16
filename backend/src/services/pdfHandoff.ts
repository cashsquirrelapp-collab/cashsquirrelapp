import { randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { appOrigin } from '../config/env.js';
import { seal, unseal } from '../security/cookies.js';

// Saving a PDF from LINE's own browser (owner, 2026-12-16: "LINE ไม่สามารถบันทึก PDF ได้ในการ์ด"). A document opened from a
// LINE card shows in LINE's browser, which cannot save a file the page makes itself. The page sends the finished PDF here;
// it is kept in a private bucket (made by code, like the LINE document pictures) and the phone's own browser, Safari or
// Chrome, opens a sealed link that hands it over as a download. The link works for 15 minutes; old files are removed the
// next time the same account saves one.

export const PDF_HANDOFF_BUCKET = 'pdf-handoff';
/** A drawn A4 page is about 300 KB–1 MB; a month of substitute receipts is a few pages. */
export const PDF_HANDOFF_MAX_BYTES = 8 * 1024 * 1024;
export const PDF_HANDOFF_MS = 15 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^([0-9a-f-]{36})\/[A-Za-z0-9_-]{24}\.pdf$/i;

interface Sealed { k: 'pdf-handoff'; p: string; n: string; e: number }

/** The file really is a PDF (its first bytes), whatever the page called it. */
export const isPdf = (bytes: Uint8Array) => bytes.length > 8 && Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';

/** The name the phone saves it under: the page's own name, without path or control characters, ending in .pdf. */
export function pdfFileName(input: unknown): string {
  let name = typeof input === 'string' ? input : '';
  try { name = decodeURIComponent(name); } catch { /* kept as given */ }
  name = name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!name || name === '.pdf') return 'document.pdf';
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

export interface PdfHandoffStore {
  put(path: string, bytes: Uint8Array): Promise<void>;
  get(path: string): Promise<Uint8Array | null>;
  /** Removes this account's files older than the given time (best effort). */
  sweep(userId: string, before: number): Promise<void>;
}

async function ensureBucket(): Promise<void> {
  const storage = getSupabaseAdmin().storage;
  const options = { public: false, fileSizeLimit: PDF_HANDOFF_MAX_BYTES, allowedMimeTypes: ['application/pdf'] };
  const found = await storage.getBucket(PDF_HANDOFF_BUCKET);
  if (found.error) {
    if (String((found.error as { statusCode?: unknown }).statusCode) !== '404' && !/not found/i.test(found.error.message)) throw found.error;
    const created = await storage.createBucket(PDF_HANDOFF_BUCKET, options);
    if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
  }
}

export const supabasePdfStore: PdfHandoffStore = {
  async put(path, bytes) {
    await ensureBucket();
    const uploaded = await getSupabaseAdmin().storage.from(PDF_HANDOFF_BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: false });
    if (uploaded.error) throw uploaded.error;
  },
  async get(path) {
    const downloaded = await getSupabaseAdmin().storage.from(PDF_HANDOFF_BUCKET).download(path);
    if (downloaded.error || !downloaded.data) return null;
    return new Uint8Array(await downloaded.data.arrayBuffer());
  },
  async sweep(userId, before) {
    const bucket = getSupabaseAdmin().storage.from(PDF_HANDOFF_BUCKET);
    const listed = await bucket.list(userId, { limit: 100 });
    if (listed.error || !listed.data) return;
    const old = listed.data.filter(file => file.created_at && Date.parse(file.created_at) < before).map(file => `${userId}/${file.name}`);
    if (old.length) await bucket.remove(old);
  },
};

/** Keeps the PDF for this account and returns the link the phone's own browser opens (LINE reads openExternalBrowser=1). */
export async function storePdfHandoff(userId: string, bytes: Uint8Array, fileName: string, store: PdfHandoffStore = supabasePdfStore, now = Date.now()): Promise<string> {
  if (!UUID.test(userId)) throw new Error('invalid account');
  await store.sweep(userId, now - PDF_HANDOFF_MS).catch(() => undefined);
  const path = `${userId}/${randomBytes(18).toString('base64url')}.pdf`;
  await store.put(path, bytes);
  const token = seal({ k: 'pdf-handoff', p: path, n: pdfFileName(fileName), e: now + PDF_HANDOFF_MS } satisfies Sealed);
  return `${appOrigin()}/api/pdf-handoff?t=${token}&openExternalBrowser=1`;
}

/** The file a link opens, or null when the link was not made here, is for something else, or is older than 15 minutes. */
export function openPdfHandoff(token: unknown, now = Date.now()): { path: string; name: string } | null {
  if (typeof token !== 'string' || !token || token.length > 1000) return null;
  const opened = unseal<Partial<Sealed>>(token);
  if (!opened || opened.k !== 'pdf-handoff' || typeof opened.p !== 'string' || !PATH.test(opened.p)) return null;
  if (typeof opened.e !== 'number' || opened.e <= now) return null;
  return { path: opened.p, name: pdfFileName(opened.n) };
}
