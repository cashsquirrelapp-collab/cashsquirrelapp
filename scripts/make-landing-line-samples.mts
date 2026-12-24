// The LINE chats on the landing (owner, 2026-12-16: "สาธิตวิธีการใช้เยอะๆ ... UI อะไรที่อัปเดตลงใหม่ ... ปรับด้วย"): each step
// from taking a job to getting paid, made from the very builders the server sends with (made-up names and amounts), and
// written to frontend/src/features/marketing/v6/lineSamples.json, which v6/LineFlex.tsx draws as LINE draws it.
// Run again after a LINE card's look changes:  npx tsx scripts/make-landing-line-samples.mts
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

process.env.APP_URL = 'https://krarok.com';
delete process.env.LIFF_ID;
const A = await import('../backend/src/services/lineAssistant.ts');
const R = await import('../backend/src/services/lineReminders.ts');
const D = await import('../backend/src/services/lineDocumentDraft.ts');
const { calculateDocumentTotals } = await import('../frontend/src/features/invoices/documentMath.ts');
const { appointmentSetMessage } = await import('../backend/src/ai/lineAppointmentCard.ts');
const { savedEntriesMessage } = await import('../backend/src/ai/lineEntrySaved.ts');
const { buildTaxSeasonMessage } = await import('../backend/src/services/taxSeason.ts');
const { boardMessages } = await import('../backend/src/ai/lineBoardCard.ts');
const { setUpBoard } = await import('../shared/workBoard.ts');
const { certKeptCard } = await import('../backend/src/services/lineCerts.ts');
const { qrPicturePng } = await import('../backend/src/services/qrPicture.ts');

type Said = { from: 'me'; text?: string; image?: string; images?: number; cert?: true; at: string } | { from: 'bot'; message: unknown; at: string };
const me = (at: string, text: string): Said => ({ from: 'me', text, at });
const pic = (at: string, image: string, images?: number): Said => ({ from: 'me', image, images, at });
const bot = (at: string, ...messages: unknown[]): Said[] => messages.map(message => ({ from: 'bot', message, at }));

/** The site's address, padded to the length of a PromptPay code so the QR has its usual size. */
const QR_HOLDS = 'https://krarok.com/?from=landing-example-qr-not-a-payment-0000'.padEnd(66, '0');
const TODAY = '2026-12-16';
const NOW = new Date(`${TODAY}T01:00:00Z`);
const ISSUER = { name: 'สตูดิโอตัวอย่าง', address: 'กรุงเทพฯ', taxId: '0-1055-12345-67-8', phone: '089-000-0000' };
const job = { id: 'demo-brand-a', name: 'ถ่ายรูปสินค้า', client: 'Brand A', value: 15000, received: 0, pending: 15000, status: 'pending', isPosted: false, postDate: '2026-12-18', payDate: '2026-12-30' };

// 1 · รับงาน: one line in the chat, the job is saved and its delivery reminded.
const take: Said[] = [
  me('10:12', 'รับงานถ่ายรูปสินค้า Brand A 15,000 ส่งศุกร์นี้ เงินเข้า 30 ธ.ค.'),
  ...bot('10:12', A.buildJobSavedMessage(job as never, undefined, null, undefined, TODAY), appointmentSetMessage([{ id: 'apt-demo0001', jobId: job.id, about: 'ส่งงาน', title: 'ถ่ายรูปสินค้า · Brand A',
    date: '2026-12-18', start: '10:00', remindAt: '2026-12-18', remindTime: '10:00' } as never])),
];

// 2 · เตือน: an appointment set by typing, then the reminder at its time, spoken.
const remind: Said[] = [
  me('09:40', 'พรุ่งนี้บ่ายสองโมงครึ่ง ประชุมกับลูกค้า Brand B เตือนก่อนครึ่งชั่วโมง'),
  ...bot('09:40', appointmentSetMessage([{ id: 'apt-demo0002', title: 'ประชุมกับลูกค้า Brand B', date: '2026-12-17', start: '14:30', remindAt: '2026-12-17', remindTime: '14:00' } as never])),
  ...bot('14:00', R.jobReminderBubble('ถึงเวลาเตรียมตัวประชุมกับลูกค้า Brand B แล้วนะครับ อีกครึ่งชั่วโมงเริ่ม', { id: 'demo-meet' }, false)),
];

