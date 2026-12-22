import { isPhaseOneFeatureAvailable } from '../../../shared/featureAvailability.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { appOrigin } from '../config/env.js';
import { lineSignupOn } from './lineFirst.js';
import { isOwnerUserId } from '../repositories/roles.js';
import { supportLineUrl } from '../../../shared/support.js';

// The menu under the LINE chat (owner, 2026-10-24: "ปุ่มแนบเอกสารใน Line ให้เห็นแค่ของบัญชีแอดมิน นอกนั้นไม่สามารถ
// เห็นได้"). Everyone gets the 5-tile menu without แนบเอกสาร as LINE's default. A LINE chat linked to a system admin
// gets the 6-tile menu attached to it, because แนบเอกสาร opens the document vault, which only admins have on the
// website. Once the vault opens to everyone (shared/featureAvailability.ts), the 6-tile menu becomes the default.
// It did on 2026-10-31. Owner, 2026-11-03: the tiles in CI colours (the LINE card's rust-to-orange band) and แนบเอกสาร
// opens คลังเอกสาร in the app. Only the colours of the pictures changed (scripts/line-menu/recolor.py); letters, icons
// and the squirrel are the ones in use since 2026-10-24.
//
// The server publishes both menus itself, once per version and launch state: a claim through
// cashflow_claim_webhook keeps two Workers from publishing at the same time, and later runs find the menus again
// by name. It runs on the first LINE message after a release and every day at 09:00 Bangkok.

