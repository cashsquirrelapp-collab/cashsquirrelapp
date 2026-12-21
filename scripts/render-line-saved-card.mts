// The top of the LINE card for records saved at once (backend/src/ai/lineEntrySaved.ts), drawn in the CI typeface (owner,
// 2026-12-14: "เอาเป็นฟอนต์เดียวกัน ... มินิมอล", then "พร็อพที่เป็นบิลใบเสร็จ ไว้ข้างบน ... ธีมสี CI"). LINE writes a card's
// words in the phone's own font, so the parts that never change are pictures: the brick-red head with a receipt and the
// official เลขากระรอก (the app's own picture, never redrawn) and the two small line icons for แก้ไข and ลบ.
// Run after changing the look, with LOOK bumped so LINE (which keeps pictures by address) fetches the new ones:
//   PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/render-line-saved-card.mts
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const { SAVED_CARD_PICTURES } = await import('../backend/src/ai/lineEntrySaved.ts');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const icons = await import('lucide-react') as unknown as Record<string, React.FC<Record<string, unknown>>>;
const icon = (name: string, size: number, stroke: number, color = 'currentColor') =>
  renderToStaticMarkup(createElement(icons[name], { size, strokeWidth: stroke, color, 'aria-hidden': true }));

const WIDTH = 300; // a mega bubble's width in LINE
const SCALE = 3;
const pub = (path: string) => resolve('frontend/public', path.slice(1));
const mascot = `data:image/png;base64,${(await readFile(pub('/line/mascot-v6-received.png'))).toString('base64')}`;

