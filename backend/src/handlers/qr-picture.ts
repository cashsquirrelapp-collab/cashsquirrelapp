import { HttpError, withGuard } from '../http/guard.js';
import { openQr } from '../services/lineQr.js';
import { qrPicturePng } from '../services/qrPicture.js';

// GET /api/qr-picture?t=<sealed>: the QR picture เลขา sent in LINE (services/lineQr.ts). Anyone holding the address gets the
// same picture (LINE fetches it, and again when it is forwarded); the address can only have been made by this server.
export default withGuard(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method || '')) throw new HttpError(405, 'Method not allowed');
  const opened = await openQr(req.query.t);
  if (!opened) throw new HttpError(404, 'Not found');
  const png = await qrPicturePng(opened.payload, opened.amount, opened.words);
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Length', String(png.length));
  // The same address always draws the same picture.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(Buffer.from(png));
});
