import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The landing's questions (owner, 2026-12-09: "อัปเดตข้อมูลในตรงคำถามที่พบบ่อยด้วย"): the three plans as they are now, with
// the figures shared/plans.ts gives (no more "Free เก็บไฟล์ได้ 5 ไฟล์" or Pro-only LINE), sign-up with LINE, and every
// document's client link. Every answer opens without covering any text, on computers and on phones.

async function open(page: Page, width: number, height: number) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(page.locator('#cl-faq')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: the questions tell the plans as they are now`, async ({ page }) => {
  await open(page, width, height);
  const faq = page.locator('#cl-faq');
  const item = (q: string) => faq.locator('details').filter({ has: page.locator('summary', { hasText: q }) });
  await expect(faq.locator('summary')).toHaveText([
    'Krarok เหมาะกับใคร?', 'เริ่มใช้งานฟรีได้หรือไม่?', 'Free, Plus และ Pro ต่างกันอย่างไร?', 'ออกใบเสนอราคาได้หรือไม่?', 'เชื่อมต่อ LINE อย่างไร?', 'ยกเลิก Plus หรือ Pro ได้หรือไม่?',
  ]);
  for (const summary of await faq.locator('summary').all()) await summary.click();
  await expect(item('เริ่มใช้งานฟรีได้หรือไม่?')).toContainText('สมัครด้วย LINE, Google, Facebook หรืออีเมล');
  const plans = item('Free, Plus และ Pro ต่างกันอย่างไร?').locator('.cl-faq-a p');
  await expect(plans).toContainText('ส่งบิลหรือสลิปให้เลขาอ่าน 10 ใบต่อเดือน ออกเอกสาร 10 ฉบับต่อเดือน พื้นที่เก็บไฟล์ 100 MB');
  await expect(plans).toContainText('อ่านบิล 50 ใบต่อเดือน พื้นที่ 1 GB');
  await expect(plans).toContainText('มีผู้ช่วยภาษีและรายงานกำไร พื้นที่ 5 GB');
  await expect(plans.locator('.cl-faq-line > b')).toHaveText(['Free', 'Plus', 'Pro']); // one line for each plan, its name first
  await expect(faq).not.toContainText('5 ไฟล์');
  await expect(item('ออกใบเสนอราคาได้หรือไม่?')).toContainText('ทุกฉบับมีลิงก์ให้ลูกค้าเปิดดูหรือเซ็นยืนยันได้ทันที');
  await expect(item('ยกเลิก Plus หรือ Pro ได้หรือไม่?')).toContainText('ปิดการต่ออายุได้ที่หน้าแพ็กเกจ');
  await faq.scrollIntoViewIfNeeded();
  await plans.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath(`${label}-faq.png`) });
  expect(await textOverlapIssues(page)).toEqual([]);
});
