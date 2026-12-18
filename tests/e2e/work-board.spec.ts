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
   subscription:{status:'active',current_period_end:'2027-01-01T00:00:00Z'}}});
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
 await expect(page.getByRole('tab',{name:'บอร์ด'})).toHaveAttribute('aria-selected','true');
 await expect(column(page,'st-d1').getByTestId('board-card')).toContainText('คลิปรีวิวสกินแคร์');
 await expect(column(page,'st-brief').getByTestId('board-card')).toContainText('เลย 2 วัน');
 await expect(column(page,'none').getByTestId('board-card')).toContainText('ตัดต่อวิดีโอองค์กร');
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'board-computer');
 await column(page,'st-d1').getByTestId('board-card').dragTo(column(page,'st-cut'));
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
 expect((await brief.boundingBox())!.height).toBeGreaterThan(before+100); // it grows, no scrolling inside
 const narrow=(await side.boundingBox())!.width;
 await side.getByRole('button',{name:'ขยายหน้านี้'}).click();
 await expect.poll(async()=>(await side.boundingBox())!.width).toBeGreaterThan(narrow+200);
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.waitForTimeout(400);
 await shot(page,'job-page-wide');
 await side.getByRole('button',{name:'บันทึกบรีฟ'}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.note).toContain('ข้อ 16');
 // the status in its list: opened beside the field, chosen with one press
 await side.getByRole('button',{name:/^สถานะของ คลิปรีวิวสกินแคร์/}).click();
 await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name:'Approve',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'เลือกสถานะ'})).toHaveCount(0);
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-ok');
});

test('computer: it starts with no statuses; a typed name stays as a column, on the job\'s page and in the table',async({page})=>{
 const saved=await open(page,1365,900,'/calendar?view=board',false,null);
 await expect(page.locator('.wb-col')).toHaveCount(2); // ยังไม่มีสถานะ with every job in progress, and ส่งงานแล้ว
 await expect(column(page,'none').getByTestId('board-card')).toHaveCount(3);
 await expect(page.getByRole('button',{name:'จัดการสถานะ'})).toHaveCount(0);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'board-empty');
 // several in a row, as a list is written
 await page.getByTestId('work-board').getByRole('button',{name:'เพิ่มสถานะ'}).click();
 const name=page.getByLabel('ชื่อสถานะใหม่');
 for(const label of ['นัดลูกค้า','รอลูกค้าตรวจ','นัดลูกค้า']){await name.fill(label);await name.press('Enter');}
 await expect(page.locator('.wb-col')).toHaveCount(4); // the same name is the same status
 await name.press('Escape');
 await expect(name).toHaveCount(0);
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.label)).toEqual(['นัดลูกค้า','รอลูกค้าตรวจ']);
 expect(lastSettings(saved).monthlyRevenueGoal).toBe(20000);
 const [first,second]=lastSettings(saved).workStages;
 expect(first.tone).not.toBe(second.tone);
 await page.locator('.wb-card',{hasText:'ตัดต่อวิดีโอองค์กร'}).dragTo(column(page,first.id));
 await expect.poll(()=>lastJob(saved,'j3')?.workStage).toBe(first.id);

 // on a job's page: only their own words are offered, none of the app's; one typed there is taken by the job
 await page.getByTestId('board-card').getByText('คลิปรีวิวสกินแคร์').click();
 const side=page.getByRole('dialog',{name:/คลิปรีวิวสกินแคร์/});
 const field=side.getByRole('button',{name:/^สถานะของ/});
 const list=page.getByRole('dialog',{name:'เลือกสถานะ'});
 await expect(field).toContainText('ใส่สถานะ');
 await field.click();
 await expect(list.locator('.wb-option')).toHaveText(['นัดลูกค้า','รอลูกค้าตรวจ']);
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
 await expect(page.getByTestId('table-row')).toHaveCount(3);
 await page.getByRole('button',{name:/^สถานะของ คลิปรีวิวสกินแคร์/}).click();
 await list.getByRole('button',{name:'รอลูกค้าตรวจ',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe(second.id);
 await page.getByRole('button',{name:/^สถานะของ ถ่ายภาพสินค้า/}).click();
 await page.keyboard.type('คัดรูป');
 await page.keyboard.press('Enter');
 await expect.poll(()=>lastSettings(saved)?.workStages?.at(-1)?.label).toBe('คัดรูป');
 await expect.poll(()=>lastJob(saved,'j2')?.workStage).toBe(lastSettings(saved).workStages.at(-1).id);
 await calm(page); // the status in the cell says it: no message over the table
 await page.getByTestId('work-table').getByRole('button',{name:/^ทั้งหมด/}).click();
 await expect(page.getByTestId('table-row')).toHaveCount(5);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,'table-computer');
});

