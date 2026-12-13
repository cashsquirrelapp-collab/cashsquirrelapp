import type { PaidTier } from '../../../shared/plans.js';
import { PLAN_COMPARE, PLAN_PITCH, type CompareValue } from '../../../shared/planPitch.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { PLUS_CHECKOUT_OPEN, PRO_CHECKOUT_OPEN, planPriceDetails, proPriceDetails } from '../../../shared/proPricing.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { freeMonthlyTokens } from './lineFirst.js';
import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, lineAppLink } from './lineCards.js';

// Plus and Pro in LINE (owner, 2026-11-16: "เอาโฆษณาแบบพวกการเติมโปรเนี่ยลงในไลน์ด้วยนะ ... กดปุ่มแบบสมัครสมาชิกโปร ... ให้มัน
// สมัครง่ายมากขึ้น"; chose "ตอนโทเคนหมด + ในเมนู"). One card with both plans and a button each that opens the plans page in
// LINE with that plan chosen. It comes when an account without a paid plan runs out of เลขา's tokens, when they run low
// (at most once a week), when someone types แพ็กเกจ / สมัคร Pro / อัปเกรด or presses it in เมนูเพิ่มเติม, and at most once a
// week under an answer. Only ever in a reply to the person's own message: never pushed (no LINE quota).

export type UpgradeReason = 'out' | 'low' | 'menu' | 'weekly';
/** The card under an answer (low tokens or the weekly one) comes at most this often per account. */
export const UPGRADE_EVERY_MS = 7 * 86_400_000;

const ALT: Record<UpgradeReason, string> = {
  out: 'เดือนนี้ใช้เลขาครบสิทธิ์แล้ว',
  low: 'ใกล้ใช้เลขาครบสิทธิ์ของเดือนนี้',
  menu: 'แพ็กเกจ Free Plus และ Pro',
  weekly: 'ใช้เลขาได้มากขึ้นกับ Plus และ Pro',
};

const baht = (value: number) => `฿${value.toLocaleString('en-US')}`;
const asset = (path: string) => lineAppLink(path)?.uri;

// One card per plan, swiped side by side, drawn like the app's own plan cards on phones (owner, 2026-12-05: "ยังขึ้น UI เก่า
// อยู่ ... เปลี่ยนเป็นการ์ดใหม่เลย"; the app's cards since 2026-12-04: "พอดีจอ ... เกรเดียนได้ ... ดูมีมูลค่า"). Each card: a top in the
// plan's colour (Pro espresso to rust, Plus orange, Free cream) with the name, who it is for, the monthly price and what a
// year saves, beside
// เลขากระรอก as the app shows it on that plan (Free plain, Plus white shirt, Pro suit; owner 2026-12-05); then the same comparison rows on every card
// (shared/planPitch.ts PLAN_COMPARE), the button (CI orange),
// the other periods and the fee note. The plans page is the one exception to flat colours (DESIGN.md), so the tops may blend.
type Look = { card: string; top: { angle: string; start: string; center: string; end: string }; ink: string; soft: string; ribbon: string; ribbonInk: string;
  chip: string; chipInk: string; text: string; textSoft: string; mark: string; markInk: string; line: string; outfit: string };
/** The squirrel pictures are 520 × 520, transparent: the app's own Mascot as it looks on each plan (scripts/line-plan-squirrels). */
export const PLAN_OUTFIT_RATIO = '1:1';
const LOOKS: Record<'pro' | 'plus' | 'free', Look> = {
  pro: { card: '#1E110C', top: { angle: '150deg', start: '#4A2416', center: '#7A3217', end: '#C9561F' }, ink: '#FFFFFF', soft: '#F3DED2', ribbon: '#FFD166', ribbonInk: '#3A1E10',
    chip: '#5A2A17', chipInk: '#FFD166', text: '#FFFFFF', textSoft: '#E7D5CB', mark: '#3A2418', markInk: '#FFD166', line: '#3A2418', outfit: '/plans/squirrel-pro-v2.png' },
  plus: { card: '#FFFFFF', top: { angle: '150deg', start: '#FFA466', center: '#F2692C', end: '#C2441A' }, ink: '#FFFFFF', soft: '#FFF1E8', ribbon: '#FFFFFF', ribbonInk: '#C24A16',
    chip: '#B23E16', chipInk: '#FFE3D1', text: '#1C1917', textSoft: '#57534E', mark: '#FFE3D1', markInk: '#C24A16', line: '#F3E6DD', outfit: '/plans/squirrel-plus-v2.png' },
  free: { card: '#FFFFFF', top: { angle: '150deg', start: '#FFF8F2', center: '#FFE9DB', end: '#FBD3BC' }, ink: '#1C1917', soft: '#6B4A3A', ribbon: '#FFFFFF', ribbonInk: '#C24A16',
    chip: '#FFFFFF', chipInk: '#C24A16', text: '#1C1917', textSoft: '#57534E', mark: '#FFF1E8', markInk: '#C24A16', line: '#F3E6DD', outfit: '/plans/squirrel-free-v2.png' },
};

