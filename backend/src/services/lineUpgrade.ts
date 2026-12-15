import { PLAN_LIMITS, spaceLabel, type PaidTier, type PlanTier } from '../../../shared/plans.js';
import { PLAN_PITCH } from '../../../shared/planPitch.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { PLUS_CHECKOUT_OPEN, PRO_CHECKOUT_OPEN, planPriceDetails, proPriceDetails } from '../../../shared/proPricing.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { freeMonthlyTokens } from './lineFirst.js';
import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, lineAppLink } from './lineCards.js';
import { LINE_PLAN_CARD_FOLDER, LINE_PLAN_CARD_IMAGES } from './linePlanCardImages.js';

// Plus and Pro in LINE (owner, 2026-11-16: "เอาโฆษณาแบบพวกการเติมโปรเนี่ยลงในไลน์ด้วยนะ ... กดปุ่มแบบสมัครสมาชิกโปร ... ให้มัน
// สมัครง่ายมากขึ้น"; chose "ตอนโทเคนหมด + ในเมนู"). One card with both plans and a button each that opens the plans page in
// LINE with that plan chosen. It comes when an account without a paid plan runs out of เลขา's tokens, when they run low
// (at most once a week), when someone types แพ็กเกจ / สมัคร Pro / อัปเกรด or presses it in เมนูเพิ่มเติม, and at most once a
// week under an answer. Only ever in a reply to the person's own message: never pushed (no LINE quota).

export type UpgradeReason = 'out' | 'low' | 'menu' | 'weekly' | 'reminders';
/** The card under an answer (low tokens or the weekly one) comes at most this often per account. */
export const UPGRADE_EVERY_MS = 7 * 86_400_000;

const ALT: Record<UpgradeReason, string> = {
  out: 'เดือนนี้ใช้เลขาครบสิทธิ์แล้ว',
  low: 'ใกล้ใช้เลขาครบสิทธิ์ของเดือนนี้',
  menu: 'แพ็กเกจ Free Plus และ Pro',
  weekly: 'ใช้เลขาได้มากขึ้นกับ Plus และ Pro',
  reminders: 'เดือนนี้เตือนใน LINE ครบโควต้าแล้ว',
};

const baht = (value: number) => `฿${value.toLocaleString('en-US')}`;
const asset = (path: string) => lineAppLink(path)?.uri;

// One card per plan, swiped side by side (owner, 2026-12-14, with photos of another LINE assistant's plan cards: "การ์ดในไลน์
// มันไม่ค่อยสวย ไม่ค่อยเป็นระเบียบ ... ไม่น่าเชื่อถือ ไม่น่าเติม ... ไม่ต้องพรีเซนต์ทุกอย่าง ... การพรีเซนต์ราคาที่มันถูกแบบเป็นจิตวิทยา").
// Design B, the member card (owner, 2026-12-16: "พวกฟังก์ชัน Pro ฟังก์ชัน Plus อ่ะกูไม่ชอบเลย มันดูเหมือน AI เกิน มันดูไม่พรีเมียม
// ดูไม่แพง ดูไม่น่าเติม", then picked "B" of three drawn options): white, and on top the plan as a flat member card in its own
// colour (Pro black with gold, Plus CI orange, Free warm sand), เลขากระรอก in the plan's outfit (the app's own pictures, never
// redrawn), what is special in one line; then four short rows, the same on every card so they compare; then the price with
// what it comes to a day, and the button. No gradients, no icons, no pills.
type Look = { card: string; border: string; ring: string; label: string; soft: string; button: string; buttonInk: string; buttonLine: string; outfit: string };
/** The squirrel pictures are 520 × 520, transparent: the app's own Mascot as it looks on each plan (scripts/line-plan-squirrels). */
export const PLAN_OUTFIT_RATIO = '1:1';
export const PLAN_CARD_LOOKS: Record<'pro' | 'plus' | 'free', Look> = {
  pro: { card: '#141110', border: '#3A2E25', ring: '#D9B26A4D', label: '#D9B26A', soft: '#FFFFFFBF', button: '#A63F1B', buttonInk: '#FFFFFF', buttonLine: '#A63F1B', outfit: '/plans/squirrel-pro-v2.png' },
  plus: { card: '#C24A16', border: '#C24A16', ring: '#FFFFFF33', label: '#FFFFFF', soft: '#FFFFFFD9', button: '#1C1917', buttonInk: '#FFFFFF', buttonLine: '#1C1917', outfit: '/plans/squirrel-plus-v2.png' },
  free: { card: '#F3ECE4', border: '#E8DED3', ring: '#A63F1B26', label: '#1C1917', soft: '#6B5D52', button: '#FFFFFF', buttonInk: '#1C1917', buttonLine: '#D6CFC7', outfit: '/plans/squirrel-free-v2.png' },
};
/** The words under the member card. */
export const PLAN_CARD_INK = { ink: '#1C1917', muted: '#7D7772', line: '#EFECE8' } as const;

