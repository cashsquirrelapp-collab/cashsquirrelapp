import fs from 'node:fs';
import path from 'node:path';
import { CARD_CONSENT_VERSION } from '../../shared/cardConsent';
import { expect, test, type Page, type Request } from '@playwright/test';
import { PRO_CHECKOUT_OPEN, PRO_MONTH_REGULAR_FROM, PRO_PERIODS, proPriceParts, type ProPeriod } from '../../shared/proPricing';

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

async function openPlans(
  page: Page,
  subscription: SubscriptionFixture,
  stripeUrl: string,
  billingResponse: Record<string, unknown> = {},
  packageEnabled = false,
  checkoutReady = true,
  dataExtra: Record<string, unknown> = {},
  monthFirst = true,
): Promise<Request[]> {
  const billingRequests: Request[] = [];

  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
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
    json: { snapshot, versions, subscription, package_features: {free_documents: packageEnabled}, ...dataExtra },
  }));
  await page.route('**/api/billing', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({json: {checkout_ready: checkoutReady, subscription}});
      return;
    }
    billingRequests.push(route.request());
    const body = route.request().postDataJSON();
    const plan = body.tier === 'plus' ? {amount:11500,months:1,tier:'plus'} : body.period === 'year' ? {amount:156200,months:12} : body.period === 'halfYear' ? {amount:89500,months:6} : {amount:17700,months:1};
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
  // Phones name the page on the terracotta header ("แพ็กเกจ Pro"); wider screens keep the page title.
  await expect(page.getByRole('heading', { name: /^(อัปเกรด Pro|แพ็กเกจ Pro)$/ }).first()).toBeVisible();
  // A fresh non-Pro account may get the daily Pro promo after data loads; close it when it comes.
  const promoClose = page.getByRole('button', { name: 'ปิด', exact: true });
  if (await promoClose.waitFor({ state: 'visible', timeout: 2_500 }).then(() => true, () => false)) {
    await promoClose.click();
    await expect(promoClose).toHaveCount(0);
  }
  // The page opens on the year since 2026-12-04 (owner: paying ahead first); most tests here read the month, so they
  // start on it. The opening period itself has its own test.
  const monthly = page.getByRole('radio', { name: 'รายเดือน', exact: true });
  if (monthFirst && await monthly.count()) await monthly.click();
  return billingRequests;
}

test('abandoned orders never show a cancel banner and a closed form allows another choice',async({page})=>{
  const requests=await openPlans(page,{status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false},'');
  await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
  await expect(page.getByText('Secure payment form')).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'ปิด',exact:true}).click();
  await expect(page.getByRole('button',{name:'ยกเลิกรายการที่ยังไม่ชำระ',exact:true})).toHaveCount(0);
  // Another choice: 6 months by QR while it is on sale, otherwise the month by QR (owner, 2026-10-25: monthly only for now).
  const other:ProPeriod=PRO_CHECKOUT_OPEN.halfYear?'halfYear':'month';
  if(other==='halfYear') await page.getByRole('radio',{name:'6 เดือน',exact:true}).click();
  await page.getByTestId('pro-card').getByRole('button',{name:/ชำระด้วย QR|พร้อมเพย์ QR/}).click();
  await expect(page.getByRole('dialog',{name:'ชำระด้วย QR พร้อมเพย์'})).toBeVisible();
  await expect(page.getByText('Secure payment form')).toBeVisible();
  expect(requests.map(r=>r.postDataJSON())).toEqual([{action:'checkout',period:'month',autoRenew:true,saveCard:true,consentVersion:CARD_CONSENT_VERSION},{action:'promptpay_checkout',period:other}]);
  await expect(page).toHaveURL(/\/plans/);
});

test('a free account opens an inline card form for the monthly price', async ({ page }) => {
  // The UI submits the selected period; the server fixes price and duration.
  test.fixme(!PRO_CHECKOUT_OPEN.month, 'monthly checkout opens once Stripe and the billing API charge ฿177 (shared/proPricing.ts)');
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
  await plans.getByRole('button', { name: /^สมัคร Pro( รายเดือน)?$/ }).click();

  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].method()).toBe('POST');
  expect(requests[0].headers()['x-csrf-protection']).toBe('1');
  expect(requests[0].postDataJSON()).toMatchObject({ action: 'checkout', period: 'month', autoRenew: true, saveCard: true });
  await expect(page.getByRole('dialog',{name:'ชำระด้วยบัตร'})).toBeVisible();
  await expect(page.getByText('Secure payment form')).toBeVisible();
  await expect(page).toHaveURL(/\/plans/);
});

test('the Pro card and its prices stay readable on mobile', async ({ page }) => {
  // The monthly promotion ended on 16 Nov 2569 03:00; this test reads the page while it ran.
  await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
  // Design F on phones too (owner, 2026-10-29: "ทำบนมือถือด้วยเลย"): the headline, the price card full width as the
  // focal point, the feature cards as rows; no squirrel and no fee line (the dialogs show the fee before paying).
  await page.setViewportSize({ width: 375, height: 812 });
  await openPlans(page, {
    status: 'free',
    plan: null,
    current_period_end: null,
    cancel_at_period_end: false,
    stripe_status: null,
    has_subscription: false,
    intro_eligible: true,
    managed: false,
  }, 'https://checkout.stripe.com/c/pay/cs_test_mobile');

  const plans = page.locator('#main-content');
  // A money assistant (owner, 2026-12-05); the small figure first, the year's saving after (it follows the monthly price on
  // the test's date: ฿562 against ฿177, ฿694 against ฿188).
  await expect(plans.getByRole('heading', { name: /ผู้ช่วยการเงินส่วนตัว\s*ดูแลเงินให้คุณทุกวัน/ })).toBeVisible();
  await expect(plans.getByText('วันละไม่ถึง 6 บาท', { exact: true })).toBeVisible();
  if (PRO_CHECKOUT_OPEN.year) await expect(plans.getByText(/^จ่ายรายปี ประหยัดสูงสุด ฿(562|694)$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'ทักทายน้องกระรอก Pro' })).toHaveCount(0);
  await expect(page.getByTestId('plan-fee')).toHaveCount(0);
  // No fee on the plan cards (the table below may say its prices are before the payment fee).
  await expect(page.getByTestId('plan-tiers').getByText(/ยอดชำระ|ค่าธรรมเนียม|ราคาเปิดตัว/)).toHaveCount(0);
  // The headline's second line stays on one line, inside the screen, on small and large phones.
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    const line = (await plans.locator('.pf-title-grad').boundingBox())!;
    const hero = (await plans.locator('.pf-hero').boundingBox())!;
    expect(line.height, `${width}`).toBeLessThan(48);
    expect(line.x, `${width}`).toBeGreaterThanOrEqual(hero.x - 0.5);
    expect(line.x + line.width, `${width}`).toBeLessThanOrEqual(hero.x + hero.width + 0.5);
    expect(await plans.evaluate(el => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  const card = (await page.getByTestId('pro-card').boundingBox())!;
  expect(card.x).toBeGreaterThanOrEqual(8);
  expect(card.x + card.width).toBeLessThanOrEqual(375 - 8);
  const monthly = page.getByTestId('pro-price').getByText('฿159', { exact: true });
  await expect(monthly).toBeVisible();
  // Three plan cards since 2026-12-03 (owner: "ดูน้อยกว่านี้"): the price is the card's largest line, not a poster.
  const size = await monthly.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(28);
  expect(size).toBeLessThanOrEqual(40);
  await expect(page.getByTestId('pro-price').getByText('ประหยัด ฿10 ทุกเดือน', { exact: true })).toBeVisible();
  await expect(page.getByTestId('pro-actions').getByRole('button', { name: /^สมัคร Pro$/ })).toBeVisible();
  await expect(page.getByTestId('pro-actions').getByRole('button', { name: 'จ่ายครั้งเดียวด้วยพร้อมเพย์ QR' })).toBeVisible();
  if (PRO_CHECKOUT_OPEN.year) {
    await page.getByRole('radio', { name: '1 ปี' }).click();
    await expect(page.getByTestId('pro-price').getByText('฿1,490', { exact: true })).toBeVisible();
  } else {
    // Monthly only for now (owner, 2026-10-25): no period switch and no long-plan price on the phone either.
    await expect(page.getByTestId('period-switch')).toHaveCount(0);
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(plans.getByText(/฿849|฿1,490|คุ้มที่สุด/)).toHaveCount(0);
  }
  // What Pro gives, in the card's own lines (2026-12-03), never tokens.
  await expect(page.getByTestId('pro-card')).toContainText('ส่งบิลหรือสลิปให้เลขาอ่านไม่จำกัด');
  await expect(plans).not.toContainText('โทเคน');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('PromptPay opens inside the site with its exact price and one-time payment guidance', async ({ page }) => {
  test.fixme(!PRO_CHECKOUT_OPEN.month, 'PromptPay opens once the billing API charges ฿177 (shared/proPricing.ts)');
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
    amount: 15_900,
  });

  const plans = page.locator('#main-content');
  await plans.getByRole('button', { name: /^(ชำระด้วย QR|จ่ายครั้งเดียวด้วยพร้อมเพย์ QR)$/ }).click();
  // Status GETs may already have polled by the time the click resolves on a busy host.
  const checkoutRequests = () => requests.filter(request => request.method() === 'POST');
  await expect.poll(() => checkoutRequests().length).toBe(1);
  expect(checkoutRequests()[0].postDataJSON()).toEqual({ action: 'promptpay_checkout', period: 'month' });
  const dialog = page.getByRole('dialog', { name: 'ชำระด้วย QR พร้อมเพย์' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Pro 1 เดือน · ฿177/)).toBeVisible();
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
    await expect(pro.getByRole('button', { name: 'สมัคร Pro', exact: true })).toBeVisible();
    await pro.getByRole('button', { name: 'จ่ายครั้งเดียวด้วยพร้อมเพย์ QR', exact: true }).click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0].postDataJSON()).toMatchObject({ action: 'promptpay_checkout', period: 'month' });
  });
}

