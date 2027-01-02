import React from 'react';
import { BellRing, CalendarCheck, CalendarDays, Check, ChevronDown, CircleDollarSign, CirclePlus, Clock, Percent, Plus, Search, Tag, User, Wallet, X } from 'lucide-react';
import type { Job, JobPart } from '../../../../shared/types';
import { deliveryDayOf } from '../../../../shared/deliveryDay';
import { extrasTotal } from '../../../../shared/jobExtras';
import { jobNetReceivable, WHT_PRESET_RATES } from '../../../../shared/wht';
import { REMIND_TIME_PATTERN, reminderKindOf, reminderKindWords, type ReminderKind } from '../../../../shared/jobReminders';
import { DEFAULT_JOB_TYPES, formatCurrency, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import { Modal } from '../../components/ui/Modal';
import JobPaymentDialog, { type PaymentMode } from '../jobs/JobPaymentDialog';
import JobReminderField, { reminderError, type ReminderAccess } from '../jobs/JobReminderField';
import { dayKey, deliveryEdit, dueEdit, fieldsBefore, hasInstallments, moneyEdit, paidDayEdit, paidEdit, unpaidEdit, type MoneyProblem } from '../jobs/jobFieldEdits';
import { paymentOf } from './boardData';
import { PeekRow } from './CenterPeek';
import { JobExtras, type UsedTerms } from './JobExtras';
import { Anchored } from './StageMenu';
import { GrowingText } from './JobWorkArea';
import type { Removal } from './RemoveMenu';
import { ColumnRows, type ColumnTools } from './JobColumns';
import { tr } from '../../i18n/tr';
import './board.css';

// Every field of a job changed where it is read (owner, 2026-12-18: "มูลค่างาน ... วันที่ส่ง แจ้งเตือน ให้กูสามารถกดแก้ได้ตรงในหน้า
// นั้นเลย ทุกตรงอ่ะ"), the same on computers and phones. A press turns the words into a field; leaving it, or Enter, keeps it at
// once. What is typed is kept in silence (owner, 2026-12-23: "กูพิมพ์ก็คือพิมพ์ กูลบก็คือลบ"); what is chosen with a press the page says, with เลิกทำ. The sums are the job form's (jobFieldEdits.ts). What needs the form is said there:
// the instalments, and taking back a payment.

export interface JobEditing {
  /** `back`: put as it was, or a price worked out again. Not news, even when it makes the job paid again. */
  save: (jobId: string, patch: Partial<Job>, back?: boolean) => void;
  /** Conditions of คิดเงินเพิ่ม used on other jobs, to put on this one. */
  termsUsed?: (job: Job) => UsedTerms;
  /** The account's own ประเภทงาน, beside the usual ones. */
  types: readonly string[];
  onAddType?: (label: string) => void;
  reminder?: ReminderAccess;
  /** Timed LINE reminders set for that month, this job's own left out. */
  remindersUsed: (month: string, jobId: string) => number;
  /** The person's own columns, after the job's facts. */
  columns?: ColumnTools;
}

export type Apply = (patch: Partial<Job>, words: string, back?: boolean) => void;

const MONEY_FIELDS: readonly (keyof Job)[] = ['value', 'received', 'pending', 'paymentStatus', 'installments', 'extras', 'whtRate', 'whtAmount'];
/** A piece whose ส่งแล้ว changed because its status did: the tick is the status's own (shared/jobParts.ts), and nobody pressed it. */
const tickFollowed = (job: Job, parts: readonly JobPart[]) => parts.some(part => {
  const was = job.parts?.find(item => item.id === part.id);
  return Boolean(was) && (was!.stage ?? null) !== (part.stage ?? null) && (was!.sent === true) !== (part.sent === true);
});
/** Worth a line of its own: money that changed, a piece that is gone, or a tick that followed a status. Anything else is seen right where it was pressed. */
const worthSaying = (job: Job, patch: Partial<Job>) => MONEY_FIELDS.some(key => key in patch) || Boolean(patch.parts && (patch.parts.length < (job.parts?.length ?? 0) || tickFollowed(job, patch.parts)));

/**
 * Keeps a change. Money and what was taken out are said in one line, with เลิกทำ for the last one; the rest is only read out (owner, 2026-12-23: "ไม่จำเป็นต้องบอก
 * กูพิมก็คือพิม กูลบก็คือลบ", then of "ย้าย คลิป 4 ไป Draft1 แล้ว": "ตรงนี้เอาออก"). Without words, where it was made says so itself.
 */
export function useSavedLine(job: Job | null, editing: JobEditing | undefined): { apply: Apply; line: React.ReactNode } {
  const [last, setLast] = React.useState<{ id: string; words: string; before: Partial<Job>; shown: boolean } | null>(null);
  const apply: Apply = (patch, words, back) => {
    if (!job || !editing) return;
    // An older line goes then: its เลิกทำ holds the fields as they were before this change too.
    setLast(words ? { id: job.id, words, before: fieldsBefore(job, patch), shown: worthSaying(job, patch) } : null);
    editing.save(job.id, patch, back);
  };
  const said = last && last.id === job?.id ? last : null;
  return {
    apply,
    line: said && !said.shown ? <p className="sr-only" role="status">{said.words}</p> : (
      <p className="wb-saved" role="status">
        {said && <><Check aria-hidden="true" /><span>{said.words}</span><button type="button" onClick={() => { editing?.save(said.id, said.before, true); setLast(null); }}>{tr("เลิกทำ")}</button></>}
      </p>
    ),
  };
}

/** What is typed in a field: shown as saved until it is touched, kept when it is left, dropped on Escape. */
export function useTyped(saved: string, commit: (typed: string) => string | null) {
  const [typed, setTyped] = React.useState(saved);
  const [problem, setProblem] = React.useState<string | null>(null);
  const latest = React.useRef({ typed, saved, commit });
  latest.current = { typed, saved, commit };
  const before = React.useRef(saved);
  React.useEffect(() => {
    // Changed elsewhere while nothing was being typed here: show it.
    if (latest.current.typed === before.current) setTyped(saved);
    before.current = saved;
  }, [saved]);
  const keep = React.useCallback(() => {
    const now = latest.current;
    setProblem(now.typed === now.saved ? null : now.commit(now.typed));
  }, []);
  // Closed with the field still in use (a phone keeps it so): what was typed is kept too.
  React.useEffect(() => () => { const now = latest.current; if (now.typed !== now.saved) now.commit(now.typed); }, []);
  return {
    typed, problem,
    change: (next: string) => { setTyped(next); setProblem(null); },
    keep,
    keys: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === 'Escape') {
        event.stopPropagation();
        latest.current = { ...latest.current, typed: saved };
        setTyped(saved); setProblem(null);
        event.currentTarget.blur();
      }
    },
  };
}

