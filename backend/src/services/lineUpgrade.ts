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

// One card per plan, swiped side by side (owner, 2026-12-14, with photos of another LINE assistant's plan cards: "การ์ดในไลน์
// มันไม่ค่อยสวย ไม่ค่อยเป็นระเบียบ ... ไม่น่าเชื่อถือ ไม่น่าเติม ... ไม่ต้องพรีเซนต์ทุกอย่าง ... พรีเซนต์ฟีเจอร์ที่พิเศษ ที่ใช้บ่อยๆ ไม่กี่
// ฟีเจอร์ก็พอ ... การพรีเซนต์ราคาที่มันถูกแบบเป็นจิตวิทยา"). Each card, in the plan's own colour (the plans page is the one place
// gradients are allowed, DESIGN.md): who it is for, the name and เลขากระรอก in the plan's outfit (the app's own pictures,
// never redrawn); one box with what is special about the plan; four short rows, the same on every card so they compare;
// then the price panel: what it comes to a day, the month's price (crossed out only when there is a real sale), what a
// year comes to a month, and the button.
type Look = { card: { start: string; end: string }; frame: string; panel: string; ink: string; soft: string; accent: string; ribbon: string; ribbonInk: string;
  box: string; boxLine: string; line: string; glow: string; chip: string; chipInk: string; outfit: string };
