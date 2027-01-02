import fs from 'node:fs';
import { CARD_CONSENT_VERSION } from '../../shared/cardConsent';
import { expect, test, type Page, type Request } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'billing@example.com',
  role: 'user',
  created_at: '2026-01-01T00:00:00Z',
  user_metadata: {},
};

const snapshot = {
  jobs: [],
  expenses: [],
  goals: [],
  invoices: [],
  settings: {
    monthlyExpense: 0,
    monthlyRevenueGoal: 20_000,
    savingsPercentage: 40,
    profileSetupCompleted: true,
    userPersona: 'freelance',
  },
  statuses: [
    { id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' },
    { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' },
    { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' },
  ],
  job_types: ['Sponsored Post'],
  notif_settings: {
    enabled: true,
    alertEmail: user.email,
    serviceType: 'mailto',
    emailjsServiceId: '',
    emailjsTemplateId: '',
    emailjsPublicKey: '',
    pendingQueue: [],
    lineUserId: null,
  },
  avatar_data_url: null,
  issuer_profile: null,
};

const versions = {
  cashflow_jobs: {},
  cashflow_expenses: {},
  cashflow_goals: {},
  cashflow_invoices: {},
  cashflow_documents: {
    settings: 1,
    statuses: 1,
    job_types: 1,
    notif_settings: 1,
  },
};

/** A day in the week of ฿69 (owner, 2027-01-03). */
const SALE = new Date('2027-01-04T03:00:00Z');

// Paid: the squirrel walks out of its door at once (owner, 2026-10-29: no "สมัครสมาชิกสำเร็จ!" message in between).
const proWelcome = (page: Page) => page.getByRole('dialog', { name: 'เลขากระรอกพร้อมช่วยงานคุณแล้ว' });

type SubscriptionFixture = {
  status: string;
  plan: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  stripe_status: string | null;
  has_subscription: boolean;
  intro_eligible: boolean;
  managed: boolean;
  custom_card_subscription?: boolean;
};
const FREE: SubscriptionFixture = { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5xkAAAAASUVORK5CYII=', 'base64');

async function openPlans(
  page: Page,
  subscription: SubscriptionFixture,
  stripeUrl: string,
  billingResponse: Record<string, unknown> = {},
  packageEnabled = false,
  checkoutReady = true,
  dataExtra: Record<string, unknown> = {},
  proMonth = 169,
  createdAt = user.created_at,
  licence = false,
): Promise<Request[]> {
  const billingRequests: Request[] = [];

  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: { ...user, created_at: createdAt } } } }));
  await page.route('**/api/profile', route => route.fulfill({
    json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'Billing test user' },
  }));
  await page.route('**/api/groups?*', route => route.fulfill({
    json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 },
  }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/data*', route => route.fulfill({
    json: { snapshot, versions, subscription, package_features: {free_documents: packageEnabled}, web_licence: licence, licence_ready: true, sales_lock: true, ...dataExtra },
  }));
  await page.route('**/api/billing', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({json: {checkout_ready: checkoutReady, subscription, pro_month: proMonth, licence, licence_ready: true, sales_lock: true}});
      return;
    }
    billingRequests.push(route.request());
    const body = route.request().postDataJSON();
    const plan = { amount: proMonth * 100, months: 1 };
    await route.fulfill({ json: body.action === 'portal' ? {url:stripeUrl,destination:'portal'} : {
      ...billingResponse, ...plan, destination:'embedded',period:body.period,
      method:body.action==='promptpay_checkout'?'promptpay':'card',
      orderId:'order-test',clientSecret:'cs_inline_secret_test',publishableKey:'pk_test_inline',
      expiresAt:new Date(Date.now()+30*60_000).toISOString(),
    } });
  });
  await page.route('https://checkout.stripe.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<title>Stripe Checkout test destination</title>',
  }));
  await page.route('https://billing.stripe.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<title>Stripe Billing Portal test destination</title>',
  }));

  await page.route('https://js.stripe.com/**', route => route.fulfill({contentType:'application/javascript',body:`
    window.Stripe = function() { return {createEmbeddedCheckoutPage: async function(options) {
      let root;
      return { mount: function(el) { root=el; el.innerHTML='<p>Secure payment form</p><button type="button">Mock payment complete</button>'; el.querySelector('button').onclick=options.onComplete; },
        destroy:function(){if(root)root.innerHTML='';} };
    }};};
  `}));
  await page.goto('/plans');
  // Phones name the page on the terracotta header; wider screens keep the page title.
  await expect(page.getByRole('heading', { name: /^แพ็กเกจ( Pro)?$/ }).first()).toBeVisible();
  // A fresh non-Pro account may get the daily Pro promo after data loads; close it when it comes.
  const promoClose = page.getByRole('button', { name: 'ปิด', exact: true });
  if (await promoClose.waitFor({ state: 'visible', timeout: 2_500 }).then(() => true, () => false)) {
    await promoClose.click();
    await expect(promoClose).toHaveCount(0);
  }
  return billingRequests;
}

test('abandoned orders never show a cancel banner and a closed form allows another choice',async({page})=>{
  const requests=await openPlans(page,{status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false},'');
  await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
  await expect(page.getByText('Secure payment form')).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'ปิด',exact:true}).click();
  await expect(page.getByRole('button',{name:'ยกเลิกรายการที่ยังไม่ชำระ',exact:true})).toHaveCount(0);
  // Another choice: the same month by QR.
  await page.getByTestId('pro-card').getByRole('button',{name:/^สแกนจ่าย/}).click();
  await expect(page.getByRole('dialog',{name:'ชำระด้วย QR พร้อมเพย์'})).toBeVisible();
  await expect(page.getByText('Secure payment form')).toBeVisible();
  expect(requests.map(r=>r.postDataJSON())).toEqual([{action:'checkout',period:'month',autoRenew:true,saveCard:true,consentVersion:CARD_CONSENT_VERSION},{action:'promptpay_checkout',period:'month'}]);
  await expect(page).toHaveURL(/\/plans/);
});

test('a free account opens an inline card form for the monthly price', async ({ page }) => {
  // The UI submits the period; the server fixes price and duration.
  const stripeUrl = 'https://checkout.stripe.com/c/pay/cs_test_intro';
  const requests = await openPlans(page, {
    status: 'free',
    plan: null,
    current_period_end: null,
    cancel_at_period_end: false,
    stripe_status: null,
    has_subscription: false,
    intro_eligible: true,
    managed: false,
  }, stripeUrl);

  const plans = page.locator('#main-content');
  await plans.getByTestId('pro-actions').getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true }).click();

  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].method()).toBe('POST');
  expect(requests[0].headers()['x-csrf-protection']).toBe('1');
  expect(requests[0].postDataJSON()).toMatchObject({ action: 'checkout', period: 'month', autoRenew: true, saveCard: true });
  await expect(page.getByRole('dialog',{name:'ชำระด้วยบัตร'})).toBeVisible();
  await expect(page.getByText('Secure payment form')).toBeVisible();
  await expect(page).toHaveURL(/\/plans/);
});

