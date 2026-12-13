// The LINE plan cards as pictures in the CI typeface (owner, 2026-12-14: "อยากได้ฟอนต์ของเรา ... เรียบหรูมากกว่า"). LINE writes
// a card's words in the phone's own font, so each plan's card (backend/src/services/lineUpgrade.ts planCardFacts: the same
// words and prices the card would write) is drawn here in Prompt, as the app, with เลขากระรอก in the plan's outfit (the app's
// own pictures, never redrawn).
// Run after a price, limit or word on the cards changes (tests/line-upgrade.test.ts fails until then):
//   PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/render-line-plan-cards.mts
// Writes frontend/public/line/plan-cards/<tier>-<hash>.png (a new name whenever the words change, so LINE, which keeps pictures
// by address, shows the new one) and backend/src/services/linePlanCardImages.ts.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

process.env.APP_URL ||= 'https://krarok.com';
const { PLAN_CARD_HIGHLIGHT, PLAN_CARD_LOOKS, planCardFacts, planCardWords } = await import('../backend/src/services/lineUpgrade.ts');
const { PLAN_PITCH } = await import('../shared/planPitch.ts');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const icons = await import('lucide-react');

// Icons from the app's own set (lucide-react), drawn in the words' colour.
type IconName = 'Crown' | 'Flame' | 'Sprout' | 'Coffee' | 'BadgeCheck' | 'Sparkles' | 'AlarmClock' | 'ReceiptText' | 'FileText' | 'Archive';
const icon = (name: IconName, size: number, stroke = 2) =>
  renderToStaticMarkup(createElement((icons as unknown as Record<string, React.FC<Record<string, unknown>>>)[name], { size, strokeWidth: stroke, 'aria-hidden': true }));
const RIBBON_ICON: Record<'pro' | 'plus' | 'free', IconName> = { pro: 'Crown', plus: 'Flame', free: 'Sprout' };
const ROW_ICON: IconName[] = ['AlarmClock', 'ReceiptText', 'FileText', 'Archive'];

const FOLDER = '/line/plan-cards';
// Bump when the look changes without the words changing, so LINE fetches the new pictures.
const LOOK = 3;
const WIDTH = 300; // a mega bubble's width in LINE
const SCALE = 3;
const out = resolve('frontend/public', FOLDER.slice(1));
await mkdir(out, { recursive: true });

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rowsOf = (words: string) => (JSON.parse(words) as { rows: [string, string][] }).rows;

