import test from 'node:test';
import assert from 'node:assert/strict';
import { cachedGoogleSpend, clearGoogleSpendCache, GEMINI_SERVICES, googleBillingConfig, googleSpendReader, LATE_ROWS_MS, loadGoogleSpend, signedAssertion, spendSql, type GoogleBillingConfig } from '../backend/src/services/geminiCost.js';
import { blendProviderSpend } from '../backend/src/services/aiCredit.js';
import { loadRealAi } from '../backend/src/handlers/admin-profit-live.js';

// Gemini's real cost from Google's Cloud Billing export in BigQuery (owner, 2026-12-08: "เอา BigQuery เลย ทำรอไว้ก่อน"):
// the owner's read-only service account signs in, the export table is found, one query gives the cost per hour after
// credits in dollars and where the export's rows end. Every key and name here is made up for the test.

const pem = (label: string, bytes: ArrayBuffer) => `-----BEGIN ${label}-----\n${Buffer.from(bytes).toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----\n`;
const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const privatePem = pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', keys.privateKey));
const account = { type: 'service_account', client_email: 'billing-reader@example-project.iam.gserviceaccount.com', private_key: privatePem, project_id: 'example-project' };
const config: GoogleBillingConfig = { account, project: 'example-project', dataset: 'billing_export' };
const fromB64url = (text: string) => Buffer.from(text.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

test('settings: the key and the dataset, or nothing (the page keeps the app’s count)', () => {
  const json = JSON.stringify(account);
  assert.equal(googleBillingConfig({}), null);
  assert.equal(googleBillingConfig({ GCP_BILLING_SA_JSON: json }), null, 'no dataset');
  assert.equal(googleBillingConfig({ GCP_BILLING_SA_JSON: '{not json', GCP_BILLING_DATASET: 'example-project.billing_export' }), null);
  assert.equal(googleBillingConfig({ GCP_BILLING_SA_JSON: JSON.stringify({ client_email: 'x' }), GCP_BILLING_DATASET: 'example-project.billing_export' }), null, 'no private key');
  assert.equal(googleBillingConfig({ GCP_BILLING_SA_JSON: json, GCP_BILLING_DATASET: 'example-project.bad name' }), null);
  assert.deepEqual(googleBillingConfig({ GCP_BILLING_SA_JSON: json, GCP_BILLING_DATASET: 'other-project.billing_export' }), { account, project: 'other-project', dataset: 'billing_export' });
  assert.deepEqual(googleBillingConfig({ GCP_BILLING_SA_JSON: Buffer.from(json).toString('base64'), GCP_BILLING_DATASET: 'billing_export', GCP_BILLING_TABLE: 'example-project.billing_export.gcp_billing_export_v1_0000' }),
    { account, project: 'example-project', dataset: 'billing_export', table: 'gcp_billing_export_v1_0000' }, 'base64 key; the dataset alone is in the key’s project');
  assert.equal(googleBillingConfig({ GCP_BILLING_SA_JSON: json, GCP_BILLING_DATASET: 'example.com:proj-1.billing' })?.project, 'example.com:proj-1');
  assert.equal(googleSpendReader({}), null);
  assert.equal(typeof googleSpendReader({ GCP_BILLING_SA_JSON: json, GCP_BILLING_DATASET: 'example-project.billing_export' }), 'function');
});

test('signing in: an RS256 request for a one-hour token, signed with the service account’s own key', async () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  const jwt = await signedAssertion(account, now);
  const [head, claims, signature] = jwt.split('.');
  assert.deepEqual(JSON.parse(fromB64url(head).toString()), { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(JSON.parse(fromB64url(claims).toString()), { iss: account.client_email, scope: 'https://www.googleapis.com/auth/bigquery', aud: 'https://oauth2.googleapis.com/token', iat: now / 1000, exp: now / 1000 + 3600 });
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey, fromB64url(signature), new TextEncoder().encode(`${head}.${claims}`)));
});

test('the query: Gemini only, cost after credits in dollars per hour, and where the export’s rows end', () => {
  const sql = spendSql('example-project.billing_export.gcp_billing_export_resource_v1_0000');
  assert.match(sql, /service\.description IN UNNEST\(@services\)/);
  assert.match(sql, /UNNEST\(credits\)/);
  assert.match(sql, /currency_conversion_rate/);
  assert.match(sql, /TIMESTAMP_TRUNC\(usage_start_time, HOUR\)/);
  assert.match(sql, /MAX\(usage_end_time\)/);
  assert.match(sql, /`example-project\.billing_export\.gcp_billing_export_resource_v1_0000`/);
  assert.deepEqual(GEMINI_SERVICES, ['Gemini API', 'Generative Language API']);
});

