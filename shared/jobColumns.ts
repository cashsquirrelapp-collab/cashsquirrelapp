import type { AppSettings, Job } from './types.js';
import { tidyStages, type WorkStage } from './workStages.js';

// The person's own columns (owner, 2026-12-19: "อยากให้มันครอบคลุมทุกอย่าง ... ไม่ว่าจะเป็นอสังหา ... สามารถ create วันกำหนดส่ง ลูกค้า ... สถานะรับค่าคอมมิชชัน
// ของ Shopee ทุกอย่างได้"): whatever a trade keeps about a job that the app has no field for. The list is the account's
// (settings.jobColumns), what each job holds is on the job (Job.fields, by the column's id). It starts empty: nothing is suggested.
// Money in them is a note of the person's own. It is never the job's price, never counted as income, and never taxed.

export type ColumnKind = 'text' | 'money' | 'number' | 'date' | 'choice' | 'check';
export const COLUMN_KINDS: readonly ColumnKind[] = ['text', 'money', 'number', 'date', 'choice', 'check'];
/** `kind` is chosen once: what the jobs hold under it would mean nothing in another. */
export interface JobColumn { id: string; label: string; kind: ColumnKind; /** What can be chosen, in the shape of a status so it is drawn and edited as one. */ options?: WorkStage[] }
export type FieldValue = string | number | boolean;

export const COLUMNS_MAX = 12;
export const COLUMN_LABEL_MAX = 40;
export const FIELD_TEXT_MAX = 500;
export const COLUMN_ID = /^cf-[a-z0-9]{4,20}$/;
/** A column taken out leaves its values on the jobs, so เลิกทำ brings them back: more of them than columns, but never without end. */
export const FIELDS_MAX = 60;

const clean = (label: unknown) => String(label ?? '').replace(/\s+/g, ' ').trim().slice(0, COLUMN_LABEL_MAX).trim();
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function tidyColumns(list: readonly Partial<JobColumn>[]): JobColumn[] {
  const seen = new Set<string>(), kept: JobColumn[] = [];
  for (const item of list) {
    const id = String(item?.id ?? ''), label = clean(item?.label), kind = item?.kind;
    if (!COLUMN_ID.test(id) || !label || seen.has(id) || !kind || !COLUMN_KINDS.includes(kind)) continue;
    seen.add(id);
    // A choice never holds money: only a status does.
    const options = kind === 'choice' ? tidyStages(item.options ?? []).map(({ id: own, label: words, tone }) => ({ id: own, label: words, tone })) : [];
    kept.push({ id, label, kind, ...(options.length ? { options } : {}) });
    if (kept.length === COLUMNS_MAX) break;
  }
  return kept;
}
export function jobColumnsOf(settings: Pick<AppSettings, 'jobColumns'> | null | undefined): JobColumn[] {
  return Array.isArray(settings?.jobColumns) ? tidyColumns(settings.jobColumns) : [];
}

/** A typed name as a new column, last. Null when empty, taken, or the list is full. */
export function withColumn(columns: readonly JobColumn[], typed: string, kind: ColumnKind, random: () => number = Math.random): JobColumn[] | null {
  const label = clean(typed);
  if (!label || columns.length >= COLUMNS_MAX || nameTaken(columns, label)) return null;
  let id = '';
  do id = `cf-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`; while (columns.some(column => column.id === id));
  return [...columns, { id, label, kind }];
}
export const nameTaken = (columns: readonly JobColumn[], typed: string, except?: string): boolean => columns.some(column => column.id !== except && column.label.toLowerCase() === clean(typed).toLowerCase());
export function editColumn(columns: readonly JobColumn[], id: string, change: { label?: string; options?: readonly WorkStage[] }): JobColumn[] {
  const label = clean(change.label);
  return columns.map(column => (column.id !== id ? column : { ...column, ...(label && !nameTaken(columns, label, id) ? { label } : {}), ...(change.options && column.kind === 'choice' ? { options: [...change.options] } : {}) }));
}
export function shiftColumn(columns: readonly JobColumn[], id: string, by: -1 | 1): JobColumn[] {
  const next = [...columns], at = next.findIndex(column => column.id === id), to = at + by;
  if (at < 0 || to < 0 || to >= next.length) return next;
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

/** What a job holds under a column, or null: a value of another shape, or a choice no longer on the list, is nothing. */
export function fieldOf(job: Pick<Job, 'fields'>, column: JobColumn): FieldValue | null {
  const value = job.fields?.[column.id];
  if (value === undefined || value === null || value === '') return null;
  if (column.kind === 'check') return value === true ? true : null;
  if (column.kind === 'money' || column.kind === 'number') return typeof value === 'number' && Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  if (column.kind === 'date') return DAY.test(value) ? value : null;
  return column.kind === 'choice' ? column.options?.some(option => option.id === value) ? value : null : value;
}
/** A job's values with one of them changed; null empties it. What is there under a column since taken out is kept while there is room. */
export function withField(job: Pick<Job, 'fields'>, columnId: string, value: FieldValue | null): Record<string, FieldValue> {
  const next = { ...job.fields };
  delete next[columnId];
  if (value !== null && value !== '' && value !== false) next[columnId] = typeof value === 'string' ? value.slice(0, FIELD_TEXT_MAX) : value;
  const ids = Object.keys(next);
  for (const id of ids.slice(0, Math.max(0, ids.length - FIELDS_MAX))) if (id !== columnId) delete next[id];
  return next;
}
export const columnUse = (jobs: readonly Job[], column: JobColumn): number => jobs.filter(job => fieldOf(job, column) !== null).length;
/** The money or the numbers of a column added up, over the jobs in sight. */
export const columnSum = (jobs: readonly Job[], column: JobColumn): number => Math.round(jobs.reduce((sum, job) => { const value = fieldOf(job, column); return typeof value === 'number' ? sum + value : sum; }, 0) * 100) / 100;

/** What a column is sorted by: a choice by its place on the list, a tick after no tick; null stays last. */
export function fieldOrder(job: Pick<Job, 'fields'>, column: JobColumn): string | number | null {
  const value = fieldOf(job, column);
  if (column.kind === 'check') return value ? 1 : 0;
  if (column.kind === 'choice') { const at = column.options?.findIndex(option => option.id === value) ?? -1; return at < 0 ? null : at; }
  return typeof value === 'boolean' ? null : value;
}