/** The squirrel pictures are 520 × 520, transparent: the app's own Mascot as it looks on each plan (scripts/line-plan-squirrels). */
export const PLAN_OUTFIT_RATIO = '1:1';
export const PLAN_CARD_LOOKS: Record<'pro' | 'plus' | 'free', Look> = {
  pro: { card: { start: '#4A2416', end: '#1E110C' }, frame: '#FFD16659', panel: '#1A0E0A', ink: '#FFFFFF', soft: '#D9C3B6', accent: '#FFD166', ribbon: '#FFD166', ribbonInk: '#3A1E10',
    box: '#FFFFFF14', boxLine: '#FFD16666', line: '#FFFFFF1F', glow: '#FFD16626', chip: '#FFD166', chipInk: '#3A1E10', outfit: '/plans/squirrel-pro-v2.png' },
  plus: { card: { start: '#FFE3CF', end: '#FFC59E' }, frame: '#E8915E80', panel: '#FFF1E6', ink: '#1C1917', soft: '#6B4A3A', accent: '#C24A16', ribbon: '#3A1E10', ribbonInk: '#FFFFFF',
    box: '#FFFFFFB3', boxLine: '#F2A877', line: '#C24A1626', glow: '#FFFFFF80', chip: '#3A1E10', chipInk: '#FFFFFF', outfit: '/plans/squirrel-plus-v2.png' },
  free: { card: { start: '#FFFFFF', end: '#FFF1E6' }, frame: '#F0DCCD', panel: '#FFFFFF', ink: '#1C1917', soft: '#78655A', accent: '#C24A16', ribbon: '#FFE3D1', ribbonInk: '#C24A16',
    box: '#FFF6EF', boxLine: '#F3D6C2', line: '#EFE2D8', glow: '#FFE9DB', chip: '#FFE3D1', chipInk: '#C24A16', outfit: '/plans/squirrel-free-v2.png' },
};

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
  const outfit = asset(look.outfit);
  const link = lineAppLink(opts.button.path, opts.button.label);
  const tap = link ? { action: { type: 'uri', ...link } } : {};
  const pill = (text: string, background: string, color: string) => ({ type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: background,
    paddingStart: '10px', paddingEnd: '10px', paddingTop: '3px', paddingBottom: '3px', contents: [{ type: 'text', text, size: 'xxs', weight: 'bold', color, wrap: false }] });
  const hero = {
    type: 'box', layout: 'vertical', height: '132px', paddingAll: '16px', paddingTop: '14px', ...tap,
    contents: [
      // เลขากระรอก on a soft round glow at the right; the words keep to the left 62%.
      { type: 'box', layout: 'vertical', position: 'absolute', width: '112px', height: '112px', cornerRadius: '999px', backgroundColor: look.glow, offsetEnd: '10px', offsetTop: '12px', contents: [] },
      ...(outfit ? [{ type: 'image', url: outfit, size: '128px', aspectRatio: PLAN_OUTFIT_RATIO, aspectMode: 'fit', position: 'absolute', offsetEnd: '2px', offsetTop: '4px' }] : []),
      { type: 'box', layout: 'vertical', width: '62%', contents: [
        { type: 'box', layout: 'horizontal', contents: [pill(opts.ribbon, look.ribbon, look.ribbonInk)] },
        { type: 'text', text: PLAN_PITCH[opts.tier].lead, size: 'xs', weight: 'bold', color: look.accent, margin: 'md', wrap: true },
        { type: 'text', text: opts.name, size: '3xl', weight: 'bold', color: look.ink, wrap: false },
      ] },
    ],
  };
  const special = PLAN_CARD_HIGHLIGHT[opts.tier];
  const box = {
    type: 'box', layout: 'vertical', margin: 'none', cornerRadius: '14px', backgroundColor: look.box, borderWidth: '1px', borderColor: look.boxLine,
    paddingAll: '12px', spacing: 'xs', contents: [
      { type: 'text', text: special.title, size: 'sm', weight: 'bold', color: look.ink, wrap: true },
      { type: 'text', text: special.lines, size: 'xs', color: look.soft, wrap: true },
    ],
  };
  const rows = CARD_ROWS.flatMap((row, index) => {
    const value = row.value(opts.tier);
    const line = { type: 'box', layout: 'horizontal', paddingTop: '9px', paddingBottom: '9px', contents: [
      { type: 'text', text: row.label, size: 'sm', color: look.soft, flex: 1, wrap: false },
      { type: 'text', text: value, size: 'sm', weight: 'bold', color: value === 'ไม่จำกัด' ? look.accent : look.ink, flex: 0, wrap: false, align: 'end' },
    ] };
    return index ? [{ type: 'separator', color: look.line }, line] : [line];
  });
  const panel = {
    type: 'box', layout: 'vertical', backgroundColor: look.panel, paddingAll: '16px', paddingTop: '14px', spacing: 'none', contents: [
      { type: 'box', layout: 'horizontal', contents: [pill(opts.chip, look.chip, look.chipInk)] },
      { type: 'box', layout: 'baseline', spacing: 'sm', margin: 'md', contents: [
        ...(opts.was ? [{ type: 'text', text: opts.was, size: 'sm', color: look.soft, decoration: 'line-through', flex: 0 }] : []),
        { type: 'text', text: opts.price, size: '3xl', weight: 'bold', color: look.ink, flex: 0 },
        ...(opts.per ? [{ type: 'text', text: opts.per, size: 'sm', color: look.soft, flex: 0 }] : []),
      ] },
      ...(opts.year ? [{ type: 'text', text: opts.year, size: 'xs', color: look.soft, wrap: true, margin: 'xs' }] : []),
      ...(link ? [{ type: 'button', style: 'primary', height: 'md', color: C.accent, margin: 'lg', action: { type: 'uri', ...link } }] : []),
      { type: 'text', text: opts.note, size: 'xxs', color: look.soft, align: 'center', wrap: true, margin: 'md' },
    ],
  };
  return {
    type: 'bubble', size: 'mega',
    body: {
      type: 'box', layout: 'vertical', paddingAll: '0px', spacing: 'none',
      background: { type: 'linearGradient', angle: '180deg', startColor: look.card.start, endColor: look.card.end },
      contents: [
        { type: 'box', layout: 'vertical', margin: 'none', paddingAll: '8px', paddingBottom: '12px', contents: [
          // A thin frame in the plan's colour holds the top, the special box and the rows.
          { type: 'box', layout: 'vertical', cornerRadius: '18px', borderWidth: '1px', borderColor: look.frame, paddingBottom: '6px', contents: [
            hero,
            { type: 'box', layout: 'vertical', paddingStart: '12px', paddingEnd: '12px', contents: [box] },
            { type: 'box', layout: 'vertical', paddingStart: '14px', paddingEnd: '14px', paddingTop: '6px', contents: rows },
          ] },
        ] },
        panel,
      ],
    },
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
