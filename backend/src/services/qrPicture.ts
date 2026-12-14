import qrcode from 'qrcode-generator';
import { QR_LOOK as L } from './qrPictureLook.js';
import { QR_BADGE, QR_CAPTIONS, QR_GLYPHS } from './qrPictureSprites.js';

// The QR picture เลขา sends in LINE (owner, 2026-12-14: "บอกว่าขอ QR Code ในการชำระ 5,000 บาท มันก็จะขึ้นมาให้กูเลย"): the
// app's "ขาวมินิมอล" QR (ink modules that join with round free corners, rounded eyes, the orange badge with the Krarok mark),
// the amount in Prompt under it and one quiet line. Built as a 16-colour PNG from pre-drawn parts (qrPictureSprites.ts),
// so the server copies pixels and never draws text or paths: a few milliseconds, no browser, nothing paid.

const M = L.module;
const SUB = 4; // samples per pixel side when a shape's edge is measured

/** 0 white, 1–7 ink over white, 8–15 orange over white (1/8 … 8/8). */
const PALETTE = (() => {
  const mix = (color: readonly number[], amount: number) => color.map(channel => Math.round(255 - (255 - channel) * amount));
  return [[255, 255, 255], ...Array.from({ length: 7 }, (_, k) => mix(L.ink, (k + 1) / 7)), ...Array.from({ length: 8 }, (_, k) => mix(L.orange, (k + 1) / 8))];
})();

const fromBase64 = (text: string) => Uint8Array.from(atob(text), ch => ch.charCodeAt(0));

/** Inside a rounded rectangle (x, y, w, h, corner r), in module units. */
const inRound = (px: number, py: number, x: number, y: number, w: number, h: number, r: number) => {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r), cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
};

/** A shape `size` modules square as ink levels per pixel (0–7), measured with SUB×SUB samples a pixel. */
function measure(size: number, inside: (u: number, v: number) => boolean): Uint8Array {
  const side = size * M, levels = new Uint8Array(side * side);
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
    let hits = 0;
    for (let sy = 0; sy < SUB; sy += 1) for (let sx = 0; sx < SUB; sx += 1) if (inside((x + (sx + 0.5) / SUB) / M, (y + (sy + 0.5) / SUB) / M)) hits += 1;
    levels[y * side + x] = Math.round((7 * hits) / (SUB * SUB));
  }
  return levels;
}

let parts: { tiles: Uint8Array[]; eye: Uint8Array; badge: Uint8Array; glyphs: Record<string, { w: number; d: Uint8Array }>; captions: Record<'pay' | 'open', { w: number; d: Uint8Array }> } | null = null;
/** The parts, made once per worker: one module tile for each set of round corners (bits: top-left 1, top-right 2,
 * bottom-right 4, bottom-left 8), the finder eye, and the pre-drawn badge, characters and captions. */
function shapes() {
  if (parts) return parts;
  const tiles = Array.from({ length: 16 }, (_, round) => measure(1, (u, v) => {
    const r = 0.5;
    if (round & 1 && u < r && v < r) return (u - r) ** 2 + (v - r) ** 2 <= r * r;
    if (round & 2 && u > 1 - r && v < r) return (u - 1 + r) ** 2 + (v - r) ** 2 <= r * r;
    if (round & 4 && u > 1 - r && v > 1 - r) return (u - 1 + r) ** 2 + (v - 1 + r) ** 2 <= r * r;
    if (round & 8 && u < r && v > 1 - r) return (u - r) ** 2 + (v - 1 + r) ** 2 <= r * r;
    return true;
  }));
  const eye = measure(7, (u, v) => (inRound(u, v, 0, 0, 7, 7, 2.4) && !inRound(u, v, 1, 1, 5, 5, 1.5)) || inRound(u, v, 2, 2, 3, 3, 1));
  const decode = (sprite: { w: number; d: string }) => ({ w: sprite.w, d: fromBase64(sprite.d) });
  parts = {
    tiles, eye, badge: fromBase64(QR_BADGE.d),
    glyphs: Object.fromEntries(Object.entries(QR_GLYPHS).map(([ch, sprite]) => [ch, decode(sprite)])),
    captions: { pay: decode(QR_CAPTIONS.pay), open: decode(QR_CAPTIONS.open) },
  };
  return parts;
}