// The petting squirrel on the Pro card left with design F (owner, 2026-10-29: no squirrel on the plans page, phones too).

test('plans page: Pro only at the owner\'s prices; squirrel and price lead; nothing can be paid at another amount',async({page})=>{
  // The monthly promotion ended on 16 Nov 2569 03:00; this test reads the page while it ran.
  await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
  const requests=await openPlans(page,{status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:true,managed:false},'https://checkout.stripe.com/c/pay/mock',{},false,false);
  const card=page.getByTestId('pro-card');
  const price=page.getByTestId('pro-price');
  // Since 2026-12-03 (owner: three plans side by side) Free stands beside Pro; Plus only while it is on sale.
  await expect(page.getByTestId('free-card')).toHaveCount(1);
  await expect(page.getByTestId('plus-card')).toHaveCount(0);
  // no earlier offer anywhere on the page; ฿169 appears only as the struck regular price
  await expect(page.locator('#main-content').getByText(/฿(199|149)\b/)).toHaveCount(0);
  // a Free account with nothing running has no status line
  await expect(page.getByTestId('plan-status')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  const main=page.locator('#main-content');
  await expect(main.getByRole('heading',{name:/ผู้ช่วยการเงินส่วนตัว\s*ดูแลเงินให้คุณทุกวัน/})).toBeVisible();
  await expect(main.getByText('วันละไม่ถึง 6 บาท',{exact:true})).toBeVisible();
  await expect(main.getByText(/ราคาเปิดตัว|ไม่ต้องเก่งตัวเลข|ยอดชำระ|ค่าธรรมเนียม|โทเคน/)).toHaveCount(0);
  await expect(price.getByTestId('plan-fee')).toHaveCount(0);
  await expect(card.getByRole('heading',{name:'Pro',exact:true})).toBeVisible();
  await expect(price.getByText('฿159',{exact:true})).toBeVisible();
  const closed=async()=>{
    await expect(card.getByRole('button',{name:'เปิดรับชำระเร็ว ๆ นี้',exact:true})).toBeDisabled();
    await expect(page.getByTestId('pro-actions').getByTestId('checkout-not-open')).toBeVisible();
    await expect(card.getByRole('button',{name:/สมัคร Pro|ชำระด้วย QR|พร้อมเพย์ QR/})).toHaveCount(0);
  };
  // monthly: the regular ฿169 struck (฿249 until the owner's 2026-11-15 plan), ฿159 as the promotion
  await expect(card).toHaveAttribute('data-period','month');
  await expect(price.locator('s')).toContainText('฿169');
  await expect(price.getByText('ประหยัด ฿10 ทุกเดือน',{exact:true})).toBeVisible();
  await closed();
  // Paid ahead for 3 months or a year (owner, 2026-12-04): a switch of three; the month shows no long-plan price, 6 months none at all.
  // Hidden until the owner opens them (2026-12-04: "ขึ้นแต่ซ่อนไว้ก่อน"): no switch with one period.
  if (PRO_CHECKOUT_OPEN.quarter && PRO_CHECKOUT_OPEN.year) await expect(page.getByTestId('period-switch').getByRole('radio')).toHaveText([/^1 ปี/, '3 เดือน', 'รายเดือน']);
  else await expect(page.getByTestId('period-switch')).toHaveCount(0);
  // (the hero above the cards cheers the year with its own a-day figure, so it is left out here)
  await expect(page.locator('.pf-page > :not(.pf-hero)').getByText(/฿849|฿459|฿1,490|฿895|฿1,562|เฉลี่ย|6 เดือน/)).toHaveCount(0);
  // nothing was sent to checkout
  expect(requests.filter(request=>request.method()==='POST')).toEqual([]);

});

test('plans page: every account sees the same monthly price, with or without the earlier intro offer',async({page})=>{
  // The monthly promotion ended on 16 Nov 2569 03:00; this test reads the page while it ran.
  await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
  await openPlans(page,{status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false},'https://checkout.stripe.com/c/pay/mock');
  const price=page.getByTestId('pro-price');
  await expect(price.getByText('฿159',{exact:true})).toBeVisible();
  await expect(price.locator('s')).toContainText('฿169');
  const onSale = PRO_PERIODS.filter(period => PRO_CHECKOUT_OPEN[period]).length;
  await expect(page.getByRole('radio')).toHaveCount(onSale > 1 ? onSale : 0);
});

test('plans page: an active Pro member sees the status in the card and manages the subscription',async({page})=>{
  const stripeUrl='https://billing.stripe.com/p/session/cs_test_active';
  const requests=await openPlans(page,{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,stripe_status:'active',has_subscription:true,intro_eligible:false,managed:true},stripeUrl);
  const status=page.getByTestId('pro-card').getByTestId('plan-status');
  await expect(status).toContainText('Pro');
  await expect(status).toContainText('ต่ออายุอัตโนมัติ');
  await expect(page.getByTestId('pro-card').getByRole('button',{name:/ชำระด้วย QR|พร้อมเพย์ QR/})).toHaveCount(0);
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

for(const plan of [{period:'quarter',label:'3 เดือน',months:3,amount:489,deal:'ประหยัด ฿75'},{period:'year',label:'1 ปี',months:12,amount:1562,deal:'ประหยัด ฿694'}]) {
  for(const method of ['card','promptpay']) {
    test(`prepaid ${plan.period} ${method} sends only the chosen period and shows its duration`,async({page})=>{
      test.skip(!PRO_CHECKOUT_OPEN[plan.period as ProPeriod],'not on sale');
      await page.clock.setFixedTime(new Date('2026-12-04T03:00:00Z'));
      const stripeUrl=`https://checkout.stripe.com/c/pay/cs_test_${plan.period}_${method}`;
      const requests=await openPlans(page,{status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:true,managed:false},stripeUrl,{destination:method==='promptpay'?'promptpay':'checkout',months:plan.months,period:plan.period,amount:plan.amount*100,expiresAt:new Date(Date.now()+30*60_000).toISOString()});
      await page.getByRole('radio',{name:plan.label,exact:true}).click();
      const card=page.getByTestId('pro-card');
      // The card shows only the baht saved against paying each month (owner, 2026-12-04: short).
      await expect(page.getByTestId('pro-deal')).toHaveText(plan.deal);
      await card.getByRole('button',{name:method==='card'?`สมัคร Pro ${plan.label}`:/ชำระด้วย QR|พร้อมเพย์ QR/}).click();
      await expect.poll(()=>requests.length).toBe(1);
      expect(requests[0].postDataJSON()).toEqual({action:method==='card'?'checkout':'promptpay_checkout',period:plan.period,...(method==='card'?{autoRenew:true,saveCard:true,consentVersion:CARD_CONSENT_VERSION}:{})});
      const dialog=page.getByRole('dialog',{name:method==='card'?'ชำระด้วยบัตร':'ชำระด้วย QR พร้อมเพย์'});
      await expect(dialog.getByText(/จ่ายครั้งเดียว ไม่ต่ออายุอัตโนมัติ/)).toBeVisible();
      await expect(dialog.getByText('Secure payment form')).toBeVisible();
      await expect(page).toHaveURL(/\/plans/);
    });
  }
}

test('banned Pro explains admin unlock and offers no purchase button', async ({page}) => {
  const requests=await openPlans(page,{status:'canceled',plan:'admin_revoked',current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false},'https://checkout.stripe.com/blocked',{},false,false);
  await expect(page.getByText('บัญชีนี้ถูกแบน Pro กรุณาติดต่อแอดมินเพื่อปลดแบนก่อนสมัครใหม่')).toBeVisible();
  await expect(page.getByRole('button',{name:/ชำระด้วย QR|พร้อมเพย์ QR|สมัคร Pro/})).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test('embedded completion waits for authoritative payment before showing Pro',async({page})=>{
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
 await page.getByRole('button',{name:'Mock payment complete'}).click();
 await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toBeVisible();
 await expect(proWelcome(page)).toHaveCount(0);
 await page.route('**/api/billing',route=>route.fulfill({json:{checkout_ready:true,subscription:{...free,status:'active',plan:'pro_prepaid',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await expect(proWelcome(page)).toBeVisible({timeout:10000});
});

for (const plan of [{period:'month',label:'รายเดือน',months:1,amount:17700},{period:'halfYear',label:'6 เดือน',months:6,amount:89500},{period:'year',label:'1 ปี',months:12,amount:156200}]) {
 test(`direct QR ${plan.period} displays immediately in our modal without a Stripe form or Continue button`,async({page})=>{
  test.skip(!PRO_CHECKOUT_OPEN[plan.period as ProPeriod],'6 months and a year are hidden for now (owner, 2026-10-25: monthly only)');
  // The monthly promotion ended on 16 Nov 2569 03:00; this test reads the page while it ran.
  await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
  const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
  await openPlans(page,free,'');
  let posted:any;let paymentStatus='pending';let paid=false;
  await page.route('https://qr.stripe.com/test.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5xkAAAAASUVORK5CYII=','base64')}));
  await page.route('**/api/billing?order_id=*',route=>route.fulfill({json:{paymentStatus}}));
  await page.route('**/api/billing',route=>{
    if(route.request().method()==='POST'){posted=route.request().postDataJSON();return route.fulfill({json:{destination:'qr',qrImage:'https://qr.stripe.com/test.png',orderId:'qr-test',period:plan.period,amount:plan.amount,months:plan.months,expiresAt:new Date(Date.now()+45*60_000).toISOString()}});}
    return route.fulfill({json:{checkout_ready:true,subscription:paid?{...free,status:'active',plan:'pro_prepaid',current_period_end:'2099-01-01T00:00:00Z'}:free}});
  });
  // With one period on sale there is no switch; the card already shows it.
  if(await page.getByRole('radio').count()) await page.getByRole('radio',{name:plan.label,exact:true}).click();
  await page.getByTestId('pro-card').getByRole('button',{name:/ชำระด้วย QR|พร้อมเพย์ QR/}).click();
  const dialog=page.getByRole('dialog',{name:'สแกนเพื่อชำระเงิน'});
  await expect(dialog.getByRole('img',{name:'QR พร้อมเพย์สำหรับชำระแพ็กเกจ Pro'})).toBeVisible();
  await expect(dialog.getByText(`฿${(plan.amount/100).toLocaleString('th-TH')}`,{exact:true})).toBeVisible();
  // Before paying: the membership and the payment fee that make up the amount (owner, 2026-10-25).
  const parts=proPriceParts(plan.period as ProPeriod,new Date('2026-11-10T03:00:00Z'));
  await expect(dialog.getByTestId('qr-price')).toHaveText(`ค่าสมาชิก฿${parts.price.toLocaleString('th-TH')}`);
  await expect(dialog.getByTestId('qr-fee')).toHaveText(`ค่าธรรมเนียมชำระเงิน฿${parts.fee.toLocaleString('th-TH')}`);
  await expect(dialog.locator('iframe')).toHaveCount(0);await expect(dialog.getByText('Secure payment form')).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:/ดำเนินการต่อ|Continue/})).toHaveCount(0);
  expect(posted).toEqual({action:'promptpay_checkout',period:plan.period});
  await expect(page).toHaveURL(/\/plans/);await expect(proWelcome(page)).toHaveCount(0);
  if(plan.period==='month'){
    paymentStatus='paid';await expect(dialog.getByText('รับชำระแล้ว กำลังเปิดสิทธิ์ Pro…')).toBeVisible({timeout:8000});
    await expect(proWelcome(page)).toHaveCount(0);
    paid=true;await expect(proWelcome(page)).toBeVisible({timeout:12000});
  }else{
    await dialog.getByRole('button',{name:'ปิดหน้าต่าง',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button',{name:'ยกเลิกรายการที่ยังไม่ชำระ',exact:true})).toHaveCount(0);
  }
 });
}

// บันทึกรูป QR (tester feedback, 2026-11-28): save the QR as a picture to pay from the bank app without a screenshot. The
// picture comes through our own /api/billing (the page may not read Stripe's image), with the amount and plan on it.
test('direct QR modal saves the QR as a picture with the amount on it',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
 await page.route('https://qr.stripe.com/test.png',route=>route.fulfill({contentType:'image/png',body:png}));
 await page.route('**/api/billing?order_id=*',route=>route.fulfill({json:{paymentStatus:'pending'}}));
 const asked:string[]=[];
 await page.route('**/api/billing?qr_image=*',route=>{asked.push(route.request().url());return route.fulfill({contentType:'image/png',body:png});});
 await page.route('**/api/billing',route=>{
   if(route.request().method()==='POST')return route.fulfill({json:{destination:'qr',qrImage:'https://qr.stripe.com/test.png',orderId:'qr-test',period:'month',amount:17700,months:1,expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
   return route.fulfill({json:{checkout_ready:true,subscription:free}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/ชำระด้วย QR|พร้อมเพย์ QR/}).click();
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
   amount:17700,months:1,method:'card',orderId:'test-'+attempt,clientSecret:'cs_card_secret_'+attempt,publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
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
 const pay=page.getByRole('button',{name:'ยืนยันชำระ ฿177 และบันทึกบัตร',exact:true});
 await expect(page.getByTestId('card-fee-breakdown')).toHaveText('ค่าสมาชิก฿159ค่าธรรมเนียมชำระเงิน฿18');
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
  return route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:body.autoRenew,saveCard:true,period:'month',amount:17700,months:1,method:'card',orderId:'slow-'+attempt,clientSecret:'cs_slow_'+attempt,publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const auto=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
 for(let i=0;i<4;i++){await auto.click();}
 await expect(auto).not.toBeChecked();
 await auto.check();await expect(auto).toBeChecked({timeout:250});
 await page.waitForTimeout(500);
 expect(writes.map(w=>w.autoRenew)).toEqual([true]);
 expect(await page.evaluate(()=>(window as any).__mounts)).toBe(1); // the card fields were never rebuilt
 const pay=page.getByRole('button',{name:'ยืนยันชำระ ฿177 และบันทึกบัตร',exact:true});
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
  return route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:attempt===1?false:body.autoRenew,saveCard:true,period:'month',amount:17700,months:1,method:'card',orderId:'retry-'+attempt,clientSecret:'cs_retry_'+attempt,publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const auto=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
 await expect(page.getByRole('alert')).toContainText('ตัวเลือกของคุณยังอยู่');
 await auto.check();
 await expect(auto).toBeChecked();await expect(auto).toBeEnabled();
 await expect(page.getByRole('button',{name:'ยืนยันชำระ ฿177 และบันทึกบัตร',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'ลองเตรียมรายการอีกครั้ง',exact:true}).click();
 await expect.poll(()=>writes.length).toBe(3);expect(writes[2].autoRenew).toBe(true);
 await expect(page.getByRole('button',{name:'ยืนยันชำระ ฿177 และบันทึกบัตร',exact:true})).toBeEnabled();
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
   amount:17700,months:1,method:'card',orderId:'speed-test',clientSecret:'cs_speed_secret',publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
 try {
  await expect(page.getByRole('dialog',{name:'ชำระด้วยบัตร'})).toBeVisible();
  await expect(page.getByText('กำลังเตรียมช่องกรอกบัตร…',{exact:true})).toBeVisible();
  await expect.poll(()=>scriptLoaded).toBe(true);
 } finally {release();}
 await expect(page.getByText('Secure card fields')).toBeVisible();
 const pay=page.getByRole('button',{name:'ยืนยันชำระ ฿177 และบันทึกบัตร',exact:true});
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
  await route.fulfill({json:{destination:'embedded',customCard:true,autoRenew:true,saveCard:true,period:'month',amount:17700,months:1,method:'card',orderId:'late',clientSecret:'cs_late_secret',publishableKey:'pk_test_card',expiresAt:new Date(Date.now()+45*60_000).toISOString()}});
 });
 await page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/}).click();
 const dialog=page.getByRole('dialog',{name:'ชำระด้วยบัตร'});
 try {await dialog.getByRole('button',{name:'ปิด',exact:true}).click();} finally {release();}
 await expect(page.getByTestId('pro-card').getByRole('button',{name:/^สมัคร Pro( รายเดือน)?$/})).toBeEnabled();
 await expect(dialog).toHaveCount(0);
});

// Provider boundary simulation: the wallet supplies its own authorization event;
// blank traditional card fields must not be used to confirm this payment.
async function openWalletCheckout(page: Page, period='month') {
 const free={status:'free',plan:null,current_period_end:null,cancel_at_period_end:false,stripe_status:null,has_subscription:false,intro_eligible:false,managed:false};
 await openPlans(page,free,'');
 const writes:any[]=[];
 await page.route('**/api/billing',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{checkout_ready:true,subscription:free}});
  const body=route.request().postDataJSON();writes.push(body);
  const plan=body.period==='year'?{amount:156200,months:12}:body.period==='halfYear'?{amount:89500,months:6}:{amount:17700,months:1};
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
 if(period!=='month')await page.getByRole('radio',{name:period==='year'?'1 ปี':'6 เดือน',exact:true}).click();
 await page.getByTestId('pro-card').getByRole('button',{name:/สมัคร Pro/}).click();
 await expect(page.getByText('Blank card form')).toBeVisible();
 return writes;
}
for(const period of ['month','halfYear','year']) {
 test(`wallet waits for the renewal consent, then uses native authorization exactly once for ${period}`,async({page})=>{
  test.skip(!PRO_CHECKOUT_OPEN[period as ProPeriod],'6 months and a year are hidden for now (owner, 2026-10-25: monthly only)');
  const writes=await openWalletCheckout(page,period);
  const consent=page.getByRole('checkbox',{name:/ยินยอมให้ต่ออายุ/});
  await expect(consent).not.toBeChecked();
  await expect(page.getByTestId('wallet-buttons')).toHaveAttribute('inert','');
  await consent.check();
  await expect(page.getByTestId('wallet-buttons')).not.toHaveAttribute('inert','');
  expect(writes.length).toBe(1);
  await page.getByRole('button',{name:'Google Pay test',exact:true}).click();
  await expect(page.getByText('กำลังยืนยันยอดชำระ สิทธิ์ Pro จะเปิดให้อัตโนมัติ')).toBeVisible();
  expect(await page.evaluate(()=>(window as any).__walletCalls)).toEqual([{secret:'cs_wallet_1',save:true}]);
  expect(writes.at(-1)).toMatchObject({period,autoRenew:true,saveCard:true});
 });
}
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
 await expect(page.getByRole('button',{name:'ยืนยันชำระ ฿177 และบันทึกบัตร',exact:true})).toBeEnabled();
});

// Owner's rule (2026-10-23): no overlapping text. The fee line added on 2026-10-25 sits between the saving and the
// promotion notice: every line of the price block stays in order with no overlap, on a phone and a computer, light
// and dark. Where the owner's overlap checker is on this machine, it runs on the whole price card too.
test('plans page: the price, saving, payment fee and notice lines never overlap, on a phone and a computer, light and dark', async ({ page }) => {
  // The monthly promotion ended on 16 Nov 2569 03:00; this test reads the page while it ran.
  await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
  const checker = path.resolve(process.cwd(), '../../text-overlap-check/appcheck.js');
  const overlapScript = fs.existsSync(checker) ? fs.readFileSync(checker, 'utf8') : null;
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false }, 'https://checkout.stripe.com/c/pay/mock');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      // Only the periods on sale are on the page (owner, 2026-10-25: monthly only for now; no switch with one).
      const labels = ({ month: 'รายเดือน', quarter: '3 เดือน', halfYear: '6 เดือน', year: '1 ปี' }) as Record<ProPeriod, string>;
      for (const label of (['month', 'quarter', 'halfYear', 'year'] as ProPeriod[]).filter(period => PRO_CHECKOUT_OPEN[period]).map(period => labels[period])) {
        if (await page.getByRole('radio').count()) await page.getByRole('radio', { name: label, exact: true }).click();
        const price = page.getByTestId('pro-price');
        // No fee line on the plans page since design F, phones included (the dialogs show it before paying).
        await expect(price.getByTestId('plan-fee')).toHaveCount(0);
        // SHOT_DIR=… saves the card for review (never in a normal run).
        if (process.env.SHOT_DIR && label === 'รายเดือน') await page.getByTestId('pro-card').screenshot({ path: path.join(process.env.SHOT_DIR, `plans-${scheme}-${size.width}.png`) });
        const boxes = await price.locator('.plan-price-row, .plan-sub, .pf-price-row, .pf-save, .pf-count, .pf-pcard-price, .pf-pcard-deal').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, text: (node.textContent || '').slice(0, 30) }; }));
        // Phones (swipe cards, 2026-12-04): the price and the deal line; computers: price, saving and countdown (the month's promotion only).
        expect(boxes.length).toBeGreaterThanOrEqual(size.width < 744 || label !== 'รายเดือน' ? 2 : 3);
        for (let index = 1; index < boxes.length; index++) expect(boxes[index].top, `${scheme} ${size.width} ${label}: ${boxes[index].text}`).toBeGreaterThanOrEqual(boxes[index - 1].bottom - 0.5);
        if (overlapScript) {
          const result = await page.evaluate(overlapScript) as { issues: { kind: string; a: string; b?: string }[] };
          const inCard = result.issues.filter(issue => issue.kind !== 'CLOSE' && /฿|ค่าธรรมเนียม|ยอดชำระ|ประหยัด|ราคา|เฉลี่ย|โทเคน/.test(`${issue.a} ${issue.b ?? ''}`));
          expect(inCard, `${scheme} ${size.width} ${label}`).toEqual([]);
        }
      }
    }
  }
});

