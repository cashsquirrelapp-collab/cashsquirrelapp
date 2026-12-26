import { test, expect, type Locator, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// Taking things out one at a time (owner, 2026-12-19: "ลบทีละรายการได้ด้วยโดยการคลิกขวา ในมือถือก็มีปุ่มกา ... ลบเป็นรายคลิปรายย่อย ลบได้หมด
// ทุกๆอย่าง ... ไม่ว่าจะกดเข้าไปช่องไหนก็แล้วแต่"): the right button on computers, a ✕ on phones.
const user={adminLevel:'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,post:string,pay:string,over:object={})=>({id,name,value:5000,received:0,pending:5000,client:'ร้านตัวอย่าง',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:false,...over});
const JOBS=[
 job('j1','คลิปรีวิวครีมกันแดด','2026-12-14','2026-12-21',{workStage:'st-d1',value:5800,pending:5800,whtRate:3,extras:[{id:'ex-road',name:'ค่าเดินทาง',price:800,free:0,count:1}]}),
 job('lot','แพ็กเกจคลิปสั้น','2027-01-05','2027-01-12',{value:45000,pending:45000,workStage:'st-d1',parts:[{id:'p-1',name:'คลิป 1',stage:'st-d4',date:'2026-12-16'},{id:'p-2',name:'คลิป 2',date:'2026-12-17'},{id:'p-3',name:'คลิป 3'}]}),
 job('late','วิดีโอแนะนำร้าน','2026-12-01','2026-12-08',{workStage:'st-d4',isPosted:true}),
];
const STAGES=[['st-d1','ดราฟ 1'],['st-d4','ดราฟ 4']].map(([id,label],tone)=>({id,label,tone}));
const APPOINTMENTS=[
 {id:'apt-meet01',title:'ประชุมลูกค้า',date:'2026-12-15',start:'14:00',end:null,place:'สยาม',remindBefore:30,remindAt:'2026-12-15',remindTime:'13:30'},
 {id:'apt-week01',title:'ส่งรายงานประจำสัปดาห์',date:'2026-12-14',start:'09:00',end:null,remindBefore:null,repeat:{days:[1],until:null}},
];
const FILE={id:'22222222-2222-4222-8222-222222222222',kind:'other',fileName:'สัญญา.pdf',mimeType:'application/pdf',sizeBytes:120000,jobId:'j1',jobName:'คลิปรีวิวครีมกันแดด',client:null,createdAt:'2026-12-11T00:00:00Z'};

// Many things are taken out in one sitting.
test.setTimeout(90_000);

async function open(page:Page,width:number,height:number,path:string,dark=false){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 const saved:any[]=[],gone:string[]=[];
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const) await page.route(p,r=>r.fulfill({json:j}));
 await page.route('**/api/vault*',r=>{if(r.request().method()==='GET')return r.fulfill({json:{files:gone.length?[]:[FILE]}});gone.push(r.request().url()+(r.request().postData()??''));return r.fulfill({json:{ok:true}});});
 await page.route('**/api/data*',async r=>{
  if(r.request().method()==='POST'){saved.push(...r.request().postDataJSON().changes);return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{snapshot:{jobs:JOBS,expenses:[],goals:[],invoices:[],
   settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',workStages:STAGES,appointments:APPOINTMENTS,workTemplates:[{id:'wt-open',name:'งานเปิดตัว',pieces:['สคริปต์','ถ่าย','ตัดต่อ']}]},
   statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],
   notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:'U1'},avatar_data_url:null,issuer_profile:null},
   versions:{cashflow_jobs:Object.fromEntries(JOBS.map(item=>[item.id,1])),cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
   subscription:{status:'active',current_period_end:'2027-01-01T00:00:00Z'}}});
 });
 await page.addInitScript(([email,isDark])=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');if(isDark)localStorage.setItem('cashflow_theme_pref',JSON.stringify({mode:'dark',darkFrom:'18:00',lightFrom:'06:00',asked:true}));},[user.email,dark] as const);
 await page.setViewportSize({width,height});
 await page.goto(path);
 return {saved,gone};
}
const lastJob=(saved:any[],id:string)=>saved.filter(c=>c.table==='cashflow_jobs'&&c.id===id).at(-1)?.data;
const lastSettings=(saved:any[])=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data;
const card=(page:Page,id:string)=>page.locator(`[data-testid="board-card"][data-job="${id}"]`);
const menu=(page:Page)=>page.getByTestId('remove-menu');
const right=async(page:Page,on:Locator,choice:string,position?:{x:number;y:number})=>{await on.click({button:'right',position});await menu(page).getByRole('button',{name:choice,exact:true}).click();};
const sure=(page:Page)=>page.getByRole('dialog',{name:/^ตัวเลือกของ/}).getByRole('button',{name:'ลบ',exact:true});
const asked=(page:Page)=>page.getByRole('dialog',{name:'ยืนยันการลบงาน'});
const noSideScroll=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
// On phones a press may scroll the page under its pinned header, which hides what went there: measured from the top.
const clear=async(page:Page)=>{await expect.poll(async()=>{if((page.viewportSize()?.width??0)<744)await page.locator('#main-content').evaluate(el=>el.scrollTo(0,0));return textOverlapIssues(page);}).toEqual([]);await noSideScroll(page);};
const shot=async(page:Page,name:string)=>{if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/${name}.png`});};
// The ✕ stands on the line it takes out, never on one of its own.
// Measured in one go: the sheet may still be sliding up.
const onLine=(row:Locator,words:string)=>expect.poll(()=>row.evaluate((el,said)=>{
 const name=[...el.querySelectorAll('*')].find(one=>!one.children.length&&one.textContent===said)!.getBoundingClientRect(),x=el.querySelector('.wb-x')!.getBoundingClientRect(),all=el.getBoundingClientRect();
 return {after:x.left>=name.right-1,level:x.top<name.bottom&&x.bottom>name.top,atEnd:x.right>all.right-30};
},words)).toEqual({after:true,level:true,atEnd:true});
const calm=async(page:Page)=>{for(const close of await page.locator('.app-toast').getByRole('button',{name:/ปิด/}).all())await close.click({timeout:1000}).catch(()=>{});await expect(page.locator('.app-toast')).toHaveCount(0);};

test('computer: a right click takes out a card, whichever cell of the table is pressed, or only what is in that cell',async({page})=>{
 const {saved}=await open(page,1440,900,'/calendar?view=board');
 await expect(page.locator('.wb-x').first()).toBeHidden(); // the ✕ is for where there is no right button
 await card(page,'j1').click({button:'right'});
 await expect(menu(page)).toBeVisible();await clear(page);await shot(page,'remove-card');
 // nothing opened behind it, and Escape leaves everything as it was
 await expect(page.getByTestId('calendar-job-peek')).toHaveCount(0);
 await page.keyboard.press('Escape');await expect(menu(page)).toHaveCount(0);
 await right(page,card(page,'j1'),'ลบงาน');
 await asked(page).getByRole('button',{name:/ยกเลิก/}).click();
 await expect(card(page,'j1')).toHaveCount(1);
 // a status, by its heading; its jobs stay
 await right(page,page.locator('.wb-col[data-stage="st-d4"] > header'),'ลบสถานะ');
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.id)).toEqual(['st-d1']);
 // The table is opened from the view switch, not by loading the page again: after a second load the test clock's
 // performance.now runs ahead of the page's animation timeline, so a closed notification's exit never ends.
 await page.getByRole('tab',{name:'ตาราง',exact:true}).click();
 const row=page.locator('[data-testid="table-row"][data-job="j1"]'),cells=row.locator('td');
 await expect(row).toBeVisible();
 const count=await cells.count();expect(count).toBeGreaterThanOrEqual(6);
 for(let i=0;i<count;i++){
  await cells.nth(i).click({button:'right'});
  await expect(menu(page).getByRole('button',{name:'ลบงาน'})).toBeVisible();
  if(i===2){await clear(page);await shot(page,'remove-table-cell');}
  await page.keyboard.press('Escape');await expect(menu(page)).toHaveCount(0);
 }
 await right(page,row.locator('[data-cell="client"]'),'ล้างชื่อลูกค้า');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({client:'',value:5800});
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.client).toBe('ร้านตัวอย่าง');
 await right(page,row.locator('[data-cell="stage"]'),'ล้างสถานะ');
 await expect.poll(()=>lastJob(saved,'j1')?.workStage??null).toBeNull();
 await calm(page);
 await right(page,row.locator('[data-cell="post"]'),'เอาวันออก');
 await expect.poll(()=>lastJob(saved,'j1')?.postDate||'').toBe('');
 await calm(page);
 await right(page,row.locator('.wb-name'),'ลบงาน');
 await asked(page).getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect(row).toHaveCount(0);
 await expect(page.getByTestId('table-row')).not.toHaveCount(0);
});

test('computer: on the job itself: one clip, one charge, one file, one field, then the saved set',async({page})=>{
 const {saved,gone}=await open(page,1440,900,'/calendar?view=board');
 await card(page,'lot').click();
 const box=page.getByTestId('calendar-job-peek'),part=(name:string)=>box.getByTestId('job-part').filter({hasText:name});
 await part('คลิป 2').click({button:'right',position:{x:60,y:18}});
 await expect(menu(page)).toBeVisible();await clear(page);await shot(page,'remove-clip');
 await menu(page).getByRole('button',{name:'ลบงานย่อย'}).click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1','p-3']);
 await expect.poll(()=>lastJob(saved,'lot')?.value).toBe(45000);
 await box.getByRole('button',{name:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1','p-2','p-3']);
 await right(page,part('คลิป 1').locator('.wb-part-day'),'เอาวันออก');
 await expect.poll(()=>lastJob(saved,'lot')?.parts[0].date??null).toBeNull();
 // on the board of the clips, and on a clip's own page
 await box.getByRole('button',{name:'คัมบัง'}).click();
 await right(page,card(page,'p-3'),'ลบงานย่อย');
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1','p-2']);
 await card(page,'p-2').click();
 await right(page,box.getByTestId('part-page').getByLabel('ชื่องาน',{exact:true}),'ลบงานย่อย');
 await sure(page).click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1']);
 await box.getByRole('button',{name:'เพิ่มงานย่อย'}).first().click();
 await right(page,box.getByRole('button',{name:/^งานเปิดตัว/}),'ลบชุดงานย่อย');
 await sure(page).click();
 await expect.poll(()=>lastSettings(saved)?.workTemplates).toEqual([]);
 await page.keyboard.press('Escape');
 await box.getByRole('button',{name:'ปิด',exact:true}).click();await expect(box).toHaveCount(0);
 await card(page,'j1').click();
 await right(page,box.getByTestId('job-extras').locator('li').filter({hasText:'ค่าเดินทาง'}),'ลบรายการนี้',{x:200,y:20});
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5000,pending:4850}); // 3% withheld
 await right(page,box.locator('.wb-prop').filter({hasText:'หัก ณ ที่จ่าย'}),'ล้างอัตราหัก ณ ที่จ่าย');
 await expect.poll(()=>lastJob(saved,'j1')?.whtRate||0).toBe(0);
 await expect.poll(()=>lastJob(saved,'j1')?.pending).toBe(5000);
 const client=box.getByLabel('ลูกค้า',{exact:true});
 await right(page,client,'ล้างชื่อลูกค้า');
 await expect(client).toHaveValue('');await expect(client).not.toBeFocused();
 await right(page,box.getByTestId('job-files').locator('li'),'ลบไฟล์');
 await page.getByRole('dialog',{name:'ลบไฟล์นี้?'}).getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect.poll(()=>gone.length).toBe(1);
 await expect(box.getByTestId('job-files').locator('li')).toHaveCount(0);
 // a field being typed in keeps the browser's own list
 await client.click();await client.click({button:'right'});
 await expect(menu(page)).toHaveCount(0);
});

test('computer: on the calendar and the timeline: an appointment, one that repeats, a clip, a job',async({page})=>{
 const {saved}=await open(page,1440,1000,'/calendar?view=calendar');
 const meeting=page.getByTestId('calendar-appointment').filter({hasText:'ประชุมลูกค้า'});
 await meeting.click({button:'right'});await clear(page);await shot(page,'remove-appointment');
 await menu(page).getByRole('button',{name:'ลบนัด'}).click();
 await expect(meeting).toHaveCount(0);
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).click();
 await expect(meeting).toHaveCount(1);await calm(page);
 // every time of one that repeats goes with it, so it is asked first
 const weekly=page.getByTestId('calendar-appointment').filter({hasText:'ส่งรายงานประจำสัปดาห์'});
 await right(page,weekly.first(),'ลบนัด');
 await expect(page.getByText('ลบ ส่งรายงานประจำสัปดาห์ ทุกครั้งที่นัดซ้ำหรือไม่')).toBeVisible();
 await sure(page).click();
 await expect(weekly).toHaveCount(0);await calm(page);
 await right(page,page.locator('[data-day="2026-12-17"] .wb-daycard'),'ลบงานย่อย');
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1','p-3']);
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts.length).toBe(3);await calm(page);
 await right(page,page.locator('[data-day="2026-12-14"] .wb-daycard').filter({hasText:'คลิปรีวิวครีมกันแดด'}),'เอาวันออก');
 await expect.poll(()=>lastJob(saved,'j1')?.postDate||'').toBe('');
 await page.goto('/calendar?view=timeline');
 await right(page,page.getByText('วิดีโอแนะนำร้าน').first(),'ลบงาน');
 await asked(page).getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect(page.getByText('วิดีโอแนะนำร้าน')).toHaveCount(0);
});

for(const [name,width,dark] of [['phone',390,false],['phone-small',320,false],['phone-dark',390,true]] as const)test(`${name}: a ✕ on each card, clip, charge, file and appointment, large enough for a finger`,async({page})=>{
 const {saved,gone}=await open(page,width,844,'/calendar?view=board',dark);
 const big=async()=>{for(const x of await page.locator('.wb-x:visible').all()){const at=(await x.boundingBox())!;expect(Math.round(at.width)).toBeGreaterThanOrEqual(44);expect(Math.round(at.height)).toBeGreaterThanOrEqual(44);}};
 await expect(card(page,'j1')).toBeVisible();await big();await clear(page);await shot(page,`remove-board-${name}`);
 await page.getByRole('button',{name:'ลบ คลิปรีวิวครีมกันแดด'}).click();
 await asked(page).getByRole('button',{name:/ยกเลิก/}).click();
 await card(page,'lot').locator('.wb-card-open').click();
 const sheet=page.locator('.ksm-peek');
 await sheet.getByTestId('job-parts').scrollIntoViewIfNeeded();
 await expect(sheet.getByTestId('job-part')).toHaveCount(3);await big();await clear(page);await shot(page,`remove-clips-${name}`);
 await onLine(sheet.getByTestId('job-part').nth(1),'คลิป 2');
 // asked first, for a finger slips; ยกเลิก leaves it
 await sheet.getByRole('button',{name:'ลบ คลิป 2'}).click();
 await page.getByRole('dialog',{name:/^ตัวเลือกของ/}).getByRole('button',{name:'ยกเลิก'}).click();
 await expect(sheet.getByTestId('job-part')).toHaveCount(3);
 await sheet.getByRole('button',{name:'ลบ คลิป 2'}).click();
 await expect(page.getByText('ลบ คลิป 2 พร้อมบรีฟหรือไม่')).toBeVisible();await shot(page,`remove-clip-sure-${name}`);
 await sure(page).click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1','p-3']);
 if(name!=='phone')return;
 await page.goto('/calendar?view=board');
 await card(page,'j1').locator('.wb-card-open').click();
 await expect(sheet.getByTestId('job-extras')).toContainText('ค่าเดินทาง');await big();await clear(page);await shot(page,'remove-fields-phone');
 const extra=sheet.getByTestId('job-extras').locator('li').first();
 await extra.scrollIntoViewIfNeeded();await onLine(extra,'ค่าเดินทาง');await shot(page,'remove-extra-phone');
 await sheet.getByRole('button',{name:'ล้างชื่อลูกค้า'}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.client).toBe('');
 await sheet.getByRole('button',{name:'ลบ ค่าเดินทาง'}).click();await sure(page).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5000});
 await sheet.getByTestId('job-files').scrollIntoViewIfNeeded();await clear(page);await shot(page,'remove-file-phone');
 await sheet.getByRole('button',{name:'ลบ สัญญา.pdf'}).click();
 await page.getByRole('dialog',{name:'ลบไฟล์นี้?'}).getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect.poll(()=>gone.length).toBe(1);
});

test('phone: the week, the month and ไทม์ไลน์ have the ✕ too',async({page})=>{
 const {saved}=await open(page,390,844,'/calendar?view=calendar');
 const switchTo=(view:string)=>page.getByRole('tablist',{name:'มุมมองงาน'}).getByRole('tab',{name:view}).click();
 await page.getByRole('group',{name:'ช่วงของปฏิทิน'}).getByRole('button',{name:'สัปดาห์'}).click();
 await page.getByRole('button',{name:'สัปดาห์ถัดไป'}).click();
 const list=page.locator('.ksm-sched-list');
 await expect(list.getByText('ประชุมลูกค้า')).toBeVisible();await clear(page);await shot(page,'remove-list-phone');
 await list.getByRole('button',{name:'ลบ ประชุมลูกค้า'}).click();await sure(page).click();
 await expect(list.getByText('ประชุมลูกค้า')).toHaveCount(0);
 await expect.poll(()=>lastSettings(saved)?.appointments?.map((a:any)=>a.id)).toEqual(['apt-week01']);
 await calm(page);
 await list.getByRole('button',{name:/^ลบ .*คลิป 1/}).click();await sure(page).click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-2','p-3']);
 await calm(page);
 await switchTo('ไทม์ไลน์');
 const timeline=page.getByTestId('phone-timeline');
 await expect(timeline.getByText('วิดีโอแนะนำร้าน').first()).toBeVisible();await clear(page);await shot(page,'remove-timeline-phone');
 await timeline.getByRole('button',{name:'ลบ วิดีโอแนะนำร้าน'}).first().click();
 await asked(page).getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await expect(timeline.getByText('วิดีโอแนะนำร้าน')).toHaveCount(0);
});

test.describe('iPad',()=>{
 test.use({hasTouch:true,isMobile:true});
 for(const [name,width,height] of [['ipad',1180,820],['ipad-upright',820,1180]] as const)test(`${name}: no right button, so the ✕ is there in the table, on the board and on each clip`,async({page})=>{
  const {saved}=await open(page,width,height,'/calendar?view=table');
  const row=page.locator('[data-testid="table-row"][data-job="j1"]');
  await expect(row.locator('.wb-x')).toBeVisible();await expect(page.locator('.wb-mouse').first()).toBeHidden();
  await clear(page);await shot(page,`remove-table-${name}`);
  await row.locator('.wb-x').tap();
  await asked(page).getByRole('button',{name:/ยกเลิก/}).tap();
  await page.goto('/calendar?view=board');
  await expect(card(page,'lot').locator('.wb-x')).toBeVisible();await clear(page);
  await card(page,'lot').locator('.wb-card-open').tap();
  const box=page.getByTestId('calendar-job-peek');
  await box.getByTestId('job-parts').scrollIntoViewIfNeeded();
  await expect(box.getByTestId('job-part').first().locator('.wb-x')).toBeVisible();
  await expect.poll(()=>box.evaluate(el=>{let o=1;for(let e:Element|null=el;e;e=e.parentElement)o*=Number(getComputedStyle(e).opacity);return o;})).toBe(1);await clear(page);await shot(page,`remove-clips-${name}`);
  await onLine(box.getByTestId('job-part').nth(1),'คลิป 2');
  await box.getByRole('button',{name:'ลบ คลิป 2'}).tap();await sure(page).tap();
  await expect.poll(()=>lastJob(saved,'lot')?.parts.map((p:any)=>p.id)).toEqual(['p-1','p-3']);
  await box.getByRole('button',{name:'ปิด',exact:true}).tap();await expect(box).toHaveCount(0);
  await card(page,'j1').locator('.wb-card-open').tap();
  const extra=box.getByTestId('job-extras').locator('li').first();
  await extra.scrollIntoViewIfNeeded();await onLine(extra,'ค่าเดินทาง');
  await onLine(box.getByTestId('job-files').locator('li').first(),'สัญญา.pdf');
  await clear(page);await shot(page,`remove-fields-${name}`);
 });
});
