import { DAY_MS } from './trial.js';

// The first week is for trying Krarok, not for buying it (owner, 2026-12-27: "อย่าเพิ่งแนะนำในช่วงต้นเลย ... เพิ่งบันทึกรายการแรกเอง
// ... เหมือนเรารีบขายของเกินไป ... ให้เขาใช้ไว้สักอาทิตย์หนึ่งก่อน"): until it is over, nothing offers Plus or Pro by itself, in LINE
// or in the app. A limit the person really reaches, and a question or a press about the plans, are answered as always.

export const FIRST_WEEK_MS = 7 * DAY_MS;

/** Whether an account that began then is still in its first week. No date reads as no: an older account is never a newcomer. */
export function inFirstWeek(since: string | number | Date | null | undefined, now: number = Date.now()): boolean {
  if (since === null || since === undefined || since === '') return false;
  const began = since instanceof Date ? since.getTime() : typeof since === 'number' ? since : Date.parse(since);
  return Number.isFinite(began) && now - began < FIRST_WEEK_MS;
}
