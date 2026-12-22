import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';

// Owner, 2026-12-23: "กดเข้าที่ปุ่มเมนูปั๊บฟีเจอร์ทุกฟีเจอร์ก็จะขึ้นมาในการ์ดนั้น ก็สามารถกดเข้าไปดูได้เลย".
process.env.APP_URL = 'https://cards.example.com';
process.env.LIFF_ID = '2000000000-AbCdEfGh';
const { MENU_ITEMS, lineMenuCard, menuIconFile } = await import('../backend/src/services/lineMenuCard.js');
const { buildLineFeatureShortcut, isLineFeatureShortcut, lineShortcutArea } = await import('../backend/src/services/lineFeatureShortcuts.js');
const { getQuickReply, buildLineDisconnected } = { ...await import('../backend/src/services/lineAssistant.js'), ...await import('../backend/src/services/lineLinkCards.js') };
const { GLYPHS } = await import('../frontend/src/features/mobile/glyphs.js');
const { safeLineDestination } = await import('../shared/lineDestination.js');
const { feedbackStep } = await import('../shared/lineFeedback.js');

const tilesOf = (card: any): any[] => card.contents.body.contents.flatMap((row: any) => row.contents).filter((tile: any) => tile.action);

test('เมนู brings one card where every feature is a tile that opens something', () => {
  for (const word of ['เมนู', 'เมนูทั้งหมด', 'เมนูเพิ่มเติม', 'ฟีเจอร์', 'ดูทุกฟีเจอร์', ' Menu ']) {
    assert.equal(isLineFeatureShortcut(word), true, word);
    assert.deepEqual(buildLineFeatureShortcut(word, [], new Date()), lineMenuCard(), word);
  }
  const tiles = tilesOf(lineMenuCard());
  assert.deepEqual(tiles.map(tile => tile.action.label), MENU_ITEMS.map(item => item.label));
  for (const tile of tiles) {
    assert.ok(tile.action.label.length <= 20);
    assert.ok(tile.action.type === 'uri' ? /^https:\/\//.test(tile.action.uri) : tile.action.text, tile.action.label);
  }
  // Said out loud, a tile's words are answered by the chat itself, with no model.
  for (const tile of tiles) if (tile.action.type === 'message' && tile.action.text !== 'สรุปเดือนนี้') assert.equal(isLineFeatureShortcut(tile.action.text), true, tile.action.text);
  // A dish or a sentence with the word in it is still เลขา's.
  for (const word of ['ค่าเมนูอาหาร 200', 'ออกแบบเมนูร้านกาแฟ 3000 ส่งศุกร์']) assert.equal(isLineFeatureShortcut(word), false, word);
});

test('every page on the card is one LINE may open, and every icon is in the site', () => {
  for (const item of MENU_ITEMS) {
    if ('path' in item) assert.match(safeLineDestination(item.path) ?? '', new RegExp(`^${item.path.split('?')[0]}\\?`), item.path);
    assert.ok(item.icon in GLYPHS, item.icon);
    const file = `frontend/public${menuIconFile(item.icon)}`;
    assert.ok(existsSync(file) && statSync(file).size < 12_000, file);
  }
  assert.ok(JSON.stringify(lineMenuCard()).length < 28_000);
});

test('documents that are not open to an account are left out, and the columns hold', () => {
  assert.equal(lineShortcutArea('เมนู'), 'menu');
  const card = lineMenuCard({ vaultOpen: false }) as any;
  const labels = tilesOf(card).map(tile => tile.action.label);
  assert.ok(!labels.includes('คลังเอกสาร') && !labels.includes('50 ทวิ'));
  assert.ok(card.contents.body.contents.every((row: any) => row.contents.length === 4));
});

test('เมนู is the first quick reply, ends the wait for a suggestion, and a chat that let go of its account gets the website', () => {
  assert.deepEqual(getQuickReply().items[0].action, { type: 'message', label: 'เมนู', text: 'เมนู' });
  assert.deepEqual(feedbackStep({ postback: null, text: 'เมนู', waiting: true }), { kind: 'leave' });
  const text = JSON.stringify(buildLineDisconnected());
  assert.ok(text.includes('"uri":"https://cards.example.com/settings"'), 'no LIFF page that would sign up again');
});
