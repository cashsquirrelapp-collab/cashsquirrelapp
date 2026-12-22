import test, { beforeEach } from 'node:test';
import { supportLineUrl } from '../shared/support';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHRISTMAS_SWITCHED_OFF, clearLineMenuCache, ensureLineMenus, menuPayload, menuSeason, resetLineMenu, syncAllLineMenus, syncLineMenuFor, type MenuDeps, type MenuStore } from '../backend/src/services/lineRichMenus';
import { scheduledPaths } from '../cloudflare/schedule';
import { isPhaseOneFeatureAvailable } from '../shared/featureAvailability';

// LINE's menu (owner, 2026-10-24: an admin menu and everyone's; 2026-11-14: the same six tiles for every linked chat,
// บันทึก · รอรับเงิน · สรุปเดือนนี้ · ส่งสลิป · ออกเอกสาร · เปิดแอป). No network: a fake LINE API and database.

const live = JSON.parse(readFileSync(new URL('../scripts/line-menu.json', import.meta.url), 'utf8'));
const LIFF = /liff\.line\.me\/([^?]+)/.exec(JSON.stringify(live))![1];
const vaultOpen = isPhaseOneFeatureAvailable('vault', false);

function fakeLine(over: { claim?: string; imageFails?: boolean; menus?: { richMenuId: string; name: string }[]; perUser?: Record<string, string>; admins?: string[]; links?: { lineUserId: string; userId: string }[] } = {}) {
  const calls: string[] = [];
  const menus = [...(over.menus || [])];
  const perUser = { ...(over.perUser || {}) };
  let defaultMenu: string | null = 'old-default';
  let created = 0;
  const done: string[] = [];
  const api: MenuDeps['api'] = async (path, init = {}) => {
    const method = init.method || 'GET';
    calls.push(`${method} ${path}`);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (method === 'GET' && path === 'richmenu/list') return json({ richmenus: menus });
    if (method === 'POST' && path === 'richmenu') { const id = `menu-${++created}`; menus.push({ richMenuId: id, name: JSON.parse(String(init.body)).name }); return json({ richMenuId: id }); }
    if (method === 'POST' && /^richmenu\/[^/]+\/content$/.test(path)) return over.imageFails ? json({}, 400) : json({});
    if (method === 'DELETE' && /^richmenu\/[^/]+$/.test(path)) return json({});
    if (method === 'GET' && path === 'user/all/richmenu') return defaultMenu ? json({ richMenuId: defaultMenu }) : json({}, 404);
    if (method === 'POST' && path.startsWith('user/all/richmenu/')) { defaultMenu = path.split('/').pop()!; return json({}); }
    const user = /^user\/([^/]+)\/richmenu(?:\/(.+))?$/.exec(path);
    if (user) {
      const id = decodeURIComponent(user[1]);
      if (method === 'GET') return perUser[id] ? json({ richMenuId: perUser[id] }) : json({}, 404);
      if (method === 'POST') { perUser[id] = user[2]; return json({}); }
      if (method === 'DELETE') { delete perUser[id]; return json({}); }
    }
    if (method === 'POST' && (path === 'richmenu/bulk/link' || path === 'richmenu/bulk/unlink')) return json({}, 202);
    return json({ message: 'unexpected' }, 400);
  };
  const links = over.links || [{ lineUserId: 'U-admin', userId: 'admin-1' }, { lineUserId: 'U-member', userId: 'member-1' }];
  const admins = new Set(over.admins || ['admin-1']);
  const store: MenuStore = {
    async claim(key) { return done.includes(key) ? 'done' : over.claim || 'claimed'; },
    async done(key) { done.push(key); },
    async linkedAccounts() { return links; },
    async adminIds() { return admins; },
    async userIdForLine(lineUserId) { return links.find(link => link.lineUserId === lineUserId)?.userId ?? null; },
    async isAdmin(userId) { return admins.has(userId); },
  };
  const images: string[] = [];
  const deps: MenuDeps = { api, store, liffId: LIFF, image: async path => { images.push(path); return new Uint8Array([0xff, 0xd8, 0xff]).buffer; } };
  return { deps, calls, menus, perUser, images, done, defaultMenu: () => defaultMenu };
}

