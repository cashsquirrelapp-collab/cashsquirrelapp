import { claimDelivery } from '../repositories/deliveries.js';
import { assistantOpenFor } from './licence.js';
import type { LineMessage } from './line.js';
import { buildLineUpgradeCard } from './lineUpgrade.js';

// LINE is a function of Pro (owner, 2027-01-02: "พอคนแอด LINE กระรอก ให้บอกเลยว่า LINE เป็นฟังก์ชันแยก อยู่ใน Pro"; shared/salesSystem.ts). What an
// account whose week of Pro has ended reads in place of เลขา, only as an answer to its own message, so it uses none of the
// month's LINE sends. An account made before the week began keeps LINE and never reads this.

export const PRO_ONLY_LINE_TEXT = 'ช่วงทดลองใช้ Pro 7 วันครบแล้วครับ การใช้งานผ่าน LINE และเลขาเป็นฟังก์ชันของแพ็กเกจ Pro ส่วนบนเว็บใช้งานต่อได้ฟรีที่ krarok.com ข้อมูลเดิมของคุณยังอยู่ครบ';

export interface LineSalesDeps {
  open(userId: string): Promise<boolean>;
  /** A mark kept once: true for the first time. */
  claim(key: string): Promise<boolean>;
}
const database: LineSalesDeps = { open: assistantOpenFor, claim: claimDelivery };

/**
 * The answer in place of เลขา for an account without LINE, or null when LINE is open to it (also when the plan cannot be
 * read: nobody who pays is turned away by a failure). The plan cards come once a day, the words every time.
 */
export async function closedInLine(userId: string, now = new Date(), deps: LineSalesDeps = database): Promise<LineMessage[] | null> {
  try { if (await deps.open(userId)) return null; } catch { console.error('line-sales: the plan could not be read'); return null; }
  const day = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  const cards = await deps.claim(`pro-only:${userId}:${day}`).catch(() => false);
  return [{ type: 'text', text: PRO_ONLY_LINE_TEXT }, ...(cards ? [buildLineUpgradeCard('pro', now)] : [])];
}
