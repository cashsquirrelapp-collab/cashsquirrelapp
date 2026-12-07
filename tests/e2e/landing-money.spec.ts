import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// A free feature on the landing (owner, 2026-10-29): the calendar section in both of the app's views, the calendar and the
// timeline that lists the jobs down the months; it says it is free, and nothing covers any text in it at any size. The
// spending page beside it went on 2026-12-08 (owner: say each thing once; the chat stage's จด shows spending), and the
// landing is Thai only since the same day.

async function open(page: Page, { width = 1440, height = 900, motion = false } = {}) {
  await page.emulateMedia({ reducedMotion: motion ? 'no-preference' : 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(page.locator('.cl-feat.is-calendar .cl-views')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

/** Brings a part of the page to just under the top bar, scrolling the way a visitor does so the reveals play. */
async function scrollToPart(page: Page, selector: string) {
  await page.evaluate(async sel => {
    const target = () => document.querySelector(sel)!.getBoundingClientRect().top + scrollY - 110;
    for (let y = window.scrollY; y < target(); y += 400) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 30)); }
    window.scrollTo(0, target());
  }, selector);
  await page.waitForTimeout(400);
}

test('the calendar section shows both views: the calendar, then the timeline with the jobs listed down; a press keeps one', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, { motion: true });
  const views = page.locator('.cl-views');
  await scrollToPart(page, '.cl-views');
  const calendar = page.getByRole('button', { name: 'ปฏิทิน' });
  const timeline = page.getByRole('button', { name: 'ไทม์ไลน์' });
  await expect(calendar).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: /ปฏิทินเดือนตุลาคม/ })).toBeVisible();
  const before = await page.locator('.cl-feat.is-calendar').boundingBox();
  // after the calendar's paydays have landed, the timeline takes its turn, in the same space
  await expect(timeline).toHaveAttribute('aria-pressed', 'true', { timeout: 12_000 });
  await expect(page.getByRole('img', { name: /ไทม์ไลน์ที่เรียงงานลงมา/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /ปฏิทินเดือนตุลาคม/ })).toHaveCount(0); // hidden, not left behind it
  expect((await page.locator('.cl-feat.is-calendar').boundingBox())?.height).toBe(before?.height);
  // the jobs in the app's order: due soon, then still to come, then received; November below October
  const rows = page.locator('.gl-tl-month.is-1 .gl-tl-row');
  await expect(rows).toHaveCount(5);
  await expect(rows.locator('.gl-tl-end em')).toHaveText(['ครบกำหนดชำระอีก 3 วัน', 'ครบกำหนดชำระอีก 9 วัน', 'ครบกำหนดชำระอีก 17 วัน', 'รับแล้ว ✓ 3 ต.ค.', 'รับแล้ว ✓ 10 ต.ค.']);
  await expect(page.locator('.gl-tl-month.is-1 .gl-tl-sum')).toContainText('฿38,500'); // the calendar's month total
  await expect(page.locator('.gl-tl-month.is-2 h4')).toHaveText('พฤศจิกายน 2569');
  // the list moves up to November and stops on a row's edge
  await page.waitForTimeout(5600);
  const cut = await page.evaluate(() => {
    const frame = document.querySelector('.gl-tl-window')!.getBoundingClientRect();
    return [...document.querySelectorAll('.gl-tl-row, .gl-tl-month > h4')].map(el => el.getBoundingClientRect()).filter(r => r.top < frame.top && r.bottom > frame.top).length;
  });
  expect(cut).toBe(0);
  await expect(page.locator('.gl-tl-month.is-2 .gl-tl-row').first()).toBeInViewport();
  // a visitor's press keeps that view: no more turns
  await calendar.click();
  await expect(calendar).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(10_500);
  await expect(calendar).toHaveAttribute('aria-pressed', 'true');
  await expect(views).toHaveAttribute('data-view', 'calendar');
});

test('the feature pages in order, the calendar free: documents, the sign-off link, the calendar, the vault', async ({ page }) => {
  await open(page);
  const order = await page.evaluate(() => [...document.querySelectorAll('.cl-feat')].map(el => el.classList[1]));
  // the sign-off link joined after the documents on 2026-12-08
  expect(order).toEqual(['is-docs', 'is-sign', 'is-calendar', 'is-vault']);
  await expect(page.locator('.cl-feat.is-calendar .cl-tier')).toHaveText('ใช้ฟรี');
  await expect(page.locator('.cl-feat.is-calendar .cl-tier.is-pro')).toHaveCount(0);
});

for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [430, 932], [390, 844], [320, 568]] as const) {
  test(`at ${width}×${height} nothing covers any text in either view`, async ({ page }) => {
    await open(page, { width, height });
    await scrollToPart(page, '.cl-views');
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.getByRole('button', { name: 'ไทม์ไลน์' }).click();
    await expect(page.getByRole('img', { name: /ไทม์ไลน์ที่เรียงงานลงมา/ })).toBeVisible();
    expect(await textOverlapIssues(page)).toEqual([]);
    await scrollToPart(page, '.cl-feat.is-calendar .cl-feat-text');
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
