import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The landing's questions (owner, 2026-12-09: "อัปเดตข้อมูลในตรงคำถามที่พบบ่อยด้วย"): and since 3 Jan 2570 the free website and Pro,
// with the figures shared/plans.ts gives, LINE said to be in Pro, paying by scan without a card, and every document's client link. Every answer opens without covering any text, on computers and on phones.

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
    'Krarok เหมาะกับใคร?', 'Krarok มีค่าใช้จ่ายหรือไม่?', 'แบบฟรีกับ Pro ต่างกันอย่างไร?', 'ชำระค่า Pro อย่างไร?', 'แบบฟรีแจ้งเตือนได้หรือไม่?', 'ออกใบเสนอราคาได้หรือไม่?', 'เชื่อมต่อ LINE อย่างไร?', 'ยกเลิก Pro ได้หรือไม่?',
  ]);
  for (const summary of await faq.locator('summary').all()) await summary.click();
  await expect(item('Krarok มีค่าใช้จ่ายหรือไม่?')).toContainText('ใช้บนเว็บได้ฟรี สมาชิกใหม่ใช้ Pro ได้ครบทุกอย่าง 7 วันโดยไม่ต้องใช้บัตร');
  const plans = item('แบบฟรีกับ Pro ต่างกันอย่างไร?').locator('.cl-faq-a p');
  await expect(plans).toContainText('ออกเอกสารเดือนละ 10 ฉบับ และเชื่อม Google Sheets ไม่รวม LINE และการคุยกับเลขา');
  await expect(plans).toContainText('จ่ายรายเดือน ฿169');
  await expect(item('ชำระค่า Pro อย่างไร?')).toContainText('สแกน QR พร้อมเพย์จ่ายทีละเดือนได้ ไม่ต้องผูกบัตร');
  await expect(item('เชื่อมต่อ LINE อย่างไร?')).toContainText('LINE อยู่ในแพ็กเกจ Pro และช่วงทดลอง');
  await expect(faq).not.toContainText(/Plus|฿188|฿99|฿69/);
  await expect(plans.locator('.cl-faq-line > b')).toHaveText(['ฟรี', 'Pro']); // one line for each plan, its name first
  await expect(faq).not.toContainText('5 ไฟล์');
  await expect(item('ออกใบเสนอราคาได้หรือไม่?')).toContainText('ทุกฉบับมีลิงก์ให้ลูกค้าเปิดดูหรือเซ็นยืนยันได้ทันที');
  await expect(item('ยกเลิก Pro ได้หรือไม่?')).toContainText('ปิดการต่ออายุได้ที่หน้าแพ็กเกจ');
  await faq.scrollIntoViewIfNeeded();
  await plans.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath(`${label}-faq.png`) });
  expect(await textOverlapIssues(page)).toEqual([]);
});