const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="wb-problem">{text}</p> : null);

/** The job's name, as the page's title. */
export function JobTitle({ job, apply, disabled }: { job: Job; apply: Apply; disabled: boolean }) {
  const field = useTyped(job.name, typed => {
    const name = typed.replace(/\s+/g, ' ').trim();
    if (!name) return tr("กรุณาระบุชื่องาน");
    if (name !== job.name) apply({ name }, '');
    return null;
  });
  if (disabled) return <h2 className="wb-title">{job.name}</h2>;
  return (
    <>
      <h2 className="sr-only">{job.name}</h2>
      <GrowingText value={field.typed} onChange={field.change} maxLength={500} className="wb-title" aria-label={tr("ชื่องาน")} aria-invalid={Boolean(field.problem)} enterKeyHint="done" onBlur={field.keep} onKeyDown={field.keys} />
      <Problem text={field.problem} />
    </>
  );
}

/** `cell`: in the table, naming the job it belongs to. */
export function ClientField({ job, apply, cell = false }: { job: Job; apply: Apply; cell?: boolean }) {
  const field = useTyped(job.client || '', typed => {
    const client = typed.replace(/\s+/g, ' ').trim();
    if (client !== (job.client || '')) apply({ client }, '');
    return null;
  });
  return <input className={`wb-line${cell ? ' is-cell' : ''}`} value={field.typed} maxLength={200} title={cell ? field.typed : undefined} aria-label={cell ? tr("ลูกค้าของ {0}", job.name) : tr("ลูกค้า")} placeholder={cell ? tr("ใส่ลูกค้า") : tr("ใส่ชื่อลูกค้า")} enterKeyHint="done" autoComplete="off"
    onChange={event => field.change(event.target.value)} onBlur={field.keep} onKeyDown={field.keys} />;
}

