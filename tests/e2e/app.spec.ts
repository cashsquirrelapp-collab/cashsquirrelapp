import { test,expect } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';
import { readFileSync } from 'node:fs';
import { formatBaht, plusPriceParts, proPriceParts } from '../../shared/proPricing';
test.beforeEach(async({page})=>{
 await page.route('**/api/groups?*',route=>route.fulfill({json:{systemRole:'user',groups:[],invitations:[],total:0,page:0}}));
 // The browser suite is isolated from Supabase; profile calls must be mocked too.
 await page.route('**/api/profile',route=>route.fulfill({json:{userId:'11111111-1111-4111-8111-111111111111',publicId:'SQ-1111111111',displayName:'Test user'}}));
 // The shared vault provider mounts for every signed-in page. Keep its background request from
 // expiring the mocked session; vault-specific tests replace this route with their own file list.
 await page.route('**/api/vault',route=>route.fulfill({json:{files:[]}}));
 await page.route('**/api/usage-analytics',route=>route.fulfill({json:{ok:true}}));
 // Settings reads the recovery-email status as soon as it mounts. The suite's synthetic session
 // has no backend cookie, so leaving this request unmocked would correctly expire that session.
 await page.route('**/api/account',route=>route.fulfill({json:{backupEmail:null}}));
});
// Features not yet open to every account (shared/featureAvailability.ts: reports, tax, the document vault, slips,
// goals, the admin's first-document view) are tested as a system admin, who sees them all. Ordinary accounts are
// the default everywhere else, so the rest of this file checks what customers see.
const asAdmin=(page:import('@playwright/test').Page)=>page.route('**/api/groups?*',route=>route.fulfill({json:{systemRole:'admin',groups:[],invitations:[],total:0,page:0}}));
// Unreleased pages open for the owner's account only (2026-11-04); this account plays the owner when its role is admin.
const user={ adminLevel: 'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const snapshot={jobs:[],expenses:[],goals:[],invoices:[],settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance'},statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'partial',label:'มัดจำแล้ว',behavior:'partial'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',emailjsServiceId:'',emailjsTemplateId:'',emailjsPublicKey:'',pendingQueue:[],lineUserId:null},avatar_data_url:null,issuer_profile:null};
// Tests whose sample jobs sit in one month run on a fixed day in it (2026-11-01: the jobs list shows the current month,
// so October jobs vanished on 1 November, and a job 3 days late fell into the month before on the 1st to the 3rd).
// The clock still runs; only the starting day is fixed, in Bangkok's afternoon so no date is near midnight.
const OCTOBER_DAY=new Date('2026-10-24T05:00:00Z');
const MID_MONTH=new Date('2026-10-15T05:00:00Z');
const versions={cashflow_jobs:{},cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}};

test('refresh shows the branded skeleton until the account session is ready',async({page})=>{
 let releaseAuth!:()=>void;
 const authGate=new Promise<void>(resolve=>{releaseAuth=resolve;});
 await page.route('**/api/auth',async route=>{
  await authGate;
  await route.fulfill({json:{session:null}});
 });
 await page.goto('/',{waitUntil:'domcontentloaded'});
 // The logo, as on phones (owner, 2026-11-02: not the waiting squirrel), and the wait said to screen readers.
 await expect(page.locator('#app-splash .splash-o')).toBeVisible();
 await expect(page.locator('#root [role="status"][aria-busy="true"]')).toContainText('กำลังโหลดข้อมูล กรุณารอสักครู่');
 releaseAuth();
 // the landing's start button adds เลขากระรอก in LINE since 2026-12-08; เข้าสู่ระบบ is the bar's quiet link to /login
 await expect(page.locator('.cl-hero a.cl-btn.is-big[href^="https://line.me/"]')).toBeVisible();
 await expect(page.locator('.cl-bar a.cl-login-link[href="/login"]')).toBeVisible();
 await expect(page.locator('#app-splash')).toHaveCount(0,{timeout:6000});
});

// The new-member questionnaire was removed on 2026-10-23 (owner: "เอาออกให้หมดเพราะเราจะรื้อแล้วเราจะทำใหม่").
test('new accounts are no longer asked the setup questions, and settings has no replay for them',async({page})=>{
 const newUser={...user,created_at:'2026-10-23T00:00:00Z'};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user:newUser}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,settings:{...snapshot.settings,profileSetupCompleted:false}},versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 await expect(page.locator('#dashboard-top')).toBeVisible();
 await expect(page.getByRole('heading',{name:'คุณคือใคร?'})).toHaveCount(0);
 await page.goto('/settings');
 await expect(page.getByRole('button',{name:'ดูหน้าตั้งค่าบัญชีเริ่มต้นอีกครั้ง'})).toHaveCount(0);
});

test('accounts created before rollout are never prompted retroactively',async({page})=>{
 const existingUser={...user,created_at:'2026-09-22T23:59:59Z'};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user:existingUser}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,settings:{...snapshot.settings,profileSetupCompleted:false}},versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'คุณคือใคร?'})).toHaveCount(0);
 await expect(page.locator('#dashboard-top')).toBeVisible();
});
test('retired duplicate finance tabs resolve to the current calendar and income pages',async({page})=>{
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 const sidebar=page.locator('aside');
 await expect(sidebar.getByRole('button',{name:'ไทม์ไลน์ปฏิทินงาน'})).toHaveCount(0);
 await expect(sidebar.getByRole('button',{name:'สรุปยอดรายรับ & ออม'})).toHaveCount(0);
 // The calendar is a view of งาน since 2026-12-19: the switch on that page opens it.
 await sidebar.getByRole('button',{name:'งาน',exact:true}).click();
 await page.getByRole('tab',{name:'ปฏิทิน'}).click();
 await expect(page.getByRole('heading',{name:'งาน',exact:true,level:1})).toBeVisible();
 // Calendar view is the default; its period heading (month / week range) is the page's h2.
 await expect(page.getByRole('tab',{name:'ปฏิทิน'})).toHaveAttribute('aria-selected','true');
 const calendarHeading=page.getByRole('heading',{level:2});
 const monthHeading=await calendarHeading.textContent();
 await page.getByRole('button',{name:'สัปดาห์',exact:true}).click();
 await expect(page.locator('[data-calendar-view="week"]')).toBeVisible();
 // seven days, each with its + (calendar redesign, 2026-12-12)
 await expect(page.locator('[data-calendar-view="week"] [data-day]')).toHaveCount(7);
 await expect(page.getByRole('button',{name:'สัปดาห์',exact:true})).toHaveAttribute('aria-pressed','true');
 const weekHeading=await calendarHeading.textContent();
 expect(weekHeading).not.toBe(monthHeading);
 await page.getByRole('button',{name:'สัปดาห์ถัดไป'}).click();
 await expect(calendarHeading).not.toHaveText(weekHeading||'');
 await page.getByRole('button',{name:'เดือน',exact:true}).click();
 await expect(page.locator('[data-calendar-view="month"]')).toBeVisible();
 await sidebar.getByRole('button',{name:'รายจ่าย',exact:true}).click();
 await expect(page.getByRole('heading',{name:'รายจ่าย',exact:true,level:1})).toBeVisible();
 // The retired /timeline page now opens the calendar's Timeline view.
 await page.goto('/timeline');
 await expect(page.getByRole('heading',{name:'งาน',exact:true,level:1})).toBeVisible();
 await expect(page.getByRole('tab',{name:'ไทม์ไลน์'})).toHaveAttribute('aria-selected','true');
 await page.goto('/summary');
 await expect(page.getByRole('heading',{name:'รายจ่าย',exact:true,level:1})).toBeVisible();
});
test('credit report stays concise and hands collection work to receivables',async({page})=>{
 await asAdmin(page);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'รายงาน',exact:true}).click();
 await page.getByRole('tab',{name:'ระยะเวลารับเงิน',exact:true}).click();
 await expect(page.getByRole('heading',{name:'ช่วงเวลาที่เงินควรเข้า'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'รายงานวิเคราะห์กระแสเงินสดและเงินออม'})).toHaveCount(0);
 await page.getByRole('button',{name:/ดูเงินค้างรับ/}).click();
 await expect(page.getByText('ไม่มีเงินค้างรับ',{exact:true})).toBeVisible();
});
test('login and all feature tabs render after separation without browser errors',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 let loggedIn=false;
 await page.route('**/api/auth',route=>{
  const request=route.request();
  if(request.method()==='POST') { expect(request.headers()['x-csrf-protection']).toBe('1');loggedIn=request.postDataJSON().action!=='logout'; }
  return route.fulfill({json:{session:loggedIn?{user}:null,user:loggedIn?user:null}});
 });
 await page.route('**/api/data*',route=>route.fulfill({json:route.request().method()==='POST'?{ok:true}:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.route('**/api/groups?*',route=>route.fulfill({json:{systemRole:'user',groups:[],invitations:[],total:0,page:0}}));
 await page.goto('/');
 // the bar's เข้าสู่ระบบ goes to /login (the start buttons open LINE since 2026-12-08); the method chooser comes first, then the email form
 await page.locator('.cl-bar').getByRole('link',{name:'เข้าสู่ระบบ'}).click();
 await page.getByRole('button',{name:'ดำเนินการต่อด้วยอีเมล'}).click();
 await page.locator('input[type=email]').first().fill(user.email);
 await page.locator('input[type=password]').first().fill('test-password-123');
 await page.locator('form button[type=submit]').first().click();
 await expect(page.locator('#dashboard-top')).toBeVisible();
 await expect(page.getByRole('heading',{name:'ภาพรวม',exact:true})).toBeVisible();
 await expect(page.locator('#main-content').getByRole('button',{name:'เพิ่มงาน',exact:true})).toHaveCount(0);
 const sidebar=page.locator('aside');
 await expect(page.getByRole('heading',{name:'คุณคือใคร?'})).toHaveCount(0);
 await expect(page.getByText('วางแผนวันนี้ ให้เงินเติบโตทุกวัน')).toHaveCount(0);
 for(const action of ['รับเงินด่วน','เพิ่มรายรับ','เพิ่มรายจ่าย'])await expect(page.getByRole('button',{name:action})).toBeVisible();
 const quickPay=page.getByRole('button',{name:'รับเงินด่วน'});
 await quickPay.click();
 await expect(page.getByRole('heading',{name:'บันทึกรับเงินด่วน'})).toBeVisible();
 await expect(page.locator('.fixed.inset-0').locator('input[type=text]')).toBeVisible();
 await page.getByRole('button',{name:'ปิดหน้าต่างรับเงินด่วน'}).click();
 const names=await sidebar.locator('nav button').allTextContents();
 for(const name of names) {
  const button=sidebar.locator('nav button').filter({hasText:name.trim()}).first();
  if(await button.isVisible()) { await button.click();await expect(button).toHaveAttribute('aria-current','page');await expect(page.locator('#main-content')).not.toContainText('กำลังโหลด');await expect(page.getByText('โหลดหน้านี้ไม่สำเร็จ',{exact:true})).toHaveCount(0);
   // A page may open its own first-visit questions (the tax page does): close them before the next.
   const stage=page.locator('.wob-stage .wob-close');if(await stage.isVisible().catch(()=>false)) await stage.click(); }
 }
 await sidebar.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
 await expect(page.getByRole('heading',{name:'บัญชี',exact:true})).toBeVisible();
 await expect(page.getByText('SQ-1111111111',{exact:true}).first()).toBeVisible();
 // เลขากระรอก leads the menu now (2026-10-23); the overview is found by its name
 await sidebar.getByRole('button',{name:'ภาพรวม',exact:true}).click();
 await expect(page.locator('#dashboard-top')).toBeVisible();
 if(await page.locator('html').evaluate(el=>el.classList.contains('dark')))await sidebar.getByRole('button').last().click();
 await expect(page.locator('#dashboard-top')).toBeVisible();
 await page.waitForTimeout(350);
 await page.screenshot({path:'artifacts/desktop.png',fullPage:true});
 expect(errors).toEqual([]);
 const storage=await page.evaluate(()=>({local:{...localStorage},session:{...sessionStorage},cookie:document.cookie}));
 expect(JSON.stringify(storage)).not.toContain('access_token');expect(JSON.stringify(storage)).not.toContain('refresh_token');
 for(const key of [...Object.keys(storage.local),...Object.keys(storage.session)])expect(key).not.toMatch(/^cashflow_(jobs|goals|settings|statuses|job_types|expenses|notif_settings|user_avatar|invoices|issuer)(_|$)/);
});
// A plain open of the LIFF page goes on to the real app (the old rich-menu links); the form itself is now only for
// checking a draft from the chat, which keeps its kind.
test('LIFF form loads under production CSP without inline handlers, and a draft from the chat opens in its own form',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://static.line-scdn.net/**',route=>route.fulfill({contentType:'application/javascript',body:'window.liff={init:async()=>{},isLoggedIn:()=>true,isInClient:()=>true,getIDToken:()=>"test-id-token",closeWindow:()=>{}};'}));
 await page.route('**/api/liff-config',route=>route.fulfill({json:{liffId:'test-liff'}}));
 await page.route('**/api/liff-submit',route=>route.fulfill({json:{ok:true,kind:'expense',draft:{name:'ค่ากาแฟลูกค้า',amount:120,category:'อาหารและเครื่องดื่ม',note:''}}}));
 await page.goto('/liff-add.html?draftKind=expense&draftKey=0123456789abcdef');
 await expect(page.locator('#expense-card')).toBeVisible();
 await expect(page.locator('#job-card')).toBeHidden();
 await expect(page.locator('#expense-name')).toHaveValue('ค่ากาแฟลูกค้า');
 await expect(page.locator('.kind-tabs')).toHaveCount(0); // a draft opens as its own slip, with no รายรับ / รายจ่าย switch
 expect(await page.locator('[onclick]').count()).toBe(0);
 expect(errors).toEqual([]);
});
test('mobile login layout remains inside the viewport',async({page})=>{
 await page.route('**/api/auth',route=>route.fulfill({json:{session:null}}));
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 // the landing's start buttons open LINE since 2026-12-08; accounts made on the web come in by the bar's เข้าสู่ระบบ
 await expect(page.locator('.cl-hero').getByRole('link',{name:/เพิ่มเพื่อนใน LINE/}).first()).toHaveAttribute('href',/^https:\/\/line\.me\//);
 const start=page.locator('.cl-bar').getByRole('link',{name:'เข้าสู่ระบบ'});
 await expect(start).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await start.click();
 // first the method chooser (no form), then the email form one step behind it
 await expect(page.getByTestId('auth-method-chooser')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'ดำเนินการต่อด้วยอีเมล'}).click();
 await expect(page.locator('input[type=email]').first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'artifacts/mobile-login.png',fullPage:true});
});

