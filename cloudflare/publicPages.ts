import { seoPage } from '../shared/seo.js';

// How the site answers search engines at the addresses that are not public pages (SEO plan, 2026-12-24). The asset store
// answers every address it does not know with the app's empty page and "200, here it is", so a search engine could keep a
// copy of any address anyone made up. People see no difference: the app still opens at every address it opened at before.

/** Pages for everyone that are files of their own, without words from shared/seo.ts. */
const LEGAL_PAGES = new Set(['/privacy', '/terms']);

/** The pages for everyone, each with one address. (The legal pages carry their own noindex, by the owner's choice.) */
export const isPublicPage = (path: string): boolean => Boolean(seoPage(path)) || LEGAL_PAGES.has(path);

const isRead = (request: Request) => request.method === 'GET' || request.method === 'HEAD';

/** The one address of the public page this path names, however it is written; null for any other path. */
export function onePublicPath(path: string): string | null {
  const one = path.toLowerCase().replace(/\/+$/, '') || '/';
  return isPublicPage(one) ? one : null;
}

/**
 * A public page written another way (/Guides, /founder/) goes to its one address, with its query. Any other address is
 * left alone: the first part of an address can be a workspace's name, so only pages the site knows are moved.
 */
export function toOneAddress(request: Request): Response | null {
  if (!isRead(request)) return null;
  const url = new URL(request.url);
  const one = onePublicPath(url.pathname);
  if (!one || one === url.pathname) return null;
  url.pathname = one;
  return new Response(null, { status: 301, headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
}

/** Search Console's proof-of-ownership file (frontend/public), answered at its own address instead of sent on to the one
 *  without .html. A new proof file needs its name here; any other address like it is a file that does not exist. */
const OWNERSHIP_FILE = '/google575796ef6fa0c758.html';
export function ownershipFileRequest(request: Request, path: string): Request | null {
  if (!isRead(request) || path !== OWNERSHIP_FILE) return null;
  const url = new URL(request.url);
  url.pathname = path.slice(0, -'.html'.length);
  return new Request(url.toString(), request);
}

/** Built files: the build puts a fingerprint of the contents in each name, so a name never changes what it holds. */
export const isBuiltFile = (path: string): boolean => path.startsWith('/assets/');

// Addresses of files, by their ending (or a hidden file's leading dot). No page of the app has one: workspace names in an
// address are letters, digits and dashes only (App.tsx workspaceSlug).
const FILE_ENDING = /\.(?:m?js|css|map|json|xml|txt|html?|php\d?|aspx?|jsp|cgi|env|ini|ya?ml|sql|bak|log|zip|gz|tar|rar|pdf|csv|xlsx?|docx?|png|jpe?g|gif|webp|avif|svg|ico|bmp|mp[34]|webm|mov|woff2?|ttf|otf|eot|wasm|webmanifest)$/i;
export const isFileAddress = (path: string): boolean => !path.startsWith('/q/') && (isBuiltFile(path) || /\/\./.test(path) || FILE_ENDING.test(path));

/**
 * The asset store's answer for a file, 200 or "not changed" (304; both say what kind of file it is). The app's page in
 * answer to a file's address means there is no such file: say so, and never let a browser keep it. A script that is gone
 * after an update was answered with a page before; the app sees the failure either way and loads the new version
 * (app/appUpdate.ts).
 */
export function fileAnswer(response: Response, path: string): Response {
  if (response.status !== 200 && response.status !== 304) return response;
  if ((response.headers.get('Content-Type') || '').includes('text/html')) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (!isBuiltFile(path)) return response;
  // Kept by the browser for a year: the next version has another name.
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(response.body, { status: response.status, headers });
}

/** The same request without "only if it changed", for an answer that is given another status. */
export function askInFull(request: Request): Request {
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  return new Request(request.url, { method: request.method, headers });
}

/** The site's spare address at Cloudflare shows the same pages as krarok.com; only krarok.com belongs in search results. */
export const isSpareHost = (host: string): boolean => host.endsWith('.workers.dev');

/** The addresses search engines are told not to list: every page that is not public. Files and the server's own answers are
 *  not pages; the LINE form is one, though its registered address ends in .html (liffPage.ts). */
export const isHiddenPage = (path: string): boolean => path === '/liff-add.html' || (!path.startsWith('/api/') && !isPublicPage(path) && !isFileAddress(path));