// 3 · ออก: a document from one line; check the draft, press สร้างเอกสาร.
// The quick reader takes one word for the client ("Brand"), so the sample names the whole one as the person typed it.
const parsed = D.parseLineDocumentCreate('ออกใบแจ้งหนี้ให้ Brand A ถ่ายรูปสินค้า 15,000 หัก ณ ที่จ่าย 3%')!;
const stored = D.newDocumentDraft({ ...parsed, client: { ...parsed.client, name: 'Brand A' }, items: parsed.items.map(item => ({ ...item, description: 'ถ่ายรูปสินค้า' })) }, NOW);
const record = D.buildLineDocumentRecord(stored.draft, D.documentIssuer(ISSUER), NOW, 'a3f91c07-0000-4000-8000-00000000d0c5');
const docs: Said[] = [
  me('11:05', 'ออกใบแจ้งหนี้ให้ Brand A ถ่ายรูปสินค้า 15,000 หัก ณ ที่จ่าย 3%'),
  ...bot('11:05', D.buildDocumentDraftCard(stored, ISSUER)),
  me('11:06', 'สร้างเอกสาร'),
  ...bot('11:06', D.buildDocumentCreatedCard(record)),
];

// 4 · จด: three receipts at once, one summary card.
const note: Said[] = [
  pic('19:20', '/landing-v6/receipts.webp', 3),
  ...bot('19:21', savedEntriesMessage([
    { kind: 'expense', name: 'ค่าเช่าไฟสตูดิโอ', amount: 1200, date: TODAY, category: 'อุปกรณ์' },
    { kind: 'expense', name: 'ค่าแท็กซี่ไปกองถ่าย', amount: 186, date: TODAY, category: 'เดินทาง' },
    { kind: 'expense', name: 'ค่าพร็อพถ่ายสินค้า', amount: 640, date: TODAY, category: 'วัสดุ' },
  ], TODAY)),
];

// 5 · ตาม: 08:00, the money due today and late, in one card (to the person only, never to the client).
const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const owed = R.findJobsNeedingAttention([
  { id: 'demo-1', name: 'ออกแบบโลโก้', client: 'ร้านกาแฟตัวอย่าง', status: 'pending', pending: 4500, payDate: day(-3) },
  { id: 'demo-2', name: 'ตัดต่อวิดีโอ 3 คลิป', client: 'Brand C', status: 'pending', pending: 9000, payDate: day(0) },
  { id: 'demo-3', name: 'รีวิวสกินแคร์', client: 'Brand D', status: 'pending', pending: 6000, payDate: day(0) },
] as never, NOW);
const follow: Said[] = [
  ...bot('08:00', ...R.buildMorningMessages({ deliveries: [{ id: 'demo-4', name: 'ถ่ายรูปสินค้า', client: 'Brand A', diffDays: 0, isPosted: false } as never], payments: owed, now: NOW, buttons: true }).messages),
];

// 5 · ตาม on Free (owner, 2026-12-16: the stage showed Plus's morning card): the person asks for a reminder on the day the
// money is due; at that time เลขา says so in words, with ได้รับแล้ว / ยังไม่ได้ (a timed reminder, Free 5 a month).
const followFree: Said[] = [
  me('10:14', '30 ธ.ค. 10 โมง เตือนตามเงิน Brand A ด้วย'),
  ...bot('10:14', appointmentSetMessage([{ id: 'apt-demo0006', jobId: job.id, about: 'ลูกค้าชำระเงิน', title: 'ถ่ายรูปสินค้า · Brand A',
    date: '2026-12-30', start: '10:00', remindAt: '2026-12-30', remindTime: '10:00' } as never])),
  ...bot('10:00', R.jobReminderBubble('ถึงวันรับเงินค่าถ่ายรูปสินค้าจาก Brand A แล้วนะครับ', { id: job.id, name: job.name, pending: job.pending, remindKind: 'payment' } as never)),
];

// 6 · รับเงิน: the client's transfer arrives; the job is paid in full, the tax withheld noted.
const paid: Said[] = [
  me('15:42', 'Brand A โอนมาแล้ว 14,550'),
  ...bot('15:42', A.buildJobSavedMessage({ ...job, status: 'done', isPosted: true, received: 14550, pending: 0, whtRate: 3, whtAmount: 450 } as never, 32400, null, undefined, '2026-12-30')),
];