// Owner, 2027-01-03: the website is free and Pro is ฿169, scanned first without linking a card, with nothing added.
test('the two plan cards stay readable on a phone: ซื้อขาด beside Pro, scan to pay first, no fee, no period switch', async ({ page }) => {
  await page.clock.setSystemTime(SALE);
  await page.setViewportSize({ width: 375, height: 812 });
  await openPlans(page, FREE, '');
  const plans = page.locator('#main-content');
  await expect(plans.getByRole('heading', { name: /เห็นงานทุกชิ้นบนบอร์ดเดียว\s*ตั้งแต่รับงานจนได้รับเงิน/ })).toBeVisible();
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    const line = (await plans.locator('.pf-title-grad').boundingBox())!;
    const hero = (await plans.locator('.pf-hero').boundingBox())!;
    expect(line.height, `${width}`).toBeLessThan(48);
    expect(line.x, `${width}`).toBeGreaterThanOrEqual(hero.x - 0.5);
    expect(line.x + line.width, `${width}`).toBeLessThanOrEqual(hero.x + hero.width + 0.5);
    expect(await plans.evaluate(el => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true);
    expect(await textOverlapIssues(page), `${width}`).toEqual([]);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  const swipe = page.getByTestId('plan-tiers');
  await expect(swipe.locator('.pf-tier')).toHaveCount(2);
  await expect(page.getByTestId('web-price').locator('.plan-figure')).toHaveText('฿69');
  await expect(page.getByTestId('web-deal')).toContainText('฿99');
  await expect(page.getByTestId('web-actions').getByRole('button')).toHaveText(['สแกนจ่าย ฿69', 'จ่ายด้วยบัตร']);
  const price = page.getByTestId('pro-price').locator('.plan-figure');
  await expect(price).toHaveText('฿169');
  const size = await price.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(28);
  expect(size).toBeLessThanOrEqual(40);
  const dots = swipe.locator('.pf-dots button');
  await expect(dots).toHaveCount(2);
  await dots.nth(1).click();
  await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect.poll(async () => { const box = (await page.getByTestId('pro-card').boundingBox())!; return box.x >= 0 && box.x + box.width <= 375; }).toBe(true);
  await expect(page.getByTestId('pro-actions').getByRole('button')).toHaveText(['สแกนจ่าย ฿169', 'จ่ายด้วยบัตร']);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(plans.getByText('จ่ายเท่าราคาที่แสดง ไม่บวกค่าธรรมเนียม')).toBeVisible();
  await expect(plans).not.toContainText(/โทเคน|Plus|฿188|฿19(?!\d)|฿83|฿115/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('PromptPay opens inside the site with its exact price and one-time payment guidance', async ({ page }) => {
  const stripeUrl = 'https://checkout.stripe.com/c/pay/cs_test_promptpay';
  const requests = await openPlans(page, {
    status: 'free',
    plan: null,
    current_period_end: null,
    cancel_at_period_end: false,
    stripe_status: null,
    has_subscription: false,
    intro_eligible: true,
    managed: false,
  }, stripeUrl, {
    destination: 'promptpay',
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  });

  const plans = page.locator('#main-content');
  await plans.getByRole('button', { name: 'สแกนจ่าย ฿169', exact: true }).click();
  // Status GETs may already have polled by the time the click resolves on a busy host.
  const checkoutRequests = () => requests.filter(request => request.method() === 'POST');
  await expect.poll(() => checkoutRequests().length).toBe(1);
  expect(checkoutRequests()[0].postDataJSON()).toEqual({ action: 'promptpay_checkout', period: 'month' });
  const dialog = page.getByRole('dialog', { name: 'ชำระด้วย QR พร้อมเพย์' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Pro 1 เดือน · ฿169/)).toBeVisible();
  await expect(dialog.getByText('Secure payment form')).toBeVisible();
  await expect(dialog.getByRole('link',{name:/เปิด QR ใน Stripe/})).toHaveCount(0);
  await expect(page).toHaveURL(/\/plans/);
});

// Owner, 2026-12-08: someone whose card plan was not renewed (the renewal failed, or renewal was turned off and the paid
// time is over) pays again with the same card and QR buttons as anyone else, not จัดการการสมัครสมาชิก opening Stripe's
// Reactivate plan page. The server closes the old subscription before the new payment (tests/prepaid-http.test.ts).
for (const [name, left] of [
  ['a failed renewal', { status: 'past_due', stripe_status: 'past_due', cancel_at_period_end: false }],
  ['renewal turned off, paid time over', { status: 'canceled', stripe_status: 'active', cancel_at_period_end: true }],
] as const) {
  test(`${name} with no paid time sells card and QR again, not Stripe's page`, async ({ page }) => {
    const requests = await openPlans(page, {
      ...left, plan: 'pro_prepaid', current_period_end: null,
      has_subscription: true, intro_eligible: false, managed: true, custom_card_subscription: true,
    }, 'https://billing.stripe.com/p/session/cs_test_left_behind');
    const main = page.locator('#main-content');
    await expect(main.getByRole('button', { name: 'จัดการการสมัครสมาชิก', exact: true })).toHaveCount(0);
    const pro = page.getByTestId('pro-card');
    await expect(pro.getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true })).toBeVisible();
    await pro.getByRole('button', { name: 'สแกนจ่าย ฿169', exact: true }).click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0].postDataJSON()).toMatchObject({ action: 'promptpay_checkout', period: 'month' });
  });
}

// The petting squirrel on the Pro card left with design F (owner, 2026-10-29: no squirrel on the plans page, phones too).

test('plans page: only ซื้อขาด and Pro, and nothing can be paid while the checkout is closed',async({page})=>{
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.clock.setSystemTime(SALE);
  const requests=await openPlans(page,FREE,'',{},false,false);
  const main=page.locator('#main-content'),card=page.getByTestId('pro-card');
  await expect(page.getByTestId('plan-tiers').locator('.pf-tier')).toHaveCount(2);
  await expect(page.getByTestId('web-card').getByRole('heading',{name:'ซื้อขาด',exact:true})).toBeVisible();
  await expect(card.getByRole('heading',{name:'Pro',exact:true})).toBeVisible();
  await expect(page.getByTestId('pro-price').locator('.plan-figure')).toHaveText('฿169');
  await expect(card).toContainText('ใช้ผ่าน LINE พิมพ์บอกเลขาก็จดงานให้');
  await expect(main).not.toContainText(/โทเคน|฿1,490|฿459/);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(card.getByRole('button',{name:'เปิดรับชำระเร็ว ๆ นี้',exact:true})).toBeDisabled();
  await expect(page.getByTestId('pro-actions').getByTestId('checkout-not-open')).toBeVisible();
  await expect(card.getByRole('button',{name:/สแกนจ่าย|จ่ายด้วยบัตร/})).toHaveCount(0);
  // the whole table waits behind its button on a computer
  await expect(page.getByTestId('plan-compare')).toHaveCount(0);
  await page.getByTestId('compare-toggle').click();
  const table=page.getByTestId('plan-compare').getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText([/สิ่งที่ได้/,/ซื้อขาด.*฿69/,/Pro.*฿169/]);
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(requests).toEqual([]);
});

