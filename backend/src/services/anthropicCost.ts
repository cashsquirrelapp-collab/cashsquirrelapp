import Anthropic from '@anthropic-ai/sdk';

// What Anthropic itself says the app spent (owner, 2026-12-08: "ไปดึงข้อมูลที่เราต้องจ่ายค่า AI มาเอามาเลย ... ไม่ต้องไปเปิดเว็บ
// พวก API ต้นทุน ... ไม่ต้องมาให้กูกรอกเอง มันตัวเลขมันเพี้ยน"): the Usage and Cost Analytics API (beta,
// GET /v1/organizations/analytics/cost), read with an Admin API key the owner sets as the Worker secret
// ANTHROPIC_ADMIN_KEY (never in the repository). Its figures lag 4–24 hours: everything up to data_refreshed_at is
// Anthropic's own; the app's measured spend fills the hours after it. Without the key, or when the read fails, the
// caller keeps the app's own figure and says so. Amounts arrive as decimal strings in cents; here they are millionths
// of a dollar (integers), as everywhere in the admin money code.

const BETA = 'analytics-usage-cost-2026-08-24';
const VERSION = '2026-10-21';
const HOUR_MS = 3_600_000;
/** One request covers at most 31 days; hourly rows for 31 days (744) fit one page of 1,000. */
const SPAN_MS = 31 * 24 * HOUR_MS;
/** The earliest date the API serves, and how far back it goes. */
const FLOOR_MS = Date.parse('2026-01-01T00:00:00Z');
const LOOKBACK_MS = 364 * 24 * HOUR_MS;
/** The figures refresh every few hours: one read per window is plenty (and keeps to the API's polling pace). */
const CACHE_MS = 10 * 60_000;

export interface CostRow { starting_at: string; ending_at: string; cost: { amount: string; currency: string } }
interface CostPage { data: CostRow[]; has_more: boolean; next_page: string | null; data_refreshed_at: string | null }
export type CostGet = (query: Record<string, string | number>) => Promise<CostPage>;

export interface ProviderSpend {
  /** Hourly spend (UTC hour start → millionths of a dollar), from the first hour asked for. */
  hours: Map<number, number>;
  /** Where Anthropic's complete data ends (null when none has landed for the range). */
  refreshedAt: string | null;
}

/** "41280.000000" cents → 412,800,000 millionths of a dollar. */
export const centsToMicro = (amount: string | number | null | undefined) => {
  const cents = Number(amount);
  return Number.isFinite(cents) ? Math.round(cents * 10_000) : 0;
};

export function adminCostGetter(adminKey: string, fetchImpl?: typeof fetch): CostGet {
  const client = new Anthropic({ apiKey: adminKey, maxRetries: 1, timeout: 20_000, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  return query => client.get<CostPage>('/v1/organizations/analytics/cost', {
    query, headers: { 'anthropic-beta': BETA, 'anthropic-version': VERSION },
  });
}

/** Hourly spend from `from` to `to` (both rounded down to the hour), 31 days a request, following next_page. */
export async function loadProviderSpend(get: CostGet, from: Date, to: Date): Promise<ProviderSpend> {
  const floor = Math.max(FLOOR_MS, to.getTime() - LOOKBACK_MS);
  const start = Math.floor(Math.max(from.getTime(), floor) / HOUR_MS) * HOUR_MS;
  const end = Math.floor(to.getTime() / HOUR_MS) * HOUR_MS;
  const hours = new Map<number, number>();
  let refreshedAt: string | null = null;
  for (let at = start; at < end; at += SPAN_MS) {
    const query: Record<string, string | number> = {
      starting_at: new Date(at).toISOString(), ending_at: new Date(Math.min(end, at + SPAN_MS)).toISOString(),
      time_bucket_width: '1h', order_by: 'time', order: 'asc', limit: 1000,
    };
    for (let pages = 0; pages < 10; pages++) {
      const page = await get(query);
      for (const row of page.data ?? []) {
        const hour = Date.parse(row.starting_at);
        if (Number.isFinite(hour) && (row.cost?.currency ?? 'USD') === 'USD') hours.set(hour, (hours.get(hour) ?? 0) + centsToMicro(row.cost?.amount));
      }
      if (page.data_refreshed_at && (!refreshedAt || page.data_refreshed_at < refreshedAt)) refreshedAt = page.data_refreshed_at;
      if (!page.has_more || !page.next_page) break;
      query.page = page.next_page;
    }
  }
  return { hours, refreshedAt };
}

/** Spend from `from` up to `through` (exclusive), whole hours; the hour `from` falls in counts in full. */
export function spendBetween(spend: ProviderSpend, from: Date, through: Date): number {
  const start = Math.floor(from.getTime() / HOUR_MS) * HOUR_MS;
  let total = 0;
  for (const [hour, micro] of spend.hours) if (hour >= start && hour < through.getTime()) total += micro;
  return total;
}

/** Spend per Bangkok day. */
export function spendByBangkokDay(spend: ProviderSpend): Map<string, number> {
  const days = new Map<string, number>();
  for (const [hour, micro] of spend.hours) {
    const day = new Date(hour + 7 * HOUR_MS).toISOString().slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + micro);
  }
  return days;
}

const cache = new Map<string, { at: number; value: Promise<ProviderSpend> }>();

/** The same read, kept for CACHE_MS in this Worker (the admin page and the 08:00 check ask for it). */
export function cachedProviderSpend(adminKey: string, from: Date, to: Date, now = Date.now(), get?: CostGet): Promise<ProviderSpend> {
  const key = `${Math.floor(from.getTime() / HOUR_MS)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const value = loadProviderSpend(get ?? adminCostGetter(adminKey), from, to);
  cache.set(key, { at: now, value });
  value.catch(() => cache.delete(key));
  if (cache.size > 20) cache.delete(cache.keys().next().value as string);
  return value;
}
export const clearProviderSpendCache = () => cache.clear();

/** Anthropic's own cost report, when the owner set the admin key as the Worker secret ANTHROPIC_ADMIN_KEY. */
export function anthropicSpendReader(env: Record<string, string | undefined> = process.env) {
  const key = env.ANTHROPIC_ADMIN_KEY?.trim();
  return key ? (from: Date, to: Date) => cachedProviderSpend(key, from, to) : null;
}
