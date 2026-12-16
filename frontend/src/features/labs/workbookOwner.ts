import type { PlanTier } from '../../../../shared/plans';
import { planTierOf } from '../../../../shared/plans';
import { inFreeTrial } from '../../../../shared/trial';

// Whose workbook it is (owner, 2026-12-16): the name the person gave the app heads the file ("บัญชีของ <ชื่อ>"), and
// the plan decides the tax tabs (ภาษีถูกหัก ณ ที่จ่าย and สรุปภาษีรายปี from Plus). The app keeps this up to date
// (App.tsx); a page opened on its own (/connect-sheets) works it out from the session and the subscription.
export interface WorkbookOwner { name?: string; tier?: PlanTier }
let current: WorkbookOwner = {};
export const setWorkbookOwner = (next: WorkbookOwner) => { current = next; };
export const workbookOwner = (): WorkbookOwner => current;

type Meta = Record<string, unknown> | undefined;
/** The name typed at sign-up (never the e-mail address). */
export const nameOf = (meta: Meta) => String(meta?.display_name || meta?.full_name || meta?.name || '').trim() || undefined;

export function ownerFrom(session: { user?: { created_at?: string; user_metadata?: Meta } } | null | undefined,
  subscription: { status?: string | null; plan?: string | null; current_period_end?: string | null } | null | undefined): WorkbookOwner {
  const createdAt = session?.user?.created_at;
  return { name: nameOf(session?.user?.user_metadata), tier: planTierOf({ sub: subscription, trial: Boolean(createdAt && inFreeTrial(createdAt)) }) };
}
