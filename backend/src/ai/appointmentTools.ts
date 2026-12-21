// นัดหมายและ "ว่างไหม" for เลขา (owner, 2026-12-12: "ถามว่าวันที่ 29 ว่างไหม ... ว่างค่ะ แต่ว่าวันที่ 30 คุณต้องมีงานที่ต้องส่งนะ",
// "พิมพ์บอกน้องกระรอกให้บันทึกเข้าปฏิทินไว้ให้แล้วก็แจ้งเตือนเรา"). check_schedule reads a day (or a range) from the jobs and the
// appointments kept with Krarok; propose_*_appointment prepares a change to settings.appointments (shared/appointments.ts)
// as an edit_settings card the person confirms, the same no-SQL path as the other settings changes. A LINE reminder on an
// appointment shares the job reminders' monthly count.

import { spokenWeekdayDate } from '../../../shared/spokenWeekday.js';
import { APPOINTMENT_CHANGE_KEY, type AppointmentChange, REPEAT_DAY_NAMES, remindersInMonth, repeatWords, appointmentReminderLine, appointmentsOf, appointmentTimeShort, cleanAppointment, daySchedule, REMIND_BEFORE_CHOICES,
  remindChoiceWords, UNTIMED_START, upsertAppointment, type Appointment } from '../../../shared/appointments.js';
import { REMIND_TIME_PATTERN, remindersLeft, TIMED_REMINDER_LIMITS, timedReminderCount } from '../../../shared/jobReminders.js';
import { bangkokMinutes, clock } from '../../../shared/deliveryTime.js';
import type { ToolContext } from './tools.js';
import type { AppointmentCardInfo, ToolOutcome, ToolSpec } from './types.js';
import { prepareProposal } from './proposals.js';

const obj = (properties: Record<string, unknown>, required: string[] = []): ToolSpec['parameters'] => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const str = (description: string) => ({ type: 'string', description });
const fail = (error: string): ToolOutcome => ({ result: { ok: false, error } });

const FIELDS = {
  title: str('What the appointment is, in the user\'s short words ("ประชุมลูกค้าแบรนด์เอ", "ถ่ายงานรีวิว", "หาหมอฟัน")'),
  date: str('Day YYYY-MM-DD (Bangkok)'),
  start: str('Start HH:MM, 24-hour Bangkok time ("บ่ายสอง" is 14:00, "เที่ยงคืนนี้" is 00:00 of the next day); leave out when the user gave no time: a new one is then set at 10:00 and they can change it on the card'),
  end: str('End HH:MM, if the user said'),
  place: str('Where, if the user said'),
  note: str('The brief or details inside the appointment (what to prepare, the client\'s brief), if the user gave any; up to 2000 characters'),
  remind_before_minutes: { type: 'integer', minimum: -1, maximum: 10080, description: 'LINE reminder this many minutes before the start (0 = at the start, 30, 60, 1440 = a day before). Every new appointment is reminded: leave out for a reminder at its time (08:00 on the day when all day); pass minutes only when the user says how long before ("เตือนก่อน 30 นาที"); -1 only when the user says not to remind' },
  job_id: str('The job it is about, if the user named one (job_id from search_jobs); optional'),
  repeat_days: { type: 'array', items: { type: 'string', enum: [...REPEAT_DAY_NAMES] }, description: 'Only when the user said it comes again every week ("ทุกวันเสาร์อาทิตย์", "ทุกวันจันทร์", "ทุกวัน"): the weekdays it comes. date is then the first time (today or the next of those days). Leave out for once; on an edit, [] stops it repeating.' },
  repeat_until: str('The last day YYYY-MM-DD it repeats, only if the user said (ถึงสิ้นเดือน, ถึงมีนา); optional'),
};

export const APPOINTMENT_READ_TOOLS: ToolSpec[] = [
  { name: 'check_schedule', description: 'Whether the user is free on a day, and what is on it, from what they keep with Krarok: their appointments (นัดหมาย), jobs to deliver that day, client payments due that day, and work still to deliver in the next look_ahead_days days. With end_date, every appointment and delivery in that range (สัปดาห์นี้มีนัดอะไรบ้าง). Use for ว่างไหม, มีนัดไหม, คิวว่าง, รับงานวันไหนได้. Returns appointment_id values for edits. Free means nothing is kept for that day in Krarok only: say "ในตารางที่จดไว้" and never claim more.', parameters: obj({
    date: str('Day YYYY-MM-DD (Bangkok)'),
    end_date: str('Optional last day YYYY-MM-DD for a range (at most 31 days)'),
    look_ahead_days: { type: 'integer', minimum: 0, maximum: 7, description: 'Days after date to check for work due (default 3)' },
  }, ['date']) },
];