// The feature examples further down (v6/FeatureExamples.tsx).
const chat: Said[] = [
  me('12:20', 'ค่าข้าวกับลูกค้า 240'),
  ...bot('12:20', A.buildExpenseSavedMessage({ id: 'demo-e1', name: 'ค่าข้าวกับลูกค้า', category: 'อาหาร', amount: 240, date: TODAY, note: '' } as never)),
  me('17:45', 'รับค่าตัดต่อคลิปจากคุณเอ 3,500'),
  ...bot('17:45', A.buildJobSavedMessage({ id: 'demo-j1', name: 'ตัดต่อคลิป', client: 'คุณเอ', value: 3500, received: 3500, pending: 0, status: 'done', isPosted: true, postDate: TODAY } as never)),
];
const slip: Said[] = [
  pic('22:06', '/landing-v6/slip.jpg'),
  ...bot('22:06', A.buildExpenseSavedMessage({ id: 'demo-e2', name: 'จ่ายบิล ถุงเงิน', category: 'ค่าบริการ', amount: 70, date: TODAY, note: '' } as never)),
];
const ALARM_JOB = 'ตัดต่อคลิปรีวิวสินค้า';
const alarmJob: Said[] = [
  me('09:12', `เตือนส่งงาน${ALARM_JOB} วันนี้ 16:30 ด้วยนะ`),
  ...bot('09:12', appointmentSetMessage([{ id: 'apt-demo0003', jobId: 'demo-clip', about: 'ส่งงาน', title: ALARM_JOB, date: TODAY, start: '16:30', remindAt: TODAY, remindTime: '16:30' } as never])),
  ...bot('16:30', R.jobReminderBubble(`ถึงเวลาส่งงาน${ALARM_JOB}ให้ลูกค้าแล้วนะครับ`, { id: 'demo-clip', name: ALARM_JOB, isPosted: false, remindKind: 'deliver' })),
  me('16:31', `ส่งงานแล้ว · ${ALARM_JOB}`),
  ...bot('16:31', { type: 'text', text: `เรียบร้อยครับ เปลี่ยน "${ALARM_JOB}" เป็นส่งแล้ว\nยอดรอรับ ฿3,500 ถึงวันรับเงินแล้วผมจะเตือนให้ครับ` }),
];
const alarmMeeting: Said[] = [
  me('10:05', 'นัดประชุมลูกค้าพรุ่งนี้บ่ายสอง เตือนก่อน 30 นาที'),
  ...bot('10:05', appointmentSetMessage([{ id: 'apt-demo0004', title: 'ประชุมลูกค้า', date: '2026-12-17', start: '14:00', remindAt: '2026-12-17', remindTime: '13:30' } as never])),
  ...bot('13:30', { type: 'text', text: 'ถึงเวลาเตรียมตัวไปประชุมลูกค้าแล้วนะครับ อีก 30 นาทีเริ่ม' }),
];
const alarmErrand: Said[] = [
  me('21:40', 'พรุ่งนี้ 9 โมงเตือนไปธนาคารด้วย'),
  ...bot('21:40', appointmentSetMessage([{ id: 'apt-demo0005', title: 'ไปธนาคาร', date: '2026-12-17', start: '09:00', remindAt: '2026-12-17', remindTime: '09:00' } as never])),
  ...bot('09:00', { type: 'text', text: 'ถึงเวลาไปธนาคารแล้วนะครับ' }),
];

// Free has no payment-day reminder, so its chat promises none (services/lineDeliveryActions.ts).
const alarmJobFree: Said[] = alarmJob.map(said => (said.from === 'bot' && (said.message as { type?: string }).type === 'text'
  ? { ...said, message: { type: 'text', text: `เรียบร้อยครับ เปลี่ยน "${ALARM_JOB}" เป็นส่งแล้ว\nยอดรอรับ ฿3,500 ดูวันรับเงินได้ในแอปครับ` } } : said));
// Plus and Pro: money late, then a message for the person to send the client themselves.
const chase: Said[] = [
  ...bot('08:00', R.buildOverdueCard(R.findJobsNeedingAttention([
    { id: 'demo-5', name: 'ถ่ายภาพสินค้า', client: 'ลูกค้าตัวอย่าง A', status: 'pending', pending: 4500, payDate: day(-3) }] as never, NOW), { now: NOW })),
  me('08:05', 'ร่างข้อความทวง ครับ'),
  ...bot('08:05', { type: 'text', text: 'สวัสดีครับ คุณลูกค้าตัวอย่าง A ขอตามเรื่องค่างาน "ถ่ายภาพสินค้า" 4,500 บาทหน่อยนะครับ ครบกำหนดไปเมื่อวันที่ 13 ธ.ค. 2569\nถ้าโอนแล้ว รบกวนส่งสลิปให้ด้วยนะครับ จะได้บันทึกไว้ ขอบคุณมากครับ' }),
];
const tax: Said[] = [
  ...bot('08:00', buildTaxSeasonMessage({ taxYear: 2569, gross: 420000, withheld: 12600, receipts: 18 }, 'open')),
];

