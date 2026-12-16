import { isIP } from 'node:net';
import type { VercelRequest } from '../http/types.js';
import { HttpError } from '../http/guard.js';
import { rateLimit } from './rateLimit.js';
import { cloudflareClientIp } from './requestContext.js';

// A bounded first layer avoids body/provider/DB work during a local flood.
// Durable counters below share limits across workers and serverless instances.
export class RequestLimiter {
  private buckets = new Map<string, { count: number; expires: number }>();
  constructor(private capacity = 5000, private now = Date.now) {}
  take(key: string, limit: number, seconds: number): void {
    const now = this.now();
    const bucket = this.buckets.get(key);
    if (bucket && bucket.expires > now) {
      if (bucket.count >= limit) throw new HttpError(429, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่');
      bucket.count++; return;
    }
    if (this.buckets.size >= this.capacity) {
      for (const [id, entry] of this.buckets) if (entry.expires <= now) this.buckets.delete(id);
      if (!bucket && this.buckets.size >= this.capacity) throw new HttpError(429, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่');
    }
    this.buckets.set(key, { count: 1, expires: now + seconds * 1000 });
  }
}
export function clientIp(req: VercelRequest): string {
  const edgeIp = cloudflareClientIp();
  if (edgeIp !== undefined) return edgeIp;
  // Trust only a header supplied/overwritten by the actual Vercel platform.
  // Standalone Express deliberately ignores all caller-supplied proxy headers.
  const supplied = process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : undefined;
  const candidate = typeof supplied === 'string' ? supplied.split(',')[0].trim() : '';
  const ip = isIP(candidate) ? candidate : req.socket?.remoteAddress || 'unknown';
  return ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
}
const limiter = new RequestLimiter();
const policies: Record<string, { group: string; limit: number }> = {
  auth: { group: 'auth', limit: 30 },
  'password-reset-email': { group: 'reset', limit: 10 },
  'password-reset-line': { group: 'reset', limit: 10 },
  'account-email': { group: 'reset', limit: 10 },
  'line-login': { group: 'auth', limit: 30 },
  'recover-account': { group: 'reset', limit: 10 },
  'feedback-public': { group: 'feedback-public', limit: 10 },
  'public-stats': { group: 'public-stats', limit: 30 },
  'popup-banners': { group: 'popup-banners', limit: 60 },
  'line-session': { group: 'line-session', limit: 20 },
  'line-signup': { group: 'line-signup', limit: 10 },
  'line-handoff': { group: 'line-handoff', limit: 20 },
  'liff-submit': { group: 'liff', limit: 20 },
  'download-report': { group: 'download', limit: 20 },
  'pdf-handoff': { group: 'pdf-handoff', limit: 30 },
  'stripe-webhook': { group: 'stripe-webhook', limit: 300 },
  billing: { group: 'billing', limit: 30 },
  'google/callback': { group: 'google-callback', limit: 20 },
  'line-webhook': { group: 'line-webhook', limit: 300 }
};
export async function ingressLimit(req: VercelRequest, route: string): Promise<void> {
  // Payment status polling must not consume the budget for creating a payment.
  const policy = route === 'billing' && ['GET','HEAD'].includes(req.method || '')
    ? { group: 'billing-read', limit: 60 }
    : policies[route] || { group: 'api', limit: 240 };
  const identity = clientIp(req);
  limiter.take('global', 3000, 60);
  limiter.take(`${policy.group}:${identity}`, policy.limit, 60);
  // Guest development remains usable without a real Supabase project.
  const configured = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY;
  // The landing's signup total is a kept number read by every visitor: its limit stays in memory, so reading it never
  // reaches the database (owner, 2026-10-29: the cached total keeps visitors off the database).
  if (route === 'public-stats') return;
  // The banners showing and their pictures (handlers/popup-banners.ts) are read by every visitor too, and kept the same way.
  if (route === 'popup-banners' && ['GET', 'HEAD'].includes(req.method || '')) return;
  // Sealed QR pictures for LINE (handlers/qr-picture.ts) are immutable and fetched by LINE's shared proxies.
  if (route === 'qr-picture' && ['GET', 'HEAD'].includes(req.method || '')) return;
  if (configured || process.env.NODE_ENV === 'production') {
    await rateLimit('ingress-global', policy.group, policy.group.includes('webhook') ? 3000 : 6000, 60);
    await rateLimit(`ingress-${policy.group}`, identity, policy.limit, 60);
  }
}
