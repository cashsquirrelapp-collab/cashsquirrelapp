import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// หน้างาน worked on from its rows, and the person's own columns (owner, 2026-12-19: "ทำไมมันต้องเข้าไปตารางปฏิทิน" and "อยากให้มันครอบคลุมทุกอย่าง").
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
   subscription:{status:'active',current_period_end:'2027-01-01T00:00:00Z'}}});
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


const COLUMNS=[{id:'cf-comm01',label:'ค่าคอมมิชชัน',kind:'money'},{id:'cf-room01',label:'เลขที่ห้อง',kind:'text'},{id:'cf-type01',label:'ช่องทาง',kind:'choice',options:[{id:'st-shop1',label:'หน้าร้าน',tone:3},{id:'st-live1',label:'ไลฟ์',tone:7}]},{id:'cf-date01',label:'วันโอน',kind:'date'},{id:'cf-done01',label:'เซ็นสัญญา',kind:'check'}];
const FILLED=JOBS.map(item=>item.id==='j2'?{...item,fields:{'cf-comm01':3600,'cf-room01':'12A/88','cf-type01':'st-shop1','cf-date01':'2026-12-28','cf-done01':true}}:item.id==='j1'?{...item,fields:{'cf-comm01':500}}:item);

// The table of computers and iPads changes it in its own cell: work-views.spec.ts.
for(const [name,width,height,dark] of [['phone',390,844,false],['phone-dark',390,844,true]] as const)test(`${name}: หน้างาน shows the person's own status, changed and added from the row`,async({page})=>{
 const saved=await open(page,width,height,'/jobs',{dark});
 const phone=name.startsWith('phone');
 const status=(id:string)=>phone?row(page,id).getByTestId('job-stage-pill'):row(page,id).getByRole('button',{name:/^เปลี่ยนสถานะงานของงาน/});
 await expect(status('j1')).toContainText('ดราฟ 3');
 await expect(status('j2')).toContainText('กำลังทำ');
 await expect(status('sent')).toContainText('เสร็จแล้ว');
 await shot(page,`h-jobs-${name}`);await clear(page);
 // a tall phone, so the list is not scrolled under its sticky top
 if(phone)await page.setViewportSize({width,height:1900});
 await row(page,'j1').getByRole('button',{name:/^เปลี่ยนสถานะงานของงาน/}).click();
 const menu=page.getByRole('menu');
 await expect(menu.getByRole('menuitemradio')).toHaveText(['กำลังทำ','เสร็จแล้ว','ดราฟ 1','ดราฟ 2','ดราฟ 3']);
 await expect(menu.getByRole('menuitemradio',{name:'ดราฟ 3'})).toHaveAttribute('aria-checked','true');
 await shot(page,`h-jobs-menu-${name}`);await clear(page);
 await menu.getByRole('menuitemradio',{name:'ดราฟ 2'}).click();
 await expect(status('j1')).toContainText('ดราฟ 2');
 await expect.poll(()=>lastJob(saved,'j1')?.workStage).toBe('st-d2');
 // a word of their own, typed there
 await row(page,'j2').getByRole('button',{name:/^เปลี่ยนสถานะงานของงาน/}).click();
 await menu.getByRole('button',{name:'เพิ่มสถานะ'}).click();
 await menu.getByLabel('ชื่อสถานะใหม่').fill('รอวางมัดจำ');
 await menu.getByRole('button',{name:'เพิ่ม',exact:true}).click();
 await expect(status('j2')).toContainText('รอวางมัดจำ');
 await expect.poll(()=>lastSettings(saved)?.workStages?.at(-1)?.label).toBe('รอวางมัดจำ');
 // back to the plain one
 await row(page,'j1').getByRole('button',{name:/^เปลี่ยนสถานะงานของงาน/}).click();
 await menu.getByRole('menuitemradio',{name:'กำลังทำ'}).click();
 await expect(status('j1')).toContainText('กำลังทำ');
 await expect.poll(()=>lastJob(saved,'j1')?.workStage??null).toBe(null);
 // delivered with a status of its own: the status goes with it
 await row(page,'lot').getByRole('button',{name:/^เปลี่ยนสถานะงานของงาน/}).click();
 await menu.getByRole('menuitemradio',{name:'เสร็จแล้ว'}).click();
 await expect(status('lot')).toContainText('เสร็จแล้ว');
 await expect.poll(()=>lastJob(saved,'lot')?.isPosted).toBe(true);
});