/** The amount as the picture writes it: ฿5,000 or ฿5,000.50. */
export function qrAmountText(amount: number): string {
  const cents = Math.round(amount * 100);
  return `฿${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Palette indices of the whole picture, and its size. Exported for tests that read the QR back. */
export function qrPictureIndices(payload: string, amount: number | null): { width: number; height: number; pixels: Uint8Array } {
  const { tiles, eye, badge, glyphs, captions } = shapes();
  const qr = qrcode(L.version as TypeNumber, 'H');
  qr.addData(payload, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  if (count !== L.count) throw new Error('QR size');
  const width = L.width, left = (width - count * M) / 2, below = L.qrTop + count * M + 22;
  const text = amount !== null ? qrAmountText(amount) : '';
  const caption = captions[text ? 'pay' : 'open'];
  const captionTop = below + (text ? L.glyphHeight + 2 : 0);
  const height = captionTop + L.captionHeight + 40;
  const pixels = new Uint8Array(width * height);
  const paint = (source: Uint8Array, sourceWidth: number, x0: number, y0: number, offset = 0) => {
    for (let y = 0; y < source.length / sourceWidth; y += 1) for (let x = 0; x < sourceWidth; x += 1) {
      const level = source[y * sourceWidth + x];
      if (level) pixels[(y0 + y) * width + x0 + x] = level + offset;
    }
  };
  const start = (count - L.hole) / 2;
  const isEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7);
  const inHole = (r: number, c: number) => r >= start && r < start + L.hole && c >= start && c < start + L.hole;
  const plain = (r: number, c: number) => r >= 0 && c >= 0 && r < count && c < count && !isEye(r, c) && !inHole(r, c) && qr.isDark(r, c);
  for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) {
    if (!plain(r, c)) continue;
    const up = plain(r - 1, c), down = plain(r + 1, c), leftOn = plain(r, c - 1), right = plain(r, c + 1);
    const round = (up || leftOn ? 0 : 1) | (up || right ? 0 : 2) | (down || right ? 0 : 4) | (down || leftOn ? 0 : 8);
    paint(tiles[round], M, left + c * M, L.qrTop + r * M);
  }
  for (const [r, c] of [[0, 0], [0, count - 7], [count - 7, 0]]) paint(eye, 7 * M, left + c * M, L.qrTop + r * M);
  paint(badge, QR_BADGE.side, left + start * M, L.qrTop + start * M, 7);
  if (text) {
    const chars = [...text].map(ch => glyphs[ch]).filter(Boolean);
    let x = Math.round((width - chars.reduce((sum, glyph) => sum + glyph.w, 0)) / 2);
    for (const glyph of chars) { paint(glyph.d, glyph.w, x, below); x += glyph.w; }
  }
  paint(caption.d, caption.w, Math.round((width - caption.w) / 2), captionTop);
  return { width, height, pixels };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
const crc32 = (bytes: Uint8Array) => { let c = 0xffffffff; for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function deflate(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** The QR picture as a PNG: the payload (shared/promptPay.ts promptPayPayload) and the amount it asks for, if any. */
export async function qrPicturePng(payload: string, amount: number | null): Promise<Uint8Array> {
  const { width, height, pixels } = qrPictureIndices(payload, amount);
  const rowBytes = Math.ceil(width / 2) + 1, raw = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 2) {
    raw[y * rowBytes + 1 + x / 2] = (pixels[y * width + x] << 4) | (x + 1 < width ? pixels[y * width + x + 1] : 0);
  }
  const header = new Uint8Array(13), view = new DataView(header.buffer);
  view.setUint32(0, width); view.setUint32(4, height);
  header.set([4, 3, 0, 0, 0], 8); // 4-bit, palette
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('PLTE', Uint8Array.from(PALETTE.flat())),
    chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array())];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0; for (const part of parts) { png.set(part, at); at += part.length; }
  return png;
}