export const APPOINTMENT_ACTION_TOOLS: ToolSpec[] = [
  { name: 'propose_add_appointment', description: 'Put something with a day on the user\'s calendar with a LINE reminder (นัดหมาย / ตั้งเตือน): a meeting, shoot, call, client visit, anything personal, and anything dated that is not paid work kept as a job: school or university work to hand in, a live stream, an edit to finish, a talk. Never ask a price or a client for it. Never invent a day: ask for the day if it is missing. No time given: leave start out (10:00 is set and the user can change it on the card). Not for a saved job\'s delivery or payment (those belong to the job). Several in one message: one call for each, none left out. Saved at once; the card shows it with a button to change the time.', parameters: obj(FIELDS, ['title', 'date']) },
  { name: 'propose_edit_appointment', description: 'Prepare changes to one appointment (move the day or time, rename, change the place or the reminder) in one card. Needs appointment_id from check_schedule. Pass only what changes; remind_before_minutes -1 removes the reminder.', parameters: obj({
    appointment_id: str('appointment_id from check_schedule'), ...FIELDS,
    remind_before_minutes: { type: 'integer', minimum: -1, maximum: 10080, description: 'New reminder minutes before the start; -1 removes it' },
  }, ['appointment_id']) },
  { name: 'propose_delete_appointment', description: 'Prepare deleting one appointment. Needs appointment_id from check_schedule. Nothing is deleted until the user confirms.', parameters: obj({ appointment_id: str('appointment_id from check_schedule') }, ['appointment_id']) },
];

const NAMES = new Set([...APPOINTMENT_READ_TOOLS, ...APPOINTMENT_ACTION_TOOLS].map(tool => tool.name));
export const isAppointmentTool = (name: string) => NAMES.has(name);
export const APPOINTMENT_PROPOSAL_TOOLS = new Set(APPOINTMENT_ACTION_TOOLS.map(tool => tool.name));

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** An appointment's title about money the user is owed (รอรับเงิน ฿…, เงินเข้า, ค่าจ้าง…): that is a job's pay date. */
export const MONEY_TO_RECEIVE = /รอรับเงิน|ค้างรับ|รับเงิน(?:ค่า|จาก|งาน)|เงินเข้า|เงิน(?:ค่า)?งานเข้า|ค่าจ้างเข้า|เก็บเงินลูกค้า|ลูกค้า(?:จะ)?(?:โอน|จ่าย)/;
const MONEY_IS_A_JOB = 'เงินที่รอรับเป็นวันรับเงินของงาน ไม่ใช่นัด: งานใหม่ที่มีราคา ใช้ propose_add_job (ราคาเป็น value วันนั้นเป็น pay_date) งานที่บันทึกไว้แล้วที่ผู้ใช้ระบุชื่อ ใช้ propose_edit_job pay_date';
const validDate = (value: unknown): value is string => typeof value === 'string' && DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
/** "อังคาร 29 ธ.ค. 2569". */
export const thaiDay = (key: string) => `${DAYS[new Date(`${key}T00:00:00Z`).getUTCDay()]} ${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(0, 4)) + 543}`;
const todayOf = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const addDays = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The rows of an appointment card: what, when, where, the reminder (and the quota left when the plan counts). */
function appointmentRows(a: Appointment): { label: string; value: string }[] {
  return [
    { label: 'นัด', value: a.title },
    { label: a.repeat ? 'เริ่ม' : 'วัน', value: thaiDay(a.date) },
    ...(a.repeat ? [{ label: 'ซ้ำ', value: repeatWords(a.repeat, thaiDay) }] : []),
    { label: 'เวลา', value: a.start ? `${appointmentTimeShort(a)} น.` : 'ทั้งวัน' },
    ...(a.place ? [{ label: 'สถานที่', value: a.place }] : []),
    ...(a.note ? [{ label: 'โน้ต', value: a.note }] : []),
    { label: 'เตือนใน LINE', value: remindChoiceWords(a.remindBefore) },
  ];
}