for(const [name,width,height,dark] of [['computer',1440,900,false],['ipad',834,1112,false],['phone',390,844,false],['phone-dark',390,844,true]] as const)test(`${name}: งานย่อย open under their job in หน้างาน, and คิดเงินเพิ่ม from the row`,async({page})=>{
 const saved=await open(page,width,height,'/jobs',{dark});
 const phone=name.startsWith('phone');
 // a tall phone, so the list is not scrolled under its sticky top
 if(phone)await page.setViewportSize({width,height:1900});
 await expect(row(page,'j1').getByTestId('job-parts-toggle')).toHaveCount(0);
 await row(page,'lot').getByTestId('job-parts-toggle').click();
 const under=page.locator('.job-parts-under:visible');
 await expect(under).toContainText('คลิป 1');await expect(under).toContainText('คลิป 2');await expect(under).toContainText('ส่งแล้ว 1/3');
 await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
 await under.scrollIntoViewIfNeeded();
 await shot(page,`h-parts-${name}`);await clear(page);
 // a phone changes it on the piece's page, a computer in its row
 if(phone)await under.getByText('คลิป 1',{exact:true}).click();
 await (phone?page.getByRole('dialog').last():under.locator('[data-part="p-1"], tr, li').filter({hasText:'คลิป 1'}).last()).getByRole('button',{name:/ดราฟ 3/}).first().click();
 await page.getByRole('dialog').last().getByRole('button',{name:'ดราฟ 2',exact:true}).first().click();
 await expect.poll(()=>lastJob(saved,'lot')?.parts?.[0]?.stage).toBe('st-d2');
 if(phone){await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);}
 // its own page, as in ตารางงาน
 await under.getByText('คลิป 2',{exact:true}).click();
 const page2=page.getByRole('dialog').last();
 await expect(page2).toContainText('คลิป 2');
 await page.waitForTimeout(400);await shot(page,`h-part-page-${name}`);
 await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog')).toHaveCount(0);
 // the money
 const extra=row(page,'lot').getByTestId('job-extras-line');
 await expect(extra).toHaveText('คิดเงินเพิ่ม');
 if(phone){const box=await extra.boundingBox();expect(box!.height+20).toBeGreaterThanOrEqual(38);}
 await extra.click();
 const money=page.getByTestId('extras-dialog');
 await expect(money).toBeVisible();
 await page.waitForTimeout(400);await shot(page,`h-extras-${name}`);
});

test('a job outside the chosen month is said, one press shows it',async({page})=>{
 await open(page,1440,900,'/jobs');
 await expect(row(page,'next')).toBeVisible(); // every job is there until a month is picked
 await page.getByRole('button',{name:'เดือนทั้งหมด'}).click();
 await page.getByRole('dialog').getByRole('button',{name:/^เดือนนี้/}).click();
 await expect(page.locator('[data-job-id="next"]')).toHaveCount(0);
 await expect(page.getByTestId('jobs-outside')).toContainText('อีก 1 งานอยู่นอกช่วงเวลานี้');
 await page.getByTestId('jobs-outside').getByRole('button',{name:'ดูทั้งหมด'}).click();
 await expect(row(page,'next')).toBeVisible();
 await expect(page.getByTestId('jobs-outside')).toHaveCount(0);
});

