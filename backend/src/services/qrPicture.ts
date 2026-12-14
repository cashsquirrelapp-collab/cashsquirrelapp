import { deflateSync } from 'node:zlib';
import qrcode from 'qrcode-generator';
import { QR_LOOK as L, SARA_AM, THAI_ABOVE, THAI_BELOW, THAI_TAILED, THAI_TALL, THAI_TONES } from './qrPictureLook.js';
import { QR_AMOUNT, QR_BADGES, QR_LETTERS, QR_MARKS, QR_OPEN, QR_SARA_AM, QR_TITLE, type PackedSprite } from './qrPictureSprites.js';

// The QR picture เลขา sends in LINE: the same picture the app saves from a bill (frontend promptPayPicture; owner,
// 2026-12-14: "ชอบคิวอาแลบนี้มากว่า"): the mark and "ชำระเงินด้วยพร้อมเพย์", the QR with modules that join and round their
// free corners, rounded eyes and the orange badge, the amount, who it pays, a rule and one quiet line. The QR is measured
// per pixel here; every letter, the title and the badge were drawn in Chrome beforehand (qrPictureSprites.ts), so the
// server copies pixels and never needs a font: a few milliseconds, no browser, nothing paid.

/** Each colour as 16 steps from white: index = colour × 16 + level, 0 white. */
const RAMPS = [L.colors.ink, L.colors.payee, L.colors.note, L.colors.rule, L.colors.orange];
const INK = 0, PAYEE = 1, NOTE = 2, RULE = 3, ORANGE = 4;
const PALETTE = RAMPS.flatMap(color => Array.from({ length: 16 }, (_, level) => color.map(channel => Math.round(255 - ((255 - channel) * level) / 15))));

interface Sprite { x: number; y: number; w: number; h: number; d: Uint8Array }
const unpacked = new Map<PackedSprite, Sprite>();
function sprite(packed: PackedSprite): Sprite {
  const known = unpacked.get(packed);
  if (known) return known;
  const [x, y, w, h, data] = packed;
  const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0)), d = new Uint8Array(w * h);
  let at = 0;
  for (const byte of bytes) { d.fill(byte >> 4, at, at + (byte & 15) + 1); at += (byte & 15) + 1; }
  const made = { x, y, w, h, d };
  unpacked.set(packed, made);
  return made;
}

