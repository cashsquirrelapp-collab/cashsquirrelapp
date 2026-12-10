// A new document's link for its client, handed back when its card is confirmed (owner, 2026-12-09: "ส่งเป็นลิงก์ให้กับ user
// เลย ... บอกให้เอาลิงก์นี้ส่งให้กับลูกค้า"): krarok.com/q/<code>, the same link the documents page copies. Kept for this
// page's session by card, so the card shows it in the full chat and the small window alike.

export type ClientLink = { url: string; kind: 'sign' | 'acknowledge' | 'view' };

const links = new Map<string, ClientLink>();
export const CLIENT_LINK = /^https?:\/\/[^/\s]+\/q\/[A-Za-z0-9]{12}$/;

/** Keeps what the server sent for this card, only when it is a client link. */
export function rememberClientLink(cardId: string, value: unknown): void {
  const link = value as Partial<ClientLink> | null | undefined;
  if (!link || typeof link.url !== 'string' || !CLIENT_LINK.test(link.url)) return;
  const kind = link.kind === 'sign' || link.kind === 'acknowledge' ? link.kind : 'view';
  links.set(cardId, { url: link.url, kind });
}

export const clientLinkOf = (cardId: string): ClientLink | undefined => links.get(cardId);