for(const path of ['/jobs'])test(`${path}: a column of the person's own is made, filled, sorted, renamed, deleted and brought back`,async({page})=>{
 const saved=await open(page,1440,900,path);
 await page.getByRole('button',{name:'เพิ่มคอลัมน์'}).filter({visible:true}).first().click();
 const form=page.getByTestId('new-column');
 await form.getByLabel('ชื่อคอลัมน์').fill('ค่าคอมมิชชัน');
 await form.getByRole('radio',{name:'จำนวนเงิน'}).click();
 await expect(form).toContainText('ไม่รวมในมูลค่างานและรายได้');
 await shot(page,`h-col-new-${'jobs'}`);await clear(page);
 await form.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
 await expect.poll(()=>lastSettings(saved)?.jobColumns?.map((c:any)=>[c.label,c.kind])).toEqual([['ค่าคอมมิชชัน','money']]);
 const id=lastSettings(saved).jobColumns[0].id;
 const type=async(name:string,typed:string)=>{const cell=page.getByLabel(`ค่าคอมมิชชัน ของ ${name}`);await cell.click();await cell.fill(typed);await cell.press('Enter');};
 await type('คลิปรีวิวครีมกันแดด','500');
 await expect.poll(()=>lastJob(saved,'j1')?.fields?.[id]).toBe(500);
 await type('แพ็กเกจคลิปสั้น','1500.50');
 await expect.poll(()=>lastJob(saved,'lot')?.fields?.[id]).toBe(1500.5);
 await expect(page.locator(`th[data-column="${id}"]`)).toContainText('รวม ฿2,0');
 // the money in it is a note: the job's own price is as it was
 expect(lastJob(saved,'j1').value).toBe(5000);expect(lastJob(saved,'j1').received).toBe(0);
 await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
 await clear(page);
 {
  await page.locator(`th[data-column="${id}"] .wb-own-head > button`).first().click();await page.locator(`th[data-column="${id}"] .wb-own-head > button`).first().click();
  await expect(page.locator('.wb-tablebox tbody .wb-namecell').first()).toContainText('แพ็กเกจคลิปสั้น');
 }
 await page.getByRole('button',{name:'แก้ไขคอลัมน์ ค่าคอมมิชชัน'}).click();
 const edit=page.getByRole('dialog',{name:'แก้ไขคอลัมน์ ค่าคอมมิชชัน'});
 await edit.getByLabel('ชื่อคอลัมน์').fill('ค่าคอม');await edit.getByLabel('ชื่อคอลัมน์').press('Enter');
 await expect.poll(()=>lastSettings(saved)?.jobColumns?.[0]?.label).toBe('ค่าคอม');
 await page.getByRole('button',{name:'แก้ไขคอลัมน์ ค่าคอม'}).click();
 await page.getByRole('button',{name:'ลบคอลัมน์'}).click();
 await expect(page.getByText('คอลัมน์นี้มีข้อมูลใน 2 งาน ต้องการลบหรือไม่ รายการงานจะยังคงอยู่ครบถ้วน')).toBeVisible();
 await page.locator('.wb-sure').getByRole('button',{name:'ลบคอลัมน์'}).click();
 await expect(page.locator(`th[data-column="${id}"]`)).toHaveCount(0);
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).click();
 await expect(page.locator(`th[data-column="${id}"]`)).toContainText('รวม ฿2,0');
});

for(const [name,width,height,dark] of [['computer',1440,900,false],['computer-dark',1440,900,true],['ipad',834,1112,false]] as const)test(`${name}: every kind of column, in both tables`,async({page})=>{
 const saved=await open(page,width,height,'/jobs',{dark,jobs:FILLED,columns:COLUMNS});
 const cells=row(page,'j2');
 await expect(cells.getByLabel(/^เลขที่ห้อง ของ/)).toHaveValue('12A/88');
 await expect(cells.getByRole('button',{name:/^ช่องทาง ของ/})).toContainText('หน้าร้าน');
 await expect(cells.getByRole('checkbox')).toHaveAttribute('aria-checked','true');
 await page.locator('.wb-tablebox').evaluate(box=>{box.scrollLeft=0;});
 await shot(page,`h-cols-jobs-${name}`);await clear(page);
 await cells.getByRole('checkbox').scrollIntoViewIfNeeded();await shot(page,`h-cols-jobs-right-${name}`);
 await cells.getByRole('checkbox').click();
 await expect.poll(()=>'cf-done01' in (lastJob(saved,'j2')?.fields??{'cf-done01':1})).toBe(false);
 expect(lastJob(saved,'j2').fields['cf-comm01']).toBe(3600);
 // a choice typed for the first time
 await row(page,'j1').getByRole('button',{name:/^ช่องทาง ของ/}).click();
 const box=page.getByRole('dialog',{name:'ช่องทาง'});
 await box.getByLabel('ค้นหาหรือพิมพ์ตัวเลือกใหม่').fill('นายหน้า');
 await shot(page,`h-cols-choice-${name}`);
 await box.getByLabel('ค้นหาหรือพิมพ์ตัวเลือกใหม่').press('Enter');
 await expect(row(page,'j1').getByRole('button',{name:/^ช่องทาง ของ/})).toContainText('นายหน้า');
 await expect.poll(()=>lastSettings(saved)?.jobColumns?.[2]?.options?.map((o:any)=>o.label)).toEqual(['หน้าร้าน','ไลฟ์','นายหน้า']);
 // a right click empties a cell
 await row(page,'j2').locator('[data-cell="cf-room01"]').click({button:'right'});
 await page.getByRole('button',{name:'ล้าง เลขที่ห้อง',exact:true}).click();
 await expect(cells.getByLabel(/^เลขที่ห้อง ของ/)).toHaveValue('');
 await page.goto('/calendar?view=table');
 await expect(page.locator('th[data-column="cf-comm01"]')).toBeVisible();await expect(page.locator('#app-splash')).toHaveCount(0);
 await shot(page,`h-cols-table-${name}`);await clear(page);
});