function fakeGoogle() {
  const calls: { url: string; method: string; body?: any }[] = [];
  const hour = (iso: string) => String(Date.parse(iso));
  const fetcher = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    const body = typeof init.body === 'string' ? (url.includes('oauth2') ? Object.fromEntries(new URLSearchParams(init.body)) : JSON.parse(init.body)) : undefined;
    calls.push({ url, method: init.method ?? 'GET', body });
    const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('oauth2.googleapis.com/token')) return json({ access_token: 'test-access-token', expires_in: 3599 });
    assert.equal((init.headers as Record<string, string>).authorization, 'Bearer test-access-token');
    if (url.includes('/tables?')) return json({ tables: [{ tableReference: { tableId: 'notes' } }, { tableReference: { tableId: 'gcp_billing_export_v1_0000' } }, { tableReference: { tableId: 'gcp_billing_export_resource_v1_0000' } }] });
    if (url.endsWith('/projects/example-project/queries')) return json({ jobComplete: false, jobReference: { projectId: 'example-project', jobId: 'job_1', location: 'US' } });
    if (url.includes('/queries/job_1?') && !url.includes('pageToken')) return json({ jobComplete: true, pageToken: 'next', jobReference: { projectId: 'example-project', jobId: 'job_1', location: 'US' },
      rows: [{ f: [{ v: '-1' }, { v: '0' }, { v: hour('2026-12-08T06:00:00Z') }] }, { f: [{ v: hour('2026-12-07T03:00:00Z') }, { v: '0.125' }, { v: null }] }] });
    if (url.includes('pageToken=next')) return json({ jobComplete: true, rows: [{ f: [{ v: hour('2026-12-08T01:00:00Z') }, { v: '0.0105' }, { v: null }] }] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { calls, fetcher };
}

test('reading: signs in once, finds the detailed export table, waits for the query, reads every page; Google’s figures stop 2 hours before its rows end', async () => {
  clearGoogleSpendCache();
  const { calls, fetcher } = fakeGoogle();
  const now = Date.parse('2026-12-08T10:00:00Z');
  const spend = await loadGoogleSpend(config, new Date('2026-12-01T00:30:00Z'), new Date(now), { fetch: fetcher, now });
  assert.deepEqual([...spend.hours], [[Date.parse('2026-12-07T03:00:00Z'), 125_000], [Date.parse('2026-12-08T01:00:00Z'), 10_500]]);
  assert.equal(spend.refreshedAt, new Date(Date.parse('2026-12-08T06:00:00Z') - LATE_ROWS_MS).toISOString());
  const post = calls.find(call => call.method === 'POST' && call.url.endsWith('/queries'))!;
  assert.match(post.body.query, /gcp_billing_export_resource_v1_0000/, 'the detailed table when there');
  assert.equal(post.body.useLegacySql, false);
  const params = Object.fromEntries(post.body.queryParameters.map((item: any) => [item.name, item.parameterValue.value ?? item.parameterValue.arrayValues.map((value: any) => value.value)]));
  assert.deepEqual(params, { from: '2026-12-01T00:00:00.000Z', to: '2026-12-08T10:00:00.000Z', services: GEMINI_SERVICES });
  assert.ok(calls.some(call => call.url.includes('/queries/job_1?') && call.url.includes('location=US')));
  const signIn = calls.find(call => call.url.includes('oauth2'))!;
  assert.equal(signIn.body.grant_type, 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  // A second read in the same Worker: no new sign-in, no new table lookup.
  await loadGoogleSpend(config, new Date('2026-12-01T00:30:00Z'), new Date(now), { fetch: fetcher, now: now + 60_000 });
  assert.equal(calls.filter(call => call.url.includes('oauth2')).length, 1);
  assert.equal(calls.filter(call => call.url.includes('/tables?')).length, 1);
  // The same window within 10 minutes is not asked again at all.
  const before = calls.length;
  const first = await cachedGoogleSpend(config, new Date('2026-12-01T00:30:00Z'), new Date(now), { fetch: fetcher, now });
  await cachedGoogleSpend(config, new Date('2026-12-01T00:30:00Z'), new Date(now), { fetch: fetcher, now: now + 5 * 60_000 });
  assert.equal(calls.filter((_, at) => at >= before && _.method === 'POST').length, 1);
  assert.equal(first.hours.size, 2);
});

test('no rows yet, a refused sign-in, or no export table: nothing taken as Google’s figure', async () => {
  clearGoogleSpendCache();
  const empty = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'test-access-token' }));
    return new Response(JSON.stringify({ jobComplete: true, rows: [{ f: [{ v: '-1' }, { v: '0' }, { v: null }] }] }));
  }) as typeof fetch;
  const spend = await loadGoogleSpend({ ...config, table: 'gcp_billing_export_v1_0000' }, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-08T10:00:00Z'), { fetch: empty });
  assert.deepEqual(spend, { hours: new Map(), refreshedAt: null });
  clearGoogleSpendCache();
  await assert.rejects(loadGoogleSpend(config, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-08T10:00:00Z'), { fetch: (async () => new Response('{}', { status: 400 })) as typeof fetch }), /google_token_400/);
  clearGoogleSpendCache();
  const noTable = (async (input: string | URL) => String(input).includes('oauth2') ? new Response(JSON.stringify({ access_token: 'test-access-token' })) : new Response(JSON.stringify({ tables: [{ tableReference: { tableId: 'notes' } }] }))) as typeof fetch;
  await assert.rejects(loadGoogleSpend(config, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-08T10:00:00Z'), { fetch: noTable }), /billing_export_missing/);
});

test('Google’s figures blend like Anthropic’s, and the profit page compares them with the app’s Gemini count', async () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const provider = { hours: new Map([[Date.parse('2026-12-07T03:00:00Z'), 125_000]]), refreshedAt: '2026-12-08T04:00:00Z' };
  const blended = blendProviderSpend({ provider, now, since: new Date('2026-12-07T00:00:00Z'), gapMicro: 20_000, appSameWindowMicro: 90_000, measuredDays: [] });
  assert.equal(blended.spentSinceMicro, 145_000);
  assert.equal(blended.source.kind, 'provider');
  const db = { rpc: async () => ({ data: [{ provider: 'anthropic', day: '2026-12-01', usd: '10.000000', requests: 5 }, { provider: 'google', day: '2026-12-01', usd: '0.090000', requests: 9 }], error: null }) } as never;
  assert.deepEqual(await loadRealAi(db, '2026-12', now, async () => provider, 'google'),
    { kind: 'provider', through: '2026-12-08T04:00:00.000Z', reportedMicro: 125_000, appMicro: 90_000, differenceMicro: 35_000 });
  assert.deepEqual(await loadRealAi(db, '2026-12', now, null, 'google'), { kind: 'app', reason: 'no_key' });
});
