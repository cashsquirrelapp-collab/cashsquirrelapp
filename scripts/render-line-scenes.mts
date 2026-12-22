// The small pictures at the top of LINE's cards (backend/src/services/lineScenes.ts; owner, 2026-12-23: every card has a picture that
// says what it is). Each is one thing drawn here in the look of the saved cards' heads (render-line-saved-card.mts) and the official
// squirrel, the app's own picture, never redrawn. Drawn on nothing at three times their size.
// Run after changing one, with its name bumped in lineScenes.ts so LINE (which keeps pictures by address) fetches the new one:
//   PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/render-line-scenes.mts
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const { BAND_EDGE, LINE_SCENES, SCENE_SIZE, sceneFile } = await import('../backend/src/services/lineScenes.ts');
type Scene = keyof typeof LINE_SCENES;
const SCALE = 3;
const pub = (path: string) => resolve('frontend/public', path.slice(1));
const poses = new Map<string, string>();
for (const { pose } of Object.values(LINE_SCENES)) if (!poses.has(pose)) poses.set(pose, `data:image/png;base64,${(await readFile(pub(`/line/mascot-v6-${pose}.png`))).toString('base64')}`);

const line = (width: number) => `<i style="width:${width}%"></i>`;
/** A sheet of paper with its name on a coloured strip. */
const sheet = (name: string, strip: string, ink: string, inside: string) => `<div class="sheet"><div class="tt" style="background:${strip};color:${ink}">${name}</div>${inside}</div>`;
const slip = (name: string, foot: string) => `<div class="slip"><div class="t">${name}</div>${line(70)}${line(85)}${line(55)}${foot}</div>`;
const note = (left: number, top: number, turn: number) => `<div class="note" style="left:${left}px;top:${top}px;transform:rotate(${turn}deg)"><b>฿</b></div>`;
const row = (on: boolean, width: number) => `<div class="ck"><span class="bx${on ? ' on' : ''}">${on ? '✓' : ''}</span><i style="width:${width}%"></i></div>`;
const bell = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M12 3a6 6 0 0 0-6 6c0 5-2.4 6.6-2.4 6.6h16.8S18 14 18 9a6 6 0 0 0-6-6Z" fill="#FFD166" stroke="#5A3A00" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 19a2.2 2.2 0 0 0 4 0" fill="none" stroke="#5A3A00" stroke-width="1.7" stroke-linecap="round"/></svg>';
const calendar = (strip: string, day: string, ink: string) => `<div class="cal"><div class="cal-top" style="background:${strip}"><u></u><u></u></div><b style="color:${ink}">${day}</b></div>`;