// Owner, 2027-01-03: ซื้อขาด ฿69 until 10 January, ฿99 from then; who has paid, and who may no longer add, is said above the cards.
for (const [name, now, licence, price, says] of [
  ['the week before', '2027-01-04T03:00:00Z', false, 69, 'ตั้งแต่ 11 ม.ค. 2570 บัญชีที่ยังไม่ชำระเปิดดูข้อมูลเดิมได้ แต่เพิ่มรายการใหม่ไม่ได้'],
  ['after the lock', '2027-01-12T03:00:00Z', false, 99, 'เพิ่มรายการใหม่ได้เมื่อซื้อขาดหรือสมัคร Pro'],
  ['bought', '2027-01-12T03:00:00Z', true, 99, 'ซื้อขาดแล้ว ใช้บนเว็บได้ตลอด'],
] as const) test(`ซื้อขาด on the plans page, ${name}: its price, its buttons and what is said`, async ({ page }) => {
  await page.clock.setSystemTime(new Date(now));
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.route('**/api/assistant?bills=1', route => route.fulfill({ json: { enabled: true, plan: 'trial', tokensLeft: 100, trialLeft: null, resetsAt: null, tokenLimit: 100, requestLimit: null, bills: { used: 3, limit: 10 } } }));
  await openPlans(page, FREE, '', {}, false, true, { web_licence: licence, licence_ready: true, sales_lock: true }, 169, user.created_at, licence);
  await expect(page.getByTestId('plan-status')).toContainText(says);
  await expect(page.getByTestId('web-price').locator('.plan-figure')).toHaveText(`฿${price}`);
  await expect(page.getByTestId('web-deal')).toHaveCount(price === 69 ? 1 : 0);
  await expect(page.getByTestId('web-without')).toContainText('ไม่รวมการใช้งานผ่าน LINE');
  await expect(page.getByTestId('web-actions').getByRole('button')).toHaveText(licence ? [] : [`สแกนจ่าย ฿${price}`, 'จ่ายด้วยบัตร']);
  await expect(page.getByTestId('pro-actions').getByRole('button')).toHaveText(['สแกนจ่าย ฿169', 'จ่ายด้วยบัตร']);
  // what the month has taken of the bills เลขา reads, only while the account still has เลขา
  await expect(page.getByTestId('bill-usage')).toHaveText(price === 69 ? ['เลขาอ่านบิลให้แล้ว 3 จาก 10 ใบในเดือนนี้'] : []);
  await page.getByTestId('compare-toggle').click();
  await expect(page.getByTestId('plan-compare').getByRole('row', { name: /^ใช้ผ่าน LINE/ }).getByRole('cell')).toHaveText(['ไม่มีใน ซื้อขาด', 'มีใน Pro']);
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('ซื้อขาด by QR: ฿69 exactly, no fee, no card, and it asks for ซื้อขาด once', async ({ page }) => {
  await page.clock.setSystemTime(SALE);
  await page.setViewportSize({ width: 390, height: 844 });
  const requests = await openPlans(page, FREE, '');
  await page.route('https://qr.stripe.com/test.png', route => route.fulfill({ contentType: 'image/png', body: PNG }));
  await page.route('**/api/billing?order_id=*', route => route.fulfill({ json: { paymentStatus: 'pending' } }));
  await page.route('**/api/billing', route => {
    if (route.request().method() === 'GET') return route.fallback();
    requests.push(route.request());
    return route.fulfill({ json: { destination: 'qr', qrImage: 'https://qr.stripe.com/test.png', orderId: 'web-1', period: 'once', tier: 'web', amount: 6900, months: 1200, expiresAt: new Date(SALE.getTime() + 15 * 60_000).toISOString() } });
  });
  await page.getByTestId('web-actions').getByRole('button', { name: 'สแกนจ่าย ฿69', exact: true }).click();
  const qr = page.getByRole('dialog', { name: 'สแกนเพื่อชำระเงิน' });
  await expect(qr.getByText('฿69', { exact: true })).toBeVisible();
  await expect(qr.getByTestId('qr-fee')).toHaveCount(0);
  await expect(qr).not.toContainText(/Pro 1 เดือน|1200/);
  expect(requests[0].postDataJSON()).toMatchObject({ action: 'promptpay_checkout', period: 'once', tier: 'web' });
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('until the database charges it, ซื้อขาด shows its price but cannot be paid, and nobody is warned or stopped', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2027-01-12T03:00:00Z'));
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.route('**/api/billing', route => route.fulfill({ json: { checkout_ready: true, subscription: FREE, pro_month: 188, licence: false, licence_ready: false, sales_lock: false } }));
  await openPlans(page, FREE, '', {}, false, true, { web_licence: false, licence_ready: false, sales_lock: false });
  await page.unroute('**/api/billing');
  await page.route('**/api/billing', route => route.fulfill({ json: { checkout_ready: true, subscription: FREE, pro_month: 188, licence: false, licence_ready: false, sales_lock: false } }));
  await page.reload();
  await expect(page.getByTestId('web-actions').getByRole('button')).toHaveText(['เปิดรับชำระเร็ว ๆ นี้']);
  await expect(page.getByTestId('plan-status')).toHaveCount(0);
  await expect(page.getByTestId('pro-actions').getByRole('button').first()).toHaveText('สแกนจ่าย ฿188');
});

// Until the owner has run the price change (docs/PREPAID_BILLING.md) a month is still charged ฿188: the page and both
// payment windows say so before anyone pays; at ฿169 there is one amount and no fee line.
for (const charged of [169, 188]) {
  test(`a month charged ฿${charged}: the page, the card window and the QR window show that amount before paying`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPlans(page, FREE, '', {}, false, true, {}, charged);
    await expect(page.getByTestId('pro-price').locator('.plan-figure')).toHaveText('฿169');
    await expect(page.locator('.pf-terms')).toContainText(charged === 169 ? 'จ่ายเท่าราคาที่แสดง ไม่บวกค่าธรรมเนียม' : 'ยอดที่ชำระตอนนี้ ฿188 รวมค่าธรรมเนียมชำระเงินแล้ว');
    await page.route('https://js.stripe.com/**', route => route.fulfill({ contentType: 'application/javascript', body: `
     window.Stripe=function(){return {initCheckoutElementsSdk:function(){let el; return {
      loadActions:async()=>({type:'success',actions:{confirm:async()=>({type:'success'})}}),
      createPaymentElement:()=>({on:(event,cb)=>{if(event==='ready')setTimeout(cb,10)},mount:root=>{el=root;root.innerHTML='<p>Secure card fields</p>'},destroy:()=>{if(el)el.innerHTML=''}})
     }}}};` }));
    await page.route('https://qr.stripe.com/test.png', route => route.fulfill({ contentType: 'image/png', body: PNG }));
    await page.route('**/api/billing?order_id=*', route => route.fulfill({ json: { paymentStatus: 'pending' } }));
    await page.route('**/api/billing', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { checkout_ready: true, subscription: FREE, pro_month: charged } });
      const qr = route.request().postDataJSON().action === 'promptpay_checkout';
      const order = { period: 'month', amount: charged * 100, months: 1, expiresAt: new Date(Date.now() + 45 * 60_000).toISOString() };
      return route.fulfill({ json: qr ? { ...order, destination: 'qr', qrImage: 'https://qr.stripe.com/test.png', orderId: 'qr-amount' }
        : { ...order, destination: 'embedded', customCard: true, autoRenew: true, saveCard: true, method: 'card', orderId: 'card-amount', clientSecret: 'cs_amount', publishableKey: 'pk_test_card' } });
    });
    const pro = page.getByTestId('pro-card');
    await pro.getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true }).click();
    const card = page.getByRole('dialog', { name: 'ชำระด้วยบัตร' });
    await expect(card.getByRole('button', { name: `ยืนยันชำระ ฿${charged} และบันทึกบัตร`, exact: true })).toBeVisible();
    await expect(card.getByText(new RegExp(`รอบถัดไป ฿${charged} ทุกเดือน`))).toBeVisible();
    await expect(card.getByTestId('card-fee-breakdown')).toHaveText(charged === 169 ? [] : ['ค่าสมาชิก฿169ค่าธรรมเนียมชำระเงิน฿19']);
    await expect(card.locator('label', { has: page.getByRole('checkbox') })).toHaveText('ยินยอมให้ต่ออายุ Pro และตัดเงินอัตโนมัติทุกเดือนตามราคาที่กำหนด จนกว่าจะยกเลิก');
    expect(await textOverlapIssues(page)).toEqual([]);
    await card.getByRole('button', { name: 'ปิด', exact: true }).click();
    await pro.getByRole('button', { name: `สแกนจ่าย ฿${charged}`, exact: true }).click();
    const qr = page.getByRole('dialog', { name: 'สแกนเพื่อชำระเงิน' });
    await expect(qr.getByText(`฿${charged}`, { exact: true })).toBeVisible();
    await expect(qr.getByTestId('qr-fee')).toHaveText(charged === 169 ? [] : ['ค่าธรรมเนียมชำระเงิน฿19']);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('plans page: an active Pro member sees the status in the card and manages the subscription',async({page})=>{
  const stripeUrl='https://billing.stripe.com/p/session/cs_test_active';
  const requests=await openPlans(page,{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,stripe_status:'active',has_subscription:true,intro_eligible:false,managed:true},stripeUrl);
  const status=page.getByTestId('plan-status');
  await expect(status).toContainText('Pro');
  await expect(status).toContainText('ต่ออายุอัตโนมัติ');
  await expect(page.getByTestId('pro-card').getByRole('button',{name:/^สแกนจ่าย/})).toHaveCount(0);
  await page.getByTestId('pro-card').getByRole('button',{name:'จัดการการสมัครสมาชิก',exact:true}).click();
  await expect.poll(()=>requests.filter(request=>request.method()==='POST').length).toBe(1);
  expect(requests.find(request=>request.method()==='POST')!.postDataJSON()).toEqual({action:'portal'});
  await expect(page).toHaveURL(stripeUrl);
});

