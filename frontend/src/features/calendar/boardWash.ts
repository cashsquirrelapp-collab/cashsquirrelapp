// The ground a dressed board stands on (owner, 2026-12-22: "ปรับให้มันเป็นมูดโทนเดียวกัน"): the cover's own colours, spread out soft and always
// pale (always deep in the dark), so the page, the glass over it and the picture are one tone, and words on it are read
// whatever the picture is. Worked out from the picture itself, so a person's own picture tints the page as the app's covers do.

const COLS = 7, ROWS = 5;
export type Ground = 'light' | 'dark';

/** One pixel of the picture as the ground wears it: its hue kept, its lightness held where the words need it. */
export function washPixel(r: number, g: number, b: number, ground: Ground): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255], high = Math.max(x, y, z), low = Math.min(x, y, z), spread = high - low, light = (high + low) / 2;
  const hue = spread === 0 ? 0 : high === x ? ((y - z) / spread + 6) % 6 : high === y ? (z - x) / spread + 2 : (x - y) / spread + 4;
  const strength = spread === 0 ? 0 : spread / (1 - Math.abs(2 * light - 1));
  const [s, l] = ground === 'light' ? [Math.min(0.72, strength * 1.15), 0.865 + 0.09 * light] : [Math.min(0.42, strength * 0.8), 0.07 + 0.09 * light];
  const reach = s * Math.min(l, 1 - l);
  const part = (n: number) => { const k = (n + hue * 2) % 12; return Math.round((l - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255); };
  return [part(0), part(8), part(4)];
}

const canvas = (width: number, height: number) => { const made = document.createElement('canvas'); made.width = width; made.height = height; return made; };
const made = new Map<string, Promise<Record<Ground, string> | null>>();

/** A picture's two grounds as CSS pictures; null when it cannot be read, and the page keeps its own colour. */
export function boardWash(src: string): Promise<Record<Ground, string> | null> {
  const known = made.get(src);
  if (known) return known;
  const work = new Promise<Record<Ground, string> | null>(done => {
    const picture = new Image();
    picture.decoding = 'async';
    picture.onerror = () => done(null);
    picture.onload = () => {
      try {
        const few = canvas(COLS, ROWS), pen = few.getContext('2d', { willReadFrequently: true })!;
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(picture, 0, 0, COLS, ROWS);
        const seen = pen.getImageData(0, 0, COLS, ROWS).data;
        const ground = (kind: Ground) => {
          const shown = pen.createImageData(COLS, ROWS);
          for (let at = 0; at < seen.length; at += 4) { shown.data.set(washPixel(seen[at], seen[at + 1], seen[at + 2], kind), at); shown.data[at + 3] = 255; }
          pen.putImageData(shown, 0, 0);
          const soft = canvas(COLS * 24, ROWS * 24), wide = soft.getContext('2d')!;
          wide.imageSmoothingQuality = 'high';
          wide.drawImage(few, 0, 0, soft.width, soft.height);
          return `url("${soft.toDataURL('image/png')}")`;
        };
        done({ light: ground('light'), dark: ground('dark') });
      } catch { done(null); }
    };
    picture.src = src;
  });
  made.set(src, work);
  return work;
}
