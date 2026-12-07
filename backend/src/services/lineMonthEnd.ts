import type { Goal } from '../../../shared/types.js';
import { monthlyProfitSummary } from '../../../shared/monthlySummary.js';
import { applyMonthEndPlan, monthEndPlan, type MonthEndPlan } from '../../../shared/goalSplit.js';
import { goalProgressText } from '../../../shared/goalProgress.js';
import { formatMonthKey } from '../../../shared/calendar.js';
import type { LineMessage } from './line.js';
import { lineAppLink, lineCard, lineValueRow, LINE_CARD_COLORS as C } from './lineCards.js';
import { formatMonthlyMoney } from './lineCashSummary.js';
import { computeMonthlySummary, type ExpenseRow, type GoalRow, type JobRow, type MonthlySummary, type SettingsRow } from './monthlySummary.js';

// The month-end report for Pro (owner, 2026-12-07: "ทุกๆเดือนสิ้นเดือนก็จะรายงานว่ามีกำไรหรือขาดทุนเท่าไหร่ ... ถ้ามีกำไรก็บอก
// แล้วกำไรเท่าไหร่จะจัดสรรใส่เป้าหมายไหม ... ก็แล้วแต่เขา"; "จะรายงานก็เฉพาะโปรดิ"). It arrives on the 1st at 08:00 for the
// month before, with every record of that month in. Profit: how much, and the split by each goal's percentage with
// แบ่งเข้าเป้าหมาย / ไม่ต้อง. Loss: how much, and the biggest kind of spending. Rules only, no AI.

export const MONTH_GOAL_DATA = /^monthgoal:(split|skip):(\d{4}-(?:0[1-9]|1[0-2]))$/;
const MAX_GOAL_ROWS = 5;

type Button = { type: 'button'; style: 'primary' | 'secondary' | 'link'; height: 'sm'; color?: string; action: Record<string, unknown> };
const postback = (label: string, data: string, displayText: string, style: 'primary' | 'secondary'): Button =>
  ({ type: 'button', style, height: 'sm', ...(style === 'primary' ? { color: C.accent } : {}), action: { type: 'postback', label, data, displayText } });
const link = (target: { label: string; uri: string } | null | undefined, style: 'primary' | 'link' = 'link'): Button[] =>
  target ? [{ type: 'button', style, height: 'sm', color: C.accent, action: { type: 'uri', ...target } }] : [];

/** The kind of spending that took the most that month (name and amount), or null when nothing was logged. */
export function biggestSpending(expenses: ExpenseRow[]): { category: string; amount: number } | null {
  const totals = new Map<string, number>();
  for (const row of expenses) {
    const key = (row.category || 'อื่น ๆ').trim() || 'อื่น ๆ';
    totals.set(key, (totals.get(key) || 0) + (Number(row.amount) || 0));
  }
  const [top] = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  return top && top[1] > 0 ? { category: top[0], amount: top[1] } : null;
}

function goalRows(goals: Goal[], plan: MonthEndPlan) {
  const rows = goals.filter(goal => (plan.allocations[goal.id] || 0) > 0);
  return [
    ...rows.slice(0, MAX_GOAL_ROWS).map(goal => lineValueRow(`${goal.name} · ${goal.allocatedPercentage ?? 0}%`, formatMonthlyMoney(plan.allocations[goal.id]), { color: C.positive })),
    ...(rows.length > MAX_GOAL_ROWS ? [{ type: 'text', text: `และอีก ${rows.length - MAX_GOAL_ROWS} เป้าหมาย`, size: 'xs', color: C.muted, wrap: true }] : []),
    ...(plan.remainder > 0 ? [lineValueRow('คงเหลือ ไม่แบ่ง', formatMonthlyMoney(plan.remainder), { color: C.muted })] : []),
  ];
}

