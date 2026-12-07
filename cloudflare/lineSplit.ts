// Several slips sent at once in LINE (owner, 2026-12-07: "ส่งทีละอันบันทึกได้ แต่ส่ง 3-4-5 อันขึ้นไปบันทึกไม่ได้"). LINE puts
// the pictures into one webhook delivery, and one delivery was one run of this Worker: every picture shared its 50 outside
// calls and its 30 seconds of background time (Workers Free), so from about the third slip on the work was cut off and
// those slips got no answer. One slip, one run: a delivery with more than one event is checked here (LINE's signature on
// the whole body), split, each part signed again with the same channel secret the handler checks, and sent to this same
// Worker through its own service binding (SELF in wrangler.*.jsonc), where each part is a run of its own with its own
// limits. The handler then sees an ordinary one-event delivery with a valid signature. Nothing is split without a valid
// signature, so the binding never signs anything LINE did not send.

/** Events per part. One each; a very large delivery is cut into at most MAX_PARTS parts (a request may start 32 runs). */
export const MAX_PARTS = 24;
export const LINE_PART_HEADER = 'x-krarok-line-part';

export interface LinePart { body: string; signature: string }

const encoder = new TextEncoder();

async function sign(secret: string, data: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
  let text = '';
  for (const byte of mac) text += String.fromCharCode(byte);
  return btoa(text);
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let at = 0; at < a.length; at += 1) diff |= a.charCodeAt(at) ^ b.charCodeAt(at);
  return diff === 0;
}

/** The delivery as parts of its own, each signed; null when it should go through as it came (one event, no secret,
 *  a signature that does not match, a body that is not LINE's JSON). */
export async function splitLineWebhook(body: ArrayBuffer, signature: string | null, secret: string | undefined): Promise<LinePart[] | null> {
  if (!secret || !signature) return null;
  const bytes = new Uint8Array(body);
  if (!sameText(await sign(secret, bytes), signature)) return null;
  let parsed: { events?: unknown };
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
  const events = Array.isArray(parsed?.events) ? parsed.events : [];
  if (events.length < 2) return null;
  const size = Math.ceil(events.length / Math.min(events.length, MAX_PARTS));
  const parts: LinePart[] = [];
  for (let at = 0; at < events.length; at += size) {
    const text = JSON.stringify({ ...parsed, events: events.slice(at, at + size) });
    parts.push({ body: text, signature: await sign(secret, encoder.encode(text)) });
  }
  return parts;
}
