import assert from 'node:assert/strict';
import { after, test } from 'node:test';

// Owner, 2026-12-13: "บันทึกรายรับ 5000 บาท" in LINE got no answer: the run hit Workers Free's 50 outside calls ("Too many
// subrequests", 49 counted, 8 of them the Google Sheet). The sheet write now runs as a run of its own through SELF.
const saved = { CRON_SECRET: process.env.CRON_SECRET, APP_URL: process.env.APP_URL };
after(() => {
  for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  delete (globalThis as { __krarokSelf?: unknown }).__krarokSelf;
});

test('the sheet write after a save goes to a run of its own and returns what the card shows', async () => {
  process.env.CRON_SECRET = 'x'.repeat(40);
  process.env.APP_URL = 'https://krarok.example/';
  const sent: { url: string; init: RequestInit }[] = [];
  (globalThis as { __krarokSelf?: unknown }).__krarokSelf = { async fetch(url: string, init: RequestInit) {
    sent.push({ url, init });
    return new Response(JSON.stringify({ result: { status: 'written', file: 'บัญชี', url: 'https://sheet' } }), { status: 200 });
  } };
  const { writeRecordToSheet, SHEET_WRITE_PATH } = await import('../backend/src/services/sheetWrite');
  const result = await writeRecordToSheet('11111111-1111-4111-8111-111111111111', 'p_1', 'job', { id: 'j1', name: 'รายรับ', value: 5000 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, `https://krarok.example${SHEET_WRITE_PATH}`);
  assert.equal((sent[0].init.headers as Record<string, string>).authorization, `Bearer ${'x'.repeat(40)}`);
  assert.deepEqual(JSON.parse(String(sent[0].init.body)), { userId: '11111111-1111-4111-8111-111111111111', proposalId: 'p_1', kind: 'job', record: { id: 'j1', name: 'รายรับ', value: 5000 } });
  assert.deepEqual(result, { status: 'written', file: 'บัญชี', url: 'https://sheet' });

  // The other run failing is a failed write on the card, never a crash of the save.
  (globalThis as { __krarokSelf?: unknown }).__krarokSelf = { async fetch() { return new Response('no', { status: 500 }); } };
  assert.equal((await writeRecordToSheet('11111111-1111-4111-8111-111111111111', 'p_2', 'job', {}))?.status, 'failed');
});

test('the sheet-write route answers only this Worker (the cron secret) and a well-formed body', async () => {
  process.env.CRON_SECRET = 'y'.repeat(40);
  const handler = (await import('../backend/src/handlers/sheet-write')).default;
  const call = async (headers: Record<string, string>, body: unknown, method = 'POST') => {
    let status = 200; let payload: unknown;
    const res = { status(code: number) { status = code; return res; }, json(value: unknown) { payload = value; return res; }, setHeader() { return res; }, end() { return res; }, send(value: unknown) { payload = value; return res; } };
    await handler({ method, headers, body, query: {} } as never, res as never);
    return { status, payload };
  };
  assert.equal((await call({}, {})).status, 401);
  assert.equal((await call({ authorization: 'Bearer wrong' }, {})).status, 401);
  assert.equal((await call({ authorization: `Bearer ${'y'.repeat(40)}` }, { userId: 'nope' })).status, 400);
  assert.equal((await call({ authorization: `Bearer ${'y'.repeat(40)}` }, {}, 'GET')).status, 405);
});
