import type { VercelRequest, VercelResponse } from '../http/types.js';
import { HttpError } from '../http/guard.js';
import { required } from '../config/env.js';
import { assertCronAuthorized } from '../security/cronAuth.js';
import { cleanStaleLineFiles } from '../services/lineFileLinks.js';

// 08:20 Bangkok daily, in a run of its own (cloudflare/schedule.ts): pictures sent in LINE whose cards were left for a day
// without ยืนยัน or ยกเลิก leave คลังเอกสาร (owner, 2026-12-05: "ข.ลบ").
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  assertCronAuthorized(req, required('CRON_SECRET'));
  res.setHeader('Cache-Control', 'no-store');
  res.json(await cleanStaleLineFiles());
}
