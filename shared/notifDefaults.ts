// Which notifications are on when the account never touched their switch. Shared by Settings, the scheduled job and เลขา
// so all three agree.

/** The monthly 50 ทวิ reminder in LINE: on unless the account turned it off (owner, 2026-11-03: on for Pro accounts with
 *  LINE linked; "ถ้า user ไม่ต้องการให้เตือน ... เราแค่ไม่ต้องเตือน"). Before 2026-11-03 it was off until turned on. */
/** The daily delivery reminder (เตือนส่งงาน, owner 2026-11-15): until the account sets it, it follows the payment reminder
 *  (แจ้งเตือนเครดิตเทอม), so whoever gets the 08:00 reminder now gets the work due too, and can turn either off alone. */
export function deliveryReminderOn(settings: { deliveryReminderEnabled?: boolean; dailyDigestEnabled?: boolean; enabled?: boolean } | null | undefined): boolean {
  return settings?.deliveryReminderEnabled ?? settings?.dailyDigestEnabled ?? settings?.enabled ?? false;
}

export function wht50ReminderOn(settings: { wht50ReminderEnabled?: boolean } | null | undefined): boolean {
  return settings?.wht50ReminderEnabled !== false;
}

/**
 * One switch for every notification (owner, 2026-12-02: "ถ้าเปิดการแจ้งเตือนคือแจ้งเตือนทุกอัน ... ไม่ต้องมีเปิดหลายสวิตช์"):
 * the account's own reminders and reports, as far as its plan has them, go on and off together with the device's.
 */
export const NOTICE_KEYS = ['dailyDigestEnabled', 'deliveryReminderEnabled', 'monthlyReportEnabled', 'wht50ReminderEnabled'] as const;
export type NoticeKey = (typeof NOTICE_KEYS)[number];
export type NoticeFlags = Partial<Record<NoticeKey, boolean>> & { enabled?: boolean };

/** What this plan can turn on: the 08:00 reminders, the monthly report and 50 ทวิ, all on Plus and Pro (shared/plans.ts:
 *  dailyReminders, proReminders; the server sends all four to both). */
export function noticeKeys(plan: { paid: boolean; wht50: boolean }): NoticeKey[] {
  return [
    ...(plan.paid ? ['dailyDigestEnabled', 'deliveryReminderEnabled', 'monthlyReportEnabled'] as const : []),
    ...(plan.paid && plan.wht50 ? ['wht50ReminderEnabled'] as const : []),
  ];
}

export function noticeOn(settings: NoticeFlags | null | undefined, key: NoticeKey): boolean {
  if (key === 'deliveryReminderEnabled') return deliveryReminderOn(settings);
  if (key === 'wht50ReminderEnabled') return wht50ReminderOn(settings ?? {});
  if (key === 'dailyDigestEnabled') return Boolean(settings?.dailyDigestEnabled ?? settings?.enabled);
  return Boolean(settings?.monthlyReportEnabled);
}

export const noticePatch = (keys: readonly NoticeKey[], on: boolean): Partial<Record<NoticeKey, boolean>> => Object.fromEntries(keys.map(key => [key, on]));
