import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// รายงาน › หมวดหมู่ (owner, 2026-12-22: "อยากให้มันสามารถรายงานรายจ่ายได้ด้วย จะจำแนกออกเป็นหมวดหมู่…สิ้นปีหรือสิ้นเดือน…
// ใช้จ่ายไปกับหมวดหมู่ไหนบ้างเยอะมากที่สุด รายรับได้มาจากไหนเยอะมากที่สุด…ทำหมวดหมู่ให้ด้วย"). Every plan, a month or a year.
const user={id:'12121212-1212-4121-8121-121212121212',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,type:string,paid:[string,number][])=>{const value=paid.reduce((s,[,a])=>s+a,0);return {id,name,value,received:value,pending:0,client:'ลูกค้าตัวอย่าง',type,
 status:'done',paymentStatus:'paid',creditTerm:7,note:'',postDate:paid[0][0],payDate:paid[0][0],dueDate:paid[0][0],isPosted:true,
 installments:paid.map(([paidAt,amount],i)=>({id:`${id}-${i}`,label:`งวด ${i+1}`,amount,status:'paid',paidAt}))};};
const JOBS=[
 job('a','ตัดต่อคลิปรีวิว','ตัดต่อวิดีโอ',[['2026-12-03',18000],['2026-11-20',6000]]),
 job('b','ถ่ายภาพสินค้าร้านเสื้อ','ถ่ายภาพสินค้า',[['2026-12-08',12500]]),
 job('c','โพสต์รีวิวคาเฟ่','Sponsored Post',[['2026-12-10',4000]]),
 job('d','โลโก้ร้านกาแฟ','ออกแบบโลโก้',[['2026-10-02',8000]]),
];
const spend=(id:string,name:string,category:string,amount:number,date:string)=>({id,name,category,amount,date});
const EXPENSES=[
 spend('e1','ค่าโปรแกรมตัดต่อ','ค่าอุปกรณ์/ซอฟต์แวร์',2490,'2026-12-01'),
 spend('e2','ขาตั้งกล้อง','ค่าอุปกรณ์/ซอฟต์แวร์',1290,'2026-12-04'),
 spend('e3','ค่าน้ำมัน','ค่าเดินทาง/น้ำมัน',650,'2026-12-05'),
 spend('e4','ค่าแท็กซี่ไปกองถ่าย','ค่าเดินทาง/น้ำมัน',420,'2026-12-08'),
 spend('e5','เลี้ยงข้าวลูกค้า','อาหาร/รับรองลูกค้า',380,'2026-12-09'),
 spend('e6','ยิงแอดเพจ','ค่าโฆษณา/ยิงแอด',1500,'2026-12-10'),
 spend('e7','จ้างช่างภาพเสริม','จ้างงานต่อ (Outsource)',5000,'2026-12-11'),
 spend('e8','ค่าเน็ตบ้าน','Fixed',899,'2026-12-02'),
 spend('e9','ข้าวกลางวัน','อาหาร/รับรองลูกค้า',300,'2026-11-15'),
 spend('e10','เลนส์มือสอง','ค่าอุปกรณ์/ซอฟต์แวร์',3000,'2026-11-28'),
];

async function open(page:Page,width:number,height:number,{dark=false,pro=true}={}){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1212121212',displayName:'Test user'}],['**/api/vault',{files:[]}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const)await page.route(p,r=>r.fulfill({json:j}));
 await page.route('**/api/data*',r=>r.request().method()==='POST'?r.fulfill({json:{ok:true}}):r.fulfill({json:{snapshot:{jobs:JOBS,expenses:EXPENSES,goals:[],invoices:[],
  settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance'},
  statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['ตัดต่อวิดีโอ'],
  notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:null},avatar_data_url:null,issuer_profile:null},
  versions:{cashflow_jobs:Object.fromEntries(JOBS.map(item=>[item.id,1])),cashflow_expenses:Object.fromEntries(EXPENSES.map(item=>[item.id,1])),cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
  subscription:pro?{status:'active',plan:'pro_monthly',current_period_end:'2027-01-01T00:00:00Z'}:null}}));
 await page.addInitScript(([email,isDark])=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');if(isDark)localStorage.setItem('cashflow_theme_pref',JSON.stringify({mode:'dark',darkFrom:'18:00',lightFrom:'06:00',asked:true}));},[user.email,dark] as const);
 await page.setViewportSize({width,height});
 await page.goto('/report');
 await page.getByRole('tab',{name:'หมวดหมู่',exact:true}).click();
}
const shot=async(page:Page,name:string)=>{if(process.env.SHOTS){await page.waitForTimeout(600);await page.screenshot({path:`${process.env.SHOTS}/${name}.png`,fullPage:true});}};
const calm=async(page:Page)=>{for(const close of await page.locator('.app-toast').getByRole('button',{name:/ปิด/}).all())await close.click().catch(()=>{});};
const clear=async(page:Page)=>{await expect.poll(()=>textOverlapIssues(page)).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);};