const moneyProblem = (problem: MoneyProblem, job: Job) => ({
  extras: tr("มูลค่างานต้องไม่น้อยกว่ายอดคิดเพิ่ม {0}", formatCurrency(extrasTotal(job))),
  value: tr("กรุณาระบุมูลค่างาน"), rate: tr("ใส่อัตรา 0–100% ทศนิยมไม่เกิน 2 ตำแหน่ง"), received: tr("ยอดที่รับแล้วต้องไม่เกินยอดรับสุทธิ"), installments: tr("งานนี้แบ่งงวดไว้ แก้ยอดพร้อมงวดที่ปุ่มแก้ไขงาน"),
}[problem]);

/** มูลค่างาน, typed over; a job in instalments keeps its amount with them, in the form. */
export function ValueField({ job, apply, big = false, cell = false }: { job: Job; apply: Apply; big?: boolean; cell?: boolean }) {
  const field = useTyped(String(job.value || ''), typed => {
    const value = parseFloat(typed) || 0;
    if (value === job.value) return null;
    const edit = moneyEdit(job, { value });
    if (edit.problem) return moneyProblem(edit.problem, job);
    apply(edit.patch, '');
    return null;
  });
  // The table's own cell: the amount with its sign, the bare number while it is typed.
  if (cell) return (
    <span className={`wb-cellmoney${field.problem ? ' is-wrong' : ''}`} title={field.problem ?? undefined}>
      <NumberInput className="wb-line is-cell is-num" value={field.typed} onChange={field.change} maxDecimals={2} allowNegative={false} aria-label={tr("มูลค่างานของ {0}", job.name)} aria-invalid={Boolean(field.problem)} placeholder={tr("ใส่มูลค่า")} enterKeyHint="done" onBlur={field.keep} onKeyDown={field.keys} />
      {field.typed && <span aria-hidden="true">{formatCurrency(Number(field.typed) || 0)}</span>}
      {field.problem && <b role="alert">{field.problem}</b>}
    </span>
  );
  if (hasInstallments(job)) return <div className="wb-still"><span className={big ? 'wb-bigvalue' : 'tabular-nums'}>{formatCurrency(job.value || 0)}</span><small>{moneyProblem('installments', job)}</small></div>;
  return (
    <>
      <label className={`wb-line wb-moneyline${big ? ' is-big' : ''}`}><span aria-hidden="true">฿</span>
        <NumberInput value={field.typed} onChange={field.change} maxDecimals={2} allowNegative={false} aria-label={tr("มูลค่างาน")} aria-invalid={Boolean(field.problem)} enterKeyHint="done" onBlur={field.keep} onKeyDown={field.keys} />
      </label>
      <Problem text={field.problem} />
    </>
  );
}

/** A small list beside its field on computers, a sheet on phones. */
export function Choices({ anchor, onClose, label, phone, children }: { anchor: HTMLElement | null; onClose: () => void; label: string; phone: boolean; children: React.ReactNode }) {
  if (!phone) return <Anchored anchor={anchor} onClose={onClose} label={label}>{children}</Anchored>;
  return <Modal open={Boolean(anchor)} onClose={onClose} label={label} width={420}><div className="wb-pick is-touch"><h2>{label}</h2><div className="mt-3">{children}</div></div></Modal>;
}

function FieldButton({ label, anchor, setAnchor, children }: { label: string; anchor: HTMLElement | null; setAnchor: (next: HTMLElement | null) => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`wb-field is-line${anchor ? ' is-open' : ''}`} aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={label} onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <span>{children}</span><ChevronDown aria-hidden="true" />
    </button>
  );
}

