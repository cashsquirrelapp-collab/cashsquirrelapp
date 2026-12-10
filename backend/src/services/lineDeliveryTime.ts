import { validateChanges } from '../../../shared/validation.js';
import { deliveryTime, MORNING_TIME, parseThaiClock, timeLabel } from '../../../shared/deliveryTime.js';
import { deliveryReminderOn } from '../../../shared/notifDefaults.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { remindersAllowed, type ReminderSubscription } from './reminderPlan.js';
import type { LineMessage } from './line.js';

// เวลาเตือนส่งงาน told to เลขา in LINE (owner, 2026-12-11: "สามารถบอกน้องใน LINE หรือจะปรับเวลาเองก็ได้"): "เตือนส่งงานตอน
// 1 ทุ่ม", "ตั้งเวลาแจ้งเตือนส่งงาน 19:30", "เตือนส่งงานกี่โมง". Read by rules, no model and no tokens, and saved where
// ตั้งค่า › การแจ้งเตือน saves it (the notif_settings document), so the app shows the same time. Anything about one job
// ("เตือนส่งงาน X พรุ่งนี้"), turning the reminder off, or a long message goes on to เลขา as before.

export type DeliveryTimeRequest = { kind: 'set'; time: string } | { kind: 'ask' };

const REMIND = /เตือน|แจ้ง/;
const ABOUT_WORK_DUE = /ส่งงาน|งานที่ต้องส่ง|กำหนดส่ง|เดดไลน์|deadline|เตือนงาน/i;
const ONE_JOB = /วันที่|พรุ่งนี้|มะรืน|วัน(?:จันทร์|อังคาร|พุธ|พฤหัส|ศุกร์|เสาร์|อาทิตย์)|\d{1,2}\s*\/\s*\d{1,2}|(?:ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)/;
const TURN_OFF = /ไม่ต้อง|ปิด|หยุด|เลิก|ยกเลิก/;
const ASKING = /กี่โมง|เวลาไหน|ตอนไหน|เวลาเท่า|เวลาอะไร|ตั้งเวลา|เปลี่ยนเวลา|ปรับเวลา|เลื่อนเวลา/;
/** The times offered as taps under เลขา's answer. */
export const OFFERED_TIMES = ['07:00', '08:00', '12:00', '17:00', '19:00', '21:00'] as const;

export function deliveryTimeRequest(input: string): DeliveryTimeRequest | null {
  const text = input.normalize('NFC').trim();
  if (!text || text.length > 80 || !REMIND.test(text) || !ABOUT_WORK_DUE.test(text) || ONE_JOB.test(text)) return null;
  // "เปลี่ยนเป็น 1 ทุ่ม": the new time is the one after เป็น.
  const after = text.lastIndexOf('เป็น');
  const time = (after >= 0 ? parseThaiClock(text.slice(after)) : null) ?? (TURN_OFF.test(text) ? null : parseThaiClock(text));
  if (time) return { kind: 'set', time };
  return ASKING.test(text) && !TURN_OFF.test(text) ? { kind: 'ask' } : null;
}

const tap = (time: string) => ({ type: 'action' as const, action: { type: 'message' as const, label: timeLabel(time), text: `เตือนส่งงานตอน ${time}` } });

/** เลขา's answer, a sentence and one "label: value" line per fact (feedback: facts as lines). */
export function deliveryTimeReply(input: { request: DeliveryTimeRequest; time: string; on: boolean; wasOn: boolean; moneyAtMorning: boolean; allowed: boolean }): LineMessage {
  const { request, time, moneyAtMorning } = input;
  const example = 'พิมพ์ได้เลย เช่น “เตือนส่งงานตอน 1 ทุ่ม”';
  if (request.kind === 'ask') {
    const lines = input.on
      ? ['ตอนนี้เลขาเตือนงานที่ต้องส่งทุกวันครับ', `เตือนส่งงาน: ${timeLabel(time)}`, `อยากเปลี่ยนเวลา เลือกด้านล่าง หรือ${example}`]
      : ['ตอนนี้ปิดการเตือนส่งงานอยู่ครับ', `อยากให้เตือน เลือกเวลาด้านล่าง หรือ${example}`];
    if (!input.allowed) lines.push('การเตือนทาง LINE ใช้ได้ในแพ็กเกจ Plus และ Pro ครับ');
    return { type: 'text', text: lines.join('\n'), quickReply: { items: OFFERED_TIMES.map(tap) } };
  }
  const lines = [input.wasOn ? 'ตั้งเวลาเตือนส่งงานแล้วครับ' : 'เปิดการเตือนส่งงานและตั้งเวลาแล้วครับ',
    time === MORNING_TIME && moneyAtMorning ? `เตือนส่งงาน: ทุกวัน ${timeLabel(time)} พร้อมการเตือนรับเงิน` : `เตือนส่งงาน: ทุกวัน ${timeLabel(time)}`];
  if (time !== MORNING_TIME && moneyAtMorning) lines.push(`เตือนรับเงิน: ทุกวัน ${timeLabel(MORNING_TIME)} เหมือนเดิม`);
  if (!input.allowed) lines.push('การเตือนทาง LINE ใช้ได้ในแพ็กเกจ Plus และ Pro ครับ');
  return { type: 'text', text: lines.join('\n') };
}

