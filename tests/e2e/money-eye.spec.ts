import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The eye (owner, 2026-12-23): "อยากให้มันมีปุ่มตาเพื่อปิดเลขจำนวนเงินด้วยเผื่อแบบคนอยากเป็นความลับ ... จำนวนเงินทั้งหมดได้". One button covers every amount on every
// page; pressing it again shows them. The data, the papers sent out and our own prices keep the real figures.
test.use({ serviceWorkers: 'block' });

const user = { adminLevel: 'owner' as const, id: '11111111-1111-4111-8111-111111111111', email: 'money-eye@example.com', role: 'admin', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const profile = { name: 'ร้านตัวอย่าง', address: 'กรุงเทพฯ', phone: '020000000', email: 'shop@example.com', taxId: '0000000000000', bankName: 'ธนาคารตัวอย่าง', bankAccount: '0000000000', bankAccountName: 'ร้านตัวอย่าง' };
const job = (id: string, name: string, value: number, received: number, over: object = {}) => ({
  id, name, client: 'แบรนด์ บี', type: 'Sponsored Post', creditTerm: 0, note: '', value, received, pending: value - received,
  status: received >= value ? 'done' : received ? 'partial' : 'pending', paymentStatus: received >= value ? 'paid' : received ? 'partial' : 'unpaid', isPosted: false, postDate: '2026-12-16', payDate: '2026-12-23', ...over,
});
// Amounts under a thousand on purpose too (487, 313): they carry no comma to be known by.
const JOBS = [
  job('j1', 'คลิปรีวิวสกินแคร์ 5,400 บาท', 5400, 0, { workStage: 'st-cut', extras: [{ id: 'x1', name: 'แก้เกินรอบ', price: 313, count: 2, free: 0 }], parts: [{ id: 'p1', name: 'คลิป 1', stage: 'st-cut', date: '2026-12-14' }, { id: 'p2', name: 'คลิป 2', sent: true, sentDate: '2026-12-10' }] }),
  job('j2', 'ถ่ายภาพสินค้า', 18_487, 6487, { payDate: '2026-12-02', whtRate: 3, whtAmount: 554.61, depositDate: '2026-12-01', depositAmount: 6487 }),
  job('j3', 'ทำโลโก้ร้าน', 487, 487, { isPosted: true, postDate: '2026-12-03', payDate: '2026-12-05', whtRate: 3, whtAmount: 14.61 }),
  job('j4', 'ดูแลเพจรายเดือน', 24_000, 8000, { installments: [{ id: 'i1', label: 'งวดที่ 1', amount: 8000, dueDate: '2026-11-20', paidAt: '2026-11-20', status: 'paid' }, { id: 'i2', label: 'งวดที่ 2', amount: 16_000, dueDate: '2026-12-28', paidAt: null, status: 'pending' }] }),
];
const EXPENSES = [{ id: 'e1', name: 'ค่าเดินทาง', category: 'Travel', amount: 313, date: '2026-12-08' }, { id: 'e2', name: 'เลนส์กล้อง', category: 'Equipment', amount: 12_900, date: '2026-12-04' }, { id: 'e3', name: 'ค่าเน็ต', category: 'Fixed', amount: 699, date: '2026-11-04' }];
const INVOICES = [
  { id: 'd1', documentType: 'invoice', documentNo: 'INV-2569-0007', createdDate: '2026-12-09', dueDate: '2026-12-23', issuer: profile, client: { name: 'แบรนด์ บี', address: '', phone: '', email: '', taxId: '' }, items: [{ id: 'a', description: 'ถ่ายภาพสินค้า', quantity: 3, price: 487 }, { id: 'b', description: 'ค่าสถานที่', quantity: 1, price: 2500 }], vatRate: 7, whtRate: 3 },
  { id: 'd2', documentType: 'quotation', documentNo: 'QT-2569-0003', createdDate: '2026-12-10', issuer: profile, client: { name: 'แบรนด์ ซี', address: '', phone: '', email: '', taxId: '' }, items: [{ id: 'a', description: 'คลิปสั้น', quantity: 2, price: 9500 }], vatRate: 0, whtRate: 3 },
];

async function open(page: Page, width: number, height: number, path: string, { closed = true, dark = false, lang = 'th' } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-12T05:00:00Z'));
  await page.addInitScript(([isClosed, isDark, language]) => {
    localStorage.setItem('cashflow_language', String(language));
    if (isClosed && localStorage.getItem('ksm_hide_amounts') === null) localStorage.setItem('ksm_hide_amounts', '1');
    localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: isDark ? 'dark' : 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true }));
  }, [closed, dark, lang] as const);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const saved: any[] = [];
  const kept = { settings: { monthlyExpense: 1699, fixedExpenseItems: [{ id: 'f1', name: 'ค่าห้อง', amount: 1699 }], monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', workStages: [{ id: 'st-cut', label: 'กำลังตัด', tone: 'orange' }], jobColumns: [{ id: 'cost', label: 'ต้นทุน', kind: 'money' }],
    onboarding: { completedAt: '2026-11-05T03:00:00.000Z' }, business: { version: 'biz-v1', entity: 'individual', vat: 'no', work: 'design', income: 'per_job', pays: [], revenue: 'under_1m', updated_at: '2026-12-01T00:00:00.000Z' }, taxGuide: { married: false, salary: false } } };
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/popup-banners', route => route.fulfill({ json: { banners: [] } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { saved.push(...route.request().postDataJSON().changes); return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: { snapshot: { jobs: JOBS, expenses: EXPENSES, goals: [], invoices: INVOICES, settings: kept.settings, statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }], job_types: ['Sponsored Post'], notif_settings: { enabled: false, pendingQueue: [], lineUserId: 'U1' }, avatar_data_url: null, issuer_profile: profile },
      versions: { cashflow_jobs: Object.fromEntries(JOBS.map(item => [item.id, 1])), cashflow_expenses: { e1: 1, e2: 1, e3: 1 }, cashflow_goals: {}, cashflow_invoices: { d1: 1, d2: 1 }, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1, issuer_profile: 1 } },
      subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  await page.locator('#main-content').waitFor();
  await page.waitForTimeout(700);
  return saved;
}

