import { uiPrimaryButton, uiSurface } from '../../components/ui/uiStyles';
import PageHeader from '../../components/ui/PageHeader';
import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AppSettings, Expense, Job, type JobPart } from '../../../../shared/types';
import { dateLocale, formatCurrency } from '../../utils';
import { CalendarDays, ChartNoAxesGantt, ChevronLeft, ChevronRight, Columns3, MapPin, Plus, Table2 } from 'lucide-react';
import { appointmentDays, appointmentsOf, appointmentTimeShort, moveAppointment, remindChoiceWords, repeatWords, type Appointment } from '../../../../shared/appointments';
import { AppointmentDialog } from './AppointmentDialog';
import { CalendarJobPeek } from './CalendarJobPeek';
import { canMoveJobEvent, jobMoveFor } from './calendarMoves';
import type { ReminderAccess } from '../jobs/JobReminderField';
import { TimelineView, spanWords, timelineSpan } from './TimelineView';
import { MonthMoneySummary } from './MonthMoneySummary';
import { buildCalendarEvents, type CalendarDayEvent, type CalendarEventKind } from './calendarEvents';
import { JobPeekSheet } from './JobPeekSheet';
import type { PartsTools } from './JobParts';
import { editPart, partAsJob, partsOf } from '../../../../shared/jobParts';
import { KsIcon } from '../mobile/icons';
import { useMobileLayout } from '../mobile/useMobileLayout';
import { MobilePageHero, type MobileHeroBox } from '../mobile/MobilePageHero';
import { SENT_STAGE, groupNamesOf, ownStageOf, renameGroup, stageIdOf, withStage, workStagesOf, type WorkStage } from '../../../../shared/workStages';
import { workTemplatesOf } from '../../../../shared/workBoard';
import { remindersInMonth } from '../../../../shared/appointments';
import { timedReminderCount } from '../../../../shared/jobReminders';
import type { JobEditing } from './JobFields';
import { deliveryEdit, fieldsBefore } from '../jobs/jobFieldEdits';
import { jobFromDraft, type JobDraft } from './jobDraft';
import { useVaultMaybe } from '../vault/VaultProvider';
import { buildCashTimeline } from './cashTimeline';
import { daysToDeliver } from './boardData';
import { StageManager } from './StageManager';
import { StageTag } from './StageTag';
import type { StageEditing } from './StageMenu';
import { termsUsed } from '../../../../shared/jobExtras';
import { useStageMove } from './useStageMove';
import { useRemoval, type Removal } from './RemoveMenu';
import { WorkBoard, WorkTable } from './WorkBoard';

import { tr, trc, T } from '../../i18n/tr';
// Four ways to look at the same jobs (owner, 2026-12-18, their Notion as the reference: "อยากให้มันแบบเป็นปุ่มอิสระมากกว่านี้ ...
// ไม่ใช่มีแค่ตาราง"): the calendar, a table beside it (owner, 2026-12-19), a board by สถานะงาน, and the money timeline.
type PageView = 'calendar' | 'table' | 'board' | 'timeline';
const PAGE_VIEWS: readonly PageView[] = ['calendar', 'table', 'board', 'timeline'];
const isPageView = (value: string | null): value is PageView => PAGE_VIEWS.includes(value as PageView);
// Phones have their own views since 2026-12-14 (owner: "UI ตารางในมือถือแอบดูยากไป เปลี่ยนใหม่"): ปฏิทิน, the month with a
// word or an amount in each day, and รายการ, a week and its days as a list. Since 2026-12-18 also บอร์ด and ไทม์ไลน์
// ("เอาไทม์ไลน์กูกลับคืนมา"), the month-by-month money the computer already had.
type PhoneView = 'month' | 'list' | 'board' | 'timeline';
const PHONE_VIEWS: readonly PhoneView[] = ['month', 'list', 'board', 'timeline'];
const phoneViewOf = (view: string | null | undefined): PhoneView =>
  view === 'table' ? 'board' : PHONE_VIEWS.find(name => name === view) ?? 'month';
// The page always opens on the calendar, on every device, whatever was looked at last (owner, 2026-12-19: "กดเข้าฟีเจอร์นี้ไป
// สิ่งที่ต้องทำให้เห็นเป็นอย่างแรกก็คือปฏิทิน"). Only an address that names a view (a link, a refresh, the back button) opens that one.
const viewInAddress = () => new URLSearchParams(window.location.search).get('view');
const keepViewInAddress = (view: string) => {
  const url = new URL(window.location.href);
  url.searchParams.set('view', view);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
};
/** A day's amount in the phone's month: whole baht, thousands as K from ฿10,000 (the day's list has the exact figure). */
export const shortBaht = (amount: number) => {
  const value = Math.round(amount);
  if (value < 10_000) return `฿${value.toLocaleString('en-US')}`;
  if (value < 1_000_000) return `฿${Number((value / 1000).toFixed(value < 100_000 ? 1 : 0))}K`;
  return `฿${Number((value / 1_000_000).toFixed(1))}M`;
};
/** "13 – 19 ธ.ค. 2569": a week's first and last day in the app's language. */
const weekRangeWords = (start: Date, end: Date) => {
  const format = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) as Intl.DateTimeFormat & { formatRange?: (from: Date, to: Date) => string };
  try { if (format.formatRange) return format.formatRange(start, end); } catch { /* older browsers: both days in full below */ }
  return `${format.format(start)} – ${format.format(end)}`;
};

// The ยื่นภาษี view was taken out on 2026-12-05 (owner: "รื้อออกทั้งหมด"); a linked 'tax' opens the calendar.
const initialPageView = (forceCalendar: boolean, linkedView?: PageView | null): PageView => {
  if (forceCalendar) return 'calendar';
  const asked = linkedView ?? viewInAddress();
  return isPageView(asked) ? asked : 'calendar';
};

interface CalendarTabProps {
  fullFeatureAccess?: boolean;
  /** The receivables page is open to this account. Defaults to fullFeatureAccess. */
  receivablesAccess?: boolean;
  jobs: Job[];
  expenses: Expense[];
  settings: AppSettings;
  onSwitchTab: (id: string) => void;
  /** Jump to a job (same behaviour as the dashboard's job links). */
  onViewJob: (jobId: string) => void;
  onEditJob: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
  onAddJob: () => void;
  /** YYYY-MM-DD to open on (e.g. a day clicked in the dashboard's mini calendar). */
  initialDateKey?: string | null;
  onInitialDateHandled?: () => void;
  /** View requested by the link the app was opened with (e.g. the retired /timeline URL). */
  linkedView?: PageView | null;
  /** A view asked for while the page may be open already (เปิดบอร์ด on เลขา's card); `n` counts the asks. */
  askedView?: { view: string; n: number };
  /** เลขา is there to ask: opens its window with these words ready. */
  onAskBuddy?: (draft: string) => void;
  /** A new job whose planned delivery is that day (the + of a day). */
  onAddJobOn?: (date: string) => void;
  /** A job dragged to another day (calendarMoves.ts); the notice carries its เลิกทำ. */
  onMoveJob?: (jobId: string, patch: Partial<Job>, notice: { title: string; message: string; quiet?: boolean; plain?: boolean; action?: { label: string; onClick: () => void } }) => void;
  /** Add, change, move or delete appointments (settings.appointments), on the latest list. */
  onChangeAppointments?: (change: (list: Appointment[]) => Appointment[], notice?: { title: string; message: string; action?: { label: string; onClick: () => void } }) => void;
  /** A job to open as a page on arrival (LINE's ดูไฟล์งาน, /calendar?job=). */
  openJobId?: string | null;
  onOpenJobHandled?: () => void;
  /** A job typed straight into the board or the table; gives its id back. */
  onCreateJob?: (job: Omit<Job, 'id'>) => string;
  /** The account's own สถานะงาน (settings.workStages); `quiet` when the new status is there to see, `order` where the columns stand. */
  onChangeStages?: (stages: WorkStage[], quiet?: boolean, order?: string[]) => void;
  /** The board's columns in the order they were dragged to, worked out on the latest list. */
  onOrderColumns?: (ids: string[]) => void;
  /** The names of the board's own groups (settings.stageNames). */
  onChangeStageNames?: (names: NonNullable<AppSettings['stageNames']>) => void;
  /** A saved set of งานย่อย taken off the account's list (settings.workTemplates). */
  onDropTemplate?: (id: string) => void;
  /** The account's own ประเภทงาน, and a new one typed on a job's page. */
  jobTypes?: readonly string[];
  onAddJobType?: (label: string) => void;
  /** LINE reminders on appointments: the plan, the LINE link and the month's count. */
  reminderAccess?: ReminderAccess;
}