// 2026-11-12r: back to the 2026-11-03 pictures (the original squirrel) after a day with โมจิ; a new name, because the
// 2026-11-03 menus still exist in LINE and a finished version is never made the default again.
// 2026-11-14m (owner: "ทำข้อ 2 เมนู LINE ต่อเลย", LINE as the main way in, work done in the chat): บันทึก · รอรับเงิน ·
// สรุปเดือนนี้ · ส่งสลิป · ออกเอกสาร · เปิดแอป. The 2026-11-03 picture with only three tiles' words and one icon changed
// (scripts/line-menu/render-members.mjs); บันทึก, ส่งสลิป and ออกเอกสาร answer in the chat (lineFeatureShortcuts.ts).
// กำลังดำเนินงาน and แนบเอกสาร left the menu: typing them still works, and a picture sent in the chat is kept as before.
// Every linked chat gets the same six tiles; the admin menu keeps its own name so the publishing stays as it is.
// 2026-12-04s (owner: "ปุ่มเมนูมีแบบช่องติดต่อซัพพอร์ตด้วย ... ปุ่มแพ็กเกจเวลากดให้ขึ้นเข้ามาในแชทไลน์เลย"): สรุปเดือนนี้'s tile split,
// ติดต่อซัพพอร์ต under it (scripts/line-menu/2026-12-04); ดูแพ็กเกจ sends a message, answered in the chat with the plan cards
// whose buttons open the website. Then, same day ("เอาปุ่มสรุป...ออก ... เอาติดต่อซัพพอร์ตมาแทน ... เข้าไปอีกไลน์หนึ่ง"): สรุปเดือนนี้
// left the menu (typing it still works) and ติดต่อซัพพอร์ต takes its whole tile, opening the support LINE account
// (shared/support.ts); until that account is set, the tile answers in the chat. The support link is part of the name, so
// setting it publishes the menu again.
// 2026-12-05 (owner: "ให้เหลือแค่ปุ่มเดียว"): the guest menu is one tile, เริ่มใช้งาน, across the whole menu (scripts/line-menu/
// guest.html, design C picked by the owner); a new version name so LINE gets the new guest menu as its default.
// 2026-12-09 (owner: "ปุ่มเปิดแอปในเมนู ... เอาโลโก้เราใส่ ... โลโก้แอป"): เปิดแอป wears the home-screen app icon; a new version
// name so LINE gets the new picture.
// 2026-12-15 (owner: "วาดรูปเมนู LINE ใหม่เป็นตารางงานด้วย"): the corner tile says ตารางงาน, the calendar page's new name
// since 2026-12-14; a new version name so LINE gets the new picture.
// 2026-12-15b (owner: "ตรงติดต่อซัพพอร์ต ... เอาโลโก้ไลน์ที่เป็นโลโก้ซัพพอร์ตมาใส่แทนหูฟัง ... เขียนว่าแจ้งปัญหา"): the support
// tile wears the support account's profile picture and says แจ้งปัญหา.
// 2026-12-23 (owner: "อยากให้มีปุ่มเมนู ... กดเข้าที่ปุ่มเมนูปั๊บฟีเจอร์ทุกฟีเจอร์ก็จะขึ้นมาในการ์ดนั้น"): รอรับเงิน's tile split in two on the
// bottom row's columns, รอรับเงิน and เมนู, which sends เมนู (lineMenuCard.ts); every other tile stays where it was.
export const MENU_VERSION = '2026-12-23';
// With sign-up in LINE on (LINE_SIGNUP, owner 2026-11-13), a chat without an account gets its own small menu as LINE's
// default: เริ่มใช้งาน, คุยกับเลขา (answered with the connect-first card since 2026-11-15), รู้จักกระรอก. Every linked chat then
// gets the members' menu attached to it (its pictures unchanged). With sign-up off, nothing changes.
export type MenuKind = 'everyone' | 'admin' | 'guest';
// The members' menu wears the app's Christmas theme while the app does (owner, 2026-12-03: "อย่าลืมทำตีมคริสมาสด้วย"; the
// same two moments as frontend/src/features/season/season.ts), and goes back by itself: the season is part of each menu's
// name and of the publishing key, so the first message or the daily run after either moment publishes the other picture.
const CHRISTMAS_FROM = Date.parse('2026-12-01T00:00:00+07:00');
const CHRISTMAS_UNTIL = Date.parse('2026-12-28T00:00:00+07:00');
// Owner, 2026-12-15: "ธีมคริสต์มาสออกเลย". Off, like the app's (CHRISTMAS_SWITCHED_OFF in season.ts): the menu's name loses
// ' xmas', so the first message or the daily run publishes the plain picture. Set to false to bring it back.
export const CHRISTMAS_SWITCHED_OFF = true;
export const menuSeason = (now = Date.now()): 'christmas' | '' => (!CHRISTMAS_SWITCHED_OFF && now >= CHRISTMAS_FROM && now < CHRISTMAS_UNTIL ? 'christmas' : '');
const tag = (now?: number) => `${MENU_VERSION}${supportLineUrl() ? ' s' : ''}${menuSeason(now) ? ' xmas' : ''}`;
const nameOf = (kind: MenuKind, now?: number) => ({ everyone: `Krarok ทุกบัญชี ${tag(now)}`, admin: `Krarok แอดมิน ${tag(now)}`, guest: `Krarok ยังไม่สมัคร ${MENU_VERSION}` })[kind];
const imageOf = (kind: MenuKind, now?: number) => (kind === 'guest' ? '/line/richmenu-guest-2026-12-05c.jpg' : menuSeason(now) ? '/line/richmenu-members-xmas-2026-12-23.jpg' : '/line/richmenu-members-2026-12-23.jpg');
/** The tile the guest menu's คุยกับเลขา sends (line-webhook.ts answers it with the connect-first card). */
export const GUEST_CHAT_TEXT = 'คุยกับเลขา';
type MenuIds = Record<'everyone' | 'admin', string> & { guest?: string };
const kinds = (): MenuKind[] => (lineSignupOn() ? ['everyone', 'admin', 'guest'] : ['everyone', 'admin']);
const BULK = 500;

const vaultOpenToAll = () => isPhaseOneFeatureAvailable('vault', false);

