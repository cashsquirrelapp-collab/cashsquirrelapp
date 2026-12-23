// นัดหมาย (owner, 2026-12-12: "แจ้งเตือน Calendar นัดประชุมนัดนู่นนัดนี่ ... แจ้งเตือนใน LINE ได้ด้วย ... ดูคิวว่างของเราได้ด้วยว่าวันนั้น
// เราว่างไหม"). An appointment is the person's own: a meeting, a shoot, a call, a dentist. It lives in the account's settings
// document (settings.appointments, no SQL), shows on the ปฏิทิน page beside the jobs, and can carry a LINE reminder a set time
// before it starts. The reminder's own moment is kept on the appointment (remindAt / remindTime, Bangkok), so the minute run
// and the monthly quota read it the same way as a job's (shared/jobReminders.ts): appointments and jobs share one quota
// (owner, 2026-12-12: "เอาตามนั้น").

import { thaiClock } from './jobReminderWords.js';
import { oldDelivery } from './deliveryDay.js';
import { REMIND_TIME_PATTERN } from './jobReminders.js';

export interface Appointment {
  /** 'apt-' and random letters: never the same as a job's id, so both can share the reminder quota. */
  id: string;
  title: string;
  /** YYYY-MM-DD (Bangkok). */
  date: string;
  /** HH:MM, or absent for an all-day appointment. */
  start?: string | null;
  end?: string | null;
  place?: string | null;
  note?: string | null;
  /** The job it is about, if any. */
  jobId?: string | null;
  /** Minutes before the start to send the LINE reminder (0: at the start); absent: no reminder. All-day: from 08:00. */
  remindBefore?: number | null;
  /** The reminder's moment, worked out from the above (appointmentReminderMoment). */
  remindAt?: string | null;
  remindTime?: string | null;
  /** Comes again every week on these days (owner, 2026-12-15: "สอนพิเศษทุกวันเสาร์อาทิตย์ ... ตั้งซ้ำ"); `date` is the first
   *  time, and remindAt/remindTime are that first time's reminder. Absent or null: once. */
  repeat?: AppointmentRepeat | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Weekly days, 0 Sunday to 6 Saturday (as Date.getUTCDay), and the last day it may come (absent: no end). */
export interface AppointmentRepeat { days: number[]; until?: string | null }

export const APPOINTMENT_TITLE_MAX = 120;
export const APPOINTMENT_TEXT_MAX = 300;
/** The brief inside an appointment (owner, 2026-12-12: "กดเข้าไปดูเนื้อหางาน ... ดูบรีฟได้ข้างใน", like a Notion page). */
export const APPOINTMENT_BRIEF_MAX = 2000;
/** Upcoming appointments kept at most; past ones older than this many days drop off when the list is saved. */
export const APPOINTMENTS_MAX = 300;
export const APPOINTMENT_PAST_DAYS = 120;
/** The start an all-day appointment's reminder counts back from. */
export const ALL_DAY_REMIND_FROM = '08:00';
/** The time เลขา gives something with a day but no time (owner, 2026-12-12: "ถ้าเขาไม่ได้บอกเวลาเอา 10 โมงเลย เพราะ 10 โมงเป็น
 *  เวลาที่คนกำลังตื่นกำลังจับโทรศัพท์"): its reminder comes then, and the person can move it from the card. */
export const UNTIMED_START = '10:00';
/** The choices offered for the reminder, in minutes before the start. */
export const REMIND_BEFORE_CHOICES = [0, 15, 30, 60, 120, 1440] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value: unknown): value is string => typeof value === 'string' && DATE.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const validTime = (value: unknown): value is string => typeof value === 'string' && REMIND_TIME_PATTERN.test(value);
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** The titles of เลขา's appointment cards (backend/src/ai/appointmentTools.ts), which the app, LINE and the confirm step key on. */
export const APPOINTMENT_CARD_TITLE = /^(เพิ่มนัด|แก้ไขนัด|ลบนัด)/;
/** Which appointment an appointment card changes, kept on its prepared record and never saved: several cards from one
 *  message (owner, 2026-12-15: three appointments typed together, one saved, one left waiting, one missing) are each
 *  put on the calendar as it is when confirmed, not as it was when the card was prepared (ai/service.ts). */
