import test from 'node:test';
import assert from 'node:assert/strict';
import { documentPictureMessage, renderDocumentPicture } from '../backend/src/services/lineDocumentPicture.js';

// Every document made in LINE comes back as its picture (owner, 2026-12-08). The browser part runs only on Cloudflare;
// here the drawing, storage and lookup are replaced, so nothing leaves the test.
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const record = { id: 'doc-1', documentType: 'quotation', documentNo: 'QT-2569-1' };

test('a document made in LINE becomes an image message with the stored link', async () => {
  const stored: string[] = [];
  const message = await documentPictureMessage(owner, 'doc-1', record, {
    render: async input => { assert.equal(input.documentNo, 'QT-2569-1'); return jpeg; },
    store: async (userId, documentId) => { stored.push(`${userId}/${documentId}`); return 'https://files.example.test/doc-1.jpg'; },
  });
  assert.deepEqual(message, { type: 'image', originalContentUrl: 'https://files.example.test/doc-1.jpg', previewImageUrl: 'https://files.example.test/doc-1.jpg' });
  assert.deepEqual(stored, [`${owner}/doc-1`]);
});

test('the saved document is looked up when only its id is known, and only the account\'s own', async () => {
  const asked: string[] = [];
  const message = await documentPictureMessage(owner, 'doc-2', undefined, {
    load: async (userId, documentId) => { asked.push(`${userId}/${documentId}`); return null; },
    render: async () => { throw new Error('must not draw a document that is not found'); },
  });
  assert.equal(message, null);
  assert.deepEqual(asked, [`${owner}/doc-2`]);
});

test('a failed drawing or upload leaves only the picture out, never the reply', async () => {
  assert.equal(await documentPictureMessage(owner, 'doc-1', record, { render: async () => { throw new Error('browser busy'); } }), null);
  assert.equal(await documentPictureMessage(owner, 'doc-1', record, { render: async () => null }), null);
  assert.equal(await documentPictureMessage(owner, 'doc-1', record, { render: async () => jpeg, store: async () => { throw new Error('storage down'); } }), null);
});

test('without Cloudflare\'s browser (local runs) nothing is drawn', async () => {
  delete (globalThis as { __krarokBrowser?: unknown }).__krarokBrowser;
  assert.equal(await renderDocumentPicture(record), null);
});
