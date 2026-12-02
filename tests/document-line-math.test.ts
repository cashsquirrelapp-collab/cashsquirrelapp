import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDocumentTotals, discountTooBig, lineNet } from '../frontend/src/features/invoices/documentMath.js';
import { amountValue, quantityValue } from '../frontend/src/features/invoices/ItemNumberInput.js';

const item = (quantity: number, price: number, discount = 0) => ({ id: 'x', description: 'a', quantity, price, discount });

test('a discount never adds to the document, and never goes past its own line', () => {
  assert.equal(lineNet(item(2, 1000, 300)), 1700);
  assert.equal(lineNet(item(1, 1000, 5000)), 0);
  assert.equal(discountTooBig(item(1, 1000, 5000)), true);
  assert.equal(discountTooBig(item(1, 1000, 1000)), false);
  const t = calculateDocumentTotals([item(1, 1000, 5000), item(1, 2000)], 7, 3);
  assert.equal(t.subtotal, 2000);
  assert.equal(t.discount, 1000);
  assert.equal(t.payable, 2000 + 140 - 60);
  const more = calculateDocumentTotals([item(1, 1000, 100)], 0, 3);
  assert.ok(more.payable < calculateDocumentTotals([item(1, 1000)], 0, 3).payable);
});

test('empty fields: amounts mean 0, quantity means 1, decimals kept', () => {
  assert.equal(amountValue(''), 0);
  assert.equal(amountValue('-5'), 0);
  assert.equal(amountValue('12.5'), 12.5);
  assert.equal(quantityValue(''), 1);
  assert.equal(quantityValue('0'), 1);
  assert.equal(quantityValue('1.5'), 1.5);
});