// ตารางงาน (v6/FeatureExamples.tsx, 2026-12-22): what they do in one line, and the board is set up; the ids are fixed so a new run
// changes nothing else in the file.
let turn = 0;
const wedding = setUpBoard({}, { about: 'รับถ่ายงานแต่ง', stages: ['รับบรีฟ', 'นัดถ่าย', 'แต่งภาพ', 'รอลูกค้าเลือก', 'ส่งไฟล์'],
  templates: [{ name: 'แพ็กเกจงานแต่ง', pieces: ['พรีเวดดิ้ง', 'พิธีเช้า', 'งานเลี้ยงเย็น', 'วิดีโอไฮไลต์'] }] }, () => ((turn += 1) % 97) / 97);
const board: Said[] = [
  me('13:20', 'รับถ่ายงานแต่ง ช่วยจัดบอร์ดให้หน่อย'),
  ...bot('13:20', ...boardMessages([{ about: wedding.about, stages: wedding.stages.map(({ label, tone }) => ({ label, tone })), templates: wedding.templates.map(({ name, pieces }) => ({ name, pieces })) } as never])),
];

// QR รับเงิน from the chat. The picture is the server's own drawing; what it holds is this site's address, not an account.
const qrPng = join(tmpdir(), 'krarok-landing-qr.png');
await writeFile(qrPng, await qrPicturePng(QR_HOLDS, 9215, { payee: { name: 'สตูดิโอตัวอย่าง', number: '0xx-xxx-0000' }, note: 'ตัดคลิปโปรโมต · ร้านกาแฟดี' }));
execFileSync('cwebp', ['-quiet', '-q', '90', qrPng, '-o', resolve('frontend/public/landing-v7/qr.webp')]);
const qr: Said[] = [
  me('17:46', 'ขอ QR 9,215'),
  ...bot('17:46', { type: 'image', originalContentUrl: '/landing-v7/qr.webp' }, { type: 'text', text: 'QR 9,215 บาท ส่งต่อให้ลูกค้าสแกนได้เลยครับ' }),
];

// The story (v7/Story.tsx, owner 2026-12-22: "one day of a freelancer"): one job from the client's chat in the morning to the tax
// paper at night, the same job, client and figures as in the app's pictures (scripts/landing/plannerData.ts, STORY).
// 9,000 for three clips, two rounds of edits free, the third 500: 9,500, less 3% withheld (285) = 9,215 in the account.
const DAY = '2026-12-14';
const clip = { id: 'job-story', name: 'ตัดคลิปโปรโมต', client: 'ร้านกาแฟดี', value: 9000, received: 0, pending: 9000, status: 'pending', isPosted: false, postDate: DAY, payDate: DAY };
const storyTake: Said[] = [
  me('09:15', 'รับงานตัดคลิปโปรโมต ร้านกาแฟดี 9,000 ส่งวันนี้ 4 โมงครึ่ง'),
  ...bot('09:15', A.buildJobSavedMessage(clip as never, undefined, null, undefined, DAY), appointmentSetMessage([{ id: 'apt-demo0007', jobId: clip.id, about: 'ส่งงาน', title: 'ตัดคลิปโปรโมต · ร้านกาแฟดี',
    date: DAY, start: '16:30', remindAt: DAY, remindTime: '16:30' } as never])),
];
const storySend: Said[] = [
  ...bot('16:30', R.jobReminderBubble('ถึงเวลาส่งงานตัดคลิปโปรโมตให้ร้านกาแฟดีแล้วนะครับ', { id: clip.id, name: clip.name, isPosted: false, remindKind: 'deliver' })),
  me('16:32', 'ส่งงานแล้ว · ตัดคลิปโปรโมต'),
  ...bot('16:32', { type: 'text', text: 'เรียบร้อยครับ เปลี่ยน "ตัดคลิปโปรโมต" เป็นส่งแล้ว\nยอดรอรับ ฿9,500 ดูวันรับเงินได้ในแอปครับ' }),
  me('16:33', 'เตือนตามเงินร้านกาแฟดี 5 โมง 45'),
  ...bot('16:33', appointmentSetMessage([{ id: 'apt-demo0008', jobId: clip.id, about: 'ลูกค้าชำระเงิน', title: 'ตัดคลิปโปรโมต · ร้านกาแฟดี', date: DAY, start: '17:45', remindAt: DAY, remindTime: '17:45' } as never])),
];
const storyChase: Said[] = [
  ...bot('17:45', R.jobReminderBubble('ถึงเวลาตามเงินค่าตัดคลิปโปรโมตจากร้านกาแฟดีแล้วนะครับ', { id: clip.id, name: clip.name, pending: 9500, remindKind: 'payment' } as never)),
  ...qr,
];
const storyPaid: Said[] = [
  me('18:20', 'ร้านกาแฟดีโอนมาแล้ว 9,215'),
  ...bot('18:20', A.buildJobSavedMessage({ ...clip, value: 9500, status: 'done', isPosted: true, received: 9215, pending: 0, whtRate: 3, whtAmount: 285 } as never)),
];
const storyTax: Said[] = [
  { from: 'me', cert: true, at: '20:05' },
  ...bot('20:05', certKeptCard('demo-cert', 'ใบ 50 ทวิ ร้านกาแฟดี.jpg', { id: clip.id, name: clip.name, client: clip.client } as never, { payer: 'ร้านกาแฟดี', paid: 9500, tax: 285, date: DAY } as never)),
];