// Owner, 2026-10-25 (prices of 2026-11-15): from 1 Dec 2569 a month is shown at ฿169 with the ฿19 payment fee and ฿188 to pay; the promotion's
// struck price and saving line go away by themselves at midnight, and nothing overlaps.
test('plans page from 1 Dec 2569: ฿169 shown, fee ฿19 and ฿188 to pay, no struck price, nothing overlapping', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-02T03:00:00Z'));
  const checker = path.resolve(process.cwd(), '../../text-overlap-check/appcheck.js');
  const overlapScript = fs.existsSync(checker) ? fs.readFileSync(checker, 'utf8') : null;
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false }, 'https://checkout.stripe.com/c/pay/mock');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      if (await page.getByRole('radio').count()) await page.getByRole('radio', { name: 'รายเดือน', exact: true }).click();
      const price = page.getByTestId('pro-price');
      await expect(price.getByTestId('plan-fee')).toHaveCount(0); // no fee line on this page (the dialogs show ฿19 and ฿188)
      await expect(price.locator('.plan-figure')).toHaveText('฿169');
      // no monthly saving after the sale; only what a year saves (owner, 2026-12-05), while a year is on sale
      await expect(price.getByText(/ประหยัด/)).toHaveText(PRO_CHECKOUT_OPEN.year ? ['1 ปี ประหยัด ฿694'] : []);
      await expect(price.locator('.plan-was')).toHaveCount(0);
      await expect(price.getByTestId('plan-promo-ends')).toHaveCount(0);
      await expect(page.getByTestId('pro-card').getByRole('button', { name: /^สมัคร Pro( รายเดือน)?$/ })).toBeVisible();
      await expect(page.getByTestId('pro-card')).toContainText('ผู้ช่วยภาษี คำนวณภาษีให้');
      if (process.env.SHOT_DIR) await page.getByTestId('pro-card').screenshot({ path: path.join(process.env.SHOT_DIR, `plans-december-${scheme}-${size.width}.png`) });
      const boxes = await price.locator('.plan-price-row, .plan-sub, .pf-price-row, .pf-save, .pf-count, .pf-pcard-price, .pf-pcard-deal').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { top: box.top, bottom: box.bottom }; }));
      for (let index = 1; index < boxes.length; index++) expect(boxes[index].top).toBeGreaterThanOrEqual(boxes[index - 1].bottom - 0.5);
      if (overlapScript) {
        const result = await page.evaluate(overlapScript) as { issues: { kind: string; a: string; b?: string }[] };
        expect(result.issues.filter(issue => issue.kind !== 'CLOSE' && /฿|ค่าธรรมเนียม|ยอดชำระ|ราคา|เฉลี่ย|โทเคน/.test(`${issue.a} ${issue.b ?? ''}`)), `${scheme} ${size.width}`).toEqual([]);
      }
      // 3 months and a year (owner, 2026-12-04): their own price and the baht saved against ฿169 a month; no struck price, no fee line.
      for (const [label, figure, deal] of (!PRO_CHECKOUT_OPEN.quarter || !PRO_CHECKOUT_OPEN.year) ? [] : [['3 เดือน', '฿459', 'ประหยัด ฿75'], ['1 ปี', '฿1,490', 'ประหยัด ฿694']]) {
        await page.getByRole('radio', { name: label, exact: true }).click();
        await expect(price).toContainText(figure);
        await expect(page.getByTestId('pro-deal')).toHaveText(deal);
        await expect(price.getByTestId('plan-fee')).toHaveCount(0);
        await expect(price.locator('.plan-was')).toHaveCount(0);
        const lines = await price.locator('.pf-price-row, .pf-save, .pf-pcard-price, .pf-pcard-deal').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { top: box.top, bottom: box.bottom }; }));
        for (let index = 1; index < lines.length; index++) expect(lines[index].top, `${scheme} ${size.width} ${label}`).toBeGreaterThanOrEqual(lines[index - 1].bottom - 0.5);
      }
    }
  }
});

