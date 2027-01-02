import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';
// A job wears its photograph everywhere (owner, 2026-12-23), and the person may choose the picture and its tone ("เพิ่มมูดโทนให้คนตกแต่งได้ด้วยก็ดี").
const user={id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,client:string,post:string,pay:string,value:number,over:object={})=>({id,name,value,received:0,pending:value,client,type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:false,...over});
const JOBS=[
 job('j1','คลิปรีวิวครีมกันแดด','แบรนด์ บี','2026-12-14','2026-12-21',12000,{workStage:'st-2'}),
 job('j2','ถ่ายภาพเมนูร้านอาหาร','ร้านตัวอย่าง','2026-12-16','2026-12-23',8500,{workStage:'st-1'}),
 job('lot','แพ็กเกจคลิปสั้น 3 ตัว','คาเฟ่ตัวอย่าง','2026-12-18','2026-12-28',45000,{workStage:'st-1',parts:[{id:'p-1',name:'คลิป 1',stage:'st-2'},{id:'p-2',name:'คลิป 2',date:'2026-12-22'},{id:'p-3',name:'คลิป 3'}]}),
 job('j4','โลโก้ร้านกาแฟ','คุณมิ้นท์','2026-12-01','2026-12-10',6000,{isPosted:true}),
 job('j5','วิดีโอแนะนำโรงแรม','โรงแรมตัวอย่าง','2026-12-22','2027-01-05',38000,{workStage:'st-3'}),
 job('j6','พิธีกรงานเปิดตัวสินค้า','บริษัทตัวอย่าง','2026-12-05','2026-12-18',20000,{isPosted:true,received:20000,pending:0,status:'done',paymentStatus:'paid'}),
];
const STAGES=[['st-1','เตรียมงาน'],['st-2','กำลังตัด'],['st-3','รอตรวจ']].map(([id,label],tone)=>({id,label,tone}));
/** `held`: jobs of the test's own, that what is saved is put into, as the server does. */
async function open(page:Page,width:number,height:number,path:string,saved:any[],dark=false,look?:object,held?:any[]){
 const JOBS_NOW=()=>held?[...new Map([...held.map(one=>[one.id,one] as const),...saved.filter(change=>change.table==='cashflow_jobs').map(change=>[change.id,change.op==='delete'?null:change.data] as const)]).values()].filter(Boolean) as any[]:JOBS;
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 await page.route('**/api/**',r=>r.fulfill({json:{}}));
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/vault',{files:[]}],['**/api/popup-banners',{banners:[]}],['**/api/auth',{session:{user}}]] as const)await page.route(p,r=>r.fulfill({json:j}));
 await page.route('**/api/data*',r=>r.request().method()==='POST'?(saved.push(...r.request().postDataJSON().changes),r.fulfill({json:{ok:true}})):r.fulfill({json:{snapshot:{jobs:JOBS_NOW(),expenses:[],goals:[],invoices:[],
  settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',workStages:STAGES,...(look?{boardLook:look}:{})},
  statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],
  notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:'U1'},avatar_data_url:null,issuer_profile:null},
  versions:{cashflow_jobs:Object.fromEntries(JOBS_NOW().map(j=>[j.id,1])),cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
  subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}}));
 await page.addInitScript(([email,isDark])=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');if(isDark)localStorage.setItem('cashflow_theme_pref',JSON.stringify({mode:'dark',darkFrom:'18:00',lightFrom:'06:00',asked:true}));},[user.email,dark] as const);
 await page.setViewportSize({width,height});
 await page.goto(path);
 await page.locator('#app-splash').waitFor({state:'detached'});
}
const picture=(page:Page,where:string)=>page.locator(where).first().evaluate(el=>(el.matches('img')?el as HTMLImageElement:el.querySelector('img'))!.getAttribute('src'));
const kept=(saved:any[],id:string)=>saved.filter(change=>JSON.stringify(change).includes(id)).map(change=>JSON.stringify(change).match(/"cover":("[a-z0-9-]+"|null)/)?.[1]).filter(Boolean).at(-1);