function planBubble(opts: {
  look: Look; ribbon: string; name: string; lead: string; price: string; per?: string; was?: string; saving?: string;
  rows: { label: string; value: CompareValue; group: 'amount' | 'feature' }[]; others?: string; note: string; button: { label: string; path: string };
}) {
  const { look } = opts;
  const outfit = asset(look.outfit);
  const link = lineAppLink(opts.button.path, opts.button.label);
  const tap = link ? { action: { type: 'uri', ...link } } : {};
  const top = {
    type: 'box', layout: 'vertical', height: '184px', cornerRadius: '22px', paddingAll: '16px', paddingTop: '14px',
    background: { type: 'linearGradient', angle: look.top.angle, startColor: look.top.start, centerColor: look.top.center, endColor: look.top.end },
    ...tap,
    contents: [
      // เลขากระรอก in the plan's outfit, bottom right, behind nothing: the words keep to the left 60%.
      ...(outfit ? [{ type: 'image', url: outfit, size: '132px', aspectRatio: PLAN_OUTFIT_RATIO, aspectMode: 'fit', position: 'absolute', offsetEnd: '0px', offsetBottom: '0px' }] : []),
      { type: 'box', layout: 'vertical', width: '62%', spacing: 'none', contents: [
        { type: 'box', layout: 'horizontal', contents: [
          { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: look.ribbon, paddingStart: '10px', paddingEnd: '10px', paddingTop: '2px', paddingBottom: '2px',
            contents: [{ type: 'text', text: opts.ribbon, size: 'xxs', weight: 'bold', color: look.ribbonInk, wrap: false }] },
        ] },
        { type: 'text', text: opts.name, size: '3xl', weight: 'bold', color: look.ink, wrap: false, margin: 'sm' },
        { type: 'text', text: opts.lead, size: 'xs', color: look.soft, wrap: true },
        { type: 'box', layout: 'baseline', margin: 'md', spacing: 'xs', contents: [
          { type: 'text', text: opts.price, size: 'xxl', weight: 'bold', color: look.ink, flex: 0 },
          ...(opts.per ? [{ type: 'text', text: opts.per, size: 'sm', color: look.soft, flex: 0 }] : []),
        ] },
        ...(opts.was || opts.saving ? [{ type: 'box', layout: 'horizontal', margin: 'xs', spacing: 'sm', alignItems: 'center', contents: [
          ...(opts.was ? [{ type: 'text', text: opts.was, size: 'xs', color: look.soft, decoration: 'line-through', flex: 0 }] : []),
          ...(opts.saving ? [{ type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: look.chip, paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
            contents: [{ type: 'text', text: opts.saving, size: 'xxs', weight: 'bold', color: look.chipInk, wrap: false }] }] : []),
        ] }] : []),
      ] },
    ],
  };
  // The same rows on every card, so the three compare (owner, 2026-12-05): a tick and what the plan gets ("50 ใบ/เดือน",
  // "ไม่จำกัด"), or a grey cross and the words in grey where the plan does not have it.
  const off = look === LOOKS.pro ? '#7A5A4C' : '#B8B0AA';
  // Owner, 2026-12-13 ("ไม่ค่อยเป็นระเบียบ ... กระชับ"): one line a row, the label never wraps, the amount at the right in its
  // own width; the amounts first under "ต่อเดือน", a thin line, then what the plan has.
  const row = ({ label, value }: { label: string; value: CompareValue }, index: number) => ({ type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', margin: index ? 'md' : 'none', contents: [
    { type: 'box', layout: 'vertical', flex: 0, width: '20px', height: '20px', cornerRadius: '999px', backgroundColor: value === false ? '#00000000' : look.mark, justifyContent: 'center', alignItems: 'center',
      ...(value === false ? { borderWidth: '1px', borderColor: off } : {}),
      contents: [{ type: 'text', text: value === false ? '✕' : '✓', size: 'xxs', weight: 'bold', color: value === false ? off : look.markInk, align: 'center' }] },
    { type: 'text', text: label, size: 'sm', color: value === false ? off : look.text, wrap: false, flex: 1 },
    ...(typeof value === 'string' ? [{ type: 'text', text: value, size: 'sm', weight: 'bold', color: value === 'ไม่จำกัด' ? (look === LOOKS.pro ? '#FFD166' : C.accent) : look.text, wrap: false, flex: 0, align: 'end' }] : []),
  ] });
  return {
    type: 'bubble', size: 'mega',
    body: {
      type: 'box', layout: 'vertical', backgroundColor: look.card, paddingAll: '8px', paddingBottom: '14px', spacing: 'none',
      contents: [
        top,
        { type: 'box', layout: 'vertical', paddingStart: '10px', paddingEnd: '10px', paddingTop: '14px', contents: [
          { type: 'text', text: 'ต่อเดือน', size: 'xxs', weight: 'bold', color: look.textSoft, margin: 'none' },
          { type: 'box', layout: 'vertical', margin: 'sm', contents: opts.rows.filter(item => item.group === 'amount').map(row) },
          { type: 'separator', margin: 'lg', color: look.line },
          { type: 'box', layout: 'vertical', margin: 'lg', contents: opts.rows.filter(item => item.group === 'feature').map(row) },
        ] },
        ...(link ? [{ type: 'box', layout: 'vertical', paddingStart: '4px', paddingEnd: '4px', margin: 'lg', contents: [
          { type: 'button', style: 'primary', height: 'md', color: C.accent, action: { type: 'uri', ...link } },
        ] }] : []),
        ...(opts.others ? [{ type: 'text', text: opts.others, size: 'xxs', color: look.textSoft, align: 'center', wrap: true, margin: 'md' }] : []),
        { type: 'text', text: opts.note, size: 'xxs', color: look.textSoft, align: 'center', wrap: true, margin: 'sm' },
      ],
    },
  };
}

