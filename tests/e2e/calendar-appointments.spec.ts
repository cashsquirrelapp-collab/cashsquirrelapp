import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// นัดหมาย on the calendar (owner, 2026-12-12: Notion's calendar, "ปุ่มบวก ... เพิ่มงานได้ ... โยกวันได้"): + in a day,
// the appointment dialog with its LINE reminder, dragging cards between days with เลิกทำ, and the phone day list.
const user={adminLevel:'owner' as const,id:'11111111-1111-4111-8111-111111111111',email:'test@example.com',role:'user',created_at:'2026-01-01T00:00:00Z',user_metadata:{}};
const job=(id:string,name:string,post:string,pay:string,posted:boolean)=>({id,name,value:5000,received:0,pending:5000,client:'แบรนด์ บี',type:'Sponsored Post',status:'pending',paymentStatus:'unpaid',creditTerm:7,note:'',postDate:post,payDate:pay,dueDate:pay,isPosted:posted});
const meeting={id:'apt-meet01',title:'ประชุมลูกค้าแบรนด์เอ',date:'2026-12-15',start:'14:00',end:'15:00',place:'สยาม',remindBefore:30,remindAt:'2026-12-15',remindTime:'13:30'};

async function open(page:Page,width:number,height:number,appointments:unknown[]=[meeting],extraJobs:unknown[]=[],free=false){
 await page.clock.install({time:new Date('2026-12-12T05:00:00Z')});
 for(const [p,j] of [['**/api/groups?*',{systemRole:'user',groups:[],invitations:[],total:0,page:0}],['**/api/profile',{userId:user.id,publicId:'SQ-1111111111',displayName:'Test user'}],['**/api/vault',{files:[]}],['**/api/usage-analytics',{ok:true}],['**/api/account',{backupEmail:null}],['**/api/auth',{session:{user}}]] as const) await page.route(p,r=>r.fulfill({json:j}));
 const saved:any[]=[];
 await page.route('**/api/data*',async r=>{
  if(r.request().method()==='POST'){saved.push(...r.request().postDataJSON().changes);return r.fulfill({json:{ok:true}});}
  return r.fulfill({json:{snapshot:{jobs:[{...job('j1','คลิปรีวิวสกินแคร์','2026-12-16','2026-12-23',false),note:'บรีฟ: คลิป 60 วิ เน้นเนื้อครีม'},...extraJobs],expenses:[],goals:[],invoices:[],
   settings:{monthlyExpense:0,monthlyRevenueGoal:20000,savingsPercentage:40,profileSetupCompleted:true,userPersona:'freelance',appointments},
   statuses:[{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}],job_types:['Sponsored Post'],
   notif_settings:{enabled:true,alertEmail:user.email,serviceType:'mailto',pendingQueue:[],lineUserId:'U1'},avatar_data_url:null,issuer_profile:null},
   versions:{cashflow_jobs:{j1:1},cashflow_expenses:{},cashflow_goals:{},cashflow_invoices:{},cashflow_documents:{settings:1,statuses:1,job_types:1,notif_settings:1}},
   subscription:free?null:{status:'active',current_period_end:'2027-01-01T00:00:00Z'}}});
 });
 await page.addInitScript(email=>{sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-12`,'1');},user.email);
 await page.setViewportSize({width,height});
 await page.goto('/calendar?view=calendar');
 return saved;
}
const lastSettings=(saved:any[])=>saved.filter(c=>c.table==='cashflow_documents'&&c.id==='settings').at(-1)?.data;

test('computer: + in a day adds an appointment with a LINE reminder; it shows in the cell and the day list',async({page})=>{
 const saved=await open(page,1365,900);
 await expect(page.getByTestId('calendar-appointment').filter({hasText:'ประชุมลูกค้าแบรนด์เอ'})).toContainText('14:00');
 const day=page.locator('[data-day="2026-12-18"]');
 await day.hover();
 await day.getByRole('button',{name:/^เพิ่มรายการวันที่/}).click();
 // + opens the new appointment's page at once (owner, 2026-12-12: "กดบวกได้เลย"), from the right like Notion
 const dialog=page.getByTestId('appointment-dialog');
 await expect(dialog.getByRole('button',{name:'งาน (วันส่งงาน)'})).toBeVisible();
 await expect(dialog.locator('#apt-date')).toHaveValue('2026-12-18');
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect(dialog.getByRole('alert')).toHaveText('ใส่ชื่อนัด');
 await dialog.locator('#apt-title').fill('ถ่ายรีวิวกล้อง');
 await dialog.locator('#apt-start').fill('10:00');
 await dialog.locator('#apt-note').fill('บรีฟ: รีวิวกล้องรุ่นใหม่ 3 มุม\nเตรียมไฟ 2 ดวง');
 await dialog.getByRole('radio',{name:'ก่อน 1 ชั่วโมง'}).click();
 expect(await textOverlapIssues(page)).toEqual([]);
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect(page.getByTestId('appointment-dialog')).toHaveCount(0);
 await expect(page.locator('[data-day="2026-12-18"]').getByTestId('calendar-appointment')).toContainText('ถ่ายรีวิวกล้อง');
 await expect.poll(()=>lastSettings(saved)?.appointments?.find((a:any)=>a.title==='ถ่ายรีวิวกล้อง')).toMatchObject({date:'2026-12-18',start:'10:00',remindAt:'2026-12-18',remindTime:'09:00',note:'บรีฟ: รีวิวกล้องรุ่นใหม่ 3 มุม\nเตรียมไฟ 2 ดวง'});
 expect(lastSettings(saved).monthlyRevenueGoal).toBe(20000);
 await expect(page.locator('#calendar-day-panel')).toContainText('ถ่ายรีวิวกล้อง');
});

test('computer: dragging an appointment moves it and its reminder; เลิกทำ brings it back; a planned delivery moves its due day',async({page})=>{
 const saved=await open(page,1365,900);
 await page.getByTestId('calendar-appointment').filter({hasText:'ประชุม'}).dragTo(page.locator('[data-day="2026-12-17"]'));
 await expect(page.locator('[data-day="2026-12-17"]').getByTestId('calendar-appointment')).toContainText('ประชุมลูกค้าแบรนด์เอ');
 await expect.poll(()=>lastSettings(saved)?.appointments?.[0]).toMatchObject({date:'2026-12-17',remindAt:'2026-12-17',remindTime:'13:30'});
 await page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).click();
 await expect(page.locator('[data-day="2026-12-15"]').getByTestId('calendar-appointment')).toContainText('ประชุม');
 await expect.poll(()=>lastSettings(saved)?.appointments?.[0]?.date).toBe('2026-12-15');
 await page.locator('[data-day="2026-12-16"]').getByRole('button',{name:'คลิปรีวิวสกินแคร์'}).dragTo(page.locator('[data-day="2026-12-19"]'));
 await expect(page.locator('[data-day="2026-12-19"]')).toContainText('คลิปรีวิวสกินแคร์');
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_jobs').at(-1)?.data).toMatchObject({postDate:'2026-12-19',payDate:'2026-12-26'});
});

test('computer: an appointment opens to edit and can be deleted, with เลิกทำ',async({page})=>{
 const saved=await open(page,1365,900);
 await page.getByTestId('calendar-appointment').filter({hasText:'ประชุม'}).click();
 const dialog=page.getByTestId('appointment-dialog');
 await expect(dialog.locator('#apt-place')).toHaveValue('สยาม');
 await expect(dialog.getByRole('radio',{name:'ก่อน 30 นาที'})).toHaveAttribute('aria-checked','true');
 await dialog.getByRole('button',{name:'ลบนัด'}).click();
 await expect(page.getByTestId('calendar-appointment')).toHaveCount(0);
 await expect.poll(()=>lastSettings(saved)?.appointments).toEqual([]);
 await page.getByTestId('toast-action').filter({hasText:'เลิกทำ'}).click();
 await expect(page.getByTestId('calendar-appointment')).toHaveCount(1);
});

test('computer: one time per appointment; all day offers only 08:00 on the day or the day before (owner, 2026-12-12)',async({page})=>{
 const saved=await open(page,1365,900,[]);
 const day=page.locator('[data-day="2026-12-26"]');
 await day.hover();
 await day.getByRole('button',{name:/^เพิ่มรายการวันที่/}).click();
 const dialog=page.getByTestId('appointment-dialog');
 await expect(dialog.locator('#apt-start')).toBeVisible();
 await expect(dialog.locator('#apt-end')).toHaveCount(0);
 // a time is always reminded (owner, 2026-12-12): no ไม่เตือน, at the time unless another is picked
 await expect(dialog.getByRole('radio')).toHaveText(['ตรงเวลานัด','ก่อน 15 นาที','ก่อน 30 นาที','ก่อน 1 ชั่วโมง','ก่อน 2 ชั่วโมง','ก่อน 1 วัน']);
 await expect(dialog.getByRole('radio',{name:'ตรงเวลานัด'})).toHaveAttribute('aria-checked','true');
 await expect(dialog.getByText('ถึง',{exact:true})).toHaveCount(0);
 await dialog.locator('#apt-title').fill('ถ่ายงานนอกสถานที่');
 await dialog.getByRole('radio',{name:'ก่อน 1 ชั่วโมง'}).click();
 await dialog.getByRole('button',{name:'ทั้งวัน'}).click();
 await expect(dialog.getByRole('radio')).toHaveText(['08:00 น. วันนัด','08:00 น. วันก่อนนัด']);
 await expect(dialog.getByRole('radio',{name:'08:00 น. วันนัด'})).toHaveAttribute('aria-checked','true');
 await dialog.getByRole('radio',{name:'08:00 น. วันก่อนนัด'}).click();
 expect(await textOverlapIssues(page)).toEqual([]);
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect.poll(()=>lastSettings(saved)?.appointments?.[0]).toMatchObject({title:'ถ่ายงานนอกสถานที่',start:null,end:null,remindAt:'2026-12-25',remindTime:'08:00'});
});

test('computer: an appointment written down after its time is kept without a reminder; a too-early choice asks for a closer one',async({page})=>{
 const saved=await open(page,1365,900,[]); // 12:00 Bangkok
 await page.getByRole('button',{name:'เพิ่มนัด'}).first().click();
 const dialog=page.getByTestId('appointment-dialog');
 await dialog.locator('#apt-title').fill('คุยงานเมื่อเช้า');
 await dialog.locator('#apt-date').fill('2026-12-12');
 await dialog.locator('#apt-start').fill('09:00');
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect.poll(()=>lastSettings(saved)?.appointments?.[0]).toMatchObject({title:'คุยงานเมื่อเช้า',start:'09:00',remindTime:null});
 await page.getByRole('button',{name:'เพิ่มนัด'}).first().click();
 await dialog.locator('#apt-title').fill('ประชุมบ่าย');
 await dialog.locator('#apt-date').fill('2026-12-12');
 await dialog.locator('#apt-start').fill('13:00');
 await dialog.getByRole('radio',{name:'ก่อน 2 ชั่วโมง'}).click();
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect(dialog.getByRole('alert')).toHaveText('เวลาเตือนนี้ผ่านไปแล้ว เลือกเตือนให้ใกล้เวลานัดขึ้น');
 await dialog.getByRole('radio',{name:'ตรงเวลานัด'}).click();
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect.poll(()=>lastSettings(saved)?.appointments?.find((a:any)=>a.title==='ประชุมบ่าย')).toMatchObject({remindAt:'2026-12-12',remindTime:'13:00'});
});

test('computer: a job card opens as a page with its brief, written and saved there',async({page})=>{
 const saved=await open(page,1365,900);
 await page.locator('[data-day="2026-12-16"]').getByRole('button',{name:'คลิปรีวิวสกินแคร์'}).click();
 const peek=page.getByTestId('calendar-job-peek');
 await expect(peek.getByRole('heading',{name:'คลิปรีวิวสกินแคร์'})).toBeVisible();
 await expect(peek.getByRole('textbox',{name:'ลูกค้า'})).toHaveValue('แบรนด์ บี');
 await expect(peek.getByTestId('job-brief')).toHaveValue('บรีฟ: คลิป 60 วิ เน้นเนื้อครีม');
 await peek.getByTestId('job-brief').fill('บรีฟ: คลิป 60 วิ เน้นเนื้อครีม\nส่งไฟล์ทาง Drive');
 await expect.poll(()=>saved.filter(c=>c.table==='cashflow_jobs').at(-1)?.data?.note).toBe('บรีฟ: คลิป 60 วิ เน้นเนื้อครีม\nส่งไฟล์ทาง Drive');
 await expect(peek.getByText(/บันทึกแล้ว|กำลังบันทึก/)).toHaveCount(0); // kept without a word (owner, 2026-12-23)
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.keyboard.press('Escape');
 await expect(peek).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'งาน',level:1})).toBeVisible(); // still on the calendar
});

test('computer: Free with its five reminders used still puts appointments on the calendar, without a reminder',async({page})=>{
 const used=Array.from({length:5},(_,i)=>({...job(`r${i}`,`งานเตือน ${i}`,'2026-12-05','2026-12-05',true),remindAt:'2026-12-20',remindTime:'09:00'}));
 const saved=await open(page,1365,900,[],used,true);
 const day=page.locator('[data-day="2026-12-24"]');
 await day.hover();
 await day.getByRole('button',{name:/^เพิ่มรายการวันที่/}).click();
 const dialog=page.getByTestId('appointment-dialog');
 await expect(dialog.getByTestId('reminder-full')).toContainText('ครบ 5 ครั้งแล้ว');
 await expect(dialog.getByRole('radio',{name:'ก่อน 30 นาที'})).toBeDisabled();
 await expect(dialog.getByRole('radio',{name:'ตรงเวลานัด'})).toBeDisabled();
 await expect(dialog.getByRole('radio',{checked:true})).toHaveCount(0);
 await dialog.locator('#apt-title').fill('คุยงานลูกค้าใหม่');
 await dialog.locator('#apt-start').fill('11:00');
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect(page.locator('[data-day="2026-12-24"]').getByTestId('calendar-appointment')).toContainText('คุยงานลูกค้าใหม่');
 await expect.poll(()=>lastSettings(saved)?.appointments?.[0]).toMatchObject({title:'คุยงานลูกค้าใหม่',remindAt:null,remindTime:null});
});

test('computer: + เพิ่มงานส่งวันนี้ opens the job form with that day as the planned delivery',async({page})=>{
 await open(page,1365,900);
 const day=page.locator('[data-day="2026-12-22"]');
 await day.hover();
 await day.getByRole('button',{name:/^เพิ่มรายการวันที่/}).click();
 await page.getByTestId('appointment-dialog').getByRole('button',{name:'งาน (วันส่งงาน)'}).click();
 await expect(page.locator('#job-form-postDate-input')).toHaveValue('2026-12-22');
});

test('phone: ปฏิทิน shows the appointment in its day, by the month and by the week, and เพิ่มนัด opens the sheet',async({page})=>{
 await open(page,390,844); // ?view=calendar opens ปฏิทิน on phones
 const views=page.getByRole('tablist',{name:'มุมมองงาน'});
 await expect(views.getByRole('tab',{name:'ปฏิทิน',exact:true})).toHaveAttribute('aria-selected','true');
 const cell=page.locator('.ksm-sched-cells > button').nth(14);
 await expect(cell).toContainText('15');
 await expect(cell.locator('.ksm-sched-tag.is-appointment')).toHaveText('นัด');
 await cell.click();
 const row=page.locator('#sched-2026-12-15 .ksm-sched-row.is-appointment');
 await expect(row).toContainText('ประชุมลูกค้าแบรนด์เอ');
 await expect(row.locator('.ksm-sched-time')).toHaveText('14:00');
 await expect(row).toContainText('นัดหมาย');
 await expect(row).toContainText('สยาม · เตือนใน LINE ก่อน 30 นาที');
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.locator('#sched-2026-12-15').getByRole('button',{name:'เพิ่มนัด'}).click();
 await expect(page.getByTestId('appointment-dialog').locator('#apt-date')).toHaveValue('2026-12-15');
 // The tap scrolled the page; what went under the pinned box is hidden behind it, so check from the top.
 await page.locator('#main-content').evaluate(el=>el.scrollTo(0,0));
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('appointment-dialog')).toHaveCount(0);
 // รายการ opens on the week of the chosen day: the 15th chosen, the job's delivery on the 16th listed after it
 await page.getByRole('group',{name:'ช่วงของปฏิทิน'}).getByRole('button',{name:'สัปดาห์'}).click();
 await expect(page.locator('.ksm-sched-days > button[aria-pressed="true"]')).toContainText('15');
 await expect(page.locator('#sched-2026-12-15 .ksm-sched-row.is-appointment')).toContainText('ประชุมลูกค้าแบรนด์เอ');
 await expect(page.locator('#sched-2026-12-16 .ksm-sched-row.is-post')).toContainText('คลิปรีวิวสกินแคร์');
 expect(await textOverlapIssues(page)).toEqual([]);
 await page.locator('#sched-2026-12-15 .ksm-sched-row.is-appointment').click();
 await expect(page.getByTestId('appointment-dialog').locator('#apt-title')).toHaveValue('ประชุมลูกค้าแบรนด์เอ');
});

// เตือนซ้ำ (owner, 2026-12-15: "สอนพิเศษทุกวันเสาร์อาทิตย์ ... ตั้งซ้ำ"): days picked in the form; it shows on each of them.
test('computer: an appointment that repeats every Saturday and Sunday shows on each of its days and is not dragged',async({page})=>{
 // A Free account: the form says each time counts.
 const saved=await open(page,1365,900,[meeting],[],true);
 const day=page.locator('[data-day="2026-12-19"]');
 await day.hover();
 await day.getByRole('button',{name:/^เพิ่มรายการวันที่/}).click();
 const dialog=page.getByTestId('appointment-dialog');
 await dialog.locator('#apt-title').fill('สอนพิเศษน้องมิว');
 await dialog.locator('#apt-start').fill('10:00');
 await dialog.getByTestId('repeat-day-6').click();
 await dialog.getByTestId('repeat-day-0').click();
 await expect(dialog).toContainText('ทุกวันเสาร์ อาทิตย์');
 await expect(dialog).toContainText('นัดซ้ำนับทุกครั้งที่เตือน');
 expect(await textOverlapIssues(page)).toEqual([]);
 await dialog.getByRole('button',{name:'บันทึกนัด'}).click();
 await expect(page.getByTestId('appointment-dialog')).toHaveCount(0);
 for(const key of ['2026-12-19','2026-12-20','2026-12-26','2026-12-27']) await expect(page.locator(`[data-day="${key}"]`).getByTestId('calendar-appointment')).toContainText('สอนพิเศษน้องมิว');
 await expect(page.locator('[data-day="2026-12-21"]').getByTestId('calendar-appointment').filter({hasText:'สอนพิเศษ'})).toHaveCount(0);
 await expect.poll(()=>lastSettings(saved)?.appointments?.find((a:any)=>a.title==='สอนพิเศษน้องมิว')).toMatchObject({date:'2026-12-19',start:'10:00',remindBefore:0,repeat:{days:[0,6],until:null}});
 await expect(page.locator('[data-day="2026-12-26"]').getByTestId('calendar-appointment').filter({hasText:'สอนพิเศษ'})).toHaveAttribute('draggable','false');
});

test('phone: the repeat days fit the form without overlapping',async({page})=>{
 await open(page,390,844);
 await page.getByRole('button',{name:/เพิ่มนัด|เพิ่มรายการ/}).first().click();
 const dialog=page.getByTestId('appointment-dialog');
 await expect(dialog.getByTestId('repeat-day-6')).toBeVisible();
 await dialog.getByTestId('repeat-day-1').click();
 await expect(dialog).toContainText('ทุกวันจันทร์');
 await page.locator('#main-content').evaluate(el=>el.scrollTo(0,0)); // the press scrolled the page under its pinned header
 expect(await textOverlapIssues(page)).toEqual([]);
});
