import { isPhaseOneFeatureAvailable } from '../../../shared/featureAvailability.js';
import { supportLineUrl } from '../../../shared/support.js';
import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, LINE_CARD_THEMES } from './lineCards.js';
import { lineAppLink } from './lineLinks.js';
import { sceneBand } from './lineScenes.js';

// "เมนู" in LINE (owner, 2026-12-23: "กดเข้าที่ปุ่มเมนูปั๊บฟีเจอร์ทุกฟีเจอร์ก็จะขึ้นมาในการ์ดนั้น ก็สามารถกดเข้าไปดูได้เลย"): one card with every page and
// answer the account has, each an icon that opens it. By rules, no model. The icons are the app's own two-tone menu icons
// (frontend/src/features/mobile/glyphs.ts), drawn as pictures by scripts/render-line-menu-icons.mts.

/** What a tile does: opens a page of the app, or says something the chat answers by itself. */
type MenuItem = { icon: string; label: string; feature: string; path: string } | { icon: string; label: string; feature: string; say: string };
/** Rows of four: work and money, documents, the overview, the rest. */
export const MENU_ITEMS: readonly MenuItem[] = [
  { icon: 'job', label: 'งาน', feature: 'jobs', path: '/jobs' },
  { icon: 'calendar', label: 'ตารางงาน', feature: 'calendar', path: '/calendar' },
  { icon: 'wallet', label: 'รอรับเงิน', feature: 'receivables', path: '/receivables' },
  { icon: 'expense', label: 'รายจ่าย', feature: 'incomeExpense', path: '/incomeExpense' },
  { icon: 'document', label: 'ออกเอกสาร', feature: 'invoice', path: '/invoice?hint=new' },
  { icon: 'certificate', label: '50 ทวิ', feature: 'wht50', path: '/wht50' },
  { icon: 'vault', label: 'คลังเอกสาร', feature: 'vault', path: '/vault' },
  { icon: 'camera', label: 'ส่งสลิป', feature: 'line', say: 'ส่งสลิป' },
  { icon: 'home', label: 'หน้าแรก', feature: 'dashboard', path: '/app' },
  { icon: 'summary', label: 'สรุปเดือนนี้', feature: 'dashboard', say: 'สรุปเดือนนี้' },
  { icon: 'report', label: 'รายงาน', feature: 'report', path: '/report' },
  { icon: 'tax', label: 'ภาษี', feature: 'tax', path: '/tax' },
  { icon: 'bell', label: 'ตั้งแจ้งเตือน', feature: 'line', say: 'ตั้งแจ้งเตือน' },
  { icon: 'plans', label: 'แพ็กเกจ', feature: 'plans', say: 'ดูแพ็กเกจ' },
  { icon: 'feedback', label: 'แจ้งปัญหา', feature: 'feedback', say: 'ติดต่อซัพพอร์ต' },
  { icon: 'settings', label: 'ตั้งค่า', feature: 'settings', path: '/settings' },
];
const COLUMNS = 4;
export const menuIconFile = (icon: string) => `/line/menu/${icon}-v1.png`;

function actionOf(item: MenuItem): Record<string, unknown> | null {
  if ('path' in item) {
    const link = lineAppLink(item.path, item.label);
    return link ? { type: 'uri', ...link } : null;
  }
  // The support LINE account opens straight away, like the menu's own tile (lineRichMenus.ts).
  const support = item.icon === 'feedback' ? supportLineUrl() : '';
  return support ? { type: 'uri', label: item.label, uri: support } : { type: 'message', label: item.label, text: item.say };
}

/** `vaultOpen: false` leaves the document vault and 50 ทวิ out, as the website does for that account (lineLaunch.ts). */
export function lineMenuCard(context: { vaultOpen?: boolean } = {}): LineMessage {
  const tiles = MENU_ITEMS.flatMap(item => {
    if (!isPhaseOneFeatureAvailable(item.feature, false) || (context.vaultOpen === false && (item.feature === 'vault' || item.feature === 'wht50'))) return [];
    const action = actionOf(item);
    if (!action) return [];
    const icon = lineAppLink(menuIconFile(item.icon))?.uri;
    return [{ type: 'box', layout: 'vertical', flex: 1, alignItems: 'center', spacing: 'sm', paddingTop: '8px', paddingBottom: '8px', cornerRadius: '12px', action, contents: [
      ...(icon ? [{ type: 'image', url: icon, size: '46px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
      { type: 'text', text: item.label, size: 'xs', color: C.text, align: 'center', wrap: false, adjustMode: 'shrink-to-fit' },
    ] }];
  });
  const rows = Array.from({ length: Math.ceil(tiles.length / COLUMNS) }, (_, at) => {
    const row: Record<string, unknown>[] = tiles.slice(at * COLUMNS, (at + 1) * COLUMNS);
    // A short last row keeps the columns of the rows above it.
    while (row.length < COLUMNS) row.push({ type: 'box', layout: 'vertical', flex: 1, contents: [{ type: 'filler' }] });
    return { type: 'box', layout: 'horizontal', spacing: 'xs', contents: row };
  });
  const color = LINE_CARD_THEMES.brand.center;
  return { type: 'flex', altText: 'เมนูทั้งหมด กดเปิดได้เลย', contents: {
    type: 'bubble', size: 'mega',
    header: sceneBand(color, { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
      { type: 'text', text: 'เมนูทั้งหมด', size: 'md', weight: 'bold', color: '#FFFFFF', wrap: true },
      { type: 'text', text: 'กดที่รูปเพื่อเปิดได้เลย', size: 'xxs', color: '#FFFFFFD9', wrap: true },
    ] }, 'menu'),
    body: { type: 'box', layout: 'vertical', spacing: 'xs', paddingAll: '10px', paddingBottom: '14px', contents: rows },
    styles: { header: { backgroundColor: color }, body: { backgroundColor: C.white } },
  } };
}
