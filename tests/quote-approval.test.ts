import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuoteToken, readQuoteToken } from '../backend/src/services/quoteLink.js';
import { quoteAcceptSchema, quoteRevision } from '../shared/quoteApproval.js';

const secret = 'x'.repeat(40);
const link = { owner: '11111111-1111-4111-8111-111111111111', document: 'd0000001-0000-4000-8000-000000000001', revision: 'abcd1234abcd1234' };

test('quotation link: reads back what it was made with', () => {
  const token = makeQuoteToken(link, secret, 1_000);
  const read = readQuoteToken(token, secret, 2_000);
  assert.deepEqual({ ...read, expires: undefined }, { ...link, expires: undefined });
  assert.ok(token.length < 300);
});

test('quotation link: a changed character, another key or an old link is refused', () => {
  const token = makeQuoteToken(link, secret, 1_000);
  const flipped = token.slice(0, 10) + (token[10] === 'A' ? 'B' : 'A') + token.slice(11);
  assert.equal(readQuoteToken(flipped, secret, 2_000), null);
  assert.equal(readQuoteToken(token, 'y'.repeat(40), 2_000), null);
  assert.equal(readQuoteToken(token, secret, 1_000 + 61 * 86_400_000), null);
  assert.equal(readQuoteToken(`${token}.x`, secret, 2_000), null);
  assert.equal(readQuoteToken('', secret, 2_000), null);
});

test('quotation revision: any change the client agrees to makes a new one; saved notes do not', () => {
  const base = { documentNo: 'QT-1', createdDate: '2026-11-22', client: { name: 'A', address: '', phone: '', email: '', taxId: '' }, items: [{ id: '1', description: 'งาน', quantity: 1, price: 1000 }], vatRate: 0, whtRate: 0, issuer: { name: 'B', taxId: '', address: '', phone: '', email: '', bankName: '', bankAccount: '', bankAccountName: '' } } as any;
  const first = quoteRevision(base);
  assert.match(first, /^[0-9a-f]{16}$/);
  assert.equal(quoteRevision({ ...base, approvalRequestedAt: 'x' }), first);
  assert.notEqual(quoteRevision({ ...base, items: [{ ...base.items[0], price: 1001 }] }), first);
  assert.notEqual(quoteRevision({ ...base, vatRate: 7 }), first);
  assert.notEqual(quoteRevision({ ...base, client: { ...base.client, name: 'C' } }), first);
});

test('quotation confirmation input: a name, a PNG signature and the tick', () => {
  const ok = { action: 'accept', token: 'a'.repeat(40), name: 'สมชาย', signature: 'data:image/png;base64,AAAA', agree: true };
  assert.equal(quoteAcceptSchema.safeParse(ok).success, true);
  assert.equal(quoteAcceptSchema.safeParse({ ...ok, agree: false }).success, false);
  assert.equal(quoteAcceptSchema.safeParse({ ...ok, name: ' ' }).success, false);
  assert.equal(quoteAcceptSchema.safeParse({ ...ok, signature: 'data:image/svg+xml;base64,AAAA' }).success, false);
});

test('quotation confirmation: the server takes a body as large as the biggest signature it accepts', async () => {
  const { bodyLimit } = await import('../backend/src/http/router.js');
  const { QUOTE_SIGNATURE_MAX } = await import('../shared/quoteApproval.js');
  const body = JSON.stringify({ action: 'accept', token: 'a'.repeat(300), name: 'ก'.repeat(120), signature: `data:image/png;base64,${'A'.repeat(QUOTE_SIGNATURE_MAX - 30)}`, agree: true });
  assert.ok(Buffer.byteLength(body) <= bodyLimit('quote-approval'), 'a full-size signature must fit the route limit');
});

test('short quotation links: twelve letters and digits, a new one each time', async () => {
  const { newQuoteCode, QUOTE_CODE } = await import('../shared/quoteApproval.js');
  const codes = new Set(Array.from({ length: 200 }, () => newQuoteCode()));
  assert.equal(codes.size, 200);
  for (const code of codes) assert.match(code, QUOTE_CODE);
});

test('signer names: a pile of stacked Thai marks is cut back, spaces and hidden characters tidied', async () => {
  const { cleanSignerName, quoteAcceptSchema } = await import('../shared/quoteApproval.js');
  assert.equal(cleanSignerName('ั้ั้ั้สวว'), 'สวว');
  assert.equal(cleanSignerName('ก้ั้ั้ั้ข'), 'ก้ัข');
  assert.equal(cleanSignerName('  นพรัตน์   นาวะบุตร​ '), 'นพรัตน์ นาวะบุตร');
  assert.equal(cleanSignerName('กั้'), 'กั้');
  const parsed = quoteAcceptSchema.parse({ action: 'accept', token: 'AbCdEfGhJk23', name: 'ั้ั้ั้สวว', signature: 'data:image/png;base64,AAAA', agree: true });
  assert.equal(parsed.name, 'สวว');
});