export function buildMonthEndCard(input: {
  monthKey: string; monthLabel: string; summary: MonthlySummary; goals: Goal[]; expenses: ExpenseRow[];
  /** The Excel file's link when it was uploaded, else the reports page. */ report: { label: string; uri: string } | null | undefined;
}): LineMessage {
  const { summary: s, monthKey, monthLabel } = input;
  const money = monthlyProfitSummary(s);
  const figures = [
    lineValueRow('รายรับ', formatMonthlyMoney(money.received), { color: C.positive, size: 'md' }),
    lineValueRow('รายจ่ายรวม', formatMonthlyMoney(money.totalExpense), { color: C.negative, size: 'md', caption: 'ประจำ + ทั่วไป' }),
  ];
  let metric: { label: string; value: string; note?: string; color?: string };
  let extra: unknown[] = [];
  let buttons: Button[];
  let alt: string;
  if (money.netProfit > 0) {
    const plan = monthEndPlan(input.goals, money.netProfit, monthKey);
    metric = { label: 'เดือนนี้มีกำไร', value: formatMonthlyMoney(money.netProfit), note: 'รายรับ − รายจ่าย', color: C.positive };
    if (plan.total > 0) {
      extra = [{ type: 'separator', color: C.border, margin: 'xl' },
        { type: 'text', text: 'แบ่งกำไรเข้าเป้าหมายตามสัดส่วนที่ตั้งไว้หรือไม่', size: 'sm', weight: 'bold', color: C.text, wrap: true, margin: 'lg' },
        { type: 'box', layout: 'vertical', spacing: 'sm', margin: 'md', contents: goalRows(input.goals, plan) }];
      buttons = [postback('แบ่งเข้าเป้าหมาย', `monthgoal:split:${monthKey}`, 'แบ่งกำไรเข้าเป้าหมาย', 'primary'),
        postback('ไม่ต้อง', `monthgoal:skip:${monthKey}`, 'ยังไม่แบ่งกำไร', 'secondary'), ...link(input.report)];
    } else {
      const why = plan.done || plan.pool <= 0 ? 'กำไรเดือนนี้แบ่งเข้าเป้าหมายครบแล้ว'
        : input.goals.length ? 'ยังไม่มีเป้าหมายที่ตั้งสัดส่วนไว้ ตั้งสัดส่วนแล้วแบ่งกำไรได้ในหน้าเป้าหมาย'
        : 'ตั้งเป้าหมายเก็บเงินไว้ แล้วแบ่งกำไรแต่ละเดือนเข้าเป้าหมายได้';
      extra = [{ type: 'separator', color: C.border, margin: 'xl' }, { type: 'text', text: why, size: 'xs', color: C.muted, wrap: true, margin: 'lg' }];
      buttons = [...link(lineAppLink('/split', input.goals.length ? 'ไปหน้าเป้าหมาย' : 'ตั้งเป้าหมาย'), 'primary'), ...link(input.report)];
    }
    alt = `สรุปเดือน${monthLabel}: กำไร ${formatMonthlyMoney(money.netProfit)}${plan.total > 0 ? ' · แบ่งเข้าเป้าหมายได้' : ''}`;
  } else if (money.netProfit < 0) {
    const top = biggestSpending(input.expenses);
    metric = { label: 'เดือนนี้ขาดทุน', value: formatMonthlyMoney(money.netProfit), note: 'รายจ่ายมากกว่ารายรับ', color: C.negative };
    extra = top ? [{ type: 'separator', color: C.border, margin: 'xl' }, { type: 'box', layout: 'vertical', margin: 'lg', contents: [
      lineValueRow(`จ่ายมากที่สุด · ${top.category}`, formatMonthlyMoney(top.amount), { color: C.negative })] }] : [];
    buttons = link(input.report, 'primary');
    alt = `สรุปเดือน${monthLabel}: ขาดทุน ${formatMonthlyMoney(-money.netProfit)}`;
  } else {
    metric = { label: 'เดือนนี้เท่าทุน', value: formatMonthlyMoney(0), note: 'รายรับเท่ากับรายจ่าย' };
    buttons = link(input.report, 'primary');
    alt = `สรุปเดือน${monthLabel}: เท่าทุน`;
  }
  const card = lineCard({ title: 'สรุปกำไรขาดทุนประจำเดือน', subtitle: monthLabel, compact: true, character: 'report', metric,
    body: [{ type: 'box', layout: 'vertical', spacing: 'sm', contents: figures }, ...extra], altText: alt });
  if (buttons.length) {
    (card as { contents: Record<string, unknown> }).contents.footer = { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: buttons };
  }
  return card;
}

export interface MonthGoalDeps {
  linked: (lineUserId: string) => Promise<string | null>;
  load: (userId: string) => Promise<{ user: { jobs?: unknown; expenses?: unknown; goals?: unknown; settings?: unknown }; versions: Record<string, number> }>;
  save: (userId: string, goals: Goal[], versions: Record<string, number>) => Promise<boolean>;
  now: () => Date;
}

