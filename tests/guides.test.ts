import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GUIDES, GUIDES_PATH, guideDate } from '../shared/guides.js';
import { PLAN_LIMITS, spaceLabel } from '../shared/plans.js';
import { SEO_PAGES, SHARE_IMAGE, seoHead } from '../shared/seo.js';
import { sitemapXml } from '../shared/sitemap.js';
import { FREE_DOCUMENT_LIMIT } from '../backend/src/services/documentQuota.js';

// The guides on the website (owner, 2026-10-31): every figure matches the verified accounting knowledge and the app's own
// limits, what each plan gives is what shared/plans.ts says today, no vendor names or free trial, and every guide is in the
// search data and the sitemap with its own title and its true dates.

const words = (guide: (typeof GUIDES)[number]) => [guide.title, guide.lead, guide.description, guide.summary,
  ...guide.sections.flatMap(section => [section.title, ...section.blocks.flatMap(block => {
    switch (block.kind) {
      case 'p': case 'note': return [block.text];
      case 'list': case 'krarok': return block.items;
      case 'example': return [block.title, ...block.lines];
      case 'table': return [...block.head, ...block.rows.flat(), block.note || ''];
    }
  })])];
const all = GUIDES.flatMap(words);
const knowledge = fs.readFileSync('backend/src/ai/accounting/knowledge.ts', 'utf8');

test('every guide has its own path, title and description, in the search data and the sitemap', () => {
  const sitemap = sitemapXml();
  assert.ok(sitemap.includes(`<loc>https://krarok.com${GUIDES_PATH}</loc>`));
  assert.equal(new Set(GUIDES.map(guide => guide.path)).size, GUIDES.length);
  assert.equal(new Set(GUIDES.map(guide => guide.seoTitle)).size, GUIDES.length);
  for (const guide of GUIDES) {
    assert.equal(guide.path, `${GUIDES_PATH}/${guide.slug}`);
    assert.deepEqual(SEO_PAGES[guide.path], { title: guide.seoTitle, description: guide.description, updated: guide.updated });
    assert.ok(sitemap.includes(`<loc>https://krarok.com${guide.path}</loc>\n    <lastmod>${guide.updated}</lastmod>`), guide.path);
    assert.ok(guide.published <= guide.updated, guide.slug);
    assert.ok(guide.description.length <= 170, `${guide.slug}: description fits a search result`);
    const head = seoHead(guide.path);
    assert.match(head, /"@type":"Article"/);
    assert.ok(head.includes(`"datePublished":"${guide.published}T00:00:00+07:00","dateModified":"${guide.updated}T00:00:00+07:00"`), guide.slug);
    assert.ok(head.includes(`<link rel="canonical" href="https://krarok.com${guide.path}" />`));
  }
});

test('the withholding rates in the 50 ทวิ guide are the verified ones', () => {
  const table = GUIDES.find(guide => guide.slug === 'wht-50-tawi')!.sections.flatMap(section => section.blocks).find(block => block.kind === 'table');
  assert.ok(table && table.kind === 'table');
  const inKnowledge: Record<string, string> = { 'ค่ารางวัล': 'รางวัล', 'ค่าขนส่ง (ไม่รวมขนส่งสาธารณะ)': 'ค่าขนส่ง' };
  for (const [name, rate] of table.rows) {
    const said = inKnowledge[name] || name;
    assert.ok(knowledge.includes(`${said} ${rate}`), `${name} ${rate} is in the accounting knowledge`);
  }
  assert.ok(knowledge.includes('ท.ป.4/2528') && all.some(text => text.includes('ท.ป.4/2528')));
  assert.ok(knowledge.includes('ใช้อัตราลด 1%') && all.some(text => text.includes('อัตราลดเหลือ 1%')));
  // The 1% rule's dates are the regulation's, in the guide and in what เลขา knows (กฎกระทรวง ฉบับที่ 402, read 2026-12-24).
  assert.ok(knowledge.includes('ตั้งแต่ 1 ม.ค. 2569 ถึง 31 ธ.ค. 2570 (กฎกระทรวง ฉบับที่ 402'));
  assert.ok(all.some(text => text.includes('ตั้งแต่ 1 มกราคม 2569 ถึง 31 ธันวาคม 2570 ตามกฎกระทรวง ฉบับที่ 402')));
  // The example: 3% of 10,000 is 300, leaving 9,700.
  assert.ok(all.some(text => text.includes('3% = 300 บาท')) && all.some(text => text.includes('9,700 บาท')));
});