beforeEach(() => clearLineMenuCache());

test('members\' menu (2026-12-13): บันทึก · ตั้งแจ้งเตือน · ดูแพ็กเกจ · รอรับเงิน · เปิดแอป · ออกเอกสาร · ติดต่อซัพพอร์ต · ดูแพ็กเกจ, the same for every linked chat', () => {
  // Owner, 2026-12-03: a tile opens its function straight away; only รอรับเงิน and สรุปเดือนนี้ send a message that is answered.
  // เลขากระรอก is new: the full chat in the app.
  const liff = (path: string) => `https://liff.line.me/${LIFF}?openPath=${encodeURIComponent(path)}`;
  const admin = menuPayload('admin', LIFF);
  const everyone = menuPayload('everyone', LIFF);
  assert.deepEqual(everyone.areas, admin.areas, 'one set of tiles for every linked chat');
  assert.deepEqual(everyone.areas.map(area => area.action), [
    { type: 'uri', label: 'บันทึก', uri: `https://liff.line.me/${LIFF}?form=job` },
    { type: 'message', label: 'ตั้งแจ้งเตือน', text: 'ตั้งแจ้งเตือน' },
    { type: 'message', label: 'ดูแพ็กเกจ', text: 'ดูแพ็กเกจ' },
    { type: 'message', label: 'รอรับเงิน', text: 'รอรับเงิน' },
    // Owner, 2026-12-23: the card with every feature (tests/line-menu-card.test.ts).
    { type: 'message', label: 'เมนู', text: 'เมนู' },
    { type: 'uri', label: 'เปิดแอป', uri: liff('/app') },
    { type: 'uri', label: 'ออกเอกสาร', uri: liff('/invoice?hint=new') },
    // Owner, 2026-12-04: ติดต่อซัพพอร์ต replaces สรุปเดือนนี้ (the support LINE account once set, the chat card until then),
    // and the plans are answered in the chat (their buttons open the website).
    // Owner, 2026-12-15: the tile says แจ้งปัญหา (the support account's picture on it); typing ติดต่อซัพพอร์ต still works.
    supportLineUrl() ? { type: 'uri', label: 'แจ้งปัญหา', uri: supportLineUrl() } : { type: 'message', label: 'แจ้งปัญหา', text: 'ติดต่อซัพพอร์ต' },
    { type: 'uri', label: 'ตารางงาน', uri: liff('/calendar') },
  ]);
  // The tiles cover the picture exactly, where the picture draws them.
  assert.deepEqual(everyone.areas.map(area => [area.bounds.x, area.bounds.y, area.bounds.width, area.bounds.height]), [
    [0, 0, 1450, 560], [0, 560, 1450, 560], [1450, 0, 1050, 560], [1450, 560, 526, 560], [1976, 560, 524, 560], [0, 1120, 725, 566], [725, 1120, 725, 566], [1450, 1120, 526, 566], [1976, 1120, 524, 566],
  ]);
  assert.equal(everyone.areas.reduce((sum, area) => sum + area.bounds.width * area.bounds.height, 0), 2500 * 1686);
  assert.ok(everyone.areas.every(area => area.action.label.length <= 20), 'LINE allows 20 characters per label');
  assert.ok(everyone.chatBarText.length <= 14 && everyone.name.length <= 300 && everyone.name !== admin.name);
});