test('the monthly card renewal consent (v5) names ฿177 until 30 Nov and ฿188 (฿169 + ฿19 fee) from 1 Dec, readable on a phone', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T03:00:00Z'));
  const free = { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false };
  await openPlans(page, free, '');
  await page.route('https://js.stripe.com/**', route => route.fulfill({ contentType: 'application/javascript', body: `
   window.Stripe=function(){return {initCheckoutElementsSdk:function(){let el; return {
    loadActions:async()=>({type:'success',actions:{confirm:async()=>({type:'success'})}}),
    createPaymentElement:()=>({on:(event,cb)=>{if(event==='ready')setTimeout(cb,10)},mount:root=>{el=root;root.innerHTML='<p>Secure card fields</p>'},destroy:()=>{if(el)el.innerHTML=''}})
   }}}};` }));
  await page.route('**/api/billing', route => route.request().method() === 'GET' ? route.fulfill({ json: { checkout_ready: true, subscription: free } })
    : route.fulfill({ json: { destination: 'embedded', customCard: true, autoRenew: true, saveCard: true, period: 'month', amount: 17700, months: 1, method: 'card',
      orderId: 'test-v4', clientSecret: 'cs_card_secret_v4', publishableKey: 'pk_test_card', expiresAt: new Date(Date.now() + 45 * 60_000).toISOString() } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('pro-card').getByRole('button', { name: /^สมัคร Pro( รายเดือน)?$/ }).click();
  const consent = page.getByRole('checkbox', { name: /ยินยอมให้ต่ออายุ/ });
  await expect(consent).toBeVisible();
  const label = page.locator('label', { has: consent });
  // The owner's sentence (2026-10-27); the amounts are shown just above it: today's price and fee, and the next round.
  await expect(label).toHaveText('ยินยอมให้ต่ออายุ Pro และตัดเงินอัตโนมัติทุกเดือนตามราคาที่กำหนด จนกว่าจะยกเลิก');
  const dialog = page.locator('[role="dialog"]');
  await expect(dialog).toContainText('฿159');
  await expect(dialog).toContainText('฿18');
  // The next renewal (10 Dec) is after 1 Dec: it says ฿188.
  await expect(page.getByText(/รอบถัดไป ฿188 ทุกเดือน/)).toBeVisible();
  if (process.env.SHOT_DIR) await page.locator('[role="dialog"]').screenshot({ path: path.join(process.env.SHOT_DIR, 'card-consent-v4-390.png') });
  const checker = path.resolve(process.cwd(), '../../text-overlap-check/appcheck.js');
  if (fs.existsSync(checker)) {
    const result = await page.evaluate(fs.readFileSync(checker, 'utf8')) as { issues: { kind: string; a: string; b?: string }[] };
    expect(result.issues.filter(issue => issue.kind !== 'CLOSE' && /ยินยอม|฿|ค่าธรรมเนียม|รอบถัดไป/.test(`${issue.a} ${issue.b ?? ''}`))).toEqual([]);
  }
});


test('promotion countdown keeps ticking, survives reload and updates prices at expiry without navigation', async ({ page }) => {
  const start = PRO_MONTH_REGULAR_FROM - (86400 + 2 * 3600 + 3 * 60 + 4) * 1000;
  await page.clock.setFixedTime(start);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false }, '');
  const price = page.getByTestId('pro-price');
  const timer = price.getByTestId('promo-countdown');
  for (const [unit, value] of Object.entries({ days: '01', hours: '02', minutes: '03', seconds: '04' })) {
    await expect(timer.getByTestId(`promo-countdown-${unit}`)).toHaveText(value);
  }
  await expect(timer).toHaveAttribute('aria-live', 'off');
  await page.clock.setFixedTime(start + 1000);
  await expect(timer.getByTestId('promo-countdown-seconds')).toHaveText('03');
  await page.reload();
  // The page opens on the year (paying ahead first, 2026-12-04); the countdown belongs to the month.
  if (PRO_PERIODS.filter(period => PRO_CHECKOUT_OPEN[period]).length > 1) await page.getByRole('radio', { name: 'รายเดือน', exact: true }).click();
  await expect(timer.getByTestId('promo-countdown-seconds')).toHaveText('03');
  // A suspended tab catches up to the deadline instead of decrementing a stale stored counter.
  await page.clock.setFixedTime(PRO_MONTH_REGULAR_FROM - 1000);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(timer).toHaveAttribute('data-seconds-left', '1');
  await expect(price.locator('.plan-figure')).toHaveText('฿159');
  await page.clock.setFixedTime(PRO_MONTH_REGULAR_FROM);
  await expect(timer).toHaveCount(0);
  await expect(price.locator('.plan-figure')).toHaveText('฿169');
  await expect(price.getByTestId('plan-fee')).toHaveCount(0); // design F: the dialogs show the fee and the total
  await expect(price.locator('.plan-was')).toHaveCount(0);
});