test('the app\'s own limits and the pricing example are right', () => {
  assert.ok(all.some(text => text.includes(`${FREE_DOCUMENT_LIMIT} ฉบับต่อเดือน`)), 'the free document limit');
  assert.equal(PLAN_LIMITS.free.documentsPerMonth, FREE_DOCUMENT_LIMIT);
  assert.deepEqual([PLAN_LIMITS.plus.documentsPerMonth, PLAN_LIMITS.pro.documentsPerMonth], [null, null]);
  assert.ok(all.some(text => text.includes('แพ็กเกจ Plus และ Pro ไม่จำกัด')), 'documents without a limit');
  const space = { free: spaceLabel(PLAN_LIMITS.free.vaultBytes), plus: spaceLabel(PLAN_LIMITS.plus.vaultBytes), pro: spaceLabel(PLAN_LIMITS.pro.vaultBytes) };
  assert.ok(all.some(text => text.includes(`แพ็กเกจฟรี ${space.free} Plus ${space.plus} Pro ${space.pro}`)), 'the room in the vault');
  assert.ok(all.some(text => text.includes(`แพ็กเกจฟรีเก็บได้ ${space.free}`)), 'the free room in the vault');
  assert.ok(!all.some(text => /\d+ ไฟล์/.test(text)), 'the vault is counted by its size, not by files');
  assert.ok(all.some(text => text.includes('7,000 ÷ (1 − 0.30) = 10,000')));
  assert.equal(Math.round(7000 / (1 - 0.3)), 10000);
  assert.equal(7000 * 1.3, 9100);
});

test('what each plan gives is what the plans say today; no vendor names, no free trial', () => {
  // เลขา works on every plan, in the app and in LINE; the morning reminders and the 50 ทวิ follow-up are Plus's and Pro's.
  assert.deepEqual([PLAN_LIMITS.free.dailyReminders, PLAN_LIMITS.plus.dailyReminders, PLAN_LIMITS.pro.dailyReminders], [false, true, true]);
  assert.deepEqual([PLAN_LIMITS.free.proReminders, PLAN_LIMITS.plus.proReminders, PLAN_LIMITS.pro.proReminders], [false, true, true]);
  for (const text of all) {
    if (/ทุกเช้า|ทุกต้นเดือน/.test(text)) assert.match(text, /สมาชิก Plus และ Pro/, text);
    // LINE sends reminders by itself to Plus and Pro only; the ones a person sets (ตั้งเตือน) are every plan's.
    if (/LINE/.test(text) && /เตือน|แจ้ง(?!หนี้)/.test(text) && !/ตั้งเตือน/.test(text)) assert.match(text, /Plus และ Pro/, text);
    // Nothing in the guides is Pro's alone: a sentence naming Pro names Plus beside it.
    if (/Pro/.test(text)) assert.match(text, /Plus/, text);
    assert.doesNotMatch(text, /Gemini|Claude|Anthropic|OpenAI|Supabase|Cloudflare|Stripe|Vercel|ทดลองฟรี|ทดลองใช้ฟรี|\bAI\b/i, text);
  }
});

test('the share picture is a 1200×630 PNG and every public page names it', () => {
  const file = `frontend/public${new URL(SHARE_IMAGE.url).pathname}`;
  const png = fs.readFileSync(file);
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  for (const path of Object.keys(SEO_PAGES)) {
    // The founder's page shares as their own card (2026-11-01); every other page uses the site's picture.
    const image = SEO_PAGES[path].image?.url ?? SHARE_IMAGE.url;
    assert.ok(seoHead(path).includes(`<meta property="og:image" content="${image}" />`), path);
    assert.ok(seoHead(path).includes('<meta name="twitter:card" content="summary_large_image" />'), path);
  }
  // The founder's card: a 1200×630 JPEG (its size in the frame header).
  const card = fs.readFileSync(`frontend/public${new URL(SEO_PAGES['/founder'].image!.url).pathname}`);
  assert.deepEqual([card[0], card[1]], [0xff, 0xd8]);
  let at = 2;
  while (at < card.length && !(card[at] === 0xff && card[at + 1] >= 0xc0 && card[at + 1] <= 0xc3)) at += 2 + card.readUInt16BE(at + 2);
  assert.deepEqual([card.readUInt16BE(at + 7), card.readUInt16BE(at + 5)], [1200, 630]);
});

test('the landing footer links to the guides, and the app opens them', () => {
  assert.match(fs.readFileSync('frontend/src/features/marketing/v5/CleanLanding.tsx', 'utf8'), /<a href="\/guides">/);
  assert.match(fs.readFileSync('frontend/src/app/App.tsx', 'utf8'), /pathname === '\/guides' \|\| pathname\.startsWith\('\/guides\/'\)/);
});

test('the page shows the day a guide last changed, in words', () => {
  assert.equal(guideDate('2026-12-24'), '24 ธันวาคม 2569');
  assert.equal(guideDate('2027-01-05'), '5 มกราคม 2570');
  for (const guide of GUIDES) assert.match(guideDate(guide.updated), /^\d{1,2} \S+ 25\d\d$/);
});
