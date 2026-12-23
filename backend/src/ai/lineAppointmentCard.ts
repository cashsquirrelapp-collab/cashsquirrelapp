import type { LineMessage } from '../services/line.js';
import { LINE_CARD_COLORS, lineAppLink } from '../services/lineCards.js';
import { sceneBand } from '../services/lineScenes.js';
import type { UserRow } from '../services/lineAssistant.js';
import { UNTIMED_START } from '../../../shared/appointments.js';
import { thaiDay } from './appointmentTools.js';
import type { AppointmentCardInfo } from './types.js';

// The reminder card (owner, 2026-12-12: "การ์ดกูว่าควรที่จะสร้างขึ้นมาใหม่ ... ถ้ามันไม่ได้อยู่ในโปรเจกต์ของในงานที่เราบันทึก
// ไว้ ทำการ์ดเวลาตั้งเตือนขึ้นมาต่างหาก", and "ถ้ามีการ์ดขึ้นมาเกี่ยวกับพวกเวลา ก็สามารถที่จะเข้าไปแก้ไขเรื่องเวลาได้ เผื่อคนไม่รู้แล้ว
// อยากตั้งเวลาทีหลัง"): something put on the calendar from the LINE chat (school work, a live stream, a talk, a meeting)
// shows as its own card, the time large, with แก้ไขเวลา. That button is LINE's own date-and-time picker: the time picked
// comes back as a postback and is saved by rules, with the same checks as a card (no model, no tokens).

const C = LINE_CARD_COLORS;
const clip = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);

