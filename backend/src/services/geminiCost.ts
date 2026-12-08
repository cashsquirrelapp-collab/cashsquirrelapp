import type { ProviderSpend } from './anthropicCost.js';

// What Google itself billed for Gemini (owner, 2026-12-08: "เอาต้นทุนที่มีจริงๆ ... มันดึงมาโดยอัตโนมัติ ทั้ง Gemini แล้วก็ทั้ง
// Anthropic" → "เอา BigQuery เลย ทำรอไว้ก่อน"). Google has no API for Gemini spend or the Prepay balance; Gemini API costs
// are billed through Cloud Billing, whose export to BigQuery the owner turns on once (docs/GEMINI_BILLING.md). The app
// reads it with a read-only service account the owner creates:
//   GCP_BILLING_SA_JSON   the service account's JSON key (a Worker secret, never in the repository)
//   GCP_BILLING_DATASET   "project.dataset" holding the export (set as a secret too, to keep the repository clean)
//   GCP_BILLING_TABLE     optional: the export table's name, when the app should not look it up
// Cost per hour of use, after credits, in US dollars (a baht billing account is converted with the export's own rate).
// The export lags a few hours to a day: Google's figures count up to where its rows end (less a small margin for rows
// that land late); the app's measured spend fills the hours after, exactly as for Anthropic (aiCredit.ts).

const HOUR_MS = 3_600_000;
const SCOPE = 'https://www.googleapis.com/auth/bigquery';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://bigquery.googleapis.com/bigquery/v2';
/** How far back one read goes, at most. */
const LOOKBACK_MS = 364 * 24 * HOUR_MS;
/** The export's last hour can still be filling in: Google's figures stop this much before where its rows end. */
export const LATE_ROWS_MS = 2 * HOUR_MS;
/** The export refreshes a few times a day: one read per window is plenty. */
const CACHE_MS = 10 * 60_000;
/** Gemini as Cloud Billing names it (the older name first seen on AI Studio keys). */
export const GEMINI_SERVICES = ['Gemini API', 'Generative Language API'];

export interface ServiceAccount { client_email: string; private_key: string; project_id?: string; token_uri?: string }
export interface GoogleBillingConfig { account: ServiceAccount; project: string; dataset: string; table?: string }

const NAME = /^[A-Za-z0-9_-]{1,1024}$/;
const PROJECT = /^[a-z][a-z0-9.:-]{4,62}$/;

/** The owner's settings, or null when any part is missing or malformed (the page then keeps the app's own count). */
export function googleBillingConfig(env: Record<string, string | undefined> = process.env): GoogleBillingConfig | null {
  const raw = env.GCP_BILLING_SA_JSON?.trim();
  const where = env.GCP_BILLING_DATASET?.trim();
  if (!raw || !where) return null;
  let account: ServiceAccount;
  try {
    const text = raw.startsWith('{') ? raw : atob(raw);
    account = JSON.parse(text) as ServiceAccount;
  } catch { return null; }
  if (typeof account?.client_email !== 'string' || typeof account.private_key !== 'string' || !account.private_key.includes('PRIVATE KEY')) return null;
  // "project.dataset" (a domain-scoped project keeps its "example.com:name"), or the dataset alone in the key's own project.
  const cut = where.lastIndexOf('.');
  const [project, dataset] = cut > 0 ? [where.slice(0, cut), where.slice(cut + 1)] : [account.project_id ?? '', where];
  if (!PROJECT.test(project) || !NAME.test(dataset)) return null;
  const table = env.GCP_BILLING_TABLE?.trim().split('.').pop();
  return { account, project, dataset, ...(table && NAME.test(table) ? { table } : {}) };
}

// ---------- signing in as the service account ----------
const base64url = (bytes: Uint8Array | string) => {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let text = '';
  for (const byte of data) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const pemBytes = (pem: string) => {
  const body = pem.replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  const text = atob(body);
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) bytes[at] = text.charCodeAt(at);
  return bytes;
};