/** The menu LINE shows: the same tiles and actions as the image (2500x1686). */
export function menuPayload(kind: MenuKind, liffId: string) {
  if (kind === 'guest') {
    // 2500x843, LINE's compact size: the chat stays in view for someone who is only looking.
    return { size: { width: 2500, height: 843 }, selected: true, name: nameOf('guest'), chatBarText: 'เริ่มใช้งาน', areas: [
      { bounds: { x: 0, y: 0, width: 2500, height: 843 }, action: { type: 'uri', label: 'เริ่มใช้งาน', uri: `https://liff.line.me/${liffId}?start=1` } },
    ] };
  }
  const liff = (path: string) => `https://liff.line.me/${liffId}?openPath=${encodeURIComponent(path)}`;
  // Owner, 2026-12-03: a tile opens its function straight away, with no message for เลขา to answer first; only รอรับเงิน
  // and สรุปเดือนนี้ send a message, which is answered by itself. บันทึก opens LINE's own form (liff-add.js ?form=job: the design-B form, empty, with a งาน / รายจ่าย switch), ส่งสลิป the photo album,
  // ออกเอกสาร the documents page. A new tile, แชทกับเลขากระรอก (marked แนะนำ, with an เปิดแชท button), opens the full
  // chat in the app, since LINE can only show so much; it stands top right, where the eye goes after บันทึก (owner, after
  // two tries of mine: "เอาแชทไปอยู่ด้านบน แล้วเอารอรับเงินลงมาด้านล่างเป็นรอง ... สรุปเดือนมันไม่มีใครกดหรอก"), รอรับเงิน
  // moves under it, and สรุปเดือนนี้ becomes a small tile in the bottom row.
  // Picture: scripts/line-menu/2026-12-03 (the 2026-11-14 picture: บันทึก as it was, รอรับเงิน moved, the rest drawn anew).
  const top = [
    // Owner, 2026-12-03 j: "หั่นครึ่งปุ่มบันทึก ... เอาปุ่มส่งสลิปขึ้นไป ... เอาปุ่มเข้าแอปมาแทนปุ่มสลิป": the left column is
    // split like the right one, บันทึก above ส่งสลิป, and เปิดแอป comes back in the bottom row.
    { bounds: { x: 0, y: 0, width: 1450, height: 560 }, action: { type: 'uri', label: 'บันทึก', uri: `https://liff.line.me/${liffId}?form=job` } },
    // Owner, 2026-12-13: "เปลี่ยนปุ่มส่งสลิปกลายเป็นปุ่มตั้งแจ้งเตือน ส่วนปุ่มแชทกับเลขากระรอกขอเป็นปุ่มแพ็กเกจ ... ใช้ในนี้ก็ได้".
    // ตั้งแจ้งเตือน is answered by rules (lineFeatureShortcuts.ts); slips are still read when sent in the chat.
    { bounds: { x: 0, y: 560, width: 1450, height: 560 }, action: { type: 'message', label: 'ตั้งแจ้งเตือน', text: 'ตั้งแจ้งเตือน' } },
    { bounds: { x: 1450, y: 0, width: 1050, height: 560 }, action: { type: 'message', label: 'ดูแพ็กเกจ', text: 'ดูแพ็กเกจ' } },
    { bounds: { x: 1450, y: 560, width: 526, height: 560 }, action: { type: 'message', label: 'รอรับเงิน', text: 'รอรับเงิน' } },
    { bounds: { x: 1976, y: 560, width: 524, height: 560 }, action: { type: 'message', label: 'เมนู', text: 'เมนู' } },
  ];
  // ดูแพ็กเกจ (owner, same day: "เราต้องทำปุ่มดูแพ็กเกจด้วย"): the plans page, with the Pro squirrel. The bottom row then
  // stood on the picture's two columns instead of five crowded tiles (owner: "มันเบียดกันเยอะมาก"): ส่งสลิป and ออกเอกสาร
  // under บันทึก, สรุปเดือนนี้ and ดูแพ็กเกจ under the right column. เปิดแอป went: the chat, ออกเอกสาร and ดูแพ็กเกจ each
  // open the app already. ส่งสลิป opens เลขา's chat in the app (owner, same day: several slips at once read best there),
  // its attach button lit (AssistantChat ?attach=slips).
  const bottom = [
    { bounds: { x: 0, y: 1120, width: 725, height: 566 }, action: { type: 'uri', label: 'เปิดแอป', uri: liff('/app') } },
    { bounds: { x: 725, y: 1120, width: 725, height: 566 }, action: { type: 'uri', label: 'ออกเอกสาร', uri: liff('/invoice?hint=new') } },
    { bounds: { x: 1450, y: 1120, width: 526, height: 566 }, action: supportLineUrl()
      ? { type: 'uri', label: 'แจ้งปัญหา', uri: supportLineUrl()! }
      : { type: 'message', label: 'แจ้งปัญหา', text: 'ติดต่อซัพพอร์ต' } },
    { bounds: { x: 1976, y: 1120, width: 524, height: 566 }, action: { type: 'uri', label: 'ตารางงาน', uri: liff('/calendar') } },
  ];
  return { size: { width: 2500, height: 1686 }, selected: true, name: nameOf(kind), chatBarText: 'เลขาการเงิน', areas: [...top, ...bottom] };
}

