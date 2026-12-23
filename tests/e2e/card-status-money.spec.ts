import { test, expect, type Locator, type Page } from '@playwright/test';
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


// Owner, 2026-12-19: "เราสามารถปรับสถานะแล้วก็เปลี่ยนคำว่าเป็นรับเงินเลยได้ไหม แบบกูไม่อยากกดเข้าไปเปลี่ยนสถานะ", "ถึงจะรับเงินแล้วบางอันก็ยังทำไม่เสร็จ",
// "สถานะส่งงานรับเงินแล้ว มันต้องมีสถานะต่างหาก", "สีเฉด กูอยากให้มันหลายกว่านี้".
const cardOf=(page:Page,id:string)=>page.locator(`[data-testid="board-card"][data-job="${id}"]`);
// No status on a card is cut short by the words beside it.
const allWords=async(page:Page)=>expect(await page.locator('.wb-card-do .wb-tag, .wb-card-do .wb-tag *').evaluateAll(all=>all.filter(el=>el instanceof HTMLElement&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+1).map(el=>el.textContent))).toEqual([]);
const undo=(page:Page)=>page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).first().click();

test('computer: on the card itself the money is recorded at once and the job stays in its status; the status is changed there too',async({page})=>{
 const saved=await open(page,2600,1000);
 const card=cardOf(page,'j1');
 await expect(card).toBeVisible();await expect(column(page,'paid')).toBeInViewport({ratio:1});
 await shot(page,'e-board');
 await allWords(page);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 // paid, still worked on: it does not move
 await card.getByRole('button',{name:/^การรับเงินของ/}).click();
 const money=page.getByRole('dialog',{name:/^การรับเงินของ/});
 await expect(money.getByRole('button')).toHaveText(['ยังไม่รับเงิน','รับมัดจำ / บางส่วน',/^รับเงินครบ\s*วันนี้$/,'รับเงินครบวันอื่น','คิดเงินเพิ่ม']);
 await shot(page,'e-money-list');
 expect(await textOverlapIssues(page)).toEqual([]);
 await money.getByRole('button',{name:/^รับเงินครบ\s*วันนี้$/}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({paymentStatus:'paid',received:5000,pending:0,payDate:'2026-12-12',isPosted:false,workStage:'st-d1'});
 await expect(column(page,'st-d1').getByTestId('board-card')).toContainText('รับเงินครบ');
 await expect(page.locator('.app-toast')).toContainText('งานยังอยู่ในสถานะกำลังทำ');
 await shot(page,'e-paid-still-working');
 await undo(page);
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({received:0,pending:5000,payDate:'2026-12-23',isPosted:false,workStage:'st-d1'});
 await expect(card).toContainText('ยังไม่รับเงิน');
 await calm(page);
 // the status, from the same card: the person's own first, the two ends under them
 await card.getByRole('button',{name:'สถานะของ คลิปรีวิวสกินแคร์: ดราฟ 1'}).click();
 const list=page.getByRole('dialog',{name:'เลือกสถานะ'});
 await expect(list.getByRole('list',{name:'งานเสร็จแล้ว'}).getByRole('button')).toHaveText(['ส่งงานแล้ว','รับเงินแล้ว']);
 await page.waitForTimeout(150);
 await shot(page,'e-status-list');
 expect(await textOverlapIssues(page)).toEqual([]);
 await list.getByRole('button',{name:'ดราฟ 2',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d2');
 await expect(page.getByRole('dialog')).toHaveCount(0); // the job was never opened
 await calm(page);
 // delivered and paid in one press, and back as it was
 await card.getByRole('button',{name:/^สถานะของ/}).click();
 await list.getByRole('button',{name:'รับเงินแล้ว',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({isPosted:true,workStageSent:false,paymentStatus:'paid',received:5000,pending:0,payDate:'2026-12-12',postDate:'2026-12-16'});
 await expect(column(page,'paid').getByTestId('board-card').first()).toContainText('คลิปรีวิวสกินแคร์');
 await expect(cardOf(page,'j1').getByRole('button',{name:/^การรับเงินของ/})).toHaveText('รับครบ');
 await expect(cardOf(page,'j1').locator('.wb-payday')).toHaveText('เงินเข้าแล้ว 12 ธ.ค.'); // the day it came is where its pay day was
 await allWords(page);
 await undo(page);
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({isPosted:false,workStage:'st-d2',received:0,pending:5000,payDate:'2026-12-23'});
 await expect(column(page,'st-d2').getByTestId('board-card')).toHaveCount(1);
});

test('computer: ส่งงานแล้ว waits for money; received, the card is in รับเงินแล้ว; dragged back, it is not received after all',async({page})=>{
 const saved=await open(page,2600,1000);
 await expect(column(page,'sent').getByTestId('board-card')).toHaveCount(1);
 await expect(column(page,'paid').getByTestId('board-card')).toHaveCount(1);
 await cardOf(page,'j4').getByRole('button',{name:/^การรับเงินของ/}).click();
 await page.getByRole('dialog').getByRole('button',{name:/^รับเงินครบ\s*วันนี้$/}).click();
 await expect(column(page,'paid').getByTestId('board-card').first()).toContainText('โลโก้ร้านกาแฟ'); // the money that came last is first
 await expect(column(page,'sent').getByTestId('board-card')).toHaveCount(0);
 await expect.poll(()=>lastJob(saved,'j4')).toMatchObject({isPosted:true,received:7000,pending:0,postDate:'2026-12-01'});
 await calm(page);
 await cardOf(page,'j4').dragTo(column(page,'sent'),{targetPosition:{x:120,y:90}});
 await expect.poll(()=>lastJob(saved,'j4')).toMatchObject({isPosted:true,received:0,pending:7000,paymentStatus:'unpaid',postDate:'2026-12-01'});
 await expect(page.locator('.app-toast')).toContainText('เปลี่ยนเป็นยังไม่รับเงินแล้ว');
 await undo(page);
 await expect.poll(()=>lastJob(saved,'j4')).toMatchObject({received:7000,pending:0,paymentStatus:'paid'});
 await calm(page);
 // dropped on รับเงินแล้ว from a status of the person's own
 await cardOf(page,'j2').dragTo(column(page,'paid'),{targetPosition:{x:120,y:90}});
 await expect.poll(()=>lastJob(saved,'j2')).toMatchObject({isPosted:true,pending:0,paymentStatus:'paid',workStageSent:false});
 await shot(page,'e-paid-column');
 await calm(page);
 // a paid job takes one of the person's own again: work in progress once more, and still paid
 await cardOf(page,'j2').getByRole('button',{name:/^สถานะของ/}).click();
 await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name:'Approve',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j2')).toMatchObject({workStage:'st-ok',workStageSent:false,isPosted:false,pending:0,paymentStatus:'paid'});
 await expect(column(page,'st-ok').getByTestId('board-card')).toContainText('รับเงินครบ');
});

test('computer: instalments are received on the job, so the card opens it and รับเงินแล้ว is not offered; another day is asked for',async({page})=>{
 const was=JOBS[0];
 JOBS[0]={...was,installments:[{id:'i1',label:'งวดที่ 1',amount:2500,status:'pending',dueDate:'2026-12-20'},{id:'i2',label:'งวดที่ 2',amount:2500,status:'pending',dueDate:'2026-12-30'}]} as any;
 try{
  const saved=await open(page,2600,1000);
  const card=cardOf(page,'j1');
  await card.getByRole('button',{name:/^สถานะของ/}).click();
  await expect(page.getByRole('list',{name:'งานเสร็จแล้ว'}).getByRole('button')).toHaveText(['ส่งงานแล้ว']);
  await page.keyboard.press('Escape');
  await card.getByRole('button',{name:/^การรับเงินของ/}).click();
  const job=page.getByTestId('calendar-job-peek');
  await expect(job).toContainText('แบ่ง 2 งวด');
  await page.keyboard.press('Escape');
  await expect(job).toHaveCount(0);
  await card.dragTo(column(page,'paid'),{targetPosition:{x:120,y:90}});
  await expect(job).toContainText('แบ่ง 2 งวด');
  expect(lastJob(saved,'j1')).toBeUndefined(); // nothing was changed
  await page.keyboard.press('Escape');
  await cardOf(page,'j2').getByRole('button',{name:/^การรับเงินของ/}).click();
  await page.getByRole('dialog').getByRole('button',{name:'รับเงินครบวันอื่น'}).click();
  await expect(page.getByRole('dialog',{name:'บันทึกรับเงิน'})).toContainText('วันที่');
 }finally{JOBS[0]=was;}
});

test('computer: 48 colours in one palette, each with its name; a bright one is worn by the tag and its column',async({page})=>{
 const saved=await open(page,1440,900);
 const before=await column(page,'st-d1').evaluate(el=>getComputedStyle(el).backgroundColor);
 await column(page,'st-d1').getByRole('button',{name:'แก้ไขสถานะ ดราฟ 1'}).click();
 const edit=page.getByRole('dialog',{name:'แก้ไขสถานะ ดราฟ 1'}),all=edit.getByRole('group',{name:'สีของสถานะ'}).getByRole('button');
 await expect(all).toHaveCount(48);
 const names=await all.evaluateAll(list=>list.map(el=>el.getAttribute('aria-label')));
 expect(new Set(names).size).toBe(48);
 expect(new Set(await all.evaluateAll(list=>list.map(el=>getComputedStyle(el).backgroundColor))).size).toBe(48);
 await edit.getByRole('button',{name:'น้ำเงิน เฉดสด',exact:true}).click();
 await page.mouse.move(5,5);
 await shot(page,'e-colours');
 expect(await textOverlapIssues(page)).toEqual([]);
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]?.tone).toBe(35);
 expect(await column(page,'st-d1').evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(before);
 await expect(edit.getByRole('button',{name:'น้ำเงิน เฉดสด',exact:true})).toHaveAttribute('aria-pressed','true');
});

for(const dark of [false,true])test(`computer ${dark?'dark':'light'}: strong shades side by side on the board`,async({page})=>{
 await open(page,2600,1000,'/calendar?view=board',dark,STAGES.map((stage,at)=>({...stage,tone:[24,37,16,35,46][at]})));
 await page.waitForTimeout(300);
 expect(await textOverlapIssues(page)).toEqual([]);await noSideScroll(page);
 await shot(page,`e-strong-${dark?'dark':'light'}`);
});

for(const [width,height,dark] of [[390,844,false],[320,640,false],[390,844,true]] as const)test(`phone ${width}${dark?' dark':''}: work and money changed on the card, 44px each; twelve colours and their four shades`,async({page})=>{
 const saved=await open(page,width,height,'/calendar?view=board',dark);
 const jump=(name:RegExp)=>page.getByRole('group',{name:'ไปที่สถานะ'}).getByRole('button',{name}).click();
 await jump(/ดราฟ 1/);
 const card=cardOf(page,'j1');
 await expect(card).toBeInViewport({ratio:0.9});
 const status=card.getByRole('button',{name:'ย้ายสถานะของ คลิปรีวิวสกินแคร์'}),money=card.getByRole('button',{name:/^การรับเงินของ/});
 for(const part of [status,money])expect((await part.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await page.waitForTimeout(400);
 await shot(page,`e-phone-board-${width}${dark?'-dark':''}`);
 await clearFromTop(page);await noSideScroll(page);
 // Scrolled to the card as it is when pressed, the page is measured before the sheet is there, and each sheet below by its own words: with a
 // sheet over everything the checker cannot tell that the tabs gone up behind the solid header are not seen.
 await money.scrollIntoViewIfNeeded();
 expect(await textOverlapIssues(page)).toEqual([]);
 const onSheet=async(sheet:Locator)=>{const words=(await sheet.innerText()).replace(/\s+/g,' ');return(await textOverlapIssues(page)).filter(issue=>[issue.a,issue.b].some(text=>text&&words.includes(text.replace(/\s+/g,' ').trim())));};
 await money.click();
 const sheet=page.getByRole('dialog',{name:/^การรับเงินของ/});
 await page.waitForTimeout(400);
 await shot(page,`e-phone-money-${width}${dark?'-dark':''}`);
 expect(await onSheet(sheet)).toEqual([]);
 for(const row of await sheet.locator('.wb-option').all())expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await sheet.getByRole('button',{name:/^รับเงินครบ\s*วันนี้$/}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({paymentStatus:'paid',received:5000,isPosted:false,workStage:'st-d1'});
 await expect(card).toContainText('รับเงินครบ');
 await calm(page);
 await status.click();
 const list=page.getByRole('dialog',{name:'สถานะงาน'});
 await page.waitForTimeout(400);
 await shot(page,`e-phone-status-${width}${dark?'-dark':''}`);
 expect(await onSheet(list)).toEqual([]);
 await list.getByRole('button',{name:'แก้ไขสถานะ ดราฟ 1'}).click();
 await list.getByRole('button',{name:'ชมพู',exact:true}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]?.tone).toBe(4);
 await list.getByRole('button',{name:'สด',exact:true}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]?.tone).toBe(28);
 // another colour keeps the shade
 await list.getByRole('button',{name:'น้ำเงิน',exact:true}).click();
 await expect.poll(()=>lastSettings(saved)?.workStages?.[2]?.tone).toBe(35);
 for(const name of ['สีของสถานะ','เฉดของสี'])for(const swatch of await list.getByRole('group',{name}).getByRole('button').all()){const box=(await swatch.boundingBox())!;expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(width<360?40:44);}
 await shot(page,`e-phone-colours-${width}${dark?'-dark':''}`);
 expect(await onSheet(list)).toEqual([]);
 await list.getByRole('button',{name:'กลับ'}).click();
 // already paid: finishing the work puts it in รับเงินแล้ว
 await list.getByRole('button',{name:'ส่งงานแล้ว',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({isPosted:true,pending:0,paymentStatus:'paid'});
 await calm(page);
 await jump(/รับเงินแล้ว/);
 await expect(column(page,'paid').getByTestId('board-card').first()).toContainText('คลิปรีวิวสกินแคร์');
 await allWords(page);
 await page.waitForTimeout(500);
 await shot(page,`e-phone-paid-${width}${dark?'-dark':''}`);
 await clearFromTop(page);await noSideScroll(page);
});