/** The signed request for an access token (RS256, one hour). */
export async function signedAssertion(account: ServiceAccount, now = Date.now()): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const issued = Math.floor(now / 1000);
  const head = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: account.token_uri || TOKEN_URL, iat: issued, exp: issued + 3600 }));
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claims}`)));
  return `${head}.${claims}.${base64url(signature)}`;
}

const tokens = new Map<string, { token: string; until: number }>();
async function accessToken(account: ServiceAccount, fetcher: typeof fetch, now: number): Promise<string> {
  const kept = tokens.get(account.client_email);
  if (kept && kept.until > now) return kept.token;
  const response = await fetcher(account.token_uri || TOKEN_URL, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signedAssertion(account, now) }).toString(),
  });
  if (!response.ok) throw new Error(`google_token_${response.status}`);
  const body = await response.json() as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error('google_token_missing');
  tokens.set(account.client_email, { token: body.access_token, until: now + Math.max(60, Math.min(3600, body.expires_in ?? 3600) - 300) * 1000 });
  return body.access_token;
}

// ---------- BigQuery ----------
type Cell = { v: string | null };
interface QueryPage { jobComplete?: boolean; rows?: { f: Cell[] }[]; pageToken?: string; jobReference?: { projectId: string; jobId: string; location?: string } }

async function getJson<T>(fetcher: typeof fetch, url: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetcher(url, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  if (!response.ok) throw new Error(`bigquery_${response.status}`);
  return await response.json() as T;
}

const tables = new Map<string, { name: string; until: number }>();
/** The export table: the detailed one (gcp_billing_export_resource_v1_…) when there, else the standard one. */
async function exportTable(config: GoogleBillingConfig, token: string, fetcher: typeof fetch, now: number): Promise<string> {
  if (config.table) return config.table;
  const key = `${config.project}.${config.dataset}`;
  const kept = tables.get(key);
  if (kept && kept.until > now) return kept.name;
  const names: string[] = [];
  let page: string | undefined;
  for (let turns = 0; turns < 5; turns++) {
    const url = `${API}/projects/${encodeURIComponent(config.project)}/datasets/${encodeURIComponent(config.dataset)}/tables?maxResults=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`;
    const body = await getJson<{ tables?: { tableReference?: { tableId?: string } }[]; nextPageToken?: string }>(fetcher, url, token);
    for (const item of body.tables ?? []) if (item.tableReference?.tableId) names.push(item.tableReference.tableId);
    if (!body.nextPageToken) break;
    page = body.nextPageToken;
  }
  const name = names.find(id => id.startsWith('gcp_billing_export_resource_v1_')) ?? names.find(id => id.startsWith('gcp_billing_export_v1_'));
  if (!name) throw new Error('billing_export_missing');
  tables.set(key, { name, until: now + 24 * HOUR_MS });
  return name;
}

/** One query, waiting for it and reading every page of rows. */
async function query(config: GoogleBillingConfig, token: string, fetcher: typeof fetch, sql: string, params: Record<string, string | string[]>): Promise<Cell[][]> {
  const jobProject = config.account.project_id || config.project;
  const queryParameters = Object.entries(params).map(([name, value]) => Array.isArray(value)
    ? { name, parameterType: { type: 'ARRAY', arrayType: { type: 'STRING' } }, parameterValue: { arrayValues: value.map(item => ({ value: item })) } }
    : { name, parameterType: { type: 'TIMESTAMP' }, parameterValue: { value } });
  let page = await getJson<QueryPage>(fetcher, `${API}/projects/${encodeURIComponent(jobProject)}/queries`, token, {
    method: 'POST', body: JSON.stringify({ query: sql, useLegacySql: false, parameterMode: 'NAMED', queryParameters, timeoutMs: 15_000, maxResults: 10_000 }),
  });
  const rows: Cell[][] = [];
  for (let turns = 0; turns < 8; turns++) {
    if (page.jobComplete !== false) for (const row of page.rows ?? []) rows.push(row.f);
    const job = page.jobReference;
    const more = page.jobComplete === false || Boolean(page.pageToken);
    if (!more) return rows;
    if (!job) throw new Error('bigquery_no_job');
    const next = new URLSearchParams({ timeoutMs: '15000', maxResults: '10000', ...(job.location ? { location: job.location } : {}), ...(page.jobComplete !== false && page.pageToken ? { pageToken: page.pageToken } : {}) });
    page = await getJson<QueryPage>(fetcher, `${API}/projects/${encodeURIComponent(job.projectId)}/queries/${encodeURIComponent(job.jobId)}?${next}`, token);
  }
  throw new Error('bigquery_too_slow');
}

/** The spend per hour of Gemini use, after credits, in US dollars; and where the export's rows end. */
export function spendSql(table: string): string {
  const usd = (amount: string) => `${amount} / IF(currency_conversion_rate > 0, currency_conversion_rate, 1)`;
  return [
    `SELECT -1 AS hour, 0.0 AS usd, UNIX_MILLIS(MAX(usage_end_time)) AS rows_end FROM \`${table}\` WHERE usage_start_time >= TIMESTAMP_SUB(@to, INTERVAL 4 DAY)`,
    'UNION ALL',
    `SELECT UNIX_MILLIS(TIMESTAMP_TRUNC(usage_start_time, HOUR)) AS hour, SUM(${usd('(cost + IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) AS c), 0))')}) AS usd, NULL AS rows_end`,
    `FROM \`${table}\` WHERE service.description IN UNNEST(@services) AND usage_start_time >= @from AND usage_start_time < @to GROUP BY hour`,
  ].join('\n');
}

