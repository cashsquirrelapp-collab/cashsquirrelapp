import React from 'react';
import { Plus, X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { COLUMN_LABEL_MAX, FORMULA_STEPS_MAX, JOB_FIGURES, formulaFigure, formulaValue, tidyFormula, type FormulaOp, type FormulaStep, type JobColumn, type JobFigure } from '../../../../shared/jobColumns';
import { formatCurrency } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import { tr, T } from '../../i18n/tr';

// A formula put together by choosing, one step a line (owner, 2026-12-23: "เพิ่มคอลัมน์สูตรตามงาน ... ยังใช้ไม่ได้จริง"): no signs to type and no names to
// remember. It opens on จำนวนเงิน × 10%, and one of the person's own jobs is worked out under it as they choose.

/** One line as it is being chosen: `of` is a figure's or a column's id, 'typed' for a number of their own, 'fresh' for a column made with it. */
export interface DraftStep { key: number; op: FormulaOp; of: string; typed: string; fresh: string }
let keys = 0;
const line = (op: FormulaOp, of: string, typed = ''): DraftStep => ({ key: keys += 1, op, of, typed, fresh: '' });
export const startDraft = (steps?: readonly FormulaStep[]): DraftStep[] => (steps?.length ? steps.map(step => (typeof step.of === 'number' ? line(step.op, 'typed', String(step.of)) : line(step.op, step.of))) : [line('+', 'value'), line('%', 'typed', '10')]);

const FIGURE_WORDS: Record<JobFigure, string> = { value: T("จำนวนเงิน"), net: T("ยอดหลังหักภาษี"), received: T("รับแล้ว"), pending: T("รอรับ"), parts: T("จำนวนงานย่อย") };
const OP_WORDS: Record<FormulaOp, string> = { '+': T("บวกเพิ่ม"), '-': T("หักออก"), '*': T("คูณ"), '/': T("หาร"), '%': T("คิด %") };
const OP_SIGNS: Record<FormulaOp, string> = { '+': '+', '-': '−', '*': '×', '/': '÷', '%': '×' };

/** The steps as chosen, or null while one of them is not finished. */
export function draftSteps(draft: readonly DraftStep[], columns: readonly JobColumn[]): (FormulaStep | { op: FormulaOp; fresh: string })[] | null {
  const steps = draft.map(item => (item.of === 'fresh' ? { op: item.op, fresh: item.fresh } : { op: item.op, of: item.of === 'typed' ? (item.typed.trim() ? Number(item.typed) : NaN) : item.of }));
  if (draft.some(item => item.of === 'fresh' && !item.fresh.trim())) return null;
  return steps.every(step => 'fresh' in step || tidyFormula([step], columns)) ? steps : null;
}

const plain = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** A figure of a job as it reads in a sum: baht for money, a plain number for the rest. */
const read = (job: Job, of: string | number, columns: readonly JobColumn[]) => {
  const value = formulaFigure(job, of) ?? 0;
  return typeof of !== 'number' && of !== 'parts' && columns.find(column => column.id === of)?.kind !== 'number' ? formatCurrency(value) : plain(value);
};
/** The formula in words, for the heading of its column: จำนวนเงิน × 10%. */
export function formulaWords(steps: readonly FormulaStep[] | undefined, columns: readonly JobColumn[]): string {
  return (steps ?? []).map((step, at) => {
    const name = typeof step.of === 'number' ? plain(step.of) : FIGURE_WORDS[step.of as JobFigure] ? tr(FIGURE_WORDS[step.of as JobFigure]) : columns.find(column => column.id === step.of)?.label ?? '';
    return `${at ? `${OP_SIGNS[step.op]} ` : ''}${name}${step.op === '%' ? '%' : ''}`;
  }).join(' ');
}

export function FormulaBuilder({ draft, onChange, as, onAs, columns, jobs, canMake = false }: {
  draft: DraftStep[]; onChange: (draft: DraftStep[]) => void; as: 'money' | 'number'; onAs: (as: 'money' | 'number') => void;
  columns: readonly JobColumn[]; jobs: readonly Job[]; /** A column of their own can be made from here (while the formula itself is new). */ canMake?: boolean;
}) {
  const figures = columns.filter(column => column.kind === 'money' || column.kind === 'number');
  const set = (key: number, change: Partial<DraftStep>) => onChange(draft.map(item => (item.key === key ? { ...item, ...change } : item)));
  const steps = draftSteps(draft, columns), sample = jobs.find(job => (job.value || 0) > 0);
  const answer = steps && sample ? formulaValue(sample, steps.map(step => ('fresh' in step ? { op: step.op, of: 0 } : step))) : null;
  return (
    <section className="wb-formula" data-testid="formula-builder">
      <ol>
        {draft.map((item, at) => (
          <li key={item.key}>
            {at > 0 && <select value={item.op} aria-label={tr("ขั้นที่ {0} ทำอะไร", at + 1)} className="is-op" onChange={event => set(item.key, { op: event.target.value as FormulaOp })}>{(Object.keys(OP_WORDS) as FormulaOp[]).map(op => <option key={op} value={op}>{tr(OP_WORDS[op])}</option>)}</select>}
            <select autoFocus={canMake && !at} value={item.of} aria-label={at ? tr("ขั้นที่ {0} ใช้ตัวเลขจากไหน", at + 1) : tr("เริ่มจากตัวเลขไหน")} onChange={event => set(item.key, { of: event.target.value })}>
              <optgroup label={tr("ตัวเลขของงาน")}>{JOB_FIGURES.map(figure => <option key={figure} value={figure}>{tr(FIGURE_WORDS[figure])}</option>)}</optgroup>
              {figures.length > 0 && <optgroup label={tr("คอลัมน์ของคุณ")}>{figures.map(column => <option key={column.id} value={column.id}>{column.label}</option>)}</optgroup>}
              <optgroup label={tr("อื่น ๆ")}><option value="typed">{item.of === 'typed' ? tr("ตัวเลข") : tr("ใส่ตัวเลขเอง")}</option>{canMake && <option value="fresh">{tr("สร้างช่องกรอกใหม่")}</option>}</optgroup>
            </select>
            {item.of === 'typed' && <span className="is-number"><NumberInput data-not-money value={item.typed} onChange={typed => set(item.key, { typed })} maxDecimals={2} allowNegative aria-label={tr("ตัวเลขของขั้นที่ {0}", at + 1)} placeholder="0" autoComplete="off" />{item.op === '%' && at > 0 && <i aria-hidden="true">%</i>}</span>}
            {at > 0 && <button type="button" className="wb-iconbtn" onClick={() => onChange(draft.filter(other => other.key !== item.key))} aria-label={tr("เอาขั้นที่ {0} ออก", at + 1)}><X aria-hidden="true" /></button>}
            {item.of === 'fresh' && <input className="is-fresh" value={item.fresh} maxLength={COLUMN_LABEL_MAX} autoComplete="off" aria-label={tr("ชื่อช่องกรอกใหม่")} placeholder={tr("ชื่อช่อง เช่น ต้นทุน")} onChange={event => set(item.key, { fresh: event.target.value })} />}
          </li>
        ))}
      </ol>
      <div className="wb-formula-foot">
        {draft.length < FORMULA_STEPS_MAX ? <button type="button" className="wb-addown" onClick={() => onChange([...draft, line('-', figures[0]?.id ?? (canMake ? 'fresh' : 'typed'))])}><Plus aria-hidden="true" />{tr("เพิ่มขั้น")}</button> : <span />}
        <div role="radiogroup" aria-label={tr("แสดงผลเป็น")}>
          {(['money', 'number'] as const).map(item => <button key={item} type="button" role="radio" aria-checked={as === item} onClick={() => onAs(item)}>{item === 'money' ? tr("จำนวนเงิน") : tr("ตัวเลข")}</button>)}
        </div>
      </div>
      {steps && sample && (
        <p className="wb-formula-sample" data-testid="formula-sample"><span>{sample.name}</span>
          <b>{steps.map((step, at) => `${at ? `${OP_SIGNS[step.op]} ` : ''}${'fresh' in step ? step.fresh.trim() : `${read(sample, step.of, columns)}${step.op === '%' ? '%' : ''}`}`).join(' ')} = {answer === null ? '–' : as === 'money' ? formatCurrency(answer) : plain(answer)}</b></p>
      )}
    </section>
  );
}