test('the members\' picture (scripts/line-menu/render-members.mjs) is a 2500x1686 JPEG under LINE\'s 1 MB limit', () => {
  for (const name of ['richmenu-members-2026-12-23.jpg', 'richmenu-members-xmas-2026-12-23.jpg']) {
    const image = readFileSync(new URL(`../frontend/public/line/${name}`, import.meta.url));
    assert.deepEqual([...image.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    assert.ok(image.length < 1_000_000);
    // Size from the JPEG frame header (SOF0/SOF2).
    let at = 2;
    while (at < image.length && !(image[at] === 0xff && [0xc0, 0xc2].includes(image[at + 1]))) at += 2 + image.readUInt16BE(at + 2);
    assert.deepEqual([image.readUInt16BE(at + 7), image.readUInt16BE(at + 5)], [2500, 1686], name);
  }
});

test('publishing: both menus once, the 5-tile one becomes the default, then nothing is published again', async () => {
  const line = fakeLine();
  const ids = await ensureLineMenus(line.deps);
  assert.ok(ids);
  assert.deepEqual(line.calls.filter(call => call === 'POST richmenu').length, 2);
  // The Christmas picture while the app's theme is on (1–27 December 2026), the plain one otherwise.
  const picture = menuSeason() ? '/line/richmenu-members-xmas-2026-12-23.jpg' : '/line/richmenu-members-2026-12-23.jpg';
  assert.deepEqual(line.images, [picture, picture]);
  assert.equal(line.defaultMenu(), vaultOpen ? ids!.admin : ids!.everyone);
  assert.equal(line.done.length, 1);
  line.calls.length = 0;
  assert.deepEqual(await ensureLineMenus(line.deps), ids);
  assert.deepEqual(line.calls, [], 'cached in this Worker');
  clearLineMenuCache();
  await ensureLineMenus(line.deps);
  assert.deepEqual(line.calls, ['GET richmenu/list'], 'another Worker finds them by name and does not publish again');
});

test('publishing: another Worker busy publishing means wait; a failed picture removes the half-made menu', async () => {
  const busy = fakeLine({ claim: 'busy' });
  assert.equal(await ensureLineMenus(busy.deps), null);
  assert.deepEqual(busy.calls, []);
  const broken = fakeLine({ imageFails: true });
  await assert.rejects(ensureLineMenus(broken.deps), /menu image/);
  assert.ok(broken.calls.includes('DELETE richmenu/menu-1'));
  assert.equal(broken.defaultMenu(), 'old-default', 'the default is not touched');
  assert.equal(broken.done.length, 0, 'the next run tries again');
});

test('one chat: an admin gets the admin menu, a member loses an old one, each chat is checked once per Worker', async () => {
  const line = fakeLine({ perUser: { 'U-member': 'menu-old' } });
  await syncLineMenuFor('U-admin', line.deps);
  await syncLineMenuFor('U-member', line.deps);
  if (vaultOpen) return;
  const ids = await ensureLineMenus(line.deps);
  assert.equal(line.perUser['U-admin'], ids!.admin);
  assert.equal(line.perUser['U-member'], undefined);
  line.calls.length = 0;
  await syncLineMenuFor('U-admin', line.deps);
  assert.deepEqual(line.calls, []);
});

test('daily: admins\' chats get the admin menu in bulk, every other linked chat the default; disconnect resets the chat', async () => {
  const line = fakeLine();
  const result = await syncAllLineMenus(line.deps);
  assert.deepEqual(result, { processed: 2, sent: vaultOpen ? 0 : 1, skipped: 0, failed: 0 });
  if (!vaultOpen) assert.ok(line.calls.includes('POST richmenu/bulk/link'));
  assert.ok(line.calls.includes('POST richmenu/bulk/unlink'));
  line.calls.length = 0;
  await resetLineMenu('U-admin', line.deps.api);
  assert.deepEqual(line.calls, ['DELETE user/U-admin/richmenu']);
  assert.deepEqual(scheduledPaths('0 2 * * *', Date.parse('2026-11-02T02:00:00Z')), ['/api/close-expired-accounts', '/api/setup-line-richmenu', '/api/advance-card-renewals']);
});

// Sign-up in LINE on (owner, 2026-11-13): a chat without an account gets its own small menu as LINE's default
// (เริ่มใช้งาน, คุยกับเลขา, รู้จักกระรอก); every linked chat wears the members' menu, whose pictures stay as they are.
process.env.APP_URL ??= 'https://staging.krarok.com';
async function withSignup<T>(run: () => Promise<T> | T): Promise<T> {
  const before = process.env.LINE_SIGNUP;
  process.env.LINE_SIGNUP = 'enabled';
  try { return await run(); } finally { if (before === undefined) delete process.env.LINE_SIGNUP; else process.env.LINE_SIGNUP = before; }
}

// Owner, 2026-12-05: "ให้เหลือแค่ปุ่มเดียว".
test('guest menu: one เริ่มใช้งาน tile across a 2500x843 picture under 1 MB, opening sign-up in LIFF', async () => {
  const payload = menuPayload('guest', 'LIFF-1') as unknown as { size: { width: number; height: number }; chatBarText: string; areas: { bounds: { x: number; y: number; width: number; height: number }; action: Record<string, string> }[] };
  assert.deepEqual(payload.size, { width: 2500, height: 843 });
  assert.equal(payload.chatBarText, 'เริ่มใช้งาน');
  assert.deepEqual(payload.areas.map(area => area.action.label), ['เริ่มใช้งาน']);
  assert.equal(payload.areas[0].action.uri, 'https://liff.line.me/LIFF-1?start=1');
  // The tile covers the picture exactly, with no gaps or overlaps.
  assert.equal(payload.areas.reduce((sum, area) => sum + area.bounds.width * area.bounds.height, 0), 2500 * 843);
  const image = readFileSync(new URL('../frontend/public/line/richmenu-guest-2026-12-05c.jpg', import.meta.url));
  assert.deepEqual([...image.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.ok(image.length < 1_000_000);
  let at = 2;
  while (at < image.length && !(image[at] === 0xff && [0xc0, 0xc2].includes(image[at + 1]))) at += 2 + image.readUInt16BE(at + 2);
  assert.deepEqual([image.readUInt16BE(at + 7), image.readUInt16BE(at + 5)], [2500, 843]);
});

test('sign-up on: the guest menu is LINE\'s default; linked chats get the members\' menu, one by one and daily', async () => {
  await withSignup(async () => {
    const line = fakeLine({ links: [{ lineUserId: 'U-admin', userId: 'admin-1' }, { lineUserId: 'U-member', userId: 'member-1' }], perUser: { 'U-guest': 'menu-old' } });
    const ids = await ensureLineMenus(line.deps);
    assert.ok(ids?.guest);
    assert.equal(line.defaultMenu(), ids!.guest);
    assert.ok(line.images.includes('/line/richmenu-guest-2026-12-05c.jpg'));
    await syncLineMenuFor('U-member', line.deps);
    await syncLineMenuFor('U-guest', line.deps);
    assert.equal(line.perUser['U-member'], vaultOpen ? ids!.admin : ids!.everyone, 'a member wears the members\' menu');
    assert.equal(line.perUser['U-guest'], undefined, 'no account: back to the guest default');
    line.calls.length = 0;
    const daily = await syncAllLineMenus(line.deps);
    assert.deepEqual(daily, { processed: 2, sent: 2, skipped: 0, failed: 0 });
    assert.ok(line.calls.includes('POST richmenu/bulk/link'));
    assert.ok(!line.calls.includes('POST richmenu/bulk/unlink'));
  });
  // Sign-up off (the real site today): no guest menu, the same as before.
  clearLineMenuCache();
  const off = fakeLine();
  const ids = await ensureLineMenus(off.deps);
  assert.equal(ids?.guest, undefined);
  assert.ok(!off.images.includes('/line/richmenu-guest-2026-12-05c.jpg'));
});

test('the ออกเอกสาร tile\'s hint travels with the link into the app, and nothing else rides along', async () => {
  const { safeLineDestination } = await import('../shared/lineDestination');
  assert.equal(safeLineDestination('/invoice?hint=new'), '/invoice?hint=new&from=line');
  assert.equal(safeLineDestination('/invoice?hint=other&x=1'), '/invoice?from=line');
  assert.equal(safeLineDestination('/jobs?hint=new'), '/jobs?from=line');
});

test('แก้ไข on a saved slip opens that record: the id travels with the link, a bad one does not', async () => {
  const { safeLineDestination } = await import('../shared/lineDestination');
  assert.equal(safeLineDestination('/incomeExpense?expense=3f2b6c1e-9a4d-4e21-8c55-0d1e2f3a4b5c'), '/incomeExpense?expense=3f2b6c1e-9a4d-4e21-8c55-0d1e2f3a4b5c&from=line');
  assert.equal(safeLineDestination('/jobs?job=job-12'), '/jobs?job=job-12&from=line');
  assert.equal(safeLineDestination('/incomeExpense?expense=__proto__'), '/incomeExpense?from=line');
  assert.equal(safeLineDestination('/incomeExpense?expense=a%20b<script>'), '/incomeExpense?from=line');
  assert.equal(safeLineDestination('/jobs?expense=abc'), '/jobs?from=line');
});

test('the menu\'s Christmas picture is switched off (owner, 2026-12-15: "ธีมคริสต์มาสออกเลย"), like the app\'s theme', () => {
  assert.equal(CHRISTMAS_SWITCHED_OFF, true);
  assert.equal(menuSeason(Date.parse('2026-11-30T23:59:00+07:00')), '');
  assert.equal(menuSeason(Date.parse('2026-12-03T03:00:00+07:00')), '');
  assert.equal(menuSeason(Date.parse('2026-12-15T12:00:00+07:00')), '');
  assert.equal(menuSeason(Date.parse('2026-12-27T23:59:00+07:00')), '');
  assert.equal(menuSeason(Date.parse('2026-12-28T00:00:00+07:00')), '');
});

test('the ส่งสลิป tile\'s hint travels into เลขา\'s chat', async () => {
  const { safeLineDestination } = await import('../shared/lineDestination');
  assert.equal(safeLineDestination('/assistant?attach=slips'), '/assistant?attach=slips&from=line');
  assert.equal(safeLineDestination('/assistant?attach=other'), '/assistant?from=line');
});

test('the support LINE link: a basic ID becomes the LINE add-friend link, anything else is not used', () => {
  assert.equal(supportLineUrl('@krarok-support'), 'https://line.me/R/ti/p/%40krarok-support');
  assert.equal(supportLineUrl('krarok'), 'https://line.me/R/ti/p/%40krarok');
  for (const bad of ['', ' ', '@a', 'https://evil.example', '@x y', '@'.padEnd(50, 'a')]) assert.equal(supportLineUrl(bad), null, bad);
});

// Owner, 2026-12-13: the ตั้งแจ้งเตือน tile is answered by rules (no model, ฿0) with what to say next.
test('the ตั้งแจ้งเตือน tile asks what, when and what time, by rules', async () => {
  const { buildLineFeatureShortcut, isLineReminderShortcut, REMINDER_ASK_TEXT } = await import('../backend/src/services/lineFeatureShortcuts');
  assert.deepEqual(buildLineFeatureShortcut('ตั้งแจ้งเตือน', []), { type: 'text', text: REMINDER_ASK_TEXT });
  assert.equal(isLineReminderShortcut('ตั้งเตือน'), true);
  assert.equal(isLineReminderShortcut('แจ้งเตือนกูด้วย'), false, 'a sentence still goes to เลขา');
  assert.match(REMINDER_ASK_TEXT, /เรื่องอะไร วันไหน กี่โมง/);
  assert.doesNotMatch(REMINDER_ASK_TEXT, /เช่น|“/, 'no example: short, like a person types (owner, 2026-12-13)');
  assert.ok(REMINDER_ASK_TEXT.length <= 70);
});
