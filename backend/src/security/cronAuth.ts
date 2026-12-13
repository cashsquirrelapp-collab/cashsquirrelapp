import { timingSafeEqual } from 'node:crypto';
import type { VercelRequest } from '../http/types.js';
import { HttpError } from '../http/guard.js';

/** Constant-time check for Bearer CRON_SECRET authorization headers. */
export function isValidCronHeader(authHeader: string | string[] | undefined, secret: string | undefined): boolean {
  if (!secret || typeof authHeader !== 'string') return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Throws 401 unless the request carries the exact Bearer CRON_SECRET token. */
export function assertCronAuthorized(req: VercelRequest, secret: string | undefined = process.env.CRON_SECRET): void {
  if (!isValidCronHeader(req.headers.authorization, secret)) throw new HttpError(401, 'Unauthorized');
}
