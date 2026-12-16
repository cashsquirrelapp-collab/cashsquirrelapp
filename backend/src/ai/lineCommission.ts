import { todayInBangkok } from '../../../shared/dueJobs.js';
import { thaiMonthYear } from '../../../shared/filingCalendar.js';
import { patchPrivate } from '../repositories/accounts.js';
import type { LineMessage } from '../services/line.js';
import type { UserRow } from '../services/lineAssistant.js';
import { recordRef, savedMark } from './crossChannel.js';
import { proposalBaseVersion } from './proposals.js';
import { confirmProposal, type AssistantDb } from './service.js';
import { supabaseAssistantDb } from './supabaseDb.js';
import { createToolbox } from './tools.js';

// A page admin's commission, tallied in LINE (owner, 2026-12-16, "ทำเลย เวอร์ชันง่ายสุด"; a commenter who runs shops' pages
// for 0.6% of every order: "ต้องมานั่งคำนวณเองทุกๆวัน มันเสียเวลา"). The shop's rate is told once ("ร้านเอ คอม 0.6%") and
// kept; after that the day's sales ("ร้านเอ 48,500") add their commission to ONE job per shop per month, unpaid until the
// month's last day. "สรุปค่าคอม" answers the month. Rules and code only: no model, no tokens. Saved through the same
// tools and checks as เลขา's cards (createToolbox + confirmProposal), confirmed at once.

export const COMMISSION_KEY = 'commissionShops';
/** One month of one shop: its job, the sales told and the commission they made, the days sales came in. */
export interface CommissionMonth { jobId: string | null; sales: number; commission: number; days: string[] }
export interface CommissionShop { name: string; rate: number; months: Record<string, CommissionMonth> }
export type CommissionShops = Record<string, CommissionShop>;

export type CommissionRequest =
  | { kind: 'rate'; key: string; name: string; rate: number; sales: number | null }
  | { kind: 'sales'; key: string; sales: number }
  | { kind: 'summary'; key: string | null; previous: boolean };

const MAX_SHOPS = 30;
const KEEP_MONTHS = 3;
const COMMISSION_WORD = /(?:ค่า)?คอม(?:มิชชั่น|มิชชัน|มิสชั่น)?|commission/gi;
const PERCENT = /(\d{1,2}(?:\.\d{1,3})?)\s*(?:%|เปอร์เซ็นต์|เปอร์เซ็น|เปอร์)/g;
// Anything that makes it a one-off record for เลขา (a pay day, paid to someone, a month): not the tally.
const ONE_OFF = /วันที่|จ่าย|โอน|ชำระ|เดือน|พรุ่งนี้|เมื่อวาน|ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค|ให้(?:แอดมิน|เซล|ทีม|น้อง|พี่)|\n/;
const SALES = /(?:ยอด(?:ขาย)?\s*(?:วันนี้|รวม|ทั้งวัน)?\s*)?(-)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:บาท|บ\.)?/g;
const FILLER = /^(?:ตั้ง|ร้านนี้|ได้|ให้|ละ|นะ|ครับ|ค่ะ|คะ|จ้า|จาก|ของ|เป็น|คือ|ที่)+|(?:ได้|ให้|ละ|นะ|ครับ|ค่ะ|คะ|จ้า|จาก|ของ|เป็น|คือ|ที่)+$/g;
const SUMMARY = /สรุป(?:ยอด)?ค่าคอม|ค่าคอม(?:ทั้งหมด)?(?:เดือน(?:นี้|ที่แล้ว|ก่อน)|รวม)|ค่าคอม[^\d]{0,30}(?:เท่าไหร่|เท่าไร|กี่บาท)/;

const round2 = (value: number) => Math.round(value * 100) / 100;
export const shopKey = (name: string) => name.normalize('NFC').toLowerCase().replace(/[\s,]+/g, '');
const money = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const rateText = (rate: number) => `${rate.toLocaleString('en-US', { maximumFractionDigits: 3 })}%`;
const monthName = (month: string) => thaiMonthYear(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
const previousMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);