for(const [device,w,h,dark] of [['computer',1440,900,false],['computer dark',1440,900,true],['phone',390,844,false],['small phone',320,640,false],['iPad',834,1112,false]] as const)
 test(`${device}: the form shows the job's picture, a tone and a picture are chosen, and the job wears it everywhere`,async({page})=>{
  const saved:any[]=[],phone=w<744;
  await open(page,w,h,'/jobs',saved,dark);
  await page.getByRole('button',{name:'เพิ่มงาน',exact:true}).first().click();
  const form=page.getByTestId('form-cover');
  await expect(form).toBeVisible();
  await page.getByLabel(/^ชื่องาน/).last().fill('ถ่ายวิดีโอคาเฟ่ริมทะเล');
  await expect.poll(()=>textOverlapIssues(page)).toEqual([]);
  await page.getByRole('button',{name:'เปลี่ยนภาพ'}).click();
  const choice=page.getByTestId('cover-choice');
  await choice.getByRole('button',{name:'โทนสดใส'}).click();
  await choice.getByRole('button',{name:'ภาพ หาดทราย'}).click();
  await expect(choice.getByRole('button',{name:'ภาพ หาดทราย'})).toHaveAttribute('aria-pressed','true');
  await expect(choice.getByRole('button',{name:'กลับไปใช้ภาพตามชื่องาน'})).toBeVisible();
  // The page under a phone's sheet is not judged here: only what stands in the form.
  if(!phone)await expect.poll(()=>textOverlapIssues(page)).toEqual([]);
  await page.locator('#job-form-value-input').fill('9000');
  await page.locator('form[role="dialog"] button[type="submit"]').click();
  await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
  await expect.poll(()=>kept(saved,'ถ่ายวิดีโอคาเฟ่ริมทะเล')).toBe('"sandbar"');
  // The same photograph on the list, and across the top of the opened job.
  const row=phone?'[data-job-id]:has-text("ถ่ายวิดีโอคาเฟ่") .job-thumb':'tr:has-text("ถ่ายวิดีโอคาเฟ่") .job-thumb';
  expect(await picture(page,row)).toContain('sandbar');
  await page.locator(phone?'.ksm-jobtitle':'.wb-name',{hasText:'ถ่ายวิดีโอคาเฟ่'}).first().click();
  await expect(page.getByTestId('job-cover')).toBeVisible();
  expect(await picture(page,'[data-testid="job-cover"]')).toContain('sandbar');
  // Changed again on the job itself: saved at once, with a way back.
  await page.getByRole('dialog').getByRole('button',{name:'เปลี่ยนภาพ'}).click();
  await page.getByRole('button',{name:'โทนเข้ม'}).click();
  await page.getByRole('button',{name:'ภาพ กรุงเทพยามเย็น'}).click();
  await expect.poll(()=>kept(saved,'ถ่ายวิดีโอคาเฟ่ริมทะเล')).not.toBe('"sandbar"');
  // The new picture says it is chosen: nothing is said over it.
  await expect(page.getByRole('dialog').getByRole('button',{name:'เลิกทำ'})).toHaveCount(0);
 });

test('computer: a job no picture was chosen for keeps the one its name gives, in every view, and saving it writes no cover',async({page})=>{
 const saved:any[]=[];
 await open(page,1440,900,'/jobs',saved);
 const auto=await picture(page,'tr[data-job-id="j1"] .job-thumb');
 await page.locator('tr[data-job-id="j1"] .wb-name').click();
 expect((await picture(page,'[data-testid="job-cover"]'))!.replace(/-(tall|thumb|440)\.webp$/,'.webp')).toBe(auto!.replace(/-(tall|thumb|440)\.webp$/,'.webp'));
 await page.getByTestId('calendar-job-peek').getByRole('button',{name:'แก้ไขงาน'}).click();
 await expect(page.getByTestId('form-cover')).toBeVisible();
 await page.getByRole('button',{name:/^บันทึก/}).last().click();
 await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
 await page.waitForTimeout(400);
 expect(JSON.stringify(saved)).not.toContain('"cover":"');
});

