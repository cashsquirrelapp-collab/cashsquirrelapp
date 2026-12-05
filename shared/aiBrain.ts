// How far เลขากระรอก thinks on each plan (owner, 2026-12-05: "ความฉลาดของมันจะจำกัด อย่างเช่นฟรีความฉลาดจะอยู่ในระดับไหน
// ... พลัส ... โปร ... ให้มันต่างกัน", approved with: "สอดคล้องกับในไลน์ด้วย ... บันทึกรายรับรายจ่ายแล้วก็สลิป อย่าให้มันไป
// กระทบ"). Only the extra thinking is limited: analysis, research on the web, long chains of look-ups and how far back the
// chat is remembered. Recording income, expenses and slips, documents, edits and deletes (anything that changes data or
// comes with a file) work the same on every plan, in the app and in LINE.

export type BrainTier = 'free' | 'plus' | 'pro';

export interface Brain {
  /** Answers in โหมดคิดละเอียด (the smart model) for questions that only read, each calendar month; null = every time. */
  deepPerMonth: number | null;
  /** Look-up steps for one question that only reads. */
  steps: number;
  /** Earlier messages remembered for a question that only reads. */
  history: number;
  /** Web searches for one question about outside facts (tax rules, deadlines). */
  webSearches: number;
}

export const AI_BRAIN: Record<BrainTier, Brain> = {
  free: { deepPerMonth: 0, steps: 3, history: 6, webSearches: 0 },
  plus: { deepPerMonth: 30, steps: 6, history: 12, webSearches: 1 },
  pro: { deepPerMonth: null, steps: 10, history: 20, webSearches: 2 },
};

/** Work that changes data or comes with a file keeps the full settings on every plan. */
export const FULL_FOR_RECORDS = { steps: 8, history: 12 } as const;
