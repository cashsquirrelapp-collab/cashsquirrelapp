// The fixed geometry of the QR picture sent in LINE (services/qrPicture.ts), shared with the script that pre-draws its
// badge, digits and caption in the CI typeface (scripts/render-line-qr-sprites.mts). The QR is always version 10 at error
// correction H (57 modules, up to 119 bytes: every PromptPay or bank-account payload with an amount fits), so every part
// sits in the same place and the picture is the app's "ขาวมินิมอล" QR (owner, 2026-12-11) without drawing paths at run time.

export const QR_LOOK = {
  version: 10,
  count: 57,
  module: 8,
  /** The light square in the middle for the brand badge, in modules (odd, like the count; as billPromptPay.ts makes it). */
  hole: 11,
  width: 600,
  qrTop: 64,
  /** Under the QR: the amount (Prompt 600) and a quiet line (Prompt 400). */
  glyphHeight: 64,
  glyphBaseline: 50,
  glyphFont: 46,
  captionHeight: 34,
  captionBaseline: 24,
  captionFont: 20,
  ink: [28, 25, 23] as const,
  orange: [230, 95, 43] as const,
  /** The amount's characters, drawn one by one. */
  glyphs: '0123456789,.฿',
  captions: { pay: 'สแกนจ่ายด้วยแอปธนาคาร', open: 'สแกนแล้วใส่ยอดเงินในแอปธนาคาร' },
} as const;