export type LineApi = (path: string, init?: RequestInit, dataHost?: boolean) => Promise<Response>;
export interface MenuStore {
  claim(key: string): Promise<string>;
  done(key: string): Promise<void>;
  linkedAccounts(): Promise<{ lineUserId: string; userId: string }[]>;
  adminIds(): Promise<Set<string>>;
  userIdForLine(lineUserId: string): Promise<string | null>;
  isAdmin(userId: string): Promise<boolean>;
}
export interface MenuDeps { api: LineApi; store: MenuStore; image: (path: string) => Promise<ArrayBuffer>; liffId: string }

async function ok(response: Response, what: string): Promise<Response> {
  if (!response.ok) throw new Error(`LINE ${what} failed (${response.status})`);
  return response;
}

async function findMenus(api: LineApi): Promise<Partial<Record<MenuKind, string>>> {
  const list = await (await ok(await api('richmenu/list'), 'menu list')).json() as { richmenus?: { richMenuId?: string; name?: string }[] };
  const found: Partial<Record<MenuKind, string>> = {};
  for (const kind of kinds()) found[kind] = list.richmenus?.find(menu => menu.name === nameOf(kind))?.richMenuId;
  return found;
}

async function createMenu(deps: MenuDeps, kind: MenuKind): Promise<string> {
  const created = await (await ok(await deps.api('richmenu', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(menuPayload(kind, deps.liffId)),
  }), 'menu create')).json() as { richMenuId?: string };
  const id = created.richMenuId;
  if (!id) throw new Error('LINE menu create returned no id');
  try {
    const image = await deps.image(imageOf(kind));
    await ok(await deps.api(`richmenu/${id}/content`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: image }, true), 'menu image');
  } catch (error) {
    // A menu without its picture cannot be shown; remove it so the next run creates it again.
    await deps.api(`richmenu/${id}`, { method: 'DELETE' }).catch(() => undefined);
    throw error;
  }
  return id;
}

let known: { key: string; ids: MenuIds } | null = null;

/** The members' menu for a linked chat: the 6 tiles for everyone once the vault is open, else by admin or not. */
const memberMenu = (ids: MenuIds, admin: boolean) => (vaultOpenToAll() || admin ? ids.admin : ids.everyone);

/** The menus, published if needed, with the right one as LINE's default. null while another Worker is publishing. */
export async function ensureLineMenus(deps: MenuDeps): Promise<MenuIds | null> {
  const key = `line-menu:${tag()}:${vaultOpenToAll() ? 'all' : 'admins'}${lineSignupOn() ? ':guest' : ''}`;
  if (known?.key === key) return known.ids;
  const claim = await deps.store.claim(key);
  if (claim !== 'claimed' && claim !== 'done') return null;
  const found = await findMenus(deps.api);
  if (claim === 'done' && kinds().every(kind => found[kind])) {
    known = { key, ids: found as MenuIds };
    return known.ids;
  }
  for (const kind of kinds()) found[kind] ??= await createMenu(deps, kind);
  const ids = found as MenuIds;
  const wanted = lineSignupOn() && ids.guest ? ids.guest : ids[vaultOpenToAll() ? 'admin' : 'everyone'];
  const current = await deps.api('user/all/richmenu');
  const currentId = current.ok ? (await current.json() as { richMenuId?: string }).richMenuId : null;
  if (currentId !== wanted) await ok(await deps.api(`user/all/richmenu/${wanted}`, { method: 'POST' }), 'default menu');
  await deps.store.done(key);
  known = { key, ids };
  return ids;
}

