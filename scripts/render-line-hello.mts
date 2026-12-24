// The pictures a person meets when they add the LINE account (owner, 2026-12-24: "ขึ้นภาพกราฟิกยินดีต้อนรับอันใหญ่ๆมาก่อน ... มีรูปภาพสัก 4 ภาพ ... ที่แบบ
// เป็นจุดเด่นของเรา ... อัปเดตแพทใหม่แบบใหม่แต่ยังคุมธีม CI"): the big welcome, then four things Krarok does, told with one job from start to paper.
// Everything on them is real: the LINE cards come from the server's own builders, the board and the documents are the app's own screens with the
// landing's made-up job, the squirrel is the app's own (never redrawn).
// Run after changing one, with LINE_HELLO bumped in backend/src/services/lineHello.ts so LINE (which keeps pictures by address) fetches the new ones:
//   PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/render-line-hello.mts
import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

process.env.APP_URL = 'https://krarok.com';
delete process.env.LIFF_ID;
const { LINE_HELLO, HELLO_PICTURES } = await import('../backend/src/services/lineHello.ts');
const A = await import('../backend/src/services/lineAssistant.ts');
const R = await import('../backend/src/services/lineReminders.ts');
const { FlexMessage } = await import('../frontend/src/features/marketing/v6/LineFlex.tsx');
const { picturesOf } = await import('../shared/jobPicture.ts');
const { plannerJobs } = await import('./landing/plannerData.ts');