/** Every amount still readable on the page: in its text, its labels, or a field nobody is typing in. `left` lists every other number, to look at. */
const readable = (page: Page) => page.evaluate(() => {
  const AMOUNT = /฿\s?[-−]?\d|\d[\d,.]*\s?(?:บาท|baht)|\d{1,3},\d{3}|^\s*[-−(]?(?:\d+\.\d{2}|487|313|626|699)\)?\s*$/i;
  const found: string[] = [], left: string[] = [];
  const seen = (el: Element) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
  const steps = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (steps.nextNode()) {
    const node = steps.currentNode as Text, el = node.parentElement!;
    if (!/\d/.test(node.data) || el.closest('script, style, noscript, textarea, [data-real-money]') || !seen(el)) continue;
    const pair = `${node.previousSibling?.textContent?.slice(-2) ?? ''}${node.data}${node.nextSibling?.textContent?.slice(0, 6) ?? ''}`;
    (AMOUNT.test(node.data) || AMOUNT.test(pair) ? found : left).push(node.data.trim());
  }
  for (const el of document.querySelectorAll('[aria-label], [title], [aria-valuetext]')) {
    if (el.closest('[data-real-money]')) continue;
    for (const name of ['aria-label', 'title', 'aria-valuetext']) if (AMOUNT.test(el.getAttribute(name) ?? '')) found.push(`${name}: ${el.getAttribute(name)}`);
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"], input[data-money]')) {
    if (!el.value || el.matches('[data-not-money]') || !seen(el) || document.activeElement === el) continue;
    if (getComputedStyle(el).webkitTextFillColor !== 'rgba(0, 0, 0, 0)') found.push(`field: ${el.getAttribute('aria-label') ?? el.id} ${el.value}`);
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('input:not([inputmode="decimal"]), textarea')) {
    if (!AMOUNT.test(el.value) || !seen(el) || document.activeElement === el || el.closest('[data-real-money]')) continue;
    if (getComputedStyle(el).getPropertyValue('-webkit-text-security') !== 'disc') found.push(`words: ${el.value}`);
  }
  return { found, left: [...new Set(left)] };
});
/** The one eye in sight: beside the logo on computers, in the bar on iPads and phones, on the money card of the phone's overview. */
const eye = (page: Page) => page.locator('[data-testid="money-eye"]:visible, .ksm-eye:visible').first();
const SHOTS = process.env.SHOTS;
const shoot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