// Computers and iPads (design F, 2026-10-29): the same clock as small chips under the price; at the deadline the struck
// price and the chips go and ฿169 shows, with no fee line on this layout (the dialogs show it before paying).
test('the countdown chips on a computer tick, survive reload and give way to ฿169 at the deadline', async ({ page }) => {
  const start = PRO_MONTH_REGULAR_FROM - (86400 + 2 * 3600 + 3 * 60 + 4) * 1000;
  await page.clock.setFixedTime(start);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false }, '');
  const price = page.getByTestId('pro-price');
  const timer = price.getByTestId('promo-countdown');
  await expect(price.getByText('ดีลพิเศษหมดใน', { exact: true })).toBeVisible();
  for (const [unit, value] of Object.entries({ days: '01', hours: '02', minutes: '03', seconds: '04' })) {
    await expect(timer.getByTestId(`promo-countdown-${unit}`)).toHaveText(value);
  }
  await expect(timer).toHaveAttribute('aria-label', 'เวลาที่เหลือ 1 วัน 2 ชั่วโมง 3 นาที 4 วินาที');
  await page.clock.setFixedTime(start + 1000);
  await expect(timer.getByTestId('promo-countdown-seconds')).toHaveText('03');
  await page.reload();
  // The page opens on the year (paying ahead first, 2026-12-04); the countdown belongs to the month.
  if (PRO_PERIODS.filter(period => PRO_CHECKOUT_OPEN[period]).length > 1) await page.getByRole('radio', { name: 'รายเดือน', exact: true }).click();
  await expect(timer.getByTestId('promo-countdown-seconds')).toHaveText('03');
  await page.clock.setFixedTime(PRO_MONTH_REGULAR_FROM);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(timer).toHaveCount(0);
  await expect(price.locator('.plan-figure')).toHaveText('฿169');
  await expect(price.locator('.plan-was')).toHaveCount(0);
  await expect(price.getByTestId('plan-fee')).toHaveCount(0);
});