interface Settings { enabled?: boolean; dailyDigestEnabled?: boolean; deliveryReminderEnabled?: boolean; deliveryReminderTime?: string }
export interface DeliveryTimeUser { user_id: string; notif_settings?: Settings }
export interface DeliveryTimeDependencies {
  /** Whether this account's plan has the daily reminders (services/reminderPlan.ts). */
  allowed(userId: string): Promise<boolean>;
  /** Saves the time and turns เตือนส่งงาน on, in the notif_settings document the app saves. */
  save(userId: string, time: string): Promise<void>;
}

async function reminderPlanOf(userId: string): Promise<boolean> {
  const db = getSupabaseAdmin();
  const [sub, account] = await Promise.all([
    db.from('subscriptions').select('status,plan,current_period_end').eq('user_id', userId).maybeSingle(),
    db.auth.admin.getUserById(userId),
  ]);
  if (sub.error) throw sub.error;
  if (account.error) throw account.error;
  return remindersAllowed((sub.data ?? undefined) as ReminderSubscription | undefined, account.data.user?.created_at);
}

/** The same versioned write the app makes (lineOwnChoices.ts keep), retried once when the document moved meanwhile. */
async function saveDeliveryTime(userId: string, time: string): Promise<void> {
  const db = getSupabaseAdmin();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await db.from('cashflow_documents').select('data,version').eq('user_id', userId).eq('id', 'notif_settings').maybeSingle();
    if (error) throw error;
    const row = data as { data?: Record<string, unknown>; version?: number } | null;
    const next = { ...(row?.data && typeof row.data === 'object' ? row.data : {}), deliveryReminderEnabled: true, deliveryReminderTime: time };
    const changes = validateChanges([{ table: 'cashflow_documents', id: 'notif_settings', op: 'set', version: row ? Number(row.version) : null, data: next }]);
    const applied = await db.rpc('cashflow_apply_changes', { p_user_id: userId, p_changes: changes });
    if (!applied.error) return;
    if (attempt === 1 || (applied.error.code !== '40001' && applied.error.code !== '23505')) throw applied.error;
  }
}

const database: DeliveryTimeDependencies = { allowed: reminderPlanOf, save: saveDeliveryTime };

/** เลขา's answer to a message about the delivery reminder's time, or null when the message is about something else. */
export async function handleDeliveryTimeText(user: DeliveryTimeUser, text: string, deps: DeliveryTimeDependencies = database): Promise<LineMessage | null> {
  const request = deliveryTimeRequest(text);
  if (!request) return null;
  const settings = user.notif_settings ?? {};
  const wasOn = deliveryReminderOn(settings);
  const moneyAtMorning = Boolean(settings.dailyDigestEnabled ?? settings.enabled);
  try {
    const allowed = await deps.allowed(user.user_id);
    if (request.kind === 'ask') return deliveryTimeReply({ request, time: deliveryTime(settings), on: wasOn, wasOn, moneyAtMorning, allowed });
    await deps.save(user.user_id, request.time);
    // The rest of this message's handling sees what was just saved.
    user.notif_settings = { ...settings, deliveryReminderEnabled: true, deliveryReminderTime: request.time };
    return deliveryTimeReply({ request, time: request.time, on: true, wasOn, moneyAtMorning, allowed });
  } catch {
    console.error('line-assistant: the delivery reminder time was not saved');
    return { type: 'text', text: 'ตั้งเวลาไม่สำเร็จครับ ลองพิมพ์อีกครั้ง หรือตั้งที่ ตั้งค่า › การแจ้งเตือน' };
  }
}
