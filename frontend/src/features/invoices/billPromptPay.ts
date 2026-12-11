import qrcode from 'qrcode-generator';
import { promptPayOf, type PromptPayTarget } from '../../../../shared/promptPay';
import type { Invoice } from '../../../../shared/types';
import { calculateDocumentTotals } from './documentMath';

// The parts of the PromptPay QR with no screen in them (tests read them under Node): which bill gets a QR, and the shapes
// the QR is drawn with. promptPayQr.tsx draws them.

const num = (value: number) => Number(value.toFixed(3));
/** A rounded rectangle as an SVG path (every corner the same radius). */
const roundedRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${num(x + r)} ${num(y)}H${num(x + w - r)}A${r} ${r} 0 0 1 ${num(x + w)} ${num(y + r)}V${num(y + h - r)}A${r} ${r} 0 0 1 ${num(x + w - r)} ${num(y + h)}`
  + `H${num(x + r)}A${r} ${r} 0 0 1 ${num(x)} ${num(y + h - r)}V${num(y + r)}A${r} ${r} 0 0 1 ${num(x + r)} ${num(y)}Z`;

/** How the QR is drawn (owner picked "ขาวมินิมอล", 2026-12-11, after "ดูกากไป" on plain squares and dots): ink modules
 * that join their neighbours, with round free corners; rounded finder eyes; and a hole in the middle for the brand mark
 * in an orange tile. Error correction H (30%) keeps it readable under the mark. Units are modules, `margin` is the
 * light border; `dark` is what each module shows (the hole light), for tests that read it back. */
export interface QrDrawing {
  size: number;
  modules: string;
  eyes: string;
  badge: string;
  mark: { x: number; y: number; scale: number };
  dark: boolean[][];
}

export function qrDrawing(text: string, margin = 3): QrDrawing {
  const qr = qrcode(0, 'H');
  qr.addData(text, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const hole = Math.max(5, Math.round(count * 0.17) | 1); // odd, like the count, so it sits on whole modules
  const start = (count - hole) / 2;
  const isEye = (row: number, col: number) => (row < 7 && col < 7) || (row < 7 && col >= count - 7) || (row >= count - 7 && col < 7);
  const inHole = (row: number, col: number) => row >= start && row < start + hole && col >= start && col < start + hole;
  const shown = (row: number, col: number) => row >= 0 && col >= 0 && row < count && col < count && !inHole(row, col) && qr.isDark(row, col);
  const plain = (row: number, col: number) => shown(row, col) && !isEye(row, col);
  let modules = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!plain(row, col)) continue;
      const up = plain(row - 1, col), down = plain(row + 1, col), left = plain(row, col - 1), right = plain(row, col + 1);
      const tl = up || left ? 0 : 0.5, tr = up || right ? 0 : 0.5, br = down || right ? 0 : 0.5, bl = down || left ? 0 : 0.5;
      const x = col + margin, y = row + margin;
      modules += `M${x + tl} ${y}H${x + 1 - tr}${tr ? `A.5 .5 0 0 1 ${x + 1} ${y + tr}` : ''}V${y + 1 - br}${br ? `A.5 .5 0 0 1 ${x + 1 - br} ${y + 1}` : ''}`
        + `H${x + bl}${bl ? `A.5 .5 0 0 1 ${x} ${y + 1 - bl}` : ''}V${y + tl}${tl ? `A.5 .5 0 0 1 ${x + tl} ${y}` : ''}Z`;
    }
  }
  // Each eye: a 7-module ring with soft corners around a rounded 3-module centre (one path, fill-rule evenodd).
  const eyes = [[0, 0], [0, count - 7], [count - 7, 0]].map(([row, col]) => {
    const x = col + margin, y = row + margin;
    return roundedRect(x, y, 7, 7, 2.4) + roundedRect(x + 1, y + 1, 5, 5, 1.5) + roundedRect(x + 2, y + 2, 3, 3, 1);
  }).join('');
  const at = start + margin;
  const badge = roundedRect(at + 0.6, at + 0.6, hole - 1.2, hole - 1.2, num(hole * 0.24));
  const markSide = hole - 3.2;
  const dark = Array.from({ length: count }, (_, row) => Array.from({ length: count }, (_, col) => shown(row, col)));
  return { size: count + margin * 2, modules, eyes, badge, mark: { x: num(at + 1.6), y: num(at + 1.6), scale: num(markSide / 1000) }, dark };
}

/** The QR a document shows: invoices, and quotations since clients often pay straight from one (owner, 2026-12-11:
 * "ปกติก็ส่งใบเสนอราคาให้ลูกค้าก็โอนตามเลย"); never receipts or tax invoices, which record money already paid. Only when
 * the issuer's PromptPay number reads as one and there is something to pay. The amount is what the client transfers: the total after tax withheld. */
export function billPromptPay(invoice: Invoice): { target: PromptPayTarget; amount: number } | null {
  if (invoice.documentType !== 'invoice' && invoice.documentType !== 'quotation') return null;
  const target = promptPayOf(invoice.issuer);
  if (!target) return null;
  const amount = Math.round(calculateDocumentTotals(invoice.items, invoice.vatRate, invoice.whtRate).payable * 100) / 100;
  return amount > 0 ? { target, amount } : null;
}
