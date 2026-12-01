import { createCipheriv, createECDH, createHmac, randomBytes, webcrypto } from 'node:crypto';
import { appOrigin, sessionSecret } from '../config/env.js';
import { isPushEndpoint, type PushDevice, type PushMessage } from '../../../shared/webPush.js';

// Sending a web notification: the browser maker's push service takes an encrypted message (RFC 8291, aes128gcm) signed
// with the app's own key pair (VAPID, RFC 8292). The key pair is derived from the server's session secret, so there is no
// new secret to set; changing that secret asks every device to turn notifications on again.

const b64 = (bytes: Buffer) => bytes.toString('base64url');
const un64 = (text: string) => Buffer.from(text, 'base64url');
const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest();

export function vapidKeys(secret: string = sessionSecret()): { publicKey: Buffer; privateKey: Buffer } {
  let seed = createHmac('sha256', secret).update('web-push:vapid:v1').digest();
  for (;;) {
    try {
      const ecdh = createECDH('prime256v1');
      ecdh.setPrivateKey(seed);
      return { publicKey: ecdh.getPublicKey(), privateKey: seed };
    } catch { seed = createHmac('sha256', secret).update(seed).digest(); } // outside the curve's range: all but impossible
  }
}

// Signed with WebCrypto: the Workers runtime refuses node:crypto's sign() with a key object (checked in workerd, 2026-12-02).
export async function vapidAuthorization(endpoint: string, keys = vapidKeys(), now = Date.now(), subject = appOrigin()): Promise<string> {
  const part = (value: object) => b64(Buffer.from(JSON.stringify(value)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const key = await webcrypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: b64(keys.privateKey), x: b64(keys.publicKey.subarray(1, 33)), y: b64(keys.publicKey.subarray(33, 65)) },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto's signature is already r||s, the form a token carries.
  const signature = Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(unsigned)));
  return `vapid t=${unsigned}.${b64(signature)}, k=${b64(keys.publicKey)}`;
}

/** RFC 8291. `fixed` pins the one-use key and salt for the RFC's published example. */
export function encryptPush(payload: Buffer, p256dh: string, auth: string, fixed?: { privateKey: Buffer; salt: Buffer }): Buffer {
  const receiver = un64(p256dh), authSecret = un64(auth);
  if (receiver.length !== 65 || receiver[0] !== 4 || authSecret.length !== 16) throw new Error('Invalid push keys');
  const sender = createECDH('prime256v1');
  if (fixed) sender.setPrivateKey(fixed.privateKey); else sender.generateKeys();
  const senderPublic = sender.getPublicKey();
  const salt = fixed?.salt ?? randomBytes(16);
  const one = Buffer.from([1]);
  const ikm = hmac(hmac(authSecret, sender.computeSecret(receiver)), Buffer.concat([Buffer.from('WebPush: info\0'), receiver, senderPublic, one]));
  const prk = hmac(salt, ikm);
  const key = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), one])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), one])).subarray(0, 12);
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const sealed = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4); size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([senderPublic.length]), senderPublic, sealed]);
}

export type PushOutcome = 'sent' | 'gone' | 'failed';

export async function sendPush(device: PushDevice, message: PushMessage, send: typeof fetch = fetch): Promise<PushOutcome> {
  if (!isPushEndpoint(device.endpoint)) return 'gone';
  try {
    const body = encryptPush(Buffer.from(JSON.stringify(message)), device.p256dh, device.auth);
    // redirect 'manual': Workers has no 'error', and a push service never redirects.
    const reply = await send(device.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { Authorization: await vapidAuthorization(device.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'normal' },
      body: new Uint8Array(body) });
    if (reply.status === 404 || reply.status === 410) return 'gone';
    return reply.status >= 200 && reply.status < 300 ? 'sent' : 'failed';
  } catch { return 'failed'; }
}