const TYPE: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const data = async (path: string) => `data:${TYPE[extname(path)]};base64,${(await readFile(resolve(path))).toString('base64')}`;
const pub = (path: string) => data(`frontend/public${path}`);
/** Pictures on the cards are the site's own files; https and root paths both become the file itself. */
const inline = async (html: string) => {
  const found = [...new Set([...html.matchAll(/src="((?:https:\/\/krarok\.com)?\/[^"]+)"/g)].map(match => match[1]))];
  for (const src of found) html = html.replaceAll(`src="${src}"`, `src="${await pub(src.replace('https://krarok.com', '').replace(/\?.*$/, ''))}"`);
  return html;
};
const card = (message: unknown) => inline(renderToStaticMarkup(h(FlexMessage as never, { message })));

// The landing's own job (scripts/landing/plannerData.ts, STORY).
const DAY = '2026-12-14';
const clip = { id: 'job-story', name: 'ตัดคลิปโปรโมต', client: 'ร้านกาแฟดี', value: 9000, received: 0, pending: 9000, status: 'pending', isPosted: false, postDate: DAY, payDate: DAY };
/** The photograph the job has on the board beside it. */
const photo = picturesOf(plannerJobs as never, true).get(clip.id) ?? null;
const saved = await card(A.buildJobSavedMessage(clip as never, undefined, photo, undefined, DAY));
const alarm = await card(R.jobReminderBubble('ถึงเวลาส่งงานตัดคลิปโปรโมตให้ร้านกาแฟดีแล้วนะครับ', { id: clip.id, name: clip.name, isPosted: false, remindKind: 'deliver' } as never));
const board = await pub('/landing-v7/phone-board.webp');
const [quote, bill, receipt] = await Promise.all(['quote', 'bill', 'receipt'].map(name => data(`scripts/line-hello/${name}.png`)));
const mark = await pub('/brand/logo01-v1/symbol-white.svg');
const pose = (name: string) => pub(`/line/mascot-v6-${name}.png`);

const phone = (style: string) => `<div class="phone" style="${style}"><img src="${board}" alt=""></div>`;
const paper = (src: string, style: string) => `<div class="paper" style="${style}"><img src="${src}" alt=""></div>`;

// One day with เลขา, on real photographs (owner, 2026-12-24, of the drawn sun behind the set before: "ไม่ชอบพื้นหลังแบบนี้", then their pick of three: "ค",
// ภาพถ่ายจริงแบบปกบอร์ด). The app's own board covers, from the desk in the morning to the evening sea, darkened only where the words stand, so the
// one thing to look at stays bright. Prompt, as on every other LINE picture.
const covers = async (name: string) => pub(`/board-covers/${name}-1100.webp`);
const PICTURES: Record<keyof typeof HELLO_PICTURES, { photo?: string; at?: string; time?: string; html: string }> = {
  // The squirrel stands on the desk of the photograph, the sun behind it; the words are on the front of the desk, under it: with LINE's menu
  // open the lower part of the card is what a newcomer sees first.
  welcome: { html: `
    <img class="desk" src="${await pub('/board-covers/seadesk.webp')}" alt=""><div class="front"></div>
    <div class="brand"><img src="${mark}" alt=""><span>Krarok</span></div>
    <div class="foot" style="left:135px;top:191px;width:116px"></div>
    <img class="pose" src="${await pose('working')}" alt="" style="left:117px;top:51px;width:152px">
    <h1>ยินดีต้อนรับครับ</h1>` },
  say: { photo: await covers('seacafe'), at: '50% 60%', time: '09:00', html: `
    <h2>พิมพ์บอกครั้งเดียว<br>เลขาบันทึกงานให้</h2>
    <div class="me" style="top:146px;right:20px">รับงานตัดคลิปโปรโมต ร้านกาแฟดี<br>9,000 ส่งวันนี้ 4 โมงครึ่ง</div>
    <div class="lay" id="saved" style="left:32px;top:216px;transform:scale(.53);transform-origin:0 0">${saved}</div>` },
  board: { photo: await covers('lake'), at: '50% 50%', time: '12:00', html: `
    <h2>งานทั้งหมด<br>อยู่บนบอร์ดเดียว</h2>
    ${phone('left:80px;top:152px;width:200px;height:440px')}` },
  remind: { photo: await covers('road'), at: '50% 60%', time: '16:30', html: `
    <h2>ถึงเวลาส่งงาน<br>เลขาเตือนให้</h2>
    <div class="lay" style="left:24px;top:150px;transform:scale(1.04);transform-origin:0 0">${alarm}</div>
 <div class="foot" style="right:44px;top:425px;width:118px"></div>
    <img class="pose" src="${await pose('reminder')}" alt="" style="right:18px;top:262px;width:168px">` },
  papers: { photo: await covers('dusk'), at: '50% 60%', time: '18:00', html: `
    <h2>ใบเสนอราคา ใบแจ้งหนี้<br>ใบเสร็จ ออกในแชท</h2>
    ${paper(quote, 'left:34px;top:196px;width:150px;transform:rotate(-8deg)')}
    ${paper(bill, 'right:34px;top:196px;width:150px;transform:rotate(8deg)')}
    ${paper(receipt, 'left:92px;top:166px;width:176px')}` },
};

const page = (name: keyof typeof HELLO_PICTURES) => {
  const { width, height } = HELLO_PICTURES[name], { photo, at = '50% 50%', time, html } = PICTURES[name];
  const shade = 'rgba(40,14,4,.76),rgba(40,14,4,.52) 32%,rgba(40,14,4,.04) 62%';
  return `<!doctype html><html lang="th"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Prompt:wght@500;600;700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}img{display:block}
#pic{position:relative;overflow:hidden;width:${width}px;height:${height}px;background:#3D1709;color:#FFFFFF;font-family:Prompt,sans-serif}
.desk{position:absolute;left:-437px;top:0;height:216px;width:auto;max-width:none}
.front{position:absolute;inset:0;background:linear-gradient(180deg,rgba(40,14,4,.4),rgba(40,14,4,0) 30%,rgba(40,14,4,0) 68%,rgba(84,34,10,.9) 79%,#4A1D08 82%,#2C0F03)}
.foot{position:absolute;height:14px;border-radius:50%;background:rgba(30,8,0,.5);filter:blur(5px)}
.back,.shade{position:absolute;inset:0;width:100%;height:100%}.back{object-fit:cover;object-position:${at}}.shade{background:linear-gradient(180deg,${shade})}
h2{position:absolute;left:24px;top:50px;right:12px;font-size:30px;line-height:1.36;font-weight:700;letter-spacing:-.2px}
h1{position:absolute;left:0;right:0;top:200px;text-align:center;font-size:42px;line-height:1.4;font-weight:700;letter-spacing:-.4px}
.brand{position:absolute;left:0;right:0;top:16px;display:flex;align-items:center;justify-content:center;gap:7px;font-weight:600;font-size:16px;line-height:1.4}.brand img{width:21px;height:21px}
.top{position:absolute;left:24px;right:24px;top:20px;display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:15px;line-height:1.4;font-variant-numeric:tabular-nums}.top span{display:flex;align-items:center;gap:6px}.top img{width:19px;height:19px}
.lay{position:absolute;color:#111;font-family:-apple-system,'SF Pro Text',Thonburi,sans-serif}
.lay>*{box-shadow:0 22px 44px -14px rgba(50,14,0,.55)}
.me{position:absolute;padding:11px 16px;border-radius:20px;background:#8DE055;color:#111;font:400 16px/1.45 -apple-system,'SF Pro Text',Thonburi,sans-serif;box-shadow:0 18px 34px -14px rgba(50,14,0,.5)}
.phone{position:absolute;padding:6px;border-radius:34px;background:#15110F;overflow:hidden;box-shadow:0 30px 54px -18px rgba(50,14,0,.6)}
.phone img{width:100%;border-radius:28px}
.paper{position:absolute;border-radius:6px;overflow:hidden;background:#FFFFFF;box-shadow:0 22px 40px -14px rgba(30,8,0,.6)}
.paper img{width:100%}
.pose{position:absolute;filter:drop-shadow(0 12px 14px rgba(30,8,0,.38))}.lf6-sr{display:none}.lay .lf6-bubble{max-width:none}.lay .lf6-bubble>*{position:relative}
</style></head><body><div id="pic">${photo ? `<img class="back" src="${photo}" alt=""><div class="shade"></div>` : ''}${time ? `<div class="top"><span><img src="${mark}" alt="">Krarok</span><span>${time}</span></div>` : ''}${html}</div></body></html>`;
};

const out = resolve(`frontend/public/line/${LINE_HELLO}`);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
await Promise.all((Object.keys(HELLO_PICTURES) as (keyof typeof HELLO_PICTURES)[]).map(async name => {
  const { width, height, scale } = HELLO_PICTURES[name];
  const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await tab.setContent(page(name), { waitUntil: 'networkidle' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.locator('#pic').screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 });
}));
await browser.close();
console.log(`written to ${out}`);
