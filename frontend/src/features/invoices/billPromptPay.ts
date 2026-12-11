import qrcode from 'qrcode-generator';
import { promptPayOf, type PromptPayTarget } from '../../../../shared/promptPay';
import type { Invoice } from '../../../../shared/types';
import { calculateDocumentTotals } from './documentMath';

// The parts of the PromptPay QR with no screen in them (tests read them under Node): which bill gets a QR, and the QR's
// squares. promptPayQr.tsx draws them.

/** The QR's dark squares as one SVG path, with a quiet border of `margin` squares around it. */
export function qrSquares(text: string, margin = 2): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) if (qr.isDark(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`;
  }
  return { size: count + margin * 2, path };
}

/** The QR a document shows: invoices only (a bill waiting to be paid), when the issuer's PromptPay number reads as one
 * and there is something to pay. The amount is what the client transfers: the total after tax withheld. */
export function billPromptPay(invoice: Invoice): { target: PromptPayTarget; amount: number } | null {
  if (invoice.documentType !== 'invoice') return null;
  const target = promptPayOf(invoice.issuer);
  if (!target) return null;
  const amount = Math.round(calculateDocumentTotals(invoice.items, invoice.vatRate, invoice.whtRate).payable * 100) / 100;
  return amount > 0 ? { target, amount } : null;
}
