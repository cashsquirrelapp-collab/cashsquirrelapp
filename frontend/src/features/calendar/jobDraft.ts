import type { Job } from '../../../../shared/types';
import { calculatePayDate } from '../../../../shared/calendar';
import { NO_STAGE } from '../../../../shared/workStages';
import { dayKey } from '../jobs/jobFieldEdits';

// A job typed straight into ตารางงาน (owner, 2026-12-19: "เพิ่มงานได้ตรงนั้นเลย ไม่ต้องย้ายไปตรงงาน"): only its name is needed, the
// rest is filled in the row, or later in its cells. It is the job the form would save from the same words. Pure.

export interface JobDraft { name: string; client: string; value: string; date: string; stage: string | null }
export const emptyDraft = (stage: string | null = null): JobDraft => ({ name: '', client: '', value: '', date: '', stage });

const words = (typed: string, most: number) => typed.replace(/\s+/g, ' ').trim().slice(0, most).trim();

export function jobFromDraft(draft: JobDraft, todayKey: string): Omit<Job, 'id'> | null {
  const name = words(draft.name, 500);
  if (!name) return null;
  const typed = Number(draft.value), value = Number.isFinite(typed) && typed > 0 ? typed : 0;
  const date = dayKey(draft.date);
  return {
    name, type: 'ยังไม่ระบุ', client: words(draft.client, 200), value, received: 0, pending: value, status: 'pending', paymentStatus: 'unpaid',
    creditTerm: 0, excludeHolidays: false, postDate: date, startDate: todayKey, isPosted: false, payDate: calculatePayDate(date, 0, false) || null,
    note: '', whtRate: 0, whtAmount: 0, installments: [],
    ...(draft.stage && draft.stage !== NO_STAGE ? { workStage: draft.stage, workStageSent: false } : {}),
  };
}