// Free / Plus / Pro (owner, 2026-11-15): with Plus on sale the card switches between Plus and Pro, a table compares the
// three plans (computers and iPads) or lists them row by row (phones), and buying Plus asks the server for Plus.
test('three plans side by side: short cards, the full table behind a button, no tokens, buying Plus asks for Plus', async ({ page }) => {
  // The monthly promotion ended on 16 Nov 2569 03:00; this test reads the page while it ran (the clock keeps moving from
  // there, so the opening logo can finish).
  await page.clock.setSystemTime(new Date('2026-11-10T03:00:00Z'));
  const free = { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false };
  await page.setViewportSize({ width: 1280, height: 900 });
  // The clock's light / dark switch already applied, so the screen follows the light / dark asked for below.
  await page.addInitScript(() => localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3)))));
  const requests = await openPlans(page, free, '', {}, false, true, { plus_on_sale: true, free_monthly_tokens: 100 });
  const plans = page.locator('#main-content');
  await expect(plans.getByText('เริ่มต้นวันละไม่ถึง 4 บาท', { exact: true })).toBeVisible();
  // Owner, 2026-12-03: three cards of three or four lines; never the word โทเคน.
  await expect(page.getByTestId('plan-tiers').locator('.pf-tier')).toHaveCount(3);
  // Owner, 2026-12-05: each card says what it gives as a sale; Free has เลขากระรอก, the Excel line says what it is for.
  await expect(page.getByTestId('free-card')).toContainText('มีเลขากระรอกใน LINE พิมพ์บอกก็จดให้');
  await expect(page.getByTestId('free-card')).toContainText('ส่งบิลหรือสลิปให้เลขาอ่าน 10 ใบ/เดือน');
  await expect(page.getByTestId('free-card')).toContainText('แพ็กเกจที่ใช้อยู่');
  await expect(page.getByTestId('plus-card')).toContainText('ทุกอย่างใน Free และ');
  await expect(page.getByTestId('pro-card')).toContainText('แนะนำ');
  await expect(page.getByTestId('pro-card')).toContainText('ส่งบิลหรือสลิปให้เลขาอ่านไม่จำกัด');
  await expect(page.getByTestId('pro-card')).toContainText('ย้ายบัญชีเก่าจากไฟล์ Excel เข้าแอป 20 ไฟล์/เดือน');
  await expect(page.getByTestId('pro-card')).toContainText('คลังเก็บเอกสาร 5 GB');
  await expect(plans).not.toContainText('โทเคน');
  // The cards stand in one row on a computer.
  const tops = await Promise.all(['free-card', 'plus-card', 'pro-card'].map(async id => (await page.getByTestId(id).boundingBox())!.y));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
  // The full table waits behind its button.
  await expect(page.getByTestId('plan-compare')).toHaveCount(0);
  await page.getByTestId('compare-toggle').click();
  const table = page.getByTestId('plan-compare').getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText([/สิ่งที่ได้/, /Free.*฿0/, /Plus.*฿99/, /Pro.*฿159/]);
  await expect(table.getByRole('columnheader', { name: /Free/ })).toContainText('แพ็กเกจปัจจุบัน');
  await expect(table.getByRole('row', { name: /ส่งบิลหรือสลิป/ }).getByRole('cell')).toHaveText(['10 ใบ', '50 ใบ', 'ไม่จำกัด']);
  await expect(table.getByRole('row', { name: /^ออกเอกสาร/ }).getByRole('cell')).toHaveText(['10 ฉบับ', 'ไม่จำกัด', 'ไม่จำกัด']);
  await expect(table.getByRole('row', { name: /^คลังเอกสาร/ }).getByRole('cell')).toHaveText(['100 MB', '1 GB', '5 GB']);
  await expect(table.getByRole('row', { name: /ย้ายบัญชีเก่าจากไฟล์ Excel/ }).getByRole('cell')).toHaveText(['1 ไฟล์', '5 ไฟล์', '20 ไฟล์']);
  await expect(table.getByRole('row', { name: /^หน้าภาษี/ }).getByRole('cell')).toHaveText(['ไม่มีใน Free', 'ไม่มีใน Plus', 'มีใน Pro']); // Pro's alone (owner, 2026-12-03)
  await expect(plans).not.toContainText('โทเคน');
  await expect(page.getByTestId('promo-countdown')).toHaveCount(1);
  if (process.env.SHOT_DIR) await plans.screenshot({ path: path.join(process.env.SHOT_DIR, 'plans-tiers-1280.png') });
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    if (process.env.SHOT_DIR) await page.getByTestId('plan-tiers').screenshot({ path: path.join(process.env.SHOT_DIR, `plans-tiers-${scheme}-1280.png`) });
  }
  const card = page.getByTestId('plus-card');
  await expect(card.getByTestId('plus-price').locator('.pf-tier-figure')).toHaveText('฿99');
  await card.getByRole('button', { name: 'สมัคร Plus', exact: true }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].postDataJSON()).toMatchObject({ action: 'checkout', period: 'month', tier: 'plus' });
  await expect(page.getByRole('dialog').getByText(/^Plus 1 เดือน/)).toBeVisible();

  // iPad portrait: still one row, nothing wider than the screen.
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/plans');
  await expect(page.getByTestId('plan-tiers').locator('.pf-tier')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  if (process.env.SHOT_DIR) { await page.locator('#app-splash').waitFor({ state: 'detached', timeout: 8000 }).catch(() => undefined); await page.getByTestId('plan-tiers').screenshot({ path: path.join(process.env.SHOT_DIR, 'plans-tiers-820.png') }); }

  // Phones (owner, 2026-12-04: "ปัดขวาได้ ... กดดูรายละเอียดด้านล่างได้ ... ยาวชัดเจน"): the plans side by side to swipe,
  // Pro first, dots under them, each card's full list behind its own button, then the whole table open below.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/plans');
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  const swipe = page.getByTestId('plan-tiers');
  await expect(swipe.locator('.pf-tier')).toHaveCount(3);
  await expect(swipe.locator('.pf-tier').first()).toHaveAttribute('data-tier', 'pro');
  const lefts = await swipe.locator('.pf-tier').evaluateAll(cards => cards.map(card => Math.round(card.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(3);
  // The page itself never scrolls sideways; only the row of cards does.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const dots = swipe.locator('.pf-dots button');
  await expect(dots).toHaveCount(3);
  await expect(dots.nth(0)).toHaveAttribute('aria-current', 'true');
  await dots.nth(1).click();
  await expect.poll(async () => Math.round((await page.getByTestId('plus-card').boundingBox())!.x)).toBeLessThan(40);
  await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
  // Owner, round 2: each card fits one phone screen (over the bottom bar); the whole list opens in a sheet.
  await page.getByTestId('plus-card').evaluate(el => el.scrollIntoView({ block: 'start' }));
  // The whole card shows between the app header and the bottom bar, with room to spare.
  const room = await page.evaluate(() => {
    const header = document.querySelector('.ksm-header')!.getBoundingClientRect();
    const nav = document.querySelector('.ksm-nav')!.getBoundingClientRect();
    return nav.top - header.bottom;
  });
  for (const id of ['pro', 'plus', 'free']) { const h = (await page.getByTestId(`${id}-card`).boundingBox())!.height; expect(h, id).toBeLessThanOrEqual(room - 80); }
  await expect(page.getByTestId('plus-details')).toHaveCount(0);
  await page.getByTestId('plus-more').click();
  const details = page.getByTestId('plus-details');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(details).toContainText('ส่งบิลหรือสลิปให้เลขาอ่านและเก็บ');
  await expect(details.locator('div', { hasText: 'ส่งบิลหรือสลิปให้เลขาอ่านและเก็บ' }).locator('dd')).toHaveText('50 ใบ');
  if (process.env.SHOT_DIR) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'plans-swipe-open-375.png') }); }
  await page.getByRole('button', { name: 'ปิดหน้าต่าง' }).click();
  await expect(details).toHaveCount(0);
  // The whole table is open below on phones: a column per plan, เลขากระรอก in each outfit on top.
  const phoneTable = page.getByTestId('plan-compare').getByRole('table');
  await expect(page.getByTestId('compare-toggle')).toHaveCount(0);
  await expect(phoneTable.locator('.pf-cmp-char')).toHaveCount(3);
  await expect(phoneTable.getByRole('row', { name: /ส่งบิลหรือสลิป/ }).getByRole('cell')).toHaveText(['10 ใบ', '50 ใบ', 'ไม่จำกัด']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  if (process.env.SHOT_DIR) for (const [index, id] of ['pro', 'plus', 'free'].entries()) {
    await dots.nth(index).click();
    await page.waitForTimeout(900);
    // The whole card in view: its top just under the app header.
    await page.evaluate(() => {
      const card = document.querySelector('.pf-swipe .pf-pcard')!;
      let box: HTMLElement | null = card.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      (box ?? document.scrollingElement as HTMLElement).scrollBy(0, card.getBoundingClientRect().top - 60);
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(process.env.SHOT_DIR, `plans-card-${id}-375.png`) });
  }
  if (process.env.SHOT_DIR) for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await dots.nth(0).click();
    await page.getByTestId('plan-tiers').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(process.env.SHOT_DIR, `plans-tiers-${scheme}-375.png`) });
    await page.getByTestId('plan-compare').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(process.env.SHOT_DIR, `plans-table-${scheme}-375.png`) });
  }
});

