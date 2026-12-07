import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { LINE_PART_HEADER, MAX_PARTS, splitLineWebhook } from '../cloudflare/lineSplit.ts';

// Several slips at once (owner, 2026-12-07): one LINE delivery with five pictures becomes five runs, each signed so the
// handler's own check (backend/src/handlers/line-webhook.ts, node crypto HMAC) accepts it.
const SECRET = 'test-channel-secret';
const lineSign = (text: string) => crypto.createHmac('sha256', SECRET).update(text).digest('base64');
const image = (n: number) => ({ type: 'message', webhookEventId: `E${n}`, replyToken: `R${n}`, source: { type: 'user', userId: `U${'a'.repeat(32)}` }, message: { type: 'image', id: `${1000 + n}`, imageSet: { id: 'SET1', index: n, total: 5 } } });
const delivery = (events: unknown[]) => JSON.stringify({ destination: 'Ubot', events });
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

test('five slips in one delivery become five parts, each with one event and a signature the handler accepts', async () => {
  const body = delivery([1, 2, 3, 4, 5].map(image));
  const parts = await splitLineWebhook(bytes(body), lineSign(body), SECRET);
  assert.equal(parts?.length, 5);
  for (const [at, part] of parts!.entries()) {
    assert.equal(part.signature, lineSign(part.body));
    const parsed = JSON.parse(part.body);
    assert.equal(parsed.destination, 'Ubot');
    assert.deepEqual(parsed.events.map((event: { webhookEventId: string }) => event.webhookEventId), [`E${at + 1}`]);
  }
});

test('nothing is split without LINE\'s own signature, or when there is only one event', async () => {
  const body = delivery([1, 2].map(image));
  assert.equal(await splitLineWebhook(bytes(body), lineSign(`${body} `), SECRET), null);
  assert.equal(await splitLineWebhook(bytes(body), null, SECRET), null);
  assert.equal(await splitLineWebhook(bytes(body), lineSign(body), undefined), null);
  const one = delivery([image(1)]);
  assert.equal(await splitLineWebhook(bytes(one), lineSign(one), SECRET), null);
  assert.equal(await splitLineWebhook(bytes('not json'), lineSign('not json'), SECRET), null);
});

test('a very large delivery is cut into at most the parts one request may start', async () => {
  const body = delivery(Array.from({ length: 60 }, (_, at) => image(at + 1)));
  const parts = (await splitLineWebhook(bytes(body), lineSign(body), SECRET))!;
  assert.ok(parts.length <= MAX_PARTS);
  assert.equal(parts.reduce((sum, part) => sum + JSON.parse(part.body).events.length, 0), 60);
});

test('the Worker hands parts to its own binding, never splits a part again, and keeps a local fallback', () => {
  const worker = readFileSync(new URL('../cloudflare/worker.ts', import.meta.url), 'utf8');
  assert.match(worker, /!request\.headers\.has\(LINE_PART_HEADER\)/);
  assert.match(worker, /self\.fetch\(request\.url/);
  assert.match(worker, /await Promise\.resolve\(local\(part\)\)/);
  assert.equal(LINE_PART_HEADER, 'x-krarok-line-part');
  for (const [file, name] of [['wrangler.production.jsonc', 'kraroktunngern'], ['wrangler.staging.jsonc', 'cashsquirrel-staging']]) {
    const config = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(config, new RegExp(`"services": \\[\\{ "binding": "SELF", "service": "${name}" \\}\\]`), file);
    assert.match(config, new RegExp(`"name": "${name}"`), file);
  }
});