test('checkout success keeps polling and keeps its marker until a delayed webhook becomes active', async ({ page }) => {
  test.setTimeout(20_000);
  const free: SubscriptionFixture = {
    status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false,
    stripe_status: null, has_subscription: false, intro_eligible: true, managed: true,
  };
  const active: SubscriptionFixture = {
    status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z', cancel_at_period_end: false,
    stripe_status: 'active', has_subscription: true, intro_eligible: false, managed: true,
  };
  let billingReads = 0;
  let releaseActive!: () => void;
  const activeGate = new Promise<void>(resolve => { releaseActive = resolve; });

  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'Billing test user' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: free } }));
  await page.route('**/api/billing', async route => {
    billingReads += 1;
    if (billingReads >= 8) await activeGate;
    await route.fulfill({ json: { subscription: billingReads >= 8 ? active : free } });
  });

  await page.goto('/app?checkout=success&session_id=cs_test_delayed&keep=1');
  await expect.poll(() => billingReads, { timeout: 10_000 }).toBeGreaterThanOrEqual(6);
  expect(new URL(page.url()).searchParams.get('checkout')).toBe('success');
  expect(await page.evaluate(() => sessionStorage.getItem('cashflow_checkout_pending_owner'))).toBe(user.id);

  releaseActive();
  await expect.poll(() => billingReads, { timeout: 10_000 }).toBeGreaterThanOrEqual(8);
  await expect(proWelcome(page)).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get('checkout')).toBeNull();
  expect(new URL(page.url()).searchParams.get('keep')).toBe('1');
  expect(new URL(page.url()).searchParams.get('session_id')).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('cashflow_checkout_pending_owner'))).toBeNull();
});

test('a direct account switch clears plan state and rejects the old checkout poll response', async ({ page }) => {
  const accountA = { ...user, email: 'account-a@example.com' };
  const accountB = { ...user, id: '22222222-2222-4222-8222-222222222222', email: 'account-b@example.com' };
  const active: SubscriptionFixture = {
    status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z', cancel_at_period_end: false,
    stripe_status: 'active', has_subscription: true, intro_eligible: false, managed: true,
  };
  const free: SubscriptionFixture = {
    status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false,
    stripe_status: null, has_subscription: false, intro_eligible: true, managed: false,
  };
  let currentUser = accountA;
  let releaseOldBilling!: () => void;
  let releaseAccountB!: () => void;
  const oldBillingGate = new Promise<void>(resolve => { releaseOldBilling = resolve; });
  const accountBGate = new Promise<void>(resolve => { releaseAccountB = resolve; });
  const billingAccounts: string[] = [];

  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: currentUser } } }));
  await page.route('**/api/profile', route => {
    const accountId = route.request().headers()['x-account-id'];
    return route.fulfill({ json: { userId: accountId, publicId: accountId === accountB.id ? 'SQ-B' : 'SQ-A', displayName: accountId === accountB.id ? 'Account B' : 'Account A' } });
  });
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/data*', async route => {
    const accountId = route.request().headers()['x-account-id'];
    if (accountId === accountB.id) await accountBGate;
    await route.fulfill({ json: { snapshot, versions, subscription: accountId === accountB.id ? free : active } });
  });
  await page.route('**/api/billing', async route => {
    billingAccounts.push(route.request().headers()['x-account-id']);
    await oldBillingGate;
    try { await route.fulfill({ json: { subscription: active } }); } catch { /* The fixed client aborts this A request. */ }
  });

  await page.goto('/plans?checkout=success&session_id=cs_test_account_a');
  await expect(page.getByText('Account A', { exact: true }).first()).toBeVisible();
  await expect.poll(() => billingAccounts.length).toBeGreaterThanOrEqual(1);

  currentUser = accountB;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Account B', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'เปิดเมนูโปรไฟล์' }).click();
  await expect(page.getByText('FREE', { exact: true })).toBeVisible();

  releaseOldBilling();
  await page.waitForTimeout(250);
  await expect(page.getByText('FREE', { exact: true })).toBeVisible();
  expect(billingAccounts.filter(id => id === accountA.id).length).toBeGreaterThanOrEqual(1);

  releaseAccountB();
  await expect(page.getByText('FREE', { exact: true })).toBeVisible();
});