/** The four rows every card shows, so the three compare: what is used most, in a month (shared/plans.ts PLAN_LIMITS). */
const L = PLAN_LIMITS;
const perMonth = (value: number | null, unit: string) => (value === null ? 'ไม่จำกัด' : `${value} ${unit}/เดือน`);
const CARD_ROWS: readonly { label: string; value: (tier: PlanTier) => string }[] = [
  { label: 'ตั้งเตือนใน LINE', value: tier => perMonth(L[tier].timedRemindersPerMonth, 'ครั้ง') },
  { label: 'อ่านบิลและสลิป', value: tier => perMonth(L[tier].billReadsPerMonth, 'ใบ') },
  { label: 'ออกเอกสารให้ลูกค้า', value: tier => perMonth(L[tier].documentsPerMonth, 'ฉบับ') },
  { label: 'คลังเก็บเอกสาร', value: tier => spaceLabel(L[tier].vaultBytes) },
];
/** What is special about each plan, in one box: its title, then what it brings, short. */
export const PLAN_CARD_HIGHLIGHT: Record<PlanTier, { title: string; lines: string }> = {
  pro: { title: 'เลขาดูแลครบ ไม่ต้องนับโควต้า', lines: 'ตั้งเตือนและอ่านบิลไม่จำกัด\nผู้ช่วยภาษีพาไปยื่น · รายงานกำไร' },
  plus: { title: 'เลขาทักทุกเช้า 8 โมง', lines: 'บอกงานที่ต้องส่งและเงินที่ควรเข้า\nข้อความตามเงินลูกค้า · โลโก้บนเอกสาร' },
  free: { title: 'จดเงินใน LINE ได้ไม่จำกัด', lines: 'พิมพ์บอกก็จดให้ · เชื่อม Google Sheets\nลงปฏิทินได้ไม่จำกัด' },
};