for(const [name,width,height,dark] of [['phone',390,844,false],['phone-dark',390,844,true],['computer',1440,900,false]] as const)test(`${name}: the person's columns in a job's form and on its page`,async({page})=>{
 const saved=await open(page,width,height,'/jobs',{dark,jobs:FILLED,columns:COLUMNS.slice(0,3)});
 if(name!=='computer')await expect(row(page,'j2').getByTestId('job-own-line')).toContainText('ค่าคอมมิชชัน ฿3,600 · เลขที่ห้อง 12A/88 · ช่องทาง หน้าร้าน');
 // a tall phone, so the list is not scrolled under its sticky top to reach the row (the summary ring made the card taller)
 if(name!=='computer')await page.setViewportSize({width,height:1900});
 if(name==='computer'){await row(page,'j2').getByRole('button',{name:/^ตัวเลือกของงาน/}).click();await page.getByRole('menuitem',{name:'ดูและแก้ไขรายละเอียด'}).click();}
 else{await row(page,'j2').getByText('บ้านเดี่ยวหลังมุม').click();await page.getByRole('dialog').getByRole('button',{name:'แก้ไขงาน'}).click();}
 const own=page.getByTestId('job-own-fields');
 await own.scrollIntoViewIfNeeded();
 await expect(own.getByLabel('เลขที่ห้อง',{exact:true})).toHaveValue('12A/88');
 // the table behind stands where its last column was pressed, the status under the name that stays
 if(name==='computer')await page.locator('.wb-tablebox').evaluate(el=>el.scrollTo(0,0));
 await page.waitForTimeout(300);await shot(page,`h-form-${name}`);await clear(page);
 await own.getByLabel('เลขที่ห้อง',{exact:true}).fill('12A/99');
 await own.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
 const form=page.getByTestId('new-column');
 await form.getByLabel('ชื่อคอลัมน์').fill('นายหน้า');
 await shot(page,`h-form-add-${name}`);
 await form.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
 await own.getByLabel('นายหน้า',{exact:true}).fill('คุณเอ');
 // nothing is saved until the form is, and the form is still open
 expect(lastJob(saved,'j2')).toBeUndefined();
 await page.locator('form[role="dialog"]').getByRole('button',{name:/^บันทึก/}).last().click();
 await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
 await expect.poll(()=>Object.values(lastJob(saved,'j2')?.fields??{}).sort()).toEqual([3600,'12A/99','st-shop1','คุณเอ','2026-12-28',true].sort());
 await page.goto('/calendar?view=board');
 await page.locator('[data-testid="board-card"][data-job="j2"]').first().getByText('บ้านเดี่ยวหลังมุม').click();
 const opened=page.getByRole('dialog').last();
 await expect(opened.getByLabel('เลขที่ห้อง',{exact:true})).toBeVisible();
 await opened.getByLabel('เลขที่ห้อง',{exact:true}).scrollIntoViewIfNeeded();
 await page.waitForTimeout(300);await shot(page,`h-peek-${name}`);await clear(page);
});

test('a new job takes what is typed in the person\'s columns',async({page})=>{
 const saved=await open(page,390,844,'/jobs',{columns:COLUMNS.slice(0,2)});
 await page.getByRole('button',{name:/เพิ่มงาน|^เพิ่ม$/}).filter({visible:true}).first().click();
 await page.getByLabel(/^ชื่องาน/).fill('งานทดสอบคอลัมน์');
 await page.locator('#job-form-value-input').fill('2000');
 await page.getByTestId('job-own-fields').getByLabel('ค่าคอมมิชชัน',{exact:true}).fill('150');
 await page.locator('form[role="dialog"]').getByRole('button',{name:/^(บันทึก|เพิ่ม)/}).last().click();
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_jobs'&&c.data?.name==='งานทดสอบคอลัมน์').at(-1)?.data?.fields).toEqual({'cf-comm01':150});
});

