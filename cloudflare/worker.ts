import { httpServerHandler } from 'cloudflare:node';
import { createApp } from '../backend/src/http/app.js';
import { withCloudflareClientIp } from '../backend/src/security/requestContext.js';
import { scheduledPaths } from './schedule.js';
import { liffPageRequest } from './liffPage.js';
import { answerWithin } from './deferred.js';
import { LINE_PART_HEADER, splitLineWebhook } from './lineSplit.js';
import { runScheduledJobs } from '../migration/scheduled-runner.js';
import { enforceHttps, toMainHost } from './transport.js';
import { askInFull, fileAnswer, isFileAddress, isHiddenPage, isPublicPage, isSpareHost, ownershipFileRequest, toOneAddress } from './publicPages.js';
import { sitemapXml } from '../shared/sitemap.js';
import { seoPage, withQuoteShareHead, withSeoPage, type QuoteShareInfo } from '../shared/seo.js';

// Production on Cloudflare Workers: the same Express backend Vercel runs (backend/src/http/app.ts),
// the built frontend as static assets, and the cron jobs vercel.json used to schedule.
// The test site (staging.krarok.com, wrangler.staging.jsonc) runs this same file since 2026-10-31; its safety rules are in
// backend/src/security/staging.ts and its pages ask search engines not to list them.

type Env = { ASSETS: Fetcher; SELF?: Fetcher; LINE_CHANNEL_SECRET?: string; APP_URL?: string; CRON_SECRET?: string; CRON_ENABLED?: string; STAGING_MODE?: string; [key: string]: unknown };

const app = createApp();
app.listen(3000);
const nodeFetch = httpServerHandler({ port: 3000 }).fetch;
if (!nodeFetch) throw new Error('Cloudflare Node HTTP handler is unavailable');

// LINE cancels a webhook that takes ~1.7 s; answer before that and finish the work in the background.
// LINE waits about 2 s for its 200, counted from its side, so a cold start plus a long wait here could miss it and the
// first message after a quiet spell went unanswered (owner, 2026-10-28). Answer almost at once; the work carries on.
const LINE_WEBHOOK_BUDGET_MS = 100;

// The headers vercel.json put on every response.
const SITE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://static.line-scdn.net https://connect.facebook.net https://static.cloudflareinsights.com https://js.stripe.com https://checkout.stripe.com https://apis.google.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.stripe.com https://www.facebook.com https://*.googleusercontent.com https://profile.line-scdn.net https://sprofile.line-scdn.net https://obs.line-scdn.net https://ssl.gstatic.com https://www.gstatic.com; connect-src 'self' https://cloudflareinsights.com https://www.facebook.com https://connect.facebook.net https://fonts.googleapis.com https://api.stripe.com https://checkout.stripe.com https://merchant-ui-api.stripe.com https://api.emailjs.com https://api.line.me https://access.line.me https://liff.line.me; frame-src https://*.js.stripe.com https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://access.line.me https://liff.line.me https://docs.google.com https://drive.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const NO_STORE = /^\/(api\/|recover$|login$)/;