test('a Plus member: its card says so, and Pro waits until the paid month ends', async ({ page }) => {
  const until = new Date(Date.now() + 20 * 86400_000).toISOString();
  await page.setViewportSize({ width: 1280, height: 900 });
  await openPlans(page, { status: 'active', plan: 'plus_prepaid', current_period_end: until, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false },
    '', {}, false, true, { plus_on_sale: true, free_monthly_tokens: 100 });
  const card = page.getByTestId('plus-card');
  await expect(card.getByTestId('plan-status')).toContainText('Plus');
  await expect(card.getByTestId('plan-status')).not.toContainText('Pro');
  await expect(card.getByText('แพ็กเกจปัจจุบัน', { exact: true })).toBeVisible();
  await expect(page.getByTestId('other-plan-note')).toHaveText('ตอนนี้ใช้ Plus อยู่ เปลี่ยนเป็น Pro ได้เมื่อรอบที่ชำระแล้วสิ้นสุด');
  await expect(page.getByTestId('pro-card').getByRole('button', { name: /สมัคร Pro|พร้อมเพย์/ })).toHaveCount(0);
  await page.getByTestId('compare-toggle').click();
  await expect(page.getByTestId('plan-compare').getByRole('columnheader', { name: /Plus/ })).toContainText('แพ็กเกจปัจจุบัน');
  if (process.env.SHOT_DIR) await page.locator('#main-content').screenshot({ path: path.join(process.env.SHOT_DIR, 'plans-plus-member-1280.png') });
});


for (const width of [1440, 390]) {
  test(`plans page at ${width}: the plan in use says how many bills this month has taken (owner, 2026-12-04)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let asked = '';
    await page.route('**/api/assistant?bills=1', route => { asked = route.request().url(); return route.fulfill({ json: {
      enabled: true, plan: 'trial', tokensLeft: 100, trialLeft: null, resetsAt: null, tokenLimit: 100, requestLimit: null, bills: { used: 3, limit: 10 } } }); });
    await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false }, 'https://checkout.stripe.com/c/pay/mock');
    const usage = page.getByTestId('free-card').getByTestId('bill-usage');
    await expect(usage).toHaveText('เดือนนี้ใช้ไป 3 จาก 10 ใบ');
    expect(asked).toContain('bills=1');
    await expect(page.getByTestId('pro-card').getByTestId('bill-usage')).toHaveCount(0);
    await usage.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/plans-bill-usage-${width}.png`, fullPage: false });
  });
}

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
  await pro.getByRole('button', { name: 'สมัคร Pro', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'ชำระด้วยบัตร' })).toBeVisible();
  await expect(pro.getByRole('button', { name: 'กำลังเตรียมชำระ…' }).first()).toBeDisabled();
  await page.getByRole('dialog', { name: 'ชำระด้วยบัตร' }).getByRole('button', { name: 'ปิด' }).click();
  await expect(pro.getByRole('button', { name: 'สมัคร Pro', exact: true })).toBeEnabled();
  // Back from Stripe through the browser's history (the page comes back as it left): the buttons are free again.
  await pro.getByRole('button', { name: 'สมัคร Pro', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(pro.getByRole('button', { name: 'สมัคร Pro', exact: true })).toBeEnabled();
});

// Owner, 2026-12-04 (screenshot): the saving line of 3 months and a year ran under เลขากระรอก on the Plus card.
// Every price line stays clear of the squirrel picture's drawn part, on every computer and iPad width.
test('3 months and a year: price, per label and saving never run under the squirrel', async ({ page }) => {
  test.skip(!PRO_CHECKOUT_OPEN.quarter || !PRO_CHECKOUT_OPEN.year, 'not on sale');
  await page.clock.setFixedTime(new Date('2026-12-04T15:00:00Z'));
  const free = { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false };
  await openPlans(page, free, '', {}, false, true, { plus_on_sale: true, free_monthly_tokens: 100 });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1920, 1600, 1440, 1366, 1280, 1180, 1100, 1024, 900, 768]) {
      await page.setViewportSize({ width, height: 900 });
      for (const label of ['3 เดือน', '1 ปี']) {
        await page.getByRole('radio', { name: label, exact: true }).click();
        await page.waitForTimeout(400); // the squirrel's move settles
        for (const id of ['plus', 'pro']) {
          const char = await page.locator(`.pf-tier-char.is-${id}`).boundingBox();
          if (!char) continue;
          // The drawn squirrel fills about the middle 80% of its square picture.
          const drawn = { left: char.x + char.width * 0.12, top: char.y + char.height * 0.1, bottom: char.y + char.height * 0.92 };
          const lines = await page.getByTestId(`${id}-price`).locator('.pf-price-row > *, .pf-deal-part').evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { right: r.right, top: r.top, bottom: r.bottom, text: node.textContent }; }));
          for (const line of lines) expect(line.right <= drawn.left || line.bottom <= drawn.top || line.top >= drawn.bottom, `${scheme} ${width} ${label} ${id}: ${line.text} line r${Math.round(line.right)} b${Math.round(line.bottom)} squirrel l${Math.round(drawn.left)} t${Math.round(drawn.top)} w${Math.round(char.width)}`).toBe(true);
        }
      }
    }
  }
});