const PERIOD_WORDS = { month: { per: '/เดือน', name: 'รายเดือน', length: '' }, quarter: { per: '/3 เดือน', name: '3 เดือน', length: ' 3 เดือน' }, halfYear: { per: '/6 เดือน', name: '6 เดือน', length: ' 6 เดือน' }, year: { per: '/ปี', name: '1 ปี', length: ' 1 ปี' } } as const;

/** Free, Plus and Pro as cards side by side (Pro first), the prices of the moment, a button each into the plans page. */
export function buildLineUpgradeCard(reason: UpgradeReason, now: Date = new Date()): LineMessage {
  const pro = proPriceDetails('month', now);
  const fee = 'ราคายังไม่รวมค่าธรรมเนียมชำระเงิน แสดงยอดก่อนกดจ่าย';
  const open = (tier: PaidTier) => (tier === 'plus' ? PLUS_CHECKOUT_OPEN : PRO_CHECKOUT_OPEN);
  // The month leads (owner, 2026-12-05: "impression แรกคือตัวเลขที่น้อย ... อยากจะทดลองก่อน"); the year is cheered on the chip
  // under the price (what it saves) and on the line under the button (its price, then 3 months).
  const priced = (tier: PaidTier) => {
    const month = planPriceDetails(tier, 'month', now)!;
    const longer = (['year', 'quarter'] as const).filter(period => open(tier)[period]);
    const year = open(tier).year ? planPriceDetails(tier, 'year', now) : undefined;
    const monthSale = tier === 'pro' && pro.saving > 0;
    const was: string | undefined = monthSale ? baht(pro.regular) : undefined;
    const saving: string | undefined = monthSale ? `ประหยัด ${baht(pro.saving)} ทุกเดือน` : year && year.saving > 0 ? `1 ปี ประหยัด ${baht(year.saving)}` : undefined;
    const others: string | undefined = longer.length ? `หรือ ${longer.map(period => `${PERIOD_WORDS[period].name} ${baht(planPriceDetails(tier, period, now)!.price)}`).join(' · ')}` : undefined;
    return { price: baht(month.price), per: PERIOD_WORDS.month.per, length: '', was, saving, others };
  };
  const [p, q] = [priced('pro'), priced('plus')];
  const bubbles = [
    planBubble({ look: LOOKS.pro, ribbon: 'แนะนำ', name: 'Pro', lead: PLAN_PITCH.pro.lead, price: p.price, per: p.per,
      ...(p.was ? { was: p.was } : {}), ...(p.saving ? { saving: p.saving } : {}), ...(p.others ? { others: p.others } : {}),
      rows: PLAN_COMPARE.map(compare => ({ label: compare.label, group: compare.group, value: compare.values.pro })),
      note: fee, button: { label: `สมัคร Pro${p.length}`, path: '/plans?tier=pro' } }),
    planBubble({ look: LOOKS.plus, ribbon: 'ยอดนิยม', name: 'Plus', lead: PLAN_PITCH.plus.lead, price: q.price, per: q.per,
      ...(q.saving ? { saving: q.saving } : {}), ...(q.others ? { others: q.others } : {}),
      rows: PLAN_COMPARE.map(compare => ({ label: compare.label, group: compare.group, value: compare.values.plus })),
      note: fee, button: { label: `สมัคร Plus${q.length}`, path: '/plans?tier=plus' } }),
    planBubble({ look: LOOKS.free, ribbon: 'เริ่มต้น', name: 'Free', lead: PLAN_PITCH.free.lead, price: 'ฟรี',
      rows: PLAN_COMPARE.map(compare => ({ label: compare.label, group: compare.group, value: compare.values.free })),
      note: 'ใช้ได้เลย ไม่ต้องผูกบัตร', button: { label: 'ดูแพ็กเกจทั้งหมด', path: '/plans' } }),
  ];
  return {
    type: 'flex',
    altText: `${ALT[reason]} · Plus ${q.price}${q.per} หรือ Pro ${p.price}${p.per}`,
    contents: { type: 'carousel', contents: bubbles },
  } as LineMessage;
}

