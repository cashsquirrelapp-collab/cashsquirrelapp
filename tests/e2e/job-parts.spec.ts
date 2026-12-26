import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// งานย่อย (owner, 2026-12-19: "เขาเหมา 30 คลิป ... มันต้องแยกเป็นแต่ละโปรเจกต์ แต่ว่ามันเป็นเงินก้อนเดียวกัน ... 30 คลิปนั้นมันก็จะมีดราฟที่ต้องส่งของ
// แต่ละอัน"): the pieces of one job, each with its own status, day, brief and files; the money on the job, once.
const user={adminLevel:'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,post:string,pay:string,over:object={})=>({id,name,value:5000,received:0,pending:5000,client:'แบรนด์ บี',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:false,...over});
const STAGES=[['st-brief','รับบรีฟ'],['st-d1','ดราฟ 1'],['st-ok','Approve']].map(([id,label],tone)=>({id,label,tone}));
const day=(n:number)=>new Date(Date.UTC(2026,11,n)).toISOString().slice(0,10);
// 30 clips a day apart, the first 12 out.
const CLIPS=Array.from({length:30},(_,i)=>({id:`p-${i+1}`,name:`คลิป ${i+1}`,date:day(i+1),...(i<12?{sent:true,sentDate:day(i+1)}:i<14?{stage:'st-d1'}:{})}));
const JOBS=[
 job('lot','แพ็กเกจคลิปสั้น 30 คลิป','2027-01-05','2027-01-12',{value:45000,received:20000,pending:25000,status:'partial',paymentStatus:'partial',depositAmount:20000,depositDate:'2026-12-01',workStage:'st-brief',parts:CLIPS}),
 job('one','โลโก้ร้านกาแฟ','2026-12-20','2026-12-27'),
];
const FILE={id:'22222222-2222-4222-8222-222222222222',kind:'other',fileName:'สัญญา.pdf',mimeType:'application/pdf',sizeBytes:120000,jobId:'lot',jobName:'แพ็กเกจคลิปสั้น 30 คลิป',client:null,createdAt:'2026-12-11T03:00:00Z'};

// What the person writes on every piece in their own words (owner, 2026-12-23: "ว่าอันนี้เป็นของคนงานคนไหน ... เป็นช่องเอาไว้เขียนหรือเอาไว้ติ๊กก็ได้").
const PART_COLUMNS=[{id:'cf-who001',label:'คนทำ',kind:'choice',options:[{id:'st-mint',label:'มิ้นท์',tone:3}]},{id:'cf-link01',label:'ลิงก์งาน',kind:'text'},{id:'cf-paid01',label:'จ่ายช่างแล้ว',kind:'check'},{id:'cf-fee001',label:'ค่าจ้าง',kind:'money'}];
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');

async function open(page:Page,width:number,height:number,{path='/calendar?view=board',dark=false,columns=undefined as undefined|typeof PART_COLUMNS,list=JOBS as object[]}={}){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 const jobs=structuredClone(list) as any[],saved:any[]=[],files:any[]=[FILE],uploads:any[]=[];
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const)await page.route(p,r=>r.fulfill({json:j}));
 await page.route('**/api/vault',r=>r.fulfill({json:{files}}));
 await page.route('**/api/vault-file*',r=>r.fulfill({contentType:'image/png',body:PNG}));
 await page.route('**/api/vault-upload*',r=>{const meta=JSON.parse(decodeURIComponent(r.request().headers()['x-vault-meta']));uploads.push(meta);const file={...FILE,id:`33333333-3333-4333-8333-33333333333${uploads.length}`,fileName:meta.fileName,mimeType:'image/png',jobId:meta.jobId};files.unshift(file);return r.fulfill({json:{file}});});
 await page.route('**/api/data*',async r=>{
  if(r.request().method()==='POST'){saved.push(...r.request().postDataJSON().changes);return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{snapshot:{jobs,expenses:[],goals:[],invoices:[],
   settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',workStages:STAGES,...(columns?{partColumns:columns}:{})},
   statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],
   notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:'U1'},avatar_data_url:null,issuer_profile:null},
   versions:{cashflow_jobs:Object.fromEntries(jobs.map(item=>[item.id,1])),cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
   subscription:{status:'active',current_period_end:'2027-01-01T00:00:00Z'}}});
 });
 await page.addInitScript(([email,isDark])=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');if(isDark)localStorage.setItem('cashflow_theme_pref',JSON.stringify({mode:'dark',darkFrom:'18:00',lightFrom:'06:00',asked:true}));},[user.email,dark] as const);
 await page.setViewportSize({width,height});
 await page.goto(path);
 return {saved,uploads};
}
const parts=(saved:any[],id='lot')=>saved.filter(c=>c.table==='cashflow_jobs'&&c.id===id).at(-1)?.data?.parts as any[]|undefined;
const lastJob=(saved:any[],id='lot')=>saved.filter(c=>c.table==='cashflow_jobs'&&c.id===id).at(-1)?.data;
const card=(page:Page,id:string)=>page.locator(`[data-testid="board-card"][data-job="${id}"]`).first();
const row=(page:Page,name:string)=>page.getByTestId('job-part').filter({has:page.getByText(name,{exact:true})});
const names=(page:Page)=>page.getByTestId('job-part').evaluateAll(all=>all.map(el=>(el as HTMLElement).dataset.part));
const noSideScroll=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const shot=async(page:Page,name:string)=>{if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/${name}.png`});};
const settled=async(page:Page)=>{await page.waitForTimeout(350);await expect.poll(()=>textOverlapIssues(page)).toEqual([]);await noSideScroll(page);};

test('computer: the lot is one card; inside, a piece is ticked, moved in the order, and given its own status, brief and file; the money never moves',async({page})=>{
 const {saved,uploads}=await open(page,1440,900);
 await expect(card(page,'lot')).toContainText('ส่งแล้ว 12/30');
 await expect(card(page,'lot')).toContainText('คลิป 13');
 await expect(page.getByTestId('board-card')).toHaveCount(2);
 await settled(page);await shot(page,'parts-card');
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek');
 await expect(box.getByTestId('job-parts')).toContainText('ส่งแล้ว 12/30');
 // what is still to do, ten at a time; the delivered are one line to unfold
 await expect.poll(()=>names(page)).toEqual(Array.from({length:10},(_,i)=>`p-${i+13}`));
 await settled(page);await shot(page,'parts-window');
 await box.getByRole('button',{name:'ส่งงานแล้ว 12'}).click();
 await expect(page.getByTestId('job-part')).toHaveCount(22);
 await settled(page);await shot(page,'parts-window-out');
 await box.getByRole('button',{name:'ส่งงานแล้ว 12'}).click();
 await expect(page.getByTestId('job-part')).toHaveCount(10);
 // the dots to carry a row by are on the sheet's edge, inside the window
 await row(page,'คลิป 14').hover();
 expect((await row(page,'คลิป 14').locator('.wb-part-grip').boundingBox())!.x).toBeGreaterThan((await box.boundingBox())!.x);
 await row(page,'คลิป 13').getByRole('checkbox').click();
 await expect(box.getByTestId('job-parts')).toContainText('ส่งแล้ว 13/30');
 await expect.poll(()=>parts(saved)?.[12]).toMatchObject({sent:true,sentDate:'2026-12-12'});
 await expect(row(page,'คลิป 13')).toBeVisible(); // it stays in sight where it was ticked
 // what can be seen where it was pressed is not said over the page as well (owner, 2026-12-23: "ตรงนี้เอาออก"); pressed again, it is not sent
 await expect(box.locator('.wb-saved:not(:empty)')).toHaveCount(0);
 await expect(box.getByRole('button',{name:'เลิกทำ'})).toHaveCount(0);
 await row(page,'คลิป 13').getByRole('checkbox').click();
 await expect.poll(()=>parts(saved)?.[12].sent??false).toBe(false);
 // another place in the order
 await row(page,'คลิป 15').dragTo(row(page,'คลิป 13'));
 await expect.poll(()=>parts(saved)?.slice(12,15).map(part=>part.name)).toEqual(['คลิป 15','คลิป 13','คลิป 14']);
 await expect.poll(async()=>(await names(page)).slice(0,3)).toEqual(['p-15','p-13','p-14']);
 // a status typed on a piece joins the account's own list
 await row(page,'คลิป 15').getByRole('button',{name:'สถานะของ คลิป 15'}).click();
 await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('textbox').fill('รอลูกค้าตรวจ');
 await page.keyboard.press('Enter');
 await expect(row(page,'คลิป 15')).toContainText('รอลูกค้าตรวจ');
 await expect.poll(()=>saved.filter(c=>c.id==='settings').at(-1)?.data?.workStages?.at(-1)?.label).toBe('รอลูกค้าตรวจ');
 // its own page
 await row(page,'คลิป 13').locator('.wb-part-name').click();
 const piece=box.getByTestId('part-page');
 await expect(box).toContainText('14 จาก 30');
 await expect(piece.getByTestId('job-files')).not.toContainText('สัญญา.pdf');
 await piece.getByTestId('job-brief').fill('ดราฟแรก https://example.com/draft-13');
 await expect.poll(()=>parts(saved)?.find(part=>part.id==='p-13')?.note).toBe('ดราฟแรก https://example.com/draft-13');
 await piece.getByTestId('job-file-input').setInputFiles({name:'ปกคลิป 13.png',mimeType:'image/png',buffer:PNG});
 await expect(piece.getByTestId('job-files')).toContainText('ปกคลิป 13.png');
 expect(uploads[0]).toMatchObject({jobId:'lot'});
 await expect.poll(()=>parts(saved)?.find(part=>part.id==='p-13')).toMatchObject({note:'ดราฟแรก https://example.com/draft-13',files:['33333333-3333-4333-8333-333333333331']});
 await settled(page);await shot(page,'parts-piece');
 // the next one, then back to the job: the piece is in sight, and its file is not among the job's
 await box.getByRole('button',{name:'งานย่อยถัดไป'}).click();
 await expect(box).toContainText('15 จาก 30');
 await expect(piece.getByTestId('job-brief')).toHaveValue('');
 await box.getByRole('button',{name:'งานย่อยก่อนหน้า'}).click();
 await box.getByRole('button',{name:'แพ็กเกจคลิปสั้น 30 คลิป'}).click();
 await expect(row(page,'คลิป 13')).toBeInViewport();
 await expect(row(page,'คลิป 13')).toContainText('มีบรีฟ');
 // its picture stands where the page's mark was, and across its card on the board
 await expect(row(page,'คลิป 13').locator('.wb-part-name img')).toHaveAttribute('src',/33333333/);
 await expect(row(page,'คลิป 14').locator('.wb-part-name img')).toHaveCount(0);
 await box.getByRole('button',{name:'คัมบัง'}).click();
 await expect(box.locator('.wb-card-cover img')).toHaveCount(1);
 await settled(page);await shot(page,'parts-picture');
 await box.getByRole('button',{name:'รายการ'}).click();
 await expect(box.getByTestId('job-files')).toContainText('สัญญา.pdf');
 await expect(box.getByTestId('job-files')).not.toContainText('ปกคลิป 13.png');
 expect(lastJob(saved)).toMatchObject({value:45000,received:20000,pending:25000,isPosted:false,postDate:'2027-01-05',workStage:'st-brief'});
});

test('computer: the pieces have a board of their own, also with the window filling the screen; every piece out offers to deliver the job',async({page})=>{
 const {saved}=await open(page,1440,900);
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek');
 await box.getByRole('button',{name:'คัมบัง'}).click();
 const board=box.getByRole('group',{name:'บอร์ดงานย่อย'});
 const column=(id:string)=>board.locator(`.wb-col[data-stage="${id}"]`);
 await expect(column('sent').getByTestId('board-card')).toHaveCount(12); // all of them, unlike the jobs' board
 await expect(column('st-d1').getByTestId('board-card')).toHaveCount(2);
 await expect(board).not.toContainText('฿');
 await settled(page);await shot(page,'parts-board');
 await box.locator('.wb-page').evaluate(el=>el.scrollTo(0,200)); // read on a little, so filling the screen has a place to come back from
 expect(await box.locator('.wb-page').evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 await box.getByRole('button',{name:'ขยายเต็มจอ'}).click();
 await expect(column('none').getByText('ยังไม่มีสถานะ')).toBeInViewport(); // from the top, however far down the page was
 expect(await box.locator('.wb-page').evaluate(el=>el.scrollTop)).toBe(0);
 await settled(page);await shot(page,'parts-board-full');
 await column('st-ok').getByText('Approve').scrollIntoViewIfNeeded(); // both columns in sight, as a hand needs them
 // let go far under a short column's last line, still in sight above the foot of the window: it is that column's
 await column('st-d1').locator('[data-job="p-13"]').dragTo(column('st-ok'),{targetPosition:{x:100,y:290}});
 await expect.poll(()=>parts(saved)?.[12]).toMatchObject({stage:'st-ok'});
 expect(parts(saved)?.[12].sent??false).toBe(false);
 expect(lastJob(saved).workStage).toBe('st-brief');
 await board.getByRole('button',{name:'เพิ่มงานย่อยใน Approve'}).click();
 await box.getByLabel('ชื่องานย่อย').fill('ปกคลิป');
 await box.getByRole('button',{name:'เพิ่ม',exact:true}).last().click();
 await expect(column('st-ok')).toContainText('ปกคลิป');
 await box.getByRole('button',{name:'รายการ'}).click();
 await settled(page);await shot(page,'parts-full');
});

test('computer: a job becomes 30 pieces with one name and a count, on days of their own that show on the calendar',async({page})=>{
 const {saved}=await open(page,1440,900);
 await card(page,'one').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek');
 await settled(page);await shot(page,'parts-none');
 await box.getByRole('button',{name:'แยกเป็นงานย่อย'}).click();
 await box.getByLabel('ชื่องานย่อย').fill('คลิป');
 await box.getByLabel('จำนวนชิ้น').fill('30');
 await box.getByLabel('กำหนดส่งชิ้นแรก').fill('2026-12-14');
 await box.getByLabel('ห่างกันกี่วัน').fill('2');
 await expect(box.getByTestId('add-parts')).toContainText('คลิป 1 ถึง คลิป 30');
 await settled(page);await shot(page,'parts-form');
 await box.getByRole('button',{name:'เพิ่ม 30 ชิ้น'}).click();
 await expect.poll(()=>parts(saved,'one')?.map(part=>part.date).slice(0,3)).toEqual(['2026-12-14','2026-12-16','2026-12-18']);
 expect(parts(saved,'one')).toHaveLength(30);
 expect(lastJob(saved,'one')).toMatchObject({value:5000,pending:5000});
 await box.getByRole('button',{name:'ดูอีก 20 ชิ้น'}).click();
 await expect(page.getByTestId('job-part')).toHaveCount(30);
 await box.getByRole('button',{name:'เพิ่มงานย่อย'}).first().click();
 await box.getByLabel('จำนวนชิ้น').fill('90');
 await expect(box.getByTestId('add-parts')).toContainText('เพิ่มได้อีก 70 ชิ้นในงานนี้');
 await page.keyboard.press('Escape');
 await expect(box.getByTestId('add-parts')).toHaveCount(0);await expect(box).toBeVisible();
 await box.getByRole('button',{name:'ปิด',exact:true}).click();
 await page.getByRole('tab',{name:'ปฏิทิน'}).click();
 const piece=page.locator('.wb-daycard').filter({hasText:'คลิป 1 · โลโก้ร้านกาแฟ'});
 await expect(piece).toBeVisible();
 await settled(page);await shot(page,'parts-calendar');
 await piece.click();
 await expect(box).toContainText('1 จาก 30');
});

// The tick is the status's own (owner, 2026-12-23: "กูอยู่ดราฟต์หนึ่ง กูติ๊กคำว่าส่งแล้ว ... กูแก้สถานะเป็นดราฟต์สอง ตรงที่ติ๊กคำว่าส่งแล้วจะยังไม่ติ๊ก เพราะว่าเราส่งแค่
// ดราฟต์หนึ่ง ถ้าเราเปลี่ยนสถานะกลับเป็นดราฟต์หนึ่ง แสดงว่ามันส่งแล้วก็จะติ๊ก"). The job's money has no part in it.
test('ส่งแล้ว is written down under the status it has: another status is not sent yet, and back at the first one it is, on its day',async({page})=>{
 const {saved}=await open(page,1440,900);
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek'),piece=row(page,'คลิป 14'),tick=piece.getByRole('checkbox');
 const pick=async(name:string)=>{await piece.getByRole('button',{name:'สถานะของ คลิป 14'}).click();await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name,exact:true}).click();};
 await tick.click();
 await expect.poll(()=>parts(saved)?.[13]).toMatchObject({sent:true,sentDate:'2026-12-12',stage:'st-d1',date:'2026-12-14'});
 await expect(piece).toContainText('ดราฟ 1');await expect(piece).toContainText('14 ธ.ค.');await expect(piece).toContainText('12 ธ.ค.');
 // it was sent the day before
 await piece.getByLabel('วันที่ส่ง คลิป 14').fill('2026-12-11');
 await expect.poll(()=>parts(saved)?.[13].sentDate).toBe('2026-12-11');
 // the client answers and the status moves on: nothing has gone out at that one yet, and the words say so
 await pick('Approve');
 await expect.poll(()=>parts(saved)?.[13]).toMatchObject({sent:false,sentDate:null,stage:'st-ok',date:'2026-12-14'});
 await expect(tick).toHaveAttribute('aria-checked','false');
 await expect(box.locator('.wb-saved')).toContainText('ย้าย คลิป 14 ไป Approve แล้ว · ยังไม่ได้ส่ง');
 await expect(box.getByTestId('job-parts')).toContainText('ส่งแล้ว 12/30');
 // back at ดราฟ 1: that one was sent, on the 11th
 await pick('ดราฟ 1');
 await expect.poll(()=>parts(saved)?.[13]).toMatchObject({sent:true,sentDate:'2026-12-11',stage:'st-d1',stageSent:true});
 await expect(tick).toHaveAttribute('aria-checked','true');
 await expect(box.locator('.wb-saved')).toContainText('ย้าย คลิป 14 ไป ดราฟ 1 แล้ว · ส่งแล้ว 11 ธ.ค.');
 await expect(box.getByTestId('job-parts')).toContainText('ส่งแล้ว 13/30');
 await expect(box.getByRole('button',{name:'ส่งงานแล้ว 12'})).toBeVisible(); // it is not put away by the tick
 // on their board it stands under its status, with the day it was sent
 await box.getByRole('button',{name:'คัมบัง'}).click();
 await expect(box.locator('.wb-col[data-stage="st-d1"] [data-job="p-14"]')).toContainText('ส่งแล้ว 11 ธ.ค.');
 await box.getByRole('button',{name:'รายการ'}).click();
 // Approve sent too, on its own day: each status shows its own
 await pick('Approve');
 await tick.click();
 await expect.poll(()=>parts(saved)?.[13]).toMatchObject({sent:true,sentDate:'2026-12-12',stage:'st-ok',sentAt:{'st-d1':'2026-12-11','st-ok':'2026-12-12'}});
 // unticked there, only that status forgets; everything else is as it was
 await tick.click();
 await expect.poll(()=>parts(saved)?.[13].sent??false).toBe(false);
 expect(parts(saved)?.[13]).toMatchObject({stage:'st-ok',date:'2026-12-14',sentAt:{'st-d1':'2026-12-11'}});
 // put under ส่งงานแล้ว by its status, it is finished: sent, whatever was ticked on the way
 await pick('ส่งงานแล้ว');
 await expect.poll(()=>parts(saved)?.[13].sent).toBe(true);
 expect(parts(saved)?.[13].stageSent??false).toBe(false);
 // none of it touched the job or its money
 expect(lastJob(saved)).toMatchObject({value:45000,received:20000,pending:25000,paymentStatus:'partial',isPosted:false,workStage:'st-brief'});
});

test('columns of their own on the pieces: made there, written in, ticked, shared by every job, and never the job\'s money',async({page})=>{
 const {saved}=await open(page,1440,900);
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek'),settings=()=>saved.filter(c=>c.id==='settings').at(-1)?.data;
 const add=async(label:string,kind:string)=>{
  await box.locator('.wb-part-plus button').click();
  const form=page.getByTestId('new-column');
  await form.getByLabel('ชื่อคอลัมน์').fill(label);
  await expect(form.getByRole('radio',{name:'สูตรคำนวณ'})).toHaveCount(0);
  await form.getByRole('radio',{name:kind,exact:true}).click();
  await form.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
  await expect(form).toHaveCount(0);
 };
 await add('คนทำ','ตัวเลือก');await add('จ่ายช่างแล้ว','ทำเครื่องหมาย');await add('ค่าจ้าง','จำนวนเงิน');
 await expect.poll(()=>settings()?.partColumns?.map((c:any)=>[c.label,c.kind])).toEqual([['คนทำ','choice'],['จ่ายช่างแล้ว','check'],['ค่าจ้าง','money']]);
 expect(settings()?.jobColumns??[]).toEqual([]);
 const [who,paid,fee]=settings().partColumns.map((c:any)=>c.id as string);
 const piece=row(page,'คลิป 13'),cell=(id:string)=>piece.locator(`[data-own="${id}"]`);
 await cell(who).getByRole('button').first().click();
 await page.getByRole('dialog').last().getByRole('textbox').fill('มิ้นท์');await page.keyboard.press('Enter');
 await expect(cell(who)).toContainText('มิ้นท์');
 await cell(paid).getByRole('checkbox').click();
 await cell(fee).locator('input').fill('1500');await cell(fee).locator('input').press('Enter');
 await expect.poll(()=>settings()?.partColumns?.[0].options?.[0]?.label).toBe('มิ้นท์');
 await expect.poll(()=>parts(saved)?.[12].fields).toEqual({[who]:settings().partColumns[0].options[0].id,[paid]:true,[fee]:1500});
 await expect(cell(fee)).toContainText('฿1,500');
 expect(lastJob(saved)).toMatchObject({value:45000,received:20000,pending:25000});
 expect(lastJob(saved).fields??{}).toEqual({});
 // the name stays in sight when the sheet goes by sideways, and the page itself never does
 await box.locator('.wb-partlist').evaluate(el=>{el.scrollLeft=9999;});
 expect((await piece.locator('.wb-part-name').boundingBox())!.x).toBeGreaterThanOrEqual((await box.locator('.wb-partlist').boundingBox())!.x-1);
 await page.waitForTimeout(350);await shot(page,'parts-own');await noSideScroll(page);
 await box.locator('.wb-partlist').evaluate(el=>{el.scrollLeft=0;}); // measured as it opens: the name lies over what has gone by under it
 await settled(page);
 // on the piece's own page too
 await piece.locator('.wb-part-name').click();
 const own=page.getByTestId('part-page');
 for(const word of ['คนทำ','มิ้นท์','จ่ายช่างแล้ว','ค่าจ้าง'])await expect(own).toContainText(word);
 await settled(page);await shot(page,'parts-own-piece');
 await box.getByRole('button',{name:'แพ็กเกจคลิปสั้น 30 คลิป'}).click();
 // taken away, after it says how much is in it; back with one press
 await box.locator('.wb-partlist').evaluate(el=>{el.scrollLeft=9999;});
 await box.getByRole('button',{name:'แก้ไขคอลัมน์ ค่าจ้าง'}).click();
 await page.getByRole('button',{name:'ลบคอลัมน์'}).click();
 await expect(page.getByText('คอลัมน์นี้มีข้อมูลใน 1 งานย่อย ต้องการลบหรือไม่ รายการงานย่อยจะยังคงอยู่ครบถ้วน')).toBeVisible();
 await page.locator('.wb-sure').getByRole('button',{name:'ลบคอลัมน์'}).click();
 await expect.poll(()=>settings()?.partColumns?.length).toBe(2);
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).click();
 await expect.poll(()=>settings()?.partColumns?.length).toBe(3);
});

for(const [device,width,height,dark] of [['computer-dark',1440,900,true],['ipad',820,1180,false],['ipad-wide',1180,820,false],['phone',390,844,false],['phone-dark',360,700,true]] as const)test(`${device}: the pieces with columns of their own, nothing over anything`,async({page})=>{
 const phone=width<744,{saved}=await open(page,width,height,{dark,columns:PART_COLUMNS});
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByRole('dialog',{name:'แพ็กเกจคลิปสั้น 30 คลิป'});
 await box.getByTestId('job-parts').scrollIntoViewIfNeeded();
 await settled(page);await shot(page,`parts-own-${device}`);
 await row(page,'คลิป 13').locator(phone?'.wb-part-open':'.wb-part-name').click();
 const own=page.getByTestId('part-page');
 const link=own.getByLabel('ลิงก์งาน',{exact:true});await link.fill('drive รอบ 2');await link.press('Enter');
 await own.getByRole('checkbox',{name:/จ่ายช่างแล้ว/}).click();
 await expect.poll(()=>parts(saved)?.[12].fields).toEqual({'cf-link01':'drive รอบ 2','cf-paid01':true});
 await settled(page);await shot(page,`parts-own-${device}-piece`);
 await box.getByRole('button',{name:'แพ็กเกจคลิปสั้น 30 คลิป'}).click();
 // back at the row, the sheet stands where it did, at its names
 if(!phone)expect(await box.locator('.wb-partlist').evaluate(el=>el.scrollLeft)).toBe(0);
 // a phone says them under the name
 if(phone){await expect(row(page,'คลิป 13')).toContainText('drive รอบ 2');await expect(row(page,'คลิป 13')).toContainText('จ่ายช่างแล้ว');}
 await settled(page);await shot(page,`parts-own-${device}-list`);
});

test('every piece out: the job is offered as delivered, never delivered by itself',async({page})=>{
 const {saved}=await open(page,1440,900);
 await card(page,'one').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek');
 await box.getByRole('button',{name:'แยกเป็นงานย่อย'}).click();
 await box.getByLabel('ชื่องานย่อย').fill('รูป');await box.getByLabel('จำนวนชิ้น').fill('2');
 await box.getByRole('button',{name:'เพิ่ม 2 ชิ้น'}).click();
 for(const name of ['รูป 1','รูป 2'])await row(page,name).getByRole('checkbox').click();
 await expect(box).toContainText('ส่งครบทุกชิ้นแล้ว');
 await settled(page);await shot(page,'parts-all-out');
 await expect.poll(()=>parts(saved,'one')?.every(part=>part.sent)).toBe(true);
 expect(lastJob(saved,'one').isPosted).toBe(false);
 await box.getByRole('button',{name:'ย้ายงานนี้ไป ส่งงานแล้ว'}).click();
 await expect.poll(()=>lastJob(saved,'one')).toMatchObject({isPosted:true,pending:5000});
 // one taken out for good asks first, and only that one goes
 await row(page,'รูป 1').locator('.wb-part-name').click();
 await page.getByRole('button',{name:'ตัวเลือกของ รูป 1'}).click();
 const options=page.getByRole('dialog',{name:'ตัวเลือกของ รูป 1'});
 await options.getByRole('button',{name:'ลบงานย่อย'}).click();
 await expect(options).toContainText('ลบ รูป 1 พร้อมบรีฟหรือไม่');
 await options.getByRole('button',{name:'ลบ',exact:true}).click();
 await expect.poll(()=>parts(saved,'one')?.map(part=>part.name)).toEqual(['รูป 2']);
});

for(const [device,width,height,dark] of [['phone',390,844,false],['phone-dark',390,844,true],['phone-small',360,700,false],['ipad',820,1180,false],['ipad-wide',1180,820,true]] as const)test(`${device}: the same pieces, a press for each, nothing over anything`,async({page})=>{
 const phone=width<744,{saved}=await open(page,width,height,{dark});
 await expect(card(page,'lot')).toContainText('ส่งแล้ว 12/30');
 await settled(page);await shot(page,`parts-${device}-card`);
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByRole('dialog',{name:'แพ็กเกจคลิปสั้น 30 คลิป'});
 await box.getByTestId('job-parts').scrollIntoViewIfNeeded();
 await expect(page.getByTestId('job-part')).toHaveCount(10);
 await settled(page);await shot(page,`parts-${device}-list`);
 if(phone)for(const button of await box.getByTestId('job-parts').getByRole('button').all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(32);
 await row(page,'คลิป 14').getByRole('checkbox').click();
 await expect.poll(()=>parts(saved)?.[13].sent).toBe(true);
 await row(page,'คลิป 13').locator(phone?'.wb-part-open':'.wb-part-name').click();
 const piece=page.getByTestId('part-page');
 await expect(piece).toBeVisible();
 await expect(box).toContainText('13 จาก 30');
 await expect(box.getByRole('button',{name:'แพ็กเกจคลิปสั้น 30 คลิป'})).toBeInViewport();
 await settled(page);await shot(page,`parts-${device}-piece`);
 await box.getByRole('button',{name:'ตัวเลือกของ คลิป 13'}).click();
 await settled(page);await shot(page,`parts-${device}-menu`);
 await page.getByRole('dialog',{name:'ตัวเลือกของ คลิป 13'}).getByRole('button',{name:'เลื่อนลง'}).click();
 await expect.poll(()=>parts(saved)?.slice(12,14).map(part=>part.id)).toEqual(['p-14','p-13']);
 await box.getByRole('button',{name:'แพ็กเกจคลิปสั้น 30 คลิป'}).click();
 await expect(row(page,'คลิป 13')).toBeInViewport();
 await box.getByRole('button',{name:'คัมบัง'}).click();
 await settled(page);await shot(page,`parts-${device}-board`);
 if(phone){
  await box.locator('[data-job="p-15"]').getByRole('button',{name:'ย้ายสถานะของ คลิป 15'}).click();
  await page.getByRole('dialog',{name:'สถานะงาน'}).getByRole('button',{name:'Approve'}).click();
  await expect.poll(()=>parts(saved)?.find(part=>part.id==='p-15')?.stage).toBe('st-ok');
 }
 await box.getByRole('button',{name:'เพิ่มงานย่อย',exact:true}).first().click();
 await settled(page);await shot(page,`parts-${device}-form`);
});

// Owner, 2026-12-23, of a job at ส่งแล้ว 0/12 under ปิดงานแล้ว because its money was in: "ทำไมกำลังทำ มันไม่ขึ้นโปรเจคกู".
const PAID={received:10800,pending:0,value:10800,status:'done',paymentStatus:'paid',isPosted:true};
const PREPAID=[
 job('lot','แพ็กเกจคลิปสั้น 12 คลิป','2026-12-10','2026-12-10',{...PAID,parts:Array.from({length:12},(_,i)=>({id:`p-${i+1}`,name:`คลิป ${i+1}`,...(i<2?{date:day(20+i)}:{})}))}),
 job('done','โลโก้ร้านกาแฟ','2026-12-01','2026-12-08',{...PAID,parts:[{id:'d-1',name:'โลโก้',sent:true,sentDate:'2026-12-01'}]}),
];
for(const [name,width,height] of [['computer',1440,900],['ipad',834,1112],['phone',390,844],['phone-small',320,640]] as const)test(`${name}: a job paid in full with pieces still to send is under กำลังทำ, and closes when the person says it is done, no piece ticked for them`,async({page})=>{
 const phone=width<744,{saved}=await open(page,width,height,{path:'/jobs',list:PREPAID});
 const tab=(label:RegExp)=>page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:label});
 await expect(tab(/^กำลังทำ/)).toContainText('1');await expect(tab(/^ปิดงาน/)).toContainText('1');
 await tab(/^กำลังทำ/).click();
 const lot=page.getByText('แพ็กเกจคลิปสั้น 12 คลิป',{exact:true}).filter({visible:true}).first();
 await expect(lot).toBeVisible();await expect(page.getByText('โลโก้ร้านกาแฟ',{exact:true}).filter({visible:true})).toHaveCount(0);
 // the day its money came is not a day it is late for
 await expect(page.locator('body')).not.toContainText('เกินกำหนด');await expect(page.locator('body')).not.toContainText('เลย 2 วัน');
 await page.waitForTimeout(1800);expect(saved.filter(change=>change.table==='cashflow_jobs')).toEqual([]); // looking changes nothing
 await settled(page);await shot(page,`prepaid-${name}`);
 const said=page.getByRole('button',{name:phone?'เปลี่ยนสถานะงานของงาน แพ็กเกจคลิปสั้น 12 คลิป':'ตัวเลือกของงาน แพ็กเกจคลิปสั้น 12 คลิป',exact:true}).filter({visible:true}).first();
 await said.evaluate(el=>el.scrollIntoView({block:'center'}));await page.waitForTimeout(300); // a page still moving closes the menu
 await said.click();await page.getByRole(phone?'menuitemradio':'menuitem',{name:phone?'เสร็จแล้ว':'ส่งงานแล้ว'}).click();
 await expect(tab(/^กำลังทำ/)).toContainText('0');await expect(tab(/^ปิดงาน/)).toContainText('2');
 // Owner, 2026-12-23: "พวกสถานะคลิปต่างๆ ที่กูยังไม่ได้ติ๊ก มึงอย่าติ๊กดิ"
 await expect.poll(()=>lastJob(saved)?.isPosted).toBe(true);
 expect(parts(saved)).toEqual((PREPAID[0] as any).parts);expect(lastJob(saved)?.sentWhole).toBe(true);
 expect(lastJob(saved)).toMatchObject({received:10800,pending:0,payDate:'2026-12-10',postDate:'2026-12-10'});
 await page.getByRole('button',{name:'เลิกทำ',exact:true}).click();
 await expect(tab(/^กำลังทำ/)).toContainText('1');
 await expect.poll(()=>lastJob(saved)?.isPosted).toBe(false);
 expect(parts(saved)).toEqual((PREPAID[0] as any).parts);
 if(phone)await noSideScroll(page);
});

// Owner, 2026-12-23, of a lot at ส่งแล้ว 8/12 whose other clips had been ticked with the job: "ที่กูยังไม่ได้ติ๊ก มึงอย่าติ๊กดิ".
for(const [end,money] of [['ส่งงานแล้ว','owed'],['รับเงินแล้ว','owed'],['ส่งงานแล้ว','paid']] as const)test(`computer: a job with ${money} money put at ${end} keeps its ticks as the person left them, stays there after a reload, and comes back the same`,async({page})=>{
 const lot={...(PREPAID[0] as any),isPosted:false,postDate:'2026-12-10',sentBefore:null,parts:(PREPAID[0] as any).parts.map((part:any,i:number)=>(i<2?{...part,sent:true,sentDate:day(9),stageSent:true}:i===2?{...part,date:day(9)}:part)),...(money==='owed'?{received:0,pending:10800,status:'pending',paymentStatus:'unpaid',payDate:'2026-12-27'}:{})};
 const {saved}=await open(page,1440,900,{path:'/jobs',list:[lot]});
 const tag=page.getByRole('button',{name:/^สถานะของ แพ็กเกจคลิปสั้น 12 คลิป/}).first();
 await tag.click();await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name:end,exact:true}).click();
 await expect.poll(()=>lastJob(saved)).toMatchObject({isPosted:true,sentWhole:true,parts:lot.parts});
 const tab=(label:RegExp)=>page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:label});
 await expect(tab(/^กำลังทำ/)).toContainText('0');
 await page.getByText('แพ็กเกจคลิปสั้น 12 คลิป',{exact:true}).filter({visible:true}).first().click();
 const box=page.getByTestId('calendar-job-peek');
 await expect(box).toContainText('ส่งแล้ว 2/12');
 await expect(row(page,'คลิป 1').getByRole('checkbox')).toHaveAttribute('aria-checked','true');
 await expect(row(page,'คลิป 3').getByRole('checkbox')).toHaveAttribute('aria-checked','false');
 await expect(box).not.toContainText('เลย'); // closed: a clip's old day is only a day
 await settled(page);await shot(page,`closed-untouched-${end==='รับเงินแล้ว'?'paid':money}`);
});

test('computer: the board and the calendar have a paid job with pieces left as work to do; the last tick offers to deliver it',async({page})=>{
 const {saved}=await open(page,1440,900,{list:PREPAID.map((item:any)=>item.id==='lot'?{...item,parts:item.parts.map((part:any,i:number)=>i<11?{...part,sent:true,sentDate:day(9)}:part)}:item)});
 await expect(card(page,'lot')).toContainText('ส่งแล้ว 11/12');
 await expect(page.locator('.wb-col').filter({has:card(page,'lot')})).toContainText('ยังไม่มีสถานะ');
 await card(page,'lot').locator('.wb-card-open').click();
 const box=page.getByTestId('calendar-job-peek');
 await row(page,'คลิป 12').getByRole('checkbox').click();
 await expect(box).toContainText('ส่งครบทุกชิ้นแล้ว');
 await expect.poll(()=>lastJob(saved)?.isPosted).toBe(false);
 expect(lastJob(saved)).toMatchObject({received:10800,pending:0,payDate:'2026-12-10'});
});

test('computer: a payment in full asks how the work stands, and starts on ยังทำอยู่ while pieces are left',async({page})=>{
 const {saved}=await open(page,1440,900,{path:'/jobs',list:[{...(PREPAID[0] as any),received:0,pending:10800,status:'pending',paymentStatus:'unpaid',postDate:'2026-12-20',payDate:'2026-12-27'}]});
 await page.getByRole('button',{name:'ตัวเลือกของงาน แพ็กเกจคลิปสั้น 12 คลิป'}).click();
 await page.getByRole('menuitem',{name:'รับเงินครบ'}).click();
 const box=page.getByRole('dialog',{name:'บันทึกรับเงิน'});
 await expect(box.getByRole('radio',{name:'ยังทำอยู่'})).toHaveAttribute('aria-checked','true');
 await settled(page);await shot(page,'prepaid-window');
 await box.getByRole('button',{name:/^บันทึก/}).click();
 await expect.poll(()=>lastJob(saved)).toMatchObject({isPosted:false,pending:0,received:10800});
 expect(parts(saved)!.some(part=>part.sent)).toBe(false);
 await expect(page.getByRole('tablist',{name:'สถานะงาน'}).getByRole('tab',{name:/^กำลังทำ/})).toContainText('1');
});

// Owner, 2026-12-24, of เปิดบอร์ด on LINE's card: "กูอยากให้มึงพาไปโปรเจคนั้นเลย ตอนนี้มันไม่พาไปโปรเจคไหนเลย ... เหมือนทิ้งไว้กลางทาง".
for(const [device,width,height] of [['computer',1440,900],['phone',390,844]] as const)test(`${device}: เปิดบอร์ด from LINE opens the very piece, its links under their headings; closed, the board is there`,async({page})=>{
 const NOTE='โทนสนุก เปิดด้วยเสียงหัวเราะ\n\nลิงก์ดราฟต์ 1\nhttps://drive.google.com/file/d/1AAAAAAAAAAAAAAA/view\n\nลิงก์ดราฟต์ 2\nhttps://drive.google.com/file/d/1BBBBBBBBBBBBBBB/view';
 const list=JOBS.map(item=>item.id==='lot'?{...item,parts:CLIPS.map(part=>part.id==='p-14'?{...part,note:NOTE}:part)}:item);
 await open(page,width,height,{path:'/calendar?view=board&job=lot&part=p-14&from=line',list});
 const box=page.getByRole('dialog',{name:'แพ็กเกจคลิปสั้น 30 คลิป'}),piece=page.getByTestId('part-page');
 await expect(piece).toBeVisible();
 await expect(box).toContainText('14 จาก 30');
 await expect(piece.getByTestId('job-brief')).toHaveValue(NOTE);
 await expect(piece.getByRole('link',{name:/1BBBBBBBBBBBBBBB/})).toHaveAttribute('href','https://drive.google.com/file/d/1BBBBBBBBBBBBBBB/view');
 expect(new URL(page.url()).search).not.toMatch(/job=|part=/);
 await settled(page);await shot(page,`from-line-${device}`);
 // up to the job, and out to the board
 await box.getByRole('button',{name:'แพ็กเกจคลิปสั้น 30 คลิป'}).click();
 await expect(piece).toHaveCount(0);
 await page.keyboard.press('Escape');
 await expect(box).toHaveCount(0);
 await expect(card(page,'lot')).toBeVisible();
});
test('phone: a job named without a piece opens the job; a piece that is gone opens its job too',async({page})=>{
 await open(page,390,844,{path:'/calendar?view=board&job=one'});
 await expect(page.getByRole('dialog',{name:'โลโก้ร้านกาแฟ'})).toBeVisible();
 await open(page,390,844,{path:'/calendar?view=board&job=lot&part=p-gone'});
 await expect(page.getByRole('dialog',{name:'แพ็กเกจคลิปสั้น 30 คลิป'})).toBeVisible();
 await expect(page.getByTestId('part-page')).toHaveCount(0);
});
