// Pre-draws, in Chrome with the app's own typeface, every part of the LINE QR picture that the server cannot draw
// (services/qrPicture.ts): the title line with the mark, the amount's characters, the no-amount line, the middle badge for
// each QR size, and a set of letters (ASCII and Thai, with the Thai marks in each place they sit) for the payee and the
// quiet line. Writes backend/src/services/qrPictureSprites.ts. Run after changing the look:
//   PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/render-line-qr-sprites.mts
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';

const look = await import('../backend/src/services/qrPictureLook.ts');
const { LOGO_MARK } = await import('../frontend/src/components/brand/logoMark.ts');

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const page = await browser.newPage();
await page.setContent(`<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@500;600;700&display=block" rel="stylesheet"></head>
<body style="font-family:'IBM Plex Sans Thai'">กa</body></html>`);
await page.evaluate(() => document.fonts.ready);
// tsx names arrow functions with a helper that does not exist inside the page.
await page.evaluate('window.__name = (f) => f');

type Sprite = [number, number, number, number, number[]];
const drawn = await page.evaluate(async ({ L, mark, spacing, above, tones, below, tall, tailed, am }) => {
  const font = (weight: number, size: number) => `${weight} ${size}px ${L.font}`;
  for (const [weight, size] of [[L.title.weight, L.title.size], [L.amount.weight, L.amount.size], [L.open.weight, L.open.size], [L.text.weight, L.text.size]]) {
    await document.fonts.load(font(weight, size), 'กขa0฿');
  }
  const W = 240, H = 160, OX = 80, OY = 110;
  const level = (a: number) => Math.round((a * 15) / 255);
  const alpha = (draw: (x: CanvasRenderingContext2D) => void, w = W, h = H) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!; x.fillStyle = '#000'; draw(x);
    const data = x.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i += 1) out[i] = data[i * 4 + 3];
    return out;
  };
  /** The inked box of a coverage map, as [x, y, w, h, levels], x and y from the origin given. */
  const crop = (a: Uint8Array, w: number, h: number, ox: number, oy: number): Sprite => {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (level(a[y * w + x])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (x1 < 0) return [0, 0, 0, 0, []];
    const levels: number[] = [];
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) levels.push(level(a[y * w + x]));
    return [x0 - ox, y0 - oy, x1 - x0 + 1, y1 - y0 + 1, levels];
  };
  const text = (words: string, f: string) => alpha(x => { x.font = f; x.fillText(words, OX, OY); });
  const measure = (words: string, f: string) => { const x = document.createElement('canvas').getContext('2d')!; x.font = f; return x.measureText(words).width; };
  const diff = (withMark: Uint8Array, base: Uint8Array) => withMark.map((v, i) => Math.max(0, v - base[i]));

  // Letters for the payee and the quiet line.
  const tf = font(L.text.weight, L.text.size);
  const letters: Record<string, { adv: number; s: Sprite }> = {};
  for (const ch of spacing) letters[ch] = { adv: measure(ch, tf), s: crop(text(ch, tf), W, H, OX, OY) };
  const marks: Record<string, Sprite> = {};
  const bases = { n: 'ก', a: tall[0] };
  for (const [kind, base] of Object.entries(bases)) {
    const plain = text(base, tf), withI = text(base + 'ิ', tf), withAm = text(base + am, tf);
    for (const m of above) marks[`${m}${kind}`] = crop(diff(text(base + m, tf), plain), W, H, OX, OY);
    for (const t of tones) {
      marks[`${t}${kind}low`] = crop(diff(text(base + t, tf), plain), W, H, OX, OY);
      marks[`${t}${kind}high`] = crop(diff(text(base + 'ิ' + t, tf), withI), W, H, OX, OY);
      marks[`${t}${kind}am`] = crop(diff(text(base + t + am, tf), withAm), W, H, OX, OY);
    }
  }
  for (const [kind, base] of Object.entries({ n: 'ก', d: tailed[0] })) {
    const plain = text(base, tf);
    for (const b of below) marks[`${b}${kind}`] = crop(diff(text(base + b, tf), plain), W, H, OX, OY);
  }
  const saraAm = { adv: measure('ก' + am, tf) - measure('ก', tf), s: crop(diff(text('ก' + am, tf), text('ก', tf)), W, H, OX, OY) };

  // The amount's characters and the no-amount line.
  const af = font(L.amount.weight, L.amount.size);
  const amount: Record<string, { adv: number; s: Sprite }> = {};
  for (const ch of L.amount.chars) amount[ch] = { adv: measure(ch, af), s: crop(text(ch, af), W, H, OX, OY) };
  const of = font(L.open.weight, L.open.size), OW = 760;
  const open = { adv: measure(L.open.words, of), s: crop(alpha(x => { x.font = of; x.fillText(L.open.words, 20, OY); }, OW, H), OW, H, 20, OY) };

  // The title line, placed as promptPayPicture places it: the mark (orange) and the words (ink), centred together.
  const t = L.title, titleFont = font(t.weight, t.size);
  const lineLeft = Math.round((L.width - t.markSide - t.gap - measure(t.words, titleFont)) / 2);
  const titleWords = crop(alpha(x => { x.font = titleFont; x.fillText(t.words, lineLeft + t.markSide + t.gap, t.baseline); }, L.width, 120), L.width, 120, 0, 0);
  const titleMark = crop(alpha(x => { x.translate(lineLeft, t.markTop); x.scale(t.markSide / 1000, t.markSide / 1000); x.fill(new Path2D(mark), 'evenodd'); }, L.width, 120), L.width, 120, 0, 0);

  // The middle badge for each QR size, as billPromptPay.ts qrDrawing makes it, in the QR's own pixels.
  const badges: Record<string, Sprite> = {};
  for (let version = L.versions[0]; version <= L.versions[1]; version += 1) {
    const count = 17 + 4 * version, s = L.side / count;
    const hole = Math.max(5, Math.round(count * 0.17) | 1), start = (count - hole) / 2;
    const c = document.createElement('canvas'); c.width = L.side; c.height = L.side;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, L.side, L.side);
    x.scale(s, s);
    x.fillStyle = 'rgb(230,95,43)'; x.beginPath(); x.roundRect(start + 0.6, start + 0.6, hole - 1.2, hole - 1.2, hole * 0.24); x.fill();
    x.translate(start + 1.6, start + 1.6); const k = (hole - 3.2) / 1000; x.scale(k, k);
    x.fillStyle = '#fff'; x.fill(new Path2D(mark), 'evenodd');
    const data = x.getImageData(0, 0, L.side, L.side).data, cover = new Uint8Array(L.side * L.side);
    for (let i = 0; i < cover.length; i += 1) cover[i] = Math.max(0, Math.min(255, Math.round(((255 - data[i * 4 + 2]) * 255) / (255 - 43))));
    badges[count] = crop(cover, L.side, L.side, 0, 0);
  }
  return { letters, marks, saraAm, amount, open, titleWords, titleMark, badges };
}, { L: look.QR_LOOK, mark: LOGO_MARK, spacing: look.SPACING_CHARS, above: look.THAI_ABOVE, tones: look.THAI_TONES, below: look.THAI_BELOW, tall: look.THAI_TALL, tailed: look.THAI_TAILED, am: look.SARA_AM });
await browser.close();

