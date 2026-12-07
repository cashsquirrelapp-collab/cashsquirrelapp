import type { Goal, GoalTransaction } from './types.js';
import { roundMoney } from './wht.js';

/**
 * Allocate each configured percentage as an absolute share of the available money. The shares
 * are rounded to whole baht with a deterministic largest-remainder pass, so e.g. 25% + 15% of
 * ฿5,150 allocates exactly 40% (฿2,060), not the whole ฿5,150. A full goal never makes another
 * goal exceed its configured share; money that is not allocated remains available.
 */
export function proportionalSplit(goals: Pick<Goal, 'id' | 'allocatedPercentage' | 'target' | 'current'>[], totalToSplit: number): { allocations: Record<string, number>; remainder: number } {
  const total = Number.isFinite(totalToSplit) ? Math.max(0, totalToSplit) : 0;
  const allocations = Object.fromEntries(goals.map(g => [g.id, 0])) as Record<string, number>;
  const candidates = goals.map(g => ({
    goal: g,
    pct: Math.min(100, Math.max(0, Number(g.allocatedPercentage) || 0)),
    capacity: Math.max(0, Number(g.target) - Number(g.current)),
  })).filter(row => row.pct > 0 && row.capacity > 0);

  const configuredPct = candidates.reduce((sum, row) => sum + row.pct, 0);
  if (total <= 0 || configuredPct <= 0) return { allocations, remainder: total };

  // The editor prevents totals over 100%; the scale is a final safety net for imported legacy
  // data so this helper can never allocate more money than is actually available.
  const scale = configuredPct > 100 ? 100 / configuredPct : 1;
  const plannedTotal = Math.floor((total * Math.min(100, configuredPct)) / 100 + Number.EPSILON);
  const shares = candidates.map(row => {
    const exact = total * ((row.pct * scale) / 100);
    const floored = Math.floor(exact + Number.EPSILON);
    return { ...row, exact, floored, fraction: exact - floored };
  });

  // First place each whole-baht quota. Target caps reduce that goal only; they do not silently
  // inflate another goal beyond its configured percentage.
  shares.forEach(row => {
    allocations[row.goal.id] = Math.min(row.capacity, row.floored);
  });

  // Whole-baht rounding can leave at most one baht per goal. Award those baht deterministically
  // by fractional remainder, then percentage and id so reordering the goals cannot change money.
  let roundingBaht = Math.max(0, plannedTotal - shares.reduce((sum, row) => sum + row.floored, 0));
  const roundingOrder = [...shares].sort((a, b) =>
    (b.fraction - a.fraction) || (b.pct - a.pct) || a.goal.id.localeCompare(b.goal.id)
  );
  for (const row of roundingOrder) {
    if (roundingBaht <= 0) break;
    if (row.fraction > 0 && row.capacity - allocations[row.goal.id] >= 1) {
      allocations[row.goal.id] += 1;
      roundingBaht -= 1;
    }
  }

  const allocated = Object.values(allocations).reduce((sum, amount) => sum + amount, 0);
  return { allocations, remainder: Math.max(0, total - allocated) };
}

// ---- The month-end split from the monthly report (owner, 2026-12-07: "ถ้ามีกำไรก็บอก ... จะจัดสรรใส่เป้าหมายไหม") ----
// The report for a month arrives on the 1st of the next one. Its แบ่งเข้าเป้าหมาย button splits what is still free of
// that month's profit by each goal's percentage, exactly as จัดสรร on the goals page does, and dates the deposits on the
// month's last day so they count against that month (the goals page reads deposits by their date).

export const MONTH_END_REASON = 'จัดสรรกำไรสุทธิประจำเดือน';

export function lastDayOfMonth(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthKey}-${String(day).padStart(2, '0')}`;
}

/** One deposit per goal per month: the id says which month it belongs to, so a second tap never adds it twice. */
export const monthEndTxId = (monthKey: string, goalId: string): string => `monthend-${monthKey}-${goalId}`.slice(0, 128);

/** Money already moved into goals out of that month's income (the goals page's own figure). */
export function allocatedInMonth(goals: Pick<Goal, 'history'>[], monthKey: string): number {
  return roundMoney(goals.reduce((sum, goal) => sum + (goal.history || [])
    .filter(tx => tx.type === 'deposit' && tx.deductedFromCash && tx.date?.slice(0, 7) === monthKey)
    .reduce((s, tx) => s + (Number(tx.amount) || 0), 0), 0));
}

export function monthEndSplitDone(goals: Pick<Goal, 'history'>[], monthKey: string): boolean {
  const prefix = `monthend-${monthKey}-`;
  return goals.some(goal => (goal.history || []).some(tx => tx.id?.startsWith(prefix)));
}

export interface MonthEndPlan {
  /** What is still free of the month's profit. */
  pool: number;
  allocations: Record<string, number>;
  total: number;
  remainder: number;
  /** Goals that have a percentage and room left. */
  ready: number;
  done: boolean;
}

export function monthEndPlan(goals: Goal[], netProfit: number, monthKey: string): MonthEndPlan {
  const done = monthEndSplitDone(goals, monthKey);
  const pool = Math.max(0, roundMoney(netProfit - allocatedInMonth(goals, monthKey)));
  const ready = goals.filter(goal => (Number(goal.allocatedPercentage) || 0) > 0 && Number(goal.current) < Number(goal.target)).length;
  const { allocations, remainder } = proportionalSplit(goals, done ? 0 : pool);
  const total = Object.values(allocations).reduce((sum, amount) => sum + amount, 0);
  return { pool, allocations, total, remainder: done ? pool : remainder, ready, done };
}

/** The goals that change, each with its deposit added (the same deposit จัดสรร on the goals page writes). */
export function applyMonthEndPlan(goals: Goal[], allocations: Record<string, number>, monthKey: string, now = new Date()): Goal[] {
  const date = lastDayOfMonth(monthKey);
  return goals.filter(goal => (allocations[goal.id] || 0) > 0).map(goal => {
    const amount = allocations[goal.id];
    const tx: GoalTransaction = { id: monthEndTxId(monthKey, goal.id), type: 'deposit', amount, date, reason: MONTH_END_REASON,
      createdAt: now.toISOString(), deductedFromCash: true };
    return { ...goal, current: roundMoney((Number(goal.current) || 0) + amount), history: [tx, ...(goal.history || [])] };
  });
}
