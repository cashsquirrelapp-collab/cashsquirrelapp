import { randomUUID } from 'node:crypto';
import {
  activePopups, countPopupEvents, popupDeleteSchema, popupEventKey, popupEventSchema, popupPauseSchema, popupPictureUrl, popupSaveError,
  popupSaveSchema, popupStatus, readPopupBanners, withSavedPopup, POPUP_EVENT_FROM, POPUP_KEEP,
  type AdminPopupBanner, type PopupBanner,
} from '../../../shared/popupBanners.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import type { VercelRequest, VercelResponse } from '../http/types.js';
import { patchPrivate } from '../repositories/accounts.js';
import { claimDelivery } from '../repositories/deliveries.js';
import { systemRole } from '../repositories/roles.js';
import { canViewAdminAnalytics } from '../security/adminAnalyticsAccess.js';
import { clientIp } from '../security/ingress.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { decodeDocumentImage, DOCUMENT_IMAGES_BUCKET, storeDocumentImage } from '../services/lineDocumentImage.js';

// แบนเนอร์/โฆษณา (shared/popupBanners.ts, owner 2026-12-11). Open to every page, signed in or not:
//   GET ?place=app|web     the banners showing now there (kept 30 seconds in memory: every app start and every website
//                          visit asks, the list changes only when the owner saves).
//   GET ?picture=<id>      a banner's picture, from storage, kept by the browser for a year (a new picture has a new address).
//   POST event             a page showed, tapped or closed one: one claim row per device and banner.
//   POST new-year-card     signed in: whether the account has not had the New Year card yet, and from now on it has.
// The owner alone (the same rule as ส่งทาง LINE): GET ?scope=admin with the counts; POST save / pause / delete.

type Db = ReturnType<typeof getSupabaseAdmin>;
type Held = { owner: string; banner: PopupBanner };

let cached: { at: number; list: Held[] } | null = null;
const CACHE_MS = 30_000;
const MISS_REFRESH_MS = 10_000;
let lastMissRefresh = 0;
const pictures = new Map<string, Uint8Array>();
const KEEP_PICTURES = 6;

async function heldBanners(db: Db, fresh = false): Promise<Held[]> {
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.list;
  const roles = await db.from('cashflow_user_roles').select('user_id').eq('role', 'admin');
  if (roles.error) throw roles.error;
  const ids = ((roles.data ?? []) as { user_id: string }[]).map(row => row.user_id);
  let list: Held[] = [];
  if (ids.length) {
    const states = await db.from('cashflow_private_state').select('user_id,banners:data->popupBanners').in('user_id', ids);
    if (states.error) throw states.error;
    list = ((states.data ?? []) as { user_id: string; banners?: unknown }[])
      .flatMap(row => readPopupBanners(row.banners).map(banner => ({ owner: row.user_id, banner })));
  }
  cached = { at: Date.now(), list };
  return list;
}

async function ownBanners(db: Db, userId: string): Promise<PopupBanner[]> {
  const result = await db.from('cashflow_private_state').select('value:data->popupBanners').eq('user_id', userId).maybeSingle();
  if (result.error) throw result.error;
  return readPopupBanners((result.data as { value?: unknown } | null)?.value);
}

const picturePath = (owner: string, id: string) => `${owner}/popup-${id}.jpg`;

async function eventKeys(db: Db): Promise<string[]> {
  const keys: string[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const page = await db.from('cashflow_delivery_claims').select('key').like('key', `${POPUP_EVENT_FROM}%`).order('key').range(from, from + 999);
    if (page.error) throw page.error;
    const rows = (page.data ?? []) as { key: string }[];
    keys.push(...rows.map(row => row.key));
    if (rows.length < 1000) break;
  }
  return keys;
}

async function adminList(db: Db, userId: string): Promise<{ banners: AdminPopupBanner[] }> {
  const [own, keys] = await Promise.all([ownBanners(db, userId), eventKeys(db)]);
  const counts = countPopupEvents(keys);
  const now = new Date();
  return { banners: own.map(banner => ({ ...banner, picture: popupPictureUrl(banner), status: popupStatus(banner, now), stats: counts.get(banner.id) ?? { view: 0, click: 0, close: 0 } })) };
}

async function sendPicture(db: Db, res: VercelResponse, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'ไม่พบรูปนี้');
  let held = (await heldBanners(db)).find(item => item.banner.id === id);
  if (!held && Date.now() - lastMissRefresh >= MISS_REFRESH_MS) {
    lastMissRefresh = Date.now();
    held = (await heldBanners(db, true)).find(item => item.banner.id === id);
  }
  if (!held) throw new HttpError(404, 'ไม่พบรูปนี้');
  const key = `${id}:${held.banner.pictureAt}`;
  let bytes = pictures.get(key);
  if (!bytes) {
    const download = await db.storage.from(DOCUMENT_IMAGES_BUCKET).download(picturePath(held.owner, id));
    if (download.error || !download.data) throw new HttpError(404, 'ไม่พบรูปนี้');
    bytes = new Uint8Array(await download.data.arrayBuffer());
    pictures.set(key, bytes);
    while (pictures.size > KEEP_PICTURES) pictures.delete(pictures.keys().next().value!);
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', String(bytes.length));
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(Buffer.from(bytes));
}