const PAGES = ['/dashboard', '/jobs', '/calendar?view=board', '/calendar?view=calendar', '/calendar?view=timeline', '/receivables', '/incomeExpense', '/report', '/tax', '/wht50', '/invoice', '/vault', '/settings', '/insight', '/split', '/assistant'];
for (const [device, width, height] of [['computer', 1440, 900], ['iPad', 820, 1180], ['phone', 390, 844]] as const) for (const path of PAGES) {
  test(`${device}: ${path} shows no amount with the eye closed, and all of them again when it opens`, async ({ page }) => {
    await open(page, width, height, path);
    const covered = await readable(page);
    if (process.env.AUDIT) console.log(`AUDIT ${device} ${path} :: ${covered.left.join(' | ')}`);
    const name = `${device}-${path.replace(/\W+/g, '-').slice(1)}`;
    await shoot(page, `eye-${name}`);
    expect(covered.found).toEqual([]);
    const crowded = (await textOverlapIssues(page)).length;
    if (path === '/assistant') return expect(crowded).toBe(0);
    await eye(page).click();
    await page.waitForTimeout(150);
    expect(crowded, 'the dots crowd nothing').toBeLessThanOrEqual((await textOverlapIssues(page)).length);
    expect(await page.locator('body').innerText()).not.toContain('฿••••');
    if (!['/settings', '/vault', '/split'].includes(path)) expect((await readable(page)).found.length).toBeGreaterThan(0);
  });
}

test('computer: one press beside the logo covers the page, it stays covered after a reload, and what is typed under it is saved as it is', async ({ page }) => {
  const saved = await open(page, 1440, 900, '/jobs', { closed: false });
  expect((await readable(page)).found.length).toBeGreaterThan(5);
  await expect(page.getByTestId('money-eye').filter({ visible: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'ซ่อนยอดเงิน', exact: true }).click();
  expect((await readable(page)).found).toEqual([]);
  await page.reload();
  await page.getByTestId('table-row').first().waitFor();
  expect((await readable(page)).found).toEqual([]);
  // The field shows its amount to whoever is typing in it, and only then.
  const value = page.getByRole('textbox', { name: 'มูลค่างานของ ถ่ายภาพสินค้า' });
  await value.focus();
  await expect(value).toHaveValue('18,487');
  await value.fill('19250');
  await value.press('Enter');
  await expect.poll(() => saved.find(change => change.id === 'j2')?.data.value).toBe(19250);
  expect(saved.find(change => change.id === 'j2').data.name).toBe('ถ่ายภาพสินค้า');
  await page.waitForTimeout(300);
  expect((await readable(page)).found).toEqual([]);
  await page.getByRole('button', { name: 'แสดงยอดเงิน', exact: true }).click();
  await expect(page.getByTestId('table-row').filter({ hasText: 'ถ่ายภาพสินค้า' })).toContainText('฿19,250');
  await expect(page.getByTestId('table-row').filter({ hasText: 'คลิปรีวิวสกินแคร์' })).toContainText('คลิปรีวิวสกินแคร์ 5,400 บาท');
});

test('computer: a job on its own page is covered, its name too when it tells an amount, until it is pressed', async ({ page }) => {
  await open(page, 1440, 900, '/jobs');
  await page.getByTestId('table-row').filter({ hasText: 'คลิปรีวิวสกินแคร์' }).locator('.wb-name').click();
  const box = page.getByTestId('calendar-job-peek');
  await expect(box).toContainText('฿••••');
  await page.waitForTimeout(600);
  expect((await readable(page)).found).toEqual([]);
  await shoot(page, 'eye-computer-job-page');
  const name = box.getByRole('textbox', { name: /^ชื่อ/ }).first(), shown = () => name.evaluate(el => getComputedStyle(el).getPropertyValue('-webkit-text-security'));
  expect(await shown()).toBe('disc');
  await name.focus();
  expect(await shown()).toBe('none');
  await expect(name).toHaveValue('คลิปรีวิวสกินแคร์ 5,400 บาท');
});

for (const [device, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) {
  test(`${device}: the windows that add and take in money are covered as well`, async ({ page }) => {
    await open(page, width, height, '/dashboard');
    if (device === 'phone') await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'การเงิน', exact: true }).click();
    await page.waitForTimeout(500);
    expect((await readable(page)).found).toEqual([]);
    await expect(page.locator('[data-testid="money-eye"]:visible, .ksm-eye:visible')).toHaveCount(1);
    await shoot(page, `eye-${device}-money`);
    if (device === 'computer') {
      await page.getByRole('button', { name: 'รับเงินด่วน' }).click();
      await expect(page.getByRole('heading', { name: 'บันทึกรับเงินด่วน' })).toBeVisible();
      await page.waitForTimeout(400);
      expect((await readable(page)).found).toEqual([]);
      await shoot(page, 'eye-computer-quick-pay');
    }
  });

  test(`${device}: an answer from เลขา is covered while it is being written, and opens with the eye`, async ({ page }) => {
    await open(page, width, height, '/assistant');
    const chat = page.locator('section.asx');
    await page.evaluate(() => {
      const w = window as any; w.slipped = [];
      const look = () => { const said = [...document.querySelectorAll('.asx-msg.is-bot')].map(el => (el as HTMLElement).innerText).join(' '); const hit = said.match(/฿\s?\d[\d,.]*|\d[\d,.]*\s?บาท|\d,\d{3}/); if (hit) w.slipped.push(hit[0]); requestAnimationFrame(look); };
      look();
    });
    await chat.getByRole('group', { name: 'คำถามแนะนำ' }).getByRole('button', { name: 'สรุปการเงิน' }).click();
    await expect(chat.locator('.asx-rcard').filter({ hasText: 'สรุปการเงิน' })).toBeVisible({ timeout: 10_000 });
    await expect(chat.locator('.asx-bar-status')).toHaveText(/พร้อมช่วยแล้ว/, { timeout: 6000 });
    expect(await page.evaluate(() => (window as any).slipped)).toEqual([]);
    await expect(chat.locator('.asx-msg.is-bot').last()).toContainText('••••');
    expect(await textOverlapIssues(page)).toEqual([]);
    await shoot(page, `eye-${device}-answer`);
    await page.evaluate(() => { localStorage.setItem('ksm_hide_amounts', '0'); window.dispatchEvent(new StorageEvent('storage', { key: 'ksm_hide_amounts', newValue: '0' })); }); // opened in another tab
    await expect(chat.locator('.asx-msg.is-bot').last()).not.toContainText('••••');
    expect((await readable(page)).found.length).toBeGreaterThan(3);
  });

  test(`${device}: our own prices are never covered`, async ({ page }) => {
    await open(page, width, height, '/plans');
    await expect(page.locator('.pf-page')).toContainText(/฿\d/);
    await expect(page.locator('.pf-page')).not.toContainText('••••');
  });
}

