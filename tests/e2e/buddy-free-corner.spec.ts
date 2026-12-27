import { expect, test, type Page } from '@playwright/test';
import { noRadar } from './radarVisit';
import { textOverlapIssues } from './textOverlap';

// The squirrel's bubbles never sit on the page (owner, 2026-12-22, "แก้เลย"): on a phone the hello covered รับเงิน on
// เงินรอรับ, and on the computer's jobs table the day's note covered the amounts. A bubble over the page's words or buttons
// waits, hidden, for a free corner; the note's 6 seconds only count once it can be seen. Synthetic data, no AI or payments.
// The clock is 22 Oct 2569 09:00 Bangkok.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'corner@example.com', role: 'admin', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const job = (id: string, over: Record<string, unknown>) => ({ id, name: id, type: 'Other', client: 'ลูกค้าตัวอย่าง', value: 4000, received: 0, pending: 4000, status: 'pending', paymentStatus: 'unpaid', creditTerm: 0, isPosted: true, postDate: '2026-10-01', payDate: '2026-10-19', note: '', ...over });
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function open(page: Page, width: number, height: number, path: string, jobs: Record<string, unknown>[]) {
  await page.clock.setFixedTime(new Date('2026-10-22T02:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' }); // the phone's hello stays up instead of coming and going
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  const snapshot = { jobs, expenses: [], goals: [], invoices: [], statuses: [], job_types: [],
    settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
    // The app's own once-a-day overdue dialog is off, so only the squirrel speaks.
    notif_settings: { enabled: false } };
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions }
    : { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2026-12-31T00:00:00Z' } } }));
  await page.setViewportSize({ width, height });
  await page.goto(noRadar(path));
}

/** The words or button drawn under the bubble (a grid of points across it), the squirrel itself left out; '' when free. */
const underBubble = (page: Page, selector: string) => page.locator(selector).evaluate(bubble => {
  const box = bubble.getBoundingClientRect(), own = bubble.closest('.asx-buddy')!;
  for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.25, 0.75]) {
    const under = document.elementsFromPoint(box.left + box.width * fx, box.top + box.height * fy).find(el => !own.contains(el));
    if (!under) continue;
    const control = under.closest('button, a[href], input, [role="button"]');
    if (control) return (control.textContent || control.getAttribute('aria-label') || 'control').trim().slice(0, 60);
    const words = [...under.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent!.trim()).join(' ').trim();
    if (words) return words.slice(0, 60);
  }
  return '';
});

test('phone: the hello waits while a card is under it, and says hello where the corner is free', async ({ page }) => {
  await open(page, 390, 844, '/receivables', [
    job('งานเลยกำหนด', { value: 12000, pending: 12000 }),
    job('งานรอรับ', { payDate: '2026-10-22' }),
    job('งานกำลังทำ', { value: 6000, pending: 6000, isPosted: false, postDate: '2026-10-27', payDate: null }),
  ]);
  await expect(page.getByRole('heading', { name: 'เงินรอรับ', exact: true })).toBeVisible();
  await expect(page.locator('.ksm-due')).toHaveCount(3);
  const hello = page.locator('.asx-hello-say');
  await expect(hello).toHaveCount(1);
  // On an 844px phone the second card's รับเงิน is under the corner: the hello is there but not drawn, and taps go through.
  await expect(hello).toHaveClass(/is-crowded/);
  await expect(hello).toBeHidden();
  expect(await underBubble(page, '.asx-hello-say')).not.toBe('');
  await page.locator('.ksm-due').nth(1).getByRole('button', { name: 'รับเงิน', exact: true }).click();
  await expect(page.getByText(/ยืนยันว่าได้รับเงิน/)).toBeVisible();
  await page.getByRole('button', { name: 'ยกเลิก', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('crowded-phone.png') });
  // A taller phone: the cards and the line under them (2026-12-27: every amount owed, by the day it is due) end above the
  // corner, so the hello comes out.
  await page.setViewportSize({ width: 390, height: 1240 });
  await expect(hello).not.toHaveClass(/is-crowded/);
  await expect(hello).toBeVisible();
  expect(await underBubble(page, '.asx-hello-say')).toBe('');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('free-corner-phone.png') });
});

test('computer: the day\'s note waits off the jobs table\'s amounts, is not used up meanwhile, and comes out when the corner frees', async ({ page }) => {
  const jobs = Array.from({ length: 12 }, (_, i) => job(`งานลูกค้า ${i + 1}`, { value: 1000 + i, pending: 1000 + i, payDate: `2026-10-${String(8 + i).padStart(2, '0')}` }));
  await open(page, 1280, 820, '/jobs', jobs);
  await expect(page.getByTestId('table-row')).toHaveCount(12);
  const note = page.locator('.asx-brief-tip');
  await expect(note).toHaveCount(1, { timeout: 6000 });
  await expect(note).toContainText('เลยกำหนดรับเงิน 12 รายการ');
  await expect(note).toHaveClass(/is-crowded/);
  await expect(note).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('crowded-computer.png') });
  // Past its 6 seconds, still waiting: it was never seen.
  await page.waitForTimeout(7000);
  await expect(note).toHaveCount(1);
  await expect(note).toBeHidden();
  // A taller window: the table ends above the corner, and the note comes out on free space.
  await page.setViewportSize({ width: 1280, height: 1700 });
  await expect(note).not.toHaveClass(/is-crowded/);
  await expect(note).toBeVisible();
  expect(await underBubble(page, '.asx-brief-tip')).toBe('');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('free-corner-computer.png') });
  // Seen now, it goes after its 6 seconds.
  await expect(note).toHaveCount(0, { timeout: 8000 });
});