/** The postback of แก้ไขเวลา; the webhook adds the picked moment (line-webhook.ts). */
export const APPOINTMENT_TIME_DATA = /^apt:time:(apt-[a-z0-9]{4,40})$/;
/** The command the webhook turns that postback into. */
export const APPOINTMENT_TIME_COMMAND = /^เปลี่ยนเวลานัดเลขา (apt-[a-z0-9]{4,40}) (\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;
export const appointmentTimeCommand = (id: string, datetime: string) => `เปลี่ยนเวลานัดเลขา ${id} ${datetime.slice(0, 16)}`;
/** แก้ไขเวลา on a job's reminder card: the postback, and the command it becomes. */
export const JOB_REMINDER_TIME_DATA = /^jrem:time:([A-Za-z0-9_-]{1,80})$/;
export const JOB_REMINDER_TIME_COMMAND = /^เปลี่ยนเวลาเตือนงานเลขา ([A-Za-z0-9_-]{1,80}) (\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;

// Design B, the ticket (owner, 2026-12-16, on the espresso capsule: "UI ของการแจ้งเตือนเรื่องของเวลาอันนี้กูไม่ชอบเลย ... มันดูเหมือน
// AI เกิน มันดูไม่พรีเมียม", then picked "B" of three drawn options): a white ticket, the day and time on a brick-red stub at the
// left, what it is at the right, แก้ไขเวลา and the page as plain words, no icon, no pills. Several are one list ticket.
// Nothing else on the ticket of one since 2026-12-23 (owner: "เอาหัวการ์ดด้านบนออก ให้เหลือแค่เวลาด้านซ้าย ชื่อโปรเจกต์งาน ปุ่มแก้ไข และปุ่มเปิดตารางงาน แค่นั้น"):
// no band on top. Everything about time (a reminder before the start, a repeat) stands with the time at the left; the one line
// that may still come under the name is a reminder that could NOT be set, so the card never looks like one that will ring.
const TICKET: Readonly<Record<'stub' | 'stubSoft' | 'ink' | 'muted' | 'line' | 'link' | 'warn', string>> = {
  stub: '#A63F1B', stubSoft: '#F6DCCD', ink: C.text, muted: '#7D7772', line: '#E5E3DF', link: '#A63F1B', warn: '#8A5A0B' };
const SHORT_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const SHORT_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** "อ. 15 ธ.ค." */
export const shortDay = (key: string) => `${SHORT_DAYS[new Date(`${key}T00:00:00Z`).getUTCDay()]} ${Number(key.slice(8, 10))} ${SHORT_MONTHS[Number(key.slice(5, 7)) - 1]}`;

/** What a row of the list says under its name: a reminder before the start, no reminder, a repeat, or a time set for the user. */
function rowNotes(info: AppointmentCardInfo): { text: string; color: string }[] {
  const reminded = Boolean(info.remindAt && info.remindTime);
  const when = reminded && (info.remindAt !== info.date || info.remindTime !== info.start)
    ? `เตือน ${info.remindAt === info.date ? '' : `${shortDay(info.remindAt!)} `}${info.remindTime} น.` : null;
  return [
    info.repeat ? { text: `เตือนซ้ำ ${info.repeat}`, color: TICKET.muted } : null,
    info.noReminder ? { text: `ยังไม่ได้ตั้งเตือน: ${info.noReminder}`, color: TICKET.warn } : null,
    info.timeSetForYou ? { text: `ไม่ได้ระบุเวลา เลยตั้ง ${UNTIMED_START} น. ไว้ก่อน`, color: TICKET.muted } : null,
    when ? { text: when, color: TICKET.muted } : null,
  ].filter((note): note is { text: string; color: string } => Boolean(note));
}

/** On the ticket of one: what stands with the time: when it repeats, and when LINE reminds if that is not the time shown. */
function timeNotes(info: AppointmentCardInfo): string[] {
  const earlier = info.remindAt && info.remindTime && (info.remindAt !== info.date || info.remindTime !== info.start);
  return [
    info.repeat || null,
    // Another day goes on a line of its own, so the narrow stub never breaks a date in two.
    earlier ? (info.remindAt === info.date ? `เตือน ${info.remindTime}` : `เตือน ${shortDay(info.remindAt!).replace(/^\S+ /, '')}\n${info.remindTime}`) : null,
  ].filter((note): note is string => Boolean(note));
}
const notReminded = (info: AppointmentCardInfo) => (info.noReminder
  ? [{ type: 'text', text: `ยังไม่ได้ตั้งเตือน: ${info.noReminder}`, size: 'xxs', color: TICKET.warn, wrap: true }] : []);

/** แก้ไขเวลา: LINE's picker, opening at the reminder's own day and time. */
export function timePicker(info: AppointmentCardInfo, label = 'แก้ไขเวลา') {
  const initial = `${info.jobId ? (info.remindAt || info.date) : info.date}T${(info.jobId ? info.remindTime : info.start) || UNTIMED_START}`;
  return { type: 'datetimepicker', label, data: info.jobId ? `jrem:time:${info.jobId}` : `apt:time:${info.id}`, mode: 'datetime', initial };
}

/** A tap as words: the main one in brick red and bold, the other quiet. */
const wordLink = (label: string, action: Record<string, unknown>, main: boolean, size = 'sm') => ({
  type: 'text', text: label, size, weight: main ? 'bold' : 'regular', color: main ? TICKET.link : TICKET.muted, flex: 0, action });

/** One reminder (an appointment, or a job's reminder) as a ticket: the time, the name, แก้ไขเวลา and เปิดตารางงาน. */
function appointmentBubble(info: AppointmentCardInfo): Record<string, unknown> {
  const open = lineAppLink('/calendar', 'เปิดตารางงาน');
  return {
    type: 'bubble', size: 'kilo',
    body: { type: 'box', layout: 'horizontal', paddingAll: '0px', spacing: 'none', backgroundColor: C.white, contents: [
      // The stub: the day, the time large, then anything else about time.
      { type: 'box', layout: 'vertical', width: '84px', flex: 0, backgroundColor: TICKET.stub, justifyContent: 'center', alignItems: 'center',
        paddingTop: '16px', paddingBottom: '16px', paddingStart: '6px', paddingEnd: '6px', spacing: 'xs', contents: [
          { type: 'text', text: shortDay(info.date), size: 'xxs', color: TICKET.stubSoft, align: 'center', wrap: true },
          { type: 'text', text: info.start || 'ทั้งวัน', size: 'xl', weight: 'bold', color: C.white, align: 'center', wrap: false },
          ...timeNotes(info).map(text => ({ type: 'text', text, size: 'xxs', color: TICKET.stubSoft, align: 'center', wrap: true })),
        ] },
      { type: 'box', layout: 'vertical', flex: 1, justifyContent: 'center', paddingAll: '14px', spacing: 'xs', contents: [
        { type: 'text', text: clip(info.title, 80), size: 'md', weight: 'bold', color: TICKET.ink, wrap: true },
        ...notReminded(info),
        { type: 'box', layout: 'horizontal', spacing: 'lg', margin: 'md', contents: [
          wordLink('แก้ไขเวลา', timePicker(info), true, 'xs'),
          ...(open ? [wordLink(open.label, { type: 'uri', ...open }, false, 'xs')] : []),
          { type: 'filler' },
        ] },
      ] },
    ] },
    styles: { body: { backgroundColor: C.white } },
  };
}

/** What was done, with a calendar page and the squirrel holding its clock (owner, 2026-12-23: every card has a picture; services/lineScenes.ts). */
const ticketBand = (title: string, note: string) => sceneBand(TICKET.stub, { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
  { type: 'text', text: title, size: 'md', weight: 'bold', color: C.white, wrap: true },
  { type: 'text', text: note, size: 'xxs', color: TICKET.stubSoft, wrap: true },
] }, 'calendar');

// Several in one message (owner, 2026-12-15: "ถ้า user สั่งมากกว่า 1 ... ทำเป็นลิสต์การ์ดว่าอะไร ไทม์ไลน์เท่าไหร่ ... จัด
// ระเบียบมากขึ้น ... จะได้ไม่ตกหล่น"): one ticket listing them in time order under each day, each with its own แก้ไขเวลา,
// instead of a row of cards to swipe. This one keeps its band (owner, 2026-12-23, on a picture of it: "หลายรายการเอาแบบนี้").
function appointmentListBubble(saved: AppointmentCardInfo[]): Record<string, unknown> {
  const sorted = [...saved].sort((a, b) => `${a.date} ${a.start || '00:00'}`.localeCompare(`${b.date} ${b.start || '00:00'}`));
  const open = lineAppLink('/calendar', 'เปิดตารางงาน');
  const days = [...new Set(sorted.map(info => info.date))];
  const all = sorted.every(info => info.remindAt && info.remindTime);
  const row = (info: AppointmentCardInfo) => {
    const what = info.jobId && info.about ? `เตือน${info.about} ${info.title}` : info.title;
    return { type: 'box', layout: 'horizontal', spacing: 'md', margin: 'md', alignItems: 'flex-start', contents: [
      { type: 'text', text: info.start || 'ทั้งวัน', size: 'md', weight: 'bold', color: TICKET.stub, flex: 0 },
      { type: 'box', layout: 'vertical', flex: 1, contents: [
        { type: 'text', text: clip(what, 60), size: 'sm', color: TICKET.ink, wrap: true },
        ...rowNotes(info).map(note => ({ type: 'text', text: note.text, size: 'xxs', color: note.color, wrap: true })),
      ] },
      wordLink('แก้ไขเวลา', timePicker(info), true, 'xs'),
    ] };
  };
  return {
    type: 'bubble', size: 'mega',
    // The band along the top: what was done, how many.
    header: ticketBand(`${all ? 'ตั้งเตือนแล้ว' : 'ลงตารางงานแล้ว'} ${sorted.length} รายการ`, 'เรียงตามเวลา'),
    body: { type: 'box', layout: 'vertical', paddingAll: '0px', spacing: 'none', backgroundColor: C.white, contents: [
      { type: 'box', layout: 'vertical', paddingAll: '16px', paddingTop: '4px', contents: [
        ...days.flatMap((day, index) => [
          ...(index ? [{ type: 'separator', color: TICKET.line, margin: 'lg' }] : []),
          { type: 'text', text: shortDay(day), size: 'xs', weight: 'bold', color: TICKET.muted, margin: 'lg' },
          ...sorted.filter(info => info.date === day).map(row),
        ]),
        ...(open ? [{ type: 'separator', color: TICKET.line, margin: 'lg' },
          { type: 'box', layout: 'horizontal', margin: 'md', contents: [wordLink(open.label, { type: 'uri', ...open }, true), { type: 'filler' }] }] : []),
      ] },
    ] },
    styles: { body: { backgroundColor: C.white } },
  };
}

/** Saved appointments: one ticket, or one list ticket in time order when several. */
export function appointmentSetMessage(saved: AppointmentCardInfo[]): LineMessage {
  const list = saved.slice(0, 10);
  const first = list[0]!;
  const alt = list.length === 1
    ? `${first.edited ? 'เปลี่ยนเวลาแล้ว' : first.remindAt && first.remindTime ? 'ตั้งเตือนแล้ว' : 'ลงตารางงานแล้ว'}: ${first.title} ${thaiDay(first.date)}${first.start ? ` ${first.start} น.` : ''}${first.repeat ? ` ${first.repeat}` : ''}`
    : `ตั้งเตือนแล้ว ${list.length} รายการ`;
  return { type: 'flex', altText: alt.slice(0, 400),
    contents: list.length === 1 ? appointmentBubble(first) : appointmentListBubble(list) } as LineMessage;
}

/** Replaceable parts, for tests. */
export interface AppointmentTimeDeps {
  /** Moves the appointment to the picked day and time: the edit card's tool and confirm, as if the person had typed it. */
  move?: (user: UserRow, id: string, date: string, time: string) => Promise<AppointmentCardInfo | { error: string }>;
}

/** แก้ไขเวลา on the reminder card: the picked day and time, saved by rules, then the card again with the new time. */
export async function lineAppointmentTimeCommand(user: UserRow, command: { id: string; date: string; time: string }, deps: AppointmentTimeDeps = {}): Promise<LineMessage> {
  const moved = await (deps.move ?? moveAppointmentTime)(user, command.id, command.date, command.time);
  if ('error' in moved) return { type: 'text', text: moved.error };
  return appointmentSetMessage([{ ...moved, edited: true, timeSetForYou: false }]);
}

/** The edit goes through propose_edit_appointment and its confirm: the reminder's quota, LINE link and past-time checks
 *  are the same as a card's. One that had no reminder gets one back at its new time when the month still allows it. */
async function moveAppointmentTime(user: UserRow, id: string, date: string, time: string): Promise<AppointmentCardInfo | { error: string }> {
  const [{ supabaseAssistantDb }, { proposalBaseVersion }, { executeAppointmentTool }, { confirmProposal }, { appointmentsOf }] = await Promise.all([
    import('./supabaseDb.js'), import('./proposals.js'), import('./appointmentTools.js'), import('./service.js'), import('../../../shared/appointments.js')]);
  const userId = user.user_id;
  const { user: account, versions, absentRecords } = await supabaseAssistantDb.loadAccount(userId);
  if (account.user_id !== userId) return { error: 'ข้อมูลบัญชีไม่ตรงกับผู้ใช้งาน' };
  const old = appointmentsOf(account.settings).find(item => item.id === id);
  if (!old) return { error: 'ไม่พบรายการนี้ในตารางงานแล้วครับ อาจถูกลบไปแล้ว' };
  const now = new Date();
  const today = new Date(now.getTime() + 7 * 3600_000).toISOString();
  if (`${date}T${time}` <= today.slice(0, 16)) return { error: 'เวลานี้ผ่านไปแล้วครับ กดแก้ไขเวลาแล้วเลือกเวลาที่ยังมาไม่ถึงได้เลย' };
  let proposalId: string | null = null;
  const outcome = await executeAppointmentTool('propose_edit_appointment', {
    appointment_id: id, date, start: time, end: '',
    ...(old.remindBefore === null || old.remindBefore === undefined ? { remind_before_minutes: 0 } : {}),
  }, {
    user: account, now, channel: 'line', memory: { remember: async () => undefined },
    reminderTier: supabaseAssistantDb.reminderTier ? () => supabaseAssistantDb.reminderTier!(userId) : undefined,
    proposals: { save: async proposal => { proposalId = proposal.id; await supabaseAssistantDb.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }); } },
  });
  const card = outcome.card?.kind === 'confirm' ? outcome.card : null;
  if (!card?.appointment || !proposalId) return { error: (outcome.result as { error?: string } | null)?.error || 'เปลี่ยนเวลาไม่สำเร็จ ลองกดอีกครั้งนะครับ' };
  await confirmProposal(supabaseAssistantDb, userId, proposalId, { channel: 'line' });
  return card.appointment;
}

