import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// ตารางงาน as a board, a table, a job's page with its brief and files, and the phone timeline (owner, 2026-12-18:
// "มี flowboard แบบนี้ … จะได้เห็นสถานะด้วย … ดราฟไหน ดราฟ2 ดราฟ3 ดราฟ4 approve แล้วหรือยัง", "เอาไทม์ไลน์กูกลับคืนมา").
const user={adminLevel:'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,post:string,pay:string,posted:boolean,over:object={})=>({id,name,value:5000,received:0,pending:5000,client:'แบรนด์ บี',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:posted,...over});
const JOBS=[
 job('j1','คลิปรีวิวสกินแคร์','2026-12-16','2026-12-23',false,{note:'คลิป 60 วิ เน้นเนื้อครีม\nhttps://drive.google.com/drive/folders/abc',workStage:'st-d1',client:'บริษัท ความงามดีมาก จำกัด'}),
 job('j2','ถ่ายภาพสินค้าคอลเลกชันฤดูหนาวสำหรับร้านออนไลน์','2026-12-10','2026-12-17',false,{value:18500,pending:18500,workStage:'st-brief'}),
 job('j3','ตัดต่อวิดีโอองค์กร','2026-12-20','2027-01-19',false,{value:42000,received:12000,pending:30000}),
 job('j4','โลโก้ร้านกาแฟ','2026-12-01','2027-02-08',true,{value:7000,pending:7000}),
 job('j5','งานที่รับเงินแล้ว','2026-11-20','2026-12-02',true,{received:5000,pending:0,paymentStatus:'paid',status:'done',receivedDate:'2026-12-02'}),
];
// What this person added; another trade has its own words.
const STAGES=[['st-brief','รับบรีฟ'],['st-cut','กำลังตัด'],['st-d1','ดราฟ 1'],['st-d2','ดราฟ 2'],['st-ok','Approve']].map(([id,label],tone)=>({id,label,tone}));
const FILE={id:'22222222-2222-4222-8222-222222222222',kind:'other',fileName:'บรีฟจากลูกค้า.pdf',mimeType:'application/pdf',sizeBytes:120000,jobId:'j1',jobName:'คลิปรีวิวสกินแคร์',client:null,createdAt:'2026-12-11T03:00:00Z'};

// Where a hand lets go: near the column's top. Aimed at its middle, a column taller than the screen is scrolled to while the button is held, and no drag starts.
const NEAR_TOP={targetPosition:{x:120,y:90}};
async function open(page:Page,width:number,height:number,path='/calendar?view=board',dark=false,workStages:unknown=STAGES){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/vault',{files:[FILE]}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const) await page.route(p,r=>r.fulfill({json:j}));
 const saved:any[]=[];
 await page.route('**/api/data*',async r=>{
  if(r.request().method()==='POST'){saved.push(...r.request().postDataJSON().changes);return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{snapshot:{jobs:JOBS,expenses:[],goals:[],invoices:[],
   settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',...(workStages?{workStages}:{})},
   statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],
   notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:'U1'},avatar_data_url:null,issuer_profile:null},
   versions:{cashflow_jobs:Object.fromEntries(JOBS.map(item=>[item.id,1])),cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
   subscription:{status:'active',current_period_end:'2099-01-01T00:00:00Z'}}});
 });
 await page.addInitScript(([email,isDark])=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');if(isDark)localStorage.setItem('cashflow_theme_pref',JSON.stringify({mode:'dark',darkFrom:'18:00',lightFrom:'06:00',asked:true}));},[user.email,dark] as const);
 await page.setViewportSize({width,height});
 await page.goto(path);
 return saved;
}
const lastJob=(saved:any[],id:string)=>saved.filter(c=>c.table==='cashflow_jobs'&&c.id===id).at(-1)?.data;
const lastSettings=(saved:any[])=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data;
// The little message at the top is gone, and the page is at its start: what scrolled under the pinned header is hidden there.
async function calm(page:Page){
 for(const close of await page.locator('.app-toast').getByRole('button',{name:/ปิด/}).all())await close.click().catch(()=>{});
 await expect(page.locator('.app-toast')).toHaveCount(0);
}
/** No words over each other with the page at its start, once any scrolling of its own has ended. */
const clearFromTop=(page:Page)=>expect.poll(async()=>{await page.locator('#main-content').evaluate(el=>el.scrollTo(0,0));return textOverlapIssues(page);}).toEqual([]);
const column=(page:Page,stage:string)=>page.locator(`.wb-col[data-stage="${stage}"]`);
const noSideScroll=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const shot=async(page:Page,name:string)=>{if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/${name}.png`});};

test('computer: the board shows each job in its stage; dragging moves it with เลิกทำ; its page has the brief, its links and files',async({page})=>{
 const saved=await open(page,1440,900);
 await expect(page.getByRole('tab',{name:'คัมบัง'})).toHaveAttribute('aria-selected','true');
 await expect(column(page,'st-d1').getByTestId('board-card')).toContainText('คลิปรีวิวสกินแคร์');
 await expect(column(page,'st-brief').getByTestId('board-card')).toContainText('เลย 2 วัน');
 await expect(column(page,'none').getByTestId('board-card')).toContainText('ตัดต่อวิดีโอองค์กร');
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'board-computer');
 await column(page,'st-d1').getByTestId('board-card').dragTo(column(page,'st-cut'),NEAR_TOP);
 await expect(column(page,'st-cut').getByTestId('board-card')).toContainText('คลิปรีวิวสกินแคร์');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({workStage:'st-cut',isPosted:false,postDate:'2026-12-16',pending:5000});
 await page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).first().click();
 await expect(column(page,'st-d1').getByTestId('board-card')).toContainText('คลิปรีวิวสกินแคร์');

 await column(page,'st-d1').getByTestId('board-card').getByText('คลิปรีวิวสกินแคร์').click();
 const side=page.getByRole('dialog',{name:/คลิปรีวิวสกินแคร์/});
 await expect(side.getByTestId('job-files')).toContainText('บรีฟจากลูกค้า.pdf');
 await expect(side.getByRole('link',{name:/drive\.google\.com/})).toHaveAttribute('href','https://drive.google.com/drive/folders/abc');
 const brief=side.getByTestId('job-brief');
 const before=(await brief.boundingBox())!.height;
 await brief.fill(Array.from({length:16},(_,i)=>`ข้อ ${i+1} รายละเอียดของงาน`).join('\n'));
 expect((await brief.boundingBox())!.height).toBeGreaterThan(before+60); // it grows, no scrolling inside
 const narrow=(await side.boundingBox())!.width;
 await side.getByRole('button',{name:'ขยายเต็มจอ'}).click();
 await expect.poll(async()=>(await side.boundingBox())!.width).toBeGreaterThan(narrow+200);
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.waitForTimeout(400);
 await shot(page,'job-page-wide');
 // kept as it is typed (owner, 2026-12-19: "ไม่ต้องให้กูกดเสียเวลา")
 await expect.poll(()=>lastJob(saved,'j1')?.note).toContain('ข้อ 16');
 // the status in its list: opened beside the field, chosen with one press
 await side.getByRole('button',{name:/^สถานะของ คลิปรีวิวสกินแคร์/}).click();
 await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name:'Approve',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'เลือกสถานะ'})).toHaveCount(0);
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-ok');
});

test('computer: it starts with no statuses; a typed name stays as a column, on the job\'s page and in the table',async({page})=>{
 const saved=await open(page,1365,900,'/calendar?view=board',false,null);
 await expect(page.locator('.wb-col')).toHaveCount(3); // ยังไม่มีสถานะ with every job in progress, ส่งงานแล้ว and รับเงินแล้ว
 await expect(column(page,'none').getByTestId('board-card')).toHaveCount(3);
 await expect(page.getByRole('button',{name:'จัดการสถานะ'})).toHaveCount(0);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'board-empty');
 // several in a row, as a list is written
 await page.getByTestId('work-board').getByRole('button',{name:'เพิ่มสถานะ'}).click();
 const name=page.getByLabel('ชื่อสถานะใหม่');
 for(const label of ['นัดลูกค้า','รอลูกค้าตรวจ','นัดลูกค้า']){await name.fill(label);await name.press('Enter');}
 await expect(page.locator('.wb-col')).toHaveCount(5); // the same name is the same status
 await name.press('Escape');
 await expect(name).toHaveCount(0);
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.label)).toEqual(['นัดลูกค้า','รอลูกค้าตรวจ']);
 expect(lastSettings(saved).monthlyRevenueGoal).toBe(20000);
 const [first,second]=lastSettings(saved).workStages;
 expect(first.tone).not.toBe(second.tone);
 await page.locator('.wb-card',{hasText:'ตัดต่อวิดีโอองค์กร'}).dragTo(column(page,first.id),NEAR_TOP);
 await expect.poll(()=>lastJob(saved,'j3')?.workStage).toBe(first.id);

 // on a job's page: their own words, with the two ends apart under them; one typed there is taken by the job
 await page.getByTestId('board-card').getByText('คลิปรีวิวสกินแคร์').click();
 const side=page.getByRole('dialog',{name:/คลิปรีวิวสกินแคร์/});
 const field=side.getByRole('button',{name:/^สถานะของ/});
 const list=page.getByRole('dialog',{name:'เลือกสถานะ'});
 await expect(field).toContainText('ใส่สถานะ');
 await field.click();
 await expect(list.locator('ul:not(.wb-menu-ends) .wb-option')).toHaveText(['นัดลูกค้า','รอลูกค้าตรวจ']);
 await expect(list.locator('.wb-menu-ends .wb-option')).toHaveText(['ส่งงานแล้ว','รับเงินแล้ว']);
 await page.keyboard.type('รอเสียงพากย์'); // the field to type in is ready
 await expect(list.locator('.wb-option')).toHaveText([/เพิ่ม.*รอเสียงพากย์/]);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'job-page-adding');
 await page.keyboard.press('Enter');
 await expect(list).toHaveCount(0);
 await expect(field).toContainText('รอเสียงพากย์');
 await expect(page.locator('.app-toast').filter({hasText:'รอเสียงพากย์'})).toHaveCount(0); // the field says it
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]?.label).toBe('รอเสียงพากย์');
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe(lastSettings(saved).workStages[2].id);
 await field.click();
 await list.getByRole('button',{name:'ไม่ใส่สถานะ'}).click();
 await expect(field).toContainText('ใส่สถานะ');
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe(null);
 // Escape closes the list alone, then the page
 await field.click();
 await page.keyboard.press('Escape');
 await expect(list).toHaveCount(0);
 await expect(side).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(side).toHaveCount(0);

 // in the table: picked from the same list, or a new one typed in the cell
 await page.getByRole('tab',{name:'ตาราง',exact:true}).click();
 await page.getByRole('button',{name:/^สถานะของ คลิปรีวิวสกินแคร์/}).click();
 await list.getByRole('button',{name:'รอลูกค้าตรวจ',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe(second.id);
 await page.getByRole('button',{name:/^สถานะของ ถ่ายภาพสินค้า/}).click();
 await page.keyboard.type('คัดรูป');
 await page.keyboard.press('Enter');
 await expect.poll(()=>lastSettings(saved)?.workStages?.at(-1)?.label).toBe('คัดรูป');
 await expect.poll(()=>lastJob(saved,'j2')?.workStage).toBe(lastSettings(saved).workStages.at(-1).id);
 await calm(page); // the status in the cell says it: no message over the table
 const fold=page.getByTestId('closed-jobs');if(await fold.count())await fold.click();
 await expect(page.getByTestId('table-row')).toHaveCount(5);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'table-computer');
});

test('computer: the table is worked like a sheet: groups, search, sorting, a day and a status changed in the cell, a status recoloured from its list',async({page})=>{
 const saved=await open(page,1365,900,'/calendar?view=table');
 const table=page.getByTestId('work-table'),rows=page.getByTestId('table-row');
 await expect(rows.first()).toBeVisible();const all=await rows.count();
 await shot(page,'table-colours');
 const tab=(label:RegExp)=>page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:label});
 await tab(/^กำลังทำ/).click();await expect(rows).toHaveCount(3);
 await tab(/^ทั้งหมด/).click();await expect(rows).toHaveCount(all);
 await page.getByLabel('ค้นหางาน').fill('กาแฟ');
 await expect(rows).toHaveCount(1);
 await page.getByRole('button',{name:'ล้างคำค้นหา'}).click();
 await table.getByRole('button',{name:'จำนวนเงิน',exact:true}).click();
 await table.getByRole('button',{name:'จำนวนเงิน',exact:true}).click();
 await expect(rows.first()).toContainText('ตัดต่อวิดีโอองค์กร');
 await expect(table.getByRole('columnheader',{name:'จำนวนเงิน'})).toHaveAttribute('aria-sort','descending');
 // the delivery day in its cell: the due day follows the credit term, as a card dragged on the calendar does
 await table.getByLabel('กำหนดส่งของ คลิปรีวิวสกินแคร์').fill('2026-12-18');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-18',payDate:'2026-12-25'});
 await page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-16',payDate:'2026-12-23'});
 await calm(page);
 // ··· in the list: the name and one of the 48 colours, kept at once for every job
 await table.getByRole('button',{name:/^สถานะของ คลิปรีวิวสกินแคร์/}).click();
 const list=page.getByRole('dialog',{name:'เลือกสถานะ'});
 await page.waitForTimeout(200);
 await shot(page,'status-list');
 await list.getByRole('button',{name:'แก้ไขสถานะ ดราฟ 1'}).click();
 await expect(list.getByRole('group',{name:'สีของสถานะ'}).getByRole('button')).toHaveCount(48);
 await list.getByRole('button',{name:'ม่วง',exact:true}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]).toEqual({id:'st-d1',label:'ดราฟ 1',tone:8});
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'status-colours');
 await list.getByLabel('ชื่อสถานะ').fill('ส่งดราฟแรก');
 await list.getByRole('button',{name:'กลับ'}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]).toEqual({id:'st-d1',label:'ส่งดราฟแรก',tone:8});
 await page.keyboard.press('Escape');
 await expect(table.getByRole('button',{name:'สถานะของ คลิปรีวิวสกินแคร์: ส่งดราฟแรก'})).toBeVisible();
 await noSideScroll(page);
});

test('computer: a column of the board is renamed, moved and removed where it is, and takes a new job',async({page})=>{
 const saved=await open(page,1365,900);
 await column(page,'st-d1').getByRole('button',{name:'แก้ไขสถานะ ดราฟ 1'}).click();
 const edit=page.getByRole('dialog',{name:'แก้ไขสถานะ ดราฟ 1'});
 await edit.getByRole('button',{name:'เลื่อนไปทางซ้าย'}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.id)).toEqual(['st-brief','st-d1','st-cut','st-d2','st-ok']);
 await page.waitForTimeout(200);
 await shot(page,'board-column-edit');
 await edit.getByRole('button',{name:'ลบสถานะ'}).click();
 await expect(edit.getByRole('alert')).toContainText('งาน 1 งาน'); // asked once, as a job has it
 await edit.getByRole('alert').getByRole('button',{name:'ลบสถานะ'}).click();
 await expect(column(page,'st-d1')).toHaveCount(0);
 await expect(column(page,'none').getByTestId('board-card')).toHaveCount(2);
 await column(page,'st-cut').getByRole('button',{name:'เพิ่มงานใน กำลังตัด'}).click();
 // typed right there (owner, 2026-12-19: "เพิ่มงานได้ตรงนั้นเลย ไม่ต้องย้ายไปตรงงาน")
 await column(page,'st-cut').getByTestId('new-job').getByLabel('ชื่องานใหม่').fill('ตัดคลิปงานแต่ง');
 await page.keyboard.press('Enter');
 await expect(column(page,'st-cut').getByTestId('board-card').filter({hasText:'ตัดคลิปงานแต่ง'})).toBeVisible();
 await expect.poll(()=>saved.filter(c=>c.data?.name==='ตัดคลิปงานแต่ง').at(-1)?.data).toMatchObject({name:'ตัดคลิปงานแต่ง',workStage:'st-cut',isPosted:false,received:0});
 expect(new URL(page.url()).pathname).toContain('/calendar');
});

test('computer: a delivered job takes a status of its own (กำลังจัดส่ง) and stays delivered, with its money as it was',async({page})=>{
 const saved=await open(page,1365,900,'/calendar?view=board',false,[{id:'st-ship',label:'กำลังจัดส่ง',tone:0}]);
 await page.getByTestId('board-card').filter({hasText:'โลโก้ร้านกาแฟ'}).dragTo(column(page,'st-ship'),NEAR_TOP);
 const card=column(page,'st-ship').getByTestId('board-card');
 await expect(card).toContainText('โลโก้ร้านกาแฟ');
 await expect(card).toContainText('ส่งแล้ว 1 ธ.ค.');
 await expect.poll(()=>lastJob(saved,'j4')).toMatchObject({workStage:'st-ship',workStageSent:true,isPosted:true,pending:7000,postDate:'2026-12-01'});
 await calm(page);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'board-shipping');
 // back to ส่งงานแล้ว: the status comes off, the delivery stays
 await card.dragTo(column(page,'sent'),NEAR_TOP);
 await expect(column(page,'sent').getByTestId('board-card')).toHaveCount(1); // the other delivered one is paid for
 await expect(column(page,'paid').getByTestId('board-card')).toHaveCount(1);
 await expect.poll(()=>lastJob(saved,'j4')).toMatchObject({workStage:null,isPosted:true,pending:7000});
});

test('computer: จัดการสถานะ renames, orders and removes; the jobs of a removed status are kept without one',async({page})=>{
 const saved=await open(page,1365,900);
 await page.getByRole('button',{name:'จัดการสถานะ'}).first().click();
 const dialog=page.getByRole('dialog',{name:'จัดการสถานะ'});
 await dialog.getByLabel('ชื่อสถานะที่ 2').fill('ถ่ายทำ');
 await dialog.getByRole('button',{name:'เลื่อน ถ่ายทำ ขึ้น'}).click();
 await dialog.getByRole('button',{name:'เปลี่ยนสีของ ถ่ายทำ'}).click();
 await dialog.getByRole('button',{name:'ฟ้า',exact:true}).click();
 await dialog.getByRole('button',{name:'ลบสถานะ ดราฟ 1'}).click();
 await expect(dialog.getByRole('status')).toContainText('งาน 1 งาน');
 await dialog.getByRole('button',{name:'เพิ่มสถานะ'}).click();
 await page.keyboard.type('รอเสียงพากย์');
 await shot(page,'stage-manager');
 expect(await textOverlapIssues(page)).toEqual([]);
 await dialog.getByRole('button',{name:'บันทึก',exact:true}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.label)).toEqual(['ถ่ายทำ','รับบรีฟ','ดราฟ 2','Approve','รอเสียงพากย์']);
 expect(lastSettings(saved).workStages[0].tone).toBe(7);
 await expect(column(page,'none').getByTestId('board-card')).toHaveCount(2);
 await expect(column(page,'st-brief').getByTestId('board-card')).toHaveCount(1);
});

for(const [width,height] of [[390,844],[360,740]] as const) test(`phone ${width}: the board one stage at a time, a move by its stage row, the job sheet, and the timeline of money by month`,async({page})=>{
 const saved=await open(page,width,height);
 const views=page.getByRole('tablist',{name:'มุมมองงาน'});
 await expect(views.getByRole('tab',{name:'คัมบัง'})).toHaveAttribute('aria-selected','true');
 await expect(page.getByTestId('work-board')).toBeVisible();
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,`phone-board-${width}`);
 await page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 1/}).click();
 await page.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}).click();
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'ดราฟ 2',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d2');
 // ส่งงานแล้ว stands under the person's own in the same list; เลิกทำ takes it back
 await page.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}).click();
 await page.waitForTimeout(500);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,`phone-status-${width}`);
 // a status changed there: its name and colour in the same sheet
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'แก้ไขสถานะ ดราฟ 2'}).click();
 await expect(page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('group',{name:'สีของสถานะ'}).getByRole('button')).toHaveCount(12);
 await expect(page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('group',{name:'เฉดของสี'}).getByRole('button')).toHaveCount(4);
 await shot(page,`phone-colours-${width}`);
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'กลับ'}).click();
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'ส่งงานแล้ว',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({isPosted:true,pending:5000});
 await page.locator('.app-toast').filter({hasText:'บันทึกการส่งงานแล้ว'}).getByTestId('toast-action').click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({isPosted:false,workStage:'st-d2'});
 await page.getByTestId('board-card').getByText('คลิปรีวิวสกินแคร์').click();
 await expect(page.getByTestId('job-files')).toContainText('บรีฟจากลูกค้า.pdf');
 await page.waitForTimeout(500);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,`phone-job-${width}`);
 const brief=page.getByTestId('job-brief');
 await brief.fill(Array.from({length:24},(_,i)=>`ข้อ ${i+1} รายละเอียดของงานที่ลูกค้าต้องการให้แก้`).join('\n'));
 await shot(page,`phone-brief-${width}`);
 await expect.poll(()=>lastJob(saved,'j1')?.note).toContain('ข้อ 24');
 // kept without a word (owner, 2026-12-23: "กูพิมพ์ก็คือพิมพ์ กูลบก็คือลบ")
 await expect(page.getByRole('dialog').getByText(/บันทึกแล้ว|กำลังบันทึก/)).toHaveCount(0);
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('job-files')).toHaveCount(0);

 await views.getByRole('tab',{name:'ไทม์ไลน์'}).click();
 const timeline=page.getByTestId('phone-timeline');
 // the computer's own timeline: every month's sum and its jobs in sight, none to open first
 await expect(timeline.getByRole('region')).toHaveCount(4);
 await expect(timeline.getByRole('region').first()).toContainText('฿28,500');
 await expect(timeline.getByRole('region').nth(1)).toContainText('ตัดต่อวิดีโอองค์กร');
 await timeline.getByLabel('กรองรายการในไทม์ไลน์').selectOption({label:'รับแล้ว'});
 await expect(timeline.getByRole('region').first().getByRole('button').filter({hasText:/./})).toHaveText([/งานที่รับเงินแล้ว.*รับแล้ว ✓/]);
 await timeline.getByLabel('กรองรายการในไทม์ไลน์').selectOption({label:'ทั้งหมด'});
 await timeline.getByRole('button',{name:'ดูเพิ่มเติม 3 เดือน'}).click();
 await expect(timeline.getByRole('region')).toHaveCount(7);
 await timeline.getByRole('button',{name:'เดือนถัดไป'}).click();
 await expect(timeline.getByRole('region').first()).toContainText('฿30,000');
 await timeline.getByRole('button',{name:'เดือนนี้'}).click();
 await expect(timeline.getByRole('region')).toHaveCount(4);
 await timeline.getByRole('button',{name:/^คลิปรีวิวสกินแคร์/}).click(); // the phone's own job sheet, with its brief and files
 await expect(page.getByTestId('job-files')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('job-files')).toHaveCount(0);
 await calm(page);
 await clearFromTop(page);await noSideScroll(page);
 await shot(page,`phone-timeline-${width}`);
 for(const name of ['รายการ','ปฏิทิน']){await views.getByRole('tab',{name,exact:true}).click();await noSideScroll(page);await clearFromTop(page);await shot(page,`phone-${name==='ปฏิทิน'?'month':'list'}-${width}`);}
});

test('computer: the calendar shows a job on its day as a card with its client and its status in its colour',async({page})=>{
 await open(page,1365,900,'/calendar');
 const card=page.locator('[data-day="2026-12-16"] .wb-daycard');
 await expect(card).toContainText('คลิปรีวิวสกินแคร์');
 await expect(card).toContainText('บริษัท ความงามดีมาก');
 await expect(card.locator('.wb-tag.is-t2')).toHaveText('ดราฟ 1');
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'calendar-computer');
});

test('iPad and dark mode: the board and the job\'s page keep their layout',async({page})=>{
 await open(page,820,1180,'/calendar?job=j1',true);
 await expect(page.getByRole('dialog',{name:/คลิปรีวิวสกินแคร์/}).getByTestId('job-brief')).toBeVisible();
 await shot(page,'ipad-dark-job');
 await page.keyboard.press('Escape');
 await page.getByRole('tab',{name:'คัมบัง'}).click();
 await expect(page.getByTestId('board-card').first()).toBeVisible();
 await expect(page.locator('html')).toHaveClass(/dark/);
 await page.waitForTimeout(600);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'ipad-dark-board');
});

test('phone in dark mode, starting with no statuses: the first is typed above the board, the next on a job\'s move dialog',async({page})=>{
 const saved=await open(page,390,844,'/calendar?view=board',true,null);
 await expect(page.locator('html')).toHaveClass(/dark/);
 await page.waitForTimeout(500);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'dark-phone-empty');
 await page.getByTestId('work-board').getByRole('button',{name:'เพิ่มสถานะ'}).first().click();
 await page.getByLabel('ชื่อสถานะใหม่').fill('นัดลูกค้า');
 await page.getByRole('button',{name:'เพิ่ม',exact:true}).click();
 await expect(page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button')).toHaveText([/ยังไม่มีสถานะ/,/นัดลูกค้า/,/ส่งงานแล้ว/,/รับเงินแล้ว/]);
 await page.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}).click();
 const dialog=page.getByRole('dialog',{name:'สถานะงาน'});
 await dialog.getByLabel('ค้นหาหรือพิมพ์สถานะใหม่').fill('รอเสียงพากย์');
 await page.waitForTimeout(300);
 await shot(page,'dark-phone-adding');
 await clearFromTop(page);
 await dialog.getByRole('button',{name:/เพิ่ม.*รอเสียงพากย์/}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.label)).toEqual(['นัดลูกค้า','รอเสียงพากย์']);
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe(lastSettings(saved).workStages[1].id);
 await page.waitForTimeout(400);
 await noSideScroll(page);
 await shot(page,'dark-phone-board');
 await page.getByRole('tablist',{name:'มุมมองงาน'}).getByRole('tab',{name:'ไทม์ไลน์'}).click();
 await calm(page);
 await clearFromTop(page);
 await shot(page,'dark-phone-timeline');
});

// A job opens in the middle of the screen, fills it at a press, and every field changes where it is (owner, 2026-12-18:
// "ต้องขึ้นเป็นจอสี่เหลี่ยมตรงกลาง ... กดขยายมันก็จะกลายเป็นจอใหญ่ทันที ... ให้กูสามารถกดแก้ได้ตรงในหน้านั้นเลย ทุกตรง").
test('computer: a job is a window in the centre that fills the screen at a press and always opens in the centre again',async({page})=>{
 await open(page,1440,900);await calm(page);
 const card=column(page,'st-d1').getByTestId('board-card'),side=page.getByTestId('calendar-job-peek');
 await card.click();
 const centred=async()=>{const box=(await side.boundingBox())!;return Math.abs(box.x+box.width/2-720)<3&&Math.abs(box.y+box.height/2-450)<3&&box.width<800;};
 await expect.poll(centred).toBe(true);
 expect(await textOverlapIssues(page)).toEqual([]);
 // the facts in close rows, and an open page under them: no box round the brief
 const rows=await side.locator('.wb-prop').evaluateAll(all=>all.map(el=>el.getBoundingClientRect().height));
 expect(rows).toHaveLength(10);
 for(const height of rows)expect(height).toBeLessThanOrEqual(34);
 await expect(side.getByTestId('job-brief')).toHaveCSS('border-top-width','0px');
 await expect.poll(async()=>Math.round((await side.getByTestId('job-brief').boundingBox())!.height)).toBeGreaterThanOrEqual(220); // once the window has opened fully
 await shot(page,'job-centre');
 await side.getByRole('button',{name:'ขยายเต็มจอ'}).click();
 await expect.poll(()=>side.boundingBox()).toEqual({x:0,y:0,width:1440,height:900});
 // one page, no empty side (owner, 2026-12-19: "ฝั่งด้านซ้ายมันดูโล่งแปลกๆ"): the facts in two columns across the top, the brief under them with the files beside it
 const facts=(await side.locator('.wb-props').boundingBox())!,brief=(await side.getByTestId('job-brief').boundingBox())!,files=(await side.getByTestId('job-files').boundingBox())!;
 expect(new Set(await side.locator('.wb-prop').evaluateAll(all=>all.map(el=>Math.round(el.getBoundingClientRect().x)))).size).toBe(2);
 expect(brief.y).toBeGreaterThanOrEqual(facts.y+facts.height);
 expect(Math.abs(brief.x-facts.x)).toBeLessThan(24);
 expect(files.x).toBeGreaterThanOrEqual(brief.x+brief.width);
 expect(Math.abs(files.y-brief.y)).toBeLessThan(60);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'job-full');
 await side.getByRole('button',{name:'ย่อกลับเป็นกล่อง'}).click();
 await expect.poll(centred).toBe(true);
 await side.getByRole('button',{name:'ขยายเต็มจอ'}).click();
 await page.keyboard.press('Escape');
 await expect(side).toHaveCount(0);
 await card.click();
 await expect.poll(centred).toBe(true);
 await page.mouse.click(20,450);
 await expect(side).toHaveCount(0);
 // the same window from the timeline
 await page.getByRole('tab',{name:'ไทม์ไลน์'}).click();
 await page.getByRole('button',{name:/โลโก้ร้านกาแฟ/}).first().click();
 await expect(side).toHaveAttribute('aria-label','โลโก้ร้านกาแฟ');
 await expect.poll(centred).toBe(true);
});

test('computer: name, client, value, tax, days and the LINE reminder change in place; what is typed or chosen is kept in silence',async({page})=>{
 // Twelve silent saves, each after the second and a half the app waits before it saves: 28 seconds on a quick computer,
 // over the usual 30 on GitHub's (2026-12-23, the last save had not gone out when the time was up).
 test.setTimeout(75_000);
 const saved=await open(page,1440,900);await calm(page);
 await column(page,'st-d1').getByTestId('board-card').click();
 const side=page.getByTestId('calendar-job-peek'),line=side.locator('.wb-saved');
 const value=side.getByRole('textbox',{name:'มูลค่างาน'});
 await value.fill('12500');await value.press('Enter');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:12500,received:0,pending:12500,isPosted:false});
 await expect(side).toContainText('รับแล้ว ฿0 จาก ฿12,500');
 await expect(line).toBeEmpty();
 await value.fill('5000');await value.press('Enter');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5000,pending:5000});
 // nothing is not a value, and Escape leaves it as it was without closing the page
 await value.fill('');await value.press('Enter');
 await expect(side.getByRole('alert')).toHaveText('กรุณาระบุมูลค่างาน');
 await value.focus();await page.keyboard.press('Escape');
 await expect(value).toHaveValue('5,000');
 await expect(side).toBeVisible();
 await side.getByRole('button',{name:/^หัก ณ ที่จ่าย/}).click();
 await page.getByRole('dialog',{name:'อัตราหัก ณ ที่จ่าย'}).getByRole('button',{name:'3%'}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5000,whtRate:3,whtAmount:150,pending:4850});
 const client=side.getByRole('textbox',{name:'ลูกค้า'});
 await client.fill('ร้านดอกไม้');await side.getByRole('textbox',{name:'ชื่องาน'}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({client:'ร้านดอกไม้'});
 const name=side.getByRole('textbox',{name:'ชื่องาน'});
 await name.fill('คลิปรีวิวสกินแคร์ รอบ 2');await name.press('Enter');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({name:'คลิปรีวิวสกินแคร์ รอบ 2'});
 await side.getByRole('button',{name:/^ประเภทงาน/}).click();
 const types=page.getByRole('dialog',{name:'เลือกประเภทงาน'});
 await types.getByRole('textbox').fill('งานอีเวนต์');
 await shot(page,'job-types');
 await types.getByRole('textbox').press('Enter');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({type:'งานอีเวนต์'});
 // a new delivery day takes the due day along, as the credit term says
 await side.getByLabel('วันที่จะส่งงาน').fill('2026-12-22');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-22',payDate:'2026-12-29',creditTerm:7});
 await expect(side.getByRole('button',{name:'เลิกทำ'})).toHaveCount(0); // the new day is there to see: nothing is said over it
 await side.getByLabel('วันที่จะส่งงาน').fill('2026-12-16');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-16',payDate:'2026-12-23'});
 await side.getByLabel('วันที่จะส่งงาน').fill('2026-12-22');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-22'});
 await side.getByLabel('ครบกำหนดรับเงิน').fill('2027-01-05');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({payDate:'2027-01-05',creditTerm:14});
 await side.getByRole('button',{name:/^เตือนใน LINE/}).click();
 const remind=side.getByTestId('job-reminder');
 await expect(remind.getByRole('button',{name:'บันทึกการเตือน'})).toBeDisabled();
 await expect(remind.getByRole('button',{name:'บันทึกการเตือน'})).toBeInViewport({ratio:1}); // the page moves up to show all of it
 await remind.getByLabel('วันที่เตือน').fill('2026-12-21');
 await remind.getByLabel('เวลาเตือน').fill('14:10');
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'job-reminder');
 await remind.getByRole('button',{name:'บันทึกการเตือน'}).click();
 await expect(remind).toHaveCount(0);
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({remindAt:'2026-12-21',remindTime:'14:10',remindKind:'deliver'});
 await expect(side.getByRole('button',{name:/^เตือนใน LINE/})).toContainText('14:10');
 // a deposit in its own dialog, over the page; Escape closes that one alone
 await side.getByRole('button',{name:'บันทึกรับเงิน'}).click();
 const pay=page.getByRole('dialog',{name:'บันทึกรับเงิน'});
 await page.keyboard.press('Escape');
 await expect(pay).toHaveCount(0);await expect(side).toBeVisible();
 await side.getByRole('button',{name:'บันทึกรับเงิน'}).click();
 await pay.getByRole('radio',{name:'รับมัดจำ / บางส่วน'}).click();
 await pay.getByLabel('ยอดที่ได้รับ (บาท)').fill('2000');
 await pay.getByRole('button',{name:'บันทึกรับเงิน'}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({status:'partial',received:2000,pending:2850});
 // less than what is already in is refused
 await value.fill('1500');await value.press('Enter');
 await expect(side.getByRole('alert')).toHaveText('ยอดที่รับแล้วต้องไม่เกินยอดรับสุทธิ');
 await shot(page,'job-edited');
});

test('computer: every column is renamed by a press on its name, the app\'s own two as well; a new status is added at the far end',async({page})=>{
 // Three statuses, so every column is in sight for the drag.
 const saved=await open(page,1960,900,'/calendar?view=board',false,STAGES.slice(0,3));await calm(page);
 await column(page,'st-brief').getByRole('button',{name:'เปลี่ยนชื่อ รับบรีฟ'}).click();
 const typing=column(page,'st-brief').getByRole('textbox');
 await expect(typing).toHaveValue('รับบรีฟ');
 await typing.fill('รับงาน');await typing.press('Enter');
 await expect.poll(()=>lastSettings(saved)?.workStages?.[0]).toMatchObject({id:'st-brief',label:'รับงาน',tone:0});
 await column(page,'sent').getByRole('button',{name:'เปลี่ยนชื่อ ส่งงานแล้ว'}).click();
 await column(page,'sent').getByRole('textbox').fill('ปิดงานแล้ว');
 await shot(page,'board-rename');
 await column(page,'sent').getByRole('textbox').press('Enter');
 await expect.poll(()=>lastSettings(saved)?.stageNames).toEqual({sent:'ปิดงานแล้ว'});
 await column(page,'none').getByRole('button',{name:/^เปลี่ยนชื่อ/}).click();
 await column(page,'none').getByRole('textbox').fill('ไม่เอาแล้ว');
 await page.keyboard.press('Escape');
 await expect(column(page,'none').locator('header')).toContainText('ยังไม่มีสถานะ');
 // what the group means stays: a job dropped there is delivered
 await column(page,'st-d1').getByTestId('board-card').dragTo(column(page,'sent'),NEAR_TOP);
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({isPosted:true});
 await expect(column(page,'sent').locator('header')).toContainText('ปิดงานแล้ว');
 // after the last column, not between them
 const add=page.getByTestId('work-board').getByRole('button',{name:'เพิ่มสถานะ'});
 await add.scrollIntoViewIfNeeded();
 const end=(await column(page,'paid').boundingBox())!;
 expect((await add.boundingBox())!.x).toBeGreaterThanOrEqual(end.x+end.width);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'board-end');
});

test('phone: the same fields change in the job\'s sheet',async({page})=>{
 const saved=await open(page,390,844,'/calendar?view=board');await calm(page);
 await column(page,'st-d1').locator('.wb-card-open').click();
 const sheet=page.getByRole('dialog',{name:'คลิปรีวิวสกินแคร์'});
 await expect(sheet).toBeVisible();
 const value=sheet.getByRole('textbox',{name:'มูลค่างาน'});
 await value.fill('8000');await value.press('Enter');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:8000,pending:8000});
 await expect(sheet.getByText(/บันทึกมูลค่างานแล้ว/)).toHaveCount(0);
 await shot(page,'phone-job-edit');
 await sheet.getByLabel('วันที่จะส่งงาน').fill('2026-12-24');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-24',payDate:'2026-12-31'});
 await sheet.getByRole('button',{name:/^ประเภทงาน/}).click();
 await page.getByRole('dialog',{name:'เลือกประเภทงาน'}).getByRole('button',{name:'ยังไม่ระบุ'}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({type:'ยังไม่ระบุ'});
 await sheet.getByRole('button',{name:/^เตือนใน LINE/}).click();
 const remind=sheet.getByTestId('job-reminder');
 await remind.getByLabel('เวลาเตือน').fill('23:59');
 for(const box of await sheet.locator('.ksm-peek-rows :is(input:not([type=date]),button)').all()){const size=await box.boundingBox();if(size&&!(await box.evaluate(el=>Boolean(el.closest('.wb-remind')))))expect(size.height).toBeGreaterThanOrEqual(36);}
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await remind.scrollIntoViewIfNeeded();
 await shot(page,'phone-job-reminder');
 await remind.getByRole('button',{name:'บันทึกการเตือน'}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({remindTime:'23:59'});
});

// The brief is a page to write on, its links opened where they are written (owner: "สามารถมาคลิกดูรายละเอียดงานได้ตรงนั้นเลย").
for(const [device,width,height] of [['computer',1440,900],['phone',390,844]] as const)test(`${device}: a link in the brief opens with a press on it, and the words over the box stay on their letters`,async({page,context})=>{
 await context.route('https://example.com/**',route=>route.fulfill({contentType:'text/html',body:'<title>งาน</title>'}));
 const saved=await open(page,width,height,'/calendar?view=board');await calm(page);
 await column(page,'st-d1').locator(device==='phone'?'.wb-card-open':'[data-testid=board-card]').click();
 const page1=page.getByRole('dialog',{name:'คลิปรีวิวสกินแคร์'}),brief=page1.getByTestId('job-brief'),ink=page1.getByTestId('job-brief-ink');
 const note=`บรีฟคลิปรีวิวครีมกันแดดสำหรับช่วงหน้าร้อน ถ่ายแนวตั้ง ความยาวไม่เกิน 60 วินาที เน้นเนื้อครีมและวิธีใช้ให้เห็นชัด\n\nตัวอย่าง https://example.com/ref/${'long-path-'.repeat(14)}end และไฟล์โลโก้อยู่ที่ https://example.com/logo, ส่งก่อนวันศุกร์\n- ฉากที่ 1 เปิดกล่อง\n- ฉากที่ 2 ทาครีม`;
 await brief.fill(note);
 expect(await ink.textContent()).toBe(note);
 // as many lines in the same font: the box, as tall as its words, needs no more room than the words over it
 const fits=await brief.evaluate((box:HTMLTextAreaElement)=>{
  const words=box.parentElement!.querySelector<HTMLElement>('.wb-ink')!,a=getComputedStyle(box),b=getComputedStyle(words);
  const least=box.style.minHeight,tall=box.style.height;box.style.minHeight='0';box.style.height='0';
  const range=document.createRange();range.selectNodeContents(words);
  const result={box:box.scrollHeight,words:range.getBoundingClientRect().height,line:parseFloat(a.lineHeight),width:[box.clientWidth,words.clientWidth],font:[a.fontFamily+a.fontSize+a.lineHeight+a.letterSpacing,b.fontFamily+b.fontSize+b.lineHeight+b.letterSpacing]};
  box.style.minHeight=least;box.style.height=tall;return result;
 });
 expect(fits.width[0]).toBe(fits.width[1]);expect(fits.font[0]).toBe(fits.font[1]);
 expect(Math.round(fits.box/fits.line)).toBe(Math.round(fits.words/fits.line));
 await expect.poll(()=>lastJob(saved,'j1')?.note).toBe(note);await calm(page);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await brief.scrollIntoViewIfNeeded();
 await shot(page,`brief-${device}`);
 const opened=context.waitForEvent('page');
 await page1.getByRole('link',{name:'https://example.com/logo'}).click();
 expect((await opened).url()).toBe('https://example.com/logo');
 // a press beside it writes on the page
 await page.bringToFront();
 await brief.click({position:{x:6,y:8}});
 await expect(brief).toBeFocused();
});

