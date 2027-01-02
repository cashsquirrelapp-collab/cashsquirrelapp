import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// งาน and ตารางงาน as one page (owner, 2026-12-19: "เอาตารางตรงนั้น ... มาใส่ตรงนี้เลย แล้วก็ให้มันสามารถปรับเป็นบอร์ด ... เป็นปฏิทินได้ด้วย ก็คือเอามารวมกับงาน
// นั่นแหละ", "แต่ทำให้มันดูง่ายนะเว้ย"): one line in the menu, one switch with ตาราง บอร์ด ปฏิทิน ไทม์ไลน์ in the same place on each, and a table of five columns changed where it is.
const user={adminLevel:'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,post:string,pay:string,over:object={})=>({id,name,value:5000,received:0,pending:5000,client:'ร้านตัวอย่าง',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:false,...over});
const PARTS=[{id:'p-1',name:'คลิป 1',stage:'st-d3'},{id:'p-2',name:'คลิป 2',date:'2026-12-22'},{id:'p-3',name:'คลิป 3',sent:true}];
const JOBS=[
 job('j1','คลิปรีวิวครีมกันแดด','2026-12-20','2026-12-27',{workStage:'st-d3'}),
 job('j2','บ้านเดี่ยวหลังมุม ใกล้รถไฟฟ้า','2026-12-22','2026-12-29',{value:120000,pending:120000,client:'ลูกค้าตัวอย่าง'}),
 job('lot','แพ็กเกจคลิปสั้น','2026-12-24','2026-12-31',{value:45000,pending:45000,workStage:'st-d1',parts:PARTS}),
 job('sent','โลโก้ร้านกาแฟ','2026-12-01','2026-12-18',{isPosted:true}),
 job('next','วิดีโอแนะนำร้าน','2027-02-15','2027-02-22'),
];
const STAGES=[['st-d1','ดราฟ 1'],['st-d2','ดราฟ 2'],['st-d3','ดราฟ 3']].map(([id,label],tone)=>({id,label,tone}));

async function open(page:Page,width:number,height:number,path:string,{dark=false,stages=STAGES as unknown[],jobs=JOBS as any[],columns=[] as unknown[]}={}){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/vault',{files:[]}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const)await page.route(p,r=>r.fulfill({json:j}));
 const saved:any[]=[];
 await page.route('**/api/data*',async r=>{
  if(r.request().method()==='POST'){saved.push(...r.request().postDataJSON().changes);return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{snapshot:{jobs,expenses:[],goals:[],invoices:[],
   settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',workStages:stages,jobColumns:columns},
   statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],
   notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:'U1'},avatar_data_url:null,issuer_profile:null},
   versions:{cashflow_jobs:Object.fromEntries(jobs.map(item=>[item.id,1])),cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
   subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.addInitScript(([email,isDark])=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');if(isDark)localStorage.setItem('cashflow_theme_pref',JSON.stringify({mode:'dark',darkFrom:'18:00',lightFrom:'06:00',asked:true}));},[user.email,dark] as const);
 await page.setViewportSize({width,height});
 await page.goto(path);
 return saved;
}
const lastJob=(saved:any[],id:string)=>saved.filter(c=>c.table==='cashflow_jobs'&&c.id===id).at(-1)?.data;
const lastSettings=(saved:any[])=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data;
const row=(page:Page,id:string)=>page.locator(`[data-job-id="${id}"]:visible`).first();
const noSideScroll=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const shot=async(page:Page,name:string)=>{if(process.env.SHOTS){await page.waitForTimeout(600);await page.screenshot({path:`${process.env.SHOTS}/${name}.png`});}};
// The little message at the top is gone.
const calm=async(page:Page)=>{for(const close of await page.locator('.app-toast').getByRole('button',{name:/ปิด/}).all())await close.click().catch(()=>{});await expect(page.locator('.app-toast')).toHaveCount(0);};
// What a closed disclosure holds is not drawn, so it overlaps nothing.
const clear=async(page:Page)=>{await page.addStyleTag({content:'details:not([open]) > :not(summary){display:none!important}'});await expect.poll(()=>textOverlapIssues(page)).toEqual([]);await noSideScroll(page);};



const views=(page:Page)=>page.getByRole('tablist',{name:'มุมมองงาน'});
const DEVICES=[['computer',1440,900,false],['computer-dark',1440,900,true],['ipad',834,1112,false],['ipad-wide',1180,820,false],['phone',390,844,false],['phone-dark',390,844,true],['phone-small',360,740,false]] as const;
const CLOSED=[job('paid1','ถ่ายภาพเมนูร้านอาหาร','2026-11-10','2026-11-20',{isPosted:true,received:8000,pending:0,value:8000,status:'done',paymentStatus:'paid'}),job('paid2','ออกแบบป้ายร้าน','2026-11-02','2026-11-12',{isPosted:true,received:3000,pending:0,value:3000,status:'done',paymentStatus:'paid'})];
const ALL=[...JOBS,job('tax','งานพิธีกรงานเปิดตัวสินค้าใหม่ประจำไตรมาส ที่ชื่อยาวกว่าช่อง','2026-12-05','2026-12-10',{isPosted:true,value:20000,whtRate:3,whtAmount:600,pending:19400}),...CLOSED];

for(const [name,width,height,dark] of DEVICES)test(`${name}: the four views of งาน, the switch in the same place on each`,async({page})=>{
 await open(page,width,height,'/jobs',{dark,jobs:ALL});
 const phone=name.startsWith('phone');
 const tabs=views(page).getByRole('tab');
 await expect(tabs).toHaveText([phone?'รายการ':'ตาราง','คัมบัง','ปฏิทิน','ไทม์ไลน์']);
 await expect(page.locator('#app-splash')).toHaveCount(0);
 const places:Record<string,{x:number;y:number}>={};
 for(const [at,view] of (['table','board','calendar','timeline'] as const).entries()){
  await tabs.nth(at).click();
  await expect(tabs.nth(at)).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('heading',{name:phone?'งานของฉัน':'งาน',exact:true})).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForTimeout(450);
  const box=(await views(page).boundingBox())!;places[view]={x:Math.round(box.x),y:Math.round(box.y)};
  await shot(page,`m-${view}-${name}`);await clear(page);
  await expect(page).toHaveURL(view==='table'?/\/jobs\//:new RegExp(`/calendar/.*view=${view}`));
 }
 for(const view of ['board','calendar','timeline'])expect(Math.abs(places[view].x-places.table.x)).toBeLessThanOrEqual(1);
 for(const view of phone?[]:['board','calendar','timeline'])expect(Math.abs(places[view].y-places.table.y)).toBeLessThanOrEqual(1);
});

test('computer: one line in the menu, เงินค้างรับ under it, every old link still opens',async({page})=>{
 await open(page,1440,900,'/jobs',{jobs:ALL});
 const menu=page.locator('aside').first();
 await expect(menu.getByRole('button',{name:'งาน',exact:true})).toHaveAttribute('aria-current','page');
 await expect(menu.getByRole('button',{name:'ปฏิทิน',exact:true})).toHaveCount(0);
 await expect(menu.getByRole('button',{name:'ตารางงาน',exact:true})).toHaveCount(0);
 await expect(menu.getByRole('button',{name:'เงินค้างรับ',exact:true})).toBeVisible();
 await views(page).getByRole('tab',{name:'คัมบัง'}).click();
 await expect(menu.getByRole('button',{name:'งาน',exact:true})).toHaveAttribute('aria-current','page');
 // back to the table with the browser's own button, and with the menu
 await page.goBack();
 await expect(views(page).getByRole('tab',{name:'ตาราง'})).toHaveAttribute('aria-selected','true');
 await views(page).getByRole('tab',{name:'ไทม์ไลน์'}).click();
 await menu.getByRole('button',{name:'งาน',exact:true}).click();
 await expect(page.getByTestId('work-table')).toBeVisible();
 for(const [path,tab] of [['/calendar','ปฏิทิน'],['/calendar?view=board','คัมบัง'],['/calendar?view=timeline','ไทม์ไลน์'],['/calendar?view=table','ตาราง']]){
  await page.goto(path);
  await expect(views(page).getByRole('tab',{name:tab})).toHaveAttribute('aria-selected','true');
 }
 await expect(page).toHaveURL(/\/jobs\//);
});

for(const [name,width,height] of [['computer',1440,900],['ipad',834,1112]] as const)test(`${name}: the table is what is still to be done, the closed jobs under one line`,async({page})=>{
 const saved=await open(page,width,height,'/jobs',{jobs:ALL});
 const rows=page.getByTestId('table-row');
 // work by its day, a job of next February too, then the money by its due day
 await expect.poll(()=>rows.evaluateAll(list=>list.map(item=>(item as HTMLElement).dataset.job))).toEqual(['j1','j2','lot','next','tax','sent']);
 await expect(row(page,'tax')).toContainText('เลย 2 วัน');await expect(row(page,'sent')).toContainText('ครบ 18 ธ.ค.');
 await expect(row(page,'tax')).toContainText('หัก 3% รับ ฿19,400');
 const fold=page.getByTestId('closed-jobs');
 await expect(fold).toHaveText('ปิดงานแล้ว 2 งาน');
 await fold.click();
 await expect(rows).toHaveCount(8);
 await shot(page,`m-closed-${name}`);await clear(page);
 await fold.click();await expect(rows).toHaveCount(6);
 // paid where it stands: the row does not leave from under the pointer
 await row(page,'sent').getByRole('button',{name:/^การรับเงินของ/}).click();
 await page.getByRole('dialog').getByRole('button',{name:/^รับเงินครบ/}).first().click();
 await expect(row(page,'sent')).toContainText('รับเงินครบ');
 await expect.poll(()=>lastJob(saved,'sent')?.pending).toBe(0);
 await expect(rows).toHaveCount(6);
 // looked for, the closed ones are found as well
 await page.getByLabel('ค้นหางาน').fill('ป้าย');
 await expect(rows).toHaveCount(1);await expect(fold).toHaveCount(0);
 await page.getByRole('button',{name:'ล้างคำค้นหา'}).click();
 await expect(fold).toHaveText('ปิดงานแล้ว 3 งาน');await expect(rows).toHaveCount(5);
 const tab=(label:RegExp)=>page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:label});
 await tab(/^รอรับเงิน/).click();await expect(rows).toHaveCount(1);await expect(tab(/^รอรับเงิน/)).toContainText('฿19,400');
 await tab(/^ปิดงานแล้ว/).click();await expect(rows).toHaveCount(3);
});

for(const [name,width,height] of [['computer',1440,900],['ipad',834,1112]] as const)test(`${name}: every cell is changed where it is, and a job is typed into the last row`,async({page})=>{
 const saved=await open(page,width,height,'/jobs',{jobs:ALL});
 const client=row(page,'j2').getByLabel(/^ลูกค้าของ/);
 await client.fill('บ้านใหม่');await client.press('Enter');
 await expect.poll(()=>lastJob(saved,'j2')?.client).toBe('บ้านใหม่');
 const value=row(page,'j1').getByLabel(/^มูลค่างานของ/);
 await value.click();await value.fill('7500');await value.press('Enter');
 await expect.poll(()=>lastJob(saved,'j1')?.value).toBe(7500);
 await row(page,'j2').getByLabel(/^กำหนดส่งของ/).fill('2026-12-23');
 await expect.poll(()=>lastJob(saved,'j2')?.postDate).toBe('2026-12-23');
 await row(page,'j2').getByRole('button',{name:/^สถานะของ/}).click();
 await page.getByRole('dialog').getByRole('button',{name:'ดราฟ 2',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j2')?.workStage).toBe('st-d2');
 await page.getByRole('button',{name:'พิมพ์งานใหม่ตรงนี้'}).click();
 const fresh=page.getByTestId('new-job');
 await fresh.getByLabel('ชื่องานใหม่').fill('ถ่ายรูปคอนโด');
 await fresh.getByLabel('ลูกค้าของงานใหม่').fill('คุณตัวอย่าง');
 await fresh.getByLabel('มูลค่าของงานใหม่').fill('4500');
 await shot(page,`m-new-${name}`);await clear(page);
 await fresh.getByRole('button',{name:'บันทึก'}).click();
 await expect(page.getByTestId('table-row').filter({hasText:'ถ่ายรูปคอนโด'})).toBeVisible();
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_jobs'&&c.data?.name==='ถ่ายรูปคอนโด').at(-1)?.data).toMatchObject({client:'คุณตัวอย่าง',value:4500,isPosted:false});
 // the name opens the job's page in the middle of the screen
 await row(page,'j1').getByRole('button',{name:/คลิปรีวิวครีมกันแดด/}).first().click();
 await expect(page.getByTestId('calendar-job-peek')).toBeVisible();
 await page.waitForTimeout(400);await shot(page,`m-peek-${name}`);
});

for(const [name,width,height] of [['computer',1440,900],['ipad',834,1112]] as const)test(`${name}: a heading pressed sorts, up, then down, then as it was`,async({page})=>{
 await open(page,width,height,'/jobs',{jobs:ALL});
 const order=()=>page.getByTestId('table-row').evaluateAll(list=>list.map(item=>(item as HTMLElement).dataset.job));
 const head=page.locator('.wb-tablebox th',{hasText:'จำนวนเงิน'});
 await expect(page.getByTestId('table-row')).toHaveCount(6);const first=await order();
 await head.getByRole('button').click();await expect(head).toHaveAttribute('aria-sort','ascending');
 expect((await order()).at(-1)).toBe('j2');
 await head.getByRole('button').click();await expect(head).toHaveAttribute('aria-sort','descending');
 expect((await order())[0]).toBe('j2');
 await head.getByRole('button').click();await expect(head).toHaveAttribute('aria-sort','none');
 expect(await order()).toEqual(first);
});

test('the move is said once to a person who used ตารางงาน, and not to one who never did',async({page})=>{
 await open(page,1440,900,'/jobs');
 await expect(page.getByTestId('schedule-moved')).toBeVisible();
 await page.getByTestId('schedule-moved').getByRole('button',{name:'ปิด'}).click();
 await expect(page.getByTestId('schedule-moved')).toHaveCount(0);
 await page.reload();await expect(page.getByTestId('work-table')).toBeVisible();
 await expect(page.getByTestId('schedule-moved')).toHaveCount(0);
 await page.evaluate(()=>localStorage.removeItem('krarok_schedule_moved_seen'));
 const other=await page.context().newPage();
 await open(other,1440,900,'/jobs',{stages:[]});
 await expect(other.getByTestId('work-table')).toBeVisible();await expect(other.getByTestId('schedule-moved')).toHaveCount(0);
});

for(const [name,width,height] of [['phone',390,844],['phone-small',360,740]] as const)test(`${name}: the calendar by the month or the week; ปฏิทิน in the bar opens it`,async({page})=>{
 await open(page,width,height,'/jobs',{jobs:ALL});
 await page.getByRole('navigation',{name:'เมนูหลัก'}).getByRole('button',{name:'ปฏิทิน',exact:true}).click();
 await expect(views(page).getByRole('tab',{name:'ปฏิทิน'})).toHaveAttribute('aria-selected','true');
 const span=page.getByRole('group',{name:'ช่วงของปฏิทิน'});
 await span.getByRole('button',{name:'สัปดาห์'}).click();
 await expect(views(page).getByRole('tab',{name:'ปฏิทิน'})).toHaveAttribute('aria-selected','true');
 await expect(page.locator('.ksm-sched-days')).toBeVisible();
 await shot(page,`m-week-${name}`);await clear(page);
 await page.reload();await expect(page.locator('.ksm-sched-days')).toBeVisible();
 await span.getByRole('button',{name:'เดือน'}).click();
 await expect(page.locator('.ksm-sched-cells')).toBeVisible();
 await views(page).getByRole('tab',{name:'รายการ'}).click();
 await expect(page.locator('.ksm-jobcard').first()).toBeVisible();
});

// Owner, 2026-12-23, of paid jobs at กำลังทำ and Draft6 that stood under ปิดงานแล้ว: "บางโปรเจกต์ที่กูปรับสถานะกลับมาเป็นกำลังทำ
// มันไม่เด้งเข้าในหมวดกำลังทำเลย".
const OWN=[{id:'st-brief',label:'รับบรีฟ',tone:0},{id:'st-do',label:'กำลังทำ',tone:7},{id:'st-d6',label:'Draft6',tone:2}];
const IN={received:5000,pending:0,status:'done',paymentStatus:'paid',isPosted:true};
const BACK=[
 job('brief','รีวิวลิปเซรั่ม','2027-01-20','2027-01-27',{workStage:'st-brief'}),
 job('clips','งาน 12 คลิป','2026-12-09','2026-12-11',{...IN,workStage:'st-do',workStageSent:true,parts:[{id:'p-1',name:'คลิป 1',sent:true,sentDate:'2026-12-09'}]}),
 job('d6','วิดีโอเพลงประกอบ','2026-12-09','2026-12-11',{...IN,workStage:'st-d6',workStageSent:true}),
 job('shut','ตัดต่อเบื้องหลัง','2026-12-08','2026-12-10',IN),
 job('shut2','งานละครคุณธรรม','2026-12-07','2026-12-10',{...IN,workStage:'st-d6'}),
];
for(const [name,width,height] of [['computer',1440,900],['ipad',834,1112],['phone',390,844],['phone-small',360,740]] as const)test(`${name}: a closed job set back to a status of the work goes to กำลังทำ at once, its money as it was`,async({page})=>{
 const phone=name.startsWith('phone'),saved=await open(page,width,height,'/jobs',{stages:OWN,jobs:BACK});
 const tab=(label:RegExp)=>page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:label});
 // the two set back before today are there without anything pressed, and nothing is saved by looking
 await expect(tab(/^กำลังทำ/)).toContainText('3');await expect(tab(/^ปิดงาน/)).toContainText('2');
 await page.waitForTimeout(1500);expect(saved.filter(change=>change.table==='cashflow_jobs')).toEqual([]);
 await clear(page);await shot(page,`back-${name}-before`);
 if(phone)await page.setViewportSize({width,height:1900}); // a tall phone, so the list is not scrolled under its sticky top
 const closed=page.getByRole('button',{name:/^ปิดงานแล้ว 2 งาน/});
 if(await closed.count()&&await closed.getAttribute('aria-expanded')==='false')await closed.click();
 await row(page,'shut').evaluate(el=>el.scrollIntoView({block:'nearest'}));await page.waitForTimeout(400);
 await row(page,'shut').getByRole('button',{name:phone?/^เปลี่ยนสถานะงานของงาน/:/^สถานะของ/}).click();
 if(phone)await page.getByRole('menuitemradio',{name:'Draft6',exact:true}).click();else await page.getByRole('dialog').getByRole('button',{name:'Draft6',exact:true}).click();
 await expect(tab(/^กำลังทำ/)).toContainText('4');await expect(tab(/^ปิดงาน/)).toContainText('1');
 await expect.poll(()=>lastJob(saved,'shut')).toMatchObject({workStage:'st-d6',workStageSent:false,isPosted:false,received:5000,pending:0,paymentStatus:'paid',postDate:'2026-12-08',sentBefore:'2026-12-08',payDate:'2026-12-10'});
 const said=page.locator('.app-toast').filter({hasText:'กลับเป็นกำลังทำ'});
 await expect(said).toBeVisible();await noSideScroll(page); // the message lies over the page for a moment; what is under it is looked at once it is gone
await shot(page,`back-${name}-after`);
 await said.getByRole('button',{name:'เลิกทำ'}).click();
 await expect(tab(/^กำลังทำ/)).toContainText('3');
 await expect.poll(()=>lastJob(saved,'shut')).toMatchObject({workStage:null,isPosted:true,received:5000,pending:0,postDate:'2026-12-08',sentBefore:null});
 await calm(page);
 await tab(/^กำลังทำ/).click();
 await expect(row(page,'clips')).toBeVisible();await expect(row(page,'d6')).toBeVisible();await expect(page.locator('[data-job-id="shut"]:visible')).toHaveCount(0);
 await clear(page);await shot(page,`back-${name}`);
});

// Owner, 2026-12-23, of the same two jobs, then in red "15 ธ.ค. · เลย 8 วัน": "มันเลยกำหนดส่งงานยังไงทั้งที่กูส่งแล้ว ... กูแค่ตั้งเตือนไว้ 15 ธันวาเฉยๆ".
const LATE=job('late','ออกแบบเมนูร้านก๋วยเตี๋ยว','2026-12-09','2026-12-16',{workStage:'st-do'});
const REMIND=job('ring','ถ่ายภาพสินค้า','','',{postDate:'',payDate:null,dueDate:null,startDate:'2026-12-08',workStage:'st-do',remindAt:'2026-12-10',remindTime:'09:00',remindKind:'deliver'});
for(const [name,width,height] of [['computer',1440,900],['ipad',834,1112],['phone',390,844],['phone-small',360,740]] as const)test(`${name}: only work never sent is late; work sent before and a reminder's day are not`,async({page})=>{
 const phone=name.startsWith('phone'),saved=await open(page,width,height,'/jobs',{stages:OWN,jobs:[...BACK,LATE,REMIND]});
 await page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:/^กำลังทำ/}).click();
 if(phone)await page.setViewportSize({width,height:2200});
 await expect(row(page,'late')).toContainText(phone?'เลยกำหนดส่งงาน':'เลย 3 วัน');
 for(const id of ['clips','d6','ring']){await expect(row(page,id)).toBeVisible();await expect(row(page,id)).not.toContainText(/เลย|9 ธ.ค./);if(!phone)await expect(row(page,id)).toContainText('ไม่มีกำหนดส่ง');}
 if(phone)await expect(page.getByText('เลยกำหนด 1 งาน')).toBeVisible();
 await clear(page);await shot(page,`late-${name}`);
 // the same on the board, and on the calendar the day it went out is no longer a day to send
 await views(page).getByRole('tab',{name:'คัมบัง'}).click();
 if(phone)await page.getByRole('button',{name:/^กำลังทำ/}).first().click().catch(()=>{});
 await expect(page.locator('.wb-date.is-late:visible')).toHaveCount(1);
 await clear(page);await shot(page,`late-board-${name}`);
 expect(saved.filter(change=>change.table==='cashflow_jobs')).toEqual([]);
});

test('computer: a new day given to work sent before is a deadline again, and can be taken off',async({page})=>{
 const saved=await open(page,1440,900,'/jobs',{stages:OWN,jobs:BACK});
 await row(page,'d6').locator('[data-cell="post"] input[type="date"]').fill('2026-12-11');
 await expect.poll(()=>lastJob(saved,'d6')).toMatchObject({postDate:'2026-12-11',sentBefore:null,isPosted:false,received:5000,pending:0,payDate:'2026-12-11'});
 await expect(row(page,'d6')).toContainText('เลย 1 วัน');
 await row(page,'d6').getByRole('button',{name:/วิดีโอเพลงประกอบ/}).first().click();
 await expect(page.getByRole('dialog')).toBeVisible();
});