const checked = new Set<string>();
/** Tests start from a fresh Worker. */
export function clearLineMenuCache(): void { known = null; checked.clear(); }
/** Forget what this Worker knows about a chat (it was just linked or disconnected). */
export const forgetLineMenu = (lineUserId: string) => { checked.delete(lineUserId); };

/** One chat: the admin menu when it is linked to a system admin, LINE's default otherwise. Once per Worker per chat. */
export async function syncLineMenuFor(lineUserId: string, deps: MenuDeps): Promise<void> {
  if (checked.has(lineUserId)) return;
  const ids = await ensureLineMenus(deps);
  if (!ids) return;
  if (lineSignupOn() && ids.guest) {
    // A linked chat wears the members' menu; a chat without an account falls back to the guest menu (LINE's default).
    const userId = await deps.store.userIdForLine(lineUserId);
    const current = await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu`);
    const currentId = current.ok ? (await current.json() as { richMenuId?: string }).richMenuId : null;
    const wanted = userId ? memberMenu(ids, await deps.store.isAdmin(userId)) : null;
    if (wanted && currentId !== wanted) await ok(await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu/${wanted}`, { method: 'POST' }), 'member menu link');
    if (!wanted && currentId) await ok(await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu`, { method: 'DELETE' }), 'menu unlink');
  } else if (!vaultOpenToAll()) {
    const userId = await deps.store.userIdForLine(lineUserId);
    const admin = userId ? await deps.store.isAdmin(userId) : false;
    const current = await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu`);
    const currentId = current.ok ? (await current.json() as { richMenuId?: string }).richMenuId : null;
    if (admin && currentId !== ids.admin) await ok(await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu/${ids.admin}`, { method: 'POST' }), 'admin menu link');
    if (!admin && currentId) await ok(await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu`, { method: 'DELETE' }), 'menu unlink');
  } else {
    await deps.api(`user/${encodeURIComponent(lineUserId)}/richmenu`, { method: 'DELETE' });
  }
  checked.add(lineUserId);
}

/** Every linked chat at once (daily): admins get the admin menu, everyone else LINE's default. Counts for the cron log. */
export async function syncAllLineMenus(deps: MenuDeps): Promise<{ processed: number; sent: number; skipped: number; failed: number }> {
  const ids = await ensureLineMenus(deps);
  if (!ids) return { processed: 0, sent: 0, skipped: 1, failed: 0 };
  const [links, admins] = await Promise.all([deps.store.linkedAccounts(), deps.store.adminIds()]);
  if (lineSignupOn() && ids.guest) {
    // Every linked chat gets the members' menu (the default is the guest one).
    const groups = new Map<string, string[]>();
    for (const link of links) { const menu = memberMenu(ids, admins.has(link.userId)); groups.set(menu, [...(groups.get(menu) ?? []), link.lineUserId]); }
    for (const [menu, chats] of groups) {
      for (let at = 0; at < chats.length; at += BULK) {
        await ok(await deps.api('richmenu/bulk/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ richMenuId: menu, userIds: chats.slice(at, at + BULK) }) }), 'bulk link');
      }
    }
    return { processed: links.length, sent: links.length, skipped: 0, failed: 0 };
  }
  const adminChats = vaultOpenToAll() ? [] : links.filter(link => admins.has(link.userId)).map(link => link.lineUserId);
  const otherChats = links.map(link => link.lineUserId).filter(id => !adminChats.includes(id));
  for (let at = 0; at < adminChats.length; at += BULK) {
    await ok(await deps.api('richmenu/bulk/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ richMenuId: ids.admin, userIds: adminChats.slice(at, at + BULK) }) }), 'bulk link');
  }
  for (let at = 0; at < otherChats.length; at += BULK) {
    await ok(await deps.api('richmenu/bulk/unlink', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userIds: otherChats.slice(at, at + BULK) }) }), 'bulk unlink');
  }
  return { processed: links.length, sent: adminChats.length, skipped: 0, failed: 0 };
}

/** A chat that was disconnected goes back to LINE's default menu. Never fails the disconnect. */
export async function resetLineMenu(lineUserId: string, api: LineApi | null = lineApi()): Promise<void> {
  forgetLineMenu(lineUserId);
  if (!api) return;
  try { await api(`user/${encodeURIComponent(lineUserId)}/richmenu`, { method: 'DELETE' }); }
  catch { console.error('line-menu: reset after disconnect failed'); }
}

// ---------- the real LINE API, database and image ----------

export function lineApi(token = process.env.LINE_CHANNEL_ACCESS_TOKEN): LineApi | null {
  if (!token) return null;
  return (path, init = {}, dataHost = false) => fetch(`https://${dataHost ? 'api-data' : 'api'}.line.me/v2/bot/${path}`, {
    ...init, signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string> | undefined) },
  });
}

