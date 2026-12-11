// Link previews for a document link (/q/<code>), one picture per kind of document (owner, 2026-12-02: "ถ้ามันเป็นใบเสนอราคา
// เขียนกำกับบอกด้วย ... ทำเป็น UI หรือไอคอนแบบเป็นใบเสนอราคาของทางเรา ... ใบแจ้งหนี้ ใบกำกับ ใบเสร็จ เขียนบอกไว้ด้วย").
// Colours follow the LINE document cards (lineCards.ts): quotation CI orange, invoice/tax invoice rust, receipts espresso.
// Flat, warm CI family, the official mascot pictures as they are (never redrawn).
// Run: PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/render-doc-share.mjs
// Writes frontend/public/og/doc-<type>-v1.png (1200×630). Changing a picture: bump v1 → v2 (LINE keeps previews by address).
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const VERSION = 'v2'; // v2: the brand is Krarok (owner, 2026-12-11)
const THEMES = { orange: '#C24A16', rust: '#8A3315', espresso: '#4E2A1C' };
const GREEN = '#12804F';

const ICONS = {
  pen: '<path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M13.5 6.5l4 4" stroke="currentColor" stroke-width="2"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15L6 16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 20.5a2 2 0 004 0" stroke="currentColor" stroke-width="2" fill="none"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  doc: '<path d="M7 3h7l5 5v13H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M10 13h6M10 17h6" stroke="currentColor" stroke-width="2"/>',
};