// The look the owner picked (2026-12-22): the computer is formal design 3 "แนวโน้ม 6 เดือน" (money in, out and left beside six
// months of bars, a tile per category with its change against last month, a note from เลขากระรอก); the phone is design 3
// "วงโดนัท" (money out or in as one ring with the mascot in the middle and the categories under it).
for(const [name,width,height,dark,pro] of [['computer',1440,900,false,true],['computer-dark',1440,900,true,true],['phone',390,844,false,true],['phone-320',320,700,false,true],['free',1440,900,false,false]] as const)
test(`${name}: หมวดหมู่ shows a month's money in and out, where it went and where it came from, then the year`,async({page})=>{
 const phone=width<744;
 await open(page,width,height,{dark,pro});
 const scope=page.getByTestId('category-scope');
 await expect(scope).toContainText('ธ.ค. 2569');
 const spent=page.getByTestId('report-expense-categories');
 await expect(spent.locator('li')).toHaveCount(6);
 await expect(spent.locator('li').first()).toContainText('จ้างงานต่อ (Outsource)');
 await expect(spent.locator('li').nth(1)).toContainText('ค่าอุปกรณ์/ซอฟต์แวร์');
 await expect(spent.locator('li').nth(1)).toContainText('฿3,780');
 await expect(spent).toContainText('ค่าบริการ/สาธารณูปโภค');
 await expect(page.getByText('฿12,629',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('฿21,871',{exact:true})).toBeVisible();
 if(phone){
  // one ring, the mascot in its middle, nothing from the computer's tiles
  await expect(spent.getByRole('img',{name:/รายจ่าย ฿12,629 ใน ธ.ค. 2569/})).toBeVisible();
  await expect(page.getByTestId('category-trend')).toHaveCount(0);
  await calm(page);await clear(page);await shot(page,`report-cat-${name}`);
  await page.getByRole('tab',{name:'เงินเข้า',exact:true}).click();
  const earned=page.getByTestId('report-income-types');
  await expect(earned.locator('li').first()).toContainText('ตัดต่อวิดีโอ');
  await expect(page.getByText('฿34,500',{exact:true})).toBeVisible();
  await calm(page);await clear(page);await shot(page,`report-cat-in-${name}`);
  await page.getByRole('tab',{name:'เงินออก',exact:true}).click();
 }else{
  await expect(page.getByText('฿34,500',{exact:true})).toBeVisible();
  // six months on the axis; bars for Oct–Dec income and Nov–Dec spending (empty months draw none)
  await expect(page.getByTestId('category-trend').locator('.recharts-xAxis .recharts-cartesian-axis-tick')).toHaveCount(6);
  await expect(page.getByTestId('category-trend').locator('.recharts-bar-rectangle')).toHaveCount(5);
  await expect(page.getByTestId('report-income-types').locator('li').first()).toContainText('ตัดต่อวิดีโอ');
  // equipment went up ฿780 on November; the note names the two largest rises
  await expect(spent.locator('li').nth(1).getByLabel('เพิ่มขึ้น ฿780 จากเดือนก่อน')).toBeVisible();
  await expect(page.getByTestId('category-note')).toContainText('ข้อสังเกตจากเลขากระรอก');
  await expect(page.getByTestId('category-note')).toContainText('จ้างงานต่อ (Outsource) เพิ่มขึ้น ฿5,000 และ ค่าโฆษณา/ยิงแอด เพิ่มขึ้น ฿1,500 จากเดือนก่อน');
  await calm(page);await clear(page);await shot(page,`report-cat-${name}`);
 }
 await expect(page.locator('main').getByText('อัปเกรด')).toHaveCount(0);
 await page.getByRole('button',{name:'เดือนก่อนหน้า'}).click();
 await expect(scope).toContainText('พ.ย. 2569');
 await expect(page.getByText('฿3,300',{exact:true}).first()).toBeVisible();
 if(!phone)await expect(page.getByText('฿6,000',{exact:true}).first()).toBeVisible();
 await page.getByRole('radio',{name:'รายปี'}).click();
 await expect(scope).toContainText('ปี 2569');
 await expect(page.getByText('฿15,929',{exact:true}).first()).toBeVisible();
 if(!phone){
  await expect(page.getByText('฿48,500',{exact:true}).first()).toBeVisible();
  await expect(page.getByTestId('category-trend').locator('.recharts-xAxis .recharts-cartesian-axis-tick')).toHaveCount(12);
 }
 await expect(spent.locator('li').first()).toContainText('ค่าอุปกรณ์/ซอฟต์แวร์');
 await expect(page.getByRole('button',{name:'ปีถัดไป'})).toBeDisabled();
 await calm(page);await clear(page);await shot(page,`report-cat-year-${name}`);
});