/**
 * The Pro poster (owner, 2026-11-16: "เพิ่มโฆษณาภาพกราฟิกโฆษณาลงไปในนั้นในไลน์"): the app's own weekly invitation
 * (frontend ProKvBanner, dark rust and gold, เลขากระรอก peeking out of the KRAROK PRO box, never redrawn) as one picture,
 * the whole picture and a button under it opening the plans page in LINE with Pro chosen. The picture says ฿169 a month and
 * "วันละไม่ถึง ฿6", so it goes out only while that is the price; otherwise the plan cards come alone.
 */
/** Whether the poster goes out before the plan cards (off since the new cards, 2026-12-05). */
export const POSTER_ON = false;
export const PRO_POSTER = { path: '/line/pro-kv-v1.jpg', price: 169, ratio: '1040:1433', edge: '#8A3414' } as const;
export function buildLineProPoster(now: Date = new Date()): LineMessage | null {
  const pro = proPriceDetails('month', now);
  const url = asset(PRO_POSTER.path);
  const link = lineAppLink('/plans?tier=pro', `สมัคร Pro ${baht(pro.price)}/เดือน`);
  if (pro.price !== PRO_POSTER.price || !url || !link) return null;
  return {
    type: 'flex',
    altText: `จ้างเลขาส่วนตัว วันละไม่ถึง ฿${Math.ceil(pro.price / 30)} · Pro ${baht(pro.price)} ต่อเดือน`,
    contents: {
      // mega: as wide as a phone's chat always allows (giga can run past the edge beside the avatar).
      type: 'bubble', size: 'mega',
      hero: { type: 'image', url, size: 'full', aspectRatio: PRO_POSTER.ratio, aspectMode: 'cover', action: { type: 'uri', ...link } },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', paddingTop: '4px', backgroundColor: PRO_POSTER.edge, contents: [
        { type: 'button', style: 'primary', height: 'md', color: C.accent, action: { type: 'uri', ...link } },
        { type: 'text', text: 'ราคายังไม่รวมค่าธรรมเนียมชำระเงิน แสดงยอดก่อนกดจ่าย', size: 'xxs', color: '#F3D3BF', align: 'center', wrap: true },
      ] },
    },
  } as LineMessage;
}

