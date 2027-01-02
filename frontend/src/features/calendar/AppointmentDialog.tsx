import React from 'react';
import { AlignLeft, BellRing, CalendarDays, Clock, MapPin, Repeat, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { APPOINTMENT_BRIEF_MAX, APPOINTMENT_TEXT_MAX, APPOINTMENT_TITLE_MAX, REMIND_BEFORE_CHOICES, cleanAppointment, remindChoiceWords, remindersInMonth, repeatWords, type Appointment } from '../../../../shared/appointments';
import { TIMED_REMINDER_LIMITS, remindersLeft, timedReminderCount } from '../../../../shared/jobReminders';
import type { Job } from '../../../../shared/types';
import type { ReminderAccess } from '../jobs/JobReminderField';
import { useMobileLayout } from '../mobile/useMobileLayout';
import { PeekRow, CenterPeek } from './CenterPeek';
import { tr } from '../../i18n/tr';

// An appointment as a page (owner, 2026-12-12, Notion as the reference: "กดบวกได้เลย ... กดเข้าไปดูเนื้อหางาน ... ดูบรีฟได้
// ข้างใน"): the title, its properties (day, time, place, LINE reminder) and the brief below. On computers it slides in from
// the right over the calendar; on phones it is the bottom sheet. Putting it on the calendar is never limited; only the LINE
// reminder counts (Free 5, Plus 20 a month, with the job reminders) and past the count it is saved without one.

const bangkokNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
const ALL_DAY_REMIND_CHOICES = [0, 1440];
/** The week as Thai calendars show it, Monday first (Date.getUTCDay numbers). */
const WEEK = [{ day: 1, label: 'จ.' }, { day: 2, label: 'อ.' }, { day: 3, label: 'พ.' }, { day: 4, label: 'พฤ.' }, { day: 5, label: 'ศ.' }, { day: 6, label: 'ส.' }, { day: 0, label: 'อา.' }];
const nextDay = (key: string) => new Date(Date.parse(`${key}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const field = (error?: boolean) =>
  `h-10 w-full rounded-[10px] border bg-brand-white px-3 text-sm text-brand-text placeholder:text-brand-muted outline-none transition-colors focus:border-[#E65F2B] dark:bg-neutral-950 ${error ? 'border-[#E95454]' : 'border-brand-border'}`;
const chip = (active: boolean) => `h-8 rounded-full border px-3 text-xs transition-colors ${active
  ? 'border-[#F3B08C] bg-[#FFF1E8] font-semibold text-[#C24A16] dark:border-orange-400/40 dark:bg-orange-500/10 dark:text-orange-300'
  : 'border-brand-border bg-brand-white text-brand-text hover:bg-brand-faint dark:bg-neutral-950'} disabled:cursor-default disabled:opacity-45 disabled:hover:bg-brand-white cursor-pointer`;

interface Props {
  open: boolean;
  /** The appointment to open, or a new one's day. */
  appointment: Appointment | null;
  date: string;
  appointments: Appointment[];
  jobs: Job[];
  /** The plan and the LINE link; absent (a guest, a shared group): no reminder offered. */
  reminderAccess?: ReminderAccess;
  onClose: () => void;
  onSave: (appointment: Appointment, note?: string) => void;
  onDelete: (appointment: Appointment) => void;
  /** A new item may be a job instead: the job form opens with this day as its delivery. */
  onPickJob?: (date: string) => void;
}

export function AppointmentDialog({ open, appointment, date, appointments, jobs, reminderAccess, onClose, onSave, onDelete, onPickJob }: Props) {
  const phone = useMobileLayout();
  const [title, setTitle] = React.useState('');
  const [day, setDay] = React.useState(date);
  const [allDay, setAllDay] = React.useState(false);
  const [start, setStart] = React.useState('');
  const [place, setPlace] = React.useState('');
  const [note, setNote] = React.useState('');
  const [remind, setRemind] = React.useState<number>(0);
  // เตือนซ้ำ (owner, 2026-12-15): the weekdays it comes again; none means once.
  const [repeatDays, setRepeatDays] = React.useState<number[]>([]);
  const [error, setError] = React.useState<{ field: 'title' | 'start' | 'remind'; text: string } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setTitle(appointment?.title ?? '');
    setDay(appointment?.date ?? date);
    setAllDay(appointment ? !appointment.start : false);
    setStart(appointment?.start ?? '');
    setPlace(appointment?.place ?? '');
    setNote(appointment?.note ?? '');
    // Set a time and it is reminded (owner, 2026-12-12: "ถ้าตั้งไปแล้วต้องเตือน ... ไม่จำเป็นต้องมีไม่เตือน"): at the time unless
    // another choice is picked; there is no ไม่เตือน.
    setRemind(appointment?.remindBefore ?? 0);
    setRepeatDays(appointment?.repeat?.days ?? []);
    setError(null);
  }, [open, appointment, date]);

  const repeat = repeatDays.length ? { days: repeatDays, until: appointment?.repeat?.until ?? null } : null;
  const draft = cleanAppointment({ ...(appointment ?? {}), title: title || '-', date: day, start: allDay ? null : start || null, end: null, remindBefore: remind ?? 30, repeat });
  const month = (draft?.remindAt ?? day).slice(0, 7);
  // Each time of one that repeats counts in the month (owner, 2026-12-15: "นับตามโควต้าเลย").
  const used = timedReminderCount([...jobs, ...remindersInMonth(appointments, month)], month, appointment?.id);
  const limit = reminderAccess ? TIMED_REMINDER_LIMITS[reminderAccess.tier] : null, inLine = reminderAccess?.line !== false;
  // The month's reminders are used up, and this appointment does not already hold one of them.
  const holdsOne = Boolean(appointment?.remindAt && appointment.remindTime && appointment.remindAt.slice(0, 7) === month);
  // One that repeats keeps its reminder: past the month's count its times wait for the next month, and LINE suggests the plans.
  const full = limit !== null && used >= limit && !holdsOne && !repeat;
  const repeatTimes = repeat && draft ? remindersInMonth([draft], month).length : 0;
  // An all-day appointment has no start to count back from (owner, 2026-12-12: "มันจะแจ้งเตือนกี่โมง"): it offers 08:00 on the
  // day or 08:00 the day before, nothing in minutes.
  const choices = allDay ? ALL_DAY_REMIND_CHOICES : REMIND_BEFORE_CHOICES;
  const remindNow = full || !reminderAccess ? null : remind;

  const save = () => {
    if (!title.trim()) { setError({ field: 'title', text: tr("ใส่ชื่อนัด") }); return; }
    if (!allDay && !start) { setError({ field: 'start', text: tr("ใส่เวลานัด หรือเลือกทั้งวัน") }); return; }
    let next = cleanAppointment({ ...(appointment ?? {}), title, date: day, start: allDay ? null : start, end: null, place, note, remindBefore: remindNow, repeat });
    if (!next) { setError({ field: 'title', text: tr("ใส่ชื่อนัดและวันที่") }); return; }
    if (next.repeat) {
      // It starts at its next time still to come; the times after a reminder that has gone by are still reminded.
      for (let tries = 0; next && `${next.date} ${next.start || '23:59'}` <= bangkokNow() && tries < 8; tries += 1) next = cleanAppointment({ ...next, date: nextDay(next.date) });
      if (!next) { setError({ field: 'title', text: tr("ใส่ชื่อนัดและวันที่") }); return; }
      onSave(next); return;
    }
    const changed = !appointment || next.remindAt !== appointment.remindAt || next.remindTime !== appointment.remindTime;
    if (next.remindAt && next.remindTime && changed && `${next.remindAt} ${next.remindTime}` <= bangkokNow()) {
      // The appointment's own time is past too (one written down afterwards): kept without a reminder. Otherwise the choice is
      // too early: a closer one still comes.
      const atTime = cleanAppointment({ ...next, remindBefore: 0 });
      if (atTime?.remindAt && atTime.remindTime && `${atTime.remindAt} ${atTime.remindTime}` > bangkokNow()) {
        setError({ field: 'remind', text: tr("เวลาเตือนนี้ผ่านไปแล้ว เลือกเตือนให้ใกล้เวลานัดขึ้น") }); return;
      }
      onSave({ ...next, remindBefore: null, remindAt: null, remindTime: null }, tr("ลงปฏิทินแล้ว ไม่แจ้งเตือนเพราะเวลานัดผ่านไปแล้ว")); return;
    }
    onSave(next, full ? tr("ลงปฏิทินแล้ว ไม่แจ้งเตือนเพราะโควต้าเตือนเดือนนี้ครบ") : undefined);
  };

  const left = limit === null ? null : remindersLeft(limit, used, Boolean(remindNow !== null && !holdsOne));
  const heading = appointment ? tr("นัดหมาย") : tr("เพิ่มนัด");
  const body = (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => { event.preventDefault(); save(); }} data-testid="appointment-dialog">
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5 pt-1">
        {!appointment && onPickJob && !phone && (
          <div className="ios-seg mb-4 flex w-fit items-center" role="group" aria-label={tr("เพิ่มอะไร")}>
            <button type="button" aria-pressed="true" className="ios-seg-item h-8 px-3.5 text-xs">{tr("นัดหมาย")}</button>
            <button type="button" aria-pressed="false" onClick={() => onPickJob(day)} className="ios-seg-item h-8 px-3.5 text-xs">{tr("งาน (วันส่งงาน)")}</button>
          </div>
        )}
        <label htmlFor="apt-title" className="sr-only">{tr("นัดอะไร")}</label>
        <input id="apt-title" autoFocus={!appointment} value={title} maxLength={APPOINTMENT_TITLE_MAX} onChange={e => { setTitle(e.target.value); setError(null); }}
          placeholder={tr("ชื่อนัด เช่น ประชุมลูกค้า ถ่ายรีวิว")} aria-invalid={error?.field === 'title'}
          className={`w-full rounded-[10px] border bg-transparent px-2 py-1.5 -mx-2 text-[24px] font-semibold leading-[1.45] text-brand-text outline-none placeholder:text-brand-muted/60 focus:border-brand-border ${error?.field === 'title' ? 'border-[#E95454]' : 'border-transparent'}`} />

        <div className="mt-3">
          <PeekRow icon={CalendarDays} label={tr("วันที่")} htmlFor="apt-date">
            <input id="apt-date" type="date" required value={day} onChange={e => setDay(e.target.value)} className={`${field()} date-box tabular-nums`} />
          </PeekRow>
          <PeekRow icon={Clock} label={tr("เวลา")}>
            <div className="space-y-2">
              <div className="ios-seg flex w-fit items-center" role="group" aria-label={tr("เวลา")}>
                <button type="button" aria-pressed={!allDay} onClick={() => setAllDay(false)} className="ios-seg-item h-8 px-3 text-xs">{tr("ระบุเวลา")}</button>
                <button type="button" aria-pressed={allDay} onClick={() => { setAllDay(true); setError(null); if (!ALL_DAY_REMIND_CHOICES.includes(remind)) setRemind(0); }} className="ios-seg-item h-8 px-3 text-xs">{tr("ทั้งวัน")}</button>
              </div>
              {!allDay && (
                <input id="apt-start" type="time" step={60} value={start} aria-label={tr("เวลานัด")} onChange={e => { setStart(e.target.value); setError(null); }}
                  aria-invalid={error?.field === 'start'} className={`${field(error?.field === 'start')} date-box max-w-[180px] tabular-nums`} />
              )}
            </div>
          </PeekRow>
          <PeekRow icon={Repeat} label={tr("ซ้ำ")}>
            <div className="space-y-1.5 pt-1">
              <div role="group" aria-label={tr("ซ้ำทุกสัปดาห์")} className="flex flex-wrap gap-1.5">
                {WEEK.map(({ day: weekday, label }) => {
                  const on = repeatDays.includes(weekday);
                  return (
                    <button key={weekday} type="button" aria-pressed={on} data-testid={`repeat-day-${weekday}`}
                      onClick={() => setRepeatDays(days => (on ? days.filter(item => item !== weekday) : [...days, weekday]))}
                      className={`${chip(on)} w-10 px-0`}>{tr(label)}</button>
                  );
                })}
              </div>
              <p className="text-xs leading-5 text-brand-muted">{repeat ? tr(repeatWords(repeat)) : tr("ไม่ซ้ำ เลือกวันถ้านัดนี้มีทุกสัปดาห์")}</p>
            </div>
          </PeekRow>
          <PeekRow icon={MapPin} label={tr("สถานที่")} htmlFor="apt-place">
            <input id="apt-place" value={place} maxLength={APPOINTMENT_TEXT_MAX} onChange={e => setPlace(e.target.value)} placeholder={tr("เช่น ออฟฟิศลูกค้า หรือ Zoom")} className={field()} />
          </PeekRow>
          {reminderAccess && (
            <PeekRow icon={BellRing} label={inLine ? tr("เตือนใน LINE") : tr("แจ้งเตือน")}>
              <div className="space-y-2 pt-1">
                <div role="radiogroup" aria-label={inLine ? tr("เตือนใน LINE") : tr("แจ้งเตือน")} className="flex flex-wrap gap-1.5">
                  {choices.map(choice => (
                    <button key={String(choice)} type="button" role="radio" aria-checked={remindNow === choice} disabled={full}
                      onClick={() => { setRemind(choice); setError(null); }} className={chip(remindNow === choice)}>
                      {allDay && choice === 0 ? tr("08:00 น. วันนัด") : allDay && choice === 1440 ? tr("08:00 น. วันก่อนนัด") : tr(remindChoiceWords(choice))}</button>
                  ))}
                </div>
                {full ? (
                  <p data-testid="reminder-full" className="rounded-[10px] bg-[#FDF6EC] px-3 py-2 text-xs leading-5 text-[#8A5A0B] dark:bg-[#F2B76B]/10 dark:text-[#F2B76B]">
                    {tr("เดือนนี้ตั้งเตือนใน LINE ครบ {0} ครั้งแล้ว (นับรวมงานและนัด) นัดนี้ยังลงปฏิทินได้ตามปกติ แต่จะไม่แจ้งเตือน", limit ?? 0)}</p>
                ) : (
                  <p className="text-xs leading-5 text-brand-muted">
                    {!inLine ? tr("แจ้งเตือนบนเครื่องที่เปิดการแจ้งเตือนไว้") : allDay ? tr("นัดทั้งวันไม่มีเวลาเริ่ม เลขาจะส่งข้อความเตือนตอน 08:00 น.") : tr("เลขาส่งข้อความเตือนก่อนถึงเวลานัด")}
                    {left !== null && !repeat && <> · {tr("เหลือโควต้าเตือน {0} จาก {1} ครั้ง", left, limit ?? 0)}</>}
                    {limit !== null && repeat && <> · {tr("นัดซ้ำนับทุกครั้งที่เตือน เดือนนี้นัดนี้เตือน {0} ครั้ง เหลือโควต้า {1} จาก {2} ครั้ง", repeatTimes, Math.max(0, limit - used), limit)}</>}
                  </p>
                )}
                {inLine && remindNow !== null && !reminderAccess.lineLinked && (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="min-w-0 text-xs text-brand-text">{tr("บัญชีนี้ยังไม่ได้เชื่อม LINE เชื่อมก่อนจึงจะได้รับข้อความเตือน")}</p>
                    {reminderAccess.onConnectLine && <button type="button" onClick={reminderAccess.onConnectLine} className="h-8 shrink-0 text-xs font-semibold text-[#C24A16] hover:underline cursor-pointer dark:text-orange-300">{tr("เชื่อม LINE")}</button>}
                  </div>
                )}
              </div>
            </PeekRow>
          )}
        </div>

        <div className="mt-4 border-t border-brand-border pt-4">
          <label htmlFor="apt-note" className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-brand-text"><AlignLeft className="h-4 w-4 text-brand-muted" aria-hidden="true" />{tr("บรีฟ / รายละเอียด")}</label>
          <textarea id="apt-note" rows={phone ? 4 : 9} value={note} maxLength={APPOINTMENT_BRIEF_MAX} onChange={e => setNote(e.target.value)}
            placeholder={tr("จดบรีฟจากลูกค้า สิ่งที่ต้องเตรียม ลิงก์ หรือเบอร์ติดต่อ")}
            className="w-full resize-y rounded-[10px] border border-brand-border bg-brand-white px-3 py-2.5 text-sm leading-[1.6] text-brand-text outline-none transition-colors placeholder:text-brand-muted focus:border-[#E65F2B] dark:bg-neutral-950" />
          <p className="mt-1 text-right text-[11px] tabular-nums text-brand-muted">{note.length}/{APPOINTMENT_BRIEF_MAX}</p>
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-[#C43A3A] dark:text-rose-300">{error.text}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-brand-border px-6 py-3">
        {appointment && (
          <button type="button" onClick={() => onDelete(appointment)} className={`${uiSecondaryButton} h-10 gap-1.5 px-3 text-[13px] text-[#C43A3A]`}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />{tr("ลบนัด")}</button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onClose} className={`${uiSecondaryButton} h-10 px-4 text-[13px]`}>{tr("ยกเลิก")}</button>
        <button type="submit" className={`${uiPrimaryButton} h-10 px-5 text-[13px]`}>{tr("บันทึกนัด")}</button>
      </div>
    </form>
  );
  if (phone) {
    return (
      <Modal open={open} onClose={onClose} label={heading} width={520}>
        <div className="px-6 pb-1 pt-4 pr-14"><h2 className="text-[13px] font-medium text-brand-muted">{heading}</h2></div>
        {body}
      </Modal>
    );
  }
  return <CenterPeek open={open} onClose={onClose} label={heading}>{body}</CenterPeek>;
}