test('computer: the table is worked like a sheet: groups, search, sorting, a day and a status changed in the cell, a status recoloured from its list',async({page})=>{
 const saved=await open(page,1365,900,'/calendar?view=table');
 const table=page.getByTestId('work-table'),rows=page.getByTestId('table-row');
 await expect(rows).toHaveCount(3);
 await shot(page,'table-colours');
 await table.getByRole('button',{name:/^ดราฟ 1/}).first().click();
 await expect(rows).toHaveCount(1);
 await table.getByRole('button',{name:/^ทั้งหมด/}).click();
 await table.getByLabel('ค้นหางานหรือลูกค้า').fill('กาแฟ');
 await expect(rows).toHaveCount(1);
 await table.getByRole('button',{name:'ล้างคำค้นหา'}).click();
 await table.getByRole('button',{name:'มูลค่างาน'}).click();
 await table.getByRole('button',{name:'มูลค่างาน'}).click();
 await expect(rows.first()).toContainText('ตัดต่อวิดีโอองค์กร');
 await expect(table.getByRole('columnheader',{name:'มูลค่างาน'})).toHaveAttribute('aria-sort','descending');
 // the delivery day in its cell: the due day follows the credit term, as a card dragged on the calendar does
 await table.getByLabel('กำหนดส่งของ คลิปรีวิวสกินแคร์').fill('2026-12-18');
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-18',payDate:'2026-12-25'});
 await page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({postDate:'2026-12-16',payDate:'2026-12-23'});
 await calm(page);
 // ··· in the list: the name and one of ten colours, kept at once for every job
 await table.getByRole('button',{name:/^สถานะของ คลิปรีวิวสกินแคร์/}).click();
 const list=page.getByRole('dialog',{name:'เลือกสถานะ'});
 await page.waitForTimeout(200);
 await shot(page,'status-list');
 await list.getByRole('button',{name:'แก้ไขสถานะ ดราฟ 1'}).click();
 await expect(list.getByRole('group',{name:'สีของสถานะ'}).getByRole('button')).toHaveCount(10);
 await list.getByRole('button',{name:'ม่วง'}).click();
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
 await expect(page.getByRole('dialog').filter({hasText:'ชื่องาน'}).first()).toBeVisible();
});