// Carried with a finger (owner, 2026-12-23: "เวลาย้ายโปรเจคในมือถือขอให้มันลากง่ายกว่านี้หน่อย"): real touches, as a phone sends them.
test.describe('phone: a card is held and carried',()=>{
 test.use({hasTouch:true});
 const finger=async(page:Page)=>{
  const cdp=await page.context().newCDPSession(page);
  let at={x:0,y:0};
  const send=(type:'touchStart'|'touchMove'|'touchEnd',points:{x:number;y:number}[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  return {
   down:async(x:number,y:number)=>{at={x,y};await send('touchStart',[at]);},
   to:async(x:number,y:number,steps=8)=>{const from=at;for(let i=1;i<=steps;i+=1){at={x:from.x+(x-from.x)*i/steps,y:from.y+(y-from.y)*i/steps};await send('touchMove',[at]);await page.waitForTimeout(12);}},
   up:()=>send('touchEnd',[]),
  };
 };
 const middle=async(page:Page,selector:string)=>{const box=(await page.locator(selector).first().boundingBox())!;return [box.x+box.width/2,box.y+Math.min(box.height/2,90)] as const;};
 const begin=async(page:Page,width=390,height=844,dark=false,stages:unknown=STAGES)=>{
  const saved=await open(page,width,height,'/calendar?view=board',dark,stages);await calm(page);
  await page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 1/}).click();
  await expect(page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 1/})).toHaveAttribute('aria-pressed','true');
  await page.waitForTimeout(500);
  return {saved,hand:await finger(page)};
 };
 const CARD='.wb-col[data-stage="st-d1"] .wb-card[data-job="j1"]';
 for(const [name,width,height,dark] of [['390',390,844,false],['320 dark',320,640,true]] as const)test(`${name}: every status comes up under the thumb; let go on one, the job goes there with เลิกทำ`,async({page})=>{
  const {saved,hand}=await begin(page,width,height,dark);
  await expect(page.getByText('แตะการ์ดค้างไว้ แล้วลากไปวางที่สถานะอื่นได้')).toBeVisible();
  await hand.down(...await middle(page,CARD));
  await page.waitForTimeout(260);
  const tray=page.getByTestId('board-drop');
  await hand.to(width/2,height*0.6);
  await expect(tray).toBeVisible();
  await expect(tray.locator('[data-drop]')).toHaveCount(8);
  const spot=(await tray.locator('[data-drop="st-d2"]').boundingBox())!;
  await page.waitForTimeout(260);
  const still=(await tray.locator('[data-drop="st-d2"]').boundingBox())!;
  expect(still.height).toBeGreaterThanOrEqual(56);expect(spot.width).toBeGreaterThan(120);
  await hand.to(still.x+still.width/2,still.y+still.height/2);
  await expect(tray.locator('[data-drop="st-d2"]')).toHaveClass(/is-over/);
  const ghost=(await page.getByTestId('board-ghost').boundingBox())!;
  expect(ghost.y+ghost.height).toBeLessThanOrEqual(still.y+still.height/2); // never under the finger
  await shot(page,`phone-carry-${width}`);
  expect(lastJob(saved,'j1')).toBeUndefined();
  await hand.up();
  await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d2');
  await expect(tray).toHaveCount(0);
  await expect(page.getByRole('dialog',{name:'คลิปรีวิวสกินแคร์'})).toHaveCount(0); // carried, not opened
  await expect(page.getByText('แตะการ์ดค้างไว้ แล้วลากไปวางที่สถานะอื่นได้')).toHaveCount(0); // said until it is known
  await page.locator('.app-toast').getByTestId('toast-action').click();
  await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d1');
 });
 test('held at the edge, the board turns to the next status, and letting go there moves it',async({page})=>{
  const {saved,hand}=await begin(page);
  const [x,y]=await middle(page,CARD);
  await hand.down(x,y);await page.waitForTimeout(260);
  await hand.to(380,y);
  await expect(page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 2/})).toHaveAttribute('aria-pressed','true');
  await hand.to(190,y);await page.waitForTimeout(500);
  await expect(column(page,'st-d2')).toHaveClass(/is-over/);
  await hand.up();
  await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d2');
 });
 test('let go anywhere else it stays; a swipe turns the board, a tap and a slow tap open the job',async({page})=>{
  const {saved,hand}=await begin(page);
  const [x,y]=await middle(page,CARD);
  await hand.down(x,y);await page.waitForTimeout(260);await hand.to(x+40,y+30);
  await expect(page.getByTestId('board-drop')).toBeVisible();
  await hand.up();
  await expect(page.getByTestId('board-drop')).toHaveCount(0);
  expect(lastJob(saved,'j1')).toBeUndefined();
  await expect(page.getByRole('dialog',{name:'คลิปรีวิวสกินแคร์'})).toHaveCount(0);
  await hand.down(x,y);await hand.to(x-240,y,10);await hand.up();
  await expect(page.getByTestId('board-drop')).toHaveCount(0);
  await expect(page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 2/})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 1/}).click();
  await page.waitForTimeout(600);
  await hand.down(x,y);await page.waitForTimeout(300);await hand.up();
  await expect(page.getByRole('dialog',{name:'คลิปรีวิวสกินแคร์'})).toBeVisible();
 });
 test('twenty statuses: smaller, three to a row, and the list goes on under a finger at its foot',async({page})=>{
  const many=[...STAGES,...Array.from({length:15},(_,n)=>({id:`st-x${n}`,label:`ขั้นตอนที่ ${n+1}`,tone:n%12}))];
  const {hand}=await begin(page,360,640,false,many);
  await hand.down(...await middle(page,CARD));await page.waitForTimeout(260);await hand.to(180,330);
  const tray=page.getByTestId('board-drop');
  await expect(tray).toBeVisible();await page.waitForTimeout(260);
  const box=(await tray.boundingBox())!;
  expect(box.y).toBeGreaterThan(640*0.35);
  await shot(page,'phone-carry-many');
  const list=tray.locator('> div'),foot=(await list.boundingBox())!;
  await hand.to(180,foot.y+foot.height-8);
  await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBeGreaterThan(40);
  await hand.up();
 });
});