test('banned Pro explains admin unlock and offers no purchase button', async ({page}) => {
  const requests=await openPlans(page,{status:'canceled',plan:'admin_revoked',current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false},'https://checkout.stripe.com/blocked',{},false,false);
  await expect(page.getByText('บัญชีนี้ถูกแบน Pro กรุณาติดต่อแอดมินเพื่อปลดแบนก่อนสมัครใหม่')).toBeVisible();
  await expect(page.getByRole('button',{name:/สแกนจ่าย|จ่ายด้วยบัตร/})).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test('embedded completion waits for authoritative payment before showing Pro',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 await page.getByRole('button',{name:'Mock payment complete'}).click();
 await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toBeVisible();
 await expect(proWelcome(page)).toHaveCount(0);
 await page.route('**/api/billing',route=>route.fulfill({json:{checkout_ready:true,subscription:{...free,status:'active',plan:'pro_prepaid',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await expect(proWelcome(page)).toBeVisible({timeout:10000});
});

test('direct QR displays at once in our modal without a card, a Stripe form or a Continue button',async({page})=>{
  const plan={period:'month',amount:16900,months:1};
  const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
  await openPlans(page,free,'');
  let posted:any;let paymentStatus='pending';let paid=false;
  await page.route('https://qr.stripe.com/test.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5xkAAAAASUVORK5CYII=','base64')}));
  await page.route('**/api/billing?order_id=*',route=>route.fulfill({json:{paymentStatus}}));
  await page.route('**/api/billing',route=>{
    if(route.request().method()==='POST'){posted=route.request().postDataJSON();return route.fulfill({json:{destination:'qr',qrImage:'https://qr.stripe.com/test.png',orderId:'qr-test',period:plan.period,amount:plan.amount,months:plan.months,expiresAt:new Date(Date.now()+45*60_000).toISOString()}});}
    return route.fulfill({json:{checkout_ready:true,subscription:paid?{...free,status:'active',plan:'pro_prepaid',current_period_end:'2099-01-01T00:00:00Z'}:free}});
  });
  await page.getByTestId('pro-card').getByRole('button',{name:/^สแกนจ่าย/}).click();
  const dialog=page.getByRole('dialog',{name:'สแกนเพื่อชำระเงิน'});
  await expect(dialog.getByRole('img',{name:'QR พร้อมเพย์สำหรับชำระ Pro'})).toBeVisible();
  await expect(dialog.getByText(`฿${(plan.amount/100).toLocaleString('th-TH')}`,{exact:true})).toBeVisible();
  await expect(dialog.locator('iframe')).toHaveCount(0);await expect(dialog.getByText('Secure payment form')).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:/ดำเนินการต่อ|Continue/})).toHaveCount(0);
  expect(posted).toEqual({action:'promptpay_checkout',period:plan.period});
  await expect(page).toHaveURL(/\/plans/);await expect(proWelcome(page)).toHaveCount(0);
  paymentStatus='paid';await expect(dialog.getByText('รับชำระแล้ว กำลังเปิดสิทธิ์ Pro…')).toBeVisible({timeout:8000});
  await expect(proWelcome(page)).toHaveCount(0);
  paid=true;await expect(proWelcome(page)).toBeVisible({timeout:12000});
 });

// บันทึกรูป QR (tester feedback, 2026-11-28): save the QR as a picture to pay from the bank app without a screenshot. The
// picture comes through our own /api/billing (the page may not read Stripe's image), with the amount and plan on it.
test('direct QR modal saves the QR as a picture with the amount on it',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
 await page.route('https://qr.stripe.com/test.png',route=>route.fulfill({contentType:'image/png',body:png}));
 await page.route('**/api/billing?order_id=*',route=>route.fulfill({json:{paymentStatus:'pending'}}));
 const asked:string[]=[];
 await page.route('**/api/billing?qr_image=*',route=>{asked.push(route.request().url());return route.fulfill({contentType:'image/png',body:png});});
 await page.route('**/api/billing',route=>{
   if(route.request().method()==='POST')return route.fulfill({json:{destination:'qr',qrImage:'https://qr.stripe.com/test.png',orderId:'qr-test',period:'month',amount:16900,months:1,expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
   return route.fulfill({json:{checkout_ready:true,subscription:free}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/^สแกนจ่าย/}).click();
 const dialog=page.getByRole('dialog',{name:'สแกนเพื่อชำระเงิน'});
 const save=dialog.getByTestId('qr-save');
 await expect(save).toHaveText('บันทึกรูป QR');
 const download=page.waitForEvent('download');
 await save.click();
 const file=await download;
 expect(file.suggestedFilename()).toBe('krarok-promptpay-qr.png');
 expect(asked.at(-1)).toContain('qr_image=qr-test');
 // The saved file is the composed picture (1080 wide with the amount), not the bare 1×1 test QR.
 const saved=fs.readFileSync(await file.path());
 expect(saved.readUInt32BE(16)).toBe(1080);
 await expect(save).toHaveText('บันทึกรูปแล้ว');
 await expect(dialog.getByText('เปิดแอปธนาคาร แล้วเลือกสแกนจากรูปในอัลบั้ม')).toBeVisible();
 // The app's orange primary button, so it is seen on the white sheet.
 expect(await save.evaluate(e=>getComputedStyle(e).backgroundImage+getComputedStyle(e).backgroundColor)).not.toBe('nonergba(0, 0, 0, 0)');
});

test('custom card uses CI fonts and disclosed button consent without a save checkbox; renewal consent is unticked and gates payment',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 const requests=await openPlans(page,free,'');
 await page.route('https://js.stripe.com/**',route=>route.fulfill({contentType:'application/javascript',body:`
  window.Stripe=function(){return {initCheckoutElementsSdk:function(options){window.__cardAppearance=options.elementsOptions;let el; return {
   loadActions:async()=>({type:'success',actions:{confirm:async(options)=>{window.__cardConfirm=options;return {type:'success'}}}}),
   createPaymentElement:()=>({on:(event,cb)=>{if(event==='ready')setTimeout(cb,10)},mount:root=>{el=root;root.innerHTML='<p>Secure card fields</p>'},destroy:()=>{if(el)el.innerHTML=''}})
  }}}};
 `}));
 let attempt=0;
 await page.route('**/api/billing',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  requests.push(route.request());const body=route.request().postDataJSON();attempt++;
  return route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:body.autoRenew,saveCard:body.saveCard,period:body.period,
   amount:16900,months:1,method:'card',orderId:'test-'+attempt,clientSecret:'cs_card_secret_'+attempt,publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const auto=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
 await expect(auto).not.toBeChecked();
 await expect(page.getByRole('checkbox',{name:/จำบัตรไว้ใช้ครั้งหน้า/})).toHaveCount(0);
 await expect(page.getByText(/เมื่อกดยืนยันชำระ คุณยินยอมให้ Stripe บันทึกบัตร/)).toBeVisible();
 const appearance=await page.evaluate(()=> (window as any).__cardAppearance);
 expect(appearance.appearance.variables.fontFamily).toContain('IBM Plex Sans Thai');
 expect(appearance.fonts[0].cssSrc).toContain('IBM+Plex+Sans+Thai');
 expect(await page.evaluate(()=> (window as any).__cardConfirm)).toBeUndefined();
 expect(requests.at(-1)?.postDataJSON()).toMatchObject({autoRenew:true,saveCard:true,consentVersion:CARD_CONSENT_VERSION});
 const pay=page.getByRole('button',{name:'ยืนยันชำระ ฿169 และบันทึกบัตร',exact:true});
 await expect(page.getByTestId('card-fee-breakdown')).toHaveCount(0); // ฿169 and nothing added (owner, 2027-01-03)
 await expect(pay).toBeDisabled(); // nothing is charged before the renewal consent
 await auto.click();await expect(auto).toBeChecked();
 await expect(pay).toBeEnabled();
 await auto.click();await expect(auto).not.toBeChecked();await expect(pay).toBeDisabled();
 await auto.click();
 expect(requests.length).toBe(1); // ticking never prepares another payment, so typed card data stays
 await pay.click();
 await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toBeVisible();
 expect(await page.evaluate(()=> (window as any).__cardConfirm)).toMatchObject({savePaymentMethod:true});
 // The session already carries its return_url; Stripe refuses a second one from confirm() (owner's live payment, 2026-10-31).
 expect(await page.evaluate(()=> 'returnUrl' in ((window as any).__cardConfirm||{}))).toBe(false);
 await expect(page).toHaveURL(/\/plans/);
});

test('our cancel-renewal control keeps the already-paid end date and confirms cancellation from the server',async({page})=>{
 const subscription={status:'active',plan:'pro_prepaid',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,stripe_status:'active',has_subscription:true,intro_eligible:false,managed:true,custom_card_subscription:true};
 await openPlans(page,subscription,'https://billing.stripe.com/p/session/test');
 const writes:any[]=[];
 await page.route('**/api/billing',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription}});
  const body=route.request().postDataJSON();writes.push(body);
  subscription.cancel_at_period_end=body.action==='stop_auto_renewal';
  return route.fulfill({json:body.action==='stop_auto_renewal'?{canceled:true}:{resumed:true,synced:true}});
 });
 await page.getByRole('button',{name:'ปิดการต่ออายุอัตโนมัติ',exact:true}).click();
 await expect(page.getByText('ปิดการต่ออายุแล้ว จะไม่ตัดเงินรอบถัดไป')).toBeVisible();
 expect(writes).toEqual([{action:'stop_auto_renewal'}]);
 expect(subscription.current_period_end).toBe('2099-01-01T00:00:00Z');
 // Owner, 2026-12-08: changed their mind → turn it back on at once, without paying again before the paid time ends.
 await page.getByRole('dialog',{name:'ปิดการต่ออายุแล้ว'}).getByRole('button',{name:'ตกลง'}).click();
 await page.getByRole('button',{name:'เปิดการต่ออายุอีกครั้ง',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'เปิดการต่ออายุแล้ว'})).toContainText('ระบบจะต่ออายุและตัดเงินเมื่อครบรอบที่ชำระแล้ว');
 await page.getByRole('dialog',{name:'เปิดการต่ออายุแล้ว'}).getByRole('button',{name:'ตกลง'}).click();
 await expect(page.getByRole('button',{name:'ปิดการต่ออายุอัตโนมัติ',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'เปิดการต่ออายุอีกครั้ง',exact:true})).toHaveCount(0);
 expect(writes).toEqual([{action:'stop_auto_renewal'},{action:'resume_auto_renewal'}]);
});


