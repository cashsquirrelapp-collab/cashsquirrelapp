import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// คิดเงินเพิ่ม (owner, 2026-12-19: "สมมติกูเกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300 ... สามารถใส่ยอดเงินได้ด้วย ให้มันดูอิสระมากกว่าเดิม"), and the table's
// empty part without lines ("ตีแค่เส้นที่มันเป็นกรอบ ... ถ้ากดเพิ่มงานแล้วค่อยตี").
const user={adminLevel:'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,post:string,pay:string,over:object={})=>({id,name,value:5000,received:0,pending:5000,client:'ร้านตัวอย่าง',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:false,...over});
const JOBS=[
 job('j1','คลิปรีวิวครีมกันแดด','2026-12-20','2026-12-27',{workStage:'st-d4'}),
 job('paid','โลโก้ร้านกาแฟ','2026-12-01','2026-12-08',{received:5000,pending:0,paymentStatus:'paid',status:'done',isPosted:true}),
 job('lot','แพ็กเกจคลิปสั้น','2027-01-05','2027-01-12',{value:45000,pending:45000,workStage:'st-d1',parts:[{id:'p-1',name:'คลิป 1',stage:'st-d4'},{id:'p-2',name:'คลิป 2'}]}),
 job('old','วิดีโอแนะนำร้าน','2027-01-15','2027-01-22',{extras:[{id:'ex-kept',name:'ค่าเดินทาง',price:800,free:0,count:1}],value:5800,pending:5800}),
];
const STAGES=[['st-d1','ดราฟ 1'],['st-d4','ดราฟ 4'],['st-d5','ดราฟ 5']].map(([id,label],tone)=>({id,label,tone}));

async function open(page:Page,width:number,height:number,path:string,{dark=false,stages=STAGES as unknown[]}={}){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/vault',{files:[]}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const)await page.route(p,r=>r.fulfill({json:j}));
 const saved:any[]=[];
 await page.route('**/api/data*',async r=>{
  if(r.request().method()==='POST'){saved.push(...r.request().postDataJSON().changes);return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{snapshot:{jobs:JOBS,expenses:[],goals:[],invoices:[],
   settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',workStages:stages},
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
const card=(page:Page,id:string)=>page.locator(`[data-testid="board-card"][data-job="${id}"]`).first();
const column=(page:Page,stage:string)=>page.locator(`.wb-col[data-stage="${stage}"]`);
const noSideScroll=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const shot=async(page:Page,name:string)=>{if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/${name}.png`});};
// The little message at the top is gone.
const calm=async(page:Page)=>{for(const close of await page.locator('.app-toast').getByRole('button',{name:/ปิด/}).all())await close.click().catch(()=>{});await expect(page.locator('.app-toast')).toHaveCount(0);};
const clear=async(page:Page)=>{await expect.poll(()=>textOverlapIssues(page)).toEqual([]);await noSideScroll(page);};

for(const [name,width,height,dark] of [['computer',1440,900,false],['phone',390,844,false],['phone-dark',390,844,true]] as const)test(`${name}: past the 4th draft each one is 300; one press is one more, and the value follows`,async({page})=>{
 const saved=await open(page,width,height,'/calendar?view=board',{dark});
 const phone=name!=='computer';
 await card(page,'j1').getByText('คลิปรีวิวครีมกันแดด').click();
 const box=page.getByTestId('job-extras');
 await box.getByRole('button',{name:'ใส่ยอดเงินหรือเงื่อนไข'}).click();
 // used before on another job, one press to use again
 await expect(box.getByRole('group',{name:'เงื่อนไขที่เคยใช้'})).toContainText('ค่าเดินทาง');
 await box.getByLabel('คิดเพิ่มค่าอะไร').fill('ดราฟ');
 await box.getByLabel('ครั้งละกี่บาท').fill('300');
 await box.getByLabel('รวมในราคาแล้วกี่ครั้ง').fill('4');
 await expect(box).toContainText('ตั้งแต่ครั้งที่ 5 คิดครั้งละ');
 await expect(box).toContainText('ตอนนี้ยังไม่คิดเพิ่ม');
 await box.getByLabel('ทำไปแล้วกี่ครั้ง').fill('5');
 await expect(box).toContainText('ตอนนี้เพิ่ม ฿300');
 await clear(page);await shot(page,`extras-form-${name}`);
 await box.getByRole('button',{name:'เพิ่ม',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5300,pending:5300,extras:[{name:'ดราฟ',price:300,free:4,count:5}]});
 await box.getByRole('button',{name:'เพิ่ม ดราฟ หนึ่งครั้ง'}).click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5600,pending:5600});
 await expect(box).toContainText('ราคางาน ฿5,000 รวมคิดเพิ่ม ฿600 เป็น ฿5,600');
 await expect(page.getByLabel('มูลค่างาน',{exact:true})).toHaveValue('5,600');
 if(phone)for(const button of await box.getByRole('button').all()){const at=(await button.boundingBox())!;expect(at.height).toBeGreaterThanOrEqual(44);}
 await clear(page);await shot(page,`extras-${name}`);
 await page.getByRole('button',{name:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({value:5300});
 // the value is not typed under what is added
 const value=page.getByLabel('มูลค่างาน',{exact:true});
 await value.fill('200');await value.press('Enter');
 await expect(page.getByText('มูลค่างานต้องไม่น้อยกว่ายอดคิดเพิ่ม ฿300')).toBeVisible();
 if(phone)return;
 await value.focus();await value.press('Escape');
 await page.getByRole('button',{name:'ขยายเต็มจอ'}).click();
 await clear(page);await shot(page,'extras-full');
});

test('a paid job is owed only the new part, and nothing is told as money received',async({page})=>{
 const saved=await open(page,1440,900,'/calendar?view=board');
 await card(page,'paid').getByText('โลโก้ร้านกาแฟ').click();
 const box=page.getByTestId('job-extras');
 await box.getByRole('button',{name:'ใส่ยอดเงินหรือเงื่อนไข'}).click();
 await box.getByRole('button',{name:/ค่าเดินทาง/}).click();
 await box.getByRole('button',{name:'เพิ่ม',exact:true}).click();
 await expect.poll(()=>lastJob(saved,'paid')).toMatchObject({value:5800,received:5000,pending:800,paymentStatus:'partial',status:'partial',depositDate:'2026-12-08',depositAmount:5000,isPosted:true});
 await expect(page.getByText('บันทึกเงินมัดจำแล้ว')).toHaveCount(0);
 await box.getByRole('button',{name:'แก้ไข ค่าเดินทาง'}).click();
 await box.getByRole('button',{name:'ลบรายการนี้'}).click();
 await expect.poll(()=>lastJob(saved,'paid')).toMatchObject({value:5000,received:5000,pending:0,paymentStatus:'paid',status:'done',payDate:'2026-12-08'});
 await expect(page.getByText('บันทึกการรับเงินแล้ว')).toHaveCount(0);
});

test('a status is given an amount: a job dragged there gets it once, and เลิกทำ takes both back',async({page})=>{
 const saved=await open(page,1440,900,'/calendar?view=board');
 await page.getByRole('button',{name:'แก้ไขสถานะ ดราฟ 5'}).click();
 const edit=page.getByRole('dialog',{name:'แก้ไขสถานะ ดราฟ 5'}),amount=edit.getByLabel('ยอดที่คิดเพิ่มเมื่อย้ายมาสถานะนี้');
 await expect(amount).toHaveValue('');
 await amount.fill('300');
 await expect(edit).toContainText('งานละครั้งเดียว');
 // the hint that came with the amount pushes nothing out of sight
 await expect.poll(()=>edit.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(0);
 await clear(page);await shot(page,'status-charge');
 await amount.press('Enter');
 await expect.poll(()=>lastSettings(saved)?.workStages?.map((stage:any)=>stage.charge)).toEqual([undefined,undefined,300]);
 await expect(column(page,'st-d5').locator('header')).toContainText('+฿300');
 await card(page,'j1').dragTo(column(page,'st-d5'));
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({workStage:'st-d5',value:5300,pending:5300,extras:[{name:'ดราฟ 5',price:300,count:1,stage:'st-d5',from:['job']}]});
 await expect(page.locator('.app-toast')).toContainText('คิดเงินเพิ่ม ฿300');
 await clear(page);await shot(page,'status-charged');
 await page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({workStage:'st-d4',value:5000,pending:5000});
 expect(lastJob(saved,'j1').extras??[]).toEqual([]);
 await calm(page);
 await card(page,'j1').dragTo(column(page,'st-d5'));
 await expect.poll(()=>lastJob(saved,'j1')?.value).toBe(5300);
 await calm(page); // the message lies over the last column
 await card(page,'j1').dragTo(column(page,'st-d1'));
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({workStage:'st-d1',value:5300});
 await calm(page);
 await card(page,'j1').dragTo(column(page,'st-d5'));
 await expect.poll(()=>lastJob(saved,'j1')).toMatchObject({workStage:'st-d5',value:5300});
});

test('a piece moved to that status puts the amount on its job, once for each piece',async({page})=>{
 const saved=await open(page,1440,900,'/calendar?view=board',{stages:STAGES.map(stage=>stage.id==='st-d5'?{...stage,charge:300}:stage)});
 await card(page,'lot').getByText('แพ็กเกจคลิปสั้น').click();
 const pick=async(piece:string)=>{await page.getByRole('button',{name:new RegExp(`^สถานะของ ${piece}`)}).click();await page.getByRole('dialog',{name:'เลือกสถานะ'}).getByRole('button',{name:/^ดราฟ 5/}).click();};
 await pick('คลิป 1');
 await expect.poll(()=>lastJob(saved,'lot')).toMatchObject({value:45300,extras:[{count:1,from:['p-1']}]});
 await pick('คลิป 2');
 await expect.poll(()=>lastJob(saved,'lot')).toMatchObject({value:45600,pending:45600,extras:[{count:2,from:['p-1','p-2']}]});
 await page.getByRole('button',{name:'เลิกทำ'}).first().click();
 await expect.poll(()=>lastJob(saved,'lot')).toMatchObject({value:45300,parts:[{stage:'st-d5'},{id:'p-2'}]});
 await clear(page);
});

test('the table draws its lines with the jobs; the empty part under them is only the frame until a job is added',async({page})=>{
 await open(page,1440,900,'/calendar?view=table');
 const lines=(row:string)=>page.locator(`.wb-tablebox ${row} td`).evaluateAll(cells=>cells.map(cell=>{const style=getComputedStyle(cell);return [parseFloat(style.borderLeftWidth),parseFloat(style.borderTopWidth)];}));
 await expect(page.getByTestId('table-row').first()).toBeVisible();
 expect((await lines('tr.is-rest')).flat().every(width=>width===0)).toBe(true);
 expect((await lines('tr.is-add')).every(([left])=>left===0)).toBe(true);
 expect((await lines('tr[data-job="j1"]')).slice(1).every(([left])=>left===1)).toBe(true);
 await clear(page);await shot(page,'table-no-lines');
 await page.locator('.wb-tablebox').getByRole('button',{name:'เพิ่มงาน'}).click();
 await expect(page.getByTestId('new-job')).toBeVisible();
 expect((await lines('tr.is-new')).slice(1).some(([left])=>left===1)).toBe(true);
 await shot(page,'table-adding');
 // the page's own box takes the focus without a blue frame round everything
 await page.keyboard.press('Escape');
 await page.locator('#main-content').focus();await page.keyboard.press('ArrowDown');
 expect(await page.locator('#main-content').evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('none');
});

test('a document made from the job has what is added as a line of its own, and the job\'s form says what its value holds',async({page})=>{
 await open(page,1440,900,'/invoice?type=invoice');
 await page.getByRole('button',{name:/ออกเอกสารใหม่/}).first().click();
 await page.getByRole('menuitem',{name:'ใบแจ้งหนี้'}).click();
 await page.locator('#doc-from-job').selectOption('old');
 await expect(page.getByLabel('ชื่อรายการที่ 1')).toHaveValue(/วิดีโอแนะนำร้าน/);
 await expect(page.getByLabel('ราคาต่อหน่วยของรายการที่ 1')).toHaveValue(/^5,?000$/);
 await expect(page.getByLabel('ชื่อรายการที่ 2')).toHaveValue('ค่าเดินทาง');
 await expect(page.getByLabel('ราคาต่อหน่วยของรายการที่ 2')).toHaveValue('800');
 // each line's own total; together they are the job's whole price
 await expect(page.locator('p',{hasText:/^รวม/}).locator('span')).toHaveText(['฿5,000','฿800']);
 await noSideScroll(page);await shot(page,'extras-invoice');
 // the page's own words; the sheet beside the form is a small picture of the paper
 await page.locator('[data-krarok-avoid="document"]').evaluateAll(all=>all.forEach(el=>{(el as HTMLElement).style.visibility='hidden';}));
 await clear(page);
 await page.goto('/calendar?view=board');
 await card(page,'old').getByText('วิดีโอแนะนำร้าน').click();
 await page.getByRole('button',{name:'แก้ไขงาน'}).click();
 await expect(page.getByText('รวมยอดคิดเพิ่ม ฿800 ไว้แล้ว')).toBeVisible();
 await clear(page);await shot(page,'extras-jobform');
});