/** Levels 0–15 run-length coded, two runs to a byte pair: (level << 4 | run - 1), runs of 1–16. */
const pack = ([x, y, w, h, levels]: Sprite) => {
  const bytes: number[] = [];
  for (let i = 0; i < levels.length;) {
    let run = 1;
    while (run < 16 && i + run < levels.length && levels[i + run] === levels[i]) run += 1;
    bytes.push((levels[i] << 4) | (run - 1)); i += run;
  }
  return `[${x}, ${y}, ${w}, ${h}, '${Buffer.from(bytes).toString('base64')}']`;
};
const adv = (n: number) => Math.round(n * 100) / 100;
const key = (text: string) => JSON.stringify(text);
const out = `// Generated by scripts/render-line-qr-sprites.mts: do not edit. Each sprite is [x, y, w, h, levels]: x and y from the
// letter's origin on its baseline (or the picture's / the QR's corner), levels 0 (white) to 15, run-length coded.
export type PackedSprite = [number, number, number, number, string];
export const QR_TITLE: { words: PackedSprite; mark: PackedSprite } = { words: ${pack(drawn.titleWords)}, mark: ${pack(drawn.titleMark)} };
export const QR_OPEN: { adv: number; s: PackedSprite } = { adv: ${adv(drawn.open.adv)}, s: ${pack(drawn.open.s)} };
export const QR_AMOUNT: Record<string, { adv: number; s: PackedSprite }> = {
${Object.entries(drawn.amount).map(([ch, g]) => `  ${key(ch)}: { adv: ${adv(g.adv)}, s: ${pack(g.s)} },`).join('\n')}
};
export const QR_BADGES: Record<number, PackedSprite> = {
${Object.entries(drawn.badges).map(([count, s]) => `  ${count}: ${pack(s)},`).join('\n')}
};
export const QR_LETTERS: Record<string, { adv: number; s: PackedSprite }> = {
${Object.entries(drawn.letters).map(([ch, g]) => `  ${key(ch)}: { adv: ${adv(g.adv)}, s: ${pack(g.s)} },`).join('\n')}
};
/** Thai marks by mark + base (n plain, a tall ป-like, d tailed ฎ-like) + for tones the place: low, high (over an upper vowel), am (before ำ). */
export const QR_MARKS: Record<string, PackedSprite> = {
${Object.entries(drawn.marks).map(([k, s]) => `  ${key(k)}: ${pack(s)},`).join('\n')}
};
export const QR_SARA_AM: { adv: number; s: PackedSprite } = { adv: ${adv(drawn.saraAm.adv)}, s: ${pack(drawn.saraAm.s)} };
`;
await writeFile('backend/src/services/qrPictureSprites.ts', out);
console.log('letters', Object.keys(drawn.letters).length, 'marks', Object.keys(drawn.marks).length, 'badges', Object.keys(drawn.badges).length, 'bytes', out.length,
  'amount max width', [...'฿9,999,999.99'].reduce((sum, ch) => sum + drawn.amount[ch].adv, 0).toFixed(1));