const NO_TYPE = 'ยังไม่ระบุ';
function TypeField({ job, apply, editing, phone }: { job: Job; apply: Apply; editing: JobEditing; phone: boolean }) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [typed, setTyped] = React.useState('');
  const close = () => { setAnchor(null); setTyped(''); };
  const now = job.type || NO_TYPE;
  const all = Array.from(new Set([NO_TYPE, ...DEFAULT_JOB_TYPES, ...editing.types, now])).filter(Boolean);
  const words = typed.replace(/\s+/g, ' ').trim(), low = words.toLowerCase();
  const found = all.filter(type => !low || type.toLowerCase().includes(low) || tr(type).toLowerCase().includes(low));
  const fresh = Boolean(words) && Boolean(editing.onAddType) && !all.some(type => type.toLowerCase() === low || tr(type).toLowerCase() === low);
  const take = (type: string) => { close(); if (type !== now) apply({ type }, tr("บันทึกประเภทงานแล้ว")); };
  const add = () => { editing.onAddType?.(words); take(words); };
  return (
    <>
      <FieldButton label={tr("ประเภทงาน: {0}", tr(now))} anchor={anchor} setAnchor={next => (next ? setAnchor(next) : close())}>{job.type ? tr(now) : <span className="wb-field-none">{tr(NO_TYPE)}</span>}</FieldButton>
      <Choices anchor={anchor} onClose={close} label={tr("เลือกประเภทงาน")} phone={phone}>
        <div className="wb-menu">
          <label className="wb-menu-find"><Search aria-hidden="true" />
            <input autoFocus={!phone} value={typed} maxLength={60} autoComplete="off" enterKeyHint="done" aria-label={tr("ค้นหาหรือพิมพ์ประเภทใหม่")} placeholder={tr("ค้นหาหรือพิมพ์ประเภทใหม่")} onChange={event => setTyped(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && words) { event.preventDefault(); if (fresh && !found.length) add(); else if (found.length) take(found.find(type => type.toLowerCase() === low) ?? found[0]); } }} /></label>
          <ul>
            {found.map(type => <li key={type}><button type="button" className="wb-option" aria-pressed={type === now} onClick={() => take(type)}><span className="truncate">{tr(type)}</span>{type === now && <Check aria-hidden="true" />}</button></li>)}
            {fresh && <li><button type="button" className="wb-option" onClick={add}><span className="wb-option-add">{tr("เพิ่ม")}</span><span className="truncate">{words}</span></button></li>}
          </ul>
        </div>
      </Choices>
    </>
  );
}

function RateField({ job, apply, phone }: { job: Job; apply: Apply; phone: boolean }) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [typed, setTyped] = React.useState('');
  const [problem, setProblem] = React.useState<string | null>(null);
  const close = () => { setAnchor(null); setTyped(''); setProblem(null); };
  const now = job.whtRate || 0;
  const words = (rate: number) => (rate > 0 ? `${rate}%` : tr("ไม่หัก"));
  const take = (rate: number) => {
    if (rate === now) { close(); return; }
    const edit = moneyEdit(job, { whtRate: rate });
    if (edit.problem) { setProblem(moneyProblem(edit.problem, job)); return; }
    close();
    apply(edit.patch, tr("บันทึกหัก ณ ที่จ่ายแล้ว"));
  };
  const said = now > 0 ? <>{words(now)}<small>{tr("รับสุทธิ {0}", formatCurrency(jobNetReceivable(job)))}</small></> : <span className="wb-field-none">{words(0)}</span>;
  if (hasInstallments(job)) return <div className="wb-still"><span>{said}</span></div>;
  return (
    <>
      <FieldButton label={tr("หัก ณ ที่จ่าย: {0}", words(now))} anchor={anchor} setAnchor={next => (next ? setAnchor(next) : close())}>{said}</FieldButton>
      <Choices anchor={anchor} onClose={close} label={tr("อัตราหัก ณ ที่จ่าย")} phone={phone}>
        <div className="wb-menu">
          <ul>{[...new Set([...WHT_PRESET_RATES, now])].map(rate => <li key={rate}><button type="button" className="wb-option" aria-pressed={rate === now} onClick={() => take(rate)}>{words(rate)}{rate === now && <Check aria-hidden="true" />}</button></li>)}</ul>
          <form className="wb-rate" onSubmit={event => { event.preventDefault(); event.stopPropagation(); take(typed.trim() ? Number(typed) : NaN); }}>
            <label><span>{tr("อัตราอื่น")}</span><NumberInput data-not-money value={typed} onChange={next => { setTyped(next); setProblem(null); }} maxDecimals={2} maxIntegerDigits={3} allowNegative={false} aria-label={tr("อัตราหัก ณ ที่จ่าย (%)")} /><span aria-hidden="true">%</span></label>
            <button type="submit" className="wb-btn" disabled={!typed.trim()}>{tr("ใช้")}</button>
          </form>
          <Problem text={problem} />
        </div>
      </Choices>
    </>
  );
}

