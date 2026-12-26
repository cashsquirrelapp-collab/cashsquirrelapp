import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GUIDES } from '../shared/guides.js';
import { SECTIONS } from '../shared/founderStory.js';
import { SEO_PAGES, withSeoPage } from '../shared/seo.js';
import { seoBody } from '../shared/seoBody.js';

// The words sent inside each public page (owner, 2026-10-31: "ทำให้เสร็จ" after the site could not be found): the
// same words the page shows, inside #root where the app replaces them, hidden for their first 2 seconds.

const indexHtml = fs.readFileSync('frontend/index.html', 'utf8');
const text = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('the home page arrives with its heading, the owner\'s description, what the app does and the way to the guides', () => {
  const html = withSeoPage(indexHtml, '/');
  assert.equal((html.match(/id="root"/g) || []).length, 1);
  assert.match(html, /<div id="root"><style>#ssr\{/);
  const words = text(html);
  // the headline as the page shows it since 2026-12-23 (two short lines), and the rest of the old one in the line under it
  assert.ok(words.includes('ผู้ช่วยจัดการงานของฟรีแลนซ์'));
  assert.ok(words.includes('ดูแลตั้งแต่รับงานจนเงินเข้าบัญชี'));
  assert.ok(words.includes(SEO_PAGES['/'].description));
  // The page itself says Krarok only (owner, 2026-12-11); the old name stays only in the search data's alternateName.
  const page = text(html.slice(html.indexOf('<div id="root">')).replace(/<script[\s\S]*?<\/script>/g, ''));
  assert.ok(page.includes('Krarok') && !page.includes('กระรอกตุนเงิน'));
  for (const guide of GUIDES) assert.ok(html.includes(`<a href="${guide.path}">`), guide.path);
  assert.ok(html.includes('<a href="/founder">'));
});

test('what the home block says the app does is what the landing says', () => {
  const landing = ['v5/CleanLanding.tsx', 'v7/Story.tsx', 'v7/BigBoard.tsx'].map(file => fs.readFileSync(`frontend/src/features/marketing/${file}`, 'utf8')).join('\n');
  // The questions were brought up to date on 2026-12-09 (three plans, LINE sign-up, every document's client link).
  for (const said of ['ใบกำกับภาษี', 'ไม่ต้องใช้บัตร', 'สมัครด้วย LINE, Google, Facebook หรืออีเมล', 'ฟรีแลนซ์ ครีเอเตอร์ ติวเตอร์ และผู้ที่รับงานจากลูกค้าหลายราย',
    'ใช้เลขากระรอกใน LINE ได้', 'เลขาเตือนส่งงานและเงินเข้าทุกเช้า', 'ทุกฉบับมีลิงก์ให้ลูกค้าเปิดดูหรือเซ็นยืนยันได้ทันที',
    // the day in the order of the work (owner, 2026-12-22: managing jobs first, money as the end of the same story)
    'เลขาบันทึกงานและยอดเงิน พร้อมตั้งการแจ้งเตือนกำหนดส่งใน LINE', 'ติดตามงานได้ 4 มุมมอง', 'ข้อมูลตรงกันทุกอุปกรณ์ ใช้ได้ทุกแพ็กเกจ', 'สร้าง QR พร้อมยอดชำระในแชต แล้วส่งต่อให้ลูกค้าได้ทันที', 'เลขาบันทึกยอดที่ได้รับจริงและภาษีหัก ณ ที่จ่ายให้ครบถ้วน', 'ส่งภาพหนังสือรับรอง 50 ทวิในแชต เลขาจัดเก็บไว้กับงานที่เกี่ยวข้อง']) {
    assert.ok(landing.includes(said), `the landing says: ${said}`);
  }
});

test('each guide arrives whole: every heading, every list item, every rate', () => {
  for (const guide of GUIDES) {
    const words = text(seoBody(guide.path));
    assert.ok(words.includes(guide.title), guide.slug);
    for (const section of guide.sections) {
      assert.ok(words.includes(section.title), `${guide.slug}: ${section.title}`);
      for (const block of section.blocks) {
        const pieces = block.kind === 'list' || block.kind === 'krarok' ? block.items : block.kind === 'table' ? block.rows.flat() : block.kind === 'example' ? block.lines : [block.text];
        for (const piece of pieces) assert.ok(words.includes(piece.replace(/\*\*/g, '')), `${guide.slug}: ${piece.slice(0, 30)}`);
      }
    }
    assert.ok(!seoBody(guide.path).includes('**'));
  }
});

test('the founder\'s story arrives with every part; the guide list with every guide', () => {
  const founder = text(seoBody('/founder'));
  for (const section of SECTIONS) assert.ok(founder.includes(section.title.th), section.title.th);
  assert.ok(!founder.includes('พื้นที่สำหรับรูป'));
  const list = text(seoBody('/guides'));
  for (const guide of GUIDES) assert.ok(list.includes(guide.title));
});

test('the block is hidden at first and only shows when the app never starts; other pages get none', () => {
  assert.match(seoBody('/'), /opacity:0;animation:ssr-show 0s linear 2s forwards/);
  for (const path of ['/login', '/dashboard', '/app']) assert.equal(seoBody(path), '');
  assert.equal(withSeoPage(indexHtml, '/dashboard'), indexHtml);
  assert.ok(!withSeoPage(indexHtml, '/login').includes('id="ssr"'));
  // The app mounts with createRoot, which clears whatever is inside #root on its first render (app/boot.tsx, started by
  // main.tsx as the page loads).
  assert.match(fs.readFileSync('frontend/src/app/boot.tsx', 'utf8'), /createRoot\(document\.getElementById\('root'\)!\)\.render\(/);
  assert.match(fs.readFileSync('frontend/src/main.tsx', 'utf8'), /^start\(\{ onLanding, session \}\);$/m);
});