function page(facts: ReturnType<typeof planCardFacts>[number], outfit: string, height = 0) {
  const look = PLAN_CARD_LOOKS[facts.tier];
  const special = PLAN_CARD_HIGHLIGHT[facts.tier];
  const dark = facts.tier === 'pro';
  const rows = rowsOf(planCardWords(facts)).map(([label, value], index) =>
    `<div class="row"><span class="label"><i>${icon(ROW_ICON[index], 15, 1.8)}</i>${esc(label)}</span><b class="${value === 'ไม่จำกัด' ? 'hi' : ''}">${esc(value)}</b></div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
html,body{background:transparent}
#card{width:${WIDTH}px;font-family:'Prompt',sans-serif;color:${look.ink};background:linear-gradient(180deg,${look.card.start},${look.card.end});
  position:relative;overflow:hidden;font-feature-settings:'tnum';display:flex;flex-direction:column;min-height:${height}px}
#card::before{content:'';position:absolute;inset:0;pointer-events:none;opacity:${dark ? '.07' : '.10'};
  background-image:radial-gradient(${dark ? '#FFD166' : '#C24A16'} .7px,transparent .8px);background-size:9px 9px}
.top{position:relative;padding:8px 8px 12px}
.frame{border:1px solid ${look.frame};border-radius:18px;padding-bottom:6px;${dark ? 'box-shadow:inset 0 0 0 3px #FFD1660F;' : ''}}
.hero{position:relative;height:138px;padding:16px 16px 0}
.glow{position:absolute;right:12px;top:12px;width:108px;height:108px;border-radius:50%;background:${look.glow}}
.hero img{position:absolute;right:4px;top:4px;width:124px;height:124px;object-fit:contain}
.words{position:relative;width:60%}
.ribbon{display:inline-flex;align-items:center;gap:5px;padding:4px 14px 5px 11px;border-radius:999px;background:${look.ribbon};color:${look.ribbonInk};font-weight:600;font-size:15px;line-height:1.3;letter-spacing:.2px}
.lead{margin-top:9px;font-size:11.5px;font-weight:500;color:${look.accent};line-height:1.35}
.name{font-size:38px;font-weight:600;letter-spacing:-.5px;line-height:1.1;margin-top:2px}
.box{margin:0 12px;border-radius:14px;background:${look.box};border:1px solid ${look.boxLine};padding:11px 12px 12px}
.box h3{font-size:13.5px;font-weight:600;line-height:1.35;display:flex;align-items:center;gap:6px}
.box h3 svg{color:${look.accent};flex:none}
.box p{margin-top:4px;font-size:11.5px;font-weight:300;line-height:1.55;color:${look.soft};white-space:pre-line}
.rows{padding:4px 14px 0}
.row{display:flex;justify-content:space-between;align-items:center;padding:7px 0;font-size:13px}
.row+.row{border-top:1px solid ${look.line}}
.row span{color:${look.soft};font-weight:300}
.row .label{display:flex;align-items:center;gap:8px}
.row i{display:flex;width:24px;height:24px;border-radius:7px;align-items:center;justify-content:center;background:${look.glow};color:${look.accent};flex:none}
svg{display:block;flex:none}
.row b{font-weight:500}
.row b.hi{color:${look.accent};font-weight:600}
.panel{position:relative;background:${look.panel};padding:14px 16px 14px;flex:1;display:flex;flex-direction:column;align-items:flex-start}
.panel>.button,.panel>.note{align-self:stretch}
.panel>.button{margin-top:auto}
.panel>:nth-last-child(3){margin-bottom:14px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:5px 15px 6px 12px;border-radius:999px;background:${look.chip};color:${look.chipInk};font-size:16px;line-height:1.3;font-weight:600}
.price{display:flex;align-items:baseline;gap:6px;margin-top:10px}
.price .was{font-size:14px;color:${look.soft};text-decoration:line-through;font-weight:300}
.price .now{font-size:40px;font-weight:600;letter-spacing:-.8px;line-height:1}
.price .per{font-size:13px;color:${look.soft};font-weight:300}
.year{margin-top:6px;font-size:11.5px;color:${look.soft};font-weight:300}
.year b{font-weight:500;color:${look.ink}}
.button{height:44px;border-radius:10px;background:#C24A16;color:#fff;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:500;letter-spacing:.2px}
.note{margin-top:9px;text-align:center;font-size:9.5px;color:${look.soft};font-weight:300}
</style></head><body><div id="card">
<div class="top"><div class="frame">
  <div class="hero"><div class="glow"></div><img src="${outfit}" alt="">
    <div class="words"><span class="ribbon">${icon(RIBBON_ICON[facts.tier], 15, 2.2)}${esc(facts.ribbon)}</span><div class="lead">${esc(PLAN_PITCH[facts.tier].lead)}</div><div class="name">${esc(facts.name)}</div></div>
  </div>
  <div class="box"><h3>${icon('Sparkles', 15, 2)}${esc(special.title)}</h3><p>${esc(special.lines)}</p></div>
  <div class="rows">${rows}</div>
</div></div>
<div class="panel">
  <span class="chip">${icon(facts.tier === 'free' ? 'BadgeCheck' : 'Coffee', 17, 2.2)}${esc(facts.chip)}</span>
  <div class="price">${facts.was ? `<span class="was">${esc(facts.was)}</span>` : ''}<span class="now">${esc(facts.price)}</span>${facts.per ? `<span class="per">${esc(facts.per)}</span>` : ''}</div>
  ${facts.year ? `<div class="year">${esc(facts.year)}</div>` : ''}
  <div class="button">${esc(facts.button.label)}</div>
  <div class="note">${esc(facts.note)}</div>
</div>
</div></body></html>`;
}

const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
const made: Record<string, { file: string; width: number; height: number; words: string }> = {};
try {
  const tab = await browser.newPage({ viewport: { width: WIDTH, height: 1200 }, deviceScaleFactor: SCALE });
  const all = planCardFacts(new Date());
  const outfitOf = async (facts: (typeof all)[number]) => `data:image/png;base64,${(await readFile(resolve('frontend/public', PLAN_CARD_LOOKS[facts.tier].outfit.slice(1)))).toString('base64')}`;
  // Every card as tall as the tallest, so they line up side by side in LINE.
  let tallest = 0;
  for (const facts of all) {
    await tab.setContent(page(facts, await outfitOf(facts)), { waitUntil: 'networkidle' });
    await tab.evaluate(() => document.fonts.ready);
    tallest = Math.max(tallest, Math.ceil((await (await tab.$('#card'))!.boundingBox())!.height));
  }
  for (const facts of all) {
    const outfit = await outfitOf(facts);
    await tab.setContent(page(facts, outfit, tallest), { waitUntil: 'networkidle' });
    await tab.evaluate(() => document.fonts.ready);
    if (!await tab.evaluate(() => document.fonts.check("600 20px 'Prompt'", 'ก'))) throw new Error('Prompt did not load');
    const words = planCardWords(facts);
    const file = `${facts.tier}-${createHash('sha256').update(`${LOOK}:${words}`).digest('hex').slice(0, 10)}.png`;
    const card = (await tab.$('#card'))!;
    await card.screenshot({ path: resolve(out, file) });
    const box = (await card.boundingBox())!;
    made[facts.tier] = { file, width: Math.round(box.width * SCALE), height: Math.round(box.height * SCALE), words };
  }
} finally {
  await browser.close();
}
// Only the pictures in use stay.
const keep = new Set(Object.values(made).map(picture => picture.file));
for (const name of await readdir(out)) if (!keep.has(name)) await rm(resolve(out, name));

const lines = Object.entries(made).map(([tier, p]) => `  ${tier}: { file: '${p.file}', width: ${p.width}, height: ${p.height}, words: ${JSON.stringify(p.words)} },`);
await writeFile(resolve('backend/src/services/linePlanCardImages.ts'), `// Made by scripts/render-line-plan-cards.mts: each plan card as a picture in the CI typeface, and the words it shows.
export const LINE_PLAN_CARD_FOLDER = '${FOLDER}';
export const LINE_PLAN_CARD_IMAGES: Record<'pro' | 'plus' | 'free', { file: string; width: number; height: number; words: string }> = {
${lines.join('\n')}
};
`);
console.log(Object.fromEntries(Object.entries(made).map(([tier, p]) => [tier, `${p.file} ${p.width}×${p.height}`])));