function planBubble(opts: PlanCardFacts) {
  const look = PLAN_CARD_LOOKS[opts.tier];
  const ink = PLAN_CARD_INK;
  const outfit = asset(look.outfit);
  const link = lineAppLink(opts.button.path, opts.button.label);
  const tap = link ? { action: { type: 'uri', ...link } } : {};
  const special = PLAN_CARD_HIGHLIGHT[opts.tier];
  const ring = (size: number, end: number, top: number) => ({ type: 'box', layout: 'vertical', position: 'absolute', width: `${size}px`, height: `${size}px`,
    offsetEnd: `${end}px`, offsetTop: `${top}px`, cornerRadius: `${size}px`, borderWidth: '1px', borderColor: look.ring, contents: [{ type: 'filler' }] });
  // The member card: the plan's colour, two thin rings, เลขากระรอก at the bottom right, the name large.
  const member = {
    type: 'box', layout: 'vertical', height: '178px', cornerRadius: '14px', backgroundColor: look.card, borderWidth: '1px', borderColor: look.border,
    paddingAll: '16px', ...tap, contents: [
      ring(200, -40, -40), ring(110, 12, 12),
      ...(outfit ? [{ type: 'image', url: outfit, size: '104px', aspectRatio: PLAN_OUTFIT_RATIO, aspectMode: 'fit', position: 'absolute', offsetEnd: '6px', offsetBottom: '2px' }] : []),
      { type: 'box', layout: 'horizontal', contents: [
        { type: 'text', text: 'Krarok Member', size: 'xxs', color: look.soft, flex: 1 },
        { type: 'text', text: opts.ribbon, size: 'xxs', weight: 'bold', color: look.label, flex: 0 },
      ] },
      { type: 'text', text: opts.name, size: '3xl', weight: 'bold', color: look.label, wrap: false },
      { type: 'filler' },
      { type: 'box', layout: 'vertical', width: '60%', contents: [
        { type: 'text', text: special.title, size: 'xs', color: look.soft, wrap: true },
      ] },
    ],
  };
  const rows = CARD_ROWS.map(row => ({ type: 'box', layout: 'horizontal', paddingTop: '7px', paddingBottom: '7px', contents: [
    { type: 'text', text: row.label, size: 'sm', color: ink.muted, flex: 1, wrap: false },
    { type: 'text', text: row.value(opts.tier), size: 'sm', color: ink.ink, flex: 0, wrap: false, align: 'end' },
  ] }));
  const price = {
    type: 'box', layout: 'horizontal', margin: 'lg', alignItems: 'center', contents: [
      { type: 'box', layout: 'vertical', flex: 1, contents: [
        { type: 'box', layout: 'baseline', spacing: 'xs', contents: [
          ...(opts.was ? [{ type: 'text', text: opts.was, size: 'xs', color: ink.muted, decoration: 'line-through', flex: 0 }] : []),
          { type: 'text', text: opts.price, size: 'xxl', weight: 'bold', color: ink.ink, flex: 0 },
          ...(opts.per ? [{ type: 'text', text: opts.per, size: 'xs', color: ink.muted, flex: 0 }] : []),
        ] },
        { type: 'text', text: opts.chip, size: 'xxs', color: ink.muted, wrap: true },
      ] },
      ...(link ? [{ type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: look.button, borderWidth: '1px', borderColor: look.buttonLine,
        paddingStart: '16px', paddingEnd: '16px', paddingTop: '9px', paddingBottom: '9px', action: { type: 'uri', ...link },
        contents: [{ type: 'text', text: opts.button.label, size: 'sm', weight: 'bold', color: look.buttonInk, align: 'center', wrap: false }] }] : []),
    ],
  };
  return {
    type: 'bubble', size: 'mega',
    body: {
      type: 'box', layout: 'vertical', paddingAll: '12px', spacing: 'none', backgroundColor: C.white,
      contents: [
        member,
        { type: 'box', layout: 'vertical', paddingStart: '4px', paddingEnd: '4px', paddingTop: '10px', contents: [
          ...rows,
          { type: 'text', text: special.lines, size: 'xxs', color: ink.muted, wrap: true, margin: 'sm' },
          price,
          ...(opts.year ? [{ type: 'text', text: opts.year, size: 'xxs', color: ink.muted, wrap: true, margin: 'md' }] : []),
          { type: 'text', text: opts.note, size: 'xxs', color: ink.muted, wrap: true, margin: opts.year ? 'xs' : 'md' },
        ] },
      ],
    },
    styles: { body: { backgroundColor: C.white } },
  };
}

/** "วันละไม่ถึง ฿6": a month's price a day, the next whole baht up. */
const perDay = (month: number) => `ตกวันละไม่ถึง ${baht(Math.ceil(month / 30))}`;

/** What one plan card says: every word and figure on it (the picture of it is made from exactly this). */
export type PlanCardFacts = {
  tier: PlanTier; ribbon: string; name: string; price: string; per?: string; was?: string; chip: string; year?: string; note: string; button: { label: string; path: string };
};

