import { z } from 'zod';
import { HttpError, withGuard } from '../http/guard.js';
import { requireUser } from '../security/session.js';
import { rateLimit } from '../security/rateLimit.js';
import { loadDevices, releaseFromOthers, saveDevices } from '../repositories/push.js';
import { sendPush, vapidKeys } from '../services/webPush.js';
import { isPushEndpoint } from '../../../shared/webPush.js';

// Web notifications for the signed-in account, on every plan (owner, 2026-12-02). GET: the app's public key, which the
// browser needs to subscribe. POST subscribe / unsubscribe one device, or test: send one to it now.

const endpoint = z.string().max(1000).refine(isPushEndpoint, 'endpoint');
const bytes = (length: number) => z.string().max(200).refine(value => /^[A-Za-z0-9_-]+$/.test(value) && Buffer.from(value, 'base64url').length === length, 'key');
const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('subscribe'), subscription: z.object({ endpoint, keys: z.object({ p256dh: bytes(65), auth: bytes(16) }).strict() }).strict() }).strict(),
  z.object({ action: z.literal('unsubscribe'), endpoint }).strict(),
  z.object({ action: z.literal('test'), endpoint }).strict(),
]);

export default withGuard(async (req, res) => {
  if (!['GET', 'POST'].includes(req.method || '')) throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  if (req.method === 'GET') {
    await rateLimit('push-read', user.id, 60, 60);
    res.json({ key: vapidKeys().publicKey.toString('base64url') });
    return;
  }
  const parsed = body.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'ข้อมูลการแจ้งเตือนไม่ถูกต้อง');
  await rateLimit('push-write', user.id, 20, 60);
  const devices = await loadDevices(user.id);
  if (parsed.data.action === 'subscribe') {
    const { endpoint: address, keys } = parsed.data.subscription;
    await releaseFromOthers(user.id, address);
    await saveDevices(user.id, [...devices.filter(device => device.endpoint !== address), { endpoint: address, p256dh: keys.p256dh, auth: keys.auth, at: new Date().toISOString() }]);
    res.json({ ok: true });
    return;
  }
  const address = parsed.data.endpoint;
  if (parsed.data.action === 'unsubscribe') {
    await saveDevices(user.id, devices.filter(device => device.endpoint !== address));
    res.json({ ok: true });
    return;
  }
  // test: only to a device this account itself turned on.
  const device = devices.find(item => item.endpoint === address);
  if (!device) throw new HttpError(404, 'อุปกรณ์นี้ยังไม่ได้เปิดการแจ้งเตือน');
  await rateLimit('push-test', user.id, 5, 600);
  const outcome = await sendPush(device, { title: 'กระรอกตุนเงิน', body: 'เปิดการแจ้งเตือนบนเครื่องนี้เรียบร้อยแล้ว', url: '/dashboard', tag: 'test' });
  if (outcome === 'gone') await saveDevices(user.id, devices.filter(item => item.endpoint !== address));
  if (outcome !== 'sent') throw new HttpError(502, 'ส่งการแจ้งเตือนทดสอบไม่สำเร็จ กรุณาลองเปิดใหม่อีกครั้ง');
  res.json({ ok: true });
}, { csrf: true });