const bangkokDayOf = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export async function executeAppointmentTool(name: string, args: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome> {
  const user = context.user;
  const now = context.now ?? new Date();
  const today = todayOf(now);
  const list = appointmentsOf(user.settings);

  if (name === 'check_schedule') {
    if (!validDate(args.date)) return fail('ระบุวันที่เป็น YYYY-MM-DD');
    const jobs = (user.jobs || []) as Parameters<typeof daySchedule>[1];
    if (args.end_date !== undefined && args.end_date !== '') {
      if (!validDate(args.end_date) || args.end_date < args.date) return fail('วันสุดท้ายต้องเป็น YYYY-MM-DD และไม่ก่อนวันเริ่ม');
      const days: ReturnType<typeof daySchedule>[] = [];
      for (let key = args.date; key <= args.end_date && days.length < 31; key = addDays(key, 1)) days.push(daySchedule(key, jobs, list, 0));
      const busy = days.filter(day => !day.free || day.paymentsDue.length);
      return { result: { ok: true, from: args.date, to: days.at(-1)?.date, today,
        days: busy.map(day => ({ date: day.date, day: thaiDay(day.date), appointments: day.appointments.map(({ id, ...rest }) => ({ appointment_id: id, ...rest })),
          deliveries: day.deliveries.map(job => ({ name: job.name, client: job.client })), payments_due: day.paymentsDue.map(job => ({ name: job.name, client: job.client, amount: job.amount })) })),
        free_days: days.filter(day => day.free).map(day => day.date),
        note: 'Only what is kept in Krarok. List the busy days briefly, one line each; no IDs.' } };
    }
    const lookAhead = Number.isInteger(args.look_ahead_days) ? Math.max(0, Math.min(7, Number(args.look_ahead_days))) : 3;
    const day = daySchedule(args.date, jobs, list, lookAhead);
    return { result: { ok: true, date: day.date, day: thaiDay(day.date), today, past: day.date < today, free: day.free,
      appointments: day.appointments.map(({ id, ...rest }) => ({ appointment_id: id, ...rest })),
      deliveries: day.deliveries.map(job => ({ name: job.name, client: job.client })),
      payments_due: day.paymentsDue.map(job => ({ name: job.name, client: job.client, amount: job.amount })),
      work_due_soon_after: day.soonAfter.map(job => ({ name: job.name, client: job.client, date: job.date, day: thaiDay(job.date), days_after: job.daysAfter })),
      note: 'Answer in one or two spoken lines. Free: "ในตารางที่จดไว้ วันที่ … ว่างครับ". If work_due_soon_after has items, add that the work is due on that day, so they can take the new job if it still leaves time. Payments due do not make a day busy; mention them only if useful. Never claim the user is free outside what Krarok keeps.' } };
  }

  // Changes: the card copies the settings with the new list, saved only when the person confirms.
  const settings = (user.settings && typeof user.settings === 'object' ? user.settings : {}) as Record<string, unknown>;
  const old = typeof args.appointment_id === 'string' ? list.find(item => item.id === args.appointment_id) : undefined;
  if (name !== 'propose_add_appointment' && !old) return fail('ไม่พบนัดนี้ในตารางงาน ใช้ check_schedule เพื่อหา appointment_id');
  const save = (next: Appointment[], title: string, changes: { label: string; value: string }[], change: AppointmentChange) =>
    prepareProposal(context, { kind: 'edit_settings', id: 'settings', record: { ...settings, appointments: next, [APPOINTMENT_CHANGE_KEY]: change }, title, changes });

  if (name === 'propose_delete_appointment') {
    return save(list.filter(item => item.id !== old!.id), 'ลบนัด', appointmentRows(old!).filter(row => row.label !== 'เตือนใน LINE'), { op: 'delete', id: old!.id });
  }

  // New or edited: the fields asked for over what was there.
  for (const field of ['start', 'end'] as const) {
    if (typeof args[field] === 'string' && args[field] !== '' && !REMIND_TIME_PATTERN.test(String(args[field]))) return fail('เวลาต้องเป็นรูปแบบ 24 ชั่วโมง HH:MM เช่น 14:00');
  }
  if (args.date !== undefined && !validDate(args.date)) return fail('ระบุวันที่เป็น YYYY-MM-DD');
  // Money still to receive is a job's pay date, not an appointment (owner, 2026-12-21: "ตัดต่อวิดีโอ 700 บาท เข้าวันที่ 23"
  // was put on the calendar as "รอรับเงิน ฿11,800 (ตัดต่อวิดีโอ)", an older job's money, instead of a new job of ฿700).
  if (typeof args.title === 'string' && MONEY_TO_RECEIVE.test(args.title)) return fail(MONEY_IS_A_JOB);
  const remind = args.remind_before_minutes;
  const merged: Record<string, unknown> = { ...(old ?? {}) };
  for (const field of ['title', 'date', 'place', 'note'] as const) if (typeof args[field] === 'string') merged[field] = args[field];
  // A day named by its weekday is counted here, not by the model (owner, 2026-12-13: "กูบอกว่าวันจันทร์ทำไมมันเตือนให้กูวันอังคาร").
  const named = typeof merged.date === 'string' && context.requestText ? spokenWeekdayDate(context.requestText, bangkokDayOf(now)) : null;
  if (named && (!old || typeof args.date === 'string')) merged.date = named;
  for (const field of ['start', 'end'] as const) if (typeof args[field] === 'string') merged[field] = args[field] || null;
  // A new one with a day and no time (owner, 2026-12-12): 10:00, when people are awake and holding their phone; the card's
  // แก้ไขเวลา moves it.
  const timeSetForYou = !old && !(typeof args.start === 'string' && args.start);
  if (timeSetForYou) { merged.start = UNTIMED_START; merged.end = null; }
  if (typeof args.job_id === 'string') merged.jobId = args.job_id || null;
  if (Array.isArray(args.repeat_days)) {
    const days = args.repeat_days.map(name => (REPEAT_DAY_NAMES as readonly string[]).indexOf(String(name))).filter(day => day >= 0);
    merged.repeat = days.length ? { days, until: typeof args.repeat_until === 'string' && args.repeat_until ? args.repeat_until : (old?.repeat?.until ?? null) } : null;
  } else if (typeof args.repeat_until === 'string' && old?.repeat) merged.repeat = { ...old.repeat, until: args.repeat_until || null };
  if (typeof remind === 'number') merged.remindBefore = remind < 0 ? null : remind;
  // A new appointment is always reminded (owner, 2026-12-12: "ถ้าตั้งไปแล้วต้องเตือน ... ขอตั้งเตือนบางทีมันก็ไม่เตือน"): at its
  // time, or 08:00 when all day, unless the user said how long before or said not to.
  const defaulted = !old && typeof remind !== 'number';
  if (defaulted) merged.remindBefore = 0;
  let next = cleanAppointment(merged as Partial<Appointment> & Record<string, unknown>, now);
  if (!next) return fail('ต้องมีชื่อนัดและวันที่');
  // One that repeats starts at its next time still to come (today's has gone by: next week's, or tomorrow's).
  for (let tries = 0; next?.repeat && tries < 8; tries += 1) {
    const at = `${next.date} ${next.start || '23:59'}`;
    if (at > `${today} ${clock(bangkokMinutes(now))}`) break;
    next = cleanAppointment({ ...next, date: new Date(Date.parse(`${next.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) }, now);
  }
  if (!next) return fail('วันที่นัดซ้ำสิ้นสุดไปแล้ว ระบุวันสิ้นสุดใหม่ หรือไม่ต้องระบุ');
  if (next.jobId && !(user.jobs || []).some(job => job.id === next.jobId)) next.jobId = null;
  const changes = appointmentRows(next);

  // A LINE reminder: LINE linked, still to come, and inside the month's count shared with the job reminders.
  const reminderSet = Boolean(next.remindAt && next.remindTime) && (!old || next.remindAt !== old.remindAt || next.remindTime !== old.remindTime);
  // Putting it on the calendar is never limited (owner, 2026-12-12: "เอาลงได้ทั้งฟรีแบบไม่จำกัด ... แค่ว่าจะไม่แจ้งเตือน"): without
  // LINE or past the month's count it is saved without its reminder, and the card says why.
  let reminderDropped: string | null = null;
  const dropReminder = (why: string) => {
    reminderDropped = why;
    next.remindBefore = null; next.remindAt = null; next.remindTime = null;
    const row = changes.find(change => change.label === 'เตือนใน LINE');
    if (row) row.value = `ไม่เตือน (${why})`;
  };
  // One that repeats keeps its reminder when its first one has gone by: the times after it are still reminded.
  if (reminderSet && !next.repeat) {
    const past = next.remindAt! < today || (next.remindAt === today && next.remindTime! <= clock(bangkokMinutes(now)));
    if (past && defaulted) dropReminder(timeSetForYou ? `เลย ${UNTIMED_START} น. ของวันนี้แล้ว` : 'ถึงเวลานัดแล้ว');
    else if (past) {
      return fail('เวลาเตือนของนัดนี้ผ่านไปแล้ว เลือกเตือนให้ใกล้เวลานัดขึ้น หรือไม่ต้องเตือน');
    }
  }
  if (reminderSet && !reminderDropped) {
    const tier = context.reminderTier ? await context.reminderTier() : 'pro';
    const limit = TIMED_REMINDER_LIMITS[tier];
    const month = next.remindAt!.slice(0, 7);
    const used = limit === null ? 0 : timedReminderCount([...(user.jobs || []), ...remindersInMonth(list, month)], month, next.id);
    // Every time one that repeats comes counts; past the month's count those reminders are not sent and LINE suggests the
    // plans (handlers/send-job-reminders.ts), so it keeps its reminder for the months to come.
    const times = next.repeat ? remindersInMonth([next], month).length : 1;
    if (context.channel !== 'line' && !user.notif_settings?.lineUserId) dropReminder('บัญชียังไม่ได้เชื่อม LINE');
    else if (limit !== null && next.repeat) changes.push({ label: 'เหลือโควต้าเตือน', value: `เดือนนี้เตือนได้อีก ${Math.max(0, limit - used)} จาก ${limit} ครั้ง (นัดนี้ ${times} ครั้ง)` });
    else if (limit !== null && used >= limit) dropReminder(`${tier === 'free' ? 'บัญชีฟรี' : 'แพ็กเกจ Plus'}เตือนได้เดือนละ ${limit} ครั้ง เดือนนี้ครบแล้ว`);
    else if (limit !== null) changes.push({ label: 'เหลือโควต้าเตือน', value: `${remindersLeft(limit, used, true)} จาก ${limit} ครั้ง` });
  }
  if (timeSetForYou) {
    const row = changes.find(change => change.label === 'เวลา');
    if (row) row.value = `${UNTIMED_START} น. (ไม่ได้ระบุเวลา ตั้งให้ก่อน)`;
  }
  const outcome = await save(upsertAppointment(list, next, today), old ? 'แก้ไขนัด' : 'เพิ่มนัด 1 นัด', changes, { op: 'upsert', id: next.id });
  // What LINE's reminder card shows once it is saved at once (service.ts, lineAppointmentCard.ts).
  if (outcome.card?.kind === 'confirm') {
    const info: AppointmentCardInfo = { id: next.id, title: next.title, date: next.date, start: next.start ?? null,
      remindAt: next.remindAt ?? null, remindTime: next.remindTime ?? null,
      ...(timeSetForYou ? { timeSetForYou: true } : {}), ...(reminderDropped ? { noReminder: reminderDropped } : {}), ...(old ? { edited: true } : {}),
      ...(next.repeat ? { repeat: repeatWords(next.repeat) } : {}) };
    outcome.card.appointment = info;
  }
  if (timeSetForYou && (outcome.result as { ok?: boolean })?.ok) {
    (outcome.result as Record<string, unknown>).time_set_for_you = `No time was given, so it is set at ${UNTIMED_START}; say so in a few words, and that the card's แก้ไขเวลา changes it.`;
  }
  if (next.remindBefore !== null && next.remindBefore !== undefined && (outcome.result as { ok?: boolean })?.ok) {
    (outcome.result as Record<string, unknown>).reminder_will_say = appointmentReminderLine(next);
  }
  if (reminderDropped && (outcome.result as { ok?: boolean })?.ok) {
    (outcome.result as Record<string, unknown>).reminder_not_set = `Saved on the calendar without a LINE reminder: ${reminderDropped}. Say so in one line; the appointment itself is kept.`;
  }
  return outcome;
}

/** The choices the form offers, for tests and the prompt. */
export const APPOINTMENT_REMIND_CHOICES = REMIND_BEFORE_CHOICES;
