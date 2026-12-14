// The QR picture sent in LINE (services/qrPicture.ts) is the app's saved QR picture (frontend promptPayPicture, owner
// 2026-12-14: "ชอบคิวอาแลบนี้มากว่า"): the mark and "ชำระเงินด้วยพร้อมเพย์", the QR filling 600 px, the amount, who it pays,
// a rule and one quiet line. These are its measurements, shared with the script that pre-draws the type in Chrome
// (scripts/render-line-qr-sprites.mts) so the server only copies pixels.

export const QR_LOOK = {
  width: 720,
  pad: 60,
  side: 600,
  qrTop: 132,
  /** Baselines below the QR, as promptPayPicture lays them out. */
  amountGap: 104,
  payeeGap: 56,
  ruleGap: 40,
  noteGap: 56,
  bottom: 56,
  font: '"IBM Plex Sans Thai", "Noto Sans Thai", sans-serif',
  title: { words: 'ชำระเงินด้วยพร้อมเพย์', weight: 600, size: 32, baseline: 80, markTop: 48, markSide: 40, gap: 14 },
  amount: { weight: 700, size: 76, chars: '฿0123456789,.' },
  /** No amount: the client types it. */
  open: { words: 'ลูกค้าใส่ยอดเองตอนสแกน', weight: 700, size: 52 },
  /** The payee and the quiet line: any Thai or Latin text, set from pre-drawn letters. */
  text: { weight: 500, size: 28 },
  colors: {
    ink: [28, 25, 23],
    payee: [87, 83, 78],
    note: [120, 113, 108],
    rule: [238, 233, 227],
    orange: [230, 95, 43],
  },
  /** QR versions whose middle badge is pre-drawn (count = 17 + 4 × version). Every PromptPay payload is version 4–10. */
  versions: [1, 15] as const,
} as const;

/** Thai marks that sit on the letter before them, by where they go. */
export const THAI_ABOVE = 'ัิีึื็ํ๎';
export const THAI_TONES = '่้๊๋์';
export const THAI_BELOW = 'ฺุู';
/** Letters whose tall stroke pushes the marks above them to the left (ป ฝ ฟ ฬ), and whose tail moves marks below down (ฎ ฏ). */
export const THAI_TALL = 'ปฝฟฬ';
export const THAI_TAILED = 'ฎฏ';
export const SARA_AM = 'ำ';

/** Every letter that takes its own space: printable ASCII, Thai letters, vowels and digits, and a few signs. */
export const SPACING_CHARS = (() => {
  let out = '';
  for (let code = 0x20; code <= 0x7e; code += 1) out += String.fromCharCode(code);
  for (let code = 0x0e01; code <= 0x0e5b; code += 1) {
    const ch = String.fromCharCode(code);
    if (!(THAI_ABOVE + THAI_TONES + THAI_BELOW + SARA_AM).includes(ch) && !(code >= 0x0e3b && code <= 0x0e3e) && !(code >= 0x0e5c)) out += ch;
  }
  return out + '·…–—“”‘’';
})();