export interface GoogleSpendDeps { fetch?: typeof fetch; now?: number }

/** Gemini's hourly spend from `from` to `to`, as Google billed it (anthropicCost.ts ProviderSpend, for the same blending). */
export async function loadGoogleSpend(config: GoogleBillingConfig, from: Date, to: Date, deps: GoogleSpendDeps = {}): Promise<ProviderSpend> {
  const fetcher = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now();
  const token = await accessToken(config.account, fetcher, now);
  const table = await exportTable(config, token, fetcher, now);
  const start = new Date(Math.floor(Math.max(from.getTime(), to.getTime() - LOOKBACK_MS) / HOUR_MS) * HOUR_MS);
  const rows = await query(config, token, fetcher, spendSql(`${config.project}.${config.dataset}.${table}`), {
    from: start.toISOString(), to: to.toISOString(), services: GEMINI_SERVICES,
  });
  const hours = new Map<number, number>();
  let rowsEnd: number | null = null;
  for (const [hourCell, usdCell, endCell] of rows) {
    const hour = Number(hourCell?.v);
    if (hour === -1) { const end = Number(endCell?.v); rowsEnd = endCell?.v && Number.isFinite(end) ? end : null; continue; }
    const usd = Number(usdCell?.v);
    if (Number.isFinite(hour) && Number.isFinite(usd)) hours.set(hour, (hours.get(hour) ?? 0) + Math.round(usd * 1_000_000));
  }
  const through = rowsEnd === null ? null : Math.min(rowsEnd - LATE_ROWS_MS, to.getTime());
  return { hours, refreshedAt: through === null || through <= start.getTime() ? null : new Date(through).toISOString() };
}

const cache = new Map<string, { at: number; value: Promise<ProviderSpend> }>();
/** The same read, kept for CACHE_MS in this Worker (the admin page's two panels and the 08:00 check ask for it). */
export function cachedGoogleSpend(config: GoogleBillingConfig, from: Date, to: Date, deps: GoogleSpendDeps = {}): Promise<ProviderSpend> {
  const now = deps.now ?? Date.now();
  const key = `${config.project}.${config.dataset}:${Math.floor(from.getTime() / HOUR_MS)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const value = loadGoogleSpend(config, from, to, deps);
  cache.set(key, { at: now, value });
  value.catch(() => cache.delete(key));
  if (cache.size > 20) cache.delete(cache.keys().next().value as string);
  return value;
}
export const clearGoogleSpendCache = () => { cache.clear(); tokens.clear(); tables.clear(); };

/** Google's own billing figures for Gemini, once the owner has connected the export (null until then). */
export function googleSpendReader(env: Record<string, string | undefined> = process.env) {
  const config = googleBillingConfig(env);
  return config ? (from: Date, to: Date) => cachedGoogleSpend(config, from, to) : null;
}