// The columns stand wherever they are put (owner, 2026-12-19: "โยกช่องสี่เหลี่ยมมาไว้ด้านหน้าด้านหลังสามารถโยกได้หมดเลย").
const columns=(page:Page)=>page.locator('.wb-col').evaluateAll(all=>all.map(el=>(el as HTMLElement).dataset.stage));
// once the columns have stopped sliding from the move before, as a hand would find them
const carry=async(page:Page,from:string,to:string,side:'before'|'after')=>{
 await page.waitForFunction(()=>[...document.querySelectorAll('.wb-col')].every(column=>column.getAnimations().length===0));
 await column(page,from).locator('header').dragTo(column(page,to).locator('header'),{targetPosition:side==='before'?{x:6,y:12}:{x:200,y:12}});
};
test('computer: any column is dragged by its heading to any place, the app\'s own as well; a card still changes status; the order is the account\'s',async({page})=>{
 const saved=await open(page,2240,900,'/calendar?view=board',false,STAGES.slice(0,3));await calm(page);
 await expect.poll(()=>columns(page)).toEqual(['none','st-brief','st-cut','st-d1','sent','paid']);
 await carry(page,'st-brief','none','before');
 await expect.poll(()=>columns(page)).toEqual(['st-brief','none','st-cut','st-d1','sent','paid']);
 await expect.poll(()=>lastSettings(saved)?.stageOrder).toEqual(['st-brief','none','st-cut','st-d1','sent','paid']);
 await page.waitForTimeout(300);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'board-moved');
 await carry(page,'st-cut','st-brief','before');
 await expect.poll(()=>columns(page)).toEqual(['st-cut','st-brief','none','st-d1','sent','paid']);
 await carry(page,'sent','st-cut','before');
 await expect.poll(()=>columns(page)).toEqual(['sent','st-cut','st-brief','none','st-d1','paid']);
 await carry(page,'none','st-d1','after');
 await expect.poll(()=>columns(page)).toEqual(['sent','st-cut','st-brief','st-d1','none','paid']);
 // the order of the statuses follows, in every list of them; no job was touched
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.id)).toEqual(['st-cut','st-brief','st-d1']);
 expect(saved.filter(c=>c.table==='cashflow_jobs')).toEqual([]);
 // a card is still a card, and a name is still renamed by a press
 await column(page,'st-d1').getByTestId('board-card').dragTo(column(page,'st-cut'),NEAR_TOP);
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-cut');
 expect(await columns(page)).toEqual(['sent','st-cut','st-brief','st-d1','none','paid']);
 await column(page,'st-brief').getByRole('button',{name:'เปลี่ยนชื่อ รับบรีฟ'}).click();
 await expect(column(page,'st-brief').getByRole('textbox')).toHaveValue('รับบรีฟ');
});