const head = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}html,body{background:transparent}
#pic{width:${WIDTH}px;height:${SAVED_CARD_PICTURES.head.height / SCALE}px;position:relative;overflow:hidden;font-family:'Prompt',sans-serif;background:#fff}
.band{position:absolute;inset:0 0 9px 0;background:#C24A16;display:flex;align-items:center;justify-content:space-between;padding:0 14px 6px 20px}
.band::before{content:'';position:absolute;inset:0;opacity:.12;background-image:radial-gradient(#FFD166 .7px,transparent .8px);background-size:9px 9px}
.edge{position:absolute;left:0;right:0;bottom:0;height:10px;background:radial-gradient(circle at 6px 10px,#fff 6px,#C24A16 6.5px) -6px 0/12px 10px repeat-x}
.words{position:relative;color:#fff}
.words small{display:block;font-size:11px;font-weight:400;color:#FBD9C8}
.words b{display:block;font-size:21px;font-weight:600;line-height:1.25;margin-top:1px}
.chip{display:inline-flex;align-items:center;gap:4px;margin-top:8px;background:#FFD166;color:#5A3A00;font-size:11px;font-weight:600;padding:2px 10px 3px 8px;border-radius:999px}
.prop{position:relative;width:104px;height:86px}
.slip{position:absolute;left:6px;top:4px;width:58px;height:74px;background:#FFFDF8;transform:rotate(-10deg);padding:7px 7px 0;box-shadow:0 4px 10px rgba(60,20,0,.25);
  -webkit-mask:radial-gradient(circle at 4px 100%,transparent 3.5px,#000 4px) -4px 0/8px 100% repeat-x}
.slip .t{font-size:8px;font-weight:600;color:#C24A16;margin-bottom:4px}
.slip i{display:block;height:3px;border-radius:2px;background:#E7E5E4;margin-bottom:5px}
.slip .s{font-size:13px;font-weight:600;color:#1C1917;text-align:right}
.prop img{position:absolute;right:-4px;bottom:-4px;width:68px;height:68px;object-fit:contain}
</style></head><body><div id="pic">
<div class="band"><div class="words"><small>เลขากระรอก</small><b>จดให้เรียบร้อย</b>
<span class="chip">${icon('Check', 12, 2.6)} บันทึกลงบัญชีแล้ว</span></div>
<div class="prop"><div class="slip"><div class="t">ใบเสร็จ</div><i style="width:70%"></i><i style="width:85%"></i><i style="width:55%"></i><div class="s">฿</div></div>
<img src="${mascot}" alt=""></div></div><div class="edge"></div></div></body></html>`;

// The heads of the cards for ONE record saved at once (owner, 2026-12-22: "การ์ดในการเพิ่มงานกูอยากให้มันดูมีสีสันมากกว่านี้หน่อย
// ... ไม่มีเอกลักษณ์เหมือนรายจ่าย ถ้ารายจ่าย 1 รายการก็ไม่ค่อยมีสีสันเหมือนกัน"): the same CI band as the head above, each kind its
// own words, prop and official pose (services/lineSavedCard.ts): a job sheet and the squirrel at work, a receipt and the squirrel
// paying, banknotes and the squirrel in sunglasses with a coin.
const { SAVED_HEADS } = await import('../backend/src/services/lineSavedCard.ts');
const pose = async (name: string) => `data:image/png;base64,${(await readFile(pub(`/line/mascot-v6-${name}.png`))).toString('base64')}`;
const kindHead = (big: string, chip: string, prop: string, mascotUri: string, height: number) => head
  .replace(/height:\d+px;position:relative/, `height:${height}px;position:relative`)
  .replace('<b>จดให้เรียบร้อย</b>', `<b>${big}</b>`)
  .replace(' บันทึกลงบัญชีแล้ว</span>', ` ${chip}</span>`)
  .replace(/<div class="prop">[\s\S]*?<\/div><\/div><div class="edge">/, `<div class="prop">${prop}<img src="${mascotUri}" alt=""></div></div><div class="edge">`)
  .replace('</style>', `.sheet{position:absolute;left:2px;top:4px;width:60px;height:74px;background:#FFFDF8;border-radius:6px;transform:rotate(-9deg);overflow:hidden;box-shadow:0 4px 10px rgba(60,20,0,.25)}
.sheet .tt{background:#FFD166;color:#5A3A00;font-size:8px;font-weight:600;padding:3px 7px}
.ck{display:flex;align-items:center;gap:4px;padding:6px 7px 0}
.bx{flex:none;width:9px;height:9px;border-radius:2px;border:1.3px solid #D6D3D1;color:#fff;font-size:7px;line-height:7px;text-align:center;font-weight:600}
.bx.on{background:#C24A16;border-color:#C24A16}
.ck i{display:block;height:3px;border-radius:2px;background:#E7E5E4}
.slip .s.out{color:#B3261E;text-align:left}
.note{position:absolute;width:66px;height:40px;background:#FFF6D8;border:2px solid #FFFDF8;border-radius:6px;box-shadow:0 4px 10px rgba(60,20,0,.25);display:flex;align-items:center;justify-content:center}
.note b{width:20px;height:20px;border-radius:50%;background:#E9A21B;color:#fff;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center}
.note::before,.note::after{content:'';position:absolute;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:#F0D9A0}
.note::before{left:7px}.note::after{right:7px}
</style>`);
const JOB_PROP = `<div class="sheet"><div class="tt">ใบงาน</div>
<div class="ck"><span class="bx on">✓</span><i style="width:62%"></i></div>
<div class="ck"><span class="bx on">✓</span><i style="width:74%"></i></div>
<div class="ck"><span class="bx"></span><i style="width:50%"></i></div></div>`;
const EXPENSE_PROP = `<div class="slip"><div class="t">ใบเสร็จ</div><i style="width:70%"></i><i style="width:85%"></i><i style="width:55%"></i><div class="s out">−฿</div></div>`;
const INCOME_PROP = `<div class="note" style="left:0;top:22px;transform:rotate(-16deg)"><b>฿</b></div><div class="note" style="left:8px;top:8px;transform:rotate(-6deg)"><b>฿</b></div>`;

const iconPage = (name: string) => `<!doctype html><html><body style="margin:0;background:transparent">
<div id="pic" style="width:16px;height:16px;display:flex">${icon(name, 16, 1.8, '#A8A29E')}</div></body></html>`;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const page = await browser.newPage({ deviceScaleFactor: SCALE, viewport: { width: WIDTH + 20, height: 400 } });
const shoot = async (html: string, path: string) => {
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await writeFile(pub(path), await page.locator('#pic').screenshot({ omitBackground: true }));
  console.log('wrote', path);
};
await shoot(head, SAVED_CARD_PICTURES.head.file);
await shoot(kindHead('บันทึกงานแล้ว', 'เพิ่มในรายการงานแล้ว', JOB_PROP, await pose('working'), SAVED_HEADS.job.height / SCALE), SAVED_HEADS.job.file);
await shoot(kindHead('จดรายจ่ายแล้ว', 'บันทึกลงบัญชีแล้ว', EXPENSE_PROP, await pose('spent'), SAVED_HEADS.expense.height / SCALE), SAVED_HEADS.expense.file);
await shoot(kindHead('รับเงินเข้าแล้ว', 'บันทึกลงบัญชีแล้ว', INCOME_PROP, await pose('guide'), SAVED_HEADS.income.height / SCALE), SAVED_HEADS.income.file);
await shoot(iconPage('Pencil'), SAVED_CARD_PICTURES.edit);
await shoot(iconPage('Trash2'), SAVED_CARD_PICTURES.remove);
await browser.close();