const PROPS: Record<Scene, string> = {
  job: sheet('ใบงาน', '#FFD166', '#5A3A00', row(true, 58) + row(true, 70) + row(false, 46)),
  expense: slip('ใบเสร็จ', '<div class="s" style="color:#B3261E">−฿</div>'),
  income: note(5, 26, -14) + note(8, 9, -6),
  quotation: sheet('ใบเสนอราคา', '#FFD166', '#5A3A00', `<div class="ln">${line(80)}${line(62)}</div><div class="sum">฿</div>`),
  invoice: sheet('ใบแจ้งหนี้', '#F2B8A0', '#6B2410', `<div class="ln">${line(80)}${line(62)}</div><div class="due">รอชำระ</div>`),
  taxInvoice: sheet('ใบกำกับภาษี', '#FFD166', '#5A3A00', `<div class="ln">${line(80)}${line(62)}</div><div class="due" style="color:#5A3A00;border-color:#D9A441">VAT</div>`),
  receipt: slip('ใบเสร็จ', '<div class="paid">รับแล้ว</div>'),
  document: `<div class="folder"><div class="paper"></div><div class="front"></div></div>`,
  wht50: sheet('50 ทวิ', '#FFD166', '#5A3A00', `<div class="ln">${line(80)}${line(62)}</div><div class="due" style="color:#5A3A00;border-color:#D9A441">หัก 3%</div>`),
  reminder: `<div class="disc">${bell}</div>`,
  urgent: `${calendar('#B3261E', '!', '#B3261E')}`,
  // No figure on it: a day drawn here would read as the day of the reminder.
  calendar: `<div class="cal"><div class="cal-top" style="background:#E65F2B"><u></u><u></u></div><div class="days">${Array.from({ length: 12 }, (_, at) => `<s${at === 6 ? ' class="on"' : ''}></s>`).join('')}</div></div>`,
  report: `<div class="chart"><s style="height:34%"></s><s style="height:56%"></s><s style="height:44%"></s><s class="top" style="height:82%"></s></div>`,
  menu: `<div class="tiles">${['#FFD166', '#E65F2B', '#8A3315', '#E65F2B', '#FFD166', '#E65F2B', '#8A3315', '#E65F2B', '#FFD166'].map(color => `<s style="background:${color}"></s>`).join('')}</div>`,
  chat: '<div class="talk">สวัสดีครับ</div><div class="talk two"><s></s><s></s><s></s></div>',
  review: sheet('รอยืนยัน', '#FFD166', '#5A3A00', row(false, 58) + row(false, 70) + row(false, 46)),
  update: sheet('อัปเดต', '#E7E5E4', '#57534E', `<div class="ln">${line(80)}${line(62)}${line(44)}</div>`),
  saving: note(4, 14, -10), withdraw: note(4, 14, -10),
};

