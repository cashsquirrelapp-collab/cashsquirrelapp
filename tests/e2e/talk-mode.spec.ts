import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// How เลขากระรอก talks (owner, 2026-12-05): ตั้งค่า › วิธีพูดของเลขา, the same choice in the app and LINE.

test.use({ serviceWorkers: 'block' });
const NOW = '2026-12-05T10:00:00+07:00';

async function open(page: Page, width: number, height: number) {
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'talk@example.test', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
  const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance',
    onboarding: { status: 'COMPLETED', work_type: 'freelance', occupations: [], goals: [], updated_at: NOW, completed_at: NOW } };
  const posted: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem('cashflow_language', 'th'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/assistant?view=talk', route => route.fulfill({ json: { mode: 'auto' } }));
  await page.route('**/api/assistant', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 501, json: {} });
    const body = route.request().postDataJSON() as { action?: string; mode?: string };
    posted.push(body);
    return route.fulfill({ json: { mode: body.mode } });
  });
  await page.route('**/api/data*', route => route.fulfill({ json: {
    snapshot: { jobs: [], expenses: [], goals: [], invoices: [], settings, statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null },
    versions: { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } }, subscription: null,
  } }));
  await page.setViewportSize({ width, height });
  await page.goto('/settings');
  return { posted };
}

for (const [label, width, height] of [['computer', 1280, 800], ['phone', 390, 844]] as const) {
  test(`${label}: วิธีพูดของเลขา shows the mode, and a new choice is saved`, async ({ page }) => {
    const mock = await open(page, width, height);
    const row = page.getByRole('button', { name: /วิธีพูดของเลขา/ }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText('อัตโนมัติ');
    await row.click();
    const sheet = page.getByRole('radiogroup', { name: 'วิธีพูดของเลขา' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio', { name: /อัตโนมัติ/ })).toHaveAttribute('aria-checked', 'true');
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/talk-mode-${label}.png` });
    await sheet.getByRole('radio', { name: /กวน ๆ/ }).click();
    await expect(sheet.getByRole('radio', { name: /กวน ๆ/ })).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => mock.posted.at(-1)).toEqual({ action: 'talk-mode', mode: 'playful' });
  });
}