/** The account's shops as kept, anything malformed left out. */
export function readShops(value: unknown): CommissionShops {
  if (!value || typeof value !== 'object') return {};
  const shops: CommissionShops = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const shop = raw as Partial<CommissionShop> | null;
    if (!shop || typeof shop.name !== 'string' || typeof shop.rate !== 'number' || !(shop.rate > 0)) continue;
    const months: Record<string, CommissionMonth> = {};
    for (const [month, rawMonth] of Object.entries(shop.months && typeof shop.months === 'object' ? shop.months : {})) {
      const m = rawMonth as Partial<CommissionMonth> | null;
      if (!/^\d{4}-\d{2}$/.test(month) || !m || typeof m.sales !== 'number' || typeof m.commission !== 'number') continue;
      months[month] = { jobId: typeof m.jobId === 'string' ? m.jobId : null, sales: m.sales, commission: m.commission, days: Array.isArray(m.days) ? m.days.filter(day => typeof day === 'string') : [] };
    }
    shops[key] = { name: shop.name, rate: shop.rate, months };
  }
  return shops;
}

const amountOf = (match: RegExpMatchArray) => (match[1] ? -1 : 1) * Number(`${match[2].replace(/,/g, '')}.${match[3] ?? '0'}`);

/** What the message asks of the tally, or null when it is not about it (it goes on to the other rules and เลขา). */
export function commissionRequest(input: string, shops: CommissionShops): CommissionRequest | null {
  const text = input.normalize('NFC').trim().replace(/[ \t]+/g, ' ');
  if (!text || text.length > 80 || /\n/.test(text)) return null;
  const keys = Object.keys(shops).sort((a, b) => b.length - a.length);
  const compact = shopKey(text);
  // "สรุปค่าคอม", "ค่าคอมเดือนนี้เท่าไหร่", "สรุปค่าคอมร้านเอเดือนที่แล้ว": only for an account that keeps a tally.
  if (keys.length && SUMMARY.test(text) && !/\d/.test(text)) {
    return { kind: 'summary', key: keys.find(key => compact.includes(key)) ?? null, previous: /เดือน(?:ที่แล้ว|ก่อน)/.test(text) };
  }
  const percents = [...text.matchAll(PERCENT)];
  if (percents.length === 1 && new RegExp(COMMISSION_WORD.source, 'i').test(text)) {
    const rate = Number(percents[0][1]);
    if (!(rate > 0 && rate <= 50)) return null;
    let rest = text.replace(PERCENT, ' ').replace(COMMISSION_WORD, ' ');
    if (ONE_OFF.test(rest)) return null;
    const amounts = [...rest.matchAll(SALES)];
    if (amounts.length > 1) return null;
    const sales = amounts.length ? amountOf(amounts[0]) : null;
    if (sales !== null && !(sales > 0)) return null;
    if (amounts.length) rest = rest.replace(amounts[0][0], ' ');
    const name = rest.replace(/[“”"'()\[\]:=·.,]/g, ' ').replace(/\s+/g, ' ').trim().replace(FILLER, '').trim();
    if (!name || name.length > 40 || !/[ก-๙a-z]/i.test(name)) return null;
    return { kind: 'rate', key: shopKey(name), name, rate, sales };
  }
  // "ร้านเอ 48,500", "ร้านเอ ยอดขายวันนี้ 48,500 บาท", "ร้านเอ -48,500" for a shop whose rate is kept.
  for (const key of keys) {
    if (!compact.startsWith(key)) continue;
    const match = /^(?:ยอด(?:ขาย)?)?(?:วันนี้|รวม|ทั้งวัน)?(-)?(\d+)(?:\.(\d{1,2}))?(?:บาท|บ\.)?$/.exec(compact.slice(key.length));
    if (!match) return null;
    const sales = (match[1] ? -1 : 1) * Number(`${match[2]}.${match[3] ?? '0'}`);
    return sales ? { kind: 'sales', key, sales } : null;
  }
  return null;
}

/** The month's lines for one shop, as they can be sent to the shop. */
function monthLines(shop: CommissionShop, month: CommissionMonth): string[] {
  return [`ยอดขายรวม: ${money(month.sales)} (${month.days.length} วัน)`, `ค่าคอม ${rateText(shop.rate)}: ${money(month.commission)}`];
}

export function summaryText(shops: CommissionShops, request: Extract<CommissionRequest, { kind: 'summary' }>, today: string): string {
  const month = request.previous ? previousMonth(today.slice(0, 7)) : today.slice(0, 7);
  const listed = (request.key ? [request.key] : Object.keys(shops)).filter(key => shops[key]?.months[month]?.sales);
  if (!listed.length) return `เดือน${monthName(month)}ยังไม่มียอดขายที่ส่งมาครับ\nขายเสร็จแต่ละวัน พิมพ์ยอดรวมมาได้เลย เช่น “${shops[request.key ?? Object.keys(shops)[0]]?.name ?? 'ร้านเอ'} 48,500”`;
  if (listed.length === 1) {
    const shop = shops[listed[0]];
    return [`สรุปยอดขาย${shop.name} ${monthName(month)}`, ...monthLines(shop, shop.months[month])].join('\n');
  }
  const total = round2(listed.reduce((sum, key) => sum + shops[key].months[month].commission, 0));
  return [`สรุปค่าคอมเดือน ${monthName(month)} ครับ`,
    ...listed.map(key => `${shops[key].name}: ยอดขาย ${money(shops[key].months[month].sales)} · ค่าคอม ${money(shops[key].months[month].commission)}`),
    `รวมค่าคอม: ${money(total)}`].join('\n');
}

const SUMMARY_TAP = { items: [{ type: 'action' as const, action: { type: 'message' as const, label: 'สรุปค่าคอม', text: 'สรุปค่าคอม' } }] };

export interface CommissionDeps {
  db?: AssistantDb;
  now?: Date;
  /** Keeps the account's shops (tests replace it). */
  keep?: (userId: string, shops: CommissionShops) => Promise<void>;
  /** Confirms the prepared card (tests replace it). */
  confirm?: (proposalId: string) => Promise<{ jobId?: string }>;
}

/** The job of the month: edited when it is still there, added when it is not (deleted in the app meanwhile). */
async function saveMonthJob(user: UserRow, shop: CommissionShop, month: string, current: CommissionMonth, today: string, db: AssistantDb,
  confirm: (proposalId: string) => Promise<{ jobId?: string }>): Promise<{ jobId: string | null; name: string }> {
  const { user: account, versions, absentRecords } = await db.loadAccount(user.user_id);
  if (account.user_id !== user.user_id) throw new Error('account mismatch');
  const proposals = { save: (proposal: Parameters<AssistantDb['saveProposal']>[0]) => db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }) };
  const run = createToolbox({ user: account, proposals, memory: { remember: async () => undefined }, channel: 'line' });
  const name = `ค่าคอม${shop.name} ${monthName(month)}`;
  const note = `ยอดขาย ${current.days.length} วัน รวม ${money(current.sales)} × ${rateText(shop.rate)}`;
  const exists = Boolean(current.jobId) && ((account.jobs || []) as { id?: string }[]).some(job => job?.id === current.jobId);
  if (exists && current.commission <= 0) {
    const outcome = await run({ id: 'line-commission', name: 'propose_delete_job', args: { job_id: current.jobId } });
    if (outcome.card?.kind === 'confirm') await confirm(outcome.card.id);
    return { jobId: null, name };
  }
  if (current.commission <= 0) return { jobId: null, name };
  const outcome = exists
    ? await run({ id: 'line-commission', name: 'propose_edit_job', args: { job_id: current.jobId, value: current.commission, note } })
    : await run({ id: 'line-commission', name: 'propose_add_job', args: { name, client: shop.name, value: current.commission, type: 'ค่าคอม', delivered: true,
      delivery_date: today, payment_status: 'unpaid', pay_date: lastDay(month), wht_rate: 0, note } });
  if (outcome.card?.kind !== 'confirm') throw new Error('commission job not prepared');
  const done = await confirm(outcome.card.id);
  return { jobId: done.jobId ?? current.jobId, name };
}

