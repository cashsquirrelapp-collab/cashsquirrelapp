import React from 'react';
import { BellRing, CalendarDays, Clock } from 'lucide-react';
import type { PlanTier } from '../../../../shared/plans';
import { REMIND_NOTE_MAX, REMIND_TIME_PATTERN, TIMED_REMINDER_LIMITS, remindersLeft, type ReminderKind } from '../../../../shared/jobReminders';
import { tr } from '../../i18n/tr';
import { LineLogo } from '../../components/ui/LineLogo';

// เตือนใน LINE in the job form (owner, 2026-12-11: "ตั้งเตือนในแอปได้ด้วย แบบในเว็บ แล้วมันก็จะแจ้งเตือนใน LINE สำหรับคนที่
// เชื่อม LINE"): the same reminder เลขา sets in LINE (shared/jobReminders.ts), a day and a time; at that time เลขา sends a
// LINE message (backend handlers/send-job-reminders.ts). Free sets two a month, Plus twenty, Pro no limit; the month is
// the reminder's own. An account without LINE linked can set it, and is shown how to link LINE so it arrives.
// What it is about is chosen too (owner, 2026-12-11: "ตั้งได้ว่าจะเตือนให้ส่งงาน หรือ…"): ส่งงาน, ลูกค้าชำระเงิน, or something
// else in the person's own words; LINE's message and its buttons follow it (shared/jobReminderWords.ts, lineReminders.ts).
// Its own block in the form, not under งานนี้ถึงไหนแล้ว?, with how many are left this month (owner, 2026-12-11: "ทำช่อง
// ตั้งเวลาต่างหาก ... ทำช่องด้วยว่าเหลือโควต้ากี่อัน"); on phones the day and the time each take a full row ("ตัวเลขมันแหว่ง").

export interface ReminderAccess {
  tier: PlanTier;
  /** False where LINE is not the account's (a new account on the free website): the reminder comes as a web notification, with no count. */
  line?: boolean;
  lineLinked: boolean;
  /** Settings › LINE. */
  onConnectLine?: () => void;
  /** Appointment reminders (settings.appointments): they share the month's count with the job reminders (owner, 2026-12-12). */
  others?: ReadonlyArray<{ id: string; remindAt?: string | null; remindTime?: string | null }>;
}

interface Props {
  date: string;
  time: string;
  onDate: (date: string) => void;
  onTime: (time: string) => void;
  /** What the reminder is about, and the words for 'other'. */
  kind: ReminderKind;
  note: string;
  onKind: (kind: ReminderKind) => void;
  onNote: (note: string) => void;
  onClear: () => void;
  access: ReminderAccess;
  /** Timed reminders of the other jobs in the month of `date` (or this month). */
  usedThisMonth: number;
  /** The job's delivery date, offered as a quick pick while the work is in progress. */
  deliveryDate?: string;
  /** Phones: the day and the time one under the other, each the full width. */
  stacked?: boolean;
  error?: string;
  today: string;
  tomorrow: string;
  inputClass: (error?: string) => string;
}

export function reminderLimitText(tier: PlanTier): string | null {
  const limit = TIMED_REMINDER_LIMITS[tier];
  if (limit === null) return null;
  return tier === 'free' ? tr("บัญชีนี้ตั้งเตือนใน LINE ได้เดือนละ {0} ครั้ง", limit) : tr("แพ็กเกจ Plus ตั้งเตือนใน LINE ได้เดือนละ {0} ครั้ง", limit);
}

/** Why the reminder cannot be saved as it is, or null. `now` is a Bangkok "YYYY-MM-DD HH:MM". */
export function reminderError(input: { date: string; time: string; now: string; tier: PlanTier; usedThisMonth: number }): string | null {
  if (!input.date && !input.time) return null;
  if (!input.date) return tr("เลือกวันที่เตือน");
  if (input.time && !REMIND_TIME_PATTERN.test(input.time)) return tr("ใส่เวลาแบบ 24 ชั่วโมง เช่น 14:10");
  if (!input.time) return null;
  if (`${input.date} ${input.time}` <= input.now) return tr("วันและเวลานี้ผ่านไปแล้ว เลือกเวลาที่ยังมาไม่ถึง");
  const limit = TIMED_REMINDER_LIMITS[input.tier];
  if (limit !== null && input.usedThisMonth >= limit) return tr("{0} เดือนนี้ครบแล้ว", reminderLimitText(input.tier) ?? '');
  return null;
}

