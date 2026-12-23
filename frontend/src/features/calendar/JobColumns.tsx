import React from 'react';
import { AlignLeft, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Calculator, CalendarDays, Check, ChevronDown, ChevronLeft, CircleDollarSign, CircleDot, Hash, MoreHorizontal, Plus, Search, SquareCheck, Trash2, X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { COLUMNS_MAX, COLUMN_KINDS, PART_COLUMNS_MAX, PART_COLUMN_KINDS, COLUMN_LABEL_MAX, FIELD_TEXT_MAX, columnSum, columnUse, editColumn, fieldOf, formulasOf, isMoney, nameTaken, shiftColumn, withColumn, withField, withFormula, type ColumnKind, type FieldValue, type JobColumn } from '../../../../shared/jobColumns';
import { STAGES_MAX, STAGE_LABEL_MAX, editStage, nextTone, withStage, type WorkStage } from '../../../../shared/workStages';
import { formatCurrency, safeFormatThaiDate } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import { Choices, DayField, useTyped, type Apply } from './JobFields';
import { PeekRow } from './CenterPeek';
import { FormulaBuilder, draftSteps, formulaWords, startDraft, type DraftStep } from './FormulaBuilder';
import { ToneGrid } from './StageMenu';
import { StageTag } from './StageTag';
import { useRemoval, type Removal } from './RemoveMenu';
import { tr, T } from '../../i18n/tr';
import './board.css';

// The person's own columns (shared/jobColumns.ts; owner, 2026-12-19: "อยากให้มันครอบคลุมทุกอย่าง"): made, named, moved and taken out where
// they are seen, in the tables of ตารางงาน and หน้างาน, on a job's page and in its form, so a phone, which has no table, has them too.

export interface ColumnNotice { title: string; message: string; action?: { label: string; onClick: () => void } }
export interface ColumnTools {
  columns: readonly JobColumn[];
  jobs: readonly Job[];
  onChange?: (columns: JobColumn[], notice?: ColumnNotice) => void;
  /** The columns of งานย่อย (settings.partColumns), `jobs` being the pieces of every job in the shape of one. */
  pieces?: boolean;
}
const roomFor = (tools: ColumnTools) => (tools.pieces ? PART_COLUMNS_MAX : COLUMNS_MAX);

const KIND_WORDS: Record<ColumnKind, string> = { text: T("ข้อความ"), money: T("จำนวนเงิน"), number: T("ตัวเลข"), date: T("วันที่"), choice: T("ตัวเลือก"), check: T("ช่องทำเครื่องหมาย"), formula: T("สูตรคำนวณ") };
const KIND_ICONS: Record<ColumnKind, React.ComponentType<{ className?: string }>> = { text: AlignLeft, money: CircleDollarSign, number: Hash, date: CalendarDays, choice: CircleDot, check: SquareCheck, formula: Calculator };
export const columnIcon = (column: JobColumn) => KIND_ICONS[column.kind];
export const isFigure = (column: JobColumn) => column.kind === 'money' || column.kind === 'number' || column.kind === 'formula';
const figure = (column: JobColumn, value: number) => (isMoney(column) ? formatCurrency(value) : value.toLocaleString('en-US', { maximumFractionDigits: 2 }));

/** What a job holds under a column, as words; empty when nothing. */
export function fieldWords(job: Job, column: JobColumn): string {
  const value = fieldOf(job, column);
  if (value === null) return '';
  if (typeof value === 'number') return figure(column, value);
  if (typeof value === 'boolean') return '✓';
  return column.kind === 'date' ? safeFormatThaiDate(value) : column.kind === 'choice' ? column.options?.find(option => option.id === value)?.label ?? '' : value;
}

interface FieldProps { job: Job; column: JobColumn; apply: Apply; tools: ColumnTools; /** In a table, naming the job it belongs to. */ cell?: boolean; phone?: boolean }

/** One value, typed or chosen where it is read. */
export function ColumnField(props: FieldProps) {
  const { job, column, apply, cell = false } = props;
  const typedIn = column.kind === 'text' || column.kind === 'number' || column.kind === 'money';
  const keep = (value: FieldValue | null) => apply({ fields: withField(job, column.id, value) }, typedIn ? '' : tr("บันทึก {0} แล้ว", column.label));
  const label = cell ? tr("{0} ของ {1}", column.label, job.name) : column.label, value = fieldOf(job, column);
  // Worked out, never typed: a formula left without one of its columns says to set it again.
  if (column.kind === 'formula') return (
    <output aria-live="off" className={`wb-own-result${cell ? ' is-cell' : ''}${value === null ? ' is-none' : ''}`} aria-label={label} title={formulaWords(column.formula, props.tools.columns) || undefined}>{typeof value === 'number' ? figure(column, value) : column.formula ? '–' : tr("กำหนดสูตรใหม่")}</output>
  );
  if (column.kind === 'check') return (
    <button type="button" role="checkbox" aria-checked={value === true} aria-label={label} className={`wb-own-check${cell ? ' is-cell' : ''}`} onClick={() => keep(value !== true)}><i><Check aria-hidden="true" /></i></button>
  );
  if (column.kind === 'date') return (
    <DayField line={!cell} value={typeof value === 'string' ? value : ''} label={label} onSet={keep} onClear={cell ? undefined : () => keep(null)}>
      <span className={value ? undefined : 'wb-field-none wb-own-none'}>{value ? safeFormatThaiDate(String(value)) : tr("ใส่วันที่")}</span>
    </DayField>
  );
  if (column.kind === 'choice') return <ChoiceField {...props} label={label} keep={keep} />;
  return <TypedField key={column.kind} {...props} label={label} keep={keep} />;
}

type Kept = FieldProps & { label: string; keep: (value: FieldValue | null) => void };

function TypedField({ job, column, label, keep, cell }: Kept) {
  const value = fieldOf(job, column), money = column.kind === 'money', plain = column.kind === 'text';
  const field = useTyped(value === null ? '' : String(value), typed => {
    const words = typed.replace(/\s+/g, ' ').trim(), next = !words ? null : plain ? words : Number(words);
    if (typeof next === 'number' && !Number.isFinite(next)) return tr("กรุณาระบุเป็นตัวเลข");
    if (next !== value) keep(next);
    return null;
  });
  const shared = { 'aria-label': label, 'aria-invalid': Boolean(field.problem), enterKeyHint: 'done' as const, autoComplete: 'off', onBlur: field.keep, onKeyDown: field.keys };
  if (plain) return <input {...shared} className={`wb-line${cell ? ' is-cell' : ''}`} value={field.typed} maxLength={FIELD_TEXT_MAX} title={cell ? field.typed : undefined} placeholder={tr("ใส่ข้อความ")} onChange={event => field.change(event.target.value)} />;
  const number = <NumberInput {...shared} data-not-money={money ? undefined : ''} className={cell ? 'wb-line is-cell is-num' : money ? undefined : 'wb-line'} value={field.typed} onChange={field.change} maxDecimals={2} allowNegative={!money} placeholder={money ? tr("ใส่จำนวนเงิน") : tr("ใส่ตัวเลข")} />;
  if (cell) return <span className="wb-cellmoney">{number}{field.typed && <span aria-hidden="true">{figure(column, Number(field.typed) || 0)}</span>}</span>;
  return money ? <label className="wb-line wb-moneyline"><span aria-hidden="true">฿</span>{number}</label> : number;
}

/** The choices of a column, each the person's own word on its colour: typed to find or to add, as a status is. */
function ChoiceField({ job, column, tools, label, keep, cell, phone = false }: Kept) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null), [typed, setTyped] = React.useState(''), [changing, setChanging] = React.useState<string | null>(null);
  const close = () => { setAnchor(null); setTyped(''); setChanging(null); };
  const take = useRemoval();
  const options = column.options ?? [], value = fieldOf(job, column), now = options.find(option => option.id === value);
  const words = typed.replace(/\s+/g, ' ').trim(), low = words.toLowerCase(), found = options.filter(option => !low || option.label.toLowerCase().includes(low));
  const same = options.find(option => option.label.toLowerCase() === low), fresh = Boolean(words && !same && tools.onChange && options.length < STAGES_MAX);
  const save = (next: readonly WorkStage[]) => tools.onChange?.(editColumn(tools.columns, column.id, { options: next }));
  const pick = (id: string) => { close(); if (id !== value) keep(id); };
  const add = () => { const made = withStage(options, words); if (!made) return; save(made.stages); pick(made.stage.id); };
  const used = (id: string) => tools.jobs.filter(item => item.fields?.[column.id] === id).length;
  const removal = (option: WorkStage): Removal | false => Boolean(tools.onChange) && {
    label: tr("ลบตัวเลือก"), always: used(option.id) > 0, ask: tools.pieces ? tr("ต้องการลบ {0} หรือไม่ งานย่อย {1} รายการที่ใช้ตัวเลือกนี้จะไม่มีข้อมูลในคอลัมน์นี้", option.label, used(option.id)) : tr("ต้องการลบ {0} หรือไม่ งาน {1} รายการที่ใช้ตัวเลือกนี้จะไม่มีข้อมูลในคอลัมน์นี้", option.label, used(option.id)), run: () => save(options.filter(item => item.id !== option.id)),
  };
  const open = options.find(option => option.id === changing);
  return (
    <>
      <button type="button" className={`wb-field${cell ? ' is-cell' : ' is-line'}${anchor ? ' is-open' : ''}`} aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={now ? `${label}: ${now.label}` : label} onClick={event => (anchor ? close() : setAnchor(event.currentTarget))}>
        {now ? <StageTag stage={now} /> : <span className={`wb-field-empty${cell ? ' wb-own-none' : ''}`}><Plus aria-hidden="true" />{tr("เลือก")}</span>}<ChevronDown aria-hidden="true" />
      </button>
      <Choices anchor={anchor} onClose={close} label={column.label} phone={phone}>
        {open ? <ChoiceEdit key={open.id} option={open} onBack={() => setChanging(null)} onSave={change => save(editStage(options, open.id, change))} /> : (
          <div className={`wb-menu${phone ? ' is-touch' : ''}`}>
            <label className="wb-menu-find"><Search aria-hidden="true" />
              <input autoFocus={!phone || !options.length} value={typed} maxLength={STAGE_LABEL_MAX} autoComplete="off" enterKeyHint="done" aria-label={tr("ค้นหาหรือพิมพ์ตัวเลือกใหม่")} placeholder={tr("ค้นหาหรือพิมพ์ตัวเลือกใหม่")} onChange={event => setTyped(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && words) { event.preventDefault(); if (same) pick(same.id); else if (fresh) add(); else if (found[0]) pick(found[0].id); } }} /></label>
            {!options.length && !words && <p className="wb-menu-hint">{tools.pieces ? tr("พิมพ์เพื่อเพิ่มตัวเลือกใหม่ ใช้ร่วมกันได้ในงานย่อยทั้งหมด") : tr("พิมพ์เพื่อเพิ่มตัวเลือกใหม่ ใช้ร่วมกันได้ในทุกงาน")}</p>}
            <ul>
              {found.map(option => (
                <li key={option.id} {...take.rightClick(option.label, () => [removal(option)])}>
                  <button type="button" className="wb-option" aria-pressed={option.id === value} onClick={() => pick(option.id)}><StageTag stage={option} />{option.id === value && <Check aria-hidden="true" />}</button>
                  {tools.onChange && <button type="button" className="wb-iconbtn" onClick={() => setChanging(option.id)} aria-label={tr("แก้ไขตัวเลือก {0}", option.label)}><MoreHorizontal aria-hidden="true" /></button>}
                  {take.x(tr("ลบ {0}", option.label), removal(option))}
                </li>
              ))}
              {fresh && <li><button type="button" className="wb-option" onClick={add}><span className="wb-option-add">{tr("เพิ่ม")}</span><StageTag stage={{ id: 'new', label: words, tone: nextTone(options) }} /></button></li>}
            </ul>
            {now && !words && <button type="button" className="wb-menu-none" onClick={() => { close(); keep(null); }}><X aria-hidden="true" />{tr("ไม่เลือก")}</button>}
            {take.menu}
          </div>
        )}
      </Choices>
    </>
  );
}

