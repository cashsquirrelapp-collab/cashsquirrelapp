import { backToWork, closedWhole, partsLeft } from '../../../../shared/jobStage';
import { oldDelivery } from '../../../../shared/deliveryDay';
import React from 'react';
import { extrasTotal } from '../../../../shared/jobExtras';
import { payDayOf } from '../../../../shared/payDay';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { CalendarDays, ChevronDown, ChevronRight, CirclePlus, X } from 'lucide-react';
import { Job, JobInstallment, StatusOption } from '../../../../shared/types';
import { calculatePayDate, formatCurrency, safeFormatThaiDate, DEFAULT_JOB_TYPES } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import InstallmentPlanner from './InstallmentPlanner';
import JobTypeManager from './JobTypeManager';
import { KsIcon } from '../mobile/icons';
import { useMobileLayout } from '../mobile/useMobileLayout';
import { WHT_PRESET_RATES, isEWhtJob, isValidWhtRate, whtAmountFor, roundMoney } from '../../../../shared/wht';
import { CREDIT_TERM_PRESETS } from '../../../../shared/creditTerms';
import { reminderKindOf, timedReminderCount, type ReminderKind } from '../../../../shared/jobReminders';
import { appointmentsOf, remindersInMonth } from '../../../../shared/appointments';
import JobReminderField, { reminderError, type ReminderAccess } from './JobReminderField';

import { SheetRowLine } from '../labs/SheetSource';
import { withField, type FieldValue } from '../../../../shared/jobColumns';
import { ColumnRows, type ColumnTools } from '../calendar/JobColumns';
import { cardPictures, photoFor, picturesOf } from '../calendar/cardPicture';
import { AddCover, CoverButton, CoverChoice, FormCover } from '../calendar/JobDress';
import { tr, T } from '../../i18n/tr';
type Payment = 'unpaid' | 'paid' | 'partial' | 'installment';
type FieldKey = 'name' | 'value' | 'postDate' | 'received' | 'installments' | 'type' | 'wht' | 'remind';
// Phones: the tabs behind "รายละเอียดเพิ่มเติม", and the tab each validated field lives in.
type ExtraTab = 'schedule' | 'payment' | 'other';
const EXTRA_TABS: { key: ExtraTab; label: string }[] = [{ key: 'schedule', label: T("สถานะงาน") }, { key: 'payment', label: T("สถานะรับเงิน") }, { key: 'other', label: T("ข้อมูลเพิ่มเติม") }];
const FIELD_TAB: Partial<Record<FieldKey, ExtraTab>> = { postDate: 'schedule', received: 'payment', installments: 'payment', type: 'other', wht: 'other' };

const PAYMENT_OPTIONS: { key: Payment; label: string }[] = [
  { key: 'unpaid', label: T("ยังไม่จ่าย") },
  { key: 'paid', label: T("รับครบแล้ว") },
  { key: 'partial', label: T("รับบางส่วน") },
  { key: 'installment', label: T("แบ่งงวด") },
];
// The app's credit terms (shared/creditTerms.ts), also offered by เลขา's payment question.
const CREDIT_TERMS = CREDIT_TERM_PRESETS;
const CUSTOM_TYPE = '__custom__';

const todayStr = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** "YYYY-MM-DD HH:MM" in Bangkok, for the reminder's time. */
const bangkokNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
/** Calendar days from one YYYY-MM-DD to another. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// WHT on a custom rate can land on satang (1.5% of 1,234 = 18.51); show them instead of rounding.
const formatMoney = (amount: number) => Number.isInteger(amount)
  ? formatCurrency(amount)
  : `฿${amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const behaviorOf = (statusId: string, statuses: StatusOption[]) =>
  statuses.find(s => s.id === statusId)?.behavior
    ?? (statusId === 'done' ? 'done' : statusId === 'partial' || statusId === 'installment' ? 'partial' : 'pending');

const paymentOf = (statusId: string, statuses: StatusOption[]): Payment => {
  if (statusId === 'installment') return 'installment';
  const behavior = behaviorOf(statusId, statuses);
  return behavior === 'done' ? 'paid' : behavior === 'partial' ? 'partial' : 'unpaid';
};

// Saved jobs keep their exact status id (including legacy/custom ones) unless the user picks a
// different payment option; a new choice maps to the built-in status with that behavior.
const statusIdFor = (payment: Payment, statuses: StatusOption[]) => {
  if (payment === 'installment') return 'installment';
  const behavior = payment === 'paid' ? 'done' : payment === 'partial' ? 'partial' : 'pending';
  const builtIn = statuses.find(s => s.id === behavior && s.behavior === behavior);
  return builtIn?.id ?? statuses.find(s => s.behavior === behavior && s.id !== 'installment')?.id ?? behavior;
};

interface JobFormDrawerProps {
  open: boolean;
  job: Job | null;
  statuses: StatusOption[];
  jobTypes: string[];
  setJobTypes: React.Dispatch<React.SetStateAction<string[]>>;
  /** All jobs, for type usage counts in the type manager. */
  jobs: Job[];
  /** Relabels every job of one type (type manager rename). */
  onRenameJobType: (from: string, to: string) => void;
  onClose: () => void;
  /** Opens คิดเงินเพิ่ม of the job, once what was typed here is kept. */
  onExtras?: (id: string) => void;
  /** The columns the person made for their own trade, filled in here too: a phone has no table. */
  columns?: ColumnTools;
  /** Jobs get a picture by themselves (แต่งบอร์ด); false, only one the person chooses. */
  autoPictures?: boolean;
  onAdd: (job: Omit<Job, 'id'> & { id?: string }) => void;
  onEdit: (id: string, updated: Partial<Job>) => void;
  /** เตือนใน LINE (JobReminderField): the plan and the LINE link; absent (a guest, a shared group), not offered. */
  reminderAccess?: ReminderAccess;
  /** A new job opened from a day of the calendar (its + button): that day is the planned delivery. */
  presetPostDate?: string | null;
}