test('a PDF made with the eye closed carries every amount', async ({ page }) => {
  await page.addInitScript(() => { // the page the PDF is made from, read while it stands beside the screen (it is made ahead, for แชร์ให้ลูกค้า)
    window.setInterval(() => { const said = [...document.querySelectorAll('body > [data-real-money] .da4-page')].map(el => el.textContent).join(' '); if (said) (window as any).paper = said; }, 5);
  });
  await open(page, 1440, 900, '/invoice');
  await expect(page.getByTestId('document-preview')).toContainText('••••');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ดาวน์โหลด PDF' }).click()]);
  expect(download.suggestedFilename()).toBe('INV-2569-0007.pdf');
  const paper = await page.evaluate(() => (window as any).paper as string);
  expect(paper).toContain('2,500.00');
  expect(paper).not.toContain('••');
  await expect(page.getByTestId('document-preview')).toContainText('••••');
});

for (const width of [320, 390]) test(`phone ${width}px: the bar holds the bell, the eye and the theme on one row, each big enough to press`, async ({ page }) => {
  await open(page, width, 700, '/jobs', { closed: false });
  const bar = page.locator('.ksm-header'), boxes = await bar.locator('.ksm-brand, .ksm-iconbtn').evaluateAll(all => all.map(el => { const box = el.getBoundingClientRect(); return [box.left, box.right, box.height]; }));
  expect(boxes.length).toBeGreaterThanOrEqual(3);
  for (let at = 1; at < boxes.length; at++) { expect(boxes[at][0]).toBeGreaterThanOrEqual(boxes[at - 1][1] - 0.5); expect(boxes[at][1] - boxes[at][0]).toBeGreaterThanOrEqual(40); }
  expect(boxes.at(-1)![1]).toBeLessThanOrEqual(width);
  await page.getByRole('button', { name: 'ซ่อนยอดเงิน', exact: true }).click();
  expect((await readable(page)).found).toEqual([]);
  await shoot(page, `eye-phone-bar-${width}`);
});

test('dark and in English: the same eye, named in English', async ({ page }) => {
  await open(page, 1440, 900, '/dashboard', { dark: true, lang: 'en' });
  expect((await readable(page)).found).toEqual([]);
  await shoot(page, 'eye-dark-english');
  await page.getByRole('button', { name: 'Show amounts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hide amounts', exact: true })).toBeVisible();
  expect((await readable(page)).found.length).toBeGreaterThan(3);
});

test('signed out, the front page keeps its figures even on a device whose eye is closed', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ksm_hide_amounts', '1'));
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.goto('/');
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await page.waitForTimeout(500);
  expect(await page.locator('html').getAttribute('data-money-hidden')).toBeNull();
  await expect(page.locator('body')).not.toContainText('฿••••');
});