/** The amount as the reply text writes it: ฿5,000 or ฿5,000.50. */
export function qrAmountText(amount: number): string {
  const cents = Math.round(amount * 100);
  return `฿${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
/** The amount as the picture writes it, like the app's: ฿5,000.00. */
const pictureAmount = (amount: number) => `฿${(Math.round(amount * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Placed { s: PackedSprite; x: number }
/** Thai and Latin set from the pre-drawn letters: each mark on the letter before it, a tone raised over an upper vowel or
 * before ำ, marks moved for tall (ป) and tailed (ฎ) letters. Characters without a letter are left out. */
export function setLine(words: string): { placed: Placed[]; width: number } {
  const chars = [...words.normalize('NFC')];
  const placed: Placed[] = [];
  let pen = 0, base: { x: number; ch: string } | null = null, upper = false;
  chars.forEach((ch, index) => {
    const letter = QR_LETTERS[ch];
    if (letter) { placed.push({ s: letter.s, x: pen }); base = { x: pen, ch }; pen += letter.adv; upper = false; return; }
    if (!base) return;
    const on = base as { x: number; ch: string };
    const kind = THAI_TALL.includes(on.ch) ? 'a' : 'n';
    if (ch === SARA_AM) { placed.push({ s: QR_SARA_AM.s, x: on.x }); pen += QR_SARA_AM.adv; return; }
    let mark: PackedSprite | undefined;
    if (THAI_ABOVE.includes(ch)) { mark = QR_MARKS[`${ch}${kind}`]; upper = true; }
    else if (THAI_TONES.includes(ch)) mark = QR_MARKS[`${ch}${kind}${chars[index + 1] === SARA_AM ? 'am' : upper ? 'high' : 'low'}`];
    else if (THAI_BELOW.includes(ch)) mark = QR_MARKS[`${ch}${THAI_TAILED.includes(on.ch) ? 'd' : 'n'}`];
    if (mark) placed.push({ s: mark, x: on.x });
  });
  return { placed, width: pen };
}

/** A line no wider than the QR: the name part shortened with … when it is too long (the part after it is kept whole). */
function fitLine(words: string, kept = ''): { placed: Placed[]; width: number } {
  let line = setLine(words + kept);
  if (line.width <= L.side) return line;
  const chars = [...words];
  while (chars.length > 1) {
    chars.pop();
    while (chars.length > 1 && !QR_LETTERS[chars[chars.length - 1]] && chars[chars.length - 1] !== SARA_AM) chars.pop(); // no mark left on its own
    line = setLine(`${chars.join('').trimEnd()}…${kept}`);
    if (line.width <= L.side) return line;
  }
  return line;
}

export interface QrPictureWords {
  /** Who it pays: the account name and the masked number ("นพรัตน์ นาวะบุตร · 064-xxx-1046"); the name is shortened first. */
  payee: { name: string; number: string };
  /** The quiet line under the rule (the job or the document), if any. */
  note?: string;
}

/** Palette indices of the whole picture, and its size. Exported for tests that read the QR back. */
export function qrPictureIndices(payload: string, amount: number | null, words: QrPictureWords): { width: number; height: number; pixels: Uint8Array } {
  const qr = qrcode(0, 'H');
  qr.addData(payload, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const badge = QR_BADGES[count];
  if (!badge) throw new Error('QR size');
  const width = L.width, side = L.side, s = side / count;
  const amountY = L.qrTop + side + L.amountGap, payeeY = amountY + L.payeeGap, ruleY = payeeY + L.ruleGap, noteY = ruleY + L.noteGap;
  const note = words.note?.trim();
  const height = note ? noteY + L.bottom : payeeY + 52;
  const pixels = new Uint8Array(width * height);
  const put = (index: number, ramp: number, level: number) => { if (level > (pixels[index] & 15)) pixels[index] = ramp * 16 + level; };
  const paint = (packed: PackedSprite, x0: number, y0: number, ramp: number) => {
    const { x, y, w, h, d } = sprite(packed);
    const left = Math.round(x0) + x, top = Math.round(y0) + y;
    for (let row = 0; row < h; row += 1) {
      const py = top + row;
      if (py < 0 || py >= height) continue;
      for (let col = 0; col < w; col += 1) {
        const level = d[row * w + col], px = left + col;
        if (level && px >= 0 && px < width) put(py * width + px, ramp, level);
      }
    }
  };

  // The title line.
  paint(QR_TITLE.words, 0, 0, INK);
  paint(QR_TITLE.mark, 0, 0, ORANGE);

  // The modules: each pixel adds the share of every dark module it covers, a free corner cut to a quarter circle.
  const hole = Math.max(5, Math.round(count * 0.17) | 1), start = (count - hole) / 2;
  const isEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7);
  const inHole = (r: number, c: number) => r >= start && r < start + hole && c >= start && c < start + hole;
  const plain = new Uint8Array(count * count), round = new Uint8Array(count * count);
  const on = (r: number, c: number) => r >= 0 && c >= 0 && r < count && c < count && plain[r * count + c] === 1;
  for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) plain[r * count + c] = !isEye(r, c) && !inHole(r, c) && qr.isDark(r, c) ? 1 : 0;
  for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) {
    if (!plain[r * count + c]) continue;
    const up = on(r - 1, c), down = on(r + 1, c), left = on(r, c - 1), right = on(r, c + 1);
    round[r * count + c] = (up || left ? 0 : 1) | (up || right ? 0 : 2) | (down || right ? 0 : 4) | (down || left ? 0 : 8);
  }
  // Per pixel column (the rows are the same): the one or two modules it falls on, the share of the first, its centre.
  const first = new Int32Array(side), last = new Int32Array(side), share = new Float64Array(side), centre = new Float64Array(side);
  for (let p = 0; p < side; p += 1) {
    const a = p / s, b = (p + 1) / s;
    first[p] = Math.min(count - 1, Math.floor(a)); last[p] = Math.min(count - 1, Math.floor(b - 1e-9));
    share[p] = last[p] > first[p] ? (first[p] + 1 - a) * s : 1; centre[p] = (p + 0.5) / s;
  }
  const half = 0.5 * s + 0.5;
  /** How much of a dark module's square is kept at this pixel centre: all of it, or less inside a free round corner. */
  const kept = (r: number, c: number, u: number, v: number) => {
    const corners = round[r * count + c];
    if (!corners) return 1;
    const du = u - c - 0.5, dv = v - r - 0.5;
    if (!(corners & (du < 0 ? (dv < 0 ? 1 : 8) : (dv < 0 ? 2 : 4)))) return 1;
    const k = half - Math.sqrt(du * du + dv * dv) * s;
    return k <= 0 ? 0 : k >= 1 ? 1 : k;
  };
  for (let py = 0; py < side; py += 1) {
    const r0 = first[py], r1 = last[py], fy0 = share[py], v = centre[py], base = (L.qrTop + py) * width + L.pad;
    for (let px = 0; px < side; px += 1) {
      const c0 = first[px], c1 = last[px], u = centre[px];
      let cover: number;
      if (r0 === r1 && c0 === c1) {
        // Inside one module: most pixels.
        if (!plain[r0 * count + c0]) continue;
        cover = kept(r0, c0, u, v);
      } else {
        const fx0 = share[px];
        cover = 0;
        if (plain[r0 * count + c0]) cover += fx0 * fy0 * kept(r0, c0, u, v);
        if (c1 !== c0 && plain[r0 * count + c1]) cover += (1 - fx0) * fy0 * kept(r0, c1, u, v);
        if (r1 !== r0) {
          if (plain[r1 * count + c0]) cover += fx0 * (1 - fy0) * kept(r1, c0, u, v);
          if (c1 !== c0 && plain[r1 * count + c1]) cover += (1 - fx0) * (1 - fy0) * kept(r1, c1, u, v);
        }
        if (cover <= 0) continue;
      }
      const level = Math.round((cover > 1 ? 1 : cover) * 15);
      if (level) pixels[base + px] = level; // INK is colour 0, and nothing is under the modules yet
    }
  }
  // The eyes: a 7-module ring with soft corners around a rounded 3-module centre.
  const box = (u: number, v: number, x: number, y: number, w: number, r: number) => {
    const qx = Math.abs(u - x - w / 2) - w / 2 + r, qy = Math.abs(v - y - w / 2) - w / 2 + r;
    const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, d = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
    return Math.max(0, Math.min(1, 0.5 - d * s));
  };
  for (const [r0, c0] of [[0, 0], [0, count - 7], [count - 7, 0]]) {
    for (let py = Math.floor(r0 * s); py < Math.min(side, Math.ceil((r0 + 7) * s)); py += 1) {
      for (let px = Math.floor(c0 * s); px < Math.min(side, Math.ceil((c0 + 7) * s)); px += 1) {
        const u = (px + 0.5) / s, v = (py + 0.5) / s;
        const cover = box(u, v, c0, r0, 7, 2.4) - box(u, v, c0 + 1, r0 + 1, 5, 1.5) + box(u, v, c0 + 2, r0 + 2, 3, 1);
        if (cover > 0) put((L.qrTop + py) * width + L.pad + px, INK, Math.round(Math.min(1, cover) * 15));
      }
    }
  }
  paint(badge, L.pad, L.qrTop, ORANGE);

  // The amount, or the line saying the client types it.
  if (amount !== null) {
    const chars = [...pictureAmount(amount)].map(ch => QR_AMOUNT[ch]).filter(Boolean);
    let x = Math.round((width - chars.reduce((sum, glyph) => sum + glyph.adv, 0)) / 2);
    for (const glyph of chars) { paint(glyph.s, x, amountY, INK); x += glyph.adv; }
  } else paint(QR_OPEN.s, Math.round((width - QR_OPEN.adv) / 2), amountY - 10, INK);

  const line = (set: { placed: Placed[]; width: number }, y: number, ramp: number) => {
    const left = Math.round((width - set.width) / 2);
    for (const item of set.placed) paint(item.s, left + item.x, y, ramp);
  };
  const name = words.payee.name.trim();
  line(name ? fitLine(name, ` · ${words.payee.number}`) : fitLine(words.payee.number), payeeY, PAYEE);
  if (note) {
    for (let x = L.pad; x < L.pad + side; x += 1) { put(ruleY * width + x, RULE, 15); put((ruleY + 1) * width + x, RULE, 15); }
    line(fitLine(note), noteY, NOTE);
  }
  return { width, height, pixels };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
const crc32 = (bytes: Uint8Array) => { let c = 0xffffffff; for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** zlib at its fastest level (nodejs_compat on Workers): about a fifth of the CPU of CompressionStream's default level, for a
 * picture still well under 100 KB (Workers Free allows 10 ms of CPU a request). */
async function deflate(raw: Uint8Array): Promise<Uint8Array> {
  try { return new Uint8Array(deflateSync(raw, { level: 1 })); } catch {
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** The QR picture as a PNG (8-bit palette): the payload (shared/promptPay.ts promptPayPayload), the amount it asks for if
 * any, and who it pays. */
export async function qrPicturePng(payload: string, amount: number | null, words: QrPictureWords): Promise<Uint8Array> {
  const { width, height, pixels } = qrPictureIndices(payload, amount, words);
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y += 1) raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const header = new Uint8Array(13), view = new DataView(header.buffer);
  view.setUint32(0, width); view.setUint32(4, height);
  header.set([8, 3, 0, 0, 0], 8); // 8-bit, palette
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('PLTE', Uint8Array.from(PALETTE.flat())),
    chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array())];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0; for (const part of parts) { png.set(part, at); at += part.length; }
  return png;
}