type CalendarView = 'month' | 'week';

// Colors match the Draft 10 mockup source (Calendar.dc.html) exactly, not the brand accent
// palette -- this legend is its own fixed 5-color system independent of light/dark theme.
const EVENT_STYLES: Record<CalendarEventKind, { dot: string; text: string; bg: string }> = {
  post: { dot: '#378ADD', text: '#185FA5', bg: '#E6F1FB' },
  creditTerm: { dot: '#F36A2D', text: '#C24A16', bg: '#FFF1E8' },
  dueSoon: { dot: '#F2A93B', text: '#8A5A0B', bg: '#FAEEDA' },
  paid: { dot: '#18A66A', text: '#12724A', bg: '#E9F8F1' },
  overdue: { dot: '#E95454', text: '#C43A3A', bg: '#FFF0F0' },
};

const EVENT_LEGEND: { kind: CalendarEventKind; label: string }[] = [
  { kind: 'post', label: T("ส่งงาน") },
  { kind: 'creditTerm', label: T("ครบกำหนดชำระ") },
  { kind: 'dueSoon', label: T("ใกล้ครบกำหนดชำระ") },
  { kind: 'paid', label: T("ได้รับเงินแล้ว") },
  { kind: 'overdue', label: T("เกินกำหนดชำระ") },
];

const WEEKDAYS_TH = [T("อา"), T("จ"), T("อ"), T("พ"), T("พฤ"), T("ศ"), T("ส")];

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fromDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function startOfWeek(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
}

function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