/** The poster (off since 2026-12-05), then the plans side by side, when this reply has room for both (`room`: messages LINE still takes). */
export function buildLineUpgradeMessages(reason: UpgradeReason, now: Date = new Date(), room = 2): LineMessage[] {
  const plans = buildLineUpgradeCard(reason, now);
  // The old poster stays out (owner, 2026-12-05: the plan cards are the new look); buildLineProPoster is kept for later.
  const poster = room >= 2 && POSTER_ON ? buildLineProPoster(now) : null;
  return poster ? [poster, plans] : [plans];
}

// No plans in the first days (owner, 2026-12-08: "อย่าเพิ่งไปแนะนำโปรช่วงแรกเพราะว่ามันจะทำให้คนไม่อยากคุยอะไรต่อ ... จะแนะนำโปร
// ก็ต่อเมื่อแบบใช้ไปในระยะหนึ่งหรือเขาใช้บ่อยหรือใกล้แบบถึงลิมิตแล้ว"). The card under an answer comes only once the account has
// chatted with เลขา for two weeks, or on five different days, or when its allowance is nearly used up ('low'); still at most
// once a week. Out of allowance and asking for the plans are unchanged (services/lineFeatureShortcuts.ts, ai/lineBridge.ts).
/** "ใช้ไปในระยะหนึ่ง": this long after the first chat. */
export const UPGRADE_SETTLE_MS = 14 * 86_400_000;
/** "ใช้บ่อย": chatted on this many different days. */
export const UPGRADE_OFTEN_DAYS = 5;
export interface UpgradeUse { shownAt?: unknown; since?: unknown; days?: unknown }

/**
 * Whether the card may come under this answer, and what to keep about this day's use. `since`: the first chat (a card shown
 * earlier also proves the account chatted by then); `days`: the different days it chatted, the last ten.
 */
export function upgradeDecision(use: UpgradeUse | null, now: Date, reason: 'low' | 'weekly' = 'weekly'): { due: boolean; keep: { lineUseSince?: string; lineUseDays?: string[] } | null } {
  const time = (value: unknown) => { const at = Date.parse(String(value ?? '')); return Number.isFinite(at) ? at : null; };
  const shownAt = time(use?.shownAt);
  const days = Array.isArray(use?.days) ? use!.days.filter((day): day is string => typeof day === 'string') : [];
  const today = todayInBangkok(now);
  const sinceAt = time(use?.since);
  const keep = sinceAt === null || !days.includes(today)
    ? { ...(sinceAt === null ? { lineUseSince: now.toISOString() } : {}), ...(!days.includes(today) ? { lineUseDays: [...days, today].slice(-10) } : {}) }
    : null;
  if (shownAt !== null && now.getTime() - shownAt < UPGRADE_EVERY_MS) return { due: false, keep };
  if (reason === 'low') return { due: true, keep };
  const first = Math.min(sinceAt ?? now.getTime(), shownAt ?? now.getTime());
  const usedDays = new Set([...days, today]).size;
  return { due: now.getTime() - first >= UPGRADE_SETTLE_MS || usedDays >= UPGRADE_OFTEN_DAYS, keep };
}

/** Whether the card under an answer may come for this account (upgradeDecision). A read error counts as no (never every message). */
export async function upgradeCardDue(userId: string, now: Date = new Date(), reason: 'low' | 'weekly' = 'weekly'): Promise<boolean> {
  try {
    const { data, error } = await getSupabaseAdmin().from('cashflow_private_state')
      .select('shownAt:data->lineUpgradeShownAt,since:data->lineUseSince,days:data->lineUseDays').eq('user_id', userId).maybeSingle();
    if (error) return false;
    const { due, keep } = upgradeDecision(data as UpgradeUse | null, now, reason);
    // At most one write a day, only to remember the first chat and the day.
    if (keep) await patchPrivate(userId, keep).catch(() => undefined);
    return due;
  } catch { return false; }
}

/** Keeps when the card was last shown under an answer (best effort: a failure only means it may come once more). */
export async function markUpgradeCardShown(userId: string, now: Date = new Date()): Promise<void> {
  try { await patchPrivate(userId, { lineUpgradeShownAt: now.toISOString() }); } catch { /* shown once more at worst */ }
}
