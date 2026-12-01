// Web notifications (owner, 2026-12-02: "ทำแจ้งเตือนผ่านเว็บเลย คนฟรีก็ได้เตือนด้วย"). Shared by the server, which sends,
// and the app, which asks the browser for a subscription.

export const PUSH_MAX_DEVICES = 5;

export interface PushDevice { endpoint: string; p256dh: string; auth: string; at: string }

/** Only the browser makers' own push services: the server fetches this address, so nothing else may be named. */
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
    const host = url.hostname;
    return host === 'fcm.googleapis.com' || host.endsWith('.push.services.mozilla.com') || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
  } catch { return false; }
}

export function readDevices(value: unknown): PushDevice[] {
  const subs = (value as { subs?: unknown } | null)?.subs;
  if (!Array.isArray(subs)) return [];
  return subs.filter((item): item is PushDevice => Boolean(item) && isPushEndpoint((item as PushDevice).endpoint)
    && typeof (item as PushDevice).p256dh === 'string' && typeof (item as PushDevice).auth === 'string').slice(-PUSH_MAX_DEVICES);
}

export interface PushMessage { title: string; body: string; url: string; tag: string }

/** The morning notification: how many, never names or amounts (it shows on a locked screen). Null when nothing is due. */
export function morningPush(money: { diffDays: number }[], work: { diffDays: number }[], day: string): PushMessage | null {
  const count = (list: { diffDays: number }[], test: (days: number) => boolean) => list.filter(item => test(item.diffDays)).length;
  const parts: string[] = [];
  const lateMoney = count(money, d => d < 0), todayMoney = count(money, d => d === 0), soonMoney = count(money, d => d > 0);
  const lateWork = count(work, d => d < 0), todayWork = count(work, d => d === 0), soonWork = count(work, d => d > 0);
  if (todayWork) parts.push(`ส่งงานวันนี้ ${todayWork} งาน`);
  if (lateWork) parts.push(`เลยกำหนดส่งงาน ${lateWork} งาน`);
  if (todayMoney) parts.push(`ครบกำหนดรับเงินวันนี้ ${todayMoney} รายการ`);
  if (lateMoney) parts.push(`เลยกำหนดรับเงิน ${lateMoney} รายการ`);
  if (soonWork) parts.push(`ใกล้ส่งงาน ${soonWork} งาน`);
  if (soonMoney) parts.push(`ใกล้รับเงิน ${soonMoney} รายการ`);
  if (!parts.length) return null;
  return { title: 'กระรอกตุนเงิน', body: parts.join(' · '), url: work.length && !money.length ? '/jobs' : '/dashboard', tag: `morning-${day}` };
}
