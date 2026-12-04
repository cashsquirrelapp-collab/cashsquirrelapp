// The support LINE account (owner, 2026-12-04: "ติดต่อซัพพอร์ต ... เข้าไปอีกไลน์หนึ่งที่เอาไว้สำหรับติดต่อซัพพอร์ตอย่างเดียว"): its
// basic ID as LINE shows it (Krarok Support, made 2026-12-04). Empty: the menu's tile answers in the chat
// with the แจ้งปัญหา card instead.
export const SUPPORT_LINE_ID = '@077chiaq';

/** The link that opens a chat with the support account in LINE, or null while it is not set. */
export function supportLineUrl(id = SUPPORT_LINE_ID): string | null {
  const clean = id.trim();
  return /^@?[a-z0-9._-]{3,40}$/i.test(clean) ? `https://line.me/R/ti/p/${encodeURIComponent(clean.startsWith('@') ? clean : `@${clean}`)}` : null;
}