test('add-job sheet stays in the viewport and success feedback appears at the top',async({page})=>{
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:route.request().method()==='POST'?{ok:true}:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 await page.locator('aside').getByRole('button',{name:'งาน',exact:true}).click();
 await page.getByRole('button',{name:'เพิ่มงาน',exact:true}).first().click();
 const sheet=page.getByRole('heading',{name:'เพิ่มงาน',exact:true}).locator('..').locator('..');
 await expect(sheet).toBeVisible();
 await expect.poll(async()=>{const box=await sheet.boundingBox();return box ? Math.round(box.y) : 9999;}).toBeLessThan(900);
 await expect.poll(async()=>{const box=await sheet.boundingBox();return box ? Math.round(box.y+box.height) : 9999;}).toBeLessThanOrEqual(900);
 expect(await sheet.evaluate(el=>el.closest('.fixed')?.parentElement===document.body)).toBe(true);
 const typeSelect=page.getByLabel('ประเภทงาน');
 await expect(typeSelect).toBeVisible();
 await expect(page.getByRole('button',{name:'จัดการประเภทงาน'})).toBeVisible();
 const typeBox=await typeSelect.boundingBox();
 const progressBox=await page.getByRole('heading',{name:'งานนี้ถึงไหนแล้ว?'}).boundingBox();
 expect(typeBox).not.toBeNull();expect(progressBox).not.toBeNull();
 expect(typeBox!.y).toBeLessThan(progressBox!.y);

 await page.getByRole('button',{name:'บันทึกงาน'}).click();
 await expect(page.getByText('กรุณาระบุชื่องาน')).toBeVisible();
 // The form moves focus to the first problem on the next frame. Wait for that before typing:
 // in a long headless run the frame can come late and steal focus mid-fill (the value then lands in the name).
 await expect(page.getByLabel('ชื่องาน / โปรเจกต์')).toBeFocused();
 await page.getByLabel('ชื่องาน / โปรเจกต์').fill('Regression project');
 await page.getByLabel('มูลค่างาน').fill('1000');
 await page.getByRole('button',{name:'บันทึกงาน'}).click();
 await expect(page.getByRole('heading',{name:'เพิ่มงาน',exact:true})).toHaveCount(0);
 const toast=page.locator('[aria-live="polite"]').getByText(/Regression project/);
 await expect(toast).toBeVisible();
 const toastBox=await toast.locator('..').boundingBox();
 expect(toastBox).not.toBeNull();
 expect(toastBox!.y).toBeLessThan(220);
});

// Tester feedback, 2026-11-28: on a phone the เพิ่มรายจ่าย form was wider than the screen and its labels were cut on the left.
test('expense form fits a small phone without sideways scrolling',async({page})=>{
 await page.setViewportSize({width:375,height:812});
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot,versions,subscription:{status:'free',current_period_end:null}}}));
 await page.goto('/incomeExpense');
 await page.getByRole('button',{name:'เพิ่มรายจ่าย',exact:true}).first().click();
 const drawer=page.getByRole('dialog',{name:'เพิ่มรายจ่าย'});
 await expect(drawer).toBeVisible();
 await page.waitForTimeout(500);
 const fit=await drawer.evaluate(form=>{
   const scroller=[...form.querySelectorAll('div')].find(d=>getComputedStyle(d).overflowY==='auto')!;
   const boxes=[...form.querySelectorAll('label,input,select')].map(el=>el.getBoundingClientRect()).filter(b=>b.width>0);
   return {extra:scroller.scrollWidth-scroller.clientWidth,left:Math.min(...boxes.map(b=>b.left)),right:Math.max(...boxes.map(b=>b.right)),width:innerWidth};
 });
 expect(fit.extra).toBeLessThanOrEqual(0);
 expect(fit.left).toBeGreaterThanOrEqual(0);
 expect(fit.right).toBeLessThanOrEqual(fit.width);
});

test('expense category อื่นๆ accepts and saves a custom category name',async({page})=>{
 const saved:any[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot,versions,subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');
 await page.locator('aside').getByRole('button',{name:'รายจ่าย',exact:true}).click();
 await page.locator('#main-content').getByRole('button',{name:'เพิ่มรายจ่าย',exact:true}).first().click();
 const drawer=page.getByRole('dialog',{name:'เพิ่มรายจ่าย'});
 await drawer.getByLabel('รายการ').fill('อาหารแมว');
 await drawer.getByLabel('จำนวนเงิน').fill('850');
 await drawer.getByLabel('หมวดหมู่').selectOption('อื่นๆ');
 await expect(drawer.getByLabel('ระบุหมวดหมู่เอง')).toBeVisible();
 await drawer.getByLabel('ระบุหมวดหมู่เอง').fill('ค่าดูแลสัตว์เลี้ยง');
 await drawer.getByRole('button',{name:'บันทึกรายจ่าย'}).click();
 await expect.poll(()=>saved.find(c=>c.table==='cashflow_expenses')?.data?.category).toBe('ค่าดูแลสัตว์เลี้ยง');
 await expect(page.locator('#main-content')).toContainText('ค่าดูแลสัตว์เลี้ยง');
 // A name typed under อื่นๆ is kept in the account's list too (owner, 2026-11-16).
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data?.expenseCategories).toEqual(['ค่าดูแลสัตว์เลี้ยง']);
});

// Expense categories of the account's own (owner, 2026-11-16: "รายจ่ายให้ทุกคนสามารถเพิ่มประเภทได้"): + เพิ่มหมวดหมู่ใหม่ adds one
// to the list kept in Settings and picks it; it is offered under หมวดหมู่ของฉัน from then on, and × takes it off the list.
for(const device of [{name:'computer',width:1280,height:900},{name:'phone',width:390,height:844}]) test(`expense categories: anyone adds their own, picks it and removes it (${device.name})`,async({page},info)=>{
 const saved:any[]=[];
 await page.setViewportSize({width:device.width,height:device.height});
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot,versions,subscription:{status:'free',current_period_end:null}}});
 });
 await page.goto('/incomeExpense');
 await page.locator('#main-content').getByRole('button',{name:'เพิ่มรายจ่าย',exact:true}).first().click();
 const drawer=page.getByRole('dialog',{name:'เพิ่มรายจ่าย'});
 await drawer.getByLabel('รายการ').fill('ค่าฟิตเนสเดือนพฤศจิกายน');
 await drawer.getByLabel('จำนวนเงิน').fill('1200');
 await drawer.locator('#expense-category').selectOption('__new__');
 const panel=drawer.getByTestId('expense-new-category');
 await expect(panel).toBeVisible();
 await panel.getByRole('button',{name:'เพิ่ม',exact:true}).click();
 await expect(panel).toContainText('กรุณาระบุชื่อหมวดหมู่');
 await panel.getByLabel('ชื่อหมวดหมู่ใหม่').fill('ฟิตเนส');
 await panel.getByRole('button',{name:'เพิ่ม',exact:true}).click();
 await expect(drawer.locator('#expense-category')).toHaveValue('ฟิตเนส');
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data?.expenseCategories).toEqual(['ฟิตเนส']);
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.screenshot({path:info.outputPath(`expense-category-added-${device.name}.png`)});
 await drawer.getByRole('button',{name:'บันทึกรายจ่าย'}).click();
 await expect.poll(()=>saved.find(c=>c.table==='cashflow_expenses')?.data?.category).toBe('ฟิตเนส');
 await page.getByRole('dialog',{name:'บันทึกรายจ่ายสำเร็จ'}).getByRole('button',{name:'ตกลง'}).click();
 // Offered from then on, under หมวดหมู่ของฉัน, and in the page's own filter.
 await page.locator('#main-content').getByRole('button',{name:'เพิ่มรายจ่าย',exact:true}).first().click();
 const again=page.getByRole('dialog',{name:'เพิ่มรายจ่าย'});
 await expect(again.locator('#expense-category optgroup[label="หมวดหมู่ของฉัน"] option')).toHaveText(['ฟิตเนส']);
 await again.locator('#expense-category').selectOption('__new__');
 const chips=again.getByTestId('expense-new-category');
 await expect(chips.getByRole('listitem')).toHaveText(['ฟิตเนส']);
 await page.screenshot({path:info.outputPath(`expense-category-list-${device.name}.png`)});
 await chips.getByRole('button',{name:'ลบหมวดหมู่ ฟิตเนส'}).click();
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data?.expenseCategories).toEqual([]);
 await expect(again.locator('#expense-category optgroup')).toHaveCount(0);
});

test('tax Excel export downloads after loading the spreadsheet writer on demand',async({page})=>{
 await asAdmin(page);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 // Business answers given, so the tax questions do not open over the page.
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,settings:{...snapshot.settings,business:{version:'biz-v1',entity:'individual',vat:'no',work:'design',income:'own_business',pays:[],revenue:'under_1m',updated_at:'2026-12-01T00:00:00.000Z'}}},versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'ภาษี',exact:true}).click();
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'ดาวน์โหลด Excel (.xlsx)'}).click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
});

test('tax edits persist by year across switching years and reloading',async({page})=>{
 await asAdmin(page);
 let storedSettings:any={...snapshot.settings,business:{version:'biz-v1',entity:'individual',vat:'no',work:'design',income:'own_business',pays:[],revenue:'under_1m',updated_at:'2026-12-01T00:00:00.000Z'}};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>{
  if(route.request().method()==='POST'){
   for(const change of route.request().postDataJSON().changes||[]){
    if(change.table==='cashflow_documents'&&change.id==='settings')storedSettings=change.data;
   }
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{snapshot:{...snapshot,settings:storedSettings},versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');
 await page.locator('aside').getByRole('button',{name:'ภาษี',exact:true}).click();
 const year={selectOption:(ce:string)=>page.getByRole('radio',{name:String(Number(ce)+543),exact:true}).click()};
 const otherIncome=()=>page.getByRole('textbox',{name:'รายได้นอกแอป ช่วง ม.ค. ถึง มิ.ย.'});

 await year.selectOption('2026');
 await otherIncome().fill('1234');
 await expect.poll(()=>storedSettings.taxInputsByYear?.['2026']?.firstHalfOtherRevenue).toBe(1234);

 await year.selectOption('2025');
 await expect(otherIncome()).toHaveValue('');
 await otherIncome().fill('567');
 await expect.poll(()=>storedSettings.taxInputsByYear?.['2025']?.firstHalfOtherRevenue).toBe(567);

 await year.selectOption('2026');
 await expect(otherIncome()).toHaveValue('1,234');
 await page.reload();
 await expect(page.getByRole('heading',{name:'ภาษี',exact:true,level:1})).toBeVisible();
 await expect(otherIncome()).toHaveValue('1,234');
});

test('legacy invoice requires owner confirmation and is saved through versioned backend API',async({page})=>{
 const profile={name:'Test issuer',address:'Bangkok',phone:'',email:'a@example.com',taxId:'',bankName:'',bankAccount:'',bankAccountName:''};
 const legacy={id:'legacy-invoice',documentType:'invoice',documentNo:'INV-LEGACY-001',createdDate:'2026-09-17',issuer:profile,client:{name:'Test client',address:'Bangkok',phone:'',email:'',taxId:''},items:[{id:'item',description:'Consulting',quantity:1,price:100}],vatRate:0,whtRate:0};
 await page.addInitScript(value=>localStorage.setItem('remix_invoices',JSON.stringify([value])),legacy);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 let saved:any[]=[];
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){
   expect(route.request().headers()['x-account-id']).toBe(user.id);
   saved.push(...route.request().postDataJSON().changes);
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{snapshot,versions,subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'เอกสาร',exact:true}).click();
 await expect(page.getByRole('region',{name:'รายการเอกสาร'}).getByText('0 รายการ')).toBeVisible();
 expect(saved.some(c=>c.table==='cashflow_invoices')).toBe(false);
 await page.getByRole('button',{name:'นำเข้าเอกสารเดิมจากเครื่อง'}).click();
 await page.locator('[role=presentation]').getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_invoices').length).toBe(1);
 expect(saved.find(c=>c.table==='cashflow_invoices')).toMatchObject({id:'legacy-invoice',version:null,op:'set'});
 await expect(page.getByRole('region',{name:'รายการเอกสาร'}).getByText('1 รายการ')).toBeVisible();
});

test('invoice preview and print render the shared A4 document and the editor offers the four creatable types',async({page,context})=>{
 await asAdmin(page);
 const profile={name:'Test issuer',address:'Bangkok',phone:'',email:'a@example.com',taxId:'1234567890123',bankName:'KBank',bankAccount:'012-3-45678-9',bankAccountName:'Test issuer'};
 const invoice={id:'tax-1',documentType:'receiptTaxInvoice',documentNo:'RTX-2569-001',createdDate:'2026-09-17',issuer:profile,client:{name:'<b>Client</b>',address:'Bangkok',phone:'',email:'',taxId:'0105560123456',branch:'สำนักงานใหญ่'},items:[{id:'i1',description:'Design work',unit:'งาน',quantity:2,price:1000,discount:100}],vatRate:7,whtRate:0,paymentMethod:'โอนเงิน'};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,invoices:[invoice]},versions:{...versions,cashflow_invoices:{'tax-1':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'เอกสาร',exact:true}).click();
 const preview=page.getByTestId('document-preview');
 await expect(page.getByRole('heading',{name:'เอกสาร',exact:true})).toBeVisible();
 await expect(page.getByRole('tab',{name:/ใบเสนอราคา/})).toBeVisible();
 await expect(page.getByRole('tab',{name:/ใบแจ้งหนี้/})).toBeVisible();
 await expect(page.getByRole('button',{name:'แก้ไข'})).toBeVisible();
 await expect(page.getByRole('button',{name:/แชร์ให้ลูกค้า/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Duplicate/})).toHaveCount(0);
 await expect(page.getByTestId('document-view')).toBeVisible();
 await expect(preview.getByRole('heading',{name:'RECEIPT / TAX INVOICE'})).toBeVisible();
 await expect(preview).toContainText('ใบเสร็จรับเงิน/ใบกำกับภาษี'); // Thai name kept under the English title
 await expect(preview).toContainText('(ต้นฉบับ)');
 await expect(preview).toContainText('1,900.00');
 await expect(preview).toContainText('2,033.00');
 await expect(preview).toContainText('สองพันสามสิบสามบาทถ้วน');
 await expect(preview.locator('b')).toHaveCount(0);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'ดาวน์โหลด PDF'}).click()]);
 expect(download.suggestedFilename()).toBe('RTX-2569-001.pdf');
 const pdfBytes=readFileSync(await download.path());
 expect(pdfBytes.subarray(0,5).toString()).toBe('%PDF-');
 expect((pdfBytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length).toBe(1);
 const popupPromise=context.waitForEvent('page');
 await page.getByRole('button',{name:'แชร์ให้ลูกค้า'}).click();
 await page.getByRole('menuitem',{name:/พิมพ์/}).click();
 const popup=await popupPromise;
 await expect(popup.locator('.da4-page')).toHaveCount(1);
 await expect(popup.locator('.da4-page')).toContainText('2,033.00');
 expect(await popup.locator('b').count()).toBe(0);
 const printed=await context.newPage();
 await printed.setContent(await popup.content());
 const pdf=await printed.pdf({preferCSSPageSize:true,printBackground:true});
 await printed.close();
 expect((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length).toBe(1); // one document page = one sheet
 await popup.close();
 await page.getByRole('button',{name:'ออกเอกสารใหม่'}).click();
 await page.getByRole('menuitem',{name:'ใบแจ้งหนี้'}).click();
 const typeSelect=page.locator('select:has(option[value=taxInvoice])');
 await expect(typeSelect.locator('option')).toHaveCount(4);
 await typeSelect.selectOption('taxInvoice');
 await expect(page.getByPlaceholder('หน่วย')).toBeVisible();
 await expect(page.getByPlaceholder('รายละเอียดเพิ่มเติม (ไม่บังคับ)')).toBeVisible();
});

