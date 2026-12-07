// How far a goal is, said the same way everywhere (the app's เลขา cards, LINE): "฿38,500 จาก ฿60,000 · 64%".
// Goals opened to every plan on 2026-12-07 (owner: "ทำเป้าหมายให้มันเสร็จ").

export const GOAL_PROGRESS_LABEL = 'ความคืบหน้า';

const baht = (amount: number) => `฿${Math.max(0, amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** 0-100, whole numbers; a goal without a target is 0. */
export function goalPercent(current: number, target: number): number {
  const now = Number(current) || 0;
  const goal = Number(target) || 0;
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((now / goal) * 100)));
}

export function goalProgressText(current: number, target: number): string {
  return `${baht(Number(current) || 0)} จาก ${baht(Number(target) || 0)} · ${goalPercent(current, target)}%`;
}

/** The figures back from goalProgressText, for drawing the bar. */
export function readGoalProgress(text: string): { current: string; target: string; percent: number } | null {
  const match = /^(฿[\d,.]+) จาก (฿[\d,.]+) · (\d{1,3})%$/.exec(text.trim());
  return match ? { current: match[1], target: match[2], percent: Math.min(100, Number(match[3])) } : null;
}
