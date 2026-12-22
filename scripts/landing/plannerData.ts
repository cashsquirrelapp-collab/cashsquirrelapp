import type { BoardLook } from '../../shared/boardLook';
import type { Appointment } from '../../shared/appointments';
import type { Job, JobPart } from '../../shared/types';
import { sampleUser } from './sampleData';

// One made-up freelancer's December 2569, for the landing's app pictures since 2026-12-22 (planner-shots.ts): the same jobs on
// the board, the calendar, the timeline and the overview, so every picture tells one story. Clients and figures are examples;
// no real account is read.

/** The app's "now" in the pictures. */
export const PLANNER_NOW = '2026-12-14T10:00:00+07:00';
export const plannerUser = sampleUser;

export const STAGES = [{ id: 'st-draft', label: 'กำลังทำ', tone: 7 }];
export const STAGE_NAMES = { none: 'รับบรีฟ' };

const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}`;
const base = { note: '', excludeHolidays: false, creditTerm: 0, startDate: day(1) };
const open = (id: string, name: string, client: string, type: string, value: number, post: number, pay: string, over: Partial<Job> = {}): Job => ({
  ...base, id, name, client, type, value, status: 'pending', paymentStatus: 'unpaid', received: 0, pending: value, postDate: day(post), payDate: pay, isPosted: false, ...over,
} as Job);
const paid = (id: string, name: string, client: string, type: string, value: number, post: number, pay: string): Job =>
  open(id, name, client, type, value, post, pay, { status: 'done', paymentStatus: 'paid', received: value, pending: 0, isPosted: true });

/** ten clips sold as one lot: four are out, the rest have their own day */
const CLIPS: JobPart[] = Array.from({ length: 10 }, (_, i) => ({
  id: `p-${i + 1}`, name: `คลิป ${i + 1}`, date: day(6 + i * 2 > 30 ? 30 : 6 + i * 2),
  ...(i < 4 ? { sent: true, sentDate: day(6 + i * 2) } : i === 4 ? { stage: 'st-draft' } : {}),
}));

/** The landing's story (v7/Story.tsx): one job, taken in the morning and paid the same evening. Three clips for 9,000, two rounds
 *  of edits free, the third 500. The figures match the LINE chats (scripts/make-landing-line-samples.mts). */
const STORY_CLIPS = (done: number): JobPart[] => [1, 2, 3].map(n => ({ id: `s-${n}`, name: `คลิป ${n}`, date: day(14), ...(n <= done ? { sent: true, sentDate: day(14) } : { stage: 'st-draft' }) }));
const EDITS = { extras: [{ id: 'ex-edit', name: 'แก้เกิน 2 ครั้ง', price: 500, free: 2, count: 3 }] };
export const STORY = {
  morning: open('job-story', 'ตัดคลิปโปรโมต', 'ร้านกาแฟดี', 'ตัดต่อวิดีโอ', 9000, 14, day(14)),
  edits: open('job-story', 'ตัดคลิปโปรโมต', 'ร้านกาแฟดี', 'ตัดต่อวิดีโอ', 9500, 14, day(14), { workStage: 'st-draft', parts: STORY_CLIPS(2), ...EDITS }),
  evening: paid('job-story', 'ตัดคลิปโปรโมต', 'ร้านกาแฟดี', 'ตัดต่อวิดีโอ', 9500, 14, day(14)),
};
export type StoryAt = keyof typeof STORY;

export const plannerJobs: Job[] = [
  STORY.morning,
  open('job-brief-2', 'วิดีโองานแต่ง', 'คุณบีม', 'ถ่ายวิดีโอ', 18000, 26, '2027-01-05', { status: 'partial', paymentStatus: 'partial', received: 5000, pending: 13000, depositAmount: 5000, depositDate: day(3) }),
  open('job-banner', 'แบนเนอร์โปรโมชัน', 'ร้านหนังสือดี', 'กราฟิก', 4500, 23, day(29)),
  open('job-logo', 'ออกแบบโลโก้', 'สตูดิโอซี', 'กราฟิก', 12000, 17, day(24), { workStage: 'st-draft' }),
  open('job-review', 'รีวิวสกินแคร์', 'แบรนด์บี', 'รีวิว', 6600, 15, day(30), { workStage: 'st-draft', extras: [{ id: 'ex-draft', name: 'แก้เกิน 4 ดราฟ', price: 300, free: 4, count: 6 }] }),
  open('job-lot', 'คลิปสั้น 10 คลิป', 'แบรนด์เอ', 'ตัดต่อวิดีโอ', 30000, 28, '2027-01-04', { workStage: 'st-draft', status: 'partial', paymentStatus: 'partial', received: 10000, pending: 20000, depositAmount: 10000, depositDate: day(1), parts: CLIPS }),
  open('job-talk', 'วิดีโอสัมภาษณ์', 'เอเจนซี่ดี', 'ถ่ายวิดีโอ', 15000, 9, day(18), { isPosted: true }),
  open('job-photo', 'ถ่ายภาพสินค้า', 'แบรนด์อี', 'ถ่ายภาพ', 7500, 11, day(21), { isPosted: true }),
  open('job-poster', 'โปสเตอร์คอนเสิร์ต', 'ค่ายเพลงดี', 'กราฟิก', 5500, 12, day(22), { isPosted: true }),
  paid('job-open', 'คลิปเปิดร้าน', 'ร้านขนมดี', 'ตัดต่อวิดีโอ', 9500, 4, day(8)),
  paid('job-event', 'ภาพงานอีเวนต์', 'เอเจนซี่ดี', 'ถ่ายภาพ', 13000, 5, day(10)),
  paid('job-menu', 'ออกแบบเมนูอาหาร', 'ร้านข้าวดี', 'กราฟิก', 6000, 7, day(11)),
];

export const plannerExpenses = [
  { id: 'exp-1', name: 'ยิงแอดหาลูกค้า', category: 'ค่าโฆษณา/ยิงแอด', amount: 800, date: day(3) },
  { id: 'exp-2', name: 'ค่าเดินทางไปถ่ายงาน', category: 'ค่าเดินทาง/น้ำมัน', amount: 640, date: day(5) },
  { id: 'exp-3', name: 'เช่าไฟสตูดิโอ', category: 'ค่าอุปกรณ์/ซอฟต์แวร์', amount: 1800, date: day(9) },
  { id: 'exp-4', name: 'ข้าวทีมงาน', category: 'อาหาร/รับรองลูกค้า', amount: 460, date: day(9) },
];

const meet = (id: string, title: string, d: number, start: string, end: string, over: Partial<Appointment> = {}): Appointment =>
  ({ id, title, date: day(d), start, end, note: '', remindAt: day(d), remindTime: '09:00', createdAt: '2026-12-01T03:00:00Z', ...over } as unknown as Appointment);
export const plannerAppointments: Appointment[] = [
  meet('ap-1', 'ประชุมแบรนด์เอ', 15, '14:00', '15:00'), meet('ap-2', 'ถ่ายงานแบรนด์อี', 18, '10:00', '12:00'), meet('ap-3', 'รับบรีฟคุณบีม', 22, '13:00', '14:00'),
];

/** Their board, dressed (แต่งบอร์ด): the two pictures are photographs, frontend/public/landing-v7/pins. */
export const PIN_FILES = { '00000000-0000-4000-8000-000000000001': 'camera', '00000000-0000-4000-8000-000000000002': 'sea' } as const;
const [CAMERA, SEA] = Object.keys(PIN_FILES);
export const plannerLook: BoardLook = { cover: 'seadesk', title: 'งานของมิ้นท์ 2570', line: 'รับแต่งานที่อยากทำ ส่งตรงเวลา เงินเข้าครบ', paper: 'dots', pins: [
  { id: 'pin-camera', file: CAMERA, text: 'กล้องตัวใหม่' }, { id: 'pin-note', text: 'งานเสร็จก่อนห้าโมง', tone: 1 }, { id: 'pin-beach', file: SEA, text: 'ทะเลเมษา' }] };

export const plannerSettings = {
  monthlyExpense: 0, monthlyRevenueGoal: 30000, savingsPercentage: 20, profileSetupCompleted: true, userPersona: 'freelance',
  workStages: STAGES, stageNames: STAGE_NAMES, appointments: plannerAppointments, boardLook: plannerLook,
};
/** Five months before, for the report's six-month trend only (the board and the calendar keep to December). */
const PAST = [[7, 42000, 9800], [8, 38500, 7400], [9, 51000, 11200], [10, 47500, 8600], [11, 62000, 12900]];
const SPENT = [['จ้างตัดต่อ', 'จ้างงานต่อ (Outsource)', 0.45], ['โปรแกรมและอุปกรณ์', 'ค่าอุปกรณ์/ซอฟต์แวร์', 0.25], ['ค่าเดินทาง', 'ค่าเดินทาง/น้ำมัน', 0.18], ['ข้าวทีมงาน', 'อาหาร/รับรองลูกค้า', 0.12]] as const;
const TYPES = [['ถ่ายวิดีโอ', 0.4], ['ตัดต่อวิดีโอ', 0.35], ['กราฟิก', 0.25]] as const;
const onDay = (month: number, d: number) => `2026-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const history = {
  jobs: PAST.flatMap(([month, income]) => TYPES.map(([type, share], at) => ({ ...paid(`job-${month}-${at}`, type, 'แบรนด์เอ', type, Math.round(income * share / 100) * 100, 1, onDay(month, 12 + at)), startDate: onDay(month, 2), postDate: onDay(month, 8 + at) } as Job))),
  expenses: [...PAST.flatMap(([month, , out]) => SPENT.map(([name, category, share], at) => ({ id: `exp-${month}-${at}`, name, category, amount: Math.round(out * share / 10) * 10, date: onDay(month, 4 + at * 5) }))),
    { id: 'exp-hire', name: 'จ้างตัดต่อคลิป', category: 'จ้างงานต่อ (Outsource)', amount: 4500, date: day(10) }],
};
const jobsAt = (at: StoryAt) => plannerJobs.map(job => (job.id === 'job-story' ? STORY[at] : job));
export const plannerSnapshot = (past = false, at: StoryAt = 'evening') => ({
  jobs: past ? [...jobsAt(at), ...history.jobs] : jobsAt(at), expenses: past ? [...plannerExpenses, ...history.expenses] : plannerExpenses, goals: [], invoices: [], settings: plannerSettings,
  statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }],
  job_types: ['ถ่ายภาพ', 'ถ่ายวิดีโอ', 'ตัดต่อวิดีโอ', 'กราฟิก', 'รีวิว'],
  notif_settings: { enabled: true, alertEmail: plannerUser.email, serviceType: 'mailto', emailjsServiceId: '', emailjsTemplateId: '', emailjsPublicKey: '', pendingQueue: [], lineUserId: 'U1' },
  avatar_data_url: null, issuer_profile: null,
});
export const plannerVersions = (past = false) => ({
  cashflow_jobs: Object.fromEntries(plannerSnapshot(past).jobs.map(job => [job.id, 1])), cashflow_expenses: Object.fromEntries(plannerSnapshot(past).expenses.map(item => [item.id, 1])),
  cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1, issuer_profile: 1 },
});