export default function JobReminderField({ date, time, onDate, onTime, kind, note, onKind, onNote, onClear, access, usedThisMonth, deliveryDate, stacked, error, today, tomorrow, inputClass }: Props) {
  const [open, setOpen] = React.useState(Boolean(date || time));
  React.useEffect(() => { if (date || time) setOpen(true); }, [date, time]);
  const limit = TIMED_REMINDER_LIMITS[access.tier], line = access.line !== false;
  const chips = [
    { label: tr("วันนี้"), date: today },
    { label: tr("พรุ่งนี้"), date: tomorrow },
    ...(deliveryDate && deliveryDate > today && deliveryDate !== tomorrow ? [{ label: tr("วันส่งงาน"), date: deliveryDate }] : []),
  ];
  const kinds: { kind: ReminderKind; label: string }[] = [
    { kind: 'deliver', label: tr("ส่งงาน") },
    { kind: 'payment', label: tr("ลูกค้าชำระเงิน") },
    { kind: 'other', label: tr("เรื่องอื่น") },
  ];
  const chip = (active: boolean) => `h-8 rounded-full border px-3 text-xs transition-colors cursor-pointer ${active
    ? 'border-[#F3B08C] bg-[#FFF1E8] font-semibold text-[#C24A16] dark:border-orange-400/40 dark:bg-orange-500/10 dark:text-orange-300'
    : 'border-brand-border bg-brand-white text-brand-text hover:bg-brand-faint dark:bg-neutral-950'}`;

  const left = limit === null ? null : remindersLeft(limit, usedThisMonth, Boolean(date && REMIND_TIME_PATTERN.test(time)));
  const countsThisReminder = Boolean(date && REMIND_TIME_PATTERN.test(time));
  const used = limit === null ? usedThisMonth : Math.min(limit, usedThisMonth + (countsThisReminder ? 1 : 0));
  const otherMonth = Boolean(date) && date.slice(0, 7) !== today.slice(0, 7);
  const label = 'mb-1 block text-xs text-brand-muted';

  return (
    <section id="job-form-remind" className="space-y-3" aria-labelledby="job-form-remind-title">
      <div className="flex items-start justify-between gap-3">
        {/* Owner, 2026-12-15: "ตรงตั้งเตือนไลน์ในแอปพลิเคชันกูอยากให้ใส่โลโก้ไลน์ด้วย": the LINE logo beside the title. */}
        <div className="flex min-w-0 items-start gap-2.5">
          {line ? <LineLogo size={32} className="mt-0.5" /> : <BellRing className="mt-1 h-6 w-6 shrink-0 text-[#C24A16] dark:text-orange-300" aria-hidden="true" />}
          <div className="min-w-0">
            <h3 id="job-form-remind-title" className="text-[15px] font-semibold text-brand-text">{line ? tr("ตั้งเตือนใน LINE") : tr("ตั้งเตือน")}</h3>
            <p className="mt-0.5 text-xs text-brand-muted">{line ? tr("ถึงเวลาแล้ว เลขาจะส่งข้อความเตือนงานนี้ใน LINE") : tr("ถึงเวลาแล้ว แจ้งเตือนบนเครื่องที่เปิดการแจ้งเตือนไว้")}</p>
          </div>
        </div>
        {line && <div id="job-form-remind-quota" className={`shrink-0 rounded-[10px] border px-3 py-1.5 text-right ${left === 0
          ? 'border-[#F2B8B8] bg-[#FFF1F1] dark:border-rose-400/40 dark:bg-rose-500/10' : 'border-brand-border bg-brand-faint'}`}>
          <p className="whitespace-nowrap text-[11px] leading-4 text-brand-muted">{otherMonth ? tr("ใช้ไปแล้วในเดือนที่เตือน") : tr("ใช้ไปแล้วเดือนนี้")}</p>
          {left === null ? (
            <p className="whitespace-nowrap text-[15px] font-semibold leading-6 text-brand-text">{tr("ไม่จำกัด")}</p>
          ) : (
            <p className={`whitespace-nowrap text-[15px] font-semibold leading-6 tabular-nums ${left === 0 ? 'text-[#C43A3A] dark:text-rose-300' : 'text-brand-text'}`}>
              {tr("{0}/{1} ครั้ง", used, limit ?? 0)}</p>
          )}
        </div>}
      </div>

      {!open ? (
        <button
          type="button"
          onClick={() => { setOpen(true); if (!date) onDate(today); }}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-brand-border bg-brand-white text-[13px] font-medium text-brand-text transition-colors hover:bg-brand-faint cursor-pointer dark:bg-neutral-950"
        >
          <BellRing className="h-4 w-4 text-brand-muted" aria-hidden="true" />
          {tr("ตั้งเตือน")}</button>
      ) : (
        <>
          <div>
            <p id="job-form-remind-kind-label" className={label}>{tr("เตือนเรื่อง")}</p>
            <div id="job-form-remind-kind" role="radiogroup" aria-labelledby="job-form-remind-kind-label" className="flex flex-wrap gap-1.5">
              {kinds.map(item => (
                <button key={item.kind} type="button" role="radio" aria-checked={kind === item.kind} onClick={() => onKind(item.kind)} className={chip(kind === item.kind)}>
                  {item.label}</button>
              ))}
            </div>
            {kind === 'other' && (
              <div className="mt-2">
                <label htmlFor="job-form-remind-note" className="sr-only">{tr("เตือนเรื่องอะไร")}</label>
                <input id="job-form-remind-note" type="text" value={note} maxLength={REMIND_NOTE_MAX} onChange={e => onNote(e.target.value)}
                  placeholder={tr("เช่น โทรหาลูกค้า เตรียมอุปกรณ์")} className={`${inputClass()} block w-full min-w-0`} />
              </div>
            )}
          </div>
          <div className={stacked ? 'space-y-3' : 'grid grid-cols-[minmax(0,1fr)_minmax(0,10rem)] gap-2'}>
            <div className="min-w-0">
              <label htmlFor="job-form-remind-date" className={label}>{tr("วันที่เตือน")}</label>
              <div className="relative min-w-0">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
                <input id="job-form-remind-date" type="date" value={date} min={today} onChange={e => onDate(e.target.value)}
                  aria-invalid={Boolean(error)} className={`${inputClass(error)} date-box block w-full min-w-0 pl-9 tabular-nums`} />
              </div>
              {stacked && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {chips.map(item => (
                    <button key={item.label} type="button" onClick={() => onDate(item.date)} className={chip(date === item.date)}>{item.label}</button>
                  ))}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor="job-form-remind-time" className={label}>{tr("เวลาเตือน")}</label>
              <div className="relative min-w-0">
                <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
                <input id="job-form-remind-time" type="time" step={60} value={time} onChange={e => onTime(e.target.value)}
                  aria-invalid={Boolean(error)} className={`${inputClass(error)} date-box block w-full min-w-0 pl-9 tabular-nums`} />
              </div>
            </div>
          </div>
          {!stacked && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map(item => (
                <button key={item.label} type="button" onClick={() => onDate(item.date)} className={chip(date === item.date)}>{item.label}</button>
              ))}
            </div>
          )}
          {error ? <p className="text-xs text-[#C43A3A] dark:text-rose-300">{error}</p>
            : !time ? <p className="text-xs text-brand-muted">{line ? tr("ใส่เวลาด้วย เลขาจะส่งข้อความตามเวลานั้น") : tr("ใส่เวลาด้วย จะแจ้งเตือนตามเวลานั้น")}</p>
            : null}
          {line && !access.lineLinked && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[10px] bg-brand-faint px-3 py-2">
              <p className="min-w-0 text-xs text-brand-text">{tr("บัญชีนี้ยังไม่ได้เชื่อม LINE เชื่อมก่อนจึงจะได้รับข้อความเตือน")}</p>
              {access.onConnectLine && (
                <button type="button" onClick={access.onConnectLine} className="shrink-0 h-8 text-xs font-semibold text-[#C24A16] hover:underline cursor-pointer dark:text-orange-300">
                  {tr("เชื่อม LINE")}</button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="min-w-0 text-xs text-brand-muted">{reminderLimitText(access.tier) ?? (line ? tr("ตั้งเตือนใน LINE ได้ไม่จำกัด") : tr("ตั้งเตือนได้ไม่จำกัด"))}</p>
            <button type="button" onClick={() => { onClear(); setOpen(false); }} className="shrink-0 h-8 px-1 text-xs text-brand-muted hover:text-brand-text cursor-pointer">
              {tr("ไม่ต้องเตือน")}</button>
          </div>
        </>
      )}
    </section>
  );
}
