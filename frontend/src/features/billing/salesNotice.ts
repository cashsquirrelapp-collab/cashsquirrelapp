// When the week's notice opens (owner, 2027-01-02, shared/salesSystem.ts): 4 to 10 January 2570, once a day on a device. An
// account opened today is left to look round first. Automated browsers see it only with ?notice=auto.
import { LOCK_FROM, SALES_NOTICE_FROM } from '../../../../shared/salesSystem';

/** Read when the app starts: the address is tidied before the notice's turn comes. */
const asked = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('notice') === 'auto';
const key = (account: string) => `krarok.salesNotice.${account}`;
const dayOf = (now: number) => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
export function salesNoticeDue(account: string, createdAt: string | undefined, now = Date.now()): boolean {
  if (now < SALES_NOTICE_FROM || now >= LOCK_FROM) return false;
  if (navigator.webdriver && !asked) return false;
  const created = Date.parse(createdAt ?? '');
  if (Number.isFinite(created) && dayOf(created) === dayOf(now)) return false;
  try { return localStorage.getItem(key(account)) !== dayOf(now); } catch { return false; }
}
export const markSalesNotice = (account: string, now = Date.now()) => { try { localStorage.setItem(key(account), dayOf(now)); } catch { /* not shown where it cannot be remembered */ } };