const supabaseMenuStore: MenuStore = {
  async claim(key) {
    const result = await getSupabaseAdmin().rpc('cashflow_claim_webhook', { p_key: key });
    if (result.error) throw result.error;
    return String(result.data);
  },
  async done(key) {
    const result = await getSupabaseAdmin().from('cashflow_webhook_events').update({ status: 'done' }).eq('key', key);
    if (result.error) throw result.error;
  },
  async linkedAccounts() {
    const result = await getSupabaseAdmin().from('cashflow_line_links').select('line_user_id, user_id').range(0, 9999);
    if (result.error) throw result.error;
    return (result.data || []).map(row => ({ lineUserId: String(row.line_user_id), userId: String(row.user_id) }));
  },
  async adminIds() {
    const result = await getSupabaseAdmin().from('cashflow_user_roles').select('user_id').eq('role', 'admin');
    if (result.error) throw result.error;
    // The admin menu is the owner's: a team admin gets the menu every account gets (owner, 2026-11-04).
    const ids = (result.data || []).map(row => String(row.user_id));
    const owners = await Promise.all(ids.map(id => isOwnerUserId(id)));
    return new Set(ids.filter((_, index) => owners[index]));
  },
  async userIdForLine(lineUserId) {
    const result = await getSupabaseAdmin().from('cashflow_line_links').select('user_id').eq('line_user_id', lineUserId).maybeSingle();
    if (result.error) throw result.error;
    return result.data?.user_id ? String(result.data.user_id) : null;
  },
  async isAdmin(userId) { return isOwnerUserId(userId); },
};

/** The site's own picture: from the Worker's asset store on Cloudflare (cloudflare/worker.ts), else APP_URL. */
async function siteImage(path: string): Promise<ArrayBuffer> {
  const assets = (globalThis as { __krarokAssets?: { fetch(request: Request): Promise<Response> } }).__krarokAssets;
  const response = assets
    ? await assets.fetch(new Request(`https://assets.invalid${path}`))
    : await fetch(`${(process.env.APP_URL || '').replace(/\/$/, '')}${path}`);
  // The asset store answers a missing file with the app page, so check that a picture came back.
  if (!response.ok || !(response.headers.get('content-type') || '').startsWith('image/jpeg')) throw new Error(`menu image unavailable (${response.status})`);
  return response.arrayBuffer();
}

/** Production parts, or null when LINE is not configured on this server. */
export function lineMenuDeps(): MenuDeps | null {
  const api = lineApi();
  const liffId = process.env.LIFF_ID;
  return api && liffId ? { api, store: supabaseMenuStore, image: siteImage, liffId } : null;
}
