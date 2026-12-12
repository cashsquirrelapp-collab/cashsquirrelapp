import React from 'react';
import { BellRing, CalendarDays, Clock, MapPin, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { APPOINTMENT_TEXT_MAX, APPOINTMENT_TITLE_MAX, REMIND_BEFORE_CHOICES, cleanAppointment, remindChoiceWords, type Appointment } from '../../../../shared/appointments';
import { TIMED_REMINDER_LIMITS, remindersLeft, timedReminderCount } from '../../../../shared/jobReminders';
import type { Job } from '../../../../shared/types';
import type { ReminderAccess } from '../jobs/JobReminderField';
import { reminderLimitText } from '../jobs/JobReminderField';
import { tr } from '../../i18n/tr';

// เพิ่มนัด / แก้ไขนัด on the calendar (owner, 2026-12-12: "นัดหมายแล้วก็ประชุมต่างๆ ... แจ้งเตือนเรา"). What, which day, a time or
// all day, where, a note and a LINE reminder before it. A reminder counts with the job reminders (Free 5, Plus 20 a month).

const bangkokNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
const inputClass = (error?: string) =>
  `h-11 w-full rounded-[10px] border bg-brand-white px-3 text-sm text-brand-text placeholder:text-brand-muted outline-none transition-colors focus:border-[#E65F2B] dark:bg-neutral-950 ${error ? 'border-[#E95454]' : 'border-brand-border'}`;
const chip = (active: boolean) => `h-8 rounded-full border px-3 text-xs transition-colors cursor-pointer ${active
  ? 'border-[#F3B08C] bg-[#FFF1E8] font-semibold text-[#C24A16] dark:border-orange-400/40 dark:bg-orange-500/10 dark:text-orange-300'
  : 'border-brand-border bg-brand-white text-brand-text hover:bg-brand-faint dark:bg-neutral-950'}`;
const label = 'mb-1 block text-xs text-brand-muted';

interface Props {
  open: boolean;
  /** The appointment to edit, or a new one's day. */
  appointment: Appointment | null;
  date: string;
  appointments: Appointment[];
  jobs: Job[];
  /** The plan and the LINE link; absent (a guest, a shared group): no reminder offered. */
  reminderAccess?: ReminderAccess;
  onClose: () => void;
  onSave: (appointment: Appointment) => void;
  onDelete: (appointment: Appointment) => void;
}

export function AppointmentDialog({ open, appointment, date, appointments, jobs, reminderAccess, onClose, onSave, onDelete }: Props) {
  const [title, setTitle] = React.useState('');
  const [day, setDay] = React.useState(date);
  const [allDay, setAllDay] = React.useState(false);
  const [start, setStart] = React.useState('');
  const [end, setEnd] = React.useState('');
  const [place, setPlace] = React.useState('');
  const [note, setNote] = React.useState('');
  const [remind, setRemind] = React.useState<number | null>(null);
  const [error, setError] = React.useState<{ field: 'title' | 'start' | 'remind'; text: string } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setTitle(appointment?.title ?? '');
    setDay(appointment?.date ?? date);
    setAllDay(appointment ? !appointment.start : false);
    setStart(appointment?.start ?? '');
    setEnd(appointment?.end ?? '');
    setPlace(appointment?.place ?? '');
    setNote(appointment?.note ?? '');
    setRemind(appointment ? appointment.remindBefore ?? null : null);
    setError(null);
  }, [open, appointment, date]);

  const draft = cleanAppointment({ ...(appointment ?? {}), title: title || '-', date: day, start: allDay ? null : start || null, end: allDay ? null : end || null, remindBefore: remind });
  const month = (draft?.remindAt ?? day).slice(0, 7);
  const used = timedReminderCount([...jobs, ...appointments], month, appointment?.id);
  const limit = reminderAccess ? TIMED_REMINDER_LIMITS[reminderAccess.tier] : null;
  const reminderChanged = !appointment || draft?.remindAt !== appointment.remindAt || draft?.remindTime !== appointment.remindTime;

  const save = () => {
    if (!title.trim()) { setError({ field: 'title', text: tr("ใส่ชื่อนัด") }); return; }
    if (!allDay && !start) { setError({ field: 'start', text: tr("ใส่เวลาเริ่ม หรือเลือกทั้งวัน") }); return; }
    const next = cleanAppointment({ ...(appointment ?? {}), title, date: day, start: allDay ? null : start, end: allDay ? null : end || null, place, note, remindBefore: remind });
    if (!next) { setError({ field: 'title', text: tr("ใส่ชื่อนัดและวันที่") }); return; }
    if (next.remindAt && next.remindTime && reminderChanged) {
      if (`${next.remindAt} ${next.remindTime}` <= bangkokNow()) { setError({ field: 'remind', text: tr("เวลาเตือนผ่านไปแล้ว เลือกเตือนให้ใกล้เวลานัดขึ้น หรือไม่ต้องเตือน") }); return; }
      if (limit !== null && used >= limit) { setError({ field: 'remind', text: tr("{0} (นับรวมเตือนงานและนัด) เดือนนี้ครบแล้ว", reminderLimitText(reminderAccess!.tier) ?? '') }); return; }
    }
    onSave(next);
  };

  const left = limit === null ? null : remindersLeft(limit, used, Boolean(remind !== null && reminderChanged));
  return (
    <Modal open={open} onClose={onClose} label={appointment ? tr("แก้ไขนัด") : tr("เพิ่มนัด")} width={480}>
      <form className="flex min-h-0 flex-col" onSubmit={event => { event.preventDefault(); save(); }} data-testid="appointment-dialog">
        <div className="border-b border-brand-border px-5 pb-3 pt-4 pr-14">
          <h2 className="text-[17px] font-semibold leading-7 text-brand-text">{appointment ? tr("แก้ไขนัด") : tr("เพิ่มนัด")}</h2>
          <p className="text-xs leading-5 text-brand-muted">{tr("นัดประชุม นัดถ่ายงาน หรือธุระส่วนตัว เลขาเตือนใน LINE ให้ได้")}</p>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <label htmlFor="apt-title" className={label}>{tr("นัดอะไร")}</label>
            <input id="apt-title" autoFocus value={title} maxLength={APPOINTMENT_TITLE_MAX} onChange={e => { setTitle(e.target.value); setError(null); }}
              placeholder={tr("เช่น ประชุมลูกค้า ถ่ายรีวิว")} aria-invalid={error?.field === 'title'} className={inputClass(error?.field === 'title' ? 'x' : undefined)} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div className="min-w-0">
              <label htmlFor="apt-date" className={label}>{tr("วันที่")}</label>
              <div className="relative min-w-0">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
                <input id="apt-date" type="date" required value={day} onChange={e => setDay(e.target.value)} className={`${inputClass()} date-box pl-9 tabular-nums`} />
              </div>
            </div>
            <div className="ios-seg flex h-11 items-center" role="group" aria-label={tr("เวลา")}>
              <button type="button" aria-pressed={!allDay} onClick={() => setAllDay(false)} className="ios-seg-item h-9 px-3 text-xs">{tr("ระบุเวลา")}</button>
              <button type="button" aria-pressed={allDay} onClick={() => { setAllDay(true); setError(null); }} className="ios-seg-item h-9 px-3 text-xs">{tr("ทั้งวัน")}</button>
            </div>
          </div>
          {!allDay && (
            <div className="grid grid-cols-2 gap-2">
              {([['apt-start', tr("เริ่ม"), start, setStart], ['apt-end', tr("ถึง (ไม่บังคับ)"), end, setEnd]] as const).map(([id, text, value, set]) => (
                <div key={id} className="min-w-0">
                  <label htmlFor={id} className={label}>{text}</label>
                  <div className="relative min-w-0">
                    <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
                    <input id={id} type="time" step={60} value={value} onChange={e => { set(e.target.value); setError(null); }}
                      aria-invalid={id === 'apt-start' && error?.field === 'start'} className={`${inputClass(id === 'apt-start' && error?.field === 'start' ? 'x' : undefined)} date-box pl-9 tabular-nums`} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div>
            <label htmlFor="apt-place" className={label}>{tr("สถานที่ (ไม่บังคับ)")}</label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
              <input id="apt-place" value={place} maxLength={APPOINTMENT_TEXT_MAX} onChange={e => setPlace(e.target.value)} placeholder={tr("เช่น ออฟฟิศลูกค้า หรือ Zoom")} className={`${inputClass()} pl-9`} />
            </div>
          </div>
          <div>
            <label htmlFor="apt-note" className={label}>{tr("โน้ต (ไม่บังคับ)")}</label>
            <textarea id="apt-note" rows={2} value={note} maxLength={APPOINTMENT_TEXT_MAX} onChange={e => setNote(e.target.value)}
              className="w-full rounded-[10px] border border-brand-border bg-brand-white px-3 py-2 text-sm leading-6 text-brand-text outline-none transition-colors focus:border-[#E65F2B] dark:bg-neutral-950" />
          </div>
          {reminderAccess && (
            <section aria-labelledby="apt-remind-title" className="space-y-2 rounded-[12px] bg-brand-faint px-3.5 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 id="apt-remind-title" className="flex items-center gap-1.5 text-[14px] font-semibold leading-6 text-brand-text"><BellRing className="h-4 w-4 text-brand-muted" aria-hidden="true" />{tr("เตือนใน LINE")}</h3>
                  <p className="text-xs leading-5 text-brand-muted">{allDay ? tr("นัดทั้งวันนับจาก 08:00 น.") : tr("เลขาส่งข้อความเตือนก่อนถึงเวลานัด")}</p>
                </div>
                {left !== null && <p className="shrink-0 whitespace-nowrap text-right text-[11px] leading-4 text-brand-muted">{tr("เหลือโควต้า")}<br /><b className="text-[13px] text-brand-text">{tr("{0} จาก {1} ครั้ง", left, limit ?? 0)}</b></p>}
              </div>
              <div role="radiogroup" aria-labelledby="apt-remind-title" className="flex flex-wrap gap-1.5">
                {[null, ...REMIND_BEFORE_CHOICES].map(choice => (
                  <button key={String(choice)} type="button" role="radio" aria-checked={remind === choice} onClick={() => { setRemind(choice); setError(null); }} className={chip(remind === choice)}>
                    {choice === 0 && allDay ? tr("08:00 น. วันนัด") : tr(remindChoiceWords(choice))}</button>
                ))}
              </div>
              {remind !== null && !reminderAccess.lineLinked && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 text-xs text-brand-text">{tr("บัญชีนี้ยังไม่ได้เชื่อม LINE เชื่อมก่อนจึงจะได้รับข้อความเตือน")}</p>
                  {reminderAccess.onConnectLine && <button type="button" onClick={reminderAccess.onConnectLine} className="h-8 shrink-0 text-xs font-semibold text-[#C24A16] hover:underline cursor-pointer dark:text-orange-300">{tr("เชื่อม LINE")}</button>}
                </div>
              )}
            </section>
          )}
          {error && <p role="alert" className="text-xs text-[#C43A3A] dark:text-rose-300">{error.text}</p>}
        </div>
        <div className="flex items-center gap-2 border-t border-brand-border px-5 py-3">
          {appointment && (
            <button type="button" onClick={() => onDelete(appointment)} className={`${uiSecondaryButton} h-10 gap-1.5 px-3 text-[13px] text-[#C43A3A]`}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />{tr("ลบนัด")}</button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={`${uiSecondaryButton} h-10 px-4 text-[13px]`}>{tr("ยกเลิก")}</button>
          <button type="submit" className={`${uiPrimaryButton} h-10 px-5 text-[13px]`}>{tr("บันทึกนัด")}</button>
        </div>
      </form>
    </Modal>
  );
}