test('phone: จัดการสถานะ moves any column with the arrows, the app\'s own two as well',async({page})=>{
 const saved=await open(page,390,844,'/calendar?view=board');await calm(page);
 await page.getByRole('button',{name:'จัดการสถานะ'}).first().click();
 const dialog=page.getByRole('dialog',{name:'จัดการสถานะ'});
 // The board's own groups are called something else here: on a phone their columns have no heading to press.
 await expect(dialog.getByLabel('ชื่อใหม่ของ ยังไม่มีสถานะ')).toHaveValue('ยังไม่มีสถานะ');
 await dialog.getByLabel('ชื่อใหม่ของ ส่งงานแล้ว').fill('ปิดงานแล้ว');
 await page.waitForTimeout(300);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'phone-manager');
 await dialog.getByRole('button',{name:'เลื่อน รับบรีฟ ขึ้น'}).click();
 await dialog.getByRole('button',{name:/^บันทึก/}).click();
 await expect.poll(()=>lastSettings(saved)?.stageOrder?.slice(0,2)).toEqual(['st-brief','none']);
 await expect(page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button').first()).toContainText('รับบรีฟ');
 expect(lastSettings(saved)?.stageNames).toEqual({sent:'ปิดงานแล้ว'});
 await expect(page.getByRole('group',{name:'ไปที่สถานะ'})).toContainText('ปิดงานแล้ว');
});