// type: [title lines, English, the line under it, theme, mascot, the paper's stamp]
const DOCS = {
  quotation: [['ใบเสนอราคา'], 'QUOTATION', 'ตรวจรายละเอียดและเซ็นยืนยันออนไลน์', 'orange', 'mascot-v6-document.png', { icon: 'pen', text: 'รอเซ็นยืนยัน', color: THEMES.orange }],
  invoice: [['ใบแจ้งหนี้'], 'INVOICE', 'ตรวจยอด กดรับทราบ และดาวน์โหลดเก็บไว้', 'rust', 'mascot-v6-reminder.png', { icon: 'bell', text: 'แจ้งชำระเงิน', color: THEMES.rust }],
  taxInvoice: [['ใบกำกับภาษี'], 'TAX INVOICE', 'เปิดดูและดาวน์โหลดเก็บไว้เป็นหลักฐาน', 'rust', 'mascot-v6-document.png', { icon: 'doc', text: 'หลักฐานภาษี', color: THEMES.rust }],
  receipt: [['ใบเสร็จรับเงิน'], 'RECEIPT', 'เปิดดูและดาวน์โหลดเก็บไว้เป็นหลักฐาน', 'espresso', 'mascot-v6-received.png', { icon: 'check', text: 'ชำระแล้ว', color: GREEN }],
  receiptTaxInvoice: [['ใบเสร็จรับเงิน', 'ใบกำกับภาษี'], 'RECEIPT / TAX INVOICE', 'เปิดดูและดาวน์โหลดเก็บไว้เป็นหลักฐาน', 'espresso', 'mascot-v6-received.png', { icon: 'check', text: 'ชำระแล้ว', color: GREEN }],
};

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = (name, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24">${ICONS[name]}</svg>`;
const dataUrl = async (path, type) => `data:${type};base64,${(await readFile(path)).toString('base64')}`;

const symbol = await dataUrl(resolve('frontend/public/brand/logo01-v1/symbol-white.svg'), 'image/svg+xml');

function page([lines, english, action, theme, , stamp], mascot) {
  const bg = THEMES[theme];
  const two = lines.length > 1;
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Prompt:wght@400;500;600;700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:${bg};font-family:'Prompt',sans-serif;color:#fff}
.left{position:absolute;left:76px;top:64px;bottom:60px;width:610px;display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:14px;font:600 30px/1.2 'Prompt'}
.brand img{width:46px;height:46px;display:block}
.brand small{display:block;font:500 15px/1.2 'Prompt';letter-spacing:.24em;opacity:.7;margin-top:3px}
.mid{margin-top:auto;margin-bottom:auto}
.pill{display:inline-flex;align-items:center;gap:10px;background:rgba(255,255,255,.14);border-radius:999px;padding:8px 20px 8px 14px;font:500 22px/1.45 'Prompt'}
h1{margin:20px 0 0;font:700 ${two ? 74 : 104}px/${two ? 1.22 : 1.18} 'Prompt';letter-spacing:-.005em}
.en{margin-top:${two ? 12 : 6}px;font:600 22px/1.3 'Prompt';letter-spacing:.32em;opacity:.62}
.act{margin-top:22px;font:400 28px/1.5 'Prompt';opacity:.92}
.site{font:500 22px/1.3 'Prompt';opacity:.75}
.paper{position:absolute;right:92px;top:70px;width:330px;height:452px;background:#fff;border-radius:22px;color:#1C1917;overflow:hidden}
.paper .body{padding:34px 28px}
.paper .kind{display:flex;align-items:center;gap:10px;color:${bg};font:700 ${two ? 19 : 24}px/1.35 'Prompt'}
.paper .no{font:500 15px/1.4 'Prompt';color:#8A817C;margin-top:4px;letter-spacing:.04em}
.line{height:11px;border-radius:6px;background:#EFE9E5;margin-top:16px}
.row{display:flex;justify-content:space-between;align-items:center;margin-top:28px;padding-top:18px;border-top:2px solid #EFE9E5}
.row b{font:600 17px/1 'Prompt';color:#57504B}.row i{display:block;width:96px;height:16px;border-radius:8px;background:${bg};opacity:.9}
.stamp{display:inline-flex;align-items:center;gap:8px;margin-top:26px;border:2.5px solid ${stamp.color};color:${stamp.color};border-radius:12px;padding:6px 14px;font:600 19px/1.4 'Prompt'}
.mascot{position:absolute;right:300px;bottom:-26px;width:250px;height:250px;object-fit:contain}
</style></head><body>
<div class="left">
  <div class="brand"><img src="${symbol}" alt=""><div>Krarok</div></div>
  <div class="mid">
    <div class="pill">${svg('doc', 24)}เอกสารส่งถึงคุณ</div>
    <h1>${lines.map(esc).join('<br>')}</h1>
    <div class="en">${esc(english)}</div>
    <div class="act">${esc(action)}</div>
  </div>
  <div class="site">krarok.com</div>
</div>
<div class="paper"><div class="body">
  <div class="kind">${svg(stamp.icon === 'check' ? 'doc' : stamp.icon, 26)}${lines.map(esc).join(' / ')}</div>
  <div class="no">เลขที่ ••••-••••-•••</div>
  <div class="line" style="width:88%;margin-top:26px"></div><div class="line" style="width:70%"></div>
  <div class="line" style="width:80%"></div><div class="line" style="width:56%"></div>
  <div class="row"><b>รวมทั้งสิ้น</b><i></i></div>
  <div class="stamp">${svg(stamp.icon, 22)}${esc(stamp.text)}</div>
</div></div>
<img class="mascot" src="${mascot}" alt="">
</body></html>`;
}

const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
try {
  const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const [type, doc] of Object.entries(DOCS)) {
    const mascot = await dataUrl(resolve('frontend/public/line', doc[4]), 'image/png');
    await tab.setContent(page(doc, mascot), { waitUntil: 'networkidle' });
    await tab.evaluate(() => document.fonts.ready);
    if (!await tab.evaluate(() => document.fonts.check("700 44px 'Prompt'", 'ก'))) throw new Error('Prompt did not load');
    await tab.screenshot({ path: resolve('frontend/public/og', `doc-${type}-${VERSION}.png`) });
    console.log('wrote', type);
  }
} finally { await browser.close(); }