// The story's papers (v7/Papers.tsx, owner 2026-12-23: "ยังไม่มีพวกข้อมูลเอกสาร พวกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จเลย"): the same job's quotation before the
// work, its invoice once it is delivered and its receipt once it is paid: the one line typed and the draft the server answers with. Pressing
// สร้างเอกสาร on it makes the document the landing draws beside the chat.
const STORY_NOW = new Date(`${DAY}T01:00:00Z`);
/** A receipt's draft says "วันนี้ (…)" off the clock: the clock is the story's day while its cards are made. */
function onStoryDay<T>(make: () => T): T {
  const Real = Date;
  globalThis.Date = class extends Real { constructor(...given: unknown[]) { super(...((given.length ? given : [STORY_NOW.getTime()]) as [number])); } static now() { return STORY_NOW.getTime(); } } as DateConstructor;
  try { return make(); } finally { globalThis.Date = Real; }
}
/** The documents those lines make, as the server saves them, each with what the client pays as the server's card says it: the landing draws
 *  them on the app's own A4 sheet (v7/storyPapers.json). The amount is written here so the landing's first load carries no document sums. */
const papers: { due: string; invoice: unknown }[] = [];
const paper = (asked: string, line: string, id: string): Said[] => onStoryDay(() => {
  const stored = D.newDocumentDraft(D.parseLineDocumentCreate(line)!, STORY_NOW);
  const record = D.buildLineDocumentRecord(stored.draft, D.documentIssuer(ISSUER), STORY_NOW, id);
  papers.push({ due: D.baht(calculateDocumentTotals(record.items, record.vatRate, record.whtRate).payable), invoice: record });
  return [me(asked, line), ...bot(asked, D.buildDocumentDraftCard(stored, ISSUER))];
});
const storyQuote = paper('09:20', 'ออกใบเสนอราคาให้ร้านกาแฟดี ตัดคลิปโปรโมต 9,000', '5c1e7a02-0000-4000-8000-00000000d0c1');
const storyBill = paper('16:35', 'ออกใบแจ้งหนี้ให้ร้านกาแฟดี ตัดคลิปโปรโมต 9,500 หัก ณ ที่จ่าย 3%', '8b3f2d14-0000-4000-8000-00000000d0c2');
const storyReceipt = paper('18:25', 'ออกใบเสร็จให้ร้านกาแฟดี ตัดคลิปโปรโมต 9,500 หัก ณ ที่จ่าย 3% โอนแล้ว', 'e94a6c38-0000-4000-8000-00000000d0c3');

const scenes = { storyTake, storySend, storyChase, storyPaid, storyTax, storyQuote, storyBill, storyReceipt, take, remind, docs, note, follow, followFree, paid, chat, slip, alarmJob, alarmJobFree, alarmMeeting, alarmErrand, chase, tax, board, qr };
// Pictures on krarok.com are the site's own files: kept as paths, so the landing loads them from itself.
const json = JSON.stringify(scenes, null, 1).replaceAll('https://krarok.com/', '/');
await writeFile(resolve('frontend/src/features/marketing/v6/lineSamples.json'), json + '\n');
await writeFile(resolve('frontend/src/features/marketing/v7/storyPapers.json'), JSON.stringify(papers, null, 1) + '\n');
console.log(Object.fromEntries(Object.entries(scenes).map(([k, v]) => [k, v.length])), `${Math.round(json.length / 1024)} KB`);