// Owner, 2026-12-23: "เพิ่มคอลัมน์สูตรตามงาน ... ของตัวเองยังใช้ไม่ได้จริง".
test('a formula of the person\'s own is chosen, worked out for every job, and follows what is typed',async({page})=>{
 const saved=await open(page,1440,900,'/jobs');
 const add=page.getByRole('button',{name:'เพิ่มคอลัมน์'}).filter({visible:true}).first();
 await add.click();
 const form=page.getByTestId('new-column');
 await form.getByLabel('ชื่อคอลัมน์').fill('คอมมิชชัน');
 await form.getByRole('radio',{name:/สูตรคำนวณ/}).click();
 // it opens on จำนวนเงิน × 10%, already worked out on one of their jobs
 await expect(form.getByTestId('formula-sample')).toContainText('฿5,000 × 10% = ฿500');
 await shot(page,'formula-new');await clear(page);
 await form.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
 await expect.poll(()=>lastSettings(saved)?.jobColumns?.[0]?.formula).toEqual([{op:'+',of:'value'},{op:'%',of:10}]);
 const cell=(id:string,label:string)=>row(page,id).getByRole('status',{name:new RegExp(`^${label} ของ`)});
 await expect(cell('j1','คอมมิชชัน')).toHaveText('฿500');
 await expect(cell('j2','คอมมิชชัน')).toHaveText('฿12,000');
 // profit, with the cost column made on the way
 await add.click();
 await form.getByLabel('ชื่อคอลัมน์').fill('กำไร');
 await form.getByRole('radio',{name:/สูตรคำนวณ/}).click();
 await form.getByLabel('ขั้นที่ 2 ทำอะไร').selectOption('-');
 await form.getByLabel('ขั้นที่ 2 ใช้ตัวเลขจากไหน').selectOption('fresh');
 await expect(form.getByRole('button',{name:'เพิ่มคอลัมน์'})).toBeDisabled();
 await form.getByLabel('ชื่อช่องกรอกใหม่').fill('ต้นทุน');
 await shot(page,'formula-profit');await clear(page);
 await form.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
 await expect.poll(()=>lastSettings(saved)?.jobColumns?.map((c:any)=>[c.label,c.kind])).toEqual([['คอมมิชชัน','formula'],['ต้นทุน','money'],['กำไร','formula']]);
 const cost=page.getByLabel('ต้นทุน ของ คลิปรีวิวครีมกันแดด');await cost.click();await cost.fill('1200');await cost.press('Enter');
 await expect(cell('j1','กำไร')).toHaveText('฿3,800');
 await expect(cell('j2','กำไร')).toHaveText('฿120,000');
 // a note: the job's own money is as it was, and nothing is kept on the job for a formula
 await expect.poll(()=>Object.values(lastJob(saved,'j1')?.fields??{})).toEqual([1200]);
 const kept=lastJob(saved,'j1');expect(kept.value).toBe(5000);expect(kept.received).toBe(0);
 await shot(page,'formula-table');await clear(page);
 // changed from its heading, kept as it is chosen
 await page.getByRole('button',{name:'แก้ไขคอลัมน์ คอมมิชชัน'}).click();
 const edit=page.getByRole('dialog',{name:'แก้ไขคอลัมน์ คอมมิชชัน'});
 await edit.getByLabel('ตัวเลขของขั้นที่ 2').fill('15');
 await expect(cell('j1','คอมมิชชัน')).toHaveText('฿750');
 await shot(page,'formula-edit');
 await page.keyboard.press('Escape');
 // taking out the column it counts with says so
 await page.getByRole('button',{name:'แก้ไขคอลัมน์ ต้นทุน'}).click();
 await page.getByRole('button',{name:'ลบคอลัมน์'}).click();
 await expect(page.locator('.wb-sure')).toContainText('สูตร กำไร อ้างอิงคอลัมน์นี้');
 await page.locator('.wb-sure').getByRole('button',{name:'ลบคอลัมน์'}).click();
 await expect(cell('j1','กำไร')).toHaveText('กำหนดสูตรใหม่');
 await page.locator('.app-toast').getByRole('button',{name:'เลิกทำ'}).click();
 await expect(cell('j1','กำไร')).toHaveText('฿3,800');
});
test('on a phone a formula is made on the job\'s own form',async({page})=>{
 const saved=await open(page,390,844,'/jobs');
 await page.locator('.ksm-jobtitle').filter({hasText:'คลิปรีวิวครีมกันแดด'}).first().click();
 await page.getByRole('button',{name:'เพิ่มคอลัมน์'}).filter({visible:true}).first().click();
 const form=page.getByTestId('new-column');
 await form.getByLabel('ชื่อคอลัมน์').fill('คอมมิชชัน');
 await form.getByRole('radio',{name:/สูตรคำนวณ/}).click();
 await expect(form.getByTestId('formula-sample')).toContainText('= ฿500');
 await page.waitForTimeout(400);await shot(page,'formula-phone');await noSideScroll(page);
 await form.getByRole('button',{name:'เพิ่มคอลัมน์'}).click();
 await expect.poll(()=>lastSettings(saved)?.jobColumns?.[0]?.kind).toBe('formula');
 await expect(page.getByRole('status',{name:/^คอมมิชชัน/}).filter({visible:true}).first()).toHaveText('฿500');
 await page.waitForTimeout(300);await shot(page,'formula-phone-job');
});