// A picture is never forced (owner, 2026-12-23: "ถ้าไม่มีรูปก็ไม่จำเป็นต้องบังคับให้เขาใส่รูปก็ได้").
for(const [device,w,h] of [['computer',1440,900],['phone',390,844],['iPad',834,1112]] as const){
 const phone=w<744;
 test(`${device}: a job's picture is taken off, its page and card stand without one, and it can come back`,async({page})=>{
  const saved:any[]=[];
  await open(page,w,h,'/jobs',saved);
  const row=page.locator('[data-job-id="j1"]').first();
  await expect(row.locator('.job-thumb')).toHaveCount(1);
  await row.locator(phone?'.ksm-jobtitle':'.wb-name').click();
  const sheet=page.getByRole('dialog',{name:'คลิปรีวิวครีมกันแดด'});
  await sheet.getByRole('button',{name:'เปลี่ยนภาพ'}).click();
  await sheet.getByRole('button',{name:'ไม่ใส่ภาพ'}).click();
  await expect(sheet.getByText('เอาภาพของงานออกแล้ว')).toBeVisible();
  await expect.poll(()=>kept(saved,'"j1"')).toBe('"none"');
  await expect(sheet.getByTestId('job-cover')).toHaveCount(0);
  await expect(row.locator('.job-thumb')).toHaveCount(0);
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/bare-${device}-page.png`});
  if(!phone)await expect.poll(()=>textOverlapIssues(page)).toEqual([]);
  await sheet.getByRole('button',{name:'กลับไปใช้ภาพตามชื่องาน'}).click();
  await expect(sheet.getByTestId('job-cover')).toBeVisible();
  await sheet.getByRole('button',{name:'ไม่ใส่ภาพ'}).click();
  await sheet.getByRole('button',{name:'เสร็จแล้ว'}).click();
  await expect(sheet.getByRole('button',{name:'ใส่ภาพ',exact:true})).toBeVisible();
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/bare-${device}-done.png`});
  await page.keyboard.press('Escape');
  if(phone)await page.mouse.click(w/2,40);
  await expect(sheet).toHaveCount(0);
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/bare-${device}-list.png`});
  await page.getByRole('tab',{name:'คัมบัง'}).or(page.getByRole('button',{name:'คัมบัง',exact:true})).first().click();
  await expect(page.locator('[data-testid="board-card"][data-job="j1"]')).toBeVisible();
  await expect(page.locator('[data-testid="board-card"][data-job="j1"] .wb-face')).toHaveCount(0);
  await expect(page.locator('[data-testid="board-card"] .wb-face').first()).toBeAttached();
  await expect.poll(()=>textOverlapIssues(page)).toEqual([]);
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/bare-${device}-board.png`});
 });
 test(`${device}: with pictures off for every job, only a chosen one shows, and the form starts with its words`,async({page})=>{
  const saved:any[]=[];
  await open(page,w,h,'/jobs',saved,false,{noPictures:true});
  await expect(page.locator('[data-job-id="j1"]').first()).toBeVisible();
  await expect(page.locator('.job-thumb')).toHaveCount(0);
  await page.getByRole('button',{name:'เพิ่มงาน',exact:true}).first().click();
  await expect(page.getByRole('button',{name:'ใส่ภาพ',exact:true})).toBeVisible();
  await expect(page.getByTestId('form-cover')).toHaveCount(0);
  if(!phone)await expect.poll(()=>textOverlapIssues(page)).toEqual([]);
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/off-${device}-form.png`});
  await page.getByRole('button',{name:'ใส่ภาพ',exact:true}).click();
  await page.getByTestId('cover-choice').getByRole('button',{name:'ภาพ',exact:false}).first().click();
  await expect(page.getByTestId('form-cover')).toBeVisible();
  await page.getByTestId('cover-choice').getByRole('button',{name:'ไม่ใส่ภาพ'}).click();
  await expect(page.getByTestId('form-cover')).toHaveCount(0);
 });
}

test('computer: แต่งบอร์ด › พื้น turns the pictures of every job off and on',async({page})=>{
 const saved:any[]=[];
 await open(page,1440,900,'/jobs',saved);
 await page.getByRole('tab',{name:'คัมบัง'}).or(page.getByRole('button',{name:'คัมบัง',exact:true})).first().click();
 await expect(page.locator('.wb-face').first()).toBeAttached();
 await page.getByRole('button',{name:'แต่งบอร์ด'}).first().click();
 const panel=page.getByRole('dialog',{name:'แต่งบอร์ด'});
 await panel.getByRole('tab',{name:'พื้น'}).click();
 await panel.getByRole('switch',{name:'ใส่ภาพให้ทุกงานอัตโนมัติ'}).click();
 await expect(page.locator('.wb-face')).toHaveCount(0);
 if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/off-computer-board.png`});
 await expect.poll(()=>JSON.stringify(saved)).toContain('"noPictures":true');
 await panel.getByRole('switch',{name:'ใส่ภาพให้ทุกงานอัตโนมัติ'}).click();
 await expect(page.locator('.wb-face').first()).toBeAttached();
});