test('ticking the renewal consent is instant and never prepares another payment',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 await page.route('https://js.stripe.com/**',route=>route.fulfill({contentType:'application/javascript',body:`
 window.__mounts=0;
 window.Stripe=function(){return {initCheckoutElementsSdk:function(options){let el;return {
 loadActions:async()=>({type:'success',actions:{confirm:async()=>{window.__confirmedSession=options.clientSecret;return {type:'success'}}}}),
 createPaymentElement:()=>({on:(event,cb)=>{if(event==='ready')setTimeout(cb,10)},mount:root=>{el=root;window.__mounts++;root.innerHTML='<p>Secure card fields</p>'},destroy:()=>{if(el)el.innerHTML=''}})
 }}}};` }));
 const writes:any[]=[];
 await page.route('**/api/billing',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  const body=route.request().postDataJSON();writes.push(body);const attempt=writes.length;
  return route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:body.autoRenew,saveCard:true,period:'month',amount:16900,months:1,method:'card',orderId:'slow-'+attempt,clientSecret:'cs_slow_'+attempt,publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const auto=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
 for(let i=0;i<4;i++){await auto.click();}
 await expect(auto).not.toBeChecked();
 await auto.check();await expect(auto).toBeChecked({timeout:250});
 await page.waitForTimeout(500);
 expect(writes.map(w=>w.autoRenew)).toEqual([true]);
 expect(await page.evaluate(()=>(window as any).__mounts)).toBe(1); // the card fields were never rebuilt
 const pay=page.getByRole('button',{name:'ยืนยันชำระ ฿169 และบันทึกบัตร',exact:true});
 await expect(pay).toBeEnabled();await pay.click();
 await expect.poll(()=>page.evaluate(()=>(window as any).__confirmedSession)).toBe('cs_slow_1');
});

