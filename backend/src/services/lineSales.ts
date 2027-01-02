import { claimDelivery } from '../repositories/deliveries.js';
import { LICENCE_PRICES, LOCK_FROM, SALES_NOTICE_FROM } from '../../../shared/salesSystem.js';
import { proPriceDetails } from '../../../shared/proPricing.js';
import { assistantOpenFor, hasWebLicence, salesLockOn } from './licence.js';
import { licenceReady } from './proMonthPrice.js';
import type { LineMessage } from './line.js';
import { buildLineUpgradeCard } from './lineUpgrade.js';
import { reminderTierFor } from './reminderPlan.js';

// The sales system in LINE (owner, 2027-01-02, shared/salesSystem.ts: "พอคนแอด LINE กระรอก ให้บอกเลยว่า LINE เป็นฟังก์ชันแยก อยู่ใน Pro
// ซื้อขาดไม่รวม"). Two things are said here, both only as answers to the person's own message, so they use none of the month's
// LINE sends: the week's notice, once a person; and from the lock on, what an account without Pro reads in place of เลขา.

const baht = (value: number) => `฿${value.toLocaleString('en-US')}`;

/** What an account without Pro reads for anything it sends from the lock on. `licence`: it has ซื้อขาด, or had a plan once. */
export function proOnlyText(licence: boolean): string {
  return licence
    ? 'บัญชีนี้ใช้งานบนเว็บได้เต็มรูปแบบที่ krarok.com ครับ ส่วนการใช้งานผ่าน LINE และเลขาเป็นฟังก์ชันของแพ็กเกจ Pro'
    : 'การใช้งานผ่าน LINE และเลขาเป็นฟังก์ชันของแพ็กเกจ Pro ครับ ข้อมูลเดิมของคุณยังอยู่ครบ เปิดดูได้ที่ krarok.com';
}

export interface LineSalesDeps {
  open(userId: string): Promise<boolean>;
  licence(userId: string): Promise<boolean>;
  /** A mark kept once: true for the first time. */
  claim(key: string): Promise<boolean>;
  tier(userId: string): ReturnType<typeof reminderTierFor>;
  /** Whether ซื้อขาด can be bought yet (services/proMonthPrice.ts). */
  ready(): Promise<boolean>;
}
const database: LineSalesDeps = { open: assistantOpenFor, licence: hasWebLicence, claim: claimDelivery, tier: reminderTierFor, ready: () => licenceReady() };

/**
 * The answer in place of เลขา for an account without Pro, or null when LINE is open to it (also when
 * the plan cannot be read: nobody who pays is turned away by a failure). The plan cards come once a day, the words every time.
 */
export async function closedInLine(userId: string, now = new Date(), deps: LineSalesDeps = database): Promise<LineMessage[] | null> {
  try { if (await deps.open(userId)) return null; } catch { console.error('line-sales: the plan could not be read'); return null; }
  const licence = await deps.licence(userId).catch(() => false);
  const day = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  const cards = await deps.claim(`pro-only:${userId}:${day}`).catch(() => false);
  return [{ type: 'text', text: proOnlyText(licence) }, ...(cards ? [buildLineUpgradeCard('pro', now)] : [])];
}

/** The notice's words: what changes, when, what it costs now and then, and that LINE is Pro's. */
export function salesNoticeText(): string {
  const { sale, regular } = LICENCE_PRICES;
  return ['แจ้งล่วงหน้าครับ ตั้งแต่วันจันทร์ที่ 11 มกราคม Krarok จะเริ่มมีค่าใช้งาน เลือกได้ 2 แบบ',
    `1. ซื้อขาด ${baht(regular.price)} จ่ายครั้งเดียว ใช้บนเว็บได้ตลอด ถ้าซื้อภายในวันที่ 10 มกราคม ราคา ${baht(sale.price)}`,
    `2. Pro ${baht(proPriceDetails('month', LOCK_FROM).price)} ต่อเดือน ใช้ผ่าน LINE และคุยกับเลขาได้ด้วย`,
    'LINE อยู่ใน Pro เท่านั้น ไม่รวมในแบบซื้อขาด ถ้ายังไม่เลือก ข้อมูลเดิมยังเปิดดูได้ แต่จะเพิ่มงานใหม่ไม่ได้ครับ'].join('\n\n');
}

export const inNoticeWeek = (now: Date): boolean => salesLockOn() && now.getTime() >= SALES_NOTICE_FROM && now.getTime() < LOCK_FROM;

// Asked once per Worker, then the kept mark answers: one more request for a person's first message of the week only.
const told = new Set<string>();

/** The notice under an answer in the week before the lock: once a person, only to an account with no plan, no trial and no ซื้อขาด. */
export async function salesNotice(userId: string, now = new Date(), deps: LineSalesDeps = database): Promise<LineMessage[]> {
  if (!inNoticeWeek(now) || told.has(userId) || !await deps.ready()) return [];
  try {
    const [tier, licence] = await Promise.all([deps.tier(userId), deps.licence(userId)]);
    if (tier === 'free' && !licence && await deps.claim(`sales-notice:1:${userId}`)) {
      told.add(userId);
      return [{ type: 'text', text: salesNoticeText() }, buildLineUpgradeCard('notice', now)];
    }
    told.add(userId);
    if (told.size > 5000) told.clear();
  } catch { console.error('line-sales: the notice was not added'); }
  return [];
}