export default function CalendarTab({ fullFeatureAccess = false, receivablesAccess = fullFeatureAccess, jobs, expenses, settings, onSwitchTab, onViewJob, onEditJob, onDeleteJob, onAddJob, initialDateKey, onInitialDateHandled, linkedView, askedView, onAskBuddy, onAddJobOn, onMoveJob, onChangeAppointments, reminderAccess, onChangeStageNames, jobTypes = [], onAddJobType, openJobId, onOpenJobHandled, onCreateJob, onChangeStages, onOrderColumns, onDropTemplate }: CalendarTabProps) {
  const startKey = initialDateKey && /^\d{4}-\d{2}-\d{2}$/.test(initialDateKey) ? initialDateKey : null;
  // A specific day was requested (dashboard mini calendar), so that always opens the calendar.
  const [pageView, setPageView] = useState<PageView>(() => initialPageView(Boolean(startKey), linkedView));
  const [timelineMonths, setTimelineMonths] = useState(() => timelineSpan());
  const switchView = (next: PageView) => {
    setPageView(next);
    keepViewInAddress(next);
  };
  const [viewDate, setViewDate] = useState(() => (startKey ? fromDateKey(startKey) : new Date()));
  const [selectedKey, setSelectedKey] = useState<string>(() => startKey ?? toDateKey(new Date()));
  // The requested date is only a starting point; clear it so a later visit opens on today.
  React.useEffect(() => { if (initialDateKey) onInitialDateHandled?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [calendarView, setCalendarView] = useState<CalendarView>('month');
  const mobile = useMobileLayout();
  const [phoneView, setPhoneView] = useState<PhoneView>(() => (startKey ? 'month' : phoneViewOf(linkedView ?? viewInAddress())));
  const asks = React.useRef(askedView?.n ?? 0);
  React.useEffect(() => {
    if (!askedView || askedView.n === asks.current || !isPageView(askedView.view)) return;
    asks.current = askedView.n;
    setPageView(askedView.view);
    setPhoneView(phoneViewOf(askedView.view));
  }, [askedView]);
  // Phones: a day tapped in the week strip is brought into view once its list is drawn.
  const scrollToDay = React.useRef<string | null>(null);
  React.useEffect(() => {
    const key = scrollToDay.current;
    if (!key) return;
    scrollToDay.current = null;
    document.getElementById(`sched-${key}`)?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  // Phones: the job a timeline row was tapped for (same peek card the desktop timeline opens).
  const [peekId, setPeekId] = useState<string | null>(null);
  const todayKey = toDateKey(new Date());
  const eventsByDay = useMemo(() => buildCalendarEvents(jobs, todayKey), [jobs, todayKey]);
  // นัดหมาย (owner, 2026-12-12): the person's own appointments beside the jobs, all-day ones first, then by time.
  const appointments = useMemo(() => appointmentsOf(settings), [settings]);
  // One that repeats (owner, 2026-12-15) shows on each of its days around the month on screen and the weeks from today.
  const viewMonth = toDateKey(new Date(viewDate.getFullYear(), viewDate.getMonth(), 1));
  const appointmentsByDay = useMemo(() => {
    const shift = (key: string, days: number) => toDateKey(new Date(fromDateKey(key).getTime() + days * 86_400_000));
    const from = shift(viewMonth < todayKey ? viewMonth : todayKey, -14);
    const to = shift(viewMonth > todayKey ? viewMonth : todayKey, 75);
    const map = new Map<string, Appointment[]>();
    for (const item of [...appointments].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))) {
      for (const key of item.repeat ? appointmentDays(item, from, to) : [item.date]) map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [appointments, viewMonth, todayKey]);
  const canAppoint = Boolean(onChangeAppointments);
  const [dialog, setDialog] = useState<{ appointment: Appointment | null; date: string } | null>(null);
  // A job opened as a page on computers (owner, 2026-12-12: "กดเข้าไปดูเนื้อหางาน ... ดูบรีฟได้ข้างใน").
  const [peekJobId, setPeekJobId] = useState<string | null>(null);
  // A piece pressed on its own day opens its job on that piece.
  const [peekPart, setPeekPart] = useState<string | null>(null);
  const openPeek = (jobId: string, partId?: string) => { setPeekPart(partId ?? null); if (mobile) setPeekId(jobId); else setPeekJobId(jobId); };
  // สถานะงาน: the account's own list, the moves between them, and how many files each job has.
  const stages = useMemo(() => workStagesOf(settings), [settings]);
  const groupNames = useMemo(() => groupNamesOf(settings), [settings]);
  const onRenameGroup = onChangeStageNames && ((id: string, typed: string) => onChangeStageNames(renameGroup(settings.stageNames, id, typed)));
  const { move: moveStage, add: addStage, dialog: deliveryDialog } = useStageMove({ jobs, stages, names: groupNames, onMoveJob, onChangeStages: onChangeStages && (next => onChangeStages(next, true)), onOpenJob: openPeek });
  const onAddStage = onChangeStages ? addStage : undefined;
  // Where the status itself is in sight: the job's own page and the table.
  const onStageHere = (jobId: string, stageId: string) => moveStage(jobId, stageId, true);
  const onAddStageHere = onChangeStages && ((label: string, jobId?: string) => addStage(label, jobId, true));
  const stageEditing: StageEditing | undefined = onChangeStages && {
    save: next => onChangeStages(next, true),
    count: stageId => jobs.filter(job => stageIdOf(job, stages) === stageId).length,
  };
  // A status typed for a job that is still being typed in: on the list at once, so the job can take it.
  const newStage = onChangeStages && ((label: string) => {
    const made = withStage(stages, label);
    if (made && made.stages !== stages) onChangeStages([...made.stages], true);
    return made?.stage.id ?? null;
  });
  const createJob = onCreateJob && ((draft: JobDraft) => { const job = jobFromDraft(draft, todayKey); return job && onCreateJob(job); });
  // A cell of the table shows what it was changed to, so only what is worth saying is said over it.
  const saveCell = (job: Job, patch: Partial<Job>, words?: string, canUndo = false) => {
    const before = fieldsBefore(job, patch);
    onMoveJob?.(job.id, patch, { quiet: !words, title: words ?? '', message: job.name, action: canUndo ? undo(() => onMoveJob(job.id, before, { plain: true, title: tr("ย้ายกลับแล้ว"), message: job.name })) : undefined });
  };
  // Every field of a job changed on its own page (owner, 2026-12-18); the page says it is kept, so nothing is said over it.
  const jobsNow = React.useRef(jobs);
  jobsNow.current = jobs;
  const jobEditing: JobEditing | undefined = onMoveJob && {
    save: (jobId, patch, back) => {
      jobsNow.current = jobsNow.current.map(job => (job.id === jobId ? { ...job, ...patch } : job));
      onMoveJob(jobId, patch, { quiet: true, plain: back, title: tr("บันทึกการแก้ไขแล้ว"), message: '' });
    },
    termsUsed: job => termsUsed(jobs, job),
    types: jobTypes, onAddType: onAddJobType, reminder: reminderAccess,
    remindersUsed: (month, jobId) => timedReminderCount([...jobs, ...remindersInMonth(appointments, month)], month, jobId),
  };
  // งานย่อย of a job sold as a lot (owner, 2026-12-19), worked on with the same statuses.
  const templates = useMemo(() => workTemplatesOf(settings), [settings]);
  const askForBoard = onAskBuddy && onChangeStages && (() => onAskBuddy(tr("ช่วยจัดบอร์ดงานให้หน่อย เราทำงานเกี่ยวกับ ")));
  const partsTools: PartsTools | undefined = onMoveJob && {
    stages, names: groupNames, order: settings.stageOrder, templates, onDropTemplate, stageEditing, onDeliver: job => moveStage(job.id, SENT_STAGE),
    latest: jobId => jobsNow.current.find(job => job.id === jobId),
  };
  const [managing, setManaging] = useState(false);
  const vaultFiles = useVaultMaybe()?.files;
  const fileCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of vaultFiles ?? []) if (file.kind !== 'expense' && file.jobId) counts.set(file.jobId, (counts.get(file.jobId) ?? 0) + 1);
    return counts;
  }, [vaultFiles]);
  // The job's own status beside its delivery day, as the owner's own calendar did ("จะได้เห็นสถานะด้วย").
  const stageOn = (event: CalendarDayEvent) => {
    const job = event.kind === 'post' ? jobs.find(item => item.id === event.jobId) : undefined;
    const part = event.partId ? partsOf(job).find(item => item.id === event.partId) : undefined;
    return job ? ownStageOf(part ? partAsJob(part) : job, stages) : null;
  };
  const saveNote = (job: Job, note: string) => onMoveJob?.(job.id, { note }, { title: tr("บันทึกบรีฟแล้ว"), message: job.name });
  React.useEffect(() => {
    if (!openJobId || !jobs.some(job => job.id === openJobId)) return;
    openPeek(openJobId);
    onOpenJobHandled?.();
  }, [openJobId, jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const stageManager = onChangeStages && (
    <StageManager open={managing} stages={stages} names={groupNames} order={settings.stageOrder} jobs={jobs} onClose={() => setManaging(false)}
      onSave={(next, order) => { setManaging(false); onChangeStages(next, false, order); }} />
  );
  const [dropOn, setDropOn] = useState<string | null>(null);
  const dragged = React.useRef<{ type: 'appointment'; id: string } | { type: 'job'; event: CalendarDayEvent } | null>(null);
  const dayWords = (key: string) => fromDateKey(key).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const undo = (run: () => void) => ({ label: tr("เลิกทำ"), onClick: run });
  // In a day's cell the colour says the kind (the legend), so a card shows the work and its money (the full words on hover).
  const chipText = (e: CalendarDayEvent) => e.kind === 'post' ? e.jobName
    : e.kind === 'paid' ? `+${formatCurrency(e.amount)} · ${e.client || e.jobName}` : `${formatCurrency(e.amount)} · ${e.jobName}`;

  const saveAppointment = (next: Appointment, note?: string) => {
    const before = appointments.find(item => item.id === next.id);
    setDialog(null);
    onChangeAppointments?.(list => [...list.filter(item => item.id !== next.id), next], {
      title: before ? tr("บันทึกการแก้ไขนัดแล้ว") : tr("บันทึกนัดแล้ว"),
      message: note ?? `${next.title} · ${dayWords(next.date)}${next.start ? ` ${appointmentTimeShort(next)} ${tr("น.")}` : ''}`,
    });
  };
  const closeJob = React.useCallback(() => setPeekJobId(null), []);
  const peekJob = peekJobId ? jobs.find(job => job.id === peekJobId) ?? null : null;
  // Computers open the job as a page on the calendar; phones keep opening it in งาน.
  const openJob = (jobId: string, partId?: string) => { if (mobile) onViewJob(jobId); else openPeek(jobId, partId); };
  const deleteAppointment = (item: Appointment) => {
    setDialog(null);
    onChangeAppointments?.(list => list.filter(other => other.id !== item.id), {
      title: tr("ลบนัดแล้ว"), message: item.title,
      action: undo(() => onChangeAppointments?.(list => [...list.filter(other => other.id !== item.id), item], { title: tr("นำนัดกลับมาแล้ว"), message: item.title })),
    });
  };
  // Taking things out one at a time, from any view (RemoveMenu.tsx). The app asks before a job goes, for its files go with it.
  const take = useRemoval();
  const jobRemoval = (job: Job | string): Removal => ({ label: tr("ลบงาน"), run: () => onDeleteJob(typeof job === 'string' ? job : job.id) });
  const appointmentRemoval = (item: Appointment): Removal => ({ label: tr("ลบนัด"), run: () => deleteAppointment(item), always: Boolean(item.repeat), ask: item.repeat ? tr("ลบ {0} ทุกครั้งที่นัดซ้ำหรือไม่", item.title) : tr("ลบ {0} หรือไม่", item.title) });
  // What a day's card stands for: the piece, or the job; or only its day, which takes it off the calendar.
  const eventRemovals = (event: CalendarDayEvent): Removal[] => {
    const job = jobs.find(item => item.id === event.jobId), part = partsOf(job).find(item => item.id === event.partId);
    if (!job) return [];
    const change = (patch: Partial<Job>, title: string, message: string) => {
      const before = fieldsBefore(job, patch);
      onMoveJob?.(job.id, patch, { title, message, action: undo(() => onMoveJob(job.id, before, { plain: true, title: tr("นำกลับมาแล้ว"), message })) });
    };
    if (part) {
      const pieces = (next: (list: JobPart[]) => JobPart[]): Partial<Job> => ({ parts: next(partsOf(jobsNow.current.find(item => item.id === job.id) ?? job)) });
      return onMoveJob ? [
        { label: tr("เอาวันออก"), clears: true, run: () => change(pieces(list => editPart(list, part.id, { date: null })), tr("เอาวันส่งงานออกแล้ว"), part.name) },
        { label: tr("ลบงานย่อย"), ask: tr("ลบ {0} พร้อมบรีฟหรือไม่ ไฟล์จะยังอยู่ในหน้าของงาน", part.name), run: () => change(pieces(list => list.filter(item => item.id !== part.id)), tr("ลบงานย่อยแล้ว"), part.name) },
      ] : [];
    }
    const noDay = onMoveJob && event.kind === 'post' ? deliveryEdit(job, '') : null;
    return [...(noDay ? [{ label: tr("เอาวันออก"), clears: true, run: () => change(noDay, tr("เอาวันส่งงานออกแล้ว"), job.name) }] : []), jobRemoval(job)];
  };
  // A card dropped on another day (owner, 2026-12-12: "โยกวันได้").
  const dropOnDay = (date: string) => {
    const what = dragged.current;
    dragged.current = null;
    setDropOn(null);
    if (!what) return;
    if (what.type === 'appointment') {
      const item = appointments.find(other => other.id === what.id);
      // One that repeats is changed from its page, not moved one day.
      if (!item || item.date === date || item.repeat) return;
      const moved = moveAppointment(item, date);
      onChangeAppointments?.(list => list.map(other => other.id === item.id ? moved : other), {
        title: tr("ย้ายนัดแล้ว"), message: tr("{0} ไปวันที่ {1}", item.title, dayWords(date)),
        action: undo(() => onChangeAppointments?.(list => list.map(other => other.id === item.id ? moveAppointment(other, item.date) : other), { title: tr("ย้ายนัดกลับแล้ว"), message: item.title })),
      });
      return;
    }
    moveJobDay(what.event, date);
  };
  /** A job's delivery or due day, changed by a card dropped on another day or in its cell of the table. */
  const moveJobDay = (event: Pick<CalendarDayEvent, 'kind' | 'date' | 'jobId' | 'partId'>, date: string) => {
    const job = jobs.find(other => other.id === event.jobId);
    const patch = jobMoveFor(event, job, date);
    if (!job || !patch || !onMoveJob) return;
    const before = Object.fromEntries(Object.keys(patch).map(key => [key, job[key as keyof Job] ?? null])) as Partial<Job>;
    const delivery = event.kind === 'post', name = partsOf(job).find(part => part.id === event.partId)?.name ?? job.name;
    onMoveJob(job.id, patch, {
      title: delivery ? tr("ย้ายวันส่งงานแล้ว") : tr("ย้ายวันครบกำหนดรับเงินแล้ว"),
      message: tr("{0} ไปวันที่ {1}", name, dayWords(date)),
      action: undo(() => onMoveJob(job.id, before, { title: tr("ย้ายกลับแล้ว"), message: name })),
    });
  };

  const gridDays = useMemo(() => {
    if (calendarView === 'week') {
      const firstDay = startOfWeek(viewDate);
      return Array.from({ length: 7 }, (_, index) => ({
        date: addDays(firstDay, index),
        inMonth: true,
      }));
    }

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = firstOfMonth.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ date: new Date(year, month, i - startOffset + 1), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: new Date(year, month, d), inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1].date;
      cells.push({ date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), inMonth: false });
    }
    return cells;
  }, [calendarView, viewDate]);

  const selectedEvents = eventsByDay.get(selectedKey) || [];
  const selectedAppointments = canAppoint ? appointmentsByDay.get(selectedKey) || [] : [];
  const monthLabel = viewDate.toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' });
  const selectedDateLabel = fromDateKey(selectedKey).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  const weekStart = startOfWeek(viewDate);
  const weekEnd = addDays(weekStart, 6);
  const weekLabel = `${weekStart.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })} – ${weekEnd.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const headingLabel = calendarView === 'month' ? monthLabel : weekLabel;

  const movePeriod = (direction: -1 | 1) => {
    if (calendarView === 'week') {
      const nextDate = addDays(viewDate, direction * 7);
      setViewDate(nextDate);
      setSelectedKey(toDateKey(nextDate));
      return;
    }

    const nextDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + direction, 1);
    setViewDate(nextDate);
    setSelectedKey(toDateKey(nextDate));
  };

  const changeView = (nextView: CalendarView) => {
    const selectedDate = fromDateKey(selectedKey);
    setCalendarView(nextView);
    setViewDate(selectedDate);
  };

  // iOS segmented control (index.css .ios-seg); the chosen option is styled from aria-selected.
  const segment = (_active: boolean) => 'ios-seg-item h-8 gap-1.5 px-3 text-xs';

  // Phones: the box on the terracotta holds the month's money still to receive, the same figure as the เงินรอรับ page
  // (owner, 2026-10-20: "เหลือแค่ช่องเดียวก็คือเงินที่รอรับ"), and beside it what is already overdue, from any month.
  const mobileMonthKey = `${viewDate.getFullYear()}-${String(viewDate.getMonth() + 1).padStart(2, '0')}`;
  const mobileOwed = useMemo(() => Array.from(eventsByDay.entries())
    .filter(([key]) => key.startsWith(mobileMonthKey))
    .flatMap(([, list]) => list)
    .filter(event => event.kind === 'creditTerm' || event.kind === 'dueSoon' || event.kind === 'overdue')
    .reduce((sum, event) => sum + event.amount, 0), [eventsByDay, mobileMonthKey]);
  const overdue = useMemo(() => {
    let count = 0;
    let total = 0;
    for (const list of eventsByDay.values()) for (const event of list) if (event.kind === 'overdue') { count += 1; total += event.amount; }
    return { count, total };
  }, [eventsByDay]);

  const appointmentDialog = (
    <AppointmentDialog open={Boolean(dialog)} appointment={dialog?.appointment ?? null} date={dialog?.date ?? selectedKey} appointments={appointments} jobs={jobs}
      reminderAccess={reminderAccess} onClose={() => setDialog(null)} onSave={saveAppointment} onDelete={deleteAppointment}
      onPickJob={onAddJobOn ? date => { setDialog(null); onAddJobOn(date); } : undefined} />
  );

  // Phones (owner, 2026-12-14, design A and B): รายการ is a week strip over that week's days as lists, from today on; เดือน is
  // the month with a word or an amount in each day and the chosen day's list under it. Both read the same events as the
  // desktop (buildCalendarEvents) and the same appointments; a row opens the appointment, or a peek at the job.
  if (mobile) {
    const monthKey = mobileMonthKey;
    const monthLabelShort = viewDate.toLocaleDateString(dateLocale(), { month: 'short', year: 'numeric' });
    const peekJob = peekId ? jobs.find(job => job.id === peekId) || null : null;
    const dayLabel = (key: string) => fromDateKey(key).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
    const today = fromDateKey(todayKey);
    const near: Record<string, string> = { [todayKey]: tr("วันนี้"), [toDateKey(addDays(today, 1))]: tr("พรุ่งนี้"), [toDateKey(addDays(today, -1))]: tr("เมื่อวาน") };
    const dayHeading = (key: string) => (near[key] ? `${near[key]} · ${dayLabel(key)}` : dayLabel(key));
    const appointmentsOn = (key: string) => (canAppoint ? appointmentsByDay.get(key) ?? [] : []);
    const eventsOn = (key: string) => eventsByDay.get(key) ?? [];
    const countOn = (key: string) => appointmentsOn(key).length + eventsOn(key).length;
    type Tone = 'appointment' | 'post' | 'past' | 'due' | 'paid' | 'overdue';
    const KIND: Record<Tone, string> = {
      appointment: trc("schedule", "นัดหมาย"), post: tr("ส่งงาน"), past: tr("ส่งงาน"), due: tr("ครบกำหนดรับเงิน"), paid: tr("รับเงินแล้ว"), overdue: tr("เลยกำหนดรับเงิน"),
    };
    const toneOf = (event: CalendarDayEvent): Tone => (event.kind === 'post' ? (event.date < todayKey ? 'past' : 'post')
      : event.kind === 'paid' ? 'paid' : event.kind === 'overdue' ? 'overdue' : 'due');
    type Row = { key: string; tone: Tone; time: string | null; title: string; sub: string; stage?: WorkStage | null; amount: string | null; open: () => void; removals: Removal[] };
    // A day's rows: appointments with a time first, by time, then the all-day ones, then the jobs' dates and money.
    const rowsOn = (key: string): Row[] => {
      const list = appointmentsOn(key);
      return [
        ...[...list.filter(item => item.start), ...list.filter(item => !item.start)].map(item => ({
          key: item.id, tone: 'appointment' as Tone, time: item.start || null, title: item.title,
          sub: [item.place, item.repeat ? tr(repeatWords(item.repeat)) : '', item.remindBefore === null || item.remindBefore === undefined ? '' : tr("เตือนใน LINE {0}", tr(remindChoiceWords(item.remindBefore)))].filter(Boolean).join(' · '),
          amount: null, open: () => setDialog({ appointment: item, date: item.date }), removals: [appointmentRemoval(item)],
        })),
        ...eventsOn(key).map(event => {
          const money = event.kind !== 'post';
          return {
            key: event.id, tone: toneOf(event), time: null,
            title: money ? event.client || event.jobName : event.jobName,
            sub: money ? (event.client ? event.jobName : '') : event.client, stage: stageOn(event),
            amount: money ? `${event.kind === 'paid' ? '+' : ''}${formatCurrency(event.amount)}` : null,
            open: () => openPeek(event.jobId, event.partId), removals: eventRemovals(event),
          };
        }),
      ];
    };
    const rowView = (row: Row) => (
      <div key={row.key} className="ksm-sched-line" {...take.rightClick(row.title, () => row.removals)}>
      <button type="button" className={`ksm-sched-row is-${row.tone}`} onClick={row.open}
        aria-label={[row.time ?? tr("ทั้งวัน"), KIND[row.tone], row.title, row.sub, row.stage?.label, row.amount].filter(Boolean).join(' ')}>
        <span className={`ksm-sched-time${row.time ? '' : ' is-allday'}`}>{row.time ?? tr("ทั้งวัน")}</span>
        <span className="ksm-grow">
          <span className={`ksm-sched-kind is-${row.tone}`}>{KIND[row.tone]}</span>
          <b>{row.title}</b>
          {row.sub && <small>{row.sub}</small>}
          {row.stage && <StageTag stage={row.stage} />}
        </span>
        {row.amount ? <strong className="ksm-sched-amount">{row.amount}</strong> : !row.removals.length && <KsIcon name="chevron" size={16} />}
      </button>
      {take.x(tr("ลบ {0}", row.title), row.removals.at(-1))}
      </div>
    );
    // One day: its heading (เพิ่มนัด on today and the chosen day, the count on the others) and its rows.
    const dayGroup = (key: string) => {
      const rows = rowsOn(key);
      const withAdd = canAppoint && (key === todayKey || key === selectedKey);
      return (
        <section key={key} id={`sched-${key}`} className={`ksm-sched-day${key === todayKey ? ' is-today' : ''}`}>
          <div className="ksm-sched-head">
            <h3>{dayHeading(key)}</h3>
            {withAdd
              ? <button type="button" className="ksm-link" onClick={() => setDialog({ appointment: null, date: key })}><Plus size={15} aria-hidden="true" />{tr("เพิ่มนัด")}</button>
              : <small>{tr("{0} รายการ", rows.length)}</small>}
          </div>
          {rows.length > 0
            ? <div className="ksm-sched-rows">{rows.map(rowView)}</div>
            : <p className="ksm-sched-empty">{tr("ยังไม่มีรายการ")}</p>}
        </section>
      );
    };
    const step = (label: string, back: string, forward: string, move: (direction: -1 | 1) => void) => (
      <div className="ksm-sched-step">
        <button type="button" onClick={() => move(-1)} aria-label={back}><KsIcon name="left" size={18} /></button>
        <h3>{label}</h3>
        <button type="button" onClick={() => move(1)} aria-label={forward}><KsIcon name="chevron" size={18} /></button>
      </div>
    );

    // รายการ (design A): the week of viewDate. Past days of this week are left out unless tapped.
    const weekStartDate = startOfWeek(viewDate);
    const weekKeys = Array.from({ length: 7 }, (_, index) => toDateKey(addDays(weekStartDate, index)));
    const thisWeek = weekKeys.includes(todayKey);
    const showWeek = (anchor: Date) => {
      const keys = Array.from({ length: 7 }, (_, index) => toDateKey(addDays(startOfWeek(anchor), index)));
      setViewDate(anchor);
      setSelectedKey(keys.includes(todayKey) ? todayKey : keys.find(key => countOn(key) > 0) ?? keys[0]);
    };
    const dotsOn = (key: string): Tone[] => {
      const tones = new Set<Tone>([...(appointmentsOn(key).length ? ['appointment' as Tone] : []), ...eventsOn(key).map(toneOf)]);
      return (['overdue', 'appointment', 'post', 'past', 'due', 'paid'] as Tone[]).filter(tone => tones.has(tone)).slice(0, 3);
    };
    const shownDays = weekKeys.filter(key => key === selectedKey || key === todayKey || (countOn(key) > 0 && !(thisWeek && key < todayKey)));
    const listView = (
      <>
        <div className="ksm-sched-week">
          <div className="ksm-sched-nav">
            {step(weekRangeWords(weekStartDate, addDays(weekStartDate, 6)), tr("สัปดาห์ก่อนหน้า"), tr("สัปดาห์ถัดไป"), direction => showWeek(addDays(viewDate, direction * 7)))}
            <button type="button" className="ksm-link" onClick={() => { showWeek(new Date()); scrollToDay.current = todayKey; }}>{tr("วันนี้")}</button>
          </div>
          <div className="ksm-sched-days">
            {weekKeys.map(key => {
              const date = fromDateKey(key);
              return (
                <button key={key} type="button" className={key === todayKey ? 'is-today' : undefined} aria-pressed={key === selectedKey}
                  aria-label={tr("{0} · {1} รายการ", dayLabel(key), countOn(key))} onClick={() => { setSelectedKey(key); scrollToDay.current = key; }}>
                  <small>{date.toLocaleDateString(dateLocale(), { weekday: 'short' })}</small>
                  <b>{date.getDate()}</b>
                  <span className="ksm-sched-dots" aria-hidden="true">{dotsOn(key).map(tone => <i key={tone} className={`is-${tone}`} />)}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="ksm-sched-list">{shownDays.map(dayGroup)}</div>
      </>
    );

    // เดือน (design B): a word or an amount in each day; money first, as one amount per kind.
    const offset = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1).getDay();
    const daysInMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate();
    const showMonth = (first: Date) => {
      setViewDate(first);
      setSelectedKey(toDateKey(first).slice(0, 7) === todayKey.slice(0, 7) ? todayKey : toDateKey(first));
    };
    type Tag = { tone: Tone | 'more'; text: string };
    const tagsOn = (key: string): Tag[] => {
      const events = eventsOn(key);
      const tags: Tag[] = [];
      for (const tone of ['overdue', 'due', 'paid'] as Tone[]) {
        const total = events.filter(event => toneOf(event) === tone).reduce((sum, event) => sum + event.amount, 0);
        if (total > 0) tags.push({ tone, text: shortBaht(total) });
      }
      const appointed = appointmentsOn(key).length;
      if (appointed) tags.push({ tone: 'appointment', text: appointed > 1 ? tr("{0} นัด", appointed) : tr("นัด") });
      if (events.some(event => event.kind === 'post')) tags.push({ tone: key < todayKey ? 'past' : 'post', text: tr("ส่งงาน") });
      return tags.length > 2 ? [tags[0], { tone: 'more', text: `+${tags.length - 1}` }] : tags;
    };
    const monthView = (
      <>
        <div className="ksm-sched-nav is-month">
          {step(viewDate.toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' }), tr("เดือนก่อนหน้า"), tr("เดือนถัดไป"),
            direction => showMonth(new Date(viewDate.getFullYear(), viewDate.getMonth() + direction, 1)))}
          <button type="button" className="ksm-link" onClick={() => { setViewDate(new Date()); setSelectedKey(todayKey); }}>{tr("วันนี้")}</button>
        </div>
        <div className="ksm-sched-month">
          <div className="ksm-sched-weekdays" aria-hidden="true">{[tr("อา."), tr("จ."), tr("อ."), tr("พ."), tr("พฤ."), tr("ศ."), tr("ส.")].map(day => <span key={day}>{day}</span>)}</div>
          <div className="ksm-sched-cells">
            {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const key = `${monthKey}-${String(index + 1).padStart(2, '0')}`;
              const tags = tagsOn(key);
              return (
                <button key={key} type="button" onClick={() => setSelectedKey(key)} aria-pressed={key === selectedKey}
                  className={key === todayKey ? 'is-today' : key < todayKey ? 'is-past' : undefined}
                  aria-label={[tr("{0} · {1} รายการ", dayLabel(key), countOn(key)), ...tags.map(tag => tag.text)].join(' · ')}>
                  <span className="ksm-sched-num">{index + 1}</span>
                  {tags.map(tag => <span key={tag.tone} className={`ksm-sched-tag is-${tag.tone}`}>{tag.text}</span>)}
                </button>
              );
            })}
          </div>
        </div>
        <p className="ksm-sched-key">
          <span><b className="is-due">฿ {tr("เขียว")}</b> {tr("เงินจะเข้า / รับแล้ว")}</span>
          <span><b className="is-overdue">฿ {tr("แดง")}</b> {tr("เลยกำหนดรับ")}</span>
        </p>
        <div className="ksm-sched-list">{dayGroup(selectedKey)}</div>
      </>
    );

    const switchPhoneView = (next: PhoneView) => {
      setPhoneView(next);
      setViewDate(fromDateKey(selectedKey));
      keepViewInAddress(next === 'month' ? 'calendar' : next);
    };
    // Under the header and over what it changes, as on the other phone pages (owner, 2026-12-19, of the pill that stood
    // inside the terracotta: "ปกติ UI มันวางกันอย่างนี้หรอ ไม่น่าใช่นะ ไม่สวยเลย"). Words only: four fit a narrow phone.
    const viewName: Record<PhoneView, string> = { month: tr("ปฏิทิน"), list: trc("schedule", "รายการ"), board: tr("บอร์ด"), timeline: tr("ไทม์ไลน์") };
    const viewSwitch = (
      <div className="ksm-scope" role="tablist" aria-label={tr("มุมมองตารางงาน")}>
        {PHONE_VIEWS.map(view => <button key={view} type="button" role="tab" aria-selected={phoneView === view} onClick={() => switchPhoneView(view)}>{viewName[view]}</button>)}
      </div>
    );
    const overdueWords = overdue.count ? tr("เลยกำหนด {0} รายการ", overdue.count) : '';
    const owed = {
      label: tr("เงินรอรับ · {0}", monthLabelShort), icon: 'calendar' as const, amount: formatCurrency(mobileOwed),
      onOpen: () => onSwitchTab(receivablesAccess ? 'receivables' : 'jobs'),
      openLabel: [tr("เงินรอรับ {0} {1} · ดูรายการ", monthLabelShort, formatCurrency(mobileOwed)), overdue.count ? `${overdueWords} ${formatCurrency(overdue.total)}` : ''].filter(Boolean).join(' · '),
    };
    // One line in every view, so the tabs under it stay where the finger left them.
    const timeline = phoneView === 'timeline' ? buildCashTimeline(jobs, { todayKey, fromMonth: timelineMonths.from, months: timelineMonths.months }) : null;
    const working = phoneView === 'board' ? jobs.filter(job => job.isPosted === false) : [];
    const late = working.filter(job => (daysToDeliver(job, todayKey) ?? 0) < 0).length;
    const box: MobileHeroBox = timeline
      ? { label: tr("เงินที่จะได้รับ"), icon: 'income', amount: formatCurrency(timeline.months.reduce((sum, month) => sum + month.expected, 0)), compact: true, note: spanWords(timelineMonths) }
      : phoneView === 'board'
      ? { label: tr("งานที่ยังไม่ส่ง"), icon: 'briefcase', amount: tr("{0} งาน", working.length), compact: true, note: late ? tr("เลยกำหนดส่ง {0} งาน", late) : undefined }
      : { ...owed, compact: true, note: overdue.count ? `${overdueWords} · ${formatCurrency(overdue.total)}` : undefined };
    return (
      <div className="page-content ksm ksm-screen">
        <MobilePageHero title={tr("ตารางงาน")} box={box} />
        {viewSwitch}
        {timeline
          ? <TimelineView phone jobs={jobs} expenses={expenses} settings={settings} onAddJob={onAddJob} span={timelineMonths} onSpan={setTimelineMonths} onOpenJob={id => openPeek(id)} removal={jobRemoval} />
          : phoneView === 'board'
          ? <WorkBoard phone onSave={onMoveJob && saveCell} jobs={jobs} stages={stages} names={groupNames} onRenameGroup={onRenameGroup} fileCounts={fileCounts} onOpen={job => openPeek(job.id)} onMove={onMoveJob && moveStage} onAddStage={onAddStage} editing={stageEditing}
              onManage={onChangeStages && (() => setManaging(true))} onCreate={createJob} onAsk={askForBoard} onSeeSent={() => onSwitchTab('jobs')} order={settings.stageOrder} onOrder={onOrderColumns} removal={jobRemoval} />
          : phoneView === 'month' ? monthView : listView}
        <JobPeekSheet
          job={peekJob}
          editing={jobEditing} parts={partsTools} openPart={peekPart}
          work={onMoveJob && { stages, names: groupNames, onStage: onStageHere, onAddStage: onAddStageHere, onSaveNote: saveNote }}
          onClose={() => setPeekId(null)}
          onOpenInJobs={job => { setPeekId(null); onViewJob(job.id); }}
          onEdit={job => { setPeekId(null); onEditJob(job.id); }}
          onDelete={job => { setPeekId(null); onDeleteJob(job.id); }}
        />
        {take.menu}
        {appointmentDialog}
        {deliveryDialog}
        {stageManager}
      </div>
    );
  }

  return (
    <div className="page-content space-y-4">
      <PageHeader page="calendar">
        <div className="ios-seg flex w-fit items-center" role="tablist" aria-label={tr("มุมมองตารางงาน")}>
          <button type="button" role="tab" aria-selected={pageView === 'calendar'} onClick={() => switchView('calendar')} className={segment(pageView === 'calendar')}>
            <CalendarDays className="h-4 w-4" /> {tr("ปฏิทิน")}</button>
          <button type="button" role="tab" aria-selected={pageView === 'table'} onClick={() => switchView('table')} className={segment(pageView === 'table')}>
            <Table2 className="h-4 w-4" /> {trc("view", "ตาราง")}</button>
          <button type="button" role="tab" aria-selected={pageView === 'board'} onClick={() => switchView('board')} className={segment(pageView === 'board')}>
            <Columns3 className="h-4 w-4" /> {tr("บอร์ด")}</button>
          <button type="button" role="tab" aria-selected={pageView === 'timeline'} onClick={() => { setTimelineMonths(timelineSpan()); switchView('timeline'); }} className={segment(pageView === 'timeline')}>
            <ChartNoAxesGantt className="h-4 w-4" /> {tr("ไทม์ไลน์")}</button>
        </div>
      </PageHeader>

      <AnimatePresence mode="wait" initial={false}>
      {pageView === 'timeline' ? (
        <motion.div key="timeline" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.18 }}>
          <TimelineView jobs={jobs} expenses={expenses} settings={settings} onAddJob={onAddJob} span={timelineMonths} onSpan={setTimelineMonths} onOpenJob={id => openPeek(id)} removal={jobRemoval} />
        </motion.div>
      ) : pageView === 'board' ? (
        <motion.div key="board" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.18 }}>
          <WorkBoard onSave={onMoveJob && saveCell} jobs={jobs} stages={stages} names={groupNames} onRenameGroup={onRenameGroup} fileCounts={fileCounts} onOpen={job => openPeek(job.id)} onMove={onMoveJob && moveStage} onAddStage={onAddStage} editing={stageEditing}
            onManage={onChangeStages && (() => setManaging(true))} onCreate={createJob} onAsk={askForBoard} onSeeSent={() => onSwitchTab('jobs')} order={settings.stageOrder} onOrder={onOrderColumns} removal={jobRemoval} />
        </motion.div>
      ) : pageView === 'table' ? (
        <motion.div key="table" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.18 }}>
          <WorkTable jobs={jobs} stages={stages} names={groupNames} fileCounts={fileCounts} onOpen={job => openPeek(job.id)} onMove={onMoveJob && onStageHere} onAddStage={onAddStageHere} editing={stageEditing} onSetDate={onMoveJob && ((job, date) => moveJobDay({ kind: 'post', date: job.postDate ?? '', jobId: job.id }, date))}
            onManage={onChangeStages && (() => setManaging(true))} onCreate={createJob} onAsk={askForBoard} onNewStage={newStage} onSave={onMoveJob && saveCell} removal={jobRemoval} />
        </motion.div>
      ) : (
      <motion.div key="calendar" className="space-y-4" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.18 }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[19px] font-semibold text-brand-text">{headingLabel}</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => movePeriod(-1)}
              aria-label={calendarView === 'month' ? tr("เดือนก่อนหน้า") : tr("สัปดาห์ก่อนหน้า")}
              className="rounded-lg border border-brand-border p-1.5 text-brand-muted hover:text-brand-text hover:bg-brand-faint transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => { setViewDate(new Date()); setSelectedKey(todayKey); }}
              className="rounded-lg border border-brand-border px-2.5 py-1.5 text-[11px] font-medium text-brand-muted hover:text-brand-text hover:bg-brand-faint transition-colors cursor-pointer"
            >
              {tr("วันนี้")}</button>
            <button
              type="button"
              onClick={() => movePeriod(1)}
              aria-label={calendarView === 'month' ? tr("เดือนถัดไป") : tr("สัปดาห์ถัดไป")}
              className="rounded-lg border border-brand-border p-1.5 text-brand-muted hover:text-brand-text hover:bg-brand-faint transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="ios-seg flex w-fit items-center">
            <button
              type="button"
              onClick={() => changeView('month')}
              aria-pressed={calendarView === 'month'}
              className="ios-seg-item h-8 px-3.5 text-xs"
            >{tr("เดือน")}</button>
            <button
              type="button"
              onClick={() => changeView('week')}
              aria-pressed={calendarView === 'week'}
              className="ios-seg-item h-8 px-3.5 text-xs"
            >{tr("สัปดาห์")}</button>
          </div>
          {canAppoint && (
            <button type="button" onClick={() => setDialog({ appointment: null, date: selectedKey })} className={`${uiPrimaryButton} h-9 gap-1.5 px-3.5 text-[13px]`}>
              <Plus className="h-4 w-4" aria-hidden="true" />{tr("เพิ่มนัด")}</button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex flex-wrap gap-3.5 text-[11px] text-brand-muted">
          {canAppoint && (
            <span className="inline-flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-text" />{tr("นัดหมาย")}</span>
          )}
          {EVENT_LEGEND.map(({ kind, label }) => (
            <span key={kind} className="inline-flex items-center gap-1">
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: EVENT_STYLES[kind].dot }} />
              {tr(label)}
            </span>
          ))}
        </div>
        {canAppoint && <p className="text-[11px] text-brand-muted">{tr("ชี้ที่วันแล้วกด + เพื่อเพิ่ม · กดการ์ดเพื่อดูรายละเอียด · ลากการ์ดเพื่อย้ายวัน")}<span className="wb-mouse"> · {tr("คลิกขวาเพื่อลบ")}</span></p>}
      </div>

      {/* A month like Notion's (owner, 2026-12-12): one table, the day's cards inside its cell, + to add, drag to move. */}
      <div className="overflow-x-auto pb-1">
        <div className={`${calendarView === 'week' ? 'min-w-[760px]' : 'min-w-[720px]'} overflow-hidden rounded-[14px] border border-brand-border bg-brand-white dark:bg-[#1B1C20]`} data-calendar-view={calendarView}>
          <div className="grid grid-cols-7 border-b border-brand-border text-[11px] text-brand-muted">
            {WEEKDAYS_TH.map(w => <div key={w} className="px-2.5 py-2">{tr(w)}</div>)}
          </div>
          <div className="grid grid-cols-7">
          {gridDays.map(({ date, inMonth }, index) => {
            const key = toDateKey(date);
            const events = eventsByDay.get(key) || [];
            const dayAppointments = canAppoint ? appointmentsByDay.get(key) || [] : [];
            const isSelected = key === selectedKey;
            const isToday = key === todayKey;
            const limit = calendarView === 'week' ? 12 : 3;
            const shownAppointments = dayAppointments.slice(0, limit);
            const shownEvents = events.slice(0, Math.max(0, limit - shownAppointments.length));
            const hidden = dayAppointments.length + events.length - shownAppointments.length - shownEvents.length;
            const lastColumn = index % 7 === 6;
            const fullLabel = date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            return (
              <div
                key={key}
                data-day={key}
                onClick={() => setSelectedKey(key)}
                onDragOver={event => { if (dragged.current) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (dropOn !== key) setDropOn(key); } }}
                onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropOn(current => current === key ? null : current); }}
                onDrop={event => { event.preventDefault(); dropOnDay(key); }}
                className={`group relative flex min-w-0 flex-col gap-1 p-1.5 transition-colors ${calendarView === 'week' ? 'min-h-[420px]' : 'min-h-[124px]'} ${
                  lastColumn ? '' : 'border-r'} ${index < gridDays.length - 7 ? 'border-b' : ''} border-brand-border ${
                  dropOn === key ? 'bg-[#FFF1E8] dark:bg-orange-500/10' : isSelected ? 'bg-brand-faint' : 'hover:bg-brand-faint/60'} ${!inMonth ? 'text-brand-muted' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <button type="button" onClick={event => { event.stopPropagation(); setSelectedKey(key); }} aria-label={fullLabel} aria-pressed={isSelected}
                    className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-medium tabular-nums cursor-pointer ${isToday ? 'bg-[#E65F2B] text-white' : inMonth ? 'text-brand-text' : 'text-brand-muted/60'}`}>
                    {date.getDate()}
                  </button>
                  {(canAppoint || onAddJobOn) && (
                    <button type="button" aria-label={tr("เพิ่มรายการวันที่ {0}", fullLabel)}
                      onClick={event => { event.stopPropagation(); setSelectedKey(key); if (canAppoint) setDialog({ appointment: null, date: key }); else onAddJobOn?.(key); }}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-brand-muted opacity-0 transition-opacity hover:bg-brand-border/60 hover:text-brand-text focus-visible:opacity-100 group-hover:opacity-100 cursor-pointer">
                      <Plus className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  {shownAppointments.map(item => (
                    <button key={item.id} type="button" draggable={!item.repeat} data-testid="calendar-appointment" {...take.rightClick(item.title, () => [appointmentRemoval(item)])}
                      onDragStart={event => { dragged.current = { type: 'appointment', id: item.id }; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.title); }}
                      onDragEnd={() => { dragged.current = null; setDropOn(null); }}
                      onClick={event => { event.stopPropagation(); setDialog({ appointment: item, date: item.date }); }}
                      title={`${item.title}${item.place ? ` · ${item.place}` : ''}${item.repeat ? ` · ${tr(repeatWords(item.repeat))}` : ''}`}
                      className="flex w-full min-w-0 items-center gap-1.5 rounded-[8px] border border-brand-border bg-brand-white px-1.5 py-1 text-left text-[12px] leading-[1.45] text-brand-text shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-shadow hover:shadow-md cursor-grab active:cursor-grabbing dark:bg-neutral-900">
                      <span className="shrink-0 tabular-nums text-[11px] text-brand-muted">{item.start ?? tr("ทั้งวัน")}</span>
                      <span className="min-w-0 truncate font-medium">{item.title}</span>
                    </button>
                  ))}
                  {shownEvents.map(e => {
                    const stage = stageOn(e);
                    const work = e.kind === 'post';
                    const movable = Boolean(onMoveJob) && canMoveJobEvent(e, jobs.find(job => job.id === e.jobId));
                    return (
                      <button
                        key={e.id}
                        type="button"
                        draggable={movable}
                        {...take.rightClick(e.partId ? tr(e.label) : e.jobName, () => eventRemovals(e))}
                        onDragStart={movable ? event => { dragged.current = { type: 'job', event: e }; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', e.jobName); } : undefined}
                        onDragEnd={() => { dragged.current = null; setDropOn(null); }}
                        onClick={event => { event.stopPropagation(); openJob(e.jobId, e.partId); }}
                        title={tr(e.label)}
                        className={`${work ? 'wb-daycard' : 'block w-full min-w-0 truncate rounded-[6px] px-1.5 py-[3px] text-left text-[11.5px] leading-[1.45]'} ${movable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                        style={work ? undefined : { background: EVENT_STYLES[e.kind].bg, color: EVENT_STYLES[e.kind].text }}
                      >
                        {/* A job's day as a card (their Notion calendar): its name, the client, and its status in its colour. */}
                        {work ? <><b><i style={{ background: EVENT_STYLES.post.dot }} aria-hidden="true" /><span>{e.jobName}</span></b>{e.client && <small>{e.client}</small>}{stage && <StageTag stage={stage} />}</> : chipText(e)}
                      </button>
                    );
                  })}
                  {hidden > 0 && (
                    <button type="button" onClick={event => { event.stopPropagation(); setSelectedKey(key); document.getElementById('calendar-day-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}
                      className="w-fit rounded px-1 text-left text-[11px] text-brand-muted hover:text-brand-text cursor-pointer">{tr("อีก {0} รายการ", hidden)}</button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div id="calendar-day-panel" className={`${uiSurface} self-start p-[18px]`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[13px] font-medium text-brand-text">{tr("รายการ{0}", selectedDateLabel)}</h4>
            {canAppoint && (
              <button type="button" onClick={() => setDialog({ appointment: null, date: selectedKey })} className="inline-flex h-8 items-center gap-1 text-[12px] font-semibold text-[#C24A16] hover:underline cursor-pointer dark:text-orange-300">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />{tr("เพิ่มนัดวันนี้")}</button>
            )}
          </div>
          {selectedEvents.length === 0 && selectedAppointments.length === 0 ? (
            <p className="py-6 text-center text-xs text-brand-muted">{tr("ไม่มีรายการในวันนี้")}</p>
          ) : (
            <>
              {selectedAppointments.map(item => (
                <div key={item.id} className="flex items-center border-t border-brand-border first:border-t-0" {...take.rightClick(item.title, () => [appointmentRemoval(item)])}>
                <button type="button" onClick={() => setDialog({ appointment: item, date: item.date })}
                  className="flex min-w-0 flex-1 items-start gap-2 py-2 text-left cursor-pointer">
                  <span className="mt-[5px] inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-brand-text" />
                  <span className="min-w-0 text-xs leading-5 text-brand-text">
                    <span className="font-medium">{item.title}</span>
                    <span className="block text-brand-muted">{item.start ? `${appointmentTimeShort(item)} ${tr("น.")}` : tr("ทั้งวัน")}{item.place ? <> · <MapPin className="inline h-3 w-3 align-[-1px]" aria-hidden="true" /> {item.place}</> : null}{item.remindBefore !== null && item.remindBefore !== undefined ? ` · ${tr("เตือนใน LINE")}` : ''}</span>
                  </span>
                </button>
                {take.x(tr("ลบ {0}", item.title), appointmentRemoval(item))}
                </div>
              ))}
              {selectedEvents.map((e) => (
                <div key={e.id} className="flex items-center border-t border-brand-border first:border-t-0" {...take.rightClick(e.jobName, () => eventRemovals(e))}>
                <button
                  type="button"
                  onClick={() => openJob(e.jobId, e.partId)}
                  className="flex min-w-0 flex-1 items-start gap-2 py-2 text-left cursor-pointer"
                >
                  <span className="mt-[5px] inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: EVENT_STYLES[e.kind].dot }} />
                  <span className="text-xs text-brand-text">{tr(e.label)}</span>
                </button>
                {take.x(tr("ลบ {0}", e.jobName), eventRemovals(e).at(-1))}
                </div>
              ))}
            </>
          )}
        </div>
        <MonthMoneySummary
          jobs={jobs}
          monthKey={toDateKey(viewDate).slice(0, 7)}
          onOpenTimeline={() => { setTimelineMonths(timelineSpan(toDateKey(viewDate).slice(0, 7))); switchView('timeline'); }}
          className="self-start"
        />
      </div>
      </motion.div>
      )}
      </AnimatePresence>
      {take.menu}
      {appointmentDialog}
      {deliveryDialog}
      {stageManager}
      <CalendarJobPeek job={peekJob} stages={stages} names={groupNames} onStage={onMoveJob && onStageHere} onAddStage={onAddStageHere} stageEditing={stageEditing} editing={jobEditing} parts={partsTools} openPart={peekPart} onClose={closeJob} onDelete={job => onDeleteJob(job.id)}
        onOpenInJobs={job => { setPeekJobId(null); onViewJob(job.id); }}
        onEdit={job => { setPeekJobId(null); onEditJob(job.id); }}
        onSaveNote={saveNote} />
    </div>
  );
}