function ChoiceEdit({ option, onBack, onSave }: { option: WorkStage; onBack: () => void; onSave: (change: { label?: string; tone?: number }) => void }) {
  const [label, setLabel] = React.useState(option.label);
  const rename = () => { if (label.trim() && label.trim() !== option.label) onSave({ label }); };
  return (
    <div className="wb-edit">
      <div className="wb-edit-top">
        <button type="button" className="wb-iconbtn" onClick={() => { rename(); onBack(); }} aria-label={tr("กลับ")}><ChevronLeft aria-hidden="true" /></button>
        <input value={label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อตัวเลือก")} onChange={event => setLabel(event.target.value)} onBlur={rename} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); rename(); onBack(); } }} />
      </div>
      <p className="wb-menu-hint">{tr("สีของตัวเลือก")}</p>
      <ToneGrid tone={option.tone ?? 0} onPick={tone => onSave({ label, tone })} />
    </div>
  );
}

/** A new column: its name, and what it holds. */
function ColumnForm({ tools, onDone }: { tools: ColumnTools; onDone: () => void }) {
  const [label, setLabel] = React.useState(''), [kind, setKind] = React.useState<ColumnKind>('text');
  const [draft, setDraft] = React.useState<DraftStep[]>(() => startDraft()), [as, setAs] = React.useState<'money' | 'number'>('money');
  const steps = kind === 'formula' ? draftSteps(draft, tools.columns) : null;
  const taken = nameTaken(tools.columns, label), next = kind === 'formula' ? steps && withFormula(tools.columns, label, steps, as) : withColumn(tools.columns, label, kind);
  return (
    <form className={`wb-colform${kind === 'formula' ? ' is-formula' : ''}`} data-testid="new-column" onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (!next) return; tools.onChange?.(next); onDone(); }}>
      <input autoFocus value={label} maxLength={COLUMN_LABEL_MAX} autoComplete="off" enterKeyHint="done" aria-label={tr("ชื่อคอลัมน์")} placeholder={kind === 'formula' ? tr("ชื่อคอลัมน์ เช่น กำไรต่องาน") : tools.pieces ? tr("ชื่อคอลัมน์ เช่น ผู้รับผิดชอบ") : tr("ชื่อคอลัมน์ เช่น ค่าคอมมิชชัน")} onChange={event => setLabel(event.target.value)} />
      {label.trim() && taken && <p role="alert" className="wb-problem">{tr("มีคอลัมน์ชื่อนี้อยู่แล้ว")}</p>}
      {kind === 'formula' ? (
        // The other kinds step aside: the panel is short, and the formula is what is being made.
        <p className="wb-colform-kind"><Calculator aria-hidden="true" /><b>{tr("สูตรคำนวณ")}</b><button type="button" onClick={() => setKind('text')}>{tr("เปลี่ยนประเภท")}</button></p>
      ) : <div role="radiogroup" aria-label={tr("ประเภทข้อมูลของคอลัมน์")}>
        {(tools.pieces ? PART_COLUMN_KINDS : COLUMN_KINDS).map(item => { const Icon = KIND_ICONS[item]; return <button key={item} type="button" role="radio" aria-checked={item === kind} className={item === 'formula' ? 'is-wide' : undefined} onClick={() => setKind(item)}><Icon aria-hidden="true" />{tr(KIND_WORDS[item])}{item === 'formula' && <small>{tr("คำนวณอัตโนมัติทุกงาน")}</small>}</button>; })}
      </div>}
      {kind === 'formula' && <FormulaBuilder draft={draft} onChange={setDraft} as={as} onAs={setAs} columns={tools.columns} jobs={tools.jobs} canMake={tools.columns.length < COLUMNS_MAX - 1} />}
      {kind === 'formula' && <p className="wb-menu-hint">{tr("คำนวณตามลำดับจากบนลงล่าง ไม่รวมในมูลค่างานและรายได้")}</p>}
      {kind === 'money' && <p className="wb-menu-hint">{tr("ใช้เพื่ออ้างอิงเท่านั้น ไม่รวมในมูลค่างานและรายได้")}</p>}
      {kind === 'choice' && <p className="wb-menu-hint">{tools.pieces ? tr("กำหนดตัวเลือกได้จากช่องนี้ในแต่ละงานย่อย") : tr("กำหนดตัวเลือกได้จากช่องนี้ในแต่ละงาน")}</p>}
      {tools.pieces && <p className="wb-menu-hint">{tr("คอลัมน์นี้จะแสดงในงานย่อยของทุกงาน")}</p>}
      <button type="submit" className="wb-btn is-strong" disabled={!next}>{tr("เพิ่มคอลัมน์")}</button>
    </form>
  );
}

