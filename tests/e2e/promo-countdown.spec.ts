import { expect, test } from '@playwright/test';
import { PRO_MONTH_REGULAR_FROM, formatBaht, proPriceParts } from '../../shared/proPricing';

// The landing since 2026-10-29 (features/marketing/v5): while an offer runs, the countdown sits in the closing card as four
// glass tiles; when it ends the countdown goes. The landing is Thai only since 2026-12-08, and since 2026-11-16 the prices
// are the Free, Plus and Pro cards in #pricing (from shared/proPricing.ts; their prices are checked in app.spec.ts).
test('landing countdown is readable on phones and goes when the offer ends', async ({ page }) => {
  await page.clock.setFixedTime(PRO_MONTH_REGULAR_FROM - 90061000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth', route => route.fulfill({ json: { session: null } }));
  await page.goto('/');
  const close = page.locator('.cl-final');
  const timer = close.getByRole('timer');
  await expect(timer).toHaveAttribute('data-seconds-left', '90061');
  await expect(close.getByText(`ดีลพิเศษ Pro ${formatBaht(proPriceParts('month', PRO_MONTH_REGULAR_FROM - 90061000).price)} หมดใน`, { exact: true })).toBeVisible();
  await expect(timer).toHaveAccessibleName('เวลาที่เหลือ 1 วัน 1 ชั่วโมง 1 นาที 1 วินาที');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await timer.scrollIntoViewIfNeeded();
    expect(await timer.evaluate(node => {
      const box = node.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth;
    })).toBe(true);
    const cells = await timer.locator(':scope > span').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, fits: node.scrollWidth <= node.clientWidth };
    }));
    expect(cells).toHaveLength(4);
    expect(cells.every(cell => cell.fits && Math.abs(cell.top - cells[0].top) < 1)).toBe(true);
    for (let i = 1; i < cells.length; i++) expect(cells[i].left).toBeGreaterThan(cells[i - 1].right);
  }
  await page.clock.setFixedTime(PRO_MONTH_REGULAR_FROM);
  await expect(timer).toHaveCount(0);
  await page.reload();
  await expect(close).toBeVisible();
  await expect(timer).toHaveCount(0);
});