// Owner, 2026-12-19: "ตรงของลูกค้า มูลค่า แล้วก็การรับเงิน ยังแก้อะไรไม่ได้เลย ต้องทำให้มันแก้ได้", "กดเพิ่มงานด้านล่างก็ต้องเพิ่มงานได้ตรงนั้นเลย",
// "กรอบมันแอบเล็กไป ให้มันลงมาด้านล่างเลย", "เรื่องของในตารางย้ายขึ้นมาใกล้ๆ ปฏิทิน", "พวกนี้ทำให้เพิ่มสถานะได้ด้วย".
test('computer: the table is first, reaches the foot of the page, and every cell changes where it is, a payment too',async({page})=>{
 const saved=await open(page,1440,900,'/calendar?view=table');
 await expect(page.getByRole('tablist',{name:'มุมมองงาน'}).getByRole('tab')).toHaveText([/ตาราง/,/คัมบัง/,/ปฏิทิน/,/ไทม์ไลน์/]);
 const sheet=page.locator('.wb-tablebox');
 await expect.poll(async()=>{const box=(await sheet.boundingBox())!;return 900-box.y-box.height;}).toBeLessThanOrEqual(40); // the page's own edge and a little air
 const row=page.locator('[data-testid="table-row"][data-job="j3"]');
 await row.getByLabel('ลูกค้าของ ตัดต่อวิดีโอองค์กร').click();
 await page.keyboard.press('ControlOrMeta+a');await page.keyboard.type('บริษัท ซี');await page.keyboard.press('Enter');
 await expect.poll(()=>lastJob(saved,'j3')?.client).toBe('บริษัท ซี');
 const money=row.getByLabel('มูลค่างานของ ตัดต่อวิดีโอองค์กร');
 await money.click();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.type('45000');await page.keyboard.press('Enter');
 await expect.poll(()=>lastJob(saved,'j3')).toMatchObject({value:45000,received:12000,pending:33000});
 await row.getByRole('button',{name:/การรับเงินของ/}).click();
 await page.getByRole('dialog',{name:/การรับเงินของ/}).getByRole('button',{name:'ยังไม่รับเงิน'}).click();
 await expect.poll(()=>lastJob(saved,'j3')).toMatchObject({received:0,pending:45000,paymentStatus:'unpaid',isPosted:false});
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'j3')).toMatchObject({received:12000,paymentStatus:'partial'});
 await calm(page);
 // a new status from the cell's own list
 await row.getByRole('button',{name:/สถานะของ ตัดต่อวิดีโอองค์กร/}).click();
 await page.getByRole('button',{name:'เพิ่มสถานะ'}).last().click();
 await page.keyboard.type('รอเพลง');await page.keyboard.press('Enter');
 await expect.poll(()=>lastSettings(saved)?.workStages?.at(-1)?.label).toBe('รอเพลง');
 await expect.poll(()=>lastJob(saved,'j3')?.workStage).toBe(lastSettings(saved).workStages.at(-1).id);
 await page.keyboard.press('Escape');
 // a job typed as the last row, the page left where it is
 await sheet.getByRole('button',{name:'พิมพ์งานใหม่ตรงนี้'}).click();
 await page.getByTestId('new-job').getByLabel('ชื่องานใหม่').fill('ถ่ายรูปบ้านเดี่ยว');
 await page.keyboard.press('Enter');
 await expect(page.getByTestId('table-row').filter({hasText:'ถ่ายรูปบ้านเดี่ยว'})).toBeVisible();
 await page.keyboard.press('Escape');
 await calm(page);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'table-edited');
});