// Owner, 2026-12-04: "เชียร์ 3 เดือนหรือ 1 ปี เอา 1 เดือนไว้ท้าย". The switch reads 1 ปี, 3 เดือน, รายเดือน; the page opens on
// the year with its "คุ้มที่สุด" chip, which sits on the switch's edge and never on a label.
// Owner, 2026-12-05: "impression แรกคือตัวเลขที่น้อย": the switch lists the year first, the page opens on the month, and each
// paid card points at the year.
test('the switch lists the year first, the page opens on the month, each paid card says what a year saves', async ({ page }) => {
  test.skip(!PRO_CHECKOUT_OPEN.quarter || !PRO_CHECKOUT_OPEN.year, 'not on sale');
  await page.clock.setFixedTime(new Date('2026-12-05T03:00:00Z'));
  const free = { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false };
  await openPlans(page, free, '', {}, false, true, { plus_on_sale: true, free_monthly_tokens: 100 }, false);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const radios = page.getByTestId('period-switch').getByRole('radio');
    await expect(radios).toHaveText([/^1 ปี/, '3 เดือน', 'รายเดือน']);
    await expect(radios.last()).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('pro-card')).toHaveAttribute('data-period', 'month');
    await expect(page.getByTestId('pro-deal').first()).toHaveText('1 ปี ประหยัด ฿694');
    await expect(page.getByTestId('plus-deal').first()).toHaveText('1 ปี ประหยัด ฿442');
    const chip = await page.getByTestId('period-best').boundingBox();
    for (const label of await radios.locator('span.relative').all()) {
      const box = (await label.boundingBox())!;
      const apart = chip!.x + chip!.width <= box.x || box.x + box.width <= chip!.x || chip!.y + chip!.height <= box.y || box.y + box.height <= chip!.y;
      expect(apart, `${width}: chip clear of ${await label.textContent()}`).toBe(true);
    }
  }
});

// The hero (owner, 2026-12-05: a money assistant, the small figure first): its lines never sit on each other, from a phone to
// a wide computer screen.
test('the plans hero: its lines never overlap on phones and computers', async ({ page }) => {
  test.skip(!PRO_CHECKOUT_OPEN.year, 'year not on sale');
  await page.clock.setFixedTime(new Date('2026-12-05T03:00:00Z'));
  const free = { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: false, managed: false };
  await openPlans(page, free, '', {}, false, true, { plus_on_sale: true, free_monthly_tokens: 100 });
  const hero = page.locator('.pf-hero');
  await expect(hero.getByRole('heading', { name: /ผู้ช่วยการเงินส่วนตัว\s*ดูแลเงินให้คุณทุกวัน/ })).toBeVisible();
  await expect(hero.getByText('จ่ายรายปี ประหยัดสูงสุด ฿694', { exact: true })).toBeVisible();
  for (const width of [360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const boxes = await hero.locator('.pf-title, .pf-sub > *').evaluateAll(nodes => nodes.flatMap(node => [...node.getClientRects()].map(r => ({ text: node.textContent, l: r.left, r: r.right, t: r.top, b: r.bottom }))));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], c = boxes[j];
      const overlap = Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1;
      expect(overlap, `${width}px: "${a.text}" over "${c.text}"`).toBe(false);
    }
    if (width === 390 || width === 1280) await hero.screenshot({ path: `test-results/hero-${width}.png` });
  }
});

// Owner, 2026-12-08 (after the landing's plan cards): in the app too, every line a plan gives opens its example, what it
// does, what each plan gets and a picture of it in use; "ทุกอย่างใน … และ" has none. A plan not yet held offers its
// buttons; nothing on the page or in the window overlaps.
for (const size of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
  test(`plans page ${size.width}px: each plan line opens its example, and the window leads back to the plan's buttons`, async ({ page }) => {
    await page.setViewportSize(size);
    await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: true, managed: false }, 'https://checkout.stripe.com/c/pay/cs_test_peek');
    const { textOverlapIssues } = await import('./textOverlap');
    const pro = page.getByTestId('pro-card');
    await pro.scrollIntoViewIfNeeded();
    // "ทุกอย่างใน Plus และ" is not a button
    await expect(pro.getByRole('button', { name: /ทุกอย่างใน Plus และ/ })).toHaveCount(0);
    const line = pro.locator('[data-peek="pro-0"]');
    await expect(line).toContainText('ส่งบิลหรือสลิปให้เลขาอ่านไม่จำกัด');
    expect(await textOverlapIssues(page)).toEqual([]);
    await line.click();
    const dialog = page.getByRole('dialog', { name: 'บิลและสลิปไม่จำกัด' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.fx6-compare-row.is-here')).toContainText('Pro');
    const box = (await dialog.boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= size.width + 0.5).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    // the arrows walk Pro's lines: the tax helper is Pro's only
    const peekWindow = page.getByRole('dialog');
    await peekWindow.getByRole('button', { name: 'ตัวอย่างถัดไป' }).click();
    await expect(peekWindow.locator('#fx6-title')).toHaveText('ผู้ช่วยภาษี');
    await expect(peekWindow.locator('.fx6-compare-row.is-no')).toHaveCount(2);
    expect(await textOverlapIssues(page)).toEqual([]);
    // the button reads on one line, as wide as the room beside the arrows
    expect(await peekWindow.locator('.fx6-go').evaluate(node => node.getBoundingClientRect().height < 60 && node.getBoundingClientRect().width > 140)).toBe(true);
    await peekWindow.getByRole('button', { name: 'เลือกแพ็กเกจ Pro' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('pro-actions').getByRole('button').first()).toBeFocused();
    // Free's lines open too, with no button to buy
    const free = page.getByTestId('free-card');
    await free.scrollIntoViewIfNeeded();
    await free.locator('[data-peek="free-0"]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').locator('.fx6-go')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}

// Owner, 2026-12-08: on phones the card's "ดูรายละเอียดเพิ่มเติม" has the examples too: every line of the plan, each opening
// its example over the sheet, which is still there when the example closes; the full table follows.
test('plans page on a phone: the details sheet lists every line with its example, above the full table', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlans(page, { status: 'free', plan: null, current_period_end: null, cancel_at_period_end: false, stripe_status: null, has_subscription: false, intro_eligible: true, managed: false }, 'https://checkout.stripe.com/c/pay/cs_test_sheet');
  const { textOverlapIssues } = await import('./textOverlap');
  await page.getByTestId('pro-more').click();
  const sheet = page.getByRole('dialog', { name: 'แพ็กเกจ Pro ได้อะไรบ้าง' });
  const lines = sheet.getByTestId('pro-examples').locator('li');
  await expect(lines).toHaveCount(7); // "ทุกอย่างใน Plus และ" and Pro's six lines
  await expect(lines.first().getByRole('button')).toHaveCount(0);
  await expect(sheet.locator('[data-peek^="pro-"]')).toHaveCount(6);
  await expect(sheet.getByTestId('pro-details')).toBeVisible();
  expect(await textOverlapIssues(page)).toEqual([]);
  await sheet.locator('[data-peek="pro-4"]').click();
  const peek = page.getByRole('dialog', { name: 'คลังเก็บเอกสาร' });
  await expect(peek).toBeVisible();
  await expect(peek.locator('.fx6-compare-row.is-here')).toContainText('Pro');
  await peek.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(peek).toHaveCount(0);
  await expect(sheet).toBeVisible();
  // LINE reminders at a time picked: Free 5, Plus 20, Pro no limit (owner, 2026-12-11).
  await sheet.locator('[data-peek="pro-5"]').click();
  const alarm = page.getByRole('dialog', { name: 'ตั้งเตือนใน LINE ตามเวลาที่เลือก' });
  await expect(alarm.locator('.fx6-compare')).toContainText('5 ครั้ง/เดือน');
  await expect(alarm.locator('.fx6-compare-row.is-here')).toContainText('ไม่จำกัด');
  await page.screenshot({ path: 'test-results/plans-phone-reminders.png' });
  await alarm.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(sheet).toBeVisible();
});