const defaultDeps: MonthGoalDeps = {
  linked: async lineUserId => (await import('./lineSession.js')).linkedLineAccount(lineUserId),
  load: async userId => (await import('../ai/supabaseDb.js')).supabaseAssistantDb.loadAccount(userId) as never,
  save: async (userId, goals, versions) => {
    const [{ supabaseAssistantDb }, { proposalChanges }] = await Promise.all([import('../ai/supabaseDb.js'), import('../ai/proposals.js')]);
    const changes = goals.flatMap(goal => {
      const version = versions[`cashflow_goals:${goal.id}`];
      if (!Number.isInteger(version)) throw new Error('Missing goal version');
      return proposalChanges({ kind: 'goal_deposit', jobId: goal.id, record: goal as unknown as Record<string, unknown> }, version);
    });
    return supabaseAssistantDb.applyChanges(userId, changes);
  },
  now: () => new Date(),
};

const bangkokMonth = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 7);
const text = (words: string): LineMessage => ({ type: 'text', text: words });

/** แบ่งเข้าเป้าหมาย / ไม่ต้อง on the month-end card. Null when the tap is not one of these. */
export async function handleMonthGoalTap(lineUserId: string, data: string, deps: MonthGoalDeps = defaultDeps): Promise<LineMessage | null> {
  const match = MONTH_GOAL_DATA.exec(data);
  if (!match) return null;
  const [, action, monthKey] = match;
  const monthLabel = formatMonthKey(monthKey);
  if (action === 'skip') return text(`รับทราบครับ กำไรเดือน${monthLabel}ยังไม่แบ่งเข้าเป้าหมาย หากต้องการแบ่งภายหลัง กดแบ่งเข้าเป้าหมายในการ์ดนี้ได้อีกครั้ง`);
  // Only a month that has ended: its last day is the deposits' date.
  if (monthKey >= bangkokMonth(deps.now())) return null;
  const userId = await deps.linked(lineUserId);
  if (!userId) return null;
  const account = await deps.load(userId);
  const goals = (Array.isArray(account.user.goals) ? account.user.goals : []) as Goal[];
  const summary = computeMonthlySummary((account.user.jobs || []) as JobRow[], (account.user.expenses || []) as ExpenseRow[], goals as unknown as GoalRow[],
    (account.user.settings || {}) as SettingsRow, monthKey);
  const profit = monthlyProfitSummary(summary).netProfit;
  const plan = monthEndPlan(goals, profit, monthKey);
  if (plan.done) return text(`กำไรเดือน${monthLabel}แบ่งเข้าเป้าหมายไปแล้วครับ ดูยอดในแต่ละเป้าหมายได้ที่หน้าเป้าหมาย`);
  if (plan.total <= 0) {
    return text(profit <= 0 ? `เดือน${monthLabel}ไม่มีกำไรให้แบ่งครับ`
      : plan.pool <= 0 ? `กำไรเดือน${monthLabel}ถูกแบ่งเข้าเป้าหมายครบแล้วครับ`
      : 'ยังไม่มีเป้าหมายที่ตั้งสัดส่วนไว้ หรือเป้าหมายครบยอดแล้วครับ ตั้งสัดส่วนได้ในหน้าเป้าหมาย');
  }
  const changed = applyMonthEndPlan(goals, plan.allocations, monthKey, deps.now());
  if (!await deps.save(userId, changed, account.versions)) return text('ยอดในเป้าหมายเพิ่งมีการเปลี่ยนแปลง กรุณากดแบ่งเข้าเป้าหมายอีกครั้งครับ');
  return lineCard({
    title: 'แบ่งกำไรเข้าเป้าหมายแล้ว', subtitle: `กำไรเดือน${monthLabel}`, compact: true, character: 'saving', tag: 'บันทึกแล้ว',
    metric: { label: 'แบ่งเข้าเป้าหมาย', value: formatMonthlyMoney(plan.total), color: C.positive },
    body: [{ type: 'box', layout: 'vertical', spacing: 'sm', contents: [
      ...changed.slice(0, MAX_GOAL_ROWS).map(goal => lineValueRow(goal.name, `+${formatMonthlyMoney(plan.allocations[goal.id])}`, { color: C.positive, caption: goalProgressText(goal.current, goal.target) })),
      ...(plan.remainder > 0 ? [lineValueRow('คงเหลือ ไม่แบ่ง', formatMonthlyMoney(plan.remainder), { color: C.muted })] : []),
    ] }],
    note: 'บันทึกในแอปเท่านั้น ไม่มีการโอนเงินจริง',
    footer: lineAppLink('/split', 'ดูเป้าหมาย') ?? undefined,
    altText: `แบ่งกำไรเดือน${monthLabel} ${formatMonthlyMoney(plan.total)} เข้าเป้าหมายแล้ว`,
  });
}