// Owner, 2026-12-19: "เผื่อคนใช้ไม่เป็น ... ให้น้องกระรอกสามารถสร้างได้เลย". The words are ready in เลขา's window; nothing is sent by itself.
for(const [name,width,height] of [['computer',1440,900],['phone',390,844]] as const)test(`${name}: an empty board offers เลขา, whose window opens with the words ready and sends nothing`,async({page})=>{
 await open(page,width,height,'/calendar?view=board',false,null);
 await expect(page.getByRole('tablist',{name:'มุมมองงาน'}).getByRole('tab',{name:'คัมบัง'})).toHaveAttribute('aria-selected','true');
 await calm(page);
 const ask=page.getByRole('button',{name:/ให้เลขาช่วยจัดบอร์ด/});
 await expect(ask).toBeVisible();
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,`board-ask-${name}`);
 await ask.click();
 await expect(page.locator('#asx-buddy-message')).toHaveValue('ช่วยจัดบอร์ดงานให้หน่อย เราทำงานเกี่ยวกับ ');
 // every word of it in sight, however many lines it takes
 await expect.poll(()=>page.locator('#asx-buddy-message').evaluate((el:HTMLTextAreaElement)=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2);
 await page.locator('.asx-buddy-panel, [role="dialog"]').last().evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
 await shot(page,`board-ask-${name}-chat`);
});