/** A day shown in words, changed with the device's own calendar. */
export function DayField({ value, label, onSet, onClear, line = false, children }: {
  value: string; label: string; onSet: (date: string) => void; onClear?: () => void;
  /** On a job's page rather than in a cell of the table. */
  line?: boolean; children: React.ReactNode;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const [typed, setTyped] = React.useState(value);
  React.useEffect(() => setTyped(value), [value]);
  const keep = React.useRef(() => {});
  keep.current = () => { if (/^20\d{2}-\d{2}-\d{2}$/.test(typed) && typed !== value) onSet(typed); };
  // Typed with the keys, a day passes through others on the way (month 1, then 12): it is kept once the typing rests, or
  // the field is left.
  React.useEffect(() => { if (typed === value) return; const rest = window.setTimeout(() => keep.current(), 700); return () => window.clearTimeout(rest); }, [typed, value]);
  React.useEffect(() => () => keep.current(), []);
  return (
    <div className={line ? 'wb-dayline' : 'contents'}>
      <span className={`wb-datefield${line ? ' is-line' : ''}`}>
        {children}
        <input ref={input} type="date" value={typed} aria-label={label}
          onClick={() => { try { input.current?.showPicker?.(); } catch { /* the field still takes a typed day */ } }}
          onChange={event => setTyped(event.target.value)} onBlur={() => (typed ? keep.current() : setTyped(value))} />
      </span>
      {line && onClear && value && <button type="button" className="wb-iconbtn" onClick={onClear} aria-label={tr("เอาวันออก")} title={tr("เอาวันออก")}><X aria-hidden="true" /></button>}
    </div>
  );
}

function PaymentField({ job, apply, phone }: { job: Job; apply: Apply; phone: boolean }) {
  const [open, setOpen] = React.useState(false);
  const payment = paymentOf(job), net = jobNetReceivable(job), parts = job.installments ?? [];
  const said = payment === 'paid' ? <span className="wb-paid"><Check aria-hidden="true" />{tr("รับเงินครบ")}</span> : <span>{tr("รับแล้ว {0} จาก {1}", formatCurrency(job.received || 0), formatCurrency(net))}</span>;
  if (parts.length) return <div className="wb-still"><span>{said}</span><small>{tr("แบ่ง {0} งวด รับเงินแต่ละงวดได้ในหน้างาน", parts.length)}</small></div>;
  if (payment === 'paid') return <div className="wb-still"><span>{said}</span></div>;
  return (
    <div className="wb-payline">
      {/* A phone's sheet has both amounts just above. */}
      {!phone && said}
      <button type="button" className="wb-btn" onClick={() => setOpen(true)}>{tr("บันทึกรับเงิน")}</button>
      <JobPaymentDialog job={open ? job : null} initialMode="full" allowPartial={payment === 'unpaid'} onClose={() => setOpen(false)} onConfirm={(patch, words) => { setOpen(false); apply(patch, words); }} />
    </div>
  );
}

/**
 * การรับเงิน in a cell of the table (owner, 2026-12-19: "ต้องทำให้มันแก้ได้") and on a card of the board ("ไม่อยากกดเข้าไปเปลี่ยน ... กดเปลี่ยนได้เลย
 * ทันที"): the ways it can stand. All of it in is recorded at once, today, and moves no job; another day, or a part of it, is asked for.
 * What is recorded at once can be undone.
 */
export function PaymentCell({ job, onSave, onOpen, onExtras, chip = false, phone = false, children }: {
  job: Job; onSave: (patch: Partial<Job>, words: string, undo?: boolean) => void;
  /** On a card; on a phone's card the list is a sheet. */
  chip?: boolean; phone?: boolean;
  /** The instalments are received one by one, on the job itself. */
  onOpen: () => void; children: React.ReactNode;
  /** คิดเงินเพิ่ม, where the job's money already is (owner, 2026-12-19: "มันต้องเข้ามาหลายขั้นตอน"). */
  onExtras?: () => void;
}) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [paying, setPaying] = React.useState<PaymentMode | null>(null);
  const payment = paymentOf(job), parts = hasInstallments(job), label = tr("การรับเงินของ {0}", job.name);
  const close = () => setAnchor(null);
  const ask = (mode: PaymentMode) => { close(); setPaying(mode); };
  const choice = (id: 'unpaid' | 'partial' | 'paid', words: React.ReactNode, run: () => void, aside?: string) => (
    <li><button type="button" className="wb-option" aria-pressed={payment === id} onClick={() => (payment === id ? close() : run())}><span>{words}</span>{aside && <small>{aside}</small>}{payment === id && <Check aria-hidden="true" />}</button></li>
  );
  const atOnce = (patch: Partial<Job> | null, words: string) => { close(); if (patch) onSave(patch, words, true); };
  const menu = (
    <div className={`wb-menu${phone ? ' is-touch' : ''}`}><ul>
      {choice('unpaid', tr("ยังไม่รับเงิน"), () => atOnce(unpaidEdit(job), tr("เปลี่ยนเป็นยังไม่รับเงินแล้ว")))}
      {payment !== 'paid' && choice('partial', payment === 'partial' ? tr("รับแล้ว {0}", formatCurrency(job.received || 0)) : tr("รับมัดจำ / บางส่วน"), () => ask('partial'))}
      {choice('paid', tr("รับเงินครบ"), () => atOnce(paidEdit(job, toLocalDateKey()), tr("รับเงินครบแล้ว")), payment === 'paid' ? undefined : tr("วันนี้"))}
      {payment !== 'paid' && <li><button type="button" className="wb-option" onClick={() => ask('full')}><span>{tr("รับเงินครบวันอื่น")}</span></button></li>}
      {onExtras && <li className="is-apart"><button type="button" className="wb-option" onClick={() => { close(); onExtras(); }}><CirclePlus className="wb-option-icon" aria-hidden="true" /><span>{tr("คิดเงินเพิ่ม")}</span>{extrasTotal(job) > 0 && <small>+{formatCurrency(extrasTotal(job))}</small>}</button></li>}
    </ul></div>
  );
  return (
    <>
      <button type="button" className={`wb-field ${chip ? 'is-chip' : 'is-cell'}${anchor ? ' is-open' : ''}`} aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={label} onClick={event => (parts ? onOpen() : setAnchor(anchor ? null : event.currentTarget))}>{children}<ChevronDown aria-hidden="true" /></button>
      {phone
        ? <Modal open={Boolean(anchor)} onClose={close} label={label} width={420}><div className="wb-pick is-touch"><h2>{tr("การรับเงิน")}</h2><p>{job.name}</p>{menu}</div></Modal>
        : <Anchored anchor={anchor} onClose={close} label={label} width={232}>{menu}</Anchored>}
      <JobPaymentDialog job={paying ? job : null} initialMode={paying ?? 'full'} allowPartial={payment === 'unpaid'} onClose={() => setPaying(null)} onConfirm={(patch, words) => { setPaying(null); onSave(patch, words); }} />
    </>
  );
}

const bangkokNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
const dayAfter = (key: string) => new Date(Date.parse(`${key}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const reminderWords = (job: Job) => {
  const date = dayKey(job.remindAt);
  return date ? `${safeFormatThaiDate(date)}${job.remindTime ? ` ${job.remindTime} ${tr("น.")} · ${tr(reminderKindWords(reminderKindOf(job), job.remindNote))}` : ''}` : null;
};

const NO_REMINDER: Partial<Job> = { remindAt: null, remindTime: null, remindKind: null, remindNote: null };
/** เตือนใน LINE: the form's own block, opened in the page under its row. */
function ReminderRow({ job, apply, editing, access, phone }: { job: Job; apply: Apply; editing: JobEditing; access: ReminderAccess; phone: boolean }) {
  const [open, setOpen] = React.useState(false);
  const said = reminderWords(job), inLine = access.line !== false;
  return (
    <>
      <PeekRow icon={BellRing} label={inLine ? tr("เตือนใน LINE") : tr("แจ้งเตือน")} clear={Boolean(said) && { label: tr("ยกเลิกการเตือน"), clears: true, run: () => { setOpen(false); apply(NO_REMINDER, tr("ยกเลิกการเตือนแล้ว")); } }}>
        <button type="button" className={`wb-field is-line${open ? ' is-open' : ''}`} aria-expanded={open} aria-label={inLine ? tr("เตือนใน LINE: {0}", said ?? tr("ไม่ได้ตั้ง")) : tr("แจ้งเตือน: {0}", said ?? tr("ไม่ได้ตั้ง"))} onClick={() => setOpen(!open)}>
          <span>{said ?? <span className="wb-field-empty"><Plus aria-hidden="true" />{tr("ตั้งเตือน")}</span>}</span><ChevronDown aria-hidden="true" />
        </button>
      </PeekRow>
      {open && <ReminderForm job={job} apply={apply} editing={editing} access={access} phone={phone} onDone={() => setOpen(false)} />}
    </>
  );
}

function ReminderForm({ job, apply, editing, access, phone, onDone }: { job: Job; apply: Apply; editing: JobEditing; access: ReminderAccess; phone: boolean; onDone: () => void }) {
  const today = toLocalDateKey(), had = dayKey(job.remindAt);
  const [date, setDate] = React.useState(had || today);
  const [time, setTime] = React.useState(had && job.remindTime ? job.remindTime : '');
  const [kind, setKind] = React.useState<ReminderKind>(reminderKindOf(job));
  const [note, setNote] = React.useState(job.remindNote ?? '');
  const [problem, setProblem] = React.useState<string | undefined>();
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, []);
  const used = editing.remindersUsed((date || today).slice(0, 7), job.id);
  const save = () => {
    const wrong = reminderError({ date, time, now: bangkokNow(), tier: access.tier, usedThisMonth: used });
    if (wrong) { setProblem(wrong); return; }
    apply({ remindAt: date, remindTime: time, remindKind: kind, remindNote: kind === 'other' ? note.trim() || null : null }, access.line === false ? tr("ตั้งเตือนแล้ว") : tr("ตั้งเตือนใน LINE แล้ว"));
    onDone();
  };
  const clear = () => { if (had) apply(NO_REMINDER, tr("ยกเลิกการเตือนแล้ว")); onDone(); };
  const changed = <T,>(set: (value: T) => void) => (value: T) => { set(value); setProblem(undefined); };
  return (
    <div ref={box} className="wb-remind" data-testid="job-reminder">
      <JobReminderField date={date} time={time} onDate={changed(setDate)} onTime={changed(setTime)} kind={kind} note={note} onKind={setKind} onNote={setNote} onClear={clear}
        access={access} usedThisMonth={used} deliveryDate={job.isPosted === false ? deliveryDayOf(job) || undefined : undefined} stacked={phone} error={problem} today={today} tomorrow={dayAfter(today)}
        inputClass={error => `h-11 rounded-[10px] border bg-brand-white px-3 text-sm pointer-coarse:text-base text-brand-text outline-none focus:border-[#E65F2B] dark:bg-neutral-950 ${error ? 'border-[#C43A3A]' : 'border-brand-border'}`} />
      <div className="wb-remind-do">
        <button type="button" className="wb-btn" onClick={onDone}>{tr("ยกเลิก")}</button>
        <button type="button" className="wb-btn is-strong" disabled={!date || !REMIND_TIME_PATTERN.test(time)} onClick={save}>{tr("บันทึกการเตือน")}</button>
      </div>
    </div>
  );
}

/** The job's facts. Without `editing` they are only read. */
export function JobFields({ job, editing, apply, phone = false, stage }: {
  job: Job; editing?: JobEditing; apply: Apply;
  /** A phone's sheet has the statuses and the amount above the rows. */
  phone?: boolean; stage?: React.ReactNode;
}) {
  const payment = paymentOf(job), parts = hasInstallments(job), post = deliveryDayOf(job), pay = dayKey(job.payDate);
  const open = job.isPosted === false;
  const still = (words: React.ReactNode) => <div className="wb-still"><span>{words || '—'}</span></div>;
  const none = (words: string) => <span className="wb-field-none">{words}</span>;
  const sendLabel = open ? tr("วันที่จะส่งงาน") : tr("วันส่งงาน");
  const setPost = (date: string) => { const patch = deliveryEdit(job, date); if (patch) apply(patch, date ? tr("บันทึกวันส่งงานแล้ว") : tr("เอาวันส่งงานออกแล้ว")); };
  const clear = (filled: unknown, label: string, patch: Partial<Job> | undefined, words: string): Removal | null => (editing && filled && patch ? { label, clears: true, run: () => apply(patch, words) } : null);
  const due = <>{pay ? safeFormatThaiDate(pay) : none(tr("ไม่มีกำหนด"))}{pay && post && (job.creditTerm ?? 0) > 0 && <small>{tr("เครดิต {0} วัน", job.creditTerm)}</small>}</>;
  return (
    <div className="wb-props">
      <PeekRow icon={User} label={tr("ลูกค้า")} clear={clear(job.client, tr("ล้างชื่อลูกค้า"), { client: '' }, tr("ล้างชื่อลูกค้าแล้ว"))}>{editing ? <ClientField job={job} apply={apply} /> : still(job.client)}</PeekRow>
      <PeekRow icon={Tag} label={tr("ประเภทงาน")} clear={clear(job.type && job.type !== NO_TYPE, tr("ล้างประเภทงาน"), { type: NO_TYPE }, tr("ล้างประเภทงานแล้ว"))}>{editing ? <TypeField job={job} apply={apply} editing={editing} phone={phone} /> : still(tr(job.type || NO_TYPE))}</PeekRow>
      {stage}
      <PeekRow icon={CalendarDays} label={sendLabel} ownButton clear={editing && open && post ? { label: tr("เอาวันออก"), clears: true, run: () => setPost('') } : null}>
        {editing ? (
          <DayField line value={post} label={sendLabel} onSet={setPost} onClear={open ? () => setPost('') : undefined}><span>{post ? safeFormatThaiDate(post) : none(tr("ไม่มีกำหนดส่ง"))}</span></DayField>
        ) : still(post && safeFormatThaiDate(post))}
      </PeekRow>
      {!phone && <PeekRow icon={CircleDollarSign} label={tr("มูลค่างาน")}>{editing ? <ValueField job={job} apply={apply} /> : still(formatCurrency(job.value || 0))}</PeekRow>}
      <div className="wb-extrasrow"><PeekRow icon={CirclePlus} label={tr("คิดเงินเพิ่ม")}><JobExtras job={job} apply={editing && apply} used={editing?.termsUsed} phone={phone} /></PeekRow></div>
      <PeekRow icon={Percent} label={tr("หัก ณ ที่จ่าย")} clear={clear(!parts && job.whtRate, tr("ล้างอัตราหัก ณ ที่จ่าย"), moneyEdit(job, { whtRate: 0 }).patch, tr("บันทึกหัก ณ ที่จ่ายแล้ว"))}>{editing ? <RateField job={job} apply={apply} phone={phone} /> : still(job.whtRate ? `${job.whtRate}%` : tr("ไม่หัก"))}</PeekRow>
      <PeekRow icon={Wallet} label={tr("การรับเงิน")}>{editing ? <PaymentField job={job} apply={apply} phone={phone} /> : still(tr("รับแล้ว {0} จาก {1}", formatCurrency(job.received || 0), formatCurrency(jobNetReceivable(job))))}</PeekRow>
      {payment === 'paid' ? !parts && (
        <PeekRow icon={CalendarCheck} label={tr("วันที่รับเงิน")}>
          {editing ? <DayField line value={pay} label={tr("วันที่รับเงิน")} onSet={date => { const patch = paidDayEdit(job, date); if (patch) apply(patch, tr("บันทึกวันที่รับเงินแล้ว")); }}><span>{pay ? safeFormatThaiDate(pay) : none(tr("ไม่มีวันที่"))}</span></DayField> : still(pay && safeFormatThaiDate(pay))}
        </PeekRow>
      ) : (
        <PeekRow icon={Clock} label={tr("ครบกำหนดรับเงิน")}>
          {editing && !parts ? <DayField line value={pay} label={tr("ครบกำหนดรับเงิน")} onSet={date => { const patch = dueEdit(job, date); if (patch) apply(patch, tr("บันทึกวันครบกำหนดแล้ว")); }}><span>{due}</span></DayField> : still(due)}
        </PeekRow>
      )}
      {editing?.reminder ? <ReminderRow job={job} apply={apply} editing={editing} access={editing.reminder} phone={phone} />
        : reminderWords(job) && <PeekRow icon={BellRing} label={tr("เตือนใน LINE")}>{still(reminderWords(job))}</PeekRow>}
      {editing?.columns && <ColumnRows job={job} tools={editing.columns} apply={apply} phone={phone} />}
    </div>
  );
}