test('link preview of a quotation link: who sent it and which quotation, escaped, never indexed', async () => {
  const { quoteShareHead, withQuoteShareHead } = await import('../shared/seo.js');
  const head = quoteShareHead({ issuer: 'สตูดิโอ <กระรอก>', documentNo: 'QT-2569-001' }, 'https://krarok.com/q/AbCdEfGhJk23');
  assert.match(head, /og:title" content="ใบเสนอราคา QT-2569-001 จาก สตูดิโอ &lt;กระรอก&gt;"/);
  assert.match(head, /noindex/);
  assert.doesNotMatch(head, /฿|บาท/);
  assert.match(withQuoteShareHead('<html><head><title>x</title></head></html>', null, 'https://krarok.com/q/x'), /เอกสารจาก Krarok/);
});

test('link preview picture names the kind of document, and every picture exists', async () => {
  const { quoteShareHead } = await import('../shared/seo.js');
  const { existsSync } = await import('node:fs');
  const at = (documentType?: string) => quoteShareHead({ issuer: 'Pp', documentNo: 'X-1', documentType }, 'https://krarok.com/q/x').match(/og:image" content="([^"]+)"/)?.[1];
  assert.equal(at(), 'https://krarok.com/og/doc-quotation-v2.png');
  for (const type of ['quotation', 'invoice', 'taxInvoice', 'receipt', 'receiptTaxInvoice']) {
    const url = at(type)!;
    assert.match(url, new RegExp(`/og/doc-${type}-v2\\.png$`));
    assert.ok(existsSync(`frontend/public${new URL(url).pathname}`), url);
  }
  assert.equal(at('somethingElse'), 'https://krarok.com/og/krarok-share-v2.png');
  assert.match(quoteShareHead(null, 'https://krarok.com/q/x'), /krarok-share-v2\.png/);
});

// Owner, 2026-12-09: documents เลขา makes carry their client link from the start.
test('document links: the same code while the version stands, a new one when it changes or is about to expire', async () => {
  const { documentLinkRecord, documentLinkIntro, documentLinkUrl, quoteRevision } = await import('../shared/quoteApproval.ts');
  const doc = { id: 'd1', documentType: 'quotation', documentNo: 'QT-2569-1', createdDate: '2026-12-09', issuer: { name: 'ร้าน A' }, client: { name: 'ลูกค้า B' },
    items: [{ id: 'i1', description: 'งาน', quantity: 1, price: 100 }], vatRate: 0, whtRate: 0 } as any;
  const now = new Date('2026-12-09T00:00:00Z');
  const first = documentLinkRecord(doc, now);
  assert.match(first.code, /^[A-Za-z0-9]{12}$/);
  assert.equal(first.revision, quoteRevision(doc));
  assert.equal(Date.parse(first.expires) - now.getTime(), 60 * 86_400_000);
  assert.deepEqual(documentLinkRecord({ ...doc, approvalLink: first }, now), first, 'kept while the version stands');
  assert.notEqual(documentLinkRecord({ ...doc, note: 'ใหม่', approvalLink: first }, now).code, first.code, 'a changed document gets a new link');
  assert.notEqual(documentLinkRecord({ ...doc, approvalLink: first }, new Date(Date.parse(first.expires) - 3600_000)).code, first.code, 'a link about to expire is renewed');
  const url = documentLinkUrl('https://krarok.com/', first.code);
  assert.equal(url, `https://krarok.com/q/${first.code}`);
  // What the user is told before the link (owner: say which link it is, short).
  assert.equal(documentLinkIntro(doc), 'ลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคา QT-2569-1 ส่งลิงก์ด้านล่างให้ลูกค้าได้เลยครับ');
  assert.equal(documentLinkIntro({ documentType: 'invoice', documentNo: 'INV-1' }), 'ลิงก์ให้ลูกค้ากดรับทราบใบแจ้งหนี้ INV-1 ส่งลิงก์ด้านล่างให้ลูกค้าได้เลยครับ');
  assert.equal(documentLinkIntro({ documentType: 'receipt', documentNo: 'REC-1' }), 'ลิงก์ให้ลูกค้าเปิดดูใบเสร็จรับเงิน REC-1 ส่งลิงก์ด้านล่างให้ลูกค้าได้เลยครับ');
  assert.match(documentLinkIntro({ documentType: 'taxInvoice', documentNo: 'TX-1' }), /^ลิงก์ให้ลูกค้าเปิดดูใบกำกับภาษี TX-1 /);
});