/** + at the end of a table's columns, or under the facts on a job's page. */
export function AddColumn({ tools, phone = false, icon = false }: { tools: ColumnTools; phone?: boolean; /** Only the +, where the columns already say what it adds. */ icon?: boolean }) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  if (!tools.onChange) return null;
  const full = tools.columns.length >= roomFor(tools), words = full ? tr("เพิ่มได้ไม่เกิน {0} คอลัมน์", roomFor(tools)) : tr("เพิ่มคอลัมน์");
  return (
    <>
      <button type="button" className={`wb-addown${icon ? ' is-icon' : ''}`} disabled={full} aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={tr("เพิ่มคอลัมน์")} title={words} onClick={event => { event.stopPropagation(); setAnchor(anchor ? null : event.currentTarget); }}><Plus aria-hidden="true" />{!icon && words}</button>
      <Choices anchor={anchor} onClose={close} label={tr("เพิ่มคอลัมน์")} phone={phone}><ColumnForm tools={tools} onDone={close} /></Choices>
    </>
  );
}

/** ··· on a column: its name, its place, taking it out. What the jobs held in it is kept, so เลิกทำ brings all of it back. */
export function ColumnMenu({ column, tools, phone = false }: { column: JobColumn; tools: ColumnTools; phone?: boolean }) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  if (!tools.onChange) return null;
  const title = tr("แก้ไขคอลัมน์ {0}", column.label);
  return (
    <>
      <button type="button" className="wb-iconbtn wb-own-more" aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={title} title={tr("เปลี่ยนชื่อ ลำดับ หรือลบ")} onClick={event => { event.preventDefault(); event.stopPropagation(); setAnchor(anchor ? null : event.currentTarget); }}><MoreHorizontal aria-hidden="true" /></button>
      <Choices anchor={anchor} onClose={close} label={title} phone={phone}><ColumnEdit column={column} tools={tools} phone={phone} onDone={close} /></Choices>
    </>
  );
}

