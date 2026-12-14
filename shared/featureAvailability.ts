import type { SystemRole } from './groups';

/** Reversible launch policy for the UI. It never changes stored financial data or API permissions. */
const PHASE_ONE_FEATURES = new Set([
  'dashboard', 'incomeExpense', 'jobs', 'calendar', 'invoice', 'feedback',
  // Account controls and existing subscription management remain reachable.
  'settings', 'plans',
  // Released to everyone on 2026-10-20 (owner): money owed, quotations, payment reminders (the bell,
  // overdue prompts, notification settings) and LINE (still needs Pro and a linked account).
  'receivables', 'quotation', 'notifications', 'line',
  // Released to everyone on 2026-10-23 (owner: "เปิดให้สมาชิกทั่วไปเห็นหน้าแชตด้วย"): the เลขากระรอก chat
  // screen. It is still a labelled screen preview (no AI, LINE or billing behind it) and stays Pro-gated.
  'assistant',
  // Released to everyone on 2026-10-31 (owner: "ฝากเอา 2 ฟีเจอร์นี้เข้ามาด้วย ... ฟรีจำกัดได้แค่ 5 เอกสาร ... Pro ใช้ได้ไม่จำกัด"):
  // เอกสาร › คลังเอกสาร and ติดตามใบ 50 ทวิ. Free accounts keep up to VAULT_FREE_FILES files (shared/vault.ts); Pro has
  // no limit. The monthly 50 ทวิ LINE reminder: on for Pro accounts with LINE unless turned off (since 2026-11-03).
  'vault', 'wht50',
  // Released to everyone on 2026-11-20 (owner: "รายงาน ปล่อยให้คนธรรมดาใช้เลย"): รายงาน. Free accounts see all time; the
  // 3, 6 and 12 month views and the client drill-down stay Pro inside the page (features/report/ReportTab.tsx).
  'report',
  // Released on 2026-12-03 (owner, with the plans told in things people recognise: "ฟีเจอร์ภาษี ... ฟรีไม่สามารถดูได้"): ภาษี,
  // with พาไปยื่นภาษี on top (features/tax/TaxGuide.tsx). Everyone sees it in the menu; the page itself is Plus's and Pro's
  // (shared/plans.ts taxPage), Free reads what it is and how to get it.
  'tax',
  // เป้าหมาย ('split') was released on 2026-12-07 and taken back out on 2026-12-14 (owner: "เป้าหมายออกเลยก็ได้ ซ่อนเป้าหมายเอาเลย":
  // saving goals are not about work or money from clients). See RETIRED below.
]);

/** Taken out for everyone, the owner's account too; stored goals stay as they were, so it can be opened again. */
const RETIRED = new Set(['split']);

/**
 * Everything not released yet: the owner's account only (owner, 2026-11-04: "แอดมินคนอื่นไม่มีสิทธิ์ได้ฟังก์ชันโปรนะเว้ย
 * แค่สามารถใช้ดูหลังบ้านได้แค่นั้นเอง"). A team admin sees what every account sees, plus the admin page.
 */
export function hasFullFeatureAccess(context: {
  isGuest?: boolean;
  userId?: string | null;
  roleUserId?: string | null;
  systemRole?: SystemRole | null;
  /** The server says this is the owner's account (session.user.adminLevel === 'owner'). */
  isOwner?: boolean;
}): boolean {
  return context.isGuest !== true
    && Boolean(context.userId)
    && context.userId === context.roleUserId
    && context.systemRole === 'admin'
    && context.isOwner === true;
}

/** adminPage: the account may open the admin page (the owner or a team admin); it opens nothing else. */
export function isPhaseOneFeatureAvailable(feature: string, fullFeatureAccess: boolean, adminPage = false): boolean {
  if (RETIRED.has(feature)) return false;
  return fullFeatureAccess || PHASE_ONE_FEATURES.has(feature) || (adminPage && feature === 'adminDashboard');
}

export function resolvePhaseOneTab<T extends string>(tab: T, fullFeatureAccess: boolean, adminPage = false): T | 'dashboard' {
  return isPhaseOneFeatureAvailable(tab, fullFeatureAccess, adminPage) ? tab : 'dashboard';
}