test('document feature keeps its layout visible while document data loads',async({page})=>{
 let releaseInvoices!:()=>void;
 const invoiceGate=new Promise<void>(resolve=>{releaseInvoices=resolve;});
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',async route=>{
  if(route.request().method()!=='GET')return route.fulfill({json:{ok:true}});
  const isInitialAccountLoad=new URL(route.request().url()).searchParams.get('includeInvoices')==='0';
  if(!isInitialAccountLoad)await invoiceGate;
  await route.fulfill({json:{snapshot,versions,subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');
 await expect(page.locator('#dashboard-top')).toBeVisible();
 await page.locator('aside').getByRole('button',{name:'เอกสาร',exact:true}).click();
 const loading=page.getByRole('status');
 await expect(loading).toContainText('กำลังโหลดเนื้อหา');
 await expect(loading.locator('.app-skeleton-block').first()).toBeVisible();
 await expect(page.getByText('กำลังโหลดเอกสาร…')).toHaveCount(0);
 releaseInvoices();
 await expect(page.getByRole('heading',{name:'เอกสาร',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'รายการเอกสาร'})).toBeVisible();
});

test('document tabs stay on the chosen type even when it has no documents, and survive a refresh',async({page})=>{
 await asAdmin(page);
 const profile={name:'Test issuer',address:'Bangkok',phone:'',email:'a@example.com',taxId:'1234567890123'};
 const quote={id:'qt-1',documentType:'quotation',documentNo:'QT-2569-001',createdDate:'2026-09-17',issuer:profile,client:{name:'Client A',address:'',phone:'',email:'',taxId:''},items:[{id:'i1',description:'Design',quantity:1,price:6790}],vatRate:0,whtRate:0};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,invoices:[quote]},versions:{...versions,cashflow_invoices:{'qt-1':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'เอกสาร',exact:true}).click();
 const tab=(name:string)=>page.getByRole('tab',{name:new RegExp(`^${name}`)});
 await expect(tab('ใบเสนอราคา')).toHaveAttribute('aria-selected','true');
 for(const name of ['ใบแจ้งหนี้','ใบเสร็จ','ใบกำกับภาษี','ใบแจ้งหนี้','ใบเสนอราคา','ใบกำกับภาษี']){
  await tab(name).click();
  await expect(tab(name)).toHaveAttribute('aria-selected','true');
  await page.waitForTimeout(150); // the old bug bounced back to ใบเสนอราคา right after the click
  await expect(tab(name)).toHaveAttribute('aria-selected','true');
  if(name!=='ใบเสนอราคา') await expect(page.getByText(`ยังไม่มี${name}`).first()).toBeVisible();
 }
 await tab('ใบเสร็จ').click();
 await expect(page).toHaveURL(/[?&]type=receipt/);
 await page.reload();
 await expect(tab('ใบเสร็จ')).toHaveAttribute('aria-selected','true');
 await tab('ใบเสนอราคา').click();
 await expect(page.getByTestId('document-preview')).toContainText('6,790');
 await page.getByRole('button',{name:'แชร์ให้ลูกค้า'}).click();
 await expect(page.getByRole('menuitem',{name:/คัดลอกข้อความ|ส่งทางอีเมล|แชร์ข้อความ/})).toHaveCount(0); // only the PDF is sent
 await expect(page.getByRole('menuitem',{name:/ดาวน์โหลด PDF/})).toBeVisible();
 expect(errors).toEqual([]);
});

test('uploaded logo and signature are saved to the profile and appear on existing documents',async({page})=>{
 let profile={name:'Test issuer',address:'Bangkok',phone:'',email:'a@example.com',taxId:'',bankName:'',bankAccount:'',bankAccountName:''};
 const invoice={id:'old-1',documentType:'invoice',documentNo:'INV-OLD-001',createdDate:'2026-09-17',issuer:profile,client:{name:'Client',address:'',phone:'',email:'',taxId:''},items:[{id:'i1',description:'Work',quantity:1,price:100}],vatRate:0,whtRate:0};
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAEklEQVR4nGN4Fq/9Hx9mGBkKAFHYm8E0k7sPAAAAAElFTkSuQmCC','base64');
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 const saved:any[]=[];
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){
   const changes=route.request().postDataJSON().changes;
   saved.push(...changes);
   const issuerChange=changes.find((change:any)=>change.id==='issuer_profile');
   if(issuerChange)profile=issuerChange.data;
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{snapshot:{...snapshot,invoices:[invoice],issuer_profile:profile},versions:{...versions,cashflow_invoices:{'old-1':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'เอกสาร',exact:true}).click();
 const preview=page.getByTestId('document-preview');
 await expect(preview).toContainText('INV-OLD-001');
 await expect(preview.locator('.da4-logo')).toHaveCount(0);
 await sidebar.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
 await page.getByRole('button',{name:'โปรไฟล์ธุรกิจ',exact:true}).click();
 const files=page.locator('input[type=file]');
 await expect(files).toHaveCount(2); // logo, signature
 await files.nth(0).setInputFiles({name:'logo.png',mimeType:'image/png',buffer:png});
 await files.nth(1).setInputFiles({name:'sign.png',mimeType:'image/png',buffer:png});
 await expect(page.getByTestId('document-preview').locator('.da4-logo')).toHaveCount(1);
 await expect(page.getByTestId('document-preview').locator('.da4-sig img')).toHaveCount(2);
 await page.getByRole('button',{name:'ธนาคาร',exact:true}).click();
 await page.getByRole('option',{name:/ธนาคารกสิกรไทย/}).click();
 await expect(page.getByRole('button',{name:'ธนาคาร',exact:true})).toContainText('ธนาคารกสิกรไทย');
 await page.getByPlaceholder('เช่น 123-4-56789-0').fill('012-3-45678-9');
 await page.getByRole('slider',{name:'ขนาดโลโก้บนเอกสาร'}).fill('152');
 await page.getByRole('button',{name:'ขวา',exact:true}).click();
 await expect(page.getByTestId('document-preview').locator('.da4-top.pos-right .da4-logo')).toHaveCount(1); // live, before saving
 await page.getByRole('button',{name:/บันทึก/}).last().click();
 await page.getByRole('button',{name:'ตกลง',exact:true}).click();
 await expect.poll(()=>saved.some(c=>c.id==='issuer_profile'&&c.data.logoUrl?.startsWith('data:image')&&c.data.signatureUrl?.startsWith('data:image')&&c.data.logoHeight===152&&c.data.logoPosition==='right'&&c.data.bankName==='ธนาคารกสิกรไทย')).toBe(true);
 await sidebar.getByRole('button',{name:'เอกสาร',exact:true}).click();
 await expect(page.getByTestId('document-preview').locator('.da4-logo')).toHaveCount(1);
 await expect(page.getByTestId('document-preview').locator('img.da4-banklogo')).toHaveAttribute('src','/banks/KBANK.png'); // the bank's own logo
 await expect(page.getByTestId('document-preview').locator('.da4-top.pos-right')).toHaveCount(1);
 await expect(page.getByTestId('document-preview').locator('.da4-logo')).toHaveAttribute('style',/max-height: 152px/);
 await expect(page.getByTestId('document-preview').locator('.da4-sig img')).toHaveCount(2); // signature + seller stamp (logo)
 await sidebar.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
 await page.getByRole('button',{name:'โปรไฟล์ธุรกิจ',exact:true}).click();
 await page.getByRole('slider',{name:'เลื่อนโลโก้ซ้าย-ขวา'}).fill('30');
 await expect(page.getByTestId('document-preview').locator('.da4-top.pos-custom')).toHaveAttribute('style',/--da4-x: 30%/);
});

test('quick-pay payment dialog is clickable on top of the quick-pay list, not hidden behind it',async({page})=>{
 // Regression test for CustomDialog rendering inline instead of portaled: with an ancestor
 // between it and <body> that opens its own stacking context, its z-[999] only wins inside that
 // context, so a later document.body portal (Dashboard's own quick-pay list) painted over it. The
 // confirm dialog was still in the DOM and technically at the right coordinates, so a raw click
 // there did nothing visible -- exactly what marking a partially-paid job as fully paid from this
 // list looked like to a user. Playwright's own .click() already fails loudly if the target isn't
 // the topmost element at its point, so this test would fail on the old inline-rendered dialog.
 const partialJob={id:'partial-job',name:'ผลิตคลิปโฆษณา TikTok',value:8000,received:4000,pending:4000,client:'ร้านกาแฟ Brew Days',type:'Video Production',status:'partial',paymentStatus:'partial',creditTerm:15,note:'',payDate:null};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 const saved:any[]=[];
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot:{...snapshot,jobs:[partialJob]},versions:{...versions,cashflow_jobs:{'partial-job':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.route('**/api/groups?*',route=>route.fulfill({json:{systemRole:'user',groups:[],invitations:[],total:0,page:0}}));
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 await page.getByRole('button',{name:'รับเงินด่วน'}).click();
 await expect(page.getByRole('heading',{name:'บันทึกรับเงินด่วน'})).toBeVisible();
 const quickPayModal=page.locator('.fixed.inset-0').filter({has:page.getByRole('heading',{name:'บันทึกรับเงินด่วน'})});
 await expect(quickPayModal.getByText('ผลิตคลิปโฆษณา TikTok',{exact:true})).toBeVisible();
 await quickPayModal.getByRole('button',{name:'รับเงิน',exact:true}).click();
 // Same payment dialog as the Jobs page: remaining amount for a partly paid job, and a date.
 const paymentDialog=page.getByRole('dialog',{name:'บันทึกรับเงิน',exact:true});
 await expect(paymentDialog).toBeVisible();
 await expect(paymentDialog.getByText('ยอดที่รับครั้งนี้')).toBeVisible();
 await expect(paymentDialog.getByText('฿4,000',{exact:true})).toBeVisible();
 await paymentDialog.getByRole('button',{name:'บันทึกรับเงิน'}).click(); // throws if occluded by the quick-pay modal
 await expect(quickPayModal.getByText('ผลิตคลิปโฆษณา TikTok',{exact:true})).toHaveCount(0);
 await expect.poll(()=>saved.find(c=>c.id==='partial-job')?.data?.paymentStatus).toBe('paid');
 expect(saved.find(c=>c.id==='partial-job')?.data?.received).toBe(8000);
 await expect(page.getByRole('status').getByRole('button',{name:'เลิกทำ'})).toBeVisible();
});

test('expired authentication hides private views and never leaves financial browser caches',async({page})=>{
 const privateJob={id:'private-job',name:'Private account record',value:100,received:0,pending:100,client:'Private client',type:'Design',status:'pending',creditTerm:0,note:'',payDate:null};
 let expired=false;
 await page.addInitScript(()=>{
  localStorage.setItem('cashflow_jobs_old@example.com','[{"name":"stale private record"}]');
  sessionStorage.setItem('cashflow_invoices_old-owner','[{"documentNo":"PRIVATE"}]');
 });
 await page.route('**/api/auth',route=>route.fulfill({json:{session:expired?null:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,jobs:[privateJob]},versions:{...versions,cashflow_jobs:{'private-job':1}},subscription:null}}));
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 expired=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByTestId('auth-method-chooser')).toBeVisible();await expect(page.locator('#main-content')).toHaveCount(0);
 const storage=await page.evaluate(()=>({...localStorage,...sessionStorage}));
 for(const key of Object.keys(storage))expect(key).not.toMatch(/^cashflow_(jobs|goals|settings|statuses|job_types|expenses|notif_settings|user_avatar|invoices|issuer)(_|$)/);
 expect(JSON.stringify(storage)).not.toContain('Private account record');
});

test('account switching cannot reuse the previous account invoice working copy',async({page})=>{
 const second={...user,id:'22222222-2222-4222-8222-222222222222',email:'second@example.com'};
 const profile={name:'Private issuer A',address:'Bangkok',phone:'',email:'',taxId:'',bankName:'',bankAccount:'',bankAccountName:''};
 const invoice={id:'private-a',documentType:'invoice',documentNo:'INV-PRIVATE-A',createdDate:'2026-09-17',issuer:profile,client:{name:'Private client A',address:'',phone:'',email:'',taxId:''},items:[],vatRate:0,whtRate:0};
 let switched=false;
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user:switched?second:user}}}));
 await page.route('**/api/data*',route=>{
  const owner=route.request().headers()['x-account-id'];
  return route.fulfill({json:{snapshot:{...snapshot,invoices:owner===user.id?[invoice]:[]},versions:{...versions,cashflow_invoices:owner===user.id?{'private-a':1}:{}},subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 const sidebar=page.locator('aside');await sidebar.getByRole('button',{name:'เอกสาร',exact:true}).click();
 await expect(page.getByText('INV-PRIVATE-A').first()).toBeVisible();
 switched=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByText('INV-PRIVATE-A')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'รายการเอกสาร'}).getByText('0 รายการ')).toBeVisible();
});

test('a protected API 401 immediately removes private views without waiting for the session timer',async({page})=>{
 let denied=false;
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>denied?route.fulfill({status:401,json:{error:'Session expired'}}):route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 denied=true;const sidebar=page.locator('aside');
 await expect(page.getByTestId('auth-method-chooser')).toBeVisible();await expect(page.locator('#main-content')).toHaveCount(0);
});