async function requireOwner(req: VercelRequest, res: VercelResponse) {
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  if (!canViewAdminAnalytics(user, await systemRole(user.id))) throw new HttpError(403, 'หน้านี้เข้าถึงได้เฉพาะเจ้าของระบบเท่านั้น');
  return user;
}

export default withGuard(async (req, res) => {
  if (!['GET', 'POST'].includes(req.method || '')) throw new HttpError(405, 'Method not allowed');
  const db = getSupabaseAdmin();

  if (req.method === 'GET') {
    if (typeof req.query.picture === 'string') { await sendPicture(db, res, req.query.picture); return; }
    if (req.query.scope === 'admin') {
      const user = await requireOwner(req, res);
      await rateLimit('popup-admin-read', user.id, 60, 60);
      res.json(await adminList(db, user.id));
      return;
    }
    const place = req.query.place === 'app' ? 'app' : 'web';
    res.json({ popups: activePopups((await heldBanners(db)).map(item => item.banner), place) });
    return;
  }

  const body = (req.body ?? {}) as { action?: unknown };
  if (body.action === 'event') {
    await rateLimit('popup-event-ip', clientIp(req), 15, 60);
    await rateLimit('popup-event-all', 'all', 600, 60);
    const parsed = popupEventSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
    const { id, device, event } = parsed.data;
    // Only a banner that exists is counted; a repeat from the same device is already counted.
    if ((await heldBanners(db)).some(item => item.banner.id === id)) await claimDelivery(popupEventKey(id, device, event));
    res.json({ ok: true });
    return;
  }

  if (body.action === 'new-year-card') {
    const member = await requireUser(req, res);
    if (req.headers['x-account-id'] !== member.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
    await rateLimit('new-year-card', member.id, 20, 3600);
    res.json({ first: await claimDelivery(`newyear-card-2570:${member.id}`) });
    return;
  }

  const user = await requireOwner(req, res);
  await rateLimit('popup-admin', user.id, 120, 3600);
  const own = await ownBanners(db, user.id);
  const now = new Date().toISOString();

  if (body.action === 'save') {
    const parsed = popupSaveSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, popupSaveError(parsed.error.issues));
    const input = parsed.data;
    const before = input.id ? own.find(item => item.id === input.id) : undefined;
    if (input.id && !before) throw new HttpError(404, 'ไม่พบแบนเนอร์นี้แล้ว');
    if (!before && own.length >= POPUP_KEEP) throw new HttpError(400, `มีแบนเนอร์ครบ ${POPUP_KEEP} รายการแล้ว กรุณาลบรายการที่ไม่ใช้ก่อน`);
    if (!before && !input.image) throw new HttpError(400, 'กรุณาเลือกรูปแบนเนอร์');
    const id = before?.id ?? randomUUID();
    let pictureAt = before?.pictureAt ?? now;
    if (input.image) {
      const picture = decodeDocumentImage(input.image);
      if (!picture) throw new HttpError(400, 'รูปต้องเป็นไฟล์ JPEG ขนาดไม่เกิน 1 MB');
      await storeDocumentImage(user.id, `popup-${id}`, picture);
      pictureAt = now;
    }
    const banner: PopupBanner = {
      id, title: input.title, body: input.body, buttonLabel: input.buttonLabel, buttonLink: input.buttonLabel ? input.buttonLink : '',
      place: input.place, startsAt: new Date(input.startsAt).toISOString(), endsAt: new Date(input.endsAt).toISOString(),
      frequency: input.frequency, priority: input.priority, paused: input.paused, width: input.width, height: input.height,
      plans: input.plans, line: input.line, newWithinDays: input.newWithinDays, olderThanDays: input.olderThanDays,
      pictureAt, createdAt: before?.createdAt ?? now, updatedAt: now,
    };
    await patchPrivate(user.id, { popupBanners: withSavedPopup(own, banner) });
    cached = null;
    res.status(before ? 200 : 201).json({ ok: true, id });
    return;
  }

  if (body.action === 'pause') {
    const parsed = popupPauseSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
    const found = own.find(item => item.id === parsed.data.id);
    if (!found) throw new HttpError(404, 'ไม่พบแบนเนอร์นี้แล้ว');
    await patchPrivate(user.id, { popupBanners: withSavedPopup(own, { ...found, paused: parsed.data.paused, updatedAt: now }) });
    cached = null;
    res.json({ ok: true });
    return;
  }

  if (body.action === 'delete') {
    const parsed = popupDeleteSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
    const { id } = parsed.data;
    if (!own.some(item => item.id === id)) throw new HttpError(404, 'ไม่พบแบนเนอร์นี้แล้ว');
    await patchPrivate(user.id, { popupBanners: own.filter(item => item.id !== id) });
    cached = null;
    for (const key of [...pictures.keys()]) if (key.startsWith(`${id}:`)) pictures.delete(key);
    // The picture and the counts go with it; a failure here leaves only unused rows behind.
    const [removed, cleared] = await Promise.all([
      db.storage.from(DOCUMENT_IMAGES_BUCKET).remove([picturePath(user.id, id)]),
      // By prefix (LIKE), not a range ending in ';', which the database's text order does not keep (admin-activity.ts).
      db.from('cashflow_delivery_claims').delete().like('key', `popup:${id.replace(/[\\%_]/g, '\\$&')}:%`),
    ]);
    if (removed.error || cleared.error) console.warn('popup-banners: delete left files or counts behind');
    res.json({ ok: true });
    return;
  }

  throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
}, { csrf: true });
