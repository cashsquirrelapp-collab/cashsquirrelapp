// Web notifications (owner, 2026-12-02: "ทำแจ้งเตือนผ่านเว็บเลย คนฟรีก็ได้เตือนด้วย"). Shared by the server, which sends,
// and the app, which asks the browser for a subscription.

export const PUSH_MAX_DEVICES = 5;

/** detail false: this device shows counts only (its lock screen is read by others). */
export interface PushDevice { endpoint: string; p256dh: string; auth: string; at: string; detail?: boolean }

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
  return { title: 'Krarok', body: parts.join(' · '), url: work.length && !money.length ? '/jobs' : '/dashboard', tag: `morning-${day}` };
}

/** Things told one by one in a morning; past this, the rest share one message. */
export const PUSH_ITEMS_MAX = 4;

export interface DueThing { id: string; name: string; client: string; diffDays: number }
export interface DueMoney extends DueThing { pending: number }

const clip = (text: string, length: number) => { const clean = String(text || '').replace(/\s+/g, ' ').trim(); return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean; };
const baht = (amount: number) => `฿${Number(amount).toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;

/**
 * One notification for each thing due, as an app sends them (owner, 2026-12-02: "ให้มันแจ้งเตือนเหมือนแอปพลิเคชัน"): what it is,
 * who for, how much, and a tap opens that job. In the order to send: the most urgent last, so it lies on top.
 */
export function itemPushes(money: DueMoney[], work: DueThing[], day: string): PushMessage[] {
  const things = [
    ...work.map(item => ({ item, amount: null as number | null, rank: item.diffDays === 0 ? 0 : item.diffDays < 0 ? 3 : 4,
      title: item.diffDays === 0 ? 'ส่งงานวันนี้' : item.diffDays < 0 ? `เลยกำหนดส่งงาน ${-item.diffDays} วัน` : `อีก ${item.diffDays} วันถึงกำหนดส่งงาน` })),
    ...money.map(item => ({ item, amount: item.pending as number | null, rank: item.diffDays === 0 ? 1 : item.diffDays < 0 ? 2 : 5,
      title: item.diffDays === 0 ? 'ครบกำหนดรับเงินวันนี้' : item.diffDays < 0 ? `เลยกำหนดรับเงิน ${-item.diffDays} วัน` : `อีก ${item.diffDays} วันครบกำหนดรับเงิน` })),
    // The same urgency: the nearest day first, so a long-forgotten job does not push this week's aside.
  ].sort((a, b) => a.rank - b.rank || Math.abs(a.item.diffDays) - Math.abs(b.item.diffDays));
  const alone = things.length > PUSH_ITEMS_MAX ? PUSH_ITEMS_MAX - 1 : things.length;
  const messages: PushMessage[] = things.slice(0, alone).map(({ item, amount, title, rank }) => {
    // An instalment's id is the job's and the row's; the job is what opens.
    const job = item.id.split(':')[0];
    return {
      title,
      body: [clip(item.client, 40), clip(item.name, 60), amount === null ? '' : baht(amount)].filter(Boolean).join(' · '),
      url: `/jobs?job=${encodeURIComponent(job)}`,
      tag: `due-${day}-${rank === 0 || rank === 3 || rank === 4 ? 'work' : 'money'}-${item.id}`,
    };
  });
  if (things.length > alone) messages.push({ title: 'Krarok', body: `และอีก ${things.length - alone} รายการที่ใกล้หรือเลยกำหนด แตะเพื่อดูในแอป`, url: '/dashboard', tag: `due-${day}-rest` });
  return messages.reverse();
}

/** A reminder at its own time (backend handlers/send-job-reminders.ts), and a tap opens what it is about. A device that hides
 *  details (its lock screen is read by others) is told only that there is one. */
export function timedReminderPush(device: Pick<PushDevice, 'detail'>, item: { id: string; words: string; appointment: boolean }, at: string): PushMessage {
  return {
    title: item.appointment ? 'ถึงเวลานัดหมาย' : 'ถึงเวลาที่ตั้งเตือนไว้',
    body: device.detail === false ? 'แตะเพื่อดูในแอป' : clip(item.words, 140),
    url: item.appointment ? '/calendar' : `/jobs?job=${encodeURIComponent(item.id)}`,
    tag: `remind-${at}-${item.id}`,
  };
}

/** What one device is told this morning. */
export function messagesFor(device: PushDevice, money: DueMoney[], work: DueThing[], day: string): PushMessage[] {
  if (device.detail !== false) return itemPushes(money, work, day);
  const summary = morningPush(money, work, day);
  return summary ? [summary] : [];
}