/** แก้ไขเวลา on a job's reminder card: the picked day and time through propose_edit_job and its confirm (same checks). */
export async function lineJobReminderTimeCommand(user: UserRow, command: { jobId: string; date: string; time: string }, deps: AppointmentTimeDeps = {}): Promise<LineMessage> {
  const moved = await (deps.move ?? moveJobReminderTime)(user, command.jobId, command.date, command.time);
  if ('error' in moved) return { type: 'text', text: moved.error };
  return appointmentSetMessage([{ ...moved, edited: true }]);
}

async function moveJobReminderTime(user: UserRow, jobId: string, date: string, time: string): Promise<AppointmentCardInfo | { error: string }> {
  const [{ supabaseAssistantDb }, { proposalBaseVersion }, { createToolbox }, { confirmProposal }, { reminderKindOf, reminderKindWords }] = await Promise.all([
    import('./supabaseDb.js'), import('./proposals.js'), import('./tools.js'), import('./service.js'), import('../../../shared/jobReminders.js')]);
  const userId = user.user_id;
  const { user: account, versions, absentRecords } = await supabaseAssistantDb.loadAccount(userId);
  if (account.user_id !== userId) return { error: 'ข้อมูลบัญชีไม่ตรงกับผู้ใช้งาน' };
  const job = (account.jobs || []).find(item => item.id === jobId) as ({ id: string; name?: string; remindKind?: string | null; remindNote?: string | null; isPosted?: boolean; pending?: number } | undefined);
  if (!job) return { error: 'ไม่พบงานนี้แล้วครับ อาจถูกลบไปแล้ว' };
  const now = new Date();
  if (`${date}T${time}` <= new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 16)) return { error: 'เวลานี้ผ่านไปแล้วครับ กดแก้ไขเวลาแล้วเลือกเวลาที่ยังมาไม่ถึงได้เลย' };
  let proposalId: string | null = null;
  const toolbox = createToolbox({
    user: account, now, channel: 'line', memory: { remember: async () => undefined },
    reminderTier: supabaseAssistantDb.reminderTier ? () => supabaseAssistantDb.reminderTier!(userId) : undefined,
    proposals: { save: async proposal => { proposalId = proposal.id; await supabaseAssistantDb.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }); } },
  });
  const outcome = await toolbox({ id: 'jrem', name: 'propose_edit_job', args: { job_id: jobId, remind_date: date, remind_time: time } });
  if (outcome.card?.kind !== 'confirm' || !proposalId) return { error: (outcome.result as { error?: string } | null)?.error || 'เปลี่ยนเวลาไม่สำเร็จ ลองกดอีกครั้งนะครับ' };
  await confirmProposal(supabaseAssistantDb, userId, proposalId, { channel: 'line' });
  return { id: jobId, jobId, title: job.name || 'งาน', date, start: time, remindAt: date, remindTime: time,
    about: reminderKindWords(reminderKindOf(job), job.remindNote ?? null) };
}