/** Free, Plus and Pro (Pro first), with the prices of the moment. */
export function planCardFacts(now: Date = new Date()): PlanCardFacts[] {
  const pro = proPriceDetails('month', now);
  const fee = 'ราคายังไม่รวมค่าธรรมเนียมชำระเงิน แสดงยอดก่อนกดจ่าย';
  const open = (tier: PaidTier) => (tier === 'plus' ? PLUS_CHECKOUT_OPEN : PRO_CHECKOUT_OPEN);
  // The month leads, the smallest figure (owner, 2026-12-05: "impression แรกคือตัวเลขที่น้อย"), with what it comes to a day; the
  // year is told as what it comes to a month. A crossed-out price only when the month really is on sale.
  const priced = (tier: PaidTier) => {
    const month = planPriceDetails(tier, 'month', now)!;
    const year = open(tier).year ? planPriceDetails(tier, 'year', now) : undefined;
    const monthSale = tier === 'pro' && pro.saving > 0;
    return {
      price: baht(month.price), per: '/เดือน', chip: perDay(month.price),
      ...(monthSale ? { was: baht(pro.regular) } : {}),
      ...(year && year.saving > 0 ? { year: `จ่ายรายปี เดือนละไม่ถึง ${baht(Math.ceil(year.price / 12))} · ประหยัด ${baht(year.saving)}` } : {}),
    };
  };
  return [
    { tier: 'pro', ribbon: 'แนะนำ', name: 'Pro', ...priced('pro'), note: fee, button: { label: 'สมัคร Pro', path: '/plans?tier=pro' } },
    { tier: 'plus', ribbon: 'ยอดนิยม', name: 'Plus', ...priced('plus'), note: fee, button: { label: 'สมัคร Plus', path: '/plans?tier=plus' } },
    { tier: 'free', ribbon: 'เริ่มต้น', name: 'Free', price: '฿0', per: 'ตลอดไป', chip: 'ใช้ได้ตลอด ไม่ต้องผูกบัตร', note: 'ใช้ได้เลยตอนนี้ อัปเกรดเมื่อไหร่ก็ได้',
      button: { label: 'ดูแพ็กเกจทั้งหมด', path: '/plans' } },
  ];
}

/** Everything a card's picture shows, as one string: the picture is used only while it still says exactly this. */
export function planCardWords(facts: PlanCardFacts): string {
  return JSON.stringify({ ...facts, lead: PLAN_PITCH[facts.tier].lead, special: PLAN_CARD_HIGHLIGHT[facts.tier], rows: CARD_ROWS.map(row => [row.label, row.value(facts.tier)]) });
}

// The card as a picture in the CI typeface (owner, 2026-12-14: "อยากได้ฟอนต์ของเรา ... เรียบหรูมากกว่า"): LINE writes a card's
// words in the phone's own font, so each plan's card is drawn by scripts/render-line-plan-cards.mts (Prompt, as the app) and
// the whole picture opens the plans page. When a price or limit changes and the picture no longer says the same, the card
// goes back to LINE's own words until the pictures are drawn again (tests/line-upgrade.test.ts says so before a deploy).
function planPicture(facts: PlanCardFacts) {
  const picture = LINE_PLAN_CARD_IMAGES[facts.tier];
  const url = picture.words === planCardWords(facts) ? asset(`${LINE_PLAN_CARD_FOLDER}/${picture.file}`) : undefined;
  const link = lineAppLink(facts.button.path, facts.button.label);
  if (!url || !link) return null;
  return {
    type: 'bubble', size: 'mega',
    hero: { type: 'image', url, size: 'full', aspectRatio: `${picture.width}:${picture.height}`, aspectMode: 'cover', action: { type: 'uri', ...link } },
  };
}

/** Free, Plus and Pro as cards side by side (Pro first), the prices of the moment, each opening the plans page. */
export function buildLineUpgradeCard(reason: UpgradeReason, now: Date = new Date(), opts: { pictures?: boolean } = {}): LineMessage {
  const facts = planCardFacts(now);
  const bubbles = facts.map(fact => (opts.pictures === false ? null : planPicture(fact)) ?? planBubble(fact));
  const [p, q] = facts;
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