// Owner, 2026-12-19: "กดเข้าฟีเจอร์นี้ไป สิ่งที่ต้องทำให้เห็นเป็นอย่างแรกก็คือปฏิทินเว้ย ไม่ใช่บอร์ด".
test('computer: งาน opens on its table every time, /calendar on ปฏิทิน; a refresh stays where it was',async({page})=>{
 await open(page,1365,900,'/calendar');
 const tab=(name:string)=>page.getByRole('tablist',{name:'มุมมองงาน'}).getByRole('tab',{name});
 const menu=page.locator('aside').getByRole('button',{name:'งาน',exact:true}).first();
 await expect(tab('ปฏิทิน')).toHaveAttribute('aria-selected','true');
 await tab('คัมบัง').click();await expect(page.getByTestId('work-board')).toBeVisible();
 await page.reload();await expect(tab('คัมบัง')).toHaveAttribute('aria-selected','true');
 await menu.click();await expect(tab('ตาราง')).toHaveAttribute('aria-selected','true');await expect(page.getByTestId('work-table')).toBeVisible();
 await tab('ปฏิทิน').click();await expect(page.locator('[data-calendar-view="month"]')).toBeVisible();
 await page.locator('aside').getByRole('button',{name:'รายจ่าย',exact:true}).first().click();
 await menu.click();await expect(tab('ตาราง')).toHaveAttribute('aria-selected','true');
 await page.goto('/calendar');await expect(tab('ปฏิทิน')).toHaveAttribute('aria-selected','true');
});
// Same day, of the pill inside the terracotta: "ในมือถือไอ้ตรงแท็บ ปกติ UI มันวางกันอย่างนี้หรอ ไม่น่าใช่นะ ไม่สวยเลย".
for(const [name,width,height,dark] of [['390',390,844,false],['320',320,640,false],['dark',390,844,true]] as const)test(`phone ${name}: ปฏิทิน in the bar opens the calendar every time, and the four tabs in one row of words under the header`,async({page})=>{
 await open(page,width,height,'/calendar',dark);
 const views=page.getByRole('tablist',{name:'มุมมองงาน'}),bar=page.getByRole('navigation',{name:'เมนูหลัก'});
 const tops:number[]=[];
 const chosen=(view:string)=>expect(views.getByRole('tab',{name:view,exact:true})).toHaveAttribute('aria-selected','true');
 await expect(views.getByRole('tab')).toHaveText(['รายการ','คัมบัง','ปฏิทิน','ไทม์ไลน์']);
 for(const view of ['ปฏิทิน','คัมบัง','ไทม์ไลน์']){
  if(view!=='ปฏิทิน')await views.getByRole('tab',{name:view,exact:true}).click();
  await chosen(view);await clearFromTop(page);await noSideScroll(page);
  const boxes=await views.getByRole('tab').evaluateAll(all=>all.map(el=>{const r=el.getBoundingClientRect();return {top:Math.round(r.top),left:r.left,right:r.right,height:r.height,fits:el.scrollWidth<=el.clientWidth};}));
  expect(new Set(boxes.map(b=>b.top)).size).toBe(1);
  boxes.forEach((one,at)=>{if(at)expect(one.left).toBeGreaterThanOrEqual(boxes[at-1].right);});expect(boxes[3].right).toBeLessThanOrEqual(width);
  // no box round them (owner, 2026-12-22: "มันไม่ควรเป็นแบบนี้"): the one shown is known by the line under it
  expect(await views.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  for(const one of boxes){expect(one.height).toBeGreaterThanOrEqual(44);expect(one.fits).toBe(true);}
  const header=(await page.locator('.ksm-toolhero .ksm-hero-backdrop').boundingBox())!;
  await expect.poll(async()=>(await views.boundingBox())!.y-header.y-header.height).toBeGreaterThanOrEqual(6); // below the terracotta, not on it
  tops.push(boxes[0].top);
  await page.waitForTimeout(350);await shot(page,`tabs-${name}-${['ปฏิทิน','คัมบัง','ไทม์ไลน์'].indexOf(view)}`);
 }
 expect(new Set(tops).size).toBe(1); // the row stays under the finger from view to view
 // scrolled away, the row goes behind the pinned header, never over it
 await page.locator('#main-content').evaluate(el=>el.scrollTo(0,70));
 expect(await views.evaluate(el=>{const at=el.getBoundingClientRect(),head=document.querySelector('.ksm-toolhero .ksm-hero-backdrop')!.getBoundingClientRect();
  return at.top>=head.bottom||!el.contains(document.elementFromPoint(at.left+at.width/8,Math.min(at.bottom,head.bottom)-6));})).toBe(true);
 await page.waitForTimeout(350);await shot(page,`tabs-${name}-scrolled`);
 await page.locator('#main-content').evaluate(el=>el.scrollTo(0,0));
 await views.getByRole('tab',{name:'คัมบัง',exact:true}).click();await chosen('คัมบัง');
 await bar.getByRole('button',{name:'ปฏิทิน',exact:true}).click();await chosen('ปฏิทิน');
 await views.getByRole('tab',{name:'คัมบัง',exact:true}).click();await chosen('คัมบัง');
 await bar.getByRole('button',{name:'งาน',exact:true}).click();await chosen('รายการ');
 await page.goBack();await chosen('คัมบัง'); // back to where it was left
 await bar.getByRole('button',{name:'งาน',exact:true}).click();await chosen('รายการ');
 await bar.getByRole('button',{name:'ปฏิทิน',exact:true}).click();await chosen('ปฏิทิน');
});
// Owner, 2026-12-22: "ชื่อโปรเจกต์จะต้องใหญ่มากกว่ามูลค่าถูกไหม แล้วก็รองลงมา ... วันรับเงิน". The eye goes down the card in that order.
for(const [name,width,height,dark] of [['computer',1440,900,false],['iPad',820,1180,false],['phone 390',390,844,false],['phone 320 dark',320,640,true]] as const)test(`${name}: on a card the job's name is the largest, then the day its money comes, then how much`,async({page})=>{
 await open(page,width,height,'/calendar?view=board',dark);
 const card=page.locator('.wb-card').filter({has:page.locator('.wb-money')}).first();await expect(card).toBeVisible();
 const size=(selector:string)=>card.locator(selector).first().evaluate(el=>{const s=getComputedStyle(el),b=el.getBoundingClientRect();return {px:parseFloat(s.fontSize),weight:Number(s.fontWeight),top:b.top};});
 const title=await size('.wb-card-open b'),day=await size('.wb-payday'),money=await size('.wb-money strong'),client=await size('.wb-client');
 expect(title.px).toBeGreaterThan(day.px);expect(day.px).toBeGreaterThan(money.px);expect(money.px).toBeGreaterThan(client.px);
 expect(title.weight).toBeGreaterThan(day.weight);expect(day.weight).toBeGreaterThan(money.weight);expect(title.top).toBeLessThan(day.top);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);await shot(page,`order-${name.replace(/ /g,'-')}`);
});