const page = (scene: Scene) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Prompt:wght@400;500;600&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}html,body{background:transparent}
#pic{position:relative;width:${SCENE_SIZE.width}px;height:${SCENE_SIZE.height}px;overflow:hidden;font-family:'Prompt',sans-serif}
i{display:block;height:3px;border-radius:2px;background:#E7E5E4}
.sheet,.slip,.cal,.chart,.tiles{position:absolute;left:6px;top:4px;background:#FFFDF8;box-shadow:0 2px 6px rgba(40,14,0,.28);transform:rotate(-7deg)}
.sheet{width:56px;height:67px;border-radius:6px;overflow:hidden}
.sheet .tt{font-size:7.5px;line-height:1.5;font-weight:600;padding:2px 6px;white-space:nowrap}
.ln{padding:7px 6px 0}.ln i{margin-bottom:5px}
.sum{padding:0 7px;text-align:right;font-size:14px;font-weight:600;color:#C24A16;line-height:1.3}
.due{display:inline-block;margin:1px 0 0 6px;padding:0 5px;border:1.3px solid #C24A16;border-radius:4px;color:#C24A16;font-size:7.5px;font-weight:600;line-height:1.6}
.days{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:7px 7px 0}.days s{height:7px;border-radius:2px;background:#E7E5E4}.days .on{background:#C24A16}
.ck{display:flex;align-items:center;gap:4px;padding:6px 6px 0}
.bx{flex:none;width:9px;height:9px;border-radius:2px;border:1.3px solid #D6D3D1;color:#fff;font-size:7px;line-height:7px;text-align:center;font-weight:600}
.bx.on{background:#C24A16;border-color:#C24A16}
.slip{width:56px;height:68px;padding:6px 6px 0;-webkit-mask:radial-gradient(circle at 4px 100%,transparent 3.5px,#000 4px) -4px 0/8px 100% repeat-x}
.slip .t{font-size:7.5px;font-weight:600;color:#C24A16;margin-bottom:4px;white-space:nowrap}
.slip i{margin-bottom:5px}.slip .s{font-size:13px;font-weight:600;line-height:1.2}
.paid{display:inline-block;margin-top:1px;padding:0 4px;border:1.3px solid #12804F;border-radius:4px;color:#12804F;font-size:7px;font-weight:600;line-height:1.6;white-space:nowrap;transform:rotate(-4deg)}
.note{position:absolute;width:62px;height:38px;background:#FFF6D8;border:2px solid #FFFDF8;border-radius:6px;box-shadow:0 2px 6px rgba(40,14,0,.28);display:flex;align-items:center;justify-content:center}
.note b{width:19px;height:19px;border-radius:50%;background:#E9A21B;color:#fff;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:center}
.note::before,.note::after{content:'';position:absolute;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:#F0D9A0}
.note::before{left:6px}.note::after{right:6px}
.folder{position:absolute;left:4px;top:12px;width:60px;height:50px;transform:rotate(-5deg)}
.folder::before{content:'';position:absolute;left:0;top:0;width:28px;height:14px;border-radius:5px 5px 0 0;background:#E9A21B}
.folder::after{content:'';position:absolute;inset:7px 0 0;border-radius:6px;background:#E9A21B;box-shadow:0 2px 6px rgba(40,14,0,.28)}
.folder .paper{position:absolute;z-index:1;left:7px;top:2px;width:46px;height:36px;border-radius:4px;background:#FFFDF8}
.folder .front{position:absolute;z-index:2;left:0;right:0;bottom:0;height:34px;border-radius:6px;background:#FFD166}
.disc{position:absolute;left:8px;top:8px;width:50px;height:50px;border-radius:50%;background:#FFFDF8;box-shadow:0 2px 6px rgba(40,14,0,.28);display:flex;align-items:center;justify-content:center;transform:rotate(-8deg)}
.cal{width:50px;height:58px;top:7px;left:5px;border-radius:8px;overflow:hidden;text-align:center}
.cal-top{height:17px;display:flex;align-items:center;justify-content:space-around;padding:0 9px}
.cal-top u{width:4px;height:9px;border-radius:2px;background:#FFFDF8}
.cal b{display:block;font-size:24px;font-weight:600;line-height:40px}
.chart{width:55px;height:54px;top:10px;left:5px;border-radius:8px;display:flex;align-items:flex-end;gap:5px;padding:8px}
.chart s{flex:1;border-radius:2px 2px 0 0;background:#F2B8A0}.chart s.top{background:#C24A16}
.tiles{width:55px;height:55px;top:9px;left:5px;border-radius:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:8px}
.tiles s{border-radius:4px}
.talk{position:absolute;left:4px;top:12px;padding:4px 8px;border-radius:12px 12px 12px 3px;background:#FFFDF8;color:#1C1917;font-size:8.5px;font-weight:500;line-height:1.5;white-space:nowrap;box-shadow:0 2px 6px rgba(40,14,0,.28)}
.talk.two{left:12px;top:40px;display:flex;gap:4px;padding:7px 9px;background:#FFD166}.talk.two s{width:4px;height:4px;border-radius:50%;background:#5A3A00}
img{position:absolute;right:0;bottom:0;width:53px;height:53px;object-fit:contain}
</style></head><body><div id="pic">${PROPS[scene]}<img src="${poses.get(LINE_SCENES[scene].pose)}" alt=""></div></body></html>`;
const EDGE = `<!doctype html><html><body style="margin:0;background:transparent"><div id="pic" style="width:${BAND_EDGE.width}px;height:${BAND_EDGE.height}px;background:radial-gradient(circle at 6px 7px,#fff 5.6px,transparent 6px) -6px 0/12px 7px repeat-x"></div></body></html>`;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const tab = await browser.newPage({ deviceScaleFactor: SCALE, viewport: { width: 340, height: 200 } });
const shoot = async (html: string, path: string) => {
  await tab.setContent(html, { waitUntil: 'networkidle' });
  await tab.evaluate(() => document.fonts.ready);
  await writeFile(pub(path), await tab.locator('#pic').screenshot({ omitBackground: true }));
};
await mkdir(pub('/line/scene'), { recursive: true });
for (const scene of Object.keys(LINE_SCENES) as Scene[]) await shoot(page(scene), sceneFile(scene));
await shoot(EDGE, BAND_EDGE.file);
await browser.close();
console.log('wrote', Object.keys(LINE_SCENES).length + 1, 'pictures');