function finish(response: Response, path: string, staging = false): Response {
  const headers = new Headers(response.headers);
  // Keep each Set-Cookie separate (session and PKCE cookies) through the Node-to-Fetch adapter.
  const cookies = response.headers.getSetCookie();
  if (cookies.length) {
    headers.delete('Set-Cookie');
    for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  }
  for (const [name, value] of Object.entries(SITE_HEADERS)) if (!headers.has(name)) headers.set(name, value);
  const immutablePublic = response.status === 200 && (headers.get('Cache-Control') || '').includes('immutable');
  if (NO_STORE.test(path) && !immutablePublic) headers.set('Cache-Control', 'no-store');
  // A quotation's confirmation page (/q/<link>) is private to whoever holds the link.
  if (path.startsWith('/q/')) { headers.set('X-Robots-Tag', 'noindex, nofollow'); headers.set('Cache-Control', 'no-store'); }
  // The app's own pages are not search results (publicPages.ts).
  else if (isHiddenPage(path)) headers.set('X-Robots-Tag', 'noindex');
  // The test site, and the real site's spare address at Cloudflare, are never shown in search results.
  if (staging) headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// The public pages (/, /founder, /login, /guides…) get their own title, description and preview tags in the head and
// their words inside #root (shared/seoBody.ts), so search engines read them without running the app (shared/seo.ts, owner 2026-10-31). Asked for in full each time: the
// stored copy of index.html is the same for every page, so a "not changed" answer could bring back another page's head.
async function pageAsset(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  // The LINE form is answered at its registered address, not redirected (liffPage.ts).
  const liffPage = liffPageRequest(request, path);
  if (liffPage) return env.ASSETS.fetch(liffPage);
  const ownershipFile = ownershipFileRequest(request, path);
  if (ownershipFile) return env.ASSETS.fetch(ownershipFile);
  if (path === '/sitemap.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
    return new Response(request.method === 'HEAD' ? null : sitemapXml(), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
  }
  if (request.method === 'GET' && path.startsWith('/q/')) return quotePage(request, env, path, ctx);
  if (isFileAddress(path) && (request.method === 'GET' || request.method === 'HEAD')) return fileAnswer(await env.ASSETS.fetch(request), path);
  // A guide that does not exist: the list of guides opens, and search engines are told there is no such page.
  if (path.startsWith('/guides/') && !isPublicPage(path)) {
    const list = await env.ASSETS.fetch(askInFull(request));
    return new Response(list.body, { status: list.status === 200 ? 404 : list.status, headers: list.headers });
  }
  if (request.method !== 'GET' || !seoPage(path)) return env.ASSETS.fetch(request);
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const response = await env.ASSETS.fetch(new Request(request.url, { method: 'GET', headers }));
  if (response.status !== 200 || !(response.headers.get('Content-Type') || '').includes('text/html')) return response;
  const page = new Headers(response.headers);
  page.delete('ETag');
  page.delete('Content-Length');
  return new Response(withSeoPage(await response.text(), path), { status: 200, headers: page });
}

// A quotation's confirmation link (/q/<code>) tells a link preview who sent it and which quotation, read through the
// app's own endpoint; anything unexpected leaves the plain wording.
async function quotePage(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const response = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: 'GET', headers }));
  if (response.status !== 200 || !(response.headers.get('Content-Type') || '').includes('text/html')) return response;
  let info: QuoteShareInfo | null = null;
  try {
    const code = decodeURIComponent(path.slice(3));
    const lookup = new Request(new URL(`/api/quote-approval?c=${encodeURIComponent(code)}`, request.url), { headers: { Accept: 'application/json' } });
    const answer = await withCloudflareClientIp(request as Request & { cf?: unknown }, () => nodeFetch!(lookup as never, env, ctx));
    if (answer.ok) {
      const body = await answer.json() as { invoice?: { documentNo?: unknown; documentType?: unknown; issuer?: { name?: unknown } } };
      const documentNo = typeof body.invoice?.documentNo === 'string' ? body.invoice.documentNo.slice(0, 40) : '';
      const issuer = typeof body.invoice?.issuer?.name === 'string' ? body.invoice.issuer.name.slice(0, 80) : '';
      const documentType = typeof body.invoice?.documentType === 'string' ? body.invoice.documentType : undefined;
      if (documentNo) info = { documentNo, issuer, documentType };
    }
  } catch { /* plain wording */ }
  const page = new Headers(response.headers);
  page.delete('ETag');
  page.delete('Content-Length');
  return new Response(withQuoteShareHead(await response.text(), info, new URL(path, request.url).toString()), { status: 200, headers: page });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const httpsResponse = enforceHttps(request);
    if (httpsResponse) return httpsResponse;
    const wwwResponse = toMainHost(request);
    if (wwwResponse) return wwwResponse;
    const oneAddress = toOneAddress(request);
    if (oneAddress) return oneAddress;
    // The LINE menu job reads its pictures from the asset store (services/lineRichMenus.ts).
    (globalThis as { __krarokAssets?: Fetcher }).__krarokAssets = env.ASSETS;
    (globalThis as { __krarokBrowser?: unknown }).__krarokBrowser = env.BROWSER;
    // The sheet write after a save runs as a run of its own (backend/src/services/sheetWrite.ts, sheetWriteElsewhere).
    (globalThis as { __krarokSelf?: Fetcher }).__krarokSelf = env.SELF;
    const { pathname: path, hostname } = new URL(request.url);
    if (request.method === 'POST' && path === '/api/line-webhook') {
      // Answer LINE within its time limit; the handler keeps running and sends the reply (see deferred.ts). The body is
      // read in full first: once LINE has its answer, the request body can no longer be read (TypeError, every LINE
      // message failed on 2026-10-28 after the budget went to 100 ms).
      const body = await request.arrayBuffer();
      // Several events in one delivery (several slips sent at once): one run each, through this Worker's own binding
      // (cloudflare/lineSplit.ts). A part that cannot be handed over is handled here, as before.
      const self = env.SELF;
      const parts = self && !request.headers.has(LINE_PART_HEADER)
        ? await splitLineWebhook(body, request.headers.get('x-line-signature'), env.LINE_CHANNEL_SECRET).catch(() => null) : null;
      if (self && parts) {
        const local = (part: { body: string; signature: string }) => nodeFetch(new Request(request.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-line-signature': part.signature, [LINE_PART_HEADER]: '1' }, body: part.body }) as never, env, ctx);
        ctx.waitUntil(Promise.all(parts.map(async part => {
          try {
            const answer = await self.fetch(request.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-line-signature': part.signature, [LINE_PART_HEADER]: '1' }, body: part.body });
            if (answer.ok) return;
            console.error('LINE webhook part was refused by its own run', { status: answer.status });
          } catch { console.error('LINE webhook part could not start its own run'); }
          await Promise.resolve(local(part)).catch(() => console.error('LINE webhook part failed here too'));
        })));
        return finish(Response.json({ ok: true, parts: parts.length }), path, Boolean(env.STAGING_MODE));
      }
      const buffered = new Request(request.url, { method: request.method, headers: request.headers, body });
      const work = Promise.resolve(withCloudflareClientIp(request as Request & { cf?: unknown }, () => nodeFetch(buffered as never, env, ctx)));
      const response = await answerWithin(work, LINE_WEBHOOK_BUDGET_MS, ctx,
        () => Response.json({ ok: true, deferred: true }),
        () => console.error('LINE webhook failed after the early answer'));
      return finish(response, path, Boolean(env.STAGING_MODE));
    }
    const response = path === '/api' || path.startsWith('/api/')
      ? await withCloudflareClientIp(request as Request & { cf?: unknown }, () => nodeFetch(request as never, env, ctx))
      : await pageAsset(request, env, path, ctx);
    return finish(response, path, Boolean(env.STAGING_MODE) || isSpareHost(hostname));
  },

  // Off until cutover (CRON_ENABLED=true): while Vercel still runs the same jobs, two schedulers
  // would send every digest and report twice.
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (env.CRON_ENABLED !== 'true') { console.log('Scheduled jobs are off (CRON_ENABLED is not true)', { cron: controller.cron }); return; }
    if (!env.CRON_SECRET || !env.APP_URL) throw new Error('CRON_SECRET and APP_URL are required for scheduled jobs');
    (globalThis as { __krarokAssets?: Fetcher }).__krarokAssets = env.ASSETS;
    await runScheduledJobs(scheduledPaths(controller.cron, controller.scheduledTime), async path => {
      const request = new Request(env.APP_URL!.replace(/\/$/, '') + path, { headers: { Authorization: `Bearer ${env.CRON_SECRET}` } });
      return nodeFetch(request as never, env, ctx);
    }, result => {
      // The shared runner logs bounded counters only; a 200 response can still contain delivery failures.
      console.log('Scheduled job', result);
    });
  },
};
