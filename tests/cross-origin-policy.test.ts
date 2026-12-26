import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const expectedHeader = 'Cross-Origin-Opener-Policy';
const sources = [
  'cloudflare/worker.ts',
  'backend/src/http/securityHeaders.ts',
  'frontend/public/_headers',
  'vercel.json',
];

test('all deployment paths isolate opener contexts with the same-origin policy', () => {
  for (const file of sources) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const hasPolicy = file === 'vercel.json'
      ? (JSON.parse(text) as { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> })
          .headers.some(route => route.headers.some(header => header.key === expectedHeader && header.value === 'same-origin'))
      : /(?:['"]Cross-Origin-Opener-Policy['"]\s*:\s*['"]same-origin['"]|setHeader\(['"]Cross-Origin-Opener-Policy['"],['"]same-origin['"]\)|^\s*Cross-Origin-Opener-Policy:\s*same-origin)/m.test(text);
    assert.equal(hasPolicy, true, `${file} sets COOP to same-origin`);
  }
});

// Owner, 2026-12-26, a screenshot of the LINE account's chat page: the welcome card's picture was an empty box, because a
// browser may not show another site's picture that is same-origin only.
test('only the pictures of the LINE cards may be shown by another site', () => {
  const file = readFileSync(new URL('../frontend/public/_headers', import.meta.url), 'utf8');
  const rules = file.split(/\n(?=\/)/).slice(1).map(rule => ({ path: rule.split('\n')[0], lines: rule.split('\n').slice(1).map(line => line.trim()) }));
  const open = rules.filter(rule => rule.lines.includes('Cross-Origin-Resource-Policy: cross-origin'));
  assert.deepEqual(open.map(rule => rule.path), ['/line/*']);
  assert.ok(open[0].lines.includes('! Cross-Origin-Resource-Policy'), 'taken off first: Cloudflare joins the values of two rules');
  assert.ok(rules.find(rule => rule.path === '/*')!.lines.includes('Cross-Origin-Resource-Policy: same-origin'));
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };
  const policy = vercel.headers.flatMap(route => route.headers.filter(header => header.key === 'Cross-Origin-Resource-Policy').map(header => [route.source, header.value]));
  assert.deepEqual(policy, [['/(.*)', 'same-origin'], ['/line/(.*)', 'cross-origin']]);
});
