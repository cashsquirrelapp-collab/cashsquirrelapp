import { apiFetch } from './api';
import { tr, trServer } from '../i18n/tr';

// Saving a PDF from LINE's own browser (owner, 2026-12-16: "LINE ไม่สามารถบันทึก PDF ได้ในการ์ด"). A document opened from a
// LINE card shows in LINE's browser, which cannot save a file the page makes itself. The finished PDF goes to the server,
// which answers with a 15-minute link, and the phone's own browser (Safari or Chrome) opens it, where the file downloads as
// usual. Inside the LINE app's own view only LINE's liff.openWindow can open that browser (LINE ignores openExternalBrowser=1
// there), and it works only on the page registered with LINE, so the link's key goes to /liff-add.html (pdfOpenPage).
// Everywhere else the file is saved straight away, as before.

/** LINE's own browser (a link tapped in a LINE chat, or a page opened from a LINE card). */
export const inLineBrowser = (userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent) => /\bLine\/\d/i.test(userAgent);

/** Sends the PDF and returns the link the phone's own browser opens. Only this site's own link is accepted. */
export async function pdfHandoffUrl(blob: Blob, fileName: string): Promise<string> {
  const response = await apiFetch('/api/pdf-handoff', {
    method: 'POST',
    body: blob,
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(fileName) },
  });
  let result: { url?: unknown; error?: unknown } = {};
  try { result = await response.json(); } catch { /* handled below */ }
  const url = typeof result.url === 'string' ? result.url : '';
  if (!response.ok || !url.startsWith(`${window.location.origin}/api/pdf-handoff?`)) {
    throw Object.assign(new Error(typeof result.error === 'string' && result.error ? trServer(result.error) : tr("บันทึกไฟล์ PDF ไม่สำเร็จ กรุณาลองใหม่")), { status: response.status });
  }
  return url;
}

/** The LINE page that opens a handoff link in Safari or Chrome (frontend/public/liff-add.js, openPdf). */
export function pdfOpenPage(handoffUrl: string): string {
  const key = new URL(handoffUrl).searchParams.get('t') || '';
  if (!/^[A-Za-z0-9_-]{16,1000}$/.test(key)) throw new Error(tr("บันทึกไฟล์ PDF ไม่สำเร็จ กรุณาลองใหม่"));
  return `/liff-add.html?pdf=${key}`;
}