test('failed renewal preparation keeps the choice, blocks payment and reconciles before retry',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 await page.route('https://js.stripe.com/**',route=>route.fulfill({contentType:'application/javascript',body:`
 window.Stripe=function(){return {initCheckoutElementsSdk:function(){let el;return {
 loadActions:async()=>({type:'success',actions:{confirm:async()=>({type:'success'})}}),
 createPaymentElement:()=>({on:(event,cb)=>{if(event==='ready')setTimeout(cb,10)},mount:root=>{el=root;root.innerHTML='<p>Secure card fields</p>'},destroy:()=>{if(el)el.innerHTML=''}})
 }}}};` }));
 const writes:any[]=[];
 await page.route('**/api/billing',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  const body=route.request().postDataJSON();writes.push(body);const attempt=writes.length;
  if(attempt===2)return route.fulfill({status:503,json:{error:'Temporary outage'}});
  // The first answer is an older one-time order, which the dialog must turn into the renewal.
  return route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:attempt===1?false:body.autoRenew,saveCard:true,period:'month',amount:16900,months:1,method:'card',orderId:'retry-'+attempt,clientSecret:'cs_retry_'+attempt,publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const auto=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
 await expect(page.getByRole('alert')).toContainText('ตัวเลือกของคุณยังอยู่');
 await auto.check();
 await expect(auto).toBeChecked();await expect(auto).toBeEnabled();
 await expect(page.getByRole('button',{name:'ยืนยันชำระ ฿169 และบันทึกบัตร',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'ลองเตรียมรายการอีกครั้ง',exact:true}).click();
 await expect.poll(()=>writes.length).toBe(3);expect(writes[2].autoRenew).toBe(true);
 await expect(page.getByRole('button',{name:'ยืนยันชำระ ฿169 และบันทึกบัตร',exact:true})).toBeEnabled();
 await expect(auto).toBeChecked();
});

test('card SDK loads during server preparation and fields mount before confirmation actions finish',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 let scriptLoaded=false;
 await page.route('https://js.stripe.com/**',route=>{
  scriptLoaded=true;
  return route.fulfill({contentType:'application/javascript',body:`
   window.Stripe=function(){return {initCheckoutElementsSdk:()=>({
    loadActions:()=>new Promise(resolve=>{window.__releaseCardActions=()=>resolve({type:'success',actions:{confirm:async()=>({type:'success'})}})}),
    createPaymentElement:()=>{let ready,el;return {on:(event,cb)=>{if(event==='ready')ready=cb},mount:root=>{el=root;root.innerHTML='<p>Secure card fields</p>';ready()},destroy:()=>{if(el)el.innerHTML=''}}}
   })}};
  `});
 });
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/billing',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  await gate;
  await route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:true,saveCard:true,period:'month',
   amount:16900,months:1,method:'card',orderId:'speed-test',clientSecret:'cs_speed_secret',publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 try {
  await expect(page.getByRole('dialog',{name:'ชำระด้วยบัตร'})).toBeVisible();
  await expect(page.getByText('กำลังเตรียมช่องกรอกบัตร…',{exact:true})).toBeVisible();
  await expect.poll(()=>scriptLoaded).toBe(true);
 } finally {release();}
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const pay=page.getByRole('button',{name:'ยืนยันชำระ ฿169 และบันทึกบัตร',exact:true});
 await expect(pay).toBeDisabled();
 await page.evaluate(()=>(window as any).__releaseCardActions());
 await expect(pay).toBeDisabled(); // ready, but waiting for the renewal consent
 await page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/}).check();
 await expect(pay).toBeEnabled();
});

test('closing the immediate card dialog never reopens it when a delayed server response arrives',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 await page.route('https://js.stripe.com/**',route=>route.fulfill({contentType:'application/javascript',body:'window.Stripe=function(){return {}};'}));
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/billing',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  await gate;
  await route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:true,saveCard:true,period:'month',amount:16900,months:1,method:'card',orderId:'late',clientSecret:'cs_late_secret',publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'ชำระด้วยบัตร'});
 try {await dialog.getByRole('button',{name:'ปิด',exact:true}).click();} finally {release();}
 await expect(page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true})).toBeEnabled();
 await expect(dialog).toHaveCount(0);
});

// Provider boundary simulation: the wallet supplies its own authorization event;
// blank traditional card fields must not be used to confirm this payment.
async function openWalletCheckout(page: Page) {
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 const writes:any[]=[];
 await page.route('**/api/billing',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  const body=route.request().postDataJSON();writes.push(body);
  const plan={amount:16900,months:1};
  return route.fulfill({json:{...plan,destination:'embedded',customCard:true,autoRenew:body.autoRenew,saveCard:true,period:body.period,method:'card',orderId:'wallet-'+writes.length,clientSecret:'cs_wallet_'+writes.length,publishableKey:'pk_test_wallet',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.route('https://js.stripe.com/**',route=>route.fulfill({contentType:'application/javascript',body:`
 window.__walletCalls=[];window.__walletFailures=0;window.__walletMode='success';
 window.Stripe=function(){return {initCheckoutElementsSdk:function(options){return {
  loadActions:async()=>({type:'success',actions:{confirm:async(args)=>{
   if(args.expressCheckoutConfirmEvent!==window.__walletEvent)throw Error('Wallet authorization event missing');
   window.__walletCalls.push({secret:options.clientSecret,save:args.savePaymentMethod});
   if(window.__walletMode==='throw')throw Error('Provider error with confidential data: cs_hidden_secret');
   await new Promise(resolve=>setTimeout(resolve,30));return {type:'success'};
  }}}),
  createPaymentElement:()=>{let root,ready;return {on:(e,cb)=>{if(e==='ready')ready=cb},mount:el=>{root=el;el.innerHTML='<p>Blank card form</p>';ready()},destroy:()=>{if(root)root.innerHTML=''}}},
  createExpressCheckoutElement:()=>{let root;const handlers={};return {on:(e,cb)=>{handlers[e]=cb},mount:el=>{
   root=el;el.innerHTML='<button type="button">Google Pay test</button>';
   el.querySelector('button').onclick=()=>{
    const event={expressPaymentType:'google_pay',paymentFailed:()=>{window.__walletFailures++}};
    window.__walletEvent=event;handlers.confirm(event);handlers.confirm(event);
   };
   handlers.ready({availablePaymentMethods:{googlePay:!window.__walletUnavailable}});
  },destroy:()=>{if(root)root.innerHTML=''}}}
 }}}};`}));
 await page.getByTestId('pro-card').getByRole('button',{name:'จ่ายด้วยบัตร',exact:true}).click();
 await expect(page.getByText('Blank card form')).toBeVisible();
 return writes;
}
test('wallet waits for the renewal consent, then uses native authorization exactly once',async({page})=>{
  const writes=await openWalletCheckout(page);
  const consent=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
  await expect(consent).not.toBeChecked();
  await expect(page.getByTestId('wallet-buttons')).toHaveAttribute('inert','');
  await consent.check();
  await expect(page.getByTestId('wallet-buttons')).not.toHaveAttribute('inert','');
  expect(writes.length).toBe(1);
  await page.getByRole('button',{name:'Google Pay test',exact:true}).click();
  await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toBeVisible();
  expect(await page.evaluate(()=>(window as any).__walletCalls)).toEqual([{secret:'cs_wallet_1',save:true}]);
  expect(writes.at(-1)).toMatchObject({period:'month',autoRenew:true,saveCard:true});
});
test('wallet thrown failure releases the payment control, hides confidential errors and allows retry',async({page})=>{
 await openWalletCheckout(page);
 await page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/}).check();
 await page.evaluate(()=>{(window as any).__walletMode='throw'});
 await page.getByRole('button',{name:'Google Pay test',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('ยืนยันผ่านกระเป๋าเงินไม่สำเร็จ');
 await expect(page.getByRole('alert')).not.toContainText('cs_hidden_secret');
 await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toHaveCount(0);
 await expect(page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/})).toBeEnabled();
 await page.evaluate(()=>{(window as any).__walletMode='success'});
 await page.getByRole('button',{name:'Google Pay test',exact:true}).click();
 await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toBeVisible();
});
test('wallet unavailable never presents a blank Google Pay tab and leaves the card path usable',async({page})=>{
 await page.addInitScript(()=>{(window as any).__walletUnavailable=true});
 await openWalletCheckout(page);
 await expect(page.getByTestId('wallet-buttons')).toBeHidden();
 await expect(page.getByText('Google Pay / Apple Pay ยังไม่พร้อมในเบราว์เซอร์นี้ ใช้ช่องกรอกบัตรด้านบนได้')).toBeVisible();
 await page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/}).check();
 await expect(page.getByRole('button',{name:'ยืนยันชำระ ฿169 และบันทึกบัตร',exact:true})).toBeEnabled();
});