export default function JobFormDrawer({ open, job, statuses, jobTypes, setJobTypes, jobs, onRenameJobType, onClose, onExtras, columns, autoPictures = true, onAdd, onEdit, reminderAccess, presetPostDate }: JobFormDrawerProps) {
  const isEdit = Boolean(job);
  const [name, setName] = React.useState('');
  const [client, setClient] = React.useState('');
  const [value, setValue] = React.useState('');
  const [postDate, setPostDate] = React.useState('');
  const [payment, setPayment] = React.useState<Payment>('unpaid');
  const [originalStatus, setOriginalStatus] = React.useState<string | null>(null);
  const [received, setReceived] = React.useState('');
  const [depositDate, setDepositDate] = React.useState(todayStr());
  const [paidDate, setPaidDate] = React.useState(todayStr());
  const [creditTerm, setCreditTerm] = React.useState(0);
  // "รับเงินวันไหน?" is asked in the payment section (computers and iPads since 2026-10-28, phones since 2026-12-15). A date picked there is
  // kept as is; null means it follows the payment term from the delivery date.
  const [manualDue, setManualDue] = React.useState<string | null>(null);
  // Sent, with no pay day said yet (shared/payDay.ts): kept so until a day or a term is picked here.
  const [dueUnset, setDueUnset] = React.useState(false);
  const [excludeHolidays, setExcludeHolidays] = React.useState(false);
  const [installments, setInstallments] = React.useState<JobInstallment[]>([]);
  const [isPosted, setIsPosted] = React.useState(false);
  // Computers: a planned delivery date set aside while ส่งงานแล้ว is picked (that hides the calendar), restored on กำลังทำ.
  const plannedPostDate = React.useRef('');
  const [startDate, setStartDate] = React.useState(todayStr());
  const [whtRate, setWhtRate] = React.useState(0);
  // "กำหนดเอง": free percentage (up to 2 decimals) typed as text, used instead of the preset.
  const [whtCustom, setWhtCustom] = React.useState<string | null>(null);
  const [typeManagerOpen, setTypeManagerOpen] = React.useState(false);
  const [type, setType] = React.useState('ยังไม่ระบุ');
  const [customType, setCustomType] = React.useState('');
  const [note, setNote] = React.useState('');
  // The picture it wears: the one chosen here, else the one its name suggests, worked out with the id it is going to have so the board shows the same.
  const [cover, setCover] = React.useState<string | null>(null);
  const [dressing, setDressing] = React.useState(false);
  const [newId, setNewId] = React.useState(() => crypto.randomUUID() as string);
  const calledNow = React.useDeferredValue(name);
  const picture = React.useMemo(() => {
    if (!open) return undefined;
    // A saved job keeps the one it has, whatever it is called now; a new one's follows the name as it is typed.
    const wearing = { id: job?.id ?? newId, name: calledNow, type, startDate, cover };
    const photo = job ? picturesOf(jobs.map(item => (item.cover ? { ...item, cover: null } : item))).get(job.id) : photoFor(jobs, wearing);
    return cardPictures([{ ...wearing, photo }], autoPictures).get(wearing.id);
  }, [open, job?.id, newId, calledNow, type, startDate, cover, jobs, autoPictures]);
  // What was typed in the person's own columns, by column: only these are saved over the job.
  const [ownTyped, setOwnTyped] = React.useState<Record<string, FieldValue | null>>({});
  // เตือนใน LINE: written only when changed, so a job saved for something else keeps the reminder it had.
  const [remindDate, setRemindDate] = React.useState('');
  const [remindTime, setRemindTime] = React.useState('');
  // What it is about: '' until chosen, then the work while it is not delivered, then its money (reminderKindOf).
  const [remindKind, setRemindKind] = React.useState<ReminderKind | ''>('');
  const [remindNote, setRemindNote] = React.useState('');
  const savedRemind = React.useRef({ date: '', time: '', kind: '' as ReminderKind | '', note: '' });
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [creditOptionsOpen, setCreditOptionsOpen] = React.useState(false);
  const [errors, setErrors] = React.useState<Partial<Record<FieldKey, string>>>({});
  const mobile = useMobileLayout();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [extraTab, setExtraTab] = React.useState<ExtraTab>('schedule');
  const sheetRef = React.useRef<HTMLFormElement>(null);
  const formScrollRef = React.useRef<HTMLDivElement>(null);
  const moreRef = React.useRef<HTMLDetailsElement>(null);

  // Filled from the job when the form opens, or when a different job is opened, and never again while it is open
  // (owner, 2026-11-24: "แก้แล้วกลับไปเป็นเหมือนเดิม"): the records are fetched again in the background every few seconds
  // (App.tsx live refresh, the sheet's reading), each time with a new statuses list and job object, and this used to put
  // every field back to the saved values while the person was typing.
  const formFor = open ? (job?.id ?? 'new') : null;
  React.useEffect(() => {
    if (formFor === null) return;
    const status = job?.status ?? statusIdFor('unpaid', statuses);
    setName(job?.name ?? '');
    setClient(job?.client ?? '');
    setValue(job ? String(job.value) : '');
    setPostDate(job && oldDelivery(job) ? '' : job?.postDate ?? presetPostDate ?? '');
    setPayment(job ? paymentOf(job.status, statuses) : 'unpaid');
    setOriginalStatus(job ? status : null);
    setReceived(job && job.received ? String(job.received) : '');
    setDepositDate(job?.depositDate || todayStr());
    setPaidDate(job && behaviorOf(job.status, statuses) === 'done' && job.payDate ? job.payDate : todayStr());
    setCreditTerm(job?.creditTerm ?? 0);
    setExcludeHolidays(job?.excludeHolidays ?? false);
    const waitingPay = job && (paymentOf(job.status, statuses) === 'unpaid' || paymentOf(job.status, statuses) === 'partial') ? job.payDate : null;
    setManualDue(waitingPay && waitingPay !== calculatePayDate(job?.postDate, job?.creditTerm ?? 0, job?.excludeHolidays ?? false) ? waitingPay : null);
    setDueUnset(Boolean(job && job.isPosted !== false && behaviorOf(job.status, statuses) !== 'done' && !payDayOf(job)));
    setInstallments(job?.installments ?? []);
    setIsPosted(job ? job.isPosted !== false : false);
    setStartDate(job ? job.startDate ?? '' : todayStr());
    const savedRate = job?.whtRate ?? 0;
    const isPresetRate = WHT_PRESET_RATES.includes(savedRate);
    setWhtRate(isPresetRate ? savedRate : 0);
    setWhtCustom(isPresetRate ? null : String(savedRate));
    setTypeManagerOpen(false);
    setType(job?.type || 'ยังไม่ระบุ');
    setCustomType('');
    setNote(job?.note ?? '');
    setCover(job?.cover ?? null);
    setDressing(false);
    setNewId(crypto.randomUUID());
    setOwnTyped({});
    const savedDate = typeof job?.remindAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(job.remindAt) ? job.remindAt.slice(0, 10) : '';
    const savedTime = savedDate && typeof job?.remindTime === 'string' ? job.remindTime : '';
    const savedKind: ReminderKind | '' = savedTime && job?.remindKind ? reminderKindOf(job) : '';
    const savedNote = savedKind === 'other' && typeof job?.remindNote === 'string' ? job.remindNote : '';
    savedRemind.current = { date: savedDate, time: savedTime, kind: savedKind, note: savedNote };
    setRemindDate(savedDate);
    setRemindTime(savedTime);
    setRemindKind(savedKind);
    setRemindNote(savedNote);
    setErrors({});
    setAdvancedOpen(false);
    setMoreOpen(false);
    setExtraTab('schedule');
    setCreditOptionsOpen(Boolean(job?.excludeHolidays));
  }, [formFor]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !typeManagerOpen) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, typeManagerOpen]);

  // Phones (owner, 2026-11-22: "เวลาเลื่อนขึ้น ... มันจะทำการเลื่อนให้เลยโดยที่เราไม่ต้องไปกด"): pushing the form further up
  // at its end opens สถานะและรายละเอียดเพิ่มเติม by itself and brings it into view; a tap on it still works too.
  React.useEffect(() => {
    const scroller = formScrollRef.current;
    if (!open || !mobile || moreOpen || !scroller) return;
    const atEnd = () => scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 4;
    let startY: number | null = null;
    let done = false;
    const reveal = () => {
      if (done) return;
      done = true;
      setMoreOpen(true);
      window.setTimeout(() => moreRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    };
    const onTouchStart = (event: TouchEvent) => { startY = event.touches[0]?.clientY ?? null; };
    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (startY === null || y === undefined) return;
      if (startY - y > 36 && atEnd()) reveal();
    };
    const onWheel = (event: WheelEvent) => { if (event.deltaY > 12 && atEnd()) reveal(); };
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('wheel', onWheel);
    };
  }, [open, mobile, moreOpen]);

  // Phones: keep the sheet inside what is left of the screen when the keyboard is up.
  React.useEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !mobile || !viewport) return;
    const fit = () => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      sheet.style.setProperty('--ksm-keyboard-lift', `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
      sheet.style.setProperty('--ksm-visible-height', `${viewport.height}px`);
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => { viewport.removeEventListener('resize', fit); viewport.removeEventListener('scroll', fit); };
  }, [open, mobile]);

  const ownFields = Object.entries(ownTyped).reduce((fields, [id, typed]) => withField({ fields }, id, typed), job?.fields ?? {});
  const ownSection = columns && (columns.columns.length > 0 || columns.onChange) ? (
    <div className="job-ownfields" data-testid="job-own-fields">
      {columns.columns.length > 0 && <p>{tr("คอลัมน์ของคุณ")}</p>}
      <ColumnRows tools={columns} phone={mobile} job={{ ...(job ?? {} as Job), id: job?.id ?? 'new', name: name || tr("งานใหม่"), value: Math.max(0, parseFloat(value) || 0), fields: ownFields }}
        apply={patch => { touched.current = true; const next = patch.fields ?? {}; setOwnTyped(now => ({ ...now, ...Object.fromEntries(columns.columns.filter(column => next[column.id] !== ownFields[column.id]).map(column => [column.id, next[column.id] ?? null])) })); }} />
    </div>
  ) : null;
  const gross = Math.max(0, parseFloat(value) || 0);
  // คิดเงินเพิ่ม is typed on the job's page in ตารางงาน; here the value is the whole of it.
  const extra = extrasTotal(job);
  // Where the price is typed is where a person looks for charging more (owner, 2026-12-19: "เอาไปไว้ตรงไหนได้บ้าง"). Its money is kept on the job
  // at once, so what was changed in this form is saved first.
  const touched = React.useRef(false), toExtras = React.useRef(false);
  React.useEffect(() => { touched.current = false; toExtras.current = false; }, [open, job?.id]);
  const openExtras = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!job) return;
    if (!touched.current) { onClose(); onExtras?.(job.id); return; }
    toExtras.current = true;
    event.currentTarget.form?.requestSubmit();
  };
  const touch = { onChangeCapture: () => { touched.current = true; }, onClickCapture: (event: React.MouseEvent) => { if (!(event.target as Element).closest('.job-extras-open')) touched.current ||= Boolean((event.target as Element).closest('button, label, [role="radio"]')); } };
  const extraText = (extra > 0 || (job && onExtras)) ? (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs leading-5 text-brand-muted">
      {extra > 0 && <p>{tr("รวมยอดคิดเพิ่ม {0} ไว้แล้ว", formatCurrency(extra))}</p>}
      {job && onExtras && <button type="button" onClick={openExtras} className="job-extras-open -mx-1 inline-flex min-h-8 items-center gap-1 rounded-lg px-1 text-[13px] font-medium text-[#C24A16] hover:underline pointer-coarse:min-h-11 dark:text-orange-300 cursor-pointer"><CirclePlus className="h-4 w-4" aria-hidden="true" />{tr("คิดเงินเพิ่ม")}</button>}
    </div>
  ) : null;
  const customRate = whtCustom === null ? null : whtCustom.trim() === '' ? NaN : Number(whtCustom);
  const customRateValid = customRate !== null && isValidWhtRate(customRate);
  // The rate that is saved and calculated with; an invalid custom entry counts as 0 until fixed.
  const effectiveWhtRate = whtCustom === null ? whtRate : customRateValid ? (customRate as number) : 0;
  const whtAmount = whtAmountFor(gross, effectiveWhtRate);
  const net = roundMoney(gross - whtAmount);
  const receivedNum = parseFloat(received) || 0;
  const installmentTotal = installments.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const installmentsMatch = installments.length > 0 && installments.every(row => Number(row.amount) > 0) && Math.abs(installmentTotal - net) <= 0.01;
  // The day a job taken up again had gone out on is not shown as the day to send it, and still counts for its credit term.
  const oldDay = job && oldDelivery(job) ? job.postDate!.slice(0, 10) : '';
  const countedFrom = postDate || oldDay;
  const expectedPayDate = countedFrom && !dueUnset ? calculatePayDate(countedFrom, creditTerm, excludeHolidays) : null;
  const shownDue = manualDue ?? expectedPayDate ?? '';
  const customTypes = Array.from(new Set(jobTypes)).filter(t => t && !DEFAULT_JOB_TYPES.includes(t));
  const typeOptions = Array.from(new Set(['ยังไม่ระบุ', ...DEFAULT_JOB_TYPES, ...customTypes, ...(type !== CUSTOM_TYPE ? [type] : [])]));

  const summaryReceived = payment === 'paid' ? net
    : payment === 'partial' ? receivedNum
    : payment === 'installment' ? installments.filter(row => row.status === 'paid').reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
    : 0;
  const showSummary = gross > 0 && (payment === 'partial' || payment === 'installment' || effectiveWhtRate > 0);

  const clearError = (key: FieldKey) => setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev));

  const saveCustomType = () => {
    const trimmed = customType.trim();
    if (!trimmed) return;
    if (!jobTypes.includes(trimmed)) setJobTypes(prev => [...prev, trimmed]);
    setType(trimmed);
    setCustomType('');
    clearError('type');
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const next: Partial<Record<FieldKey, string>> = {};
    if (!name.trim()) next.name = tr("กรุณาระบุชื่องาน");
    const jobValue = Number(value);
    if (!value.trim() || !Number.isFinite(jobValue) || jobValue <= 0) next.value = tr("กรุณาระบุมูลค่างาน");
    else if (jobValue < extra) next.value = tr("มูลค่างานต้องไม่น้อยกว่ายอดคิดเพิ่ม {0}", formatCurrency(extra));
    // Phones ask the delivery date of delivered work; computers show no calendar for ส่งงานแล้ว, so it is today.
    if (isPosted && !postDate && mobile) next.postDate = tr("กรุณาเลือกวันที่ส่งงาน");
    const deliveredOn = countedFrom || (isPosted ? todayStr() : '');
    if (payment === 'partial' && (receivedNum <= 0 || receivedNum > net)) next.received = receivedNum <= 0 ? tr("กรุณาระบุยอดที่รับแล้ว") : tr("ยอดที่รับแล้วต้องไม่เกินยอดรับสุทธิ");
    if (payment === 'installment' && !installmentsMatch) {
      const diff = net - installmentTotal;
      next.installments = installments.length === 0 || installments.some(row => !(Number(row.amount) > 0))
        ? tr("เลือกจำนวนงวด และทุกงวดต้องมียอดมากกว่า 0 บาท")
        : diff > 0 ? tr("ยอดรวมทุกงวดยังขาด {0}", formatCurrency(diff)) : tr("ยอดรวมทุกงวดเกิน {0}", formatCurrency(Math.abs(diff)));
    }
    const finalType = type === CUSTOM_TYPE ? customType.trim() : type;
    if (type === CUSTOM_TYPE && !finalType) next.type = tr("กรุณาระบุชื่อประเภทงาน");
    if (whtCustom !== null && !customRateValid) next.wht = tr("ใส่อัตรา 0–100% ทศนิยมไม่เกิน 2 ตำแหน่ง");
    if (reminderAccess && remindChanged) {
      const problem = reminderError({ date: remindDate, time: remindTime, now: bangkokNow(), tier: reminderAccess.tier, usedThisMonth: remindUsed });
      if (problem) next.remind = problem;
    }
    setErrors(next);
    const firstInvalid = (['name', 'value', 'postDate', 'received', 'installments', 'type', 'wht', 'remind'] as FieldKey[]).find(key => next[key]);
    if (firstInvalid) {
      toExtras.current = false;
      if (firstInvalid === 'wht') setAdvancedOpen(true);
      const tab = FIELD_TAB[firstInvalid];
      if (tab) { setMoreOpen(true); setExtraTab(tab); }
      requestAnimationFrame(() => {
        const el = document.getElementById(`job-form-${firstInvalid}`);
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        (el?.querySelector('input, textarea, select, button') as HTMLElement | null)?.focus?.();
        if (el instanceof HTMLInputElement) el.focus();
      });
      return;
    }
    if (type === CUSTOM_TYPE && !jobTypes.includes(finalType)) setJobTypes(prev => [...prev, finalType]);

    const status = originalStatus && paymentOf(originalStatus, statuses) === payment ? originalStatus : statusIdFor(payment, statuses);
    const behavior = behaviorOf(status, statuses);
    const normalizedInstallments = payment === 'installment'
      ? installments.map((row, index) => ({ ...row, label: row.label.trim() || `งวดที่ ${index + 1}`, amount: Number(row.amount) || 0 }))
      : [];
    const receivedFinal = payment === 'paid' ? net
      : payment === 'partial' ? receivedNum
      : payment === 'installment' ? normalizedInstallments.filter(row => row.status === 'paid').reduce((sum, row) => sum + row.amount, 0)
      : 0;
    const pendingFinal = Math.max(0, net - receivedFinal);
    const nextInstallmentDue = normalizedInstallments.filter(row => row.status !== 'paid' && row.dueDate).map(row => row.dueDate as string).sort()[0];
    // A date picked under "รับเงินวันไหน?" is saved as it is; its term is the days from delivery, so the app's other
    // places that count from the delivery date land on the same day.
    const pickedDue = payment === 'unpaid' || payment === 'partial' ? manualDue : null;
    const savedCreditTerm = pickedDue && deliveredOn ? Math.max(0, daysBetween(deliveredOn, pickedDue)) : creditTerm;
    const savedExcludeHolidays = pickedDue ? false : excludeHolidays;
    const payDate = payment === 'installment'
      ? (nextInstallmentDue || null)
      : payment === 'paid'
      ? paidDate || todayStr()
      : pickedDue || (dueUnset ? null : calculatePayDate(deliveredOn, creditTerm, excludeHolidays));
    const derivedPaymentStatus = behavior === 'done' || (net > 0 && receivedFinal >= net)
      ? 'paid'
      : behavior === 'partial' && receivedFinal > 0 ? 'partial' : 'unpaid';

    const fields = {
      name: name.trim(),
      type: finalType,
      client: client.trim(),
      value: gross,
      received: receivedFinal,
      pending: pendingFinal,
      status,
      creditTerm: savedCreditTerm,
      postDate: deliveredOn,
      startDate,
      isPosted,
      payDate,
      note,
      whtRate: effectiveWhtRate,
      whtAmount,
      excludeHolidays: savedExcludeHolidays,
      installments: normalizedInstallments,
      ...(Object.keys(ownTyped).length ? { fields: ownFields } : {}),
      ...(reminderAccess && remindChanged ? (() => {
        const timed = Boolean(remindDate && remindTime);
        return { remindAt: remindDate || null, remindTime: timed ? remindTime : null, remindKind: timed ? shownKind : null,
          remindNote: timed && shownKind === 'other' ? remindNote.trim() || null : null };
      })() : {}),
    };

    if (job) {
      // Only move paymentStatus when an existing flag would disagree, so untouched jobs don't emit
      // a spurious "paid" change (which fires a LINE notification).
      const paymentStatusPatch = job.paymentStatus && job.paymentStatus !== derivedPaymentStatus ? { paymentStatus: derivedPaymentStatus } : {};
      // A fully-paid edit keeps the recorded deposit so it still counts in the month it arrived.
      const depositPatch = payment === 'partial' && receivedFinal > 0
        ? { depositDate: depositDate || todayStr(), depositAmount: receivedFinal }
        : receivedFinal > 0 ? {} : { depositDate: null, depositAmount: 0 };
      const stagePatch = (job.isPosted !== false) !== isPosted ? { stageByHand: true, ...(isPosted ? closedWhole(job) : deliveredOn === job.postDate ? backToWork(job) : { sentBefore: null, ...(job.sentWhole ? { sentWhole: false } : {}) }) }
        : oldDay && deliveredOn !== oldDay ? { sentBefore: null } : {};
      onEdit(job.id, { ...paymentStatusPatch, ...depositPatch, ...stagePatch, ...fields, ...(cover !== (job.cover ?? null) ? { cover } : {}) });
      if (toExtras.current) onExtras?.(job.id);
    } else {
      onAdd({
        ...fields,
        id: newId,
        ...(cover ? { cover } : {}),
        paymentStatus: derivedPaymentStatus,
        ...(payment === 'partial' && receivedFinal > 0 ? { depositDate: depositDate || todayStr(), depositAmount: receivedFinal } : {}),
      });
    }
    onClose();
  };

  const coverTop = picture ? <FormCover picture={picture}><CoverButton open={dressing} onToggle={() => setDressing(now => !now)} /></FormCover>
    : <div className="jd-bare"><AddCover open={dressing} onToggle={() => setDressing(now => !now)} /></div>;
  const coverChoice = dressing && <CoverChoice picture={picture} chosen={Boolean(cover)} auto={autoPictures} onChoose={setCover} />;

  const labelClass = 'mb-1.5 block text-[13px] font-medium text-brand-text';
  const inputClass = (error?: string) =>
    `h-11 w-full rounded-[10px] border bg-brand-white px-3 text-sm text-brand-text placeholder:text-brand-muted outline-none transition-colors focus:border-[#E65F2B] dark:bg-neutral-950 ${error ? 'border-[#E95454]' : 'border-brand-border'}`;
  const errorText = (key: FieldKey) => errors[key] ? <p className="mt-1 text-xs text-[#C43A3A] dark:text-rose-300">{errors[key]}</p> : null;
  const segment = (active: boolean) =>
    `h-10 rounded-[10px] border px-3 text-[13px] transition-colors cursor-pointer ${active
      ? 'border-[#F3B08C] bg-[#FFF1E8] font-semibold text-[#C24A16] dark:border-orange-400/40 dark:bg-orange-500/10 dark:text-orange-300'
      : 'border-brand-border bg-brand-white text-brand-text hover:bg-brand-faint'}`;
  const dateInput = (id: string, dateValue: string, onChange: (v: string) => void, error?: string) => (
    <div className="relative min-w-0">
      <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
      <input
        id={id}
        type="date"
        value={dateValue}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass(error)} date-box block min-w-0 pl-9`}
      />
    </div>
  );

  // Owner, 2026-10-28 ("ส่งงานวันไหน" read as a payment question): the payment section asks "รับเงินวันไหน?" with a
  // calendar; the payment-term buttons fill it from the delivery date. Phones too since 2026-12-15 (owner: "ทำไมตรง
  // การรับเงินไม่มีปฏิทินรับเงินในมือถือ").
  const dueBlock = (
    <div id="job-form-dueDate" className="space-y-2">
      <label htmlFor="job-form-dueDate-input" className={labelClass}>
        {payment === 'partial' ? tr("รับยอดที่เหลือวันไหน?") : tr("รับเงินวันไหน?")}
        {!isPosted && <>{' '}<span className="font-normal text-brand-muted">{tr("(ไม่บังคับ)")}</span></>}
      </label>
      {dateInput('job-form-dueDate-input', shownDue, (v) => setManualDue(v || null))}
      <p className="pt-1 text-[13px] font-medium text-brand-text">{tr("ระยะเวลารับเงิน (นับจากวันส่งงาน)")}</p>
      <div className="grid grid-cols-5 gap-1.5">
        {CREDIT_TERMS.map(days => (
          <button key={days} type="button" onClick={() => { setCreditTerm(days); setManualDue(null); setDueUnset(false); }} className={segment(manualDue === null && !dueUnset && creditTerm === days)}>
            {days === 0 ? tr("0 วัน") : days}
          </button>
        ))}
      </div>
      <div className="rounded-[10px] bg-[#FFF7F1] px-3 py-2 text-[13px] dark:bg-orange-500/10">
        {shownDue
          ? <span className="text-brand-text">{tr("คาดว่าจะได้รับเงิน")}{' '}<strong className="font-semibold">{safeFormatThaiDate(shownDue)}</strong></span>
          : <span className="text-brand-muted">{isPosted ? tr("ยังไม่กำหนดวันรับเงิน") : tr("ยังไม่รู้ก็เว้นไว้ได้ ค่อยใส่ตอนส่งงาน")}</span>}
      </div>
      {manualDue === null && creditTerm > 0 && (
        <div>
          <button type="button" onClick={() => setCreditOptionsOpen(v => !v)} className="inline-flex items-center gap-1 text-xs text-brand-muted hover:text-brand-text cursor-pointer" aria-expanded={creditOptionsOpen}>
            {creditOptionsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {tr("ตัวเลือกระยะเวลารับเงิน")}</button>
          {creditOptionsOpen && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-[13px] text-brand-text">
              <input type="checkbox" checked={excludeHolidays} onChange={(e) => setExcludeHolidays(e.target.checked)} className="h-4 w-4 accent-[#E65F2B]" />
              {tr("ไม่นับวันเสาร์–อาทิตย์และวันหยุด")}</label>
          )}
        </div>
      )}
    </div>
  );

  // The blocks below are shared by the desktop drawer and the phone sheet: same fields, same state.
  const typeField = (
    <div id="job-form-type">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor="job-form-type-select" className="block text-[13px] font-medium text-brand-text">{tr("ประเภทงาน")}</label>
        <button
          type="button"
          onClick={() => setTypeManagerOpen(true)}
          className="shrink-0 text-xs font-medium text-[#C24A16] hover:underline cursor-pointer dark:text-orange-300"
        >
          {tr("จัดการประเภทงาน")}</button>
      </div>
      <div className="relative">
        <select
          id="job-form-type-select"
          value={type}
          onChange={(e) => { setType(e.target.value); clearError('type'); }}
          className={`${inputClass(errors.type)} appearance-none pr-9 cursor-pointer`}
        >
          {typeOptions.map(option => <option key={option} value={option}>{tr(option)}</option>)}
          <option value={CUSTOM_TYPE}>{tr("+ สร้างประเภทเอง…")}</option>
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
      </div>
      {type === CUSTOM_TYPE && (
        <div className="mt-2 flex gap-2">
          <input
            type="text"
            autoFocus
            value={customType}
            onChange={(e) => { setCustomType(e.target.value); clearError('type'); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveCustomType(); } }}
            placeholder={tr("ชื่อประเภทงาน")}
            className={inputClass(errors.type)}
          />
          <button
            type="button"
            onClick={saveCustomType}
            disabled={!customType.trim()}
            className="h-11 shrink-0 rounded-[10px] border border-brand-border px-4 text-[13px] font-medium text-brand-text hover:bg-brand-faint disabled:opacity-40 cursor-pointer"
          >
            {tr("เพิ่ม")}</button>
        </div>
      )}
      {errorText('type')}
    </div>
  );

  // The delivery date, in the status section: on phones for both choices, on computers only for กำลังทำ.
  const postDateField = (
      <div id="job-form-postDate">
        <label htmlFor="job-form-postDate-input" className={labelClass}>
          {isPosted
            ? <>{mobile ? tr("ส่งงานวันไหน?") : tr("วันส่งงาน")}{' '}<span className="text-[#C43A3A]">*</span></>
            : <>{mobile ? tr("จะส่งงานวันไหน?") : tr("วันที่จะส่งงาน")}{' '}<span className="font-normal text-brand-muted">{tr("(ไม่บังคับ)")}</span></>}
        </label>
        {dateInput('job-form-postDate-input', postDate, (v) => { setPostDate(v); clearError('postDate'); }, errors.postDate)}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {(isPosted
            ? [{ label: tr("วันนี้"), date: todayStr() }, { label: tr("เมื่อวาน"), date: todayStr(-1) }]
            : [{ label: tr("วันนี้"), date: todayStr() }, { label: tr("พรุ่งนี้"), date: todayStr(1) }, { label: tr("อีก 7 วัน"), date: todayStr(7) }]
          ).map(chip => (
            <button
              key={tr(chip.label)}
              type="button"
              onClick={() => { setPostDate(chip.date); clearError('postDate'); }}
              className={`h-8 rounded-full border px-3 text-xs transition-colors cursor-pointer ${postDate === chip.date
                ? 'border-[#F3B08C] bg-[#FFF1E8] font-medium text-[#C24A16] dark:border-orange-400/40 dark:bg-orange-500/10 dark:text-orange-300'
                : 'border-brand-border text-brand-text hover:bg-brand-faint'}`}
            >
              {tr(chip.label)}
            </button>
          ))}
          {!isPosted && postDate && (
            <button type="button" onClick={() => setPostDate('')} className="h-8 px-2 text-xs text-brand-muted hover:text-brand-text cursor-pointer">
              {tr("ยังไม่กำหนด")}</button>
          )}
        </div>
        {errorText('postDate')}
        {!errors.postDate && (
          <p className="mt-1.5 text-xs text-brand-muted">
            {isPosted
              ? tr("ระยะเวลารับเงิน จะเริ่มนับจากวันส่งงาน")
              : postDate ? tr("ถ้าส่งงานจริงคนละวัน ค่อยมาแก้ตอนส่งงานได้") : tr("ยังไม่รู้ก็เว้นไว้ได้ ค่อยใส่ตอนส่งงาน")}
          </p>
        )}
      </div>
  );

  const shownKind: ReminderKind = remindKind || reminderKindOf({ isPosted, pending: payment === 'paid' ? 0 : 1 });
  const remindChanged = remindDate !== savedRemind.current.date || remindTime !== savedRemind.current.time
    || remindKind !== savedRemind.current.kind || (remindKind === 'other' && remindNote.trim() !== savedRemind.current.note);
  const remindMonth = (remindDate || todayStr()).slice(0, 7);
  // Each time of an appointment that repeats counts (owner, 2026-12-15).
  const remindUsed = timedReminderCount([...jobs, ...remindersInMonth(appointmentsOf({ appointments: reminderAccess?.others }), remindMonth)], remindMonth, job?.id);
  const reminderBlock = reminderAccess ? (
    <JobReminderField
      date={remindDate}
      time={remindTime}
      onDate={value => { setRemindDate(value); clearError('remind'); }}
      onTime={value => { setRemindTime(value); clearError('remind'); }}
      kind={shownKind}
      note={remindNote}
      onKind={setRemindKind}
      onNote={setRemindNote}
      onClear={() => { setRemindDate(''); setRemindTime(''); setRemindKind(''); setRemindNote(''); clearError('remind'); }}
      access={reminderAccess}
      usedThisMonth={remindUsed}
      deliveryDate={!isPosted ? postDate : undefined}
      stacked={mobile}
      error={errors.remind}
      today={todayStr()}
      tomorrow={todayStr(1)}
      inputClass={inputClass}
    />
  ) : null;

  const statusSection = (
    <section className="space-y-4" aria-label={tr("สถานะงาน")}>
      <div>
        <h3 className="text-[15px] font-semibold text-brand-text">{tr("งานนี้ถึงไหนแล้ว?")}</h3>
        <p className="mt-0.5 text-xs text-brand-muted">{tr("ใช้คำนวณว่าจะได้รับเงินวันไหน")}</p>
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr("สถานะงาน")}>
        {[
          { posted: false, title: tr("กำลังทำ"), hint: tr("ยังไม่ได้ส่งงาน") },
          { posted: true, title: tr("ส่งงานแล้ว"), hint: tr("ส่งงาน / ให้บริการเสร็จแล้ว") },
        ].map(option => {
          const active = isPosted === option.posted;
          return (
            <button
              key={tr(option.title)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setIsPosted(option.posted);
                clearError('postDate');
                // Delivered work almost always went out today; saves a trip to the date picker.
                if (option.posted && !postDate) setPostDate(oldDay || todayStr());
                // Computers show no calendar for ส่งงานแล้ว (owner, 2026-10-30): a planned date still ahead becomes today,
                // and comes back if กำลังทำ is picked again.
                if (!mobile && option.posted && postDate > todayStr()) { plannedPostDate.current = postDate; setPostDate(todayStr()); }
                if (!mobile && !option.posted && plannedPostDate.current) { setPostDate(plannedPostDate.current); plannedPostDate.current = ''; }
              }}
              className={`rounded-[10px] border px-3 py-2.5 text-left transition-colors cursor-pointer ${active
                ? 'border-[#F3B08C] bg-[#FFF1E8] dark:border-orange-400/40 dark:bg-orange-500/10'
                : 'border-brand-border bg-brand-white hover:bg-brand-faint'}`}
            >
              <span className={`block text-[13px] ${active ? 'font-semibold text-[#C24A16] dark:text-orange-300' : 'font-medium text-brand-text'}`}>{tr(option.title)}</span>
              <span className="mt-0.5 block text-[11px] text-brand-muted">{tr(option.hint)}</span>
            </button>
          );
        })}
      </div>

      {/* Phones: the delivery date for both. Computers (owner, 2026-10-30: "ติ๊กกำลังทำ ปฏิทินย้ายมาไว้ด้านบน ถ้าติ๊กส่งแล้ว
          ไม่ต้องขึ้นปฏิทิน"): right under the choice, and only while the work is still in progress. */}
      {mobile ? postDateField : !isPosted && postDateField}
    </section>
  );

  const paymentSection = (
    <section className="space-y-4" aria-label={tr("การรับเงิน")}>
      <div>
        <h3 className="text-[15px] font-semibold text-brand-text">{tr("การรับเงิน")}</h3>
        <p className="mt-0.5 text-xs text-brand-muted">{tr("ตอนนี้ลูกค้าจ่ายถึงไหนแล้ว?")}</p>
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={tr("สถานะการรับเงิน")}>
        {PAYMENT_OPTIONS.map(option => (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={payment === option.key}
            onClick={() => {
              setPayment(option.key); clearError('received'); clearError('installments');
              // Paid in full finishes the job (owner, 2026-12-01), unless งานย่อย are still to send; สถานะงาน above can be set back to กำลังทำ.
              if (option.key === 'paid' && payment !== 'paid' && !isPosted && !(job && partsLeft(job))) { setIsPosted(true); if (!postDate) setPostDate(todayStr()); clearError('postDate'); }
            }}
            className={segment(payment === option.key)}
          >
            {tr(option.label)}
          </button>
        ))}
      </div>

      {payment === 'unpaid' && dueBlock}

      {payment === 'paid' && (
        <div className="space-y-3">
          <div>
            <label htmlFor="job-form-paidDate" className={labelClass}>{tr("วันที่รับเงิน")}</label>
            {dateInput('job-form-paidDate', paidDate, setPaidDate)}
          </div>
          {gross > 0 && (
            <p className="text-[13px] text-brand-muted">{tr("ยอดรับสุทธิ")}{' '}<span className="font-mono font-semibold text-brand-text">{formatCurrency(net)}</span></p>
          )}
        </div>
      )}

      {payment === 'partial' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div id="job-form-received">
              <label htmlFor="job-form-received-input" className={labelClass}>{tr("รับแล้ว")}</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-brand-muted">{tr("฿")}</span>
                <NumberInput
                  id="job-form-received-input"
                  value={received}
                  onChange={(raw) => { setReceived(raw); clearError('received'); }}
                  placeholder="0"
                  className={`${inputClass(errors.received)} pl-7 font-mono`}
                  aria-invalid={Boolean(errors.received)}
                />
              </div>
              {errorText('received')}
            </div>
            <div>
              <label htmlFor="job-form-depositDate" className={labelClass}>{tr("วันที่รับ")}</label>
              {dateInput('job-form-depositDate', depositDate, setDepositDate)}
            </div>
          </div>
          {dueBlock}
        </div>
      )}

      {payment === 'installment' && (
        <div id="job-form-installments" className="space-y-2">
          <InstallmentPlanner
            installments={installments}
            onChange={(rows) => { setInstallments(rows); clearError('installments'); }}
            targetAmount={net}
          />
          {errorText('installments')}
        </div>
      )}

      {effectiveWhtRate > 0 && gross > 0 && (
        <p className="text-xs text-brand-muted">{tr("หัก ณ ที่จ่าย {0}% ({1}) · รับสุทธิ {2}", effectiveWhtRate, formatMoney(whtAmount), formatMoney(net))}</p>
      )}
    </section>
  );

  const startDateField = (
    <div>
      <label htmlFor="job-form-startDate" className={labelClass}>{tr("วันที่เริ่มงาน")}</label>
      {dateInput('job-form-startDate', startDate, setStartDate)}
    </div>
  );

  const advancedFields = (
    <div className={mobile ? 'space-y-5' : 'mt-4 space-y-5'}>
      <div id="job-form-wht">
        <p className={labelClass}>{tr("หัก ณ ที่จ่าย")}</p>
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={tr("อัตราหัก ณ ที่จ่าย")}>
          {WHT_PRESET_RATES.map(rate => {
            const active = whtCustom === null && whtRate === rate;
            return (
              <button key={rate} type="button" role="radio" aria-checked={active} onClick={() => { setWhtRate(rate); setWhtCustom(null); clearError('wht'); }} className={`${segment(active)} px-1`}>
                {rate}%
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={whtCustom !== null}
            onClick={() => { if (whtCustom === null) setWhtCustom(''); }}
            className={`${segment(whtCustom !== null)} px-1`}
          >
            {tr("กำหนดเอง")}</button>
        </div>
        {whtCustom !== null && (
          <div className="mt-2">
            <label htmlFor="job-form-wht-input" className="mb-1 block text-xs text-brand-muted">{tr("อัตราหัก ณ ที่จ่าย (%)")}</label>
            <div className="relative">
              <input
                id="job-form-wht-input"
                type="text"
                inputMode="decimal"
                autoFocus
                value={whtCustom}
                onChange={(e) => {
                  // Digits and one dot, at most 2 decimals.
                  const raw = e.target.value.replace(/[^\d.]/g, '');
                  if (/^\d{0,3}(\.\d{0,2})?$/.test(raw)) { setWhtCustom(raw); clearError('wht'); }
                }}
                placeholder={tr("เช่น 1.5")}
                aria-invalid={Boolean(errors.wht)}
                className={`${inputClass(errors.wht)} pr-9 font-mono`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-brand-muted">%</span>
            </div>
            {errors.wht
              ? errorText('wht')
              : whtCustom.trim() !== '' && !customRateValid && <p className="mt-1 text-xs text-[#C43A3A] dark:text-rose-300">{tr("ใส่ได้ 0–100% ทศนิยมไม่เกิน 2 ตำแหน่ง")}</p>}
          </div>
        )}
        {effectiveWhtRate > 0 && gross > 0 && (
          <dl className="mt-2 space-y-1 rounded-[10px] bg-brand-faint px-3 py-2.5 text-[13px]">
            <div className="flex justify-between"><dt className="text-brand-muted">{tr("มูลค่างาน (ก่อนหัก)")}</dt><dd className="font-mono">{formatMoney(gross)}</dd></div>
            <div className="flex justify-between"><dt className="text-brand-muted">{tr("หัก ณ ที่จ่าย {0}%", effectiveWhtRate)}</dt><dd className="font-mono">-{formatMoney(whtAmount)}</dd></div>
            <div className="flex justify-between border-t border-brand-border pt-1 font-semibold"><dt>{tr("รับสุทธิ")}</dt><dd className="font-mono">{formatMoney(net)}</dd></div>
          </dl>
        )}
        {effectiveWhtRate > 0 && (
          <p className="mt-1.5 text-xs text-brand-muted" data-testid="wht-certificate-hint">
            {isEWhtJob({ whtRate: effectiveWhtRate })
              ? tr("1% คือการหักผ่าน e-Withholding Tax ไม่ต้องรอใบ 50 ทวิ ตรวจหลักฐานได้ในระบบกรมสรรพากร")
              : tr("ขอใบ 50 ทวิจากผู้จ่ายเงิน เพื่อใช้เครดิตหรือขอคืนภาษีตอนยื่นแบบ")}
          </p>
        )}
      </div>

      {!mobile && startDateField}

      <div>
        <label htmlFor="job-form-note" className={labelClass}>{tr("หมายเหตุภายใน")}</label>
        <textarea
          id="job-form-note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr("รายละเอียดเพิ่มเติม ลิงก์ หรือเงื่อนไขของงาน...")}
          aria-describedby="job-form-note-help"
          className="w-full rounded-[10px] border border-brand-border bg-brand-white px-3 py-2.5 text-sm text-brand-text placeholder:text-brand-muted outline-none focus:border-[#E65F2B] dark:bg-neutral-950"
        />
        <p id="job-form-note-help" className="mt-1 text-xs text-brand-muted">{tr("แสดงเฉพาะในรายละเอียดงาน ไม่ถูกนำไปใส่ในเอกสารลูกค้า")}</p>
      </div>
    </div>
  );

  // Phones: the design's bottom sheet. Name, value and client first; everything else behind one disclosure.
  const mobileSheet = mobile ? (
    <motion.form
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="job-form-title"
      {...touch} onSubmit={submit}
      noValidate
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 22 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="ksm ksm-sheet ksm-jobsheet"
    >
      {/* On the picture, which goes up with the form as far as a strip these stand on. */}
      <div className="ksm-sheet-grip" aria-hidden="true" />
      <button type="button" className="ksm-sheet-close" onClick={onClose} aria-label={tr("ปิด")}><KsIcon name="close" /></button>
      <div className="ksm-jobform-scroll" ref={formScrollRef}>
        {coverTop}
        {coverChoice}
        <h2 id="job-form-title">{isEdit ? tr("แก้ไขงาน") : tr("เพิ่มงาน")}</h2>
        <p className="ksm-jobform-intro">{isEdit ? tr("ปรับข้อมูลงานนี้ แล้วกดบันทึก") : tr("กรอกชื่องานและมูลค่า ก็เริ่มได้เลย")}</p>
        {isEdit && job && <SheetRowLine job={job} mobile />}
        <div className="ksm-field">
          <label htmlFor="job-form-name"><span>{tr("ชื่องาน")}{' '}<span className="ksm-required">*</span></span></label>
          <input
            id="job-form-name"
            type="text"
            value={name}
            onChange={(e) => { setName(e.target.value); clearError('name'); }}
            placeholder={tr("เช่น ตัดต่อคลิปเปิดตัวสินค้า")}
            enterKeyHint="next"
            aria-invalid={Boolean(errors.name)}
            className={errors.name ? 'is-invalid' : undefined}
          />
          {errorText('name')}
        </div>
        <div className="ksm-field" id="job-form-value">
          <label htmlFor="job-form-value-input"><span>{tr("มูลค่างาน")}{' '}<span className="ksm-required">*</span></span><small>{tr("ก่อนหัก ณ ที่จ่าย")}</small></label>
          <div className={`ksm-amount${errors.value ? ' is-invalid' : ''}`}>
            <span aria-hidden="true">{tr("฿")}</span>
            <NumberInput
              id="job-form-value-input"
              value={value}
              onChange={(raw) => { setValue(raw); clearError('value'); }}
              maxDecimals={2}
              allowNegative={false}
              placeholder="0.00"
              enterKeyHint="next"
              autoComplete="off"
              aria-invalid={Boolean(errors.value)}
            />
          </div>
          {errorText('value')}{extraText}
        </div>
        <div className="ksm-field">
          <label htmlFor="job-form-client"><span>{tr("ลูกค้า")}</span><small>{tr("ไม่บังคับ")}</small></label>
          <input id="job-form-client" type="text" value={client} onChange={(e) => setClient(e.target.value)} placeholder={tr("ชื่อผู้ว่าจ้างหรือแบรนด์")} enterKeyHint="done" />
        </div>
        <details ref={moreRef} className="ksm-jobmore" open={moreOpen} onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>
            <span><b>{tr("สถานะและรายละเอียดเพิ่มเติม")}</b><small>{tr("สถานะงาน:")}{' '}{isPosted ? tr("ส่งงานแล้ว") : tr("กำลังทำ")}{' '}{tr("· การรับเงิน:")}{' '}{tr(PAYMENT_OPTIONS.find(option => option.key === payment)?.label ?? '')}</small></span>
            <KsIcon name="down" size={17} />
          </summary>
          <div className="ksm-jobmore-body">
            <p className="ksm-segments-label">{tr("เลือกหมวดที่ต้องการกรอก")}</p>
            <div className="ksm-segments" role="tablist" aria-label={tr("หมวดรายละเอียดของงาน")}>
              {EXTRA_TABS.map(tab => (
                <button key={tab.key} type="button" role="tab" id={`job-tab-${tab.key}`} aria-controls={`job-panel-${tab.key}`} aria-selected={extraTab === tab.key} tabIndex={extraTab === tab.key ? 0 : -1} onClick={() => setExtraTab(tab.key)}>
                  {tr(tab.label)}
                </button>
              ))}
            </div>
            <div className="ksm-jobpanel" role="tabpanel" id={`job-panel-${extraTab}`} aria-labelledby={`job-tab-${extraTab}`}>
              {extraTab === 'schedule' && <>{statusSection}{startDateField}</>}
              {extraTab === 'payment' && paymentSection}
              {extraTab === 'other' && <>{typeField}{advancedFields}</>}
            </div>
          </div>
        </details>
        {/* ตั้งเตือนใน LINE: its own block, out of the tabs (owner, 2026-12-11: "ทำช่องตั้งเวลาต่างหาก"). */}
        {reminderBlock && <div className="ksm-jobremind">{reminderBlock}</div>}
        {ownSection}
        {effectiveWhtRate > 0 && gross > 0 && (
          <div className="ksm-net-review"><span>{tr("หลังหัก ณ ที่จ่าย {0}%", effectiveWhtRate)}</span><b>{formatMoney(net)}</b></div>
        )}
      </div>
      <div className="ksm-jobform-footer">
        {showSummary && (
          <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
            <div><dt className="text-[11px] text-brand-muted">{tr("มูลค่างาน")}</dt><dd className="font-mono text-[13px] font-semibold text-brand-text">{formatMoney(gross)}</dd></div>
            <div><dt className="text-[11px] text-brand-muted">{tr("รับแล้ว")}</dt><dd className="font-mono text-[13px] font-semibold text-brand-text">{formatMoney(summaryReceived)}</dd></div>
            <div><dt className="text-[11px] text-brand-muted">{tr("รอรับ")}</dt><dd className="font-mono text-[13px] font-semibold text-brand-text">{formatMoney(roundMoney(Math.max(0, net - summaryReceived)))}</dd></div>
          </dl>
        )}
        <button type="submit" className="ksm-primary">{isEdit ? tr("บันทึกงาน") : tr("เพิ่มงาน")}</button>
      </div>
    </motion.form>
  ) : null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[200]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className={mobile ? 'ksm-sheet-backdrop' : 'absolute inset-0 bg-[rgba(33,29,26,0.35)]'}
          />
          {mobileSheet ?? (
          <motion.form
            role="dialog"
            aria-modal="true"
            aria-labelledby="job-form-title"
            {...touch} onSubmit={submit}
            noValidate
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="absolute inset-y-0 right-0 flex w-full flex-col bg-brand-white shadow-[0_0_40px_rgba(33,29,26,0.18)] sm:max-w-[540px] dark:bg-stone-900"
          >
            <button type="button" onClick={onClose} aria-label={tr("ปิด")} className="jd-close"><X aria-hidden="true" /></button>
            <div className="job-formpage flex-1 space-y-7 overflow-y-auto px-6 pb-6">
              {coverTop}
              {coverChoice}
              <div className="jd-heading">
                <h2 id="job-form-title" className="text-lg font-semibold text-brand-text">{isEdit ? tr("แก้ไขงาน") : tr("เพิ่มงาน")}</h2>
                <p className="mt-0.5 text-[13px] text-brand-muted">
                  {isEdit ? tr("ปรับข้อมูลงานนี้ แล้วกดบันทึก") : tr("กรอกข้อมูลหลักก่อน รายละเอียดอื่นเพิ่มภายหลังได้")}
                </p>
              </div>
              {isEdit && job && <SheetRowLine job={job} />}
              {/* A. ข้อมูลงาน */}
              <section className="space-y-4" aria-label={tr("ข้อมูลงาน")}>
                <div>
                  <label htmlFor="job-form-name" className={labelClass}>{tr("ชื่องาน / โปรเจกต์")}{' '}<span className="text-[#C43A3A]">*</span></label>
                  <input
                    id="job-form-name"
                    type="text"
                    value={name}
                    onChange={(e) => { setName(e.target.value); clearError('name'); }}
                    placeholder={tr("เช่น รีวิวสกินแคร์ / ออกแบบเว็บไซต์ / สอนขับรถ")}
                    className={inputClass(errors.name)}
                    aria-invalid={Boolean(errors.name)}
                  />
                  {errorText('name')}
                </div>

                {typeField}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="job-form-client" className={labelClass}>{tr("ลูกค้า / ผู้จ่าย")}</label>
                    <input
                      id="job-form-client"
                      type="text"
                      value={client}
                      onChange={(e) => setClient(e.target.value)}
                      placeholder={tr("เช่น ใสใส สกินแคร์")}
                      className={inputClass()}
                    />
                  </div>
                  <div id="job-form-value">
                    <label htmlFor="job-form-value-input" className={labelClass}>{tr("มูลค่างาน")}{' '}<span className="text-[#C43A3A]">*</span></label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-brand-muted">{tr("฿")}</span>
                      <NumberInput
                        id="job-form-value-input"
                        value={value}
                        onChange={(raw) => { setValue(raw); clearError('value'); }}
                        maxDecimals={2}
                        allowNegative={false}
                        placeholder="0"
                        className={`${inputClass(errors.value)} pl-7 font-mono`}
                        aria-invalid={Boolean(errors.value)}
                      />
                    </div>
                    {errorText('value')}{extraText}
                  </div>
                </div>
              </section>

              <div className="border-t border-brand-border" />

              {/* B. สถานะงาน (the delivery date is under D; "รับเงินวันไหน?" is asked in C) */}
              {statusSection}

              <div className="border-t border-brand-border" />

              {/* B2. ตั้งเตือนใน LINE, its own section (owner, 2026-12-11: "ทำช่องตั้งเวลาต่างหาก") */}
              {reminderBlock && <>{reminderBlock}<div className="border-t border-brand-border" /></>}
              {ownSection && <>{ownSection}<div className="border-t border-brand-border" /></>}

              {/* C. การรับเงิน */}
              {paymentSection}

              <div className="border-t border-brand-border" />

              {/* D. รายละเอียดเพิ่มเติม */}
              <section aria-label={tr("รายละเอียดเพิ่มเติม")}>
                <button
                  type="button"
                  onClick={() => setAdvancedOpen(v => !v)}
                  aria-expanded={advancedOpen}
                  className="flex w-full items-center justify-between text-left cursor-pointer"
                >
                  <span className="text-[15px] font-semibold text-brand-text">{tr("รายละเอียดเพิ่มเติม")}</span>
                  <ChevronDown className={`h-4 w-4 text-brand-muted transition-transform ${advancedOpen ? 'rotate-180' : ''}`} />
                </button>
                {!advancedOpen && (() => {
                  const parts = [
                    effectiveWhtRate > 0 ? tr("หัก ณ ที่จ่าย {0}%", effectiveWhtRate) : '',
                  ].filter(Boolean);
                  return (
                    <>
                      <p className="mt-0.5 text-xs text-brand-muted">
                        {parts.length > 0 ? parts.join(' · ') : tr("หัก ณ ที่จ่าย วันที่เริ่มงาน และหมายเหตุภายใน")}
                      </p>
                      {note.trim() && (
                        <div className="mt-2.5 rounded-[10px] bg-brand-faint px-3 py-2">
                          <p className="text-[11px] font-medium text-brand-muted">{tr("หมายเหตุภายใน")}</p>
                          <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-[13px] text-brand-text">{note.trim()}</p>
                        </div>
                      )}
                    </>
                  );
                })()}
                {advancedOpen && (
                  advancedFields
                )}
              </section>
            </div>

            <div className="border-t border-brand-border px-6 py-4">
              {showSummary && (
                <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
                  <div><dt className="text-[11px] text-brand-muted">{tr("มูลค่างาน")}</dt><dd className="font-mono text-[13px] font-semibold text-brand-text">{formatMoney(gross)}</dd></div>
                  <div><dt className="text-[11px] text-brand-muted">{tr("รับแล้ว")}</dt><dd className="font-mono text-[13px] font-semibold text-brand-text">{formatMoney(summaryReceived)}</dd></div>
                  <div><dt className="text-[11px] text-brand-muted">{tr("รอรับ")}</dt><dd className="font-mono text-[13px] font-semibold text-brand-text">{formatMoney(roundMoney(Math.max(0, net - summaryReceived)))}</dd></div>
                </dl>
              )}
              <div className="flex gap-3">
                <button type="button" onClick={onClose} className="h-12 rounded-xl border border-brand-border px-5 text-sm text-brand-text hover:bg-brand-faint cursor-pointer">
                  {tr("ยกเลิก")}</button>
                <button type="submit" className="h-12 flex-1 rounded-xl bg-[#E65F2B] text-sm font-semibold text-white hover:bg-[#D85723] cursor-pointer">
                  {tr("บันทึกงาน")}</button>
              </div>
            </div>
          </motion.form>
          )}
          <JobTypeManager
            open={typeManagerOpen}
            onClose={() => setTypeManagerOpen(false)}
            jobTypes={jobTypes}
            setJobTypes={setJobTypes}
            jobs={jobs}
            onRename={(from, to) => {
              onRenameJobType(from, to);
              if (type === from) setType(to);
            }}
          />
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