test('settings overview shows current values and opens each setting on its own page',async({page})=>{
 await asAdmin(page);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/account',route=>route.fulfill({json:{backupEmail:null}}));
 const saved:any[]=[];
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot:{...snapshot,settings:{...snapshot.settings,monthlyExpense:12000,fixedExpenseItems:[{id:'rent',name:'ค่าห้อง',amount:12000}],monthlyRevenueGoal:25000}},versions,subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 const sidebar=page.locator('aside');
 await sidebar.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
 const main=page.locator('#main-content');
 // overview: summary values, real LINE logo, no forms or document preview
 await expect(main.getByText('SQ-1111111111',{exact:true})).toBeVisible();
 await expect(main.getByRole('button',{name:'รายจ่ายประจำ',exact:true})).toContainText('฿12,000');
 await expect(main.getByRole('button',{name:'เป้ารายรับต่อเดือน',exact:true})).toContainText('฿25,000');
 await expect(main.getByRole('button',{name:'LINE',exact:true}).getByRole('img',{name:'LINE'})).toBeVisible();
 await expect(main.getByRole('button',{name:'LINE',exact:true})).toContainText('ยังไม่ได้เชื่อมต่อ');
 await expect(main.locator('input:not([type=file])')).toHaveCount(0);
 await expect(page.getByTestId('document-preview')).toHaveCount(0);
 await expect(main.getByText('แพ็กเกจ Pro')).toHaveCount(0);
 // เป้าหมาย was taken out on 2026-12-14 (owner), so its switch is gone too
 await expect(main.getByRole('switch',{name:'เป้าหมายการเงิน & การจัดสรร'})).toHaveCount(0);
 // income target in a compact sheet
 await main.getByRole('button',{name:'เป้ารายรับต่อเดือน',exact:true}).click();
 await page.getByRole('dialog').getByRole('textbox').fill('30000');
 await page.getByRole('dialog').getByRole('button',{name:'บันทึก',exact:true}).click();
 await expect(main.getByRole('button',{name:'เป้ารายรับต่อเดือน',exact:true})).toContainText('฿30,000');
 // theme sheet
 await main.getByRole('button',{name:'การแสดงผล',exact:true}).click();
 const dark=await page.locator('html').evaluate(el=>el.classList.contains('dark'));
 // the display sheet's choices since 2026-10-30: by the clock, always light, always dark
 await page.getByRole('dialog').getByRole('radio',{name:dark?/สว่างตลอด/:/มืดตลอด/}).click();
 await expect.poll(()=>page.locator('html').evaluate(el=>el.classList.contains('dark'))).toBe(!dark);
 await page.keyboard.press('Escape');
 // a detail page has a back link and no settings sidebar
 await main.getByRole('button',{name:'บัญชี & ความปลอดภัย',exact:true}).click();
 await expect(page.getByRole('heading',{name:'บัญชี & ความปลอดภัย'})).toBeVisible();
 await expect(main.getByText('แพ็กเกจ Pro')).toHaveCount(0);
 await main.getByRole('button',{name:'ตั้งค่า',exact:true}).click();
 // import asks before replacing data: on a computer the one import card takes the .json backup too (2026-10-23)
 await main.getByRole('button',{name:'สำรอง & นำเข้าข้อมูล',exact:true}).click();
 const before=saved.length;
 await page.getByTestId('settings-import-button').click();
 await page.getByTestId('import-wizard').locator('#import-sheet-file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({settings:{...snapshot.settings,monthlyRevenueGoal:99999}}))});
 await expect(page.getByText('นำเข้าข้อมูลจากไฟล์สำรอง')).toBeVisible();
 await page.waitForTimeout(1800);
 expect(saved.slice(before).some(c=>c.id==='settings'&&c.data.monthlyRevenueGoal===99999)).toBe(false);
 await page.getByRole('button',{name:'ยกเลิก',exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('a job can be paid in full while still in progress and keeps its payment date when delivered',async({page})=>{
 await page.clock.install({time:OCTOBER_DAY});
 const wip={id:'wip-job',name:'ถ่ายคลิปรีวิว',value:3000,received:0,pending:3000,client:'ร้านตัวอย่าง',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:15,note:'',payDate:null,isPosted:false,startDate:'2026-10-01'};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 const saved:any[]=[];
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot:{...snapshot,jobs:[wip]},versions:{...versions,cashflow_jobs:{'wip-job':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 await page.locator('aside').getByRole('button',{name:'งาน',exact:true}).click();
 await page.getByRole('tab',{name:/^กำลังทำ/}).click();
 const main=page.locator('#main-content');
 await main.getByRole('button',{name:'ตัวเลือกของงาน ถ่ายคลิปรีวิว'}).first().click();
 await page.getByRole('menuitem',{name:'รับเงินครบ'}).click();
 await page.locator('input[type=date]').last().fill('2026-10-02');
 // paid in full finishes the job unless the person says the work goes on (owner, 2026-12-01)
 await expect(page.getByRole('dialog').getByRole('radio',{name:'เสร็จแล้ว'})).toHaveAttribute('aria-checked','true');
 await page.getByRole('dialog').getByRole('radio',{name:'ยังทำอยู่'}).click();
 await page.getByRole('button',{name:'บันทึกรับเงิน'}).click();
 await expect.poll(()=>saved.some(c=>c.id==='wip-job'&&c.data.status==='done'&&c.data.pending===0&&c.data.payDate==='2026-10-02'&&c.data.isPosted===false)).toBe(true);
 await expect(page.getByRole('tab',{name:/^กำลังทำ/})).toContainText('1');
 // the stage is a switch, both ways, and the money is never touched (owner, 2026-12-01)
 const stage=main.getByRole('button',{name:/^สถานะของ ถ่ายคลิปรีวิว/}).first(),list=page.getByRole('dialog',{name:'เลือกสถานะ'});
 await expect(stage).toContainText('ใส่สถานะ');
 await stage.click();
 await list.getByRole('button',{name:'ส่งงานแล้ว',exact:true}).click();
 await expect.poll(()=>saved.some(c=>c.id==='wip-job'&&c.data.isPosted===true&&c.data.payDate==='2026-10-02')).toBe(true);
 await page.getByRole('tab',{name:/^ปิดงานแล้ว/}).click();
 await expect(stage).toContainText('รับเงินแล้ว');
 await stage.click();
 await list.getByRole('button',{name:'ยังไม่ได้ส่งงาน',exact:true}).click();
 await page.getByRole('tab',{name:/^กำลังทำ/}).click();
 await expect(stage).toContainText('ใส่สถานะ');
 await expect.poll(()=>saved.filter(c=>c.id==='wip-job').at(-1)?.data).toMatchObject({isPosted:false,status:'done',pending:0,payDate:'2026-10-02',paymentStatus:'paid'});
});

// Owner, 2026-12-01: receiving in full finishes the job by itself, and on a phone the stage pill is the switch.
test('phone: a paid job closes by itself and its stage pill switches it back and forth',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.install({time:OCTOBER_DAY});
 const wip={id:'wip-phone',name:'ถ่ายรูปหน้าร้าน',value:1000,received:0,pending:1000,client:'ปล่อยจอย',type:'Video Production',status:'pending',paymentStatus:'unpaid',creditTerm:0,note:'',postDate:'2026-10-20',payDate:null,isPosted:false,startDate:'2026-10-18'};
 const saved:any[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot:{...snapshot,jobs:[wip]},versions:{...versions,cashflow_jobs:{'wip-phone':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/jobs');
 const card=page.locator('[data-job-id="wip-phone"]');
 await expect(card.getByTestId('job-stage-pill')).toContainText('กำลังทำ');
 await card.getByRole('button',{name:'ตัวเลือกของงาน ถ่ายรูปหน้าร้าน'}).click();
 await page.getByRole('menuitem',{name:'รับเงินครบ'}).click();
 await page.getByRole('button',{name:'บันทึกรับเงิน'}).click();
 await expect.poll(()=>saved.filter(c=>c.id==='wip-phone').at(-1)?.data).toMatchObject({isPosted:true,status:'done',pending:0,postDate:'2026-10-20'});
 await expect(card.getByTestId('job-stage-pill')).toContainText('ปิดงานแล้ว');
 await card.getByRole('button',{name:'เปลี่ยนสถานะงานของงาน ถ่ายรูปหน้าร้าน'}).click();
 await expect(page.getByRole('button',{name:'เลิกทำ'})).toHaveCount(0); // never over the menu's choices
 await page.getByRole('menuitemradio',{name:'กำลังทำ'}).click();
 await expect(card.getByTestId('job-stage-pill')).toContainText('กำลังทำ');
 await expect(card.getByTestId('job-payment-pill')).toContainText('รับครบแล้ว');
 await expect(page.getByRole('menu')).toHaveCount(0);
});

test('calendar shows how much money the open month brings in, matching the timeline',async({page})=>{
 const now=new Date();const ym=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
 const paid={id:'paid',name:'งานรับแล้ว',value:5000,received:5000,pending:0,client:'ลูกค้า A',type:'Sponsored Post',status:'done',paymentStatus:'paid',creditTerm:0,note:'',postDate:`${ym}-01`,payDate:`${ym}-02`,isPosted:true};
 const waiting={id:'wait',name:'งานรอรับ',value:3000,received:0,pending:3000,client:'ลูกค้า B',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:0,note:'',postDate:`${ym}-28`,payDate:`${ym}-28`,isPosted:true};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,jobs:[paid,waiting]},versions:{...versions,cashflow_jobs:{paid:1,wait:1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 // A job due on the 28th is overdue from the 29th, and the app then shows its once-a-day overdue alert 1.5 s after
 // loading, over whatever the test is pressing. That alert is not what this test is about: today's check counts as done.
 await page.addInitScript(email=>{const d=new Date().toISOString().split('T')[0];sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`,'1');},user.email);
 await page.goto('/calendar?view=calendar');
 const card=page.getByRole('region',{name:'เงินเข้าเดือนนี้'});
 await expect(card).toContainText('฿8,000');
 await expect(card).toContainText('รับแล้ว');
 await expect(card).toContainText('฿5,000');
 await card.getByRole('button',{name:/ดูในไทม์ไลน์/}).click();
 await expect(page.getByRole('tab',{name:/ไทม์ไลน์/})).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#main-content')).toContainText('฿8,000');
});

test('marking work as done previews the expected payment date with the same calculation that is saved',async({page})=>{
 await page.clock.install({time:OCTOBER_DAY});
 const wip={id:'wip2',name:'ตัดต่อวิดีโอ',value:4000,received:0,pending:4000,client:'ลูกค้า C',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:30,note:'',payDate:null,isPosted:false,startDate:'2026-10-01'};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 const saved:any[]=[];
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){saved.push(...route.request().postDataJSON().changes);return route.fulfill({json:{ok:true}});}
  return route.fulfill({json:{snapshot:{...snapshot,jobs:[wip]},versions:{...versions,cashflow_jobs:{wip2:1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');await expect(page.locator('#dashboard-top')).toBeVisible();
 await page.locator('aside').getByRole('button',{name:'งาน',exact:true}).click();
 await page.getByRole('tab',{name:/^กำลังทำ/}).click();
 await page.locator('#main-content').getByRole('button',{name:/^สถานะของ ตัดต่อวิดีโอ/}).first().click();
 await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name:'ส่งงานแล้ว',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'บันทึกว่างานเสร็จแล้ว'});
 await expect(dialog.getByRole('radio',{name:'30 วัน'})).toHaveAttribute('aria-checked','true');
 await dialog.getByLabel('วันที่ส่งงาน / ให้บริการ').fill('2026-12-15');
 // 30 calendar days crosses the year
 await expect(dialog.getByTestId('expected-pay-date')).toHaveText(/14 ม\.ค\. 2570/);
 await dialog.getByRole('radio',{name:'ทันที'}).click();
 await expect(dialog.getByTestId('expected-pay-date')).toHaveText(/15 ธ\.ค\. 2569/);
 await expect(dialog).toContainText('ชำระทันที');
 // business days skip weekends and Thai holidays (31 Dec / 1 Jan)
 await dialog.getByRole('radio',{name:'45 วัน'}).click();
 await dialog.getByRole('checkbox').check();
 await expect(dialog.getByTestId('expected-pay-date')).toHaveCount(1);
 // Read the preview only once it counts business days (the line under it says so), not the 45 calendar days before.
 await expect(dialog).toContainText('Credit Term 45 วันทำการ');
 await expect(dialog.getByTestId('expected-pay-date')).not.toHaveText(/15 ธ\.ค\. 2569|29 ม\.ค\. 2570/);
 const preview=(await dialog.getByTestId('expected-pay-date').innerText()).trim();
 // a cleared date blocks saving with an inline message
 await dialog.getByLabel('วันที่ส่งงาน / ให้บริการ').fill('');
 await expect(dialog.getByText('กรุณาเลือกวันที่ส่งงาน / ให้บริการ')).toBeVisible();
 await expect(dialog.getByRole('button',{name:'บันทึกงานเสร็จแล้ว'})).toBeDisabled();
 await dialog.getByLabel('วันที่ส่งงาน / ให้บริการ').fill('2026-12-15');
 await expect(dialog.getByTestId('expected-pay-date')).toHaveText(preview);
 await dialog.getByRole('button',{name:'บันทึกงานเสร็จแล้ว'}).click();
 await expect(dialog).toHaveCount(0);
 await expect.poll(()=>saved.find(c=>c.id==='wip2'&&c.data.isPosted===true)?.data).toMatchObject({postDate:'2026-12-15',creditTerm:45,excludeHolidays:true});
 const stored=saved.find(c=>c.id==='wip2'&&c.data.isPosted===true).data.payDate;
 const [y,m,d]=stored.split('-').map(Number);
 const shown=new Date(y,m-1,d).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'numeric'});
 expect(preview).toBe(shown);
});

test('documents use the available preview width and remain fullscreen expandable',async({page})=>{
 const profile={name:'Test issuer',address:'Bangkok',phone:'',email:'a@example.com',taxId:'1234567890123'};
 const quote={id:'qt-r',documentType:'quotation',documentNo:'QT-2569-009',createdDate:'2026-09-17',issuer:profile,client:{name:'Client R',address:'',phone:'',email:'',taxId:''},items:[{id:'i1',description:'Design',quantity:1,price:6790}],vatRate:0,whtRate:0};
 await page.setViewportSize({width:1280,height:720});
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,invoices:[quote]},versions:{...versions,cashflow_invoices:{'qt-r':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/invoice?type=quotation');
 const view=page.getByTestId('document-view');
 await expect(view).toBeVisible();
 await expect(page.getByRole('button',{name:'ขยาย',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'ดูเอกสารทั้งหมด'})).toHaveCount(0); // no pocket to pull from
 const paper=view.getByTestId('document-preview');
 const v=(await view.boundingBox())!, p=(await paper.boundingBox())!;
 expect(p.y).toBeGreaterThanOrEqual(v.y-1); // the whole page is inside the view
 expect(p.width/v.width).toBeGreaterThan(.8); // use the pane instead of shrinking to its height
 expect(p.height/p.width).toBeCloseTo(297/210,1); // a real A4 shape, not cropped
 expect(p.height).toBeGreaterThan(v.height); // short windows scroll the readable page vertically
 expect(await view.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
 expect(await view.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 // full screen for reading
 await paper.click();
 const full=page.getByTestId('document-fullscreen');
 await expect(full).toBeVisible();
 expect((await full.getByTestId('document-preview').boundingBox())!.width).toBeGreaterThan(p.width*1.3);
 await page.keyboard.press('Escape');
 await expect(full).toHaveCount(0);
 await page.getByRole('button',{name:'ขยายเต็มจอ',exact:true}).click(); // the button sits above the paper, not on it
 await page.getByRole('button',{name:'ปิดเต็มจอ'}).click();
 await expect(full).toHaveCount(0);
});

test('document vault: files are listed, uploaded to a job, and a paid job with withholding tax asks for its 50 ทวิ',async({page})=>{
 await asAdmin(page);
 const wht={id:'wht-job',name:'TikTok Campaign',value:10000,whtRate:3,whtAmount:300,received:0,pending:9700,client:'Brand A',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:0,note:'',postDate:'2099-01-01',payDate:'2099-01-01',isPosted:true};
 let files:any[]=[{id:'f0000000-0000-4000-8000-000000000001',kind:'contract',jobId:null,jobName:null,client:null,fileName:'PO_BrandA.pdf',mimeType:'application/pdf',sizeBytes:4000,createdAt:'2026-10-01T00:00:00Z'}];
 const uploads:any[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,jobs:[wht]},versions:{...versions,cashflow_jobs:{'wht-job':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.route('**/api/vault',route=>route.fulfill({json:{files}}));
 await page.route('**/api/vault-upload',route=>{
  const meta=JSON.parse(decodeURIComponent(route.request().headers()['x-vault-meta']));uploads.push(meta);
  const file={id:`f0000000-0000-4000-8000-00000000010${uploads.length}`,kind:meta.kind,jobId:meta.jobId,jobName:meta.jobName,client:meta.client,fileName:meta.fileName,mimeType:'application/pdf',sizeBytes:route.request().postDataBuffer()!.length,createdAt:new Date().toISOString()};
  files=[file,...files];return route.fulfill({status:201,json:{file}});
 });
 await page.goto('/invoice?area=vault'); // an old link opens the vault's own page
 await expect(page.getByRole('heading',{name:'คลังเอกสาร',level:1})).toBeVisible();
 await expect(page.locator('aside').getByRole('button',{name:'คลังเอกสาร'})).toHaveAttribute('aria-current','page');
 await expect(page.getByText('PO_BrandA.pdf')).toBeVisible();
 // pay the job: the 50 ทวิ prompt follows and attaches straight to that job
 await page.locator('aside').getByRole('button',{name:'งาน',exact:true}).click();
 await page.getByRole('tab',{name:/^ทั้งหมด/}).click();
 await page.locator('#main-content').getByRole('button',{name:'ตัวเลือกของงาน TikTok Campaign'}).first().click();
 await page.getByRole('menuitem',{name:'รับเงินครบ'}).click();
 await page.getByRole('button',{name:'บันทึกรับเงิน'}).click();
 const prompt=page.getByRole('dialog',{name:'รับเงินเรียบร้อยแล้ว'});
 await expect(prompt).toContainText('฿300');
 await prompt.getByRole('button',{name:'แนบใบ 50 ทวิ'}).click();
 const dialog=page.getByRole('dialog',{name:'แนบใบ 50 ทวิ'});
 await expect(dialog).toContainText('TikTok Campaign');
 await page.getByTestId('vault-file-input').setInputFiles([{name:'50Tawi_BrandA.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 test')},{name:'too-big.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(10*1024*1024+1)}]);
 await expect(dialog.getByText('ไฟล์ใหญ่เกิน 10 MB')).toBeVisible(); // stopped before upload
 await dialog.getByRole('button',{name:'บันทึก',exact:true}).click();
 await expect(page.getByText('แนบเอกสารเรียบร้อยแล้ว')).toBeVisible();
 expect(uploads).toEqual([{kind:'wht50',jobId:'wht-job',jobName:'TikTok Campaign',client:'Brand A',fileName:'50Tawi_BrandA.pdf'}]);
 await page.getByRole('button',{name:'เสร็จสิ้น'}).click();
 await expect(page.locator('#main-content').getByRole('button',{name:/50 ทวิ/})).toBeVisible();
 // The tax page has no duplicate 50 ทวิ tab; document management keeps its own page.
 await page.locator('aside').getByRole('button',{name:'ภาษี',exact:true}).click();
 // The first visit opens the questions over the whole page (TaxGuide.tsx); closed, the menu can be pressed again.
 const questions=page.locator('.tgi-stage');
 await expect(questions).toBeVisible();
 await questions.getByRole('button',{name:'ปิด',exact:true}).click();
 await expect(questions).toHaveCount(0);
 await expect(page.getByRole('tab',{name:'50 ทวิ'})).toHaveCount(0);
 await page.locator('aside').getByRole('button',{name:'เอกสาร',exact:true}).click();
 await page.locator('aside').getByRole('button',{name:'ติดตามใบ 50 ทวิ'}).click();
 await expect(page.getByRole('heading',{name:'ติดตามใบ 50 ทวิ',level:1})).toBeVisible();
 await expect(page.getByText('ได้รับแล้ว 1 จาก 1 งานที่ต้องมีใบ 50 ทวิ')).toBeVisible();
 // An old tax-page link lands on the separate document-management page.
 await page.goto('/tax?view=wht50');
 await expect(page.getByRole('heading',{name:'ติดตามใบ 50 ทวิ',level:1})).toBeVisible();
 await expect(page.locator('aside').getByRole('button',{name:'ติดตามใบ 50 ทวิ'})).toHaveAttribute('aria-current','page');
});

test('document vault: files dropped on the page or the upload dialog are added without picking them',async({page})=>{
 await asAdmin(page);
 let files:any[]=[];
 const uploads:any[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot,versions,subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.route('**/api/vault',route=>route.fulfill({json:{files}}));
 await page.route('**/api/vault-upload',route=>{
  const meta=JSON.parse(decodeURIComponent(route.request().headers()['x-vault-meta']));uploads.push(meta);
  const file={id:`f0000000-0000-4000-8000-00000000020${uploads.length}`,kind:meta.kind,jobId:null,jobName:null,client:null,fileName:meta.fileName,mimeType:'application/pdf',sizeBytes:10,createdAt:new Date().toISOString()};
  files=[file,...files];return route.fulfill({status:201,json:{file}});
 });
 await page.goto('/vault');
 await expect(page.getByRole('heading',{name:'คลังเอกสาร',level:1})).toBeVisible();
 const drop=async(testId:string,type:string,names:string[])=>page.getByTestId(testId).evaluate((el,{type,names})=>{
  const dt=new DataTransfer();
  for(const name of names)dt.items.add(new File([name.endsWith('.pdf')?'%PDF-1.7 test':'jpeg'],name,{type:name.endsWith('.pdf')?'application/pdf':'image/jpeg'}));
  el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt}));
 },{type,names});
 await drop('vault-page','dragenter',['50Tawi_BrandA.pdf']);
 await expect(page.getByText('วางไฟล์เพื่อเพิ่มเข้าคลัง')).toBeVisible();
 await drop('vault-page','drop',['50Tawi_BrandA.pdf']);
 await expect(page.getByText('วางไฟล์เพื่อเพิ่มเข้าคลัง')).toBeHidden();
 const dialog=page.getByRole('dialog',{name:'แนบใบ 50 ทวิ'});
 await expect(dialog.getByText('50Tawi_BrandA.pdf')).toBeVisible();
 // more files dropped straight into the dialog join the list
 await drop('vault-drop-zone','dragenter',['scan.jpg']);
 await expect(dialog.getByText('วางไฟล์ที่นี่')).toBeVisible();
 await drop('vault-drop-zone','drop',['scan.jpg']);
 await expect(dialog.getByText('scan.jpg')).toBeVisible();
 await expect(dialog.getByText('50Tawi_BrandA.pdf')).toBeVisible();
 await dialog.getByRole('button',{name:'บันทึก',exact:true}).click();
 await expect(page.getByText('แนบเอกสารเรียบร้อยแล้ว')).toBeVisible();
 expect(uploads.map(u=>u.fileName).sort()).toEqual(['50Tawi_BrandA.pdf','scan.jpg']);
});

test('expense slips: attach a slip from the expense, then the vault ZIP sorts files into folders',async({page})=>{
 await asAdmin(page);
 const today=new Date();const date=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-01`;
 const expense={id:'exp-1',name:'ค่าเช่าสตูดิโอ',category:'Fixed',amount:3500,date};
 let files:any[]=[{id:'f0000000-0000-4000-8000-000000000301',kind:'wht50',jobId:'job-1',jobName:'โปรเจคครีมกันแดดสีจันทร์',client:'Brand A',fileName:'50Tawi.pdf',mimeType:'application/pdf',sizeBytes:10,createdAt:'2026-10-01T00:00:00Z'}];
 const uploads:any[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,expenses:[expense]},versions:{...versions,cashflow_expenses:{'exp-1':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.route('**/api/vault',route=>route.fulfill({json:{files}}));
 await page.route('**/api/vault-file*',route=>route.fulfill({body:Buffer.from('%PDF-1.7 x'),contentType:'application/pdf'}));
 await page.route('**/api/vault-upload',route=>{
  const meta=JSON.parse(decodeURIComponent(route.request().headers()['x-vault-meta']));uploads.push(meta);
  const file={id:'f0000000-0000-4000-8000-000000000302',kind:meta.kind,jobId:meta.jobId,jobName:meta.jobName,client:meta.client,fileName:meta.fileName,mimeType:'image/jpeg',sizeBytes:10,createdAt:new Date().toISOString()};
  files=[file,...files];return route.fulfill({status:201,json:{file}});
 });
 await page.goto('/');
 await page.locator('aside').getByRole('button',{name:'รายจ่าย',exact:true}).click();
 await page.locator('#main-content tr',{hasText:'ค่าเช่าสตูดิโอ'}).click();
 const detail=page.getByRole('dialog',{name:'ค่าเช่าสตูดิโอ'});
 await expect(detail.getByText('แนบสลิปโอนเงินหรือใบเสร็จ')).toBeVisible();
 await page.getByTestId('expense-slips').evaluate(el=>{
  const dt=new DataTransfer();dt.items.add(new File(['jpeg'],'slip-kbank.jpg',{type:'image/jpeg'}));
  el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
 });
 const dialog=page.getByRole('dialog',{name:'แนบสลิป / ใบเสร็จ'});
 await expect(dialog).toContainText('ค่าเช่าสตูดิโอ');
 await expect(dialog.getByText('slip-kbank.jpg')).toBeVisible();
 await dialog.getByRole('button',{name:'บันทึก',exact:true}).click();
 await expect(page.getByText('แนบเอกสารเรียบร้อยแล้ว')).toBeVisible();
 expect(uploads).toEqual([{kind:'expense',jobId:'exp-1',jobName:'ค่าเช่าสตูดิโอ',client:null,fileName:'slip-kbank.jpg'}]);
 await page.getByRole('button',{name:'เสร็จสิ้น'}).click();
 await expect(detail.getByText('สลิป / ใบเสร็จ (1)')).toBeVisible();
 await detail.getByRole('button',{name:'ปิด'}).click();
 await expect(page.locator('#main-content tr',{hasText:'ค่าเช่าสตูดิโอ'}).getByLabel('มีสลิป 1 ไฟล์')).toBeVisible();
 // the vault lists the slip under its own type, and the ZIP has a folder per job and รายจ่าย by month
 await page.locator('aside').getByRole('button',{name:'เอกสาร',exact:true}).click();
 await page.locator('aside').getByRole('button',{name:'คลังเอกสาร'}).click();
 await expect(page.getByRole('tab',{name:/สลิปรายจ่าย/})).toContainText('1');
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/ดาวน์โหลดไฟล์ที่แสดง/}).click()]);
 const zip=(await import('node:fs')).readFileSync((await download.path())!).toString('utf8');
 expect(zip).toContain('โปรเจคครีมกันแดดสีจันทร์/50Tawi.pdf');
 expect(zip).toMatch(new RegExp(`รายจ่าย/${today.getFullYear()+543}-${String(today.getMonth()+1).padStart(2,'0')} [^/]+/ค่าเช่าสตูดิโอ - slip-kbank.jpg`));
});

test('expense slip menu stays clickable above the detail drawer and deletes only that slip',async({page})=>{
 await asAdmin(page);
 const today=new Date();const date=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-01`;
 const expense={id:'exp-delete-slip',name:'ค่าใช้จ่ายเดิม',category:'Other',amount:12000,date};
 const removed='f0000000-0000-4000-8000-000000000401';
 let files:any[]=[
  {id:removed,kind:'expense',jobId:expense.id,jobName:expense.name,client:null,fileName:'slip-remove.jpg',mimeType:'image/jpeg',sizeBytes:223000,createdAt:'2026-10-06T00:00:00Z'},
  {id:'f0000000-0000-4000-8000-000000000402',kind:'expense',jobId:expense.id,jobName:expense.name,client:null,fileName:'slip-keep.pdf',mimeType:'application/pdf',sizeBytes:10000,createdAt:'2026-10-05T00:00:00Z'},
 ];
 const deleted:string[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,expenses:[expense]},versions:{...versions,cashflow_expenses:{[expense.id]:1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.route('**/api/vault',route=>{
  if(route.request().method()==='POST'){
   const body=route.request().postDataJSON();
   expect(body).toEqual({action:'delete',id:removed});
   deleted.push(body.id);files=files.filter(file=>file.id!==body.id);
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{files}});
 });
 await page.route('**/api/vault-file*',route=>route.fulfill({body:Buffer.from('file'),contentType:'application/octet-stream'}));
 await page.goto('/');
 await page.locator('aside').getByRole('button',{name:'รายจ่าย',exact:true}).click();
 await page.locator('#main-content tr',{hasText:expense.name}).click();
 const detail=page.getByRole('dialog',{name:expense.name});
 await expect(detail.getByText('สลิป / ใบเสร็จ (2)')).toBeVisible();
 await detail.getByRole('button',{name:'ตัวเลือกของ slip-remove.jpg'}).click();
 const deleteItem=page.getByRole('menuitem',{name:'ลบไฟล์'});
 await expect(deleteItem).toBeVisible();
 await deleteItem.click(); // a normal click catches a menu rendered underneath the drawer
 const confirm=page.getByRole('dialog',{name:'ลบไฟล์นี้?'});
 await expect(confirm).toContainText('slip-remove.jpg');
 await confirm.getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect.poll(()=>deleted).toEqual([removed]);
 await expect(detail.getByText('slip-remove.jpg')).toHaveCount(0);
 await expect(detail.getByText('slip-keep.pdf')).toBeVisible();
 await expect(detail.getByText('สลิป / ใบเสร็จ (1)')).toBeVisible();
});

test('a job pressed on the timeline opens its page over it, and its edit button opens the edit form',async({page})=>{
 const now=new Date();const ym=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
 const job={id:'knife',name:'มีดโกนหนวด',value:2000,whtRate:3,whtAmount:60,received:0,pending:1940,client:'Brand A',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:30,note:'',postDate:`${ym}-01`,payDate:`${ym}-28`,isPosted:true};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,jobs:[job]},versions:{...versions,cashflow_jobs:{knife:1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 // A job due on the 28th is overdue from the 29th, and the app then shows its once-a-day overdue alert 1.5 s after
 // loading, over whatever the test is pressing. That alert is not what this test is about: today's check counts as done.
 await page.addInitScript(email=>{const d=new Date().toISOString().split('T')[0];sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`,'1');},user.email);
 await page.goto('/calendar?view=timeline');
 await page.locator('#main-content').getByRole('button',{name:/มีดโกนหนวด/}).click();
 const sheet=page.getByRole('dialog',{name:'มีดโกนหนวด'});
 await expect(sheet).toBeVisible();
 await expect(sheet.getByRole('textbox',{name:'มูลค่างาน'})).toHaveValue('2,000');
 await expect(sheet).toContainText('รับแล้ว ฿0 จาก ฿1,940');
 await expect(sheet.getByRole('button',{name:'หัก ณ ที่จ่าย: 3%'})).toBeVisible();
 await expect(sheet).toContainText('ครบกำหนดรับเงิน');
 await expect(page).toHaveURL(/view=timeline/); // still on the timeline
 await page.keyboard.press('Escape');
 await expect(sheet).toBeHidden();
 await page.locator('#main-content').getByRole('button',{name:/มีดโกนหนวด/}).click();
 await sheet.getByRole('button',{name:'แก้ไขงาน'}).click();
 await expect(page.locator('input[value="มีดโกนหนวด"]').first()).toBeVisible(); // the job's edit form
});

test('opening a job from the timeline lands on it in Jobs with an orange frame, even outside the month filter',async({page})=>{
 const d=new Date();d.setMonth(d.getMonth()+3);const ym=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
 const target={id:'later',name:'งานเดือนหน้าๆ',value:5000,received:0,pending:5000,client:'Brand Z',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:0,note:'',postDate:`${ym}-10`,payDate:`${ym}-10`,isPosted:true};
 const others=Array.from({length:14},(_,i)=>({...target,id:`o${i}`,name:`งานอื่น ${i}`,postDate:`${ym}-0${(i%9)+1}`,payDate:`${ym}-0${(i%9)+1}`}));
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,jobs:[...others,target]},versions:{...versions,cashflow_jobs:Object.fromEntries([...others,target].map(j=>[j.id,1]))},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto(`/calendar?view=timeline`);
 await page.getByRole('button',{name:'เดือนถัดไป'}).click();await page.getByRole('button',{name:'เดือนถัดไป'}).click();await page.getByRole('button',{name:'เดือนถัดไป'}).click();
 await page.locator('#main-content').getByRole('button',{name:/งานเดือนหน้าๆ/}).click();
 await page.getByRole('dialog',{name:'งานเดือนหน้าๆ'}).getByRole('button',{name:/ดูในหน้างาน/}).click();
 const row=page.locator('[data-job-id="later"]:visible');
 await expect(row).toHaveClass(/job-spotlight/);
 await expect(row).toBeInViewport();
});

test('a job clicked in the calendar day list opens its page; ดูในหน้างาน scrolls to and frames it on the Jobs page',async({page})=>{
 const t=new Date();const today=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
 const target={id:'durian',name:'Durian Charlene',value:4000,received:0,pending:4000,client:'Brand D',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:21,note:'',postDate:today,payDate:today,isPosted:true};
 const others=Array.from({length:14},(_,i)=>({...target,id:`c${i}`,name:`งานอื่น ${i}`,payDate:today,postDate:today}));
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,jobs:[target,...others]},versions:{...versions,cashflow_jobs:Object.fromEntries([target,...others].map(j=>[j.id,1]))},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/calendar?view=calendar');
 await page.locator('#main-content').getByRole('button',{name:/ครบกำหนดชำระ.*Durian Charlene/}).last().click();
 await page.getByTestId('calendar-job-peek').getByRole('button',{name:'ดูในหน้างาน'}).click();
 const row=page.locator('[data-job-id="durian"]:visible');
 await expect(row).toHaveClass(/job-spotlight/);
 await expect(row).toBeInViewport();
});

test('jobs with withholding tax list their price, with what arrives after the deduction underneath',async({page})=>{
 const t=new Date();const today=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
 const job={id:'sak',name:'ผลิตภัณฑ์ Sak A',value:2500,whtRate:3,whtAmount:75,received:0,pending:2425,client:'jammie',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:0,note:'',postDate:today,payDate:today,isPosted:true};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='POST'?route.fulfill({json:{ok:true}}):route.fulfill({json:{snapshot:{...snapshot,jobs:[job]},versions:{...versions,cashflow_jobs:{sak:1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/jobs');
 const row=page.locator('[data-job-id="sak"]:visible');
 await expect(row).toContainText('฿2,500');
 await expect(row).toContainText('หัก 3% รับ ฿2,425');
});

test('a document with withholding tax highlights the net amount to transfer, and has no empty note section',async({page})=>{
 const profile={name:'Test issuer',address:'Bangkok',phone:'',email:'a@example.com',taxId:'1234567890123'};
 const inv={id:'inv-w',documentType:'invoice',documentNo:'INV-2569-002',createdDate:'2026-10-08',dueDate:'2026-10-16',issuer:profile,client:{name:'IzaBelle',address:'',phone:'',email:'',taxId:''},items:[{id:'i1',description:'DNA Protein',quantity:1,price:5500}],vatRate:0,whtRate:3,note:''};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,invoices:[inv]},versions:{...versions,cashflow_invoices:{'inv-w':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/invoice?type=invoice');
 const doc=page.getByTestId('document-view').getByTestId('document-preview');
 await expect(doc.locator('.da4-totalbox')).toContainText('ยอดชำระสุทธิ');
 await expect(doc.locator('.da4-totalbox')).toContainText('5,335.00');
 await expect(doc.locator('.da4-pre')).toContainText('5,500.00');
 await expect(doc.locator('.da4-pre')).toContainText('หัก ณ ที่จ่าย 3%');
 await expect(doc.locator('.da4-pre')).toContainText('165.00');
 await expect(doc.getByText('หมายเหตุ')).toHaveCount(0);
});

test('กำไรสุทธิ opens the monthly statement without the current-cash setup',async({page})=>{
 await asAdmin(page);
 const t=new Date();const ym=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}`;const today=`${ym}-${String(t.getDate()).padStart(2,'0')}`;
 const job={id:'paid',name:'งานรับแล้ว',value:10180,received:10180,pending:0,client:'A',type:'Sponsored Post',status:'done',paymentStatus:'paid',creditTerm:0,note:'',postDate:today,payDate:today,isPosted:true};
 const waiting={id:'wait',name:'งานรอรับ',value:4000,received:0,pending:4000,client:'B',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:0,note:'',postDate:today,payDate:today,isPosted:true};
 const expenses=[{id:'e1',name:'ค่าใช้จ่ายเดิม',category:'Other',amount:12000,date:today},{id:'e2',name:'ตัดต่อ อาร์ต 2 คลิป',category:'Other',amount:600,date:today},{id:'e3',name:'Claude AI',category:'Other',amount:730,date:today}];
 const goal={id:'g1',name:'ซื้อคอม',type:'buy',target:30000,current:3000,deadline:'2027-12-31',emoji:'',bg:'#FFF',acc:'#E65F2B',history:[{id:'h1',type:'deposit',amount:3000,date:today,reason:'ออม',deductedFromCash:true}]};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST') return route.fulfill({json:{ok:true}});
  return route.fulfill({json:{snapshot:{...snapshot,jobs:[job,waiting],expenses,goals:[goal],settings:{...snapshot.settings,monthlyExpense:12000,fixedExpenseItems:[{id:'old-cost',name:'ค่าใช้จ่ายเดิม',amount:12000}]}},versions:{...versions,cashflow_jobs:{paid:1,wait:1},cashflow_expenses:{e1:1,e2:1,e3:1},cashflow_goals:{g1:1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.goto('/');
 await expect(page.locator('#main-content').getByRole('button',{name:'เพิ่มงาน',exact:true})).toHaveCount(0);
 await expect(page.getByRole('region',{name:'เงินที่มีตอนนี้'})).toHaveCount(0); // no extra card on the dashboard
 const profitCard=page.locator('#main-content').getByRole('button',{name:/กำไรสุทธิ/}).first();
 await expect(profitCard).not.toContainText('เงินที่เหลือ');
 await expect(profitCard).not.toContainText('6,150');
 await expect(page.getByTestId('profit-primary-row')).toContainText('3,150');
 await profitCard.click();
 const modal=page.getByRole('dialog',{name:'รายละเอียดการเงินเดือนนี้'});
 const summary=modal.getByRole('region',{name:'สรุปเดือนนี้'});
 await expect(summary).toContainText('รับเงินจริงแล้ว (1 รายการ)');
 await expect(summary).toContainText('+฿10,180');
 await expect(summary.getByText('รายจ่ายประจำ').locator('..')).toContainText('−฿12,000');
 await expect(summary.getByText('รายจ่ายทั่วไป (2 รายการ)').locator('..')).toContainText('−฿1,330');
 await expect(summary).toContainText('กำไรสุทธิเดือนนี้');
 await expect(summary).toContainText('−฿3,150');
 // เป้าหมาย was taken out on 2026-12-14: money already moved into a goal still counts, under a plain name.
 await expect(summary).toContainText('เงินที่จัดสรรไว้−฿3,000');
 // "ยอดเงินปัจจุบัน" never shows a minus: received 10,180 − paid 13,330 − saved 3,000 is below zero, so it is ฿0,
 // and the shortfall of the whole month is said in a sentence underneath.
 await expect(page.getByTestId('left-this-month')).toContainText('ยอดเงินปัจจุบัน');
 await expect(page.getByTestId('left-this-month-amount')).toHaveText('฿0');
 await expect(page.getByTestId('over-this-month')).toContainText('มากกว่าเงินที่รับจริง ฿6,150');
 await expect(page.getByTestId('unpaid-fixed')).toHaveCount(0); // the monthly cost is recorded as paid
 await expect(modal.getByRole('region',{name:'เงินจริงที่มีอยู่ตอนนี้'})).toHaveCount(0);
 await expect(modal.getByRole('button',{name:'ตั้งยอดเริ่มต้น'})).toHaveCount(0);
 await expect(modal.getByRole('region',{name:'รายละเอียดรายจ่ายเดือนนี้'})).toHaveCount(0);
 await expect(modal.getByRole('button',{name:/ดูทั้งหมด/})).toHaveCount(0);
});

// The landing since 2026-10-29 is the clean liquid-glass page (features/marketing/v5); the earlier pages are kept in the
// repository but no longer shown, so these check the page people see now. Its parts as of 2026-12-08 (the owner took out the
// chat, reminder, spending and profit parts and the start-free block; the stage, the sign-off link and every feature by topic
// came in):
// ตารางงาน, the month on one page and the latest features came in on 2026-12-22, and the calendar part went into ตารางงาน.
// How it is better and why connect LINE came in on 2026-12-23, and a computer's first screen shows the board in a computer window.
const LANDING_HEADINGS=['หนึ่งวันของฟรีแลนซ์','รับงานผ่านแชต','แจ้งเลขาเพียง','งานแสดงบนบอร์ดทันที','ลูกค้าขอแก้ไขเพิ่ม','ถึงกำหนดส่งงาน','ติดตามยอดค้างรับ','ได้รับชำระเรียบร้อย','ถึงกำหนดยื่นภาษี','กระดานคัมบังสำเร็จรูป','ในแบบของคุณ','ใบเสนอราคาถึงใบเสร็จ','ต่างจากจดเองอย่างไร','บันทึกงานผ่าน LINE','แค่รับงานก็เหนื่อยพอแล้ว','วันละไม่ถึง','คำถามที่พบบ่อย'];
test('landing: the hero says what the app does and opens LINE at once; the page reads no account data',async({page})=>{
 const api:string[]=[];
 page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/'))api.push(`${r.method()} ${u.pathname}`);});
 await page.route('**/api/auth',route=>route.fulfill({json:{session:null}}));
 await page.goto('/');
 const h1=page.getByRole('heading',{level:1});
 await expect(h1).toHaveText('ผู้ช่วยจัดการงานของฟรีแลนซ์'); // the headline since 2026-12-22, two short lines since 12-23
 // the start button adds เลขากระรอก in LINE (2026-12-08), in a new tab
 const start=page.locator('#top').getByRole('link',{name:/เพิ่มเพื่อนใน LINE/});
 await expect(start).toBeInViewport(); // no intro to sit through
 await expect(start).toHaveAttribute('href',/^https:\/\/line\.me\//);
 await expect(start).toHaveAttribute('target','_blank');
 await expect(page.getByRole('dialog')).toHaveCount(0);
 for(const name of LANDING_HEADINGS)await expect(page.getByRole('heading',{name:new RegExp(name)})).toBeVisible();
 // every picture is described, or marked as decoration
 expect(await page.locator('main img:not([alt])').count()).toBe(0);
 // Free, Plus and Pro (since 2026-11-16) at the prices the app sells today; the payment fee is shown before paying
 const pricing=page.locator('#pricing');
 await expect(pricing).toContainText(formatBaht(proPriceParts('month').price));
 await expect(pricing).toContainText(formatBaht(plusPriceParts('month').price));
 await expect(pricing).toContainText('ราคายังไม่รวมค่าธรรมเนียมชำระเงิน');
 await expect(pricing).not.toContainText('฿149');
 expect(api.filter(a=>a!=='GET /api/auth'&&a!=='GET /api/public-stats'&&a!=='GET /api/popup-banners')).toEqual([]); // the page reads no account data and writes nothing (the signup total is only a number; the owner's banners are public)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('.cl-bar').getByRole('link',{name:'เข้าสู่ระบบ'}).click();
 await expect(page).toHaveURL(/\/login$/);
 await expect(page.getByTestId('auth-method-chooser')).toBeVisible();
});

test('landing without motion: every section, its pictures and the questions are on the page',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route('**/api/auth',route=>route.fulfill({json:{session:null}}));
 await page.goto('/');
 for(const name of [...LANDING_HEADINGS,'ตั้งแต่วันนี้'])await expect(page.getByRole('heading',{name:new RegExp(name)})).toBeVisible();
 // each example described as a picture
 for(const name of [/หน้าตารางงานแบบบอร์ดของแอปบนคอม/,/^ตัวอย่างบอร์ดที่แต่งแล้ว/])await expect(page.getByRole('img',{name})).toBeVisible();
 await expect(page.getByText('เริ่มใช้งานฟรีได้หรือไม่?')).toBeVisible();
 expect(await page.locator('main img').count()).toBeGreaterThan(5);
 await expect(page.locator('#top').getByRole('link',{name:/เพิ่มเพื่อนใน LINE/})).toBeVisible();
});

test('landing on a phone: the page stays inside the screen from top to bottom',async({page})=>{
 await page.route('**/api/auth',route=>route.fulfill({json:{session:null}}));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await expect(page.getByRole('heading',{level:1})).toBeInViewport();
 await expect(page.locator('#top').getByRole('link',{name:/เพิ่มเพื่อนใน LINE/})).toBeInViewport();
 const total=await page.evaluate(()=>document.documentElement.scrollHeight);
 for(let y=0;y<total;y+=Math.round(total/14)){
  await page.evaluate(top=>window.scrollTo(0,top),y);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('mobile shell: top bar, bottom bar with the squirrel add button, tools screen, instant theme switch',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='GET'?route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}):route.fulfill({json:{ok:true}}));
 await page.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem('cashflow_dark_mode','false');sessionStorage.setItem('seeded','1');}});
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 const nav=page.getByRole('navigation',{name:'เมนูหลัก'});
 await expect(nav.getByRole('button')).toHaveCount(5);
 await expect(nav.getByRole('button',{name:'หน้าแรก',exact:true})).toHaveAttribute('aria-current','page');
 await expect(page.getByRole('button',{name:'เปิดเมนู'})).toHaveCount(0); // the old hamburger drawer is gone on phones
 // tabs
 await nav.getByRole('button',{name:'งาน',exact:true}).click();
 await expect(page.getByRole('heading',{name:'งานของฉัน'})).toBeVisible();
 // the fourth slot is the calendar (owner, 2026-10-20); เงินรอรับ opens from the overview's card and the menu
 await nav.getByRole('button',{name:'ปฏิทิน',exact:true}).click();
 await expect(nav.getByRole('button',{name:'ปฏิทิน',exact:true})).toHaveAttribute('aria-current','page');
 await expect(nav.getByRole('button',{name:'รอรับ',exact:true})).toHaveCount(0);
 // the menu (2026-10-23 design): the page title เมนู, a search, and only the tools this account can open; one group
 // open at a time, and every tool goes to its real page
 // เมนู left the bar (owner, 2026-12-06): หน้าแรก's ทั้งหมด tile opens it
 await expect(nav.getByRole('button',{name:'เมนู',exact:true})).toHaveCount(0);
 await nav.getByRole('button',{name:'หน้าแรก',exact:true}).click();
 await page.getByRole('button',{name:'ทั้งหมด',exact:true}).click();
 const tools=page.getByRole('region',{name:'เครื่องมือทั้งหมด'});
 await expect(tools.getByRole('heading',{name:'เมนู',exact:true})).toBeVisible();
 await tools.getByText('LINE และเลขากระรอก',{exact:true}).click();
 await tools.getByText('บัญชีและการตั้งค่า').click();
 await expect(tools.locator('details[open]')).toHaveCount(1);
 // ใบ 50 ทวิ opened to every account on 2026-10-31; goals are still not open (shared/featureAvailability.ts)
 await tools.getByPlaceholder(/ค้นหา เช่น/).fill('50 ทวิ');
 await expect(tools.getByRole('button',{name:/ติดตามใบ 50 ทวิ/}).first()).toBeVisible();
 await tools.getByPlaceholder(/ค้นหา เช่น/).fill('เป้าหมายออม');
 await expect(tools.getByText(/ไม่พบเครื่องมือ/)).toBeVisible();
 await tools.getByPlaceholder(/ค้นหา เช่น/).fill('เอกสาร');
 await tools.getByRole('button',{name:/^เอกสาร/}).first().click();
 await expect(page.getByRole('heading',{name:'เอกสาร',exact:true})).toBeVisible();
 await expect(nav.getByRole('button',{name:'หน้าแรก',exact:true})).toHaveAttribute('aria-current','page'); // pages from the menu sit under หน้าแรก
 // on เอกสาร the centre button issues a document (owner, 2026-11-03); on every other page it adds a job
 await expect(nav.getByRole('button',{name:'ออกเอกสาร',exact:true})).toBeVisible();
 await expect(nav.getByRole('button',{name:'เพิ่มงาน',exact:true})).toHaveCount(0);
 await nav.getByRole('button',{name:'งาน',exact:true}).click();
 // the centre button opens the add-job form at once, and the job value formats itself
 await nav.getByRole('button',{name:'เพิ่มงาน',exact:true}).click();
 const value=page.locator('#job-form-value-input');
 await expect(value).toBeVisible();
 await expect(page.getByRole('menu')).toHaveCount(0); // no action chooser in between
 await value.click();await page.keyboard.type('12500.509');
 await expect(value).toHaveValue('12,500.50'); // commas while typing, satang at most, nothing but digits
 await value.fill('');await page.keyboard.type('-1a000');
 await expect(value).toHaveValue('1,000');
 await page.keyboard.press('Escape');
 // light / dark flips straight away, no dialog
 await nav.getByRole('button',{name:'หน้าแรก',exact:true}).click();
 const html=page.locator('html');
 const startedDark=await html.evaluate(el=>el.classList.contains('dark')); // the app follows the time of day until told otherwise
 const toggle=(toDark:boolean)=>page.getByRole('button',{name:toDark?'เปลี่ยนเป็นโหมดมืด':'เปลี่ยนเป็นโหมดสว่าง'});
 await toggle(!startedDark).click();
 await expect(html).toHaveClass(startedDark?/^(?!.*\bdark\b)/:/dark/);
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await toggle(startedDark).click();
 await expect(html).toHaveClass(startedDark?/dark/:/^(?!.*\bdark\b)/);
 // every phone width stays inside the screen
 for(const width of [320,360,375,390,414,430]){
  await page.setViewportSize({width,height:780});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`no sideways scroll at ${width}px`).toBe(true);
  await expect(nav.getByRole('button',{name:'เพิ่มงาน',exact:true})).toBeInViewport();
 }
 expect(errors).toEqual([]);
});

test('desktop keeps its own layout: no mobile bars at 1365px',async({page})=>{
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.goto('/');
 await expect(page.locator('aside.app-sidebar')).toBeVisible();
 await expect(page.getByRole('navigation',{name:'เมนูหลัก'})).toHaveCount(0);
 await expect(page.locator('.ksm-header')).toHaveCount(0);
});

test('mobile overview and add-job sheet follow the design and stay wired to the real handlers',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const saved:string[]=[];
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>{if(route.request().method()==='GET')return route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}});saved.push(route.request().postData()||'');return route.fulfill({json:{ok:true,versions}});});
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 const nav=page.getByRole('navigation',{name:'เมนูหลัก'});
 // the figures live on การเงิน (owner, 2026-12-06); หน้าแรก has banners and the menu grid
 await nav.getByRole('button',{name:'การเงิน',exact:true}).click();
 await expect(nav.getByRole('button',{name:'การเงิน',exact:true})).toHaveAttribute('aria-current','page');
 const summary=page.getByRole('region',{name:'สรุปเงินของเดือน'});
 // the Bold-header layout: net profit leads; received, all expenses and work value in three columns under it
 await expect(summary.locator('.ksm-hero')).toContainText('กำไรสุทธิ');
 // the top bar joins the header: logo and a greeting, on the overview only
 await expect(page.locator('.ksm-header.is-hero')).toContainText('สวัสดี');
 await expect(page.locator('.ksm-header.is-hero .ksm-wordmark')).toBeVisible();
 // the eye hides every figure on the card and brings them back
 const work=await summary.locator('[data-metric="work"]').innerText();
 await summary.getByRole('button',{name:'ซ่อนยอดเงิน'}).click();
 await expect(summary.locator('[data-metric]').filter({hasText:/\d/})).toHaveCount(0);
 await summary.getByRole('button',{name:'แสดงยอดเงิน'}).click();
 await expect(summary.locator('[data-metric="work"]')).toHaveText(work);
 await expect(summary.locator('.ksm-hero-metrics > button')).toHaveCount(3);
 await expect(summary.getByText('รับเงินจริง',{exact:true})).toBeVisible();
 await expect(summary.getByText('รายจ่ายรวม',{exact:true})).toBeVisible();
 await expect(summary.getByText(/^มูลค่างาน/)).toBeVisible();
 await expect(summary.getByText('ยอดเงินปัจจุบัน')).toHaveCount(0); // it closes the statement net profit opens
 await expect(page.getByRole('heading',{name:'รายการล่าสุด'})).toBeVisible();
 await expect(page.getByRole('region',{name:'ทางลัดทำรายการ'})).toHaveCount(0); // the record buttons moved to หน้าแรก
 // the month pill opens the month chooser, which drives the same month state as before
 const month=page.getByRole('button',{name:/ช่วงเวลาที่แสดง/});
 const shown=await month.innerText();
 await month.click();
 const chooser=page.getByRole('dialog',{name:'เลือกเดือน'});
 await chooser.getByRole('button',{name:'ปีถัดไป'}).click();
 await chooser.getByRole('button',{name:/^มกราคม/}).click();
 await expect(month).not.toHaveText(shown);
 await month.click();
 await chooser.getByRole('button',{name:'กลับมาเดือนนี้'}).click();
 await expect(month).toHaveText(shown);
 // หน้าแรก: the two record buttons, and ทั้งหมด opens every tool
 await nav.getByRole('button',{name:'หน้าแรก',exact:true}).click();
 await expect(page.getByRole('region',{name:'ทางลัดทำรายการ'}).getByRole('button')).toHaveCount(2);
 await page.getByRole('button',{name:'ทั้งหมด',exact:true}).click();
 await expect(page.getByRole('region',{name:'เครื่องมือทั้งหมด'})).toBeVisible();
 // เงินรอรับ moved from หน้าแรก's menu to การเงิน's row of buttons (owner, 2026-12-15)
 await nav.getByRole('button',{name:'การเงิน',exact:true}).click();
 await page.getByRole('navigation',{name:'เมนูการเงิน'}).getByRole('button',{name:/^เงินรอรับ/}).click();
 await expect(page.getByRole('heading',{name:'เงินรอรับ',exact:true})).toBeVisible();
 // every page has the overview's terracotta bar now (owner, 2026-10-20), with the wordmark in it
 await expect(page.locator('.ksm-header .ksm-wordmark')).toBeVisible();
 // add job: three fields first, the rest behind one disclosure with three tabs
 await nav.getByRole('button',{name:'เพิ่มงาน',exact:true}).click();
 const sheet=page.getByRole('dialog',{name:'เพิ่มงาน'});
 await expect(sheet.getByLabel(/^ชื่องาน/)).toBeVisible();
 await expect(sheet.getByLabel(/^ลูกค้า/)).toBeVisible();
 await expect(sheet.getByText('การรับเงิน',{exact:true})).toBeHidden();
 await expect(sheet.getByText('สถานะงาน: กำลังทำ · การรับเงิน: ยังไม่จ่าย')).toBeVisible(); // the statuses are readable before opening
 await sheet.getByText('สถานะและรายละเอียดเพิ่มเติม').click();
 await expect(sheet.getByRole('tab')).toHaveCount(3);
 await expect(sheet.getByRole('tab').nth(0)).toHaveText('สถานะงาน');
 // Owner, 2026-11-28: จะส่งงานวันไหน and วันที่เริ่มงาน ran past the right edge on iPhone. Every date field stays on screen.
 const dateEdges=await sheet.locator('input[type=date]').evaluateAll(els=>els.filter(e=>e.getBoundingClientRect().width>0).map(e=>{const b=e.getBoundingClientRect();return {left:b.left,right:b.right,width:innerWidth};}));
 expect(dateEdges.length).toBeGreaterThan(0);
 for(const edge of dateEdges){expect(edge.left).toBeGreaterThanOrEqual(0);expect(edge.right).toBeLessThanOrEqual(edge.width);}
 await sheet.getByRole('tab',{name:'สถานะรับเงิน'}).click();
 await sheet.getByRole('radio',{name:'รับบางส่วน'}).click();
 await sheet.getByRole('tab',{name:'ข้อมูลเพิ่มเติม'}).click();
 await expect(sheet.getByText('หัก ณ ที่จ่าย',{exact:true})).toBeVisible();
 // a failed check opens the place the problem is in
 await sheet.getByRole('button',{name:'เพิ่มงาน',exact:true}).click();
 await expect(sheet.getByText('กรุณาระบุชื่องาน')).toBeVisible();
 await expect(sheet.getByLabel(/^ชื่องาน/)).toBeFocused(); // the form moves to the first problem by itself
 await sheet.getByLabel(/^ชื่องาน/).fill('งานทดสอบมือถือ');
 await sheet.locator('#job-form-value-input').pressSequentially('12500.5');
 await sheet.getByRole('button',{name:'เพิ่มงาน',exact:true}).click();
 await expect(sheet.getByRole('tab',{name:'สถานะรับเงิน'})).toHaveAttribute('aria-selected','true');
 await expect(sheet.getByText('กรุณาระบุยอดที่รับแล้ว')).toBeVisible();
 await expect(sheet.locator('#job-form-received-input')).toBeFocused();
 await sheet.getByRole('radio',{name:'ยังไม่จ่าย'}).click();
 await sheet.getByRole('button',{name:'เพิ่มงาน',exact:true}).click();
 await expect(sheet).toBeHidden();
 await expect(page.getByText('งานทดสอบมือถือ').filter({visible:true}).first()).toBeVisible();
 // what is stored is a plain number, not the text with commas
 await expect.poll(()=>saved.some(body=>body.includes('งานทดสอบมือถือ')&&/"value":12500\.5[,}]/.test(body))).toBe(true);
 expect(errors).toEqual([]);
});

test('tablets keep the layout they had: drawer and floating menu, no mobile design (iPad portrait 768 and iPad mini 744)',async({page})=>{
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot,versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}));
 for(const width of [744,768,1023]){
  await page.setViewportSize({width,height:1024});
  await page.goto('/');
  await expect(page.getByRole('navigation',{name:'เมนูหลัก'})).toHaveCount(0);
  await expect(page.locator('.ksm-header')).toHaveCount(0);
  await expect(page.locator('.ksm-home')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'ภาพรวม'})).toBeVisible();
  await expect(page.getByRole('button',{name:'เปิดเมนูโปรไฟล์'})).toBeVisible();
 }
 // the drawer still opens from the floating menu button and still leads to every page
 await page.locator('button[title]').filter({has:page.locator('svg.lucide-menu')}).first().click();
 await page.getByRole('button',{name:/^งาน/}).first().dispatchEvent('click'); // the drawer slides in on a spring; no need to wait for it to settle
 await expect(page.getByRole('heading',{name:'งาน',exact:true})).toBeVisible();
 await expect(page.locator('.ksm-jobcard')).toHaveCount(0);
});

test('mobile jobs and receivables follow the design; every job action is still reachable',async({page})=>{
 // Mid-month: the late job (3 days back) and the one due today stay in this month whatever day the suite runs.
 await page.clock.install({time:MID_MONTH});
 await asAdmin(page);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
  // sample jobs: one late, one due later this month, one still in progress, one closed (example clients only)
 const day=(offset:number)=>{const d=new Date(MID_MONTH);d.setDate(d.getDate()+offset);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
 const job=(id:string,name:string,extra:Record<string,unknown>)=>({id,name,client:'ลูกค้าตัวอย่าง',type:'Sponsored Post',creditTerm:0,note:'',value:1000,received:0,pending:1000,status:'pending',paymentStatus:'unpaid',isPosted:true,postDate:day(-10),payDate:day(-3),...extra});
 const jobs=[
  job('late','งานเลยกำหนด',{value:12000,pending:12000}),
  job('later','งานรอรับ',{value:4000,pending:4000,payDate:day(0)}),
  job('wip','งานกำลังทำ',{value:6000,pending:6000,isPosted:false,postDate:day(5),payDate:null}),
  job('closed','งานปิดแล้ว',{value:15000,received:15000,pending:0,status:'done',paymentStatus:'paid'}),
 ];
 await page.route('**/api/data*',route=>route.request().method()==='GET'?route.fulfill({json:{snapshot:{...snapshot,jobs,goals:[{id:'goal-1',name:'กล้องตัวใหม่',type:'buy',target:50000,current:12000,deadline:'',emoji:'',icon:'target',bg:'#FFF1E8',acc:'#C24A16',allocatedPercentage:30,history:[]}]},versions,subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}):route.fulfill({json:{ok:true,versions}}));
 // the app's own once-a-day overdue prompt is not what this test is about
 await page.addInitScript(email=>{const d=new Date().toISOString().split('T')[0];sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`,'1');},user.email);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 const nav=page.getByRole('navigation',{name:'เมนูหลัก'});
 await nav.getByRole('button',{name:'งาน',exact:true}).click();
 await expect(page.getByRole('heading',{name:'งานของฉัน'})).toBeVisible();
 const tabs=page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab');
 await expect(tabs).toHaveCount(4);
 await expect(tabs.nth(2)).toContainText('รอรับ');
 await expect(tabs.nth(3)).toContainText('ปิดงาน');
 // the month filter is on by default in the app; the summary card's period pill switches it to every month
 await page.getByRole('button',{name:'ช่วงเวลา: เดือนนี้',exact:true}).click();
 await page.getByRole('dialog',{name:'เลือกช่วงเวลา'}).getByRole('button',{name:'เดือนทั้งหมด',exact:true}).click();
 const cards=page.locator('.ksm-jobcard');
 await expect(cards.first()).toBeVisible();
 await expect(cards).toHaveCount(4);
 await expect(tabs.first()).toContainText('4');
 await expect(page.locator('.ksm-jobcard.is-overdue')).toContainText('งานเลยกำหนด');
 await expect(page.locator('.ksm-jobcard.is-paid')).toContainText('รับครบแล้ว');
 // tools: sort, filters and export in one sheet
 await page.getByRole('button',{name:'ตัวกรองและเครื่องมืองาน'}).click();
 const tools=page.getByRole('dialog',{name:'ตัวกรอง'});
 await expect(tools.getByText('เรียงตาม')).toBeVisible();
 const exports=tools.locator('fieldset',{hasText:'ส่งออก'});
 await expect(exports.getByRole('button',{name:/Excel/})).toBeVisible();
 await expect(exports.getByRole('button',{name:/CSV/})).toBeVisible();
 // the import chat on phones (owner, 2026-10-31: "ทำมือถือด้วยเลย") sits beside the exports
 await expect(tools.getByTestId('jobs-import-button-phone')).toBeVisible();
 await tools.getByRole('button',{name:'ปิด',exact:true}).click();
 // the chevron opens the job's actions; tapping the card opens the job itself
 await page.getByRole('button',{name:/^ตัวเลือกของงาน/}).first().click();
 const menu=page.getByRole('menu');
 await expect(menu.getByRole('menuitem',{name:'ดูและแก้ไขรายละเอียด'})).toBeVisible();
 await expect(menu.getByRole('menuitem',{name:'ลบงาน'})).toBeVisible();
 await page.keyboard.press('Escape');
 await cards.first().locator('.ksm-jobtitle').click();
 await page.getByRole('dialog').getByRole('button',{name:'แก้ไขงาน'}).click();
 await expect(page.getByRole('dialog',{name:'แก้ไขงาน'})).toBeVisible();
 await page.keyboard.press('Escape');
 // receivables: every amount owed whatever its month (owner, 2026-12-27), the late ones first; one card per outstanding amount
 await nav.getByRole('button',{name:'การเงิน',exact:true}).click();
 await page.getByRole('navigation',{name:'เมนูการเงิน'}).getByRole('button',{name:/^เงินรอรับ/}).click();
 await expect(page.getByRole('heading',{name:'เงินรอรับ',exact:true})).toBeVisible();
 await expect(page.getByRole('tablist',{name:'กรองเงินรอรับ'}).getByRole('tab')).toHaveText(['ทั้งหมด',/^เลยกำหนด/,'รายเดือน']);
 await expect(page.getByText('เงินรอรับทั้งหมด',{exact:true})).toBeVisible();
 await expect(page.locator('.ksm-group-title h3').first()).toHaveText('เลยกำหนดรับเงิน');
 // every job still owed money, delivered or not (2026-12-13, 9fc4f30d): the two delivered ones and the one in progress, tagged
 await expect(page.locator('.ksm-due')).toHaveCount(3);
 await expect(page.locator('.ksm-due').filter({hasText:'งานกำลังทำ'})).toContainText('ยังไม่ส่งงาน');
 await expect(page.locator('.ksm-due').filter({hasText:'งานเลยกำหนด'})).not.toContainText('ยังไม่ส่งงาน');
 // the reminder is still there, as a quiet link on the card
 await page.locator('.ksm-due').first().getByRole('button',{name:'เตือนฉัน'}).click();
 await expect(page.getByRole('button',{name:'อีก 3 วัน'})).toBeVisible();
 // recording money goes through the same confirmation as before
 await page.locator('.ksm-due.is-overdue').getByRole('button',{name:'รับเงิน',exact:true}).click();
 await expect(page.getByText(/ยืนยันว่าได้รับเงิน/)).toBeVisible();
 await page.getByRole('button',{name:'ยกเลิก',exact:true}).click();
 await page.getByRole('tab',{name:/^เลยกำหนด/}).click();
 await expect(page.getByText('งานที่เลยกำหนดรับเงิน')).toBeVisible();
 await expect(page.locator('.ksm-due')).toHaveCount(1);
 // one month at a time is still there
 await page.getByRole('tab',{name:'รายเดือน',exact:true}).click();
 await expect(page.getByText(/เงินรอรับของเดือน/)).toBeVisible();
 await expect(page.locator('.ksm-due')).toHaveCount(3);
 // ตารางงาน (owner, 2026-12-14): รายการ, the week and its days as lists, and เดือน, a word or an amount in each day
 await nav.getByRole('button',{name:'ปฏิทิน',exact:true}).click();
 await expect(page.getByRole('heading',{name:'งานของฉัน',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'เครื่องมือทั้งหมด'})).toHaveCount(0); // on the bottom bar, not a tool page
 const todayKey='2026-10-15';
 await expect(page.getByRole('tablist',{name:'มุมมองงาน'}).getByRole('tab',{name:'ปฏิทิน',exact:true})).toHaveAttribute('aria-selected','true'); // always first (owner, 2026-12-19)
 await page.getByRole('group',{name:'ช่วงของปฏิทิน'}).getByRole('button',{name:'สัปดาห์'}).click();
 // the box: the month's money still to receive, and under its name what is overdue
 await expect(page.locator('.ksm-toolhero .ksm-hero-note')).toContainText('เลยกำหนด 1 รายการ');
 await expect(page.locator('.ksm-toolhero .ksm-hero-note')).toContainText('฿12,000');
 await expect(page.locator('.ksm-sched-days > button')).toHaveCount(7);
 await expect(page.locator('.ksm-sched-days > button.is-today')).toHaveAttribute('aria-pressed','true'); // opens on today
 await expect(page.locator(`#sched-${todayKey}`)).toContainText('฿4,000'); // the job due today
 await page.locator(`#sched-${todayKey} .ksm-sched-row.is-due`).click();
 await expect(page.getByRole('button',{name:/แก้ไข/}).first()).toBeVisible(); // the same job card the desktop opens
 await page.keyboard.press('Escape');
 // a past day of this week shows when tapped: the late job, in red
 await page.locator('.ksm-sched-days > button').nth(1).click();
 await expect(page.locator('#sched-2026-10-12 .ksm-sched-row.is-overdue')).toContainText('฿12,000');
 await expect(page.locator('#sched-2026-10-12 .ksm-sched-row.is-overdue')).toContainText('เลยกำหนดรับเงิน');
 // เดือน: every day of the month, the amounts on their days
 await page.getByRole('group',{name:'ช่วงของปฏิทิน'}).getByRole('button',{name:'เดือน'}).click();
 const today=new Date(MID_MONTH);
 await expect(page.locator('.ksm-sched-cells > button')).toHaveCount(new Date(today.getFullYear(),today.getMonth()+1,0).getDate());
 await expect(page.locator('.ksm-sched-cells > button.is-today .ksm-sched-tag.is-due')).toHaveText('฿4,000');
 await expect(page.locator('.ksm-sched-cells > button').nth(11).locator('.ksm-sched-tag.is-overdue')).toHaveText('฿12K');
 await page.locator('.ksm-sched-cells > button').nth(11).click();
 await expect(page.locator('#sched-2026-10-12 .ksm-sched-row.is-overdue')).toContainText('฿12,000');
 // expenses: the design's summary, add button and type chips; everything else behind one tools button
 await page.goto('/incomeExpense');
 await expect(page.getByRole('heading',{name:'รายจ่าย',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:/สรุปรายจ่าย/})).toContainText('รายจ่ายรวม');
 await expect(page.getByRole('tablist',{name:'ประเภทรายจ่าย'}).getByRole('tab')).toHaveCount(3);
 await page.getByRole('button',{name:'เครื่องมือรายจ่าย'}).click();
 const expenseTools=page.getByRole('dialog',{name:'เครื่องมือรายจ่าย'});
 await expect(expenseTools.getByRole('button',{name:/จัดการรายจ่ายประจำ/})).toBeVisible();
 await expect(expenseTools.getByRole('button',{name:/CSV/}).first()).toBeVisible();
 await expenseTools.getByRole('button',{name:'ปิดหน้าต่าง'}).click();
 await page.getByRole('button',{name:'เพิ่มรายจ่าย',exact:true}).click();
 await expect(page.getByRole('dialog').filter({hasText:'เพิ่มรายจ่าย'}).first()).toBeVisible(); // the app's own add-expense form
 await page.keyboard.press('Escape');
 // เป้าหมาย was taken out on 2026-12-14 (owner): an old /split link lands on the overview instead
 await page.goto('/split');
 await expect(page.getByRole('heading',{name:'เป้าหมาย',exact:true})).toHaveCount(0);
 await expect(page.locator('.ksm-goal')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
 expect(errors).toEqual([]);
});

test('phone overview: the header figures match the statements, and ยอดเงินปัจจุบัน stays money in hand even when the month runs at a loss',async({page})=>{
 const t=new Date();const ym=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}`;const today=`${ym}-${String(t.getDate()).padStart(2,'0')}`;
 // 5,000 received today; a 12,000 monthly cost is set but not paid yet; 600 already paid
 const job={id:'paid',name:'งานรับแล้ว',value:5000,received:5000,pending:0,client:'ลูกค้าตัวอย่าง',type:'Sponsored Post',status:'done',paymentStatus:'paid',creditTerm:0,note:'',postDate:today,payDate:today,isPosted:true};
 const expenses=[{id:'e1',name:'ค่าเดินทาง',category:'Other',amount:600,date:today}];
 await page.addInitScript(email=>{const d=new Date().toISOString().split('T')[0];sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`,'1');},user.email);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='GET'?route.fulfill({json:{snapshot:{...snapshot,jobs:[job],expenses,settings:{...snapshot.settings,monthlyExpense:12000,fixedExpenseItems:[{id:'rent',name:'ค่าห้อง',amount:12000}]}},versions:{...versions,cashflow_jobs:{paid:1},cashflow_expenses:{e1:1}},subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}):route.fulfill({json:{ok:true,versions}}));
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await page.getByRole('navigation',{name:'เมนูหลัก'}).getByRole('button',{name:'การเงิน',exact:true}).click();
 const card=page.getByRole('region',{name:'สรุปเงินของเดือน'});
 await expect(card.locator('[data-metric="received"]')).toHaveText('฿5,000');
 await expect(card.locator('[data-metric="expense"]')).toHaveText('฿12,600'); // the 600 paid and the 12,000 monthly cost
 await expect(card.locator('[data-metric="profit"]')).toHaveText('−฿7,600'); // net profit counts the whole month's costs
 await card.getByRole('button',{name:/^กำไรสุทธิ/}).click();
 await expect(page.getByTestId('left-this-month')).toContainText('ยอดเงินปัจจุบัน');
 await expect(page.getByTestId('left-this-month-amount')).toHaveText('฿4,400'); // 5,000 received − 600 paid; the unpaid 12,000 is not taken off
 await expect(page.getByTestId('over-this-month')).toContainText('฿7,600');
 // 4,400 in hand − the unpaid 12,000 = −7,600: the line makes the statement add up
 await expect(page.getByTestId('unpaid-fixed')).toContainText('รายจ่ายประจำที่ยังไม่บันทึกจ่าย ฿12,000');
});

test('saving says it once: a reminder is told in the toast, the saved job lights up on phone and desktop, the toast leaves the header buttons free',async({page})=>{
 const day=(offset:number)=>{const d=new Date();d.setDate(d.getDate()+offset);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
 // Due in two days, but never past the end of this month: the phone's receivables and jobs pages open on this month and
 // list what falls due in it, so on the 30th and 31st a date in next month left the cards (and เตือนฉัน) out. That is how
 // the pages work, not what this test checks.
 const dueSoon=()=>{const now=new Date();const end=new Date(now.getFullYear(),now.getMonth()+1,0);const at=new Date(Math.min(now.getTime()+2*86400000,end.getTime()));return `${at.getFullYear()}-${String(at.getMonth()+1).padStart(2,'0')}-${String(at.getDate()).padStart(2,'0')}`;};
 const job=(id:string,name:string)=>({id,name,client:'ลูกค้าตัวอย่าง',type:'Sponsored Post',creditTerm:0,note:'',value:1000,received:0,pending:1000,status:'pending',paymentStatus:'unpaid',isPosted:true,postDate:day(0),payDate:dueSoon()});
 const jobs=[job('a','งานตัวอย่าง ก'),job('b','งานตัวอย่าง ข'),job('c','งานตัวอย่าง ค')];
 await page.addInitScript(email=>{const d=new Date().toISOString().split('T')[0];sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`,'1');},user.email);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.request().method()==='GET'?route.fulfill({json:{snapshot:{...snapshot,jobs},versions:{...versions,cashflow_jobs:{a:1,b:1,c:1}},subscription:{status:'active',plan:'pro_monthly',current_period_end:'2099-01-01T00:00:00Z'}}}):route.fulfill({json:{ok:true,versions}}));
 // phone: setting a reminder shows one toast that names the date, and no dialog to dismiss
 await page.setViewportSize({width:390,height:844});
 await page.goto('/receivables');
 await page.getByRole('button',{name:'เตือนฉัน',exact:true}).first().click();
 await page.getByRole('button',{name:'อีก 3 วัน',exact:true}).click();
 const toast=page.locator('.app-toast').first();
 await expect(toast).toContainText('ตั้งการแจ้งเตือนแล้ว');
 await expect(toast).toContainText('แอปจะเตือนให้ตามเงินจาก "ลูกค้าตัวอย่าง" วันที่');
 await expect(page.locator('.app-toast')).toHaveCount(1);
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('alertdialog')).toHaveCount(0);
 // phone: saving a job from the sheet lights its card too
 await page.goto('/jobs');
 const card=page.locator('.ksm-jobcard[data-job-id="c"]');
 await card.locator('.ksm-jobtitle').click();
 await page.getByRole('dialog').getByRole('button',{name:'แก้ไขงาน'}).click();
 await page.getByRole('button',{name:'บันทึกงาน',exact:true}).click();
 await expect(card).toHaveClass(/job-spotlight/);
 // desktop: saving a job from the form lights its row, and the toast sits below เพิ่มงาน
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/jobs');
 const row=page.locator('tr[data-job-id="b"]');
 await row.locator('.wb-name').click();
 await page.getByTestId('calendar-job-peek').getByRole('button',{name:'แก้ไขงาน'}).click();
 await page.getByRole('button',{name:/^บันทึก/}).last().click();
 await expect(row).toHaveClass(/job-spotlight/);
 const saved=page.locator('.app-toast').filter({hasText:'บันทึกการแก้ไขแล้ว'});
 await expect(saved).toBeVisible();
 const add=await page.locator('#main-content').getByRole('button',{name:'เพิ่มงาน',exact:true}).first().boundingBox();
 const box=await saved.boundingBox();
 expect(box!.y).toBeGreaterThanOrEqual(add!.y+add!.height);
});

test('Free plan documents: a 10-a-month counter, a credit line on every page, and the upgrade dialog at the 11th',async({page})=>{
 const profile={name:'ร้านตัวอย่าง',address:'Bangkok',phone:'',email:'shop@example.com',taxId:'',bankName:'',bankAccount:'',bankAccountName:''};
 const invoice={id:'inv-free',documentType:'invoice',documentNo:'INV-2569-001',createdDate:'2026-10-15',issuer:profile,client:{name:'ลูกค้าตัวอย่าง',address:'Bangkok',phone:'',email:'',taxId:''},items:[{id:'i1',description:'งานตัวอย่าง',quantity:1,price:1000}],vatRate:0,whtRate:0};
 const quota={used:9,limit:10,month:'2026-10'};
 const posts:any[]=[];
 await page.addInitScript(email=>{const d=new Date().toISOString().split('T')[0];localStorage.setItem(`cashflow_promo_last_shown_${email}`,d);localStorage.setItem(`cashflow_pro_banner_last_shown_${email}`,String(Date.now()));sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`,'1');},user.email);
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',async route=>{
  if(route.request().method()==='POST'){
   const changes=route.request().postDataJSON().changes;
   // only saves that create documents; the app's own autosave of settings may post at any time
   if(changes.some((c:any)=>c.table==='cashflow_invoices'&&c.version===null))posts.push(changes);
   quota.used+=changes.filter((c:any)=>c.table==='cashflow_invoices'&&c.version===null).length;
   return route.fulfill({json:{ok:true,document_quota:quota}});
  }
  // No subscription and an account past its trial: the Free plan.
  return route.fulfill({json:{snapshot:{...snapshot,invoices:[invoice]},versions:{...versions,cashflow_invoices:{'inv-free':1}},subscription:null,document_quota:{...quota}}});
 });
 await page.goto('/invoice?type=invoice');
 const counter=page.getByTestId('document-quota');
 await expect(counter).toContainText('โควตาออกเอกสารฟรีเดือนนี้: 9/10 ฉบับ');
 await expect(counter).toContainText('เหลือ 1 ฉบับ');
 await expect(page.getByTestId('document-view').getByTestId('document-watermark').first()).toHaveText('Krarok.com');
 // the 10th document (a copy) is allowed and counted by the server
 await page.getByRole('button',{name:'ตัวเลือกของ INV-2569-001'}).click();
 await page.getByRole('menuitem',{name:'ทำสำเนา'}).click();
 await page.getByRole('button',{name:'ตกลง'}).click();
 await expect(counter).toContainText('10/10 ฉบับ');
 await expect(counter).toContainText('ครบแล้ว');
 expect(posts.length).toBe(1);
 // the 11th: no editor and nothing sent; an ordinary account is taken to the plans page (App.tsx openProPromo: the
 // upgrade dialog with the reason is only for accounts that see every feature)
 await page.getByRole('button',{name:'ออกเอกสารใหม่'}).click();
 await page.getByRole('menuitem').first().click();
 await expect(page.getByRole('heading',{name:'อัปเกรด Pro',level:1})).toBeVisible();
 await expect(page.getByRole('button',{name:'บันทึกและสร้างเอกสาร'})).toHaveCount(0);
 expect(posts.length).toBe(1);
});

test('Pro documents carry no credit line and no counter',async({page})=>{
 const profile={name:'ร้านตัวอย่าง',address:'Bangkok',phone:'',email:'shop@example.com',taxId:'',bankName:'',bankAccount:'',bankAccountName:''};
 const invoice={id:'inv-pro',documentType:'invoice',documentNo:'INV-2569-002',createdDate:'2026-10-15',issuer:profile,client:{name:'ลูกค้าตัวอย่าง',address:'Bangkok',phone:'',email:'',taxId:''},items:[{id:'i1',description:'งานตัวอย่าง',quantity:1,price:1000}],vatRate:0,whtRate:0};
 await page.route('**/api/auth',route=>route.fulfill({json:{session:{user}}}));
 await page.route('**/api/data*',route=>route.fulfill({json:{snapshot:{...snapshot,invoices:[invoice]},versions:{...versions,cashflow_invoices:{'inv-pro':1}},subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'},document_quota:null}}));
 await page.goto('/invoice?type=invoice');
 await expect(page.getByTestId('document-view')).toBeVisible();
 await expect(page.getByTestId('document-view').locator('.da4-page').first()).toBeVisible();
 await expect(page.getByTestId('document-watermark')).toHaveCount(0);
 await expect(page.getByTestId('document-quota')).toHaveCount(0);
});
