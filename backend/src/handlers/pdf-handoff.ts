import type { Handler } from '../http/types.js';
import { HttpError, readRawBody, withGuard } from '../http/guard.js';
import { requireUser } from '../security/session.js';
import { rateLimit } from '../security/rateLimit.js';
import { isPdf, openPdfHandoff, PDF_HANDOFF_MAX_BYTES, storePdfHandoff, supabasePdfStore, type PdfHandoffStore } from '../services/pdfHandoff.js';

// /api/pdf-handoff — a PDF saved from LINE's own browser (services/pdfHandoff.ts). POST, signed in: the raw PDF the page
// made (its name in X-File-Name), answered with a link. GET, that link in Safari or Chrome: the file, as a download.

export interface PdfHandoffDeps {
  user: (req: Parameters<Handler>[0], res: Parameters<Handler>[1]) => Promise<{ id: string }>;
  limit: typeof rateLimit;
  store: PdfHandoffStore;
  now: () => number;
}

const defaults: PdfHandoffDeps = { user: requireUser, limit: rateLimit, store: supabasePdfStore, now: () => Date.now() };

const EXPIRED = 'ลิงก์บันทึกไฟล์นี้หมดอายุแล้ว กรุณากลับไปที่แชท LINE แล้วกดดาวน์โหลด PDF อีกครั้ง';

export function createPdfHandoffHandler(deps: PdfHandoffDeps = defaults): Handler {
  return withGuard(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method === 'GET' || req.method === 'HEAD') {
      const opened = openPdfHandoff((req.query as Record<string, unknown>)?.t, deps.now());
      const body = opened ? await deps.store.get(opened.path) : null;
      if (!opened || !body) {
        // Opened in the phone's browser, so a plain sentence rather than JSON.
        res.status(410); res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.send(EXPIRED); return;
      }
      const asciiName = opened.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', String(body.length));
      res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(opened.name)}`);
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(Buffer.from(body));
      return;
    }
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const user = await deps.user(req, res);
    await deps.limit('pdf-handoff', user.id, 20, 60);
    const bytes = await readRawBody(req, PDF_HANDOFF_MAX_BYTES);
    if (!isPdf(bytes)) throw new HttpError(400, 'ไฟล์ไม่ใช่ PDF');
    const url = await storePdfHandoff(user.id, bytes, String(req.headers['x-file-name'] || ''), deps.store, deps.now());
    res.status(201).json({ url });
  }, { csrf: true });
}

export default createPdfHandoffHandler();