// Owner, 2026-12-23: "เรื่องปกอ่ะ กูเซ็ตค่าไหนไว้ ควรเป็นแบบนั้นนะ". Adding or deleting a job changed the pictures of others.
for(const [device,w,h] of [['computer',1440,900],['phone',390,844]] as const)
 test(`${device}: every job keeps its picture when others are added, deleted and changed, and after the page is read again`,async({page})=>{
  const saved:any[]=[],phone=w<744;
  const many=Array.from({length:14},(_,i)=>job(`k${i}`,['ตัดต่อคลิป','แก้ดราฟ 4','ถ่ายภาพสินค้า','รีวิวลิปเซรั่ม'][i%4]+` ${i+1}`,'ร้านตัวอย่าง',`2026-12-${20+i%8}`,'2026-12-30',1000+i,{startDate:`2026-12-${String(1+i%10).padStart(2,'0')}`}));
  await open(page,w,h,'/jobs',saved,false,undefined,many);
  const row=(id:string)=>page.locator(`[data-job-id="${id}"] .job-thumb img`).first();
  const seen=async()=>Object.fromEntries(await Promise.all(many.filter(one=>one.id!=='k2').map(async one=>[one.id,await row(one.id).getAttribute('src')])));
  await expect(row('k13')).toBeAttached();
  const before=await seen();
  // A new job that began before all of them.
  await page.getByRole('button',{name:'เพิ่มงาน',exact:true}).first().click();
  await page.getByLabel(/^ชื่องาน/).last().fill('ตัดต่อคลิปเปิดร้าน');
  await page.locator('#job-form-value-input').fill('9000');
  // Said by the form itself: while one picture melts into the next, both are on it.
  const promised=await page.getByTestId('form-cover').getAttribute('data-cover');
  await page.locator('form[role="dialog"] button[type="submit"]').click();
  await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
  const added=page.locator(phone?'[data-job-id]:has-text("ตัดต่อคลิปเปิดร้าน")':'tr:has-text("ตัดต่อคลิปเปิดร้าน")').first();
  await expect(added.locator('.job-thumb')).toHaveCount(1);
  expect(await added.locator('.job-thumb img').getAttribute('src')).toBe(`/board-covers/${promised}-thumb.webp`);
  expect(await seen()).toEqual(before);
  // One deleted.
  await page.locator('[data-job-id="k2"]').first().locator(phone?'.ksm-jobtitle':'.wb-name').click();
  await page.getByRole('dialog').getByRole('button',{name:/^ลบงาน/}).first().click();
  await page.getByRole('button',{name:/^(ยืนยัน|ลบ|ตกลง)/}).last().click();
  await expect(page.locator('[data-job-id="k2"]')).toHaveCount(0);
  expect(await seen()).toEqual(before);
  // Read again from the server, on this or any other device.
  await expect.poll(()=>saved.filter(change=>change.table==='cashflow_jobs'&&change.op==='set'&&change.data.photo).length).toBeGreaterThanOrEqual(many.length);
  // The deletion too: a slow machine reloaded before it was sent, and read the job back (GitHub, 2027-01-02).
  await expect.poll(()=>saved.some(change=>change.table==='cashflow_jobs'&&change.op==='delete'&&change.id==='k2')).toBe(true);
  await page.reload();
  await expect(row('k13')).toBeAttached();
  await expect(page.locator('[data-job-id="k2"]')).toHaveCount(0);
  expect(await seen()).toEqual(before);
 });