function ColumnEdit({ column, tools, phone, onDone }: { column: JobColumn; tools: ColumnTools; phone: boolean; onDone: () => void }) {
  const [label, setLabel] = React.useState(column.label), [sure, setSure] = React.useState(false);
  const [draft, setDraft] = React.useState<DraftStep[]>(() => startDraft(column.formula)), as = column.as ?? 'money';
  // A formula is kept as soon as it can be worked out, as the rest of the page is.
  const redraw = (next: DraftStep[]) => { setDraft(next); const steps = draftSteps(next, tools.columns); if (steps) tools.onChange?.(editColumn(tools.columns, column.id, { formula: steps.flatMap(step => ('of' in step ? [step] : [])) })); };
  const latest = React.useRef({ label, column, tools });
  latest.current = { label, column, tools };
  const gone = React.useRef(false);
  const named = () => { const now = latest.current; return editColumn(now.tools.columns, now.column.id, { label: now.label }); };
  const rename = React.useCallback(() => { const now = latest.current; if (!gone.current && now.label.trim() && now.label.trim() !== now.column.label) now.tools.onChange?.(named()); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => rename, [rename]);
  const at = tools.columns.findIndex(item => item.id === column.id), ask = columnAsk(tools, column), taken = nameTaken(tools.columns, label, column.id);
  const shift = (by: -1 | 1) => { gone.current = true; tools.onChange?.(shiftColumn(named(), column.id, by)); onDone(); };
  const remove = () => { gone.current = true; removeColumn(tools, column); onDone(); };
  return (
    <div className="wb-edit">
      <div className="wb-edit-top"><input value={label} maxLength={COLUMN_LABEL_MAX} aria-label={tr("ชื่อคอลัมน์")} aria-invalid={taken} onChange={event => setLabel(event.target.value)} onBlur={rename} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); rename(); onDone(); } }} /></div>
      {taken ? <p role="alert" className="wb-problem">{tr("มีคอลัมน์ชื่อนี้อยู่แล้ว")}</p> : <p className="wb-menu-hint">{column.kind === 'formula' ? tr("คำนวณตามลำดับจากบนลงล่าง ไม่รวมในมูลค่างานและรายได้") : tr("ประเภทข้อมูล: {0}", tr(KIND_WORDS[column.kind]))}</p>}
      {column.kind === 'formula' && <FormulaBuilder draft={draft} onChange={redraw} as={as} onAs={next => tools.onChange?.(editColumn(tools.columns, column.id, { as: next }))} columns={tools.columns} jobs={tools.jobs} />}
      <div className="wb-edit-foot">
        {tools.columns.length > 1 && <>
          <button type="button" disabled={at <= 0} onClick={() => shift(-1)}>{phone ? <ArrowUp aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}{phone ? tr("เลื่อนขึ้น") : tr("เลื่อนไปทางซ้าย")}</button>
          <button type="button" disabled={at >= tools.columns.length - 1} onClick={() => shift(1)}>{phone ? <ArrowDown aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}{phone ? tr("เลื่อนลง") : tr("เลื่อนไปทางขวา")}</button>
        </>}
        {!sure ? <button type="button" className="is-danger" onClick={() => (ask ? setSure(true) : remove())}><Trash2 aria-hidden="true" />{tr("ลบคอลัมน์")}</button> : (
          <div className="wb-sure" role="alert">
            <p>{ask}</p>
            <div><button type="button" onClick={() => setSure(false)}>{tr("ยกเลิก")}</button><button type="button" className="is-danger" onClick={remove}>{tr("ลบคอลัมน์")}</button></div>
          </div>
        )}
      </div>
    </div>
  );
}
/** What goes with a column: what the jobs hold in it, and the formulas that count with it. Nothing to ask when neither. */
function columnAsk(tools: ColumnTools, column: JobColumn): string | undefined {
  const used = columnUse(tools.jobs, column), formulas = formulasOf(tools.columns, column.id).map(item => item.label).join(', ');
  return [formulas && tr("สูตร {0} อ้างอิงคอลัมน์นี้ หากลบต้องกำหนดสูตรใหม่", formulas), used > 0 && (tools.pieces ? tr("คอลัมน์นี้มีข้อมูลใน {0} งานย่อย ต้องการลบหรือไม่ รายการงานย่อยจะยังคงอยู่ครบถ้วน", used) : tr("คอลัมน์นี้มีข้อมูลใน {0} งาน ต้องการลบหรือไม่ รายการงานจะยังคงอยู่ครบถ้วน", used))].filter(Boolean).join(' ') || undefined;
}
function removeColumn(tools: ColumnTools, column: JobColumn) {
  const before = [...tools.columns];
  tools.onChange?.(before.filter(item => item.id !== column.id), {
    title: tr("ลบคอลัมน์แล้ว"), message: column.label,
    action: { label: tr("เลิกทำ"), onClick: () => tools.onChange?.(before, { title: tr("นำคอลัมน์กลับมาแล้ว"), message: column.label }) },
  });
}
/** The same, from a right click on its heading or its ✕. */
export function columnRemoval(tools: ColumnTools, column: JobColumn): Removal | false {
  const ask = columnAsk(tools, column);
  return Boolean(tools.onChange) && { label: tr("ลบคอลัมน์"), always: Boolean(ask), ask, run: () => removeColumn(tools, column) };
}
/** Emptying one cell, from a right click on it. */
export function fieldRemoval(job: Job, column: JobColumn, apply: Apply): Removal | false {
  return column.kind !== 'formula' && fieldOf(job, column) !== null && { label: tr("ล้าง {0}", column.label), clears: true, run: () => apply({ fields: withField(job, column.id, null) }, tr("ล้าง {0} แล้ว", column.label)) };
}

/** The total of a money or number column, beside its name. */
export function ColumnSum({ column, jobs }: { column: JobColumn; jobs: readonly Job[] }) {
  const sum = isFigure(column) ? columnSum(jobs, column) : 0;
  return sum ? <small className="wb-own-sum">{tr("รวม {0}", figure(column, sum))}</small> : null;
}

/** The person's columns on a job's page, a line each after its own facts. */
export function ColumnRows({ job, tools, apply, phone = false }: { job: Job; tools: ColumnTools; apply: Apply; phone?: boolean }) {
  return (
    <>
      {tools.columns.map(column => (
        <PeekRow key={column.id} icon={columnIcon(column)} label={column.label} more={<ColumnMenu column={column} tools={tools} phone={phone} />} ownButton={column.kind === 'date' || column.kind === 'check'} clear={fieldRemoval(job, column, apply)}>
          <ColumnField job={job} column={column} apply={apply} tools={tools} phone={phone} />
        </PeekRow>
      ))}
      <AddColumn tools={tools} phone={phone} />
    </>
  );
}
