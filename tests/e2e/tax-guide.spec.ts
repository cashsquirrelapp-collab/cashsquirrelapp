import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { textOverlapIssues } from './textOverlap';
import { loadLayoutFonts } from './testFonts';

// พาไปยื่นภาษี (owner, 2026-12-03): on the tax page, a beginner's route from the account's own records: which return and
// when, about how much, what to get ready, and how near VAT is. No model call. Computer, iPad and phone, no overlapping text.

test.use({ serviceWorkers: 'block' });

const user = { id: '44444444-4444-4444-8444-444444444444', email: 'tax-guide@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const business = { version: 'biz-v1', entity: 'individual', vat: 'no', work: 'design', income: 'per_job', pays: [], revenue: 'under_1m', updated_at: '2026-12-01T00:00:00.000Z' };
const settings = (extra: Record<string, unknown> = {}) => ({ monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance',
  onboarding: { completedAt: '2026-11-05T03:00:00.000Z' }, ...extra });
const job = (id: string, name: string, value: number, payDate: string, whtRate = 3) => ({ id, name, value, received: value - Math.round(value * whtRate / 100), pending: 0, client: 'ลูกค้าตัวอย่าง',
  type: 'งานทั่วไปอื่นๆ', status: 'done', paymentStatus: 'paid', creditTerm: 0, note: '', payDate, postDate: payDate, isPosted: true, whtRate, whtAmount: Math.round(value * whtRate / 100) });
const jobs = [job('j1', 'ออกแบบโลโก้', 120_000, '2026-03-10'), job('j2', 'ตัดต่อวิดีโอ', 160_000, '2026-06-20'), job('j3', 'ถ่ายภาพสินค้า', 200_000, '2026-10-05')];
const versions = { cashflow_jobs: Object.fromEntries(jobs.map(item => [item.id, 1])), cashflow_expenses: { e1: 1 }, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function open(page: Page, size: { width: number; height: number }, appSettings: Record<string, unknown>, list = jobs, expenses: unknown[] = [], plan = 'pro_monthly', dark = false) {
  const saves: string[] = [];
  await page.clock.setFixedTime(new Date('2026-12-03T10:00:00+07:00'));
  await page.addInitScript(([id, dark]) => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', dark ? 'true' : 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
    localStorage.setItem('krarok_consent', JSON.stringify({ [id]: { terms: '2026-11-05', ai: '2026-11-05', line: '2026-11-05' } }));
    localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: false, at: '2026-11-05T03:00:00.000Z' }));
  }, [user.id, dark] as const);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-4444444444', displayName: 'ผู้ทดสอบ' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { saves.push(route.request().postData() ?? ''); return route.fulfill({ json: { ok: true, versions } }); }
    return route.fulfill({ json: { snapshot: { jobs: list, expenses, goals: [], invoices: [], settings: appSettings, statuses: [], jobTypes: [], notifSettings: {} }, versions,
      subscription: { status: 'active', plan, current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  await page.setViewportSize(size);
  await page.goto('/tax');
  await loadLayoutFonts(page);
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  return { saves };
}

for (const device of [{ name: 'computer', width: 1440, height: 900 }, { name: 'ipad', width: 820, height: 1180 }]) {
  test(`พาไปยื่นภาษี on the ${device.name}: which return and when, the estimate from the year's receipts, nothing overlapping`, async ({ page }) => {
    await open(page, device, settings({ business }));
    const guide = page.getByTestId('tax-guide');
    await expect(guide.getByRole('heading', { name: 'พาไปยื่นภาษี ปีภาษี 2569' })).toBeVisible();
    // Paid per job (40(2)): the yearly return only, required from 60,000, open 1 Jan to 31 Mar 2570.
    const yearly = guide.getByTestId('tax-guide-pnd90');
    await expect(yearly).toContainText('ต้องยื่น');
    await expect(yearly).toContainText('ภ.ง.ด.90 (ภาษีสิ้นปี)');
    await expect(yearly).toContainText('1 ม.ค. 2570');
    await expect(yearly).toContainText('31 มี.ค. 2570');
    await expect(yearly).toContainText('กรมสรรพากรยังไม่ประกาศ');
    await expect(guide.getByTestId('tax-guide-no-half')).toContainText('ไม่ต้องยื่น');
    // 480,000 received, 14,400 withheld: 100,000 flat and 60,000 personal leave 320,000; tax 9,500; 4,900 back.
    const estimate = guide.getByTestId('tax-guide-estimate');
    await expect(yearly.getByTestId('tax-guide-figure')).toContainText('ได้คืน');
    await expect(yearly.getByTestId('tax-guide-figure')).toContainText('4,900');
    await expect(estimate).toContainText('320,000');
    await expect(estimate).toContainText('9,500');
    // Design C (owner, 2026-12-06: "เอาแบบ C ทำเลย"): four tiles with one number each; 50 ทวิ still missing for three jobs.
    await expect(guide.getByTestId('tax-tile-docs')).toContainText('ขาด 3 ใบ');
    await expect(guide.getByTestId('tax-guide-vat')).toContainText('ยังไม่ต้องจด VAT');
    await expect(guide.getByTestId('tax-guide-settings')).toBeVisible();
    const check = async (id: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      expect(await textOverlapIssues(page)).toEqual([]);
      if (process.env.SHOT_DIR) { await page.setViewportSize({ width: device.width, height: 2200 }); await page.waitForTimeout(700); await guide.screenshot({ path: path.join(process.env.SHOT_DIR, `tax-${device.name}-${id}.png`) }); await page.setViewportSize(device); }
    };
    await check('closed');
    // The folded parts: each tile or the hero opens its part; nothing that was on the page is gone.
    await guide.getByTestId('tax-tiles').getByRole('button', { name: 'ดูรายละเอียด' }).click();
    await expect(guide.getByTestId('tax-guide-compare')).toContainText('ได้เงินคืนประมาณ');
    await expect(guide.getByTestId('tax-guide-income')).toContainText('480,000');
    await guide.getByTestId('tax-tile-docs').getByRole('button', { name: 'ดูใบที่ขาด' }).click();
    await expect(guide.getByTestId('tax-guide-steps')).toContainText('ยังขาด 3 ใบ');
    await guide.getByTestId('tax-hero-filing').click();
    await expect(guide.getByTestId('tax-guide-filing').getByRole('link', { name: /เปิดเว็บยื่นภาษี/ })).toHaveAttribute('href', 'https://efiling.rd.go.th/rd-cms/');
    await expect(guide.getByTestId('tax-guide-money')).toBeVisible();
    await check('open');
    // อยากรู้เพิ่ม: one box at a time; the words are explained on a tap.
    await guide.getByTestId('tax-learn-forms').click();
    await expect(guide.getByTestId('tax-guide-forms')).toBeVisible();
    await guide.getByTestId('tax-learn-examples').click();
    await expect(guide.getByTestId('tax-guide-forms')).toHaveCount(0);
    await expect(guide.getByTestId('tax-guide-examples')).toBeVisible();
    await guide.getByTestId('tax-learn-terms').click();
    await expect(guide.getByTestId('tax-guide-terms')).toBeVisible();
    await check('learn');
    await guide.getByTestId('tax-guide-terms').getByRole('tab', { name: 'ค่าลดหย่อน' }).click();
    await expect(guide.getByTestId('tax-guide-terms')).toContainText('รายการที่กฎหมายให้นำมาหักก่อนคิดภาษี');
  });
}

test('เลขา asks first: one question at a time, then what the answers mean in law, then the route', async ({ page }) => {
  const { saves } = await open(page, { width: 1440, height: 900 }, settings());
  const interview = page.getByTestId('tax-interview');
  await expect(interview).toContainText('รับงานในนามใครครับ');
  await expect(page.getByTestId('tax-guide-estimate')).toHaveCount(0);
  await interview.locator('label').filter({ hasText: /ตัวเอง/ }).click();
  await expect(interview).toContainText('งานหลักของคุณคืออะไรครับ');
  await interview.locator('label').filter({ hasText: 'ออกแบบ ตัดต่อ ถ่ายภาพ' }).click();
  await expect(interview).toContainText('ส่วนใหญ่ได้เงินแบบไหนครับ');
  await expect(interview.locator('label').filter({ hasText: /รับงานเป็นครั้งจากผู้ว่าจ้าง/ })).toContainText('พบบ่อยในอาชีพนี้');
  await page.waitForTimeout(900);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-interview-question.png') });
  await interview.locator('label').filter({ hasText: /รับงานเป็นครั้งจากผู้ว่าจ้าง/ }).click();
  await interview.locator('label').filter({ hasText: 'ไม่มี รับงานอย่างเดียว' }).click();
  await interview.locator('label').filter({ hasText: 'โสด' }).click();
  await interview.locator('label').filter({ hasText: 'ยังไม่จด' }).click();
  const result = page.getByTestId('tax-interview-result');
  await expect(result).toContainText('เงินได้พึงประเมินตามมาตรา 40(2) แห่งประมวลรัษฎากร');
  await expect(result).toContainText('หักเหมา 50%');
  await expect(result).toContainText('ภ.ง.ด.90 ประจำปี ปีละครั้ง');
  await page.waitForTimeout(900);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-interview-result.png') });
  await page.getByTestId('tax-interview-finish').click();
  await expect.poll(() => saves.some(body => body.includes('"income":"per_job"') && body.includes('"taxGuide":{"married":false,"salary":false}'))).toBe(true);
});

test('the interview on a phone', async ({ page }) => {
  await open(page, { width: 390, height: 844 }, settings());
  await expect(page.getByTestId('tax-interview')).toContainText('ข้อ 1 จาก 6');
  await page.waitForTimeout(900);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-interview-phone.png') });
});

test('the identity chips for a married account with a salary, and ตอบใหม่ reopens the questions', async ({ page }) => {
  await open(page, { width: 1440, height: 900 }, settings({ business, taxGuide: { married: true, salary: true } }));
  const identity = page.getByTestId('tax-guide-identity');
  await expect(identity).toContainText('เงินได้มาตรา 40(2)');
  await expect(identity).toContainText('มีคู่สมรส');
  await expect(identity).toContainText('มีเงินเดือนประจำ 40(1)');
  await identity.getByRole('button', { name: 'ตอบใหม่' }).click();
  await expect(page.getByTestId('tax-interview')).toBeVisible();
});

test('after the answers, the figure: counted from the records, made more exact one question at a time, then how much to set aside', async ({ page }) => {
  // 600,000 received with 1% withheld (6,000): 100,000 flat and 60,000 personal leave 440,000; tax 21,500; 15,500 to pay.
  const big = [job('b1', 'งานใหญ่', 600_000, '2026-05-10', 1)];
  const { saves } = await open(page, { width: 1440, height: 900 }, settings({ business }), big);
  await expect(page.getByTestId('tax-guide-figure')).toContainText('15,500');
  await expect(page.getByTestId('tax-guide-monthly')).toContainText('3,875');
  await page.getByTestId('tax-guide-refine').click();
  const ask = page.getByTestId('tax-estimate-ask');
  await expect(ask).toContainText('ปีนี้จ่ายประกันสังคมไปเท่าไรครับ');
  await expect(page.getByTestId('tax-estimate-live')).toContainText('15,500');
  // 9,000 of social security: net 431,000, tax 20,600, 14,600 to pay. The figure above moves at once.
  await ask.getByRole('textbox', { name: 'เงินสมทบที่จ่ายทั้งปี' }).fill('9000');
  await expect(page.getByTestId('tax-estimate-live')).toContainText('14,600');
  await page.waitForTimeout(900);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-estimate-ask.png') });
  await ask.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(ask).toContainText('มีลูกกี่คนครับ');
  await ask.getByRole('button', { name: 'ถัดไป' }).click();
  // One parent: 30,000 more off, net 401,000, tax 17,600, 11,600 to pay.
  await expect(ask).toContainText('ดูแลพ่อแม่กี่ท่านครับ');
  await ask.locator('label').filter({ hasText: '1 ท่าน' }).click();
  await expect(page.getByTestId('tax-estimate-live')).toContainText('11,600');
  await page.waitForTimeout(700);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-estimate-count.png') });
  for (const _ of [0, 1, 2]) await ask.getByRole('button', { name: 'ถัดไป' }).click();
  await ask.getByRole('button', { name: 'ดูผลลัพธ์' }).click();
  const end = page.getByTestId('tax-estimate-end');
  await expect(end.getByTestId('tax-estimate-figure')).toHaveAttribute('aria-label', /11,600/);
  await expect(end.getByTestId('tax-estimate-monthly')).toContainText('2,900');
  await expect(end.getByTestId('tax-estimate-saved')).toContainText('3,900');
  await page.waitForTimeout(1300);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-estimate-end.png') });
  await page.getByTestId('tax-estimate-finish').click();
  await expect.poll(() => saves.some(body => body.includes('"socialSecurity":9000') && body.includes('"parents":1'))).toBe(true);
});

test('the figure on a phone, straight after the interview', async ({ page }) => {
  await open(page, { width: 390, height: 844 }, settings());
  const interview = page.getByTestId('tax-interview');
  for (const answer of ['ตัวเอง', 'ออกแบบ ตัดต่อ ถ่ายภาพ', 'รับงานเป็นครั้งจากผู้ว่าจ้าง', 'ไม่มี รับงานอย่างเดียว', 'โสด', 'ยังไม่จด']) await interview.locator('label').filter({ hasText: answer }).click();
  await page.getByTestId('tax-interview-finish').click();
  const reveal = page.getByTestId('tax-estimate-reveal');
  await expect(reveal).toContainText('ปีนี้น่าจะได้เงินคืน');
  await expect(reveal.getByTestId('tax-estimate-figure')).toHaveAttribute('aria-label', /4,900/);
  await expect(reveal.getByTestId('tax-estimate-why')).toContainText(/หักภาษีส่งสรรพากรแทนคุณไปแล้ว ฿14,400 แต่ภาษีทั้งปีจริงแค่ ฿9,500/);
  await page.waitForTimeout(1400);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-estimate-reveal-phone.png') });
  await page.getByTestId('tax-estimate-refine').click();
  await expect(page.getByTestId('tax-estimate-ask')).toContainText('ข้อ 1 จาก 6');
  await page.waitForTimeout(900);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-estimate-ask-phone.png') });
});

test('the page like the owner\'s reference: ภ.ง.ด.94 and ภ.ง.ด.90 side by side, actual expenses compared, outside income and allowances added', async ({ page }) => {
  // Own business (40(8)): 1,500,000 received by June, 2,000,000 in the year, expenses recorded in the app.
  const shop = { ...business, income: 'own_business' };
  const big = [job('s1', 'งานต้นปี', 1_500_000, '2026-03-10', 0), job('s2', 'งานปลายปี', 500_000, '2026-10-05', 0)];
  const { saves } = await open(page, { width: 1440, height: 900 }, settings({ business: shop }), big, [{ id: 'e1', name: 'ค่าอุปกรณ์', category: 'อุปกรณ์', amount: 1_500_000, date: '2026-05-01', note: '' }]);
  const guide = page.getByTestId('tax-guide');
  // Half year: 900,000 flat, 30,000 personal → 570,000 → 38,000. Year: 63,500 less the 38,000 → 25,500.
  await expect(guide.getByTestId('tax-guide-pnd94')).toContainText('ภ.ง.ด.94 (ภาษีครึ่งปี)');
  await expect(guide.getByTestId('tax-guide-half-figure')).toContainText('38,000');
  await expect(guide.getByTestId('tax-guide-figure')).toContainText('25,500');
  await expect(guide.getByTestId('tax-guide-estimate')).toContainText('หัก ภาษีที่จ่ายตอนยื่นครึ่งปี');
  await page.waitForTimeout(600);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) { await page.setViewportSize({ width: 1440, height: 2600 }); await page.waitForTimeout(500); await page.locator('#tax-assistant-container').screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-page-computer.png') }); await page.setViewportSize({ width: 1440, height: 900 }); }
  // Actual expenses from the app's own record: 1,500,000 → compared with the flat rate.
  const settingsCard = guide.getByTestId('tax-guide-settings');
  await settingsCard.getByRole('radio', { name: 'หักตามจริง' }).click();
  await expect(settingsCard.getByTestId('tax-guide-method-compare')).toContainText('หักตามจริงคุ้มกว่า');
  await expect.poll(() => saves.some(body => body.includes('"deductionMethod":"ตามจริง"'))).toBe(true);
  // Money outside the app and an allowance from the menu.
  await settingsCard.getByRole('textbox', { name: 'รายได้นอกแอป ช่วง ก.ค. ถึง ธ.ค.' }).fill('20000');
  await expect.poll(() => saves.some(body => body.includes('"secondHalfOtherRevenue":20000'))).toBe(true);
  await settingsCard.getByTestId('tax-add-allowance').click();
  await settingsCard.getByRole('menuitem', { name: /ประกันสังคม/ }).click();
  await settingsCard.getByRole('textbox', { name: 'ประกันสังคม' }).fill('9000');
  await expect.poll(() => saves.some(body => body.includes('"socialSecurity":9000'))).toBe(true);
  await guide.getByTestId('tax-learn-examples').click();
  await expect(guide.getByTestId('tax-guide-examples')).toContainText('รายได้ครึ่งปีแรก 200,000 บาท');
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('the page on a phone: a home with the card and the route, one page per step, the real filing with figures to copy', async ({ page }) => {
  const shop = { ...business, income: 'own_business' };
  await open(page, { width: 390, height: 844 }, settings({ business: shop }), [job('s1', 'งานต้นปี', 1_500_000, '2026-03-10', 0), job('s2', 'งานปลายปี', 500_000, '2026-10-05', 0)]);
  const home = page.getByTestId('tax-phone');
  // Year 2,000,000 at 60%: 63,500, less 38,000 paid at half year: 25,500.
  await expect(home.getByTestId('tax-phone-amount')).toContainText('25,500');
  await expect(home.getByTestId('tax-phone-step-half')).toContainText('ภ.ง.ด.94');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-phone-home.png'), fullPage: true });
  // Ready answers cost nothing: shown on the page.
  await home.getByTestId('tax-ask-home').getByRole('button', { name: 'ภ.ง.ด.94 กับ 90 ต่างกันยังไง' }).click();
  await expect(home.getByTestId('tax-ask-home')).toContainText('ภาษีครึ่งปี');
  // Who files which, the account's own row marked.
  await home.getByTestId('tax-phone-forms').click();
  await expect(page.getByTestId('tax-forms-mine')).toContainText('เปิดกิจการ');
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-phone-forms.png'), fullPage: true });
  await page.getByRole('button', { name: 'กลับหน้าแรก' }).click();
  // Step by step to the filing page.
  await page.getByTestId('tax-phone-step-year').click();
  await expect(page.getByTestId('tax-phone-page-year')).toContainText('63,500');
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-phone-year.png'), fullPage: true });
  await page.getByTestId('tax-phone-next').click();
  await expect(page.getByTestId('tax-phone-page-docs')).toContainText('e-WHT');
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-phone-docs.png'), fullPage: true });
  await page.getByTestId('tax-phone-next').click();
  const filing = page.getByTestId('tax-filing');
  await expect(filing).toContainText('ข้อ 1 จาก');
  await filing.getByRole('button', { name: 'ทำแล้ว ข้อต่อไป' }).click();
  await filing.getByRole('button', { name: 'ทำแล้ว ข้อต่อไป' }).click();
  await expect(filing).toContainText('2,000,000');
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-phone-file.png'), fullPage: true });
  await page.getByTestId('tax-phone-next').click();
  await expect(page.getByTestId('tax-money')).toContainText('ผ่อนได้ 3 งวด');
  await page.getByTestId('tax-money').getByRole('tab', { name: 'ได้เงินคืน' }).click();
  await expect(page.getByTestId('tax-money')).toContainText('พร้อมเพย์');
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'tax-phone-money.png'), fullPage: true });
});

test('computers: the real filing with the account\'s figures, paying or money back, who files which, and ask เลขา', async ({ page }) => {
  const shop = { ...business, income: 'own_business' };
  await open(page, { width: 1440, height: 900 }, settings({ business: shop }), [job('s1', 'งานต้นปี', 1_500_000, '2026-03-10', 0), job('s2', 'งานปลายปี', 500_000, '2026-10-05', 0)]);
  const guide = page.getByTestId('tax-guide');
  await guide.getByTestId('tax-hero-filing').click();
  await expect(guide.getByTestId('tax-guide-filing')).toContainText('2,000,000');
  await expect(guide.getByTestId('tax-guide-filing')).toContainText('ใส่ภาษีที่จ่ายตอนยื่น ภ.ง.ด.94');
  await expect(guide.getByTestId('tax-guide-money')).toContainText('ผ่อนได้ 3 งวด');
  await guide.getByTestId('tax-learn-forms').click();
  await expect(guide.getByTestId('tax-forms-mine')).toContainText('เปิดกิจการ');
  await guide.getByTestId('tax-learn-ask').click();
  await guide.getByTestId('tax-guide-ask-box').getByRole('button', { name: 'ยื่นผิดแก้ได้ไหม' }).click();
  await expect(guide.getByTestId('tax-guide-ask-box')).toContainText('ยื่นแบบเพิ่มเติมได้');
  // Typing one's own question lands in เลขา's chat as a draft; nothing is sent.
  await guide.getByTestId('tax-guide-ask-box').getByTestId('tax-ask-own').click();
  await expect.poll(() => page.evaluate(() => Array.from(document.querySelectorAll('textarea')).some(el => (el as HTMLTextAreaElement).value.startsWith('เรื่องภาษีปี 2569')))).toBe(true);
});

test('Plus does not open the tax page: the page is Pro\'s', async ({ page }) => {
  await open(page, { width: 1440, height: 900 }, settings({ business }), jobs, [], 'plus_monthly');
  await expect(page.getByTestId('tax-guide')).toHaveCount(0);
  await expect(page.getByText('เป็นสิทธิ์ของแพ็กเกจ Pro')).toBeVisible();
});

for (const device of [{ name: 'computer', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`dark mode on the ${device.name}: the tax page keeps its words readable and apart`, async ({ page }) => {
    const shop = { ...business, income: 'own_business' };
    await open(page, device, settings({ business: shop }), [job('s1', 'งานต้นปี', 1_500_000, '2026-03-10', 0), job('s2', 'งานปลายปี', 500_000, '2026-10-05', 0)], [], 'pro_monthly', true);
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.getByTestId(device.name === 'phone' ? 'tax-phone' : 'tax-guide-pnd90')).toBeVisible();
    await page.waitForTimeout(500);
    expect(await textOverlapIssues(page)).toEqual([]);
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, `tax-dark-${device.name}.png`) });
  });
}