// Plus is not sold since 3 Jan 2570; someone who has it keeps it, and can go to Pro once its paid month is over.
test('a Plus member: the page names Plus, says how many bills are read, and Pro waits until the paid month ends', async ({ page }) => {
  const until = new Date(Date.now() + 20 * 86400_000).toISOString();
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.route('**/api/assistant?bills=1', route => route.fulfill({ json: { enabled: true, plan: 'pro', tokensLeft: 500, trialLeft: null, resetsAt: null, tokenLimit: 500, requestLimit: null, bills: { used: 12, limit: 50 } } }));
  await openPlans(page, { ...FREE, status: 'active', plan: 'plus_prepaid', current_period_end: until }, '');
  const status = page.getByTestId('plan-status');
  await expect(status).toContainText('Plus');
  await expect(status).not.toContainText('Pro');
  await expect(page.getByTestId('bill-usage')).toHaveText('เลขาอ่านบิลให้แล้ว 12 จาก 50 ใบในเดือนนี้');
  await expect(page.getByTestId('pro-actions')).toHaveText('ตอนนี้ใช้ Plus อยู่ เปลี่ยนเป็น Pro ได้เมื่อรอบที่ชำระแล้วสิ้นสุด');
  await expect(page.getByTestId('pro-card').getByRole('button', { name: /สแกนจ่าย|จ่ายด้วยบัตร/ })).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-12-04 (an account that had subscribed before showed "กำลังเตรียมชำระ..." on every plan button): closing the
// card window while the server has not answered gives the buttons back at once, and so does coming back to the page.
test('closing the card window before the server answers never leaves the plan buttons on "กำลังเตรียมชำระ..."', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false }, '');
  await page.unroute('**/api/billing');
  await page.route('**/api/billing', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { checkout_ready: true, subscription: { status: 'free', plan: null } } });
    // The payment request never answers.
  });
  const pro = page.getByTestId('pro-actions');
  await pro.getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'ชำระด้วยบัตร' })).toBeVisible();
  await expect(pro.getByRole('button', { name: 'กำลังเตรียมชำระ…' }).first()).toBeDisabled();
  await page.getByRole('dialog', { name: 'ชำระด้วยบัตร' }).getByRole('button', { name: 'ปิด' }).click();
  await expect(pro.getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true })).toBeEnabled();
  // Back from Stripe through the browser's history (the page comes back as it left): the buttons are free again.
  await pro.getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(pro.getByRole('button', { name: 'จ่ายด้วยบัตร', exact: true })).toBeEnabled();
});

// Owner, 2026-12-08 (after the landing's plan cards): in the app too, every line a plan gives opens its example, what it
// does, what each plan gets and a picture of it in use; "ทุกอย่างใน … และ" has none. A plan not yet held offers its
// buttons; nothing on the page or in the window overlaps.
for (const size of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
  test(`plans page ${size.width}px: each plan line opens its example, and the window leads back to the plan's buttons`, async ({ page }) => {
    await page.setViewportSize(size);
    await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: true, managed: false }, 'https://checkout.stripe.com/c/pay/cs_test_peek');
    const pro = page.getByTestId('pro-card');
    await pro.scrollIntoViewIfNeeded();
    // "ทุกอย่างในแบบซื้อขาด และ" is not a button
    await expect(pro.getByRole('button', { name: /ทุกอย่างในแบบซื้อขาด และ/ })).toHaveCount(0);
    const line = pro.locator('[data-peek="pro-0"]');
    await expect(line).toContainText('ใช้ผ่าน LINE พิมพ์บอกเลขาก็จดงานให้');
    expect(await textOverlapIssues(page)).toEqual([]);
    await line.click();
    const dialog = page.getByRole('dialog', { name: 'เลขากระรอกใน LINE' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.fx6-compare-row.is-here')).toContainText('Pro');
    const box = (await dialog.boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= size.width + 0.5).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    // the arrows walk Pro's lines; what is Pro's only says ซื้อขาด does not have it
    const peekWindow = page.getByRole('dialog');
    await peekWindow.getByRole('button', { name: 'ตัวอย่างถัดไป' }).click();
    await expect(peekWindow.locator('#fx6-title')).toHaveText('ตั้งเตือนใน LINE ตามเวลาที่เลือก');
    await expect(peekWindow.locator('.fx6-compare-row.is-no')).toHaveCount(1);
    expect(await textOverlapIssues(page)).toEqual([]);
    // the button reads on one line, as wide as the room beside the arrows
    expect(await peekWindow.locator('.fx6-go').evaluate(node => node.getBoundingClientRect().height < 60 && node.getBoundingClientRect().width > 140)).toBe(true);
    await peekWindow.getByRole('button', { name: 'เลือกแพ็กเกจ Pro' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('pro-actions').getByRole('button').first()).toBeFocused();
    // ซื้อขาด's lines open too, and lead back to its own buttons
    const web = page.getByTestId('web-card');
    await web.scrollIntoViewIfNeeded();
    await web.locator('[data-peek="web-0"]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.getByRole('dialog').locator('.fx6-go').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('web-actions').getByRole('button').first()).toBeFocused();
  });
}

// Owner, 2026-12-08: on phones the card's "ดูรายละเอียดเพิ่มเติม" has the examples too: every line of the plan, each opening
// its example over the sheet, which is still there when the example closes; the full table follows.
test('plans page on a phone: the details sheet lists every line with its example, above the full table', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: true, managed: false }, 'https://checkout.stripe.com/c/pay/cs_test_sheet');
  await page.getByTestId('pro-more').click();
  const sheet = page.getByRole('dialog', { name: 'แพ็กเกจ Pro ได้อะไรบ้าง' });
  const lines = sheet.getByTestId('pro-examples').locator('li');
  await expect(lines).toHaveCount(8); // "ทุกอย่างในแบบซื้อขาด และ", Pro's six lines, and the web kept after Pro
  await expect(lines.first().getByRole('button')).toHaveCount(0);
  await expect(sheet.locator('[data-peek^="pro-"]')).toHaveCount(6);
  expect(await textOverlapIssues(page)).toEqual([]);
  await sheet.locator('[data-peek="pro-5"]').click();
  const peek = page.getByRole('dialog', { name: 'คลังเก็บเอกสาร' });
  await expect(peek).toBeVisible();
  await expect(peek.locator('.fx6-compare-row.is-here')).toContainText('Pro');
  await peek.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(peek).toHaveCount(0);
  await expect(sheet).toBeVisible();
  // LINE reminders at a time picked are Pro's, with no limit.
  await sheet.locator('[data-peek="pro-1"]').click();
  const alarm = page.getByRole('dialog', { name: 'ตั้งเตือนใน LINE ตามเวลาที่เลือก' });
  await expect(alarm.locator('.fx6-compare')).toContainText('ไม่มี');
  await expect(alarm.locator('.fx6-compare-row.is-here')).toContainText('ไม่จำกัด');
  await page.screenshot({ path: 'test-results/plans-phone-reminders.png' });
  await alarm.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(sheet).toBeVisible();
});