export const APPOINTMENT_CHANGE_KEY = '__appointmentChange';
export type AppointmentChange = { op: 'upsert' | 'delete'; id: string };

export const newAppointmentId = () => `apt-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

/** "15 นาที", "1 ชั่วโมง", "1 วัน": how long before. */
export function remindBeforeWords(minutes: number): string {
  if (minutes <= 0) return 'ตรงเวลา';
  if (minutes % 1440 === 0) return `${minutes / 1440} วัน`;
  if (minutes % 60 === 0) return `${minutes / 60} ชั่วโมง`;
  return `${minutes} นาที`;
}

/** What the reminder choice says on a card or in the form: "ตรงเวลานัด", "ก่อน 30 นาที", "ไม่เตือน". */
export function remindChoiceWords(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return 'ไม่เตือน';
  return minutes <= 0 ? 'ตรงเวลานัด' : `ก่อน ${remindBeforeWords(minutes)}`;
}

/** The LINE reminder's day and time (Bangkok) for this appointment, or null when it has none. */
export function appointmentReminderMoment(a: Pick<Appointment, 'date' | 'start' | 'remindBefore'>): { remindAt: string; remindTime: string } | null {
  if (a.remindBefore === null || a.remindBefore === undefined || !validDate(a.date)) return null;
  const from = validTime(a.start) ? a.start : ALL_DAY_REMIND_FROM;
  const [hour, minute] = from.split(':').map(Number);
  const at = new Date(Date.UTC(Number(a.date.slice(0, 4)), Number(a.date.slice(5, 7)) - 1, Number(a.date.slice(8, 10)), hour!, minute! - Math.max(0, a.remindBefore)));
  return { remindAt: at.toISOString().slice(0, 10), remindTime: at.toISOString().slice(11, 16) };
}

/** One appointment as it is saved: trimmed, checked, its reminder moment worked out. Null when it cannot be one. */
export function cleanAppointment(input: Partial<Appointment> & Record<string, unknown>, now = new Date()): Appointment | null {
  const title = text(input.title, APPOINTMENT_TITLE_MAX);
  if (!title || !validDate(input.date)) return null;
  const start = validTime(input.start) ? input.start : null;
  const end = start && validTime(input.end) && input.end > start ? input.end : null;
  const before = typeof input.remindBefore === 'number' && Number.isFinite(input.remindBefore) && input.remindBefore >= 0
    ? Math.min(10_080, Math.round(input.remindBefore)) : null;
  const appointment: Appointment = {
    id: typeof input.id === 'string' && /^apt-[a-z0-9]{4,40}$/.test(input.id) ? input.id : newAppointmentId(),
    title, date: input.date, start, end,
    place: text(input.place, APPOINTMENT_TEXT_MAX) || null,
    note: text(input.note, APPOINTMENT_BRIEF_MAX) || null,
    jobId: typeof input.jobId === 'string' && input.jobId ? input.jobId.slice(0, 80) : null,
    remindBefore: before,
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : now.toISOString(),
    updatedAt: now.toISOString(),
  };
  const repeat = cleanRepeat(input.repeat);
  if (repeat) {
    // The first time is the first of its days on or after the day given.
    const first = nextRepeatDay(repeat, appointment.date);
    if (!first) return null;
    appointment.date = first;
    appointment.repeat = repeat;
  }
  const moment = appointmentReminderMoment(appointment);
  appointment.remindAt = moment?.remindAt ?? null;
  appointment.remindTime = moment?.remindTime ?? null;
  return appointment;
}

/** The saved list from settings, whatever shape an old or hand-edited one has. */
export function appointmentsOf(settings: unknown): Appointment[] {
  const list = (settings as { appointments?: unknown } | null)?.appointments;
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is Appointment => Boolean(item) && typeof item === 'object'
    && typeof (item as Appointment).id === 'string' && typeof (item as Appointment).title === 'string' && validDate((item as Appointment).date));
}

const order = (a: Appointment, b: Appointment) => `${a.date} ${a.start || '00:00'} ${a.id}`.localeCompare(`${b.date} ${b.start || '00:00'} ${b.id}`);

/** The list to save: in order, past ones older than APPOINTMENT_PAST_DAYS dropped, at most APPOINTMENTS_MAX kept. */
export function tidyAppointments(list: readonly Appointment[], today: string): Appointment[] {
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - APPOINTMENT_PAST_DAYS * 86_400_000).toISOString().slice(0, 10);
  // One that repeats stays while it still comes (or came within the same days).
  const last = (item: Appointment) => (item.repeat ? item.repeat.until ?? '9999-12-31' : item.date);
  return [...list].filter(item => last(item) >= cutoff).sort(order).slice(-APPOINTMENTS_MAX);
}

// ---------------------------------------------------------------------------------------------------------------------
// เตือนซ้ำ (owner, 2026-12-15: "ลูกค้ามีสอนพิเศษทุกวันเสาร์อาทิตย์ ... ต้องตั้งให้เขาได้ ตั้งซ้ำ"): one appointment with its weekly
// days. Every time it comes is reminded and counts in the month's reminders like any other (owner: "นับตามโควต้าเลย ได้ห้าครั้ง
// ก็คือจะตัด แล้วก็จะแนะนำการ์ดเติมโปร").

const WEEKDAY_WORDS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'] as const;
/** The weekday names เลขา's tool takes, in Date.getUTCDay order. */
export const REPEAT_DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
/** How far ahead the times of one that repeats are worked out at most. */
const REPEAT_SCAN_DAYS = 400;
const weekdayOf = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();
const plusDays = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** A repeat as it is saved: its days in order without doubles, an end on a real day; null when it has no day. */
export function cleanRepeat(input: unknown): AppointmentRepeat | null {
  if (!input || typeof input !== 'object') return null;
  const raw = (input as { days?: unknown }).days;
  const days = Array.isArray(raw) ? [...new Set(raw.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b) : [];
  if (!days.length) return null;
  const until = (input as { until?: unknown }).until;
  return { days, until: validDate(until) ? until : null };
}

/** The first of the repeat's days on or after `from` (and not after its end), or null. */
function nextRepeatDay(repeat: AppointmentRepeat, from: string): string | null {
  for (let i = 0; i < 7; i += 1) {
    const key = plusDays(from, i);
    if (repeat.until && key > repeat.until) return null;
    if (repeat.days.includes(weekdayOf(key))) return key;
  }
  return null;
}

/** "ทุกวัน", "ทุกวันจันทร์–ศุกร์", "ทุกวันเสาร์ อาทิตย์", "ทุกวันพุธ": the repeat in words (with "ถึง …" when it ends). */
export function repeatWords(repeat: AppointmentRepeat | null | undefined, untilWords?: (day: string) => string): string {
  if (!repeat?.days.length) return 'ไม่ซ้ำ';
  const key = repeat.days.join(',');
  // Saturday and Sunday read as the weekend people say, Saturday first.
  const names = key === '0,1,2,3,4,5,6' ? 'ทุกวัน' : key === '1,2,3,4,5' ? 'ทุกวันจันทร์–ศุกร์'
    : `ทุกวัน${[...repeat.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(day => WEEKDAY_WORDS[day]).join(' ')}`;
  return repeat.until ? `${names} ถึง ${untilWords ? untilWords(repeat.until) : repeat.until}` : names;
}

/** Whether it comes on this day. */
export function occursOn(a: Appointment, day: string): boolean {
  if (!a.repeat) return a.date === day;
  return day >= a.date && (!a.repeat.until || day <= a.repeat.until) && a.repeat.days.includes(weekdayOf(day));
}

/** The days it comes from `from` to `to` (both included). */
export function appointmentDays(a: Appointment, from: string, to: string): string[] {
  if (!a.repeat) return a.date >= from && a.date <= to ? [a.date] : [];
  const out: string[] = [];
  const start = a.date > from ? a.date : from;
  for (let key = start, i = 0; key <= to && i < REPEAT_SCAN_DAYS; key = plusDays(key, 1), i += 1) if (occursOn(a, key)) out.push(key);
  return out;
}

/** One time it comes, as an appointment of its own: that day, its reminder worked out, the id `apt-…@YYYY-MM-DD`. */
export function appointmentTime(a: Appointment, day: string): Appointment {
  const moment = appointmentReminderMoment({ ...a, date: day });
  return { ...a, id: `${a.id}@${day}`, date: day, repeat: null, remindAt: moment?.remindAt ?? null, remindTime: moment?.remindTime ?? null };
}

/** The reminders it sends on `day`: itself when it comes once, or each time whose reminder falls that day (a reminder may be up
 *  to a week before the time). */
export function remindersOnDay(a: Appointment, day: string): Appointment[] {
  if (!a.repeat) return a.remindAt === day && a.remindTime ? [a] : [];
  if (a.remindBefore === null || a.remindBefore === undefined) return [];
  return appointmentDays(a, day, plusDays(day, 8)).map(key => appointmentTime(a, key)).filter(time => time.remindAt === day && time.remindTime);
}

/** The month's reminders (YYYY-MM) of these appointments, each time of one that repeats counted on its own. */
export function remindersInMonth(list: readonly Appointment[], month: string): Appointment[] {
  const from = `${month}-01`;
  const to = plusDays(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 10), -1);
  return list.flatMap(a => {
    if (!a.repeat) return a.remindTime && a.remindAt?.startsWith(month) ? [a] : [];
    if (a.remindBefore === null || a.remindBefore === undefined) return [];
    return appointmentDays(a, plusDays(from, -1), plusDays(to, 8)).map(key => appointmentTime(a, key)).filter(time => time.remindTime && time.remindAt?.startsWith(month));
  });
}

/** The list with one appointment put in (a new one, or the same id replaced). */
export function upsertAppointment(list: readonly Appointment[], appointment: Appointment, today: string): Appointment[] {
  return tidyAppointments([...list.filter(item => item.id !== appointment.id), appointment], today);
}

/** The same appointment on another day, its reminder moved with it. */
export function moveAppointment(appointment: Appointment, date: string, now = new Date()): Appointment {
  return cleanAppointment({ ...appointment, date }, now) ?? appointment;
}

/** "บ่าย 2 โมง – บ่าย 3 โมง", "ทั้งวัน": the time an appointment takes, spoken. */
export function appointmentTimeWords(a: Pick<Appointment, 'start' | 'end'>): string {
  if (!validTime(a.start)) return 'ทั้งวัน';
  return validTime(a.end) ? `${thaiClock(a.start)} – ${thaiClock(a.end)}` : thaiClock(a.start);
}

/** "14:00–15:00", "ทั้งวัน": the short form for the calendar. */
export function appointmentTimeShort(a: Pick<Appointment, 'start' | 'end'>): string {
  if (!validTime(a.start)) return 'ทั้งวัน';
  return validTime(a.end) ? `${a.start}–${a.end}` : a.start;
}

/** The LINE reminder, one spoken sentence (owner, 2026-12-11: no label lines, never the moment it fires): at the start
 *  "ถึงเวลานัด…แล้วนะครับ", before it "อีก 30 นาทีมีนัด…นะครับ", a day or more before it names the day and the start. */
export function appointmentReminderLine(a: Pick<Appointment, 'title' | 'place' | 'start' | 'remindBefore'>): string {
  const what = `${a.title.trim()}${a.place?.trim() ? ` ที่${a.place.trim()}` : ''}`;
  const before = Math.max(0, a.remindBefore ?? 0);
  if (before === 0) return validTime(a.start) ? `ถึงเวลานัด ${what} แล้วนะครับ` : `วันนี้มีนัด ${what} นะครับ`;
  if (before < 1440) return `อีก ${remindBeforeWords(before)} มีนัด ${what} นะครับ`;
  const days = Math.round(before / 1440);
  const day = days === 1 ? 'พรุ่งนี้' : `อีก ${days} วัน`;
  return validTime(a.start) ? `${day}${thaiClock(a.start)} มีนัด ${what} นะครับ` : `${day}มีนัด ${what} นะครับ`;
}

// ---------------------------------------------------------------------------------------------------------------------
// ว่างไหม (owner, 2026-12-12: "ถามว่าวันที่ 29 ว่างไหม ว่างค่ะ ... แต่ว่าวันที่ 30 คุณต้องมีงานที่ต้องส่งนะ"): what is on a day,
// and the work due in the days right after it, from what the person keeps with Krarok (jobs and appointments only).

export interface ScheduleJob {
  id: string; name?: string; client?: string; postDate?: string | null; isPosted?: boolean; sentBefore?: string | null; stageByHand?: boolean;
  payDate?: string | null; paymentStatus?: string; status?: string; received?: number; pending?: number;
  /** Its งานย่อย: each undelivered one with a day is work due that day too (owner, 2026-12-19). */
  parts?: readonly { name: string; date?: string | null; sent?: boolean }[];
}

export interface DaySchedule {
  date: string;
  appointments: { id: string; title: string; time: string; place: string | null }[];
  deliveries: { id: string; name: string; client: string }[];
  paymentsDue: { id: string; name: string; client: string; amount: number }[];
  /** Work still to deliver in the next few days after this one. */
  soonAfter: { id: string; name: string; client: string; date: string; daysAfter: number }[];
  /** Nothing booked and no work due that day. */
  free: boolean;
}

const addDays = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const unpaid = (job: ScheduleJob) => job.paymentStatus !== 'paid' && job.status !== 'paid' && (job.pending === undefined || Number(job.pending) > 0);

/** The day's appointments and work, and the work to deliver in the `lookAhead` days after it. */
export function daySchedule(date: string, jobs: readonly ScheduleJob[], appointments: readonly Appointment[], lookAhead = 3): DaySchedule {
  const day = appointments.filter(item => occursOn(item, date)).sort(order)
    .map(item => ({ id: item.id, title: item.title, time: appointmentTimeShort(item), place: item.place || null }));
  const pieces = jobs.filter(job => job.isPosted !== true && Array.isArray(job.parts))
    .flatMap(job => job.parts!.filter(part => !part.sent && typeof part.date === 'string').map(part => ({ id: job.id, name: `${part.name} (${job.name || 'งาน'})`, client: job.client, postDate: part.date })));
  const toDeliver = [...jobs.filter(job => job.isPosted !== true && typeof job.postDate === 'string' && !oldDelivery(job)), ...pieces];
  const deliveries = toDeliver.filter(job => job.postDate!.slice(0, 10) === date)
    .map(job => ({ id: job.id, name: job.name || 'งาน', client: job.client || '' }));
  const paymentsDue = jobs.filter(job => typeof job.payDate === 'string' && job.payDate.slice(0, 10) === date && unpaid(job))
    .map(job => ({ id: job.id, name: job.name || 'งาน', client: job.client || '', amount: Number(job.pending ?? 0) }));
  const end = addDays(date, Math.max(0, lookAhead));
  const soonAfter = toDeliver.filter(job => job.postDate!.slice(0, 10) > date && job.postDate!.slice(0, 10) <= end)
    .map(job => {
      const at = job.postDate!.slice(0, 10);
      return { id: job.id, name: job.name || 'งาน', client: job.client || '', date: at, daysAfter: Math.round((Date.parse(`${at}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000) };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  return { date, appointments: day, deliveries, paymentsDue, soonAfter, free: !day.length && !deliveries.length };
}
