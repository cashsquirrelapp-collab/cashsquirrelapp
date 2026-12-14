// ผู้ใช้ใหม่ไปถึงขั้นไหน, the admin's sign-up steps (owner, 2026-12-15: "สมัครมา 90 กว่าคน ... แบบแทบไม่ใช้เลย กูไม่รู้มันเกิด
// ปัญหาอะไรตรงไหน"). Of the accounts that signed up (the landing's rule, backend/src/services/signupCount.ts), how many reached
// each step, and where the most people stopped. Counts only: no name, address or record leaves the server.
//
// The steps are counted one by one, not as a chain: someone who records on the website without LINE still counts as
// recorded. A day of use is a Bangkok day with any of: the app open (page views), a message or tap in LINE, a question
// to เลขา, a job added or edited, a document made.

export type FunnelSpan = 'all' | '30' | '7';
export const FUNNEL_SPANS: readonly FunnelSpan[] = ['all', '30', '7'];

export type FunnelStepKey = 'signedUp' | 'lineLinked' | 'firstRecord' | 'twoDays' | 'fiveDays' | 'paying';
export const FUNNEL_STEPS: readonly FunnelStepKey[] = ['signedUp', 'lineLinked', 'firstRecord', 'twoDays', 'fiveDays', 'paying'];

export interface FunnelStep { key: FunnelStepKey; count: number }

export interface SignupFunnel {
  span: FunnelSpan;
  at: string;
  /** Accounts that signed up in the span. */
  total: number;
  /** Opened through LINE, and through the website (Google, Facebook, email). */
  viaLine: number;
  viaWeb: number;
  steps: FunnelStep[];
  /** The two neighbouring steps with the largest fall, or null when nobody fell. */
  biggestDrop: { from: FunnelStepKey; to: FunnelStepKey; lost: number } | null;
  /** Used on at least one day of the last 7 (today included). */
  activeWeek: number;
  /** Signed up and used it on that day only (or never). */
  oneDayOnly: number;
  /** Linked accounts whose latest LINE event is an unfollow (blocked or removed the account); counted since lineSince. */
  blockedLine: number;
  /** The first day LINE events were counted, or null. */
  lineSince: string | null;
}

export interface FunnelAccount { id: string; createdAt: string; viaLine: boolean }

export interface FunnelInput {
  /** The landing's sign-ups (already without the team, tests and accounts on their way out). */
  accounts: readonly FunnelAccount[];
  linked: ReadonlySet<string>;
  /** At least one job, expense or document. */
  recorded: ReadonlySet<string>;
  /** Bangkok days with any use, per account. */
  activeDays: ReadonlyMap<string, ReadonlySet<string>>;
  /** A paid Plus or Pro period running now. */
  paying: ReadonlySet<string>;
  blocked: ReadonlySet<string>;
  lineSince: string | null;
  span: FunnelSpan;
  now: Date;
}

/** A reply the card can draw: an older server ignores ?funnel=1 and answers with its summary, which must not break the page. */
export function isSignupFunnel(value: unknown): value is SignupFunnel {
  const funnel = value as Partial<SignupFunnel> | null;
  return Boolean(funnel) && typeof funnel!.total === 'number' && Array.isArray(funnel!.steps)
    && funnel!.steps.length === FUNNEL_STEPS.length
    && funnel!.steps.every((step, index) => step?.key === FUNNEL_STEPS[index] && typeof step.count === 'number')
    && ['viaLine', 'viaWeb', 'activeWeek', 'oneDayOnly', 'blockedLine'].every(key => typeof (funnel as Record<string, unknown>)[key] === 'number');
}

export const bangkokDayOf = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

/** The Bangkok day `days` days before `day` (YYYY-MM-DD). */
export function dayBefore(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function summarizeFunnel(input: FunnelInput): SignupFunnel {
  const today = bangkokDayOf(input.now.getTime());
  const firstDay = input.span === 'all' ? null : dayBefore(today, Number(input.span) - 1);
  const weekStart = dayBefore(today, 6);
  const accounts = input.accounts.filter(account => {
    const created = Date.parse(account.createdAt);
    return Number.isFinite(created) && (!firstDay || bangkokDayOf(created) >= firstDay);
  });
  const days = (id: string) => input.activeDays.get(id)?.size ?? 0;
  const count = (test: (account: FunnelAccount) => boolean) => accounts.reduce((sum, account) => sum + (test(account) ? 1 : 0), 0);
  const steps: FunnelStep[] = [
    { key: 'signedUp', count: accounts.length },
    { key: 'lineLinked', count: count(account => account.viaLine || input.linked.has(account.id)) },
    { key: 'firstRecord', count: count(account => input.recorded.has(account.id)) },
    { key: 'twoDays', count: count(account => days(account.id) >= 2) },
    { key: 'fiveDays', count: count(account => days(account.id) >= 5) },
    { key: 'paying', count: count(account => input.paying.has(account.id)) },
  ];
  let biggestDrop: SignupFunnel['biggestDrop'] = null;
  for (let index = 1; index < steps.length; index++) {
    const lost = steps[index - 1].count - steps[index].count;
    if (lost > 0 && (!biggestDrop || lost > biggestDrop.lost)) biggestDrop = { from: steps[index - 1].key, to: steps[index].key, lost };
  }
  return {
    span: input.span,
    at: input.now.toISOString(),
    total: accounts.length,
    viaLine: count(account => account.viaLine),
    viaWeb: count(account => !account.viaLine),
    steps,
    biggestDrop,
    activeWeek: count(account => [...(input.activeDays.get(account.id) ?? [])].some(day => day >= weekStart && day <= today)),
    oneDayOnly: count(account => days(account.id) <= 1),
    blockedLine: count(account => input.blocked.has(account.id)),
    lineSince: input.lineSince,
  };
}