test('computer: a delivered job takes a status of its own (กำลังจัดส่ง) and stays delivered, with its money as it was',async({page})=>{
 const saved=await open(page,1365,900,'/calendar?view=board',false,[{id:'st-ship',label:'กำลังจัดส่ง',tone:0}]);
 await page.getByTestId('board-card').filter({hasText:'โลโก้ร้านกาแฟ'}).dragTo(column(page,'st-ship'));
 const card=column(page,'st-ship').getByTestId('board-card');
 await expect(card).toContainText('โลโก้ร้านกาแฟ');
 await expect(card).toContainText('ส่งแล้ว 1 ธ.ค.');
 await expect.poll(()=>lastJob(saved,'j4')).toMatchObject({workStage:'st-ship',workStageSent:true,isPosted:true,pending:7000,postDate:'2026-12-01'});
 await calm(page);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'board-shipping');
 // back to ส่งงานแล้ว: the status comes off, the delivery stays
 await card.dragTo(column(page,'sent'));
 await expect(column(page,'sent').getByTestId('board-card')).toHaveCount(2);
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
 const views=page.getByRole('group',{name:'มุมมอง'});
 await expect(views.getByRole('button',{name:'บอร์ด'})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByTestId('work-board')).toBeVisible();
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,`phone-board-${width}`);
 await page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name:/ดราฟ 1/}).click();
 await page.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}).click();
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'ดราฟ 2',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d2');
 // delivering is its own button there, not a status; เลิกทำ takes it back
 await page.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}).click();
 await page.waitForTimeout(500);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,`phone-status-${width}`);
 // a status changed there: its name and colour in the same sheet
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'แก้ไขสถานะ ดราฟ 2'}).click();
 await expect(page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('group',{name:'สีของสถานะ'}).getByRole('button')).toHaveCount(10);
 await shot(page,`phone-colours-${width}`);
 await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'กลับ'}).click();
 await page.getByRole('button',{name:'บันทึกว่าส่งงานแล้ว'}).click();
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
 await expect(page.getByRole('button',{name:'บันทึกบรีฟ'})).toBeInViewport();
 // the save strip closes the sheet: no words of the brief under it
 expect(await page.locator('.wb-brief-actions').evaluate(el=>Math.round(innerHeight-el.getBoundingClientRect().bottom))).toBeLessThanOrEqual(1);
 await shot(page,`phone-brief-${width}`);
 await page.getByRole('button',{name:'บันทึกบรีฟ'}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.note).toContain('ข้อ 24');
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('job-files')).toHaveCount(0);

 await views.getByRole('button',{name:'ไทม์ไลน์'}).click();
 const timeline=page.getByTestId('phone-timeline');
 // the computer's own timeline: every month's sum and its jobs in sight, none to open first
 await expect(timeline.getByRole('region')).toHaveCount(4);
 await expect(timeline.getByRole('region').first()).toContainText('฿28,500');
 await expect(timeline.getByRole('region').nth(1)).toContainText('ตัดต่อวิดีโอองค์กร');
 await timeline.getByLabel('กรองรายการในไทม์ไลน์').selectOption({label:'รับแล้ว'});
 await expect(timeline.getByRole('region').first().getByRole('button')).toHaveText([/งานที่รับเงินแล้ว.*รับแล้ว ✓/]);
 await timeline.getByLabel('กรองรายการในไทม์ไลน์').selectOption({label:'ทั้งหมด'});
 await timeline.getByRole('button',{name:'ดูเพิ่มเติม 3 เดือน'}).click();
 await expect(timeline.getByRole('region')).toHaveCount(7);
 await timeline.getByRole('button',{name:'เดือนถัดไป'}).click();
 await expect(timeline.getByRole('region').first()).toContainText('฿30,000');
 await timeline.getByRole('button',{name:'เดือนนี้'}).click();
 await expect(timeline.getByRole('region')).toHaveCount(4);
 await timeline.getByRole('button',{name:/คลิปรีวิวสกินแคร์/}).click(); // the phone's own job sheet, with its brief and files
 await expect(page.getByTestId('job-files')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('job-files')).toHaveCount(0);
 await calm(page);
 await clearFromTop(page);await noSideScroll(page);
 await shot(page,`phone-timeline-${width}`);
 for(const name of ['รายการ','เดือน']){await views.getByRole('button',{name,exact:true}).click();await noSideScroll(page);await clearFromTop(page);await shot(page,`phone-${name==='เดือน'?'month':'list'}-${width}`);}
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
 await page.getByRole('tab',{name:'บอร์ด'}).click();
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
 await expect(page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button')).toHaveText([/ยังไม่มีสถานะ/,/นัดลูกค้า/,/ส่งงานแล้ว/]);
 await page.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}).click();
 const dialog=page.getByRole('dialog',{name:'สถานะงาน'});
 await dialog.getByLabel('ค้นหาหรือพิมพ์สถานะใหม่').fill('รอเสียงพากย์');
 await page.waitForTimeout(300);
 expect(await textOverlapIssues(page)).toEqual([]);
 await shot(page,'dark-phone-adding');
 await dialog.getByRole('button',{name:/เพิ่ม.*รอเสียงพากย์/}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((s:any)=>s.label)).toEqual(['นัดลูกค้า','รอเสียงพากย์']);
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe(lastSettings(saved).workStages[1].id);
 await page.waitForTimeout(400);
 await noSideScroll(page);
 await shot(page,'dark-phone-board');
 await page.getByRole('group',{name:'มุมมอง'}).getByRole('button',{name:'ไทม์ไลน์'}).click();
 await calm(page);
 await clearFromTop(page);
 await shot(page,'dark-phone-timeline');
});