/** เลขา's answer to a message about the commission tally, or null when the message is about something else. */
export async function lineCommissionTurn(user: UserRow, input: string, deps: CommissionDeps = {}): Promise<{ messages: LineMessage[]; text: string } | null> {
  const shops = readShops((user.notif_settings as Record<string, unknown> | undefined)?.[COMMISSION_KEY]);
  const request = commissionRequest(input, shops);
  if (!request) return null;
  const today = todayInBangkok(deps.now ?? new Date());
  const keep = deps.keep ?? (async (userId: string, next: CommissionShops) => { await patchPrivate(userId, { [COMMISSION_KEY]: next }); });
  const reply = (text: string, tap = true) => ({ messages: [{ type: 'text', text, ...(tap ? { quickReply: SUMMARY_TAP } : {}) } as LineMessage], text });
  if (request.kind === 'summary') return reply(summaryText(shops, request, today), false);

  const next: CommissionShops = { ...shops };
  let shop = shops[request.key];
  if (request.kind === 'rate') {
    if (!shop && Object.keys(shops).length >= MAX_SHOPS) return reply(`จำค่าคอมได้สูงสุด ${MAX_SHOPS} ร้านครับ`, false);
    const changed = Boolean(shop) && shop.rate !== request.rate;
    shop = { name: shop?.name ?? request.name, rate: request.rate, months: shop?.months ?? {} };
    next[request.key] = shop;
    if (request.sales === null) {
      await keep(user.user_id, next);
      user.notif_settings = { ...(user.notif_settings || {}), [COMMISSION_KEY]: next } as UserRow['notif_settings'];
      return reply([changed ? `เปลี่ยนค่าคอม${shop.name}เป็น ${rateText(shop.rate)} แล้วครับ ใช้กับยอดที่ส่งต่อจากนี้` : `จำไว้แล้วครับ ${shop.name} ค่าคอม ${rateText(shop.rate)}`,
        `ขายเสร็จแต่ละวัน พิมพ์ยอดรวมมาได้เลย เช่น “${shop.name} 48,500”`,
        `พิมพ์ยอดผิด ใส่ลบข้างหน้าเพื่อหักออก เช่น “${shop.name} -48,500”`,
        'ดูยอดทั้งเดือน พิมพ์ “สรุปค่าคอม”'].join('\n'));
    }
  }
  const sales = request.kind === 'rate' ? request.sales! : request.sales;
  const month = today.slice(0, 7);
  const before = shop.months[month] ?? { jobId: null, sales: 0, commission: 0, days: [] };
  const commission = round2(sales * shop.rate / 100);
  const current: CommissionMonth = { jobId: before.jobId, sales: round2(before.sales + sales), commission: round2(before.commission + commission),
    days: sales > 0 && !before.days.includes(today) ? [...before.days, today] : before.days };
  if (current.sales < 0 || current.commission < 0) return reply(`หักไม่ได้ครับ ยอดขาย${shop.name}เดือนนี้มีอยู่ ${money(before.sales)}`);
  const db = deps.db ?? supabaseAssistantDb;
  const saved = await saveMonthJob(user, shop, month, current, today, db, deps.confirm ?? (proposalId => confirmProposal(db, user.user_id, proposalId, { channel: 'line' })));
  current.jobId = saved.jobId;
  const months = Object.fromEntries(Object.entries({ ...shop.months, [month]: current }).sort(([a], [b]) => a.localeCompare(b)).slice(-KEEP_MONTHS));
  next[request.key] = { ...shop, months };
  await keep(user.user_id, next);
  user.notif_settings = { ...(user.notif_settings || {}), [COMMISSION_KEY]: next } as UserRow['notif_settings'];

  // The first sales of a new month bring last month's summary with them.
  const last = !before.days.length ? shop.months[previousMonth(month)] : undefined;
  const lines = [
    ...(request.kind === 'rate' ? [`จำไว้แล้วครับ ${shop.name} ค่าคอม ${rateText(shop.rate)}`] : []),
    sales > 0 ? `จดค่าคอม${shop.name}แล้วครับ` : `หักยอดขาย${shop.name}ออกแล้วครับ`,
    `ยอดขาย: ${money(Math.abs(sales))}`,
    `ค่าคอม ${rateText(shop.rate)}: ${sales > 0 ? '' : '-'}${money(Math.abs(commission))}`,
    `เดือนนี้รวม: ${money(current.commission)} (ยอดขาย ${money(current.sales)} · ${current.days.length} วัน)`,
    ...(last?.sales ? ['', `สรุปเดือน ${monthName(previousMonth(month))}`, ...monthLines(shop, last)] : []),
  ];
  const ref = saved.jobId ? recordRef({ kind: 'edit_job', jobId: saved.jobId }) : null;
  return { messages: [{ type: 'text', text: lines.join('\n'), quickReply: SUMMARY_TAP } as LineMessage],
    text: `${lines.join('\n')}${saved.jobId ? `\n${savedMark('บันทึกค่าคอมแล้ว', saved.name, ref)}` : ''}` };
}
