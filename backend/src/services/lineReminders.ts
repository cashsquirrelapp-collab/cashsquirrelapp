import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, lineAppLink, lineCard, lineJobItem } from './lineCards.js';
import { dueRefFromDigestId, encodeDueAction, partialPrompt } from './lineDuePayments.js';
import { encodeDeliverAction } from './lineDeliveryActions.js';
import type { MorningInsight } from './morningInsights.js';
import { reminderKindOf } from '../../../shared/jobReminders.js';

/**
 * A rounded tap target under เลขา's message (a Flex box with a postback or link action). Owner, 2026-10-27 (chat cards direction A,
 * "ของไลน์เอาตามคำแนะนำ"): ได้รับแล้ว is the one orange button, the others are quiet grey, corners 10px as in the app.
 */
function duePill(label: string, action: Record<string, unknown>, primary = false) {
  return {
    type: 'box', layout: 'vertical', flex: 1, cornerRadius: '10px', paddingTop: '10px', paddingBottom: '10px',
    backgroundColor: primary ? C.accent : C.subtle, borderWidth: '1px', borderColor: primary ? C.accent : C.subtle,
    action: { type: 'postback', label, ...action },
    contents: [{ type: 'text', text: label, size: 'xs', weight: 'bold', color: primary ? C.white : C.text, align: 'center' }],
  };
}

/** ได้รับแล้ว / ยังไม่ได้ / ได้ไม่ครบ under a job that is due today or overdue (owner, 2026-10-22). */
function dueButtons(job: JobWithDiff) {
  const ref = dueRefFromDigestId(job.id);
  const paid = ref && encodeDueAction('paid', ref);
  const later = ref && encodeDueAction('later', ref);
  if (!ref || !paid || !later) return null;
  const partial = ref.installmentId ? null : encodeDueAction('partial', ref);
  const name = job.name.slice(0, 120);
  return {
    type: 'box', layout: 'horizontal', spacing: 'sm', margin: 'md',
    contents: [
      duePill('ได้รับแล้ว', { data: paid, displayText: `ได้รับเงินแล้ว · ${name}` }, true),
      duePill('ยังไม่ได้', { data: later, displayText: `ยังไม่ได้รับเงิน · ${name}` }),
      // Opens the keyboard with the code filled in; the amount typed after it is recorded.
      ...(partial ? [duePill('ได้ไม่ครบ', { data: partial, inputOption: 'openKeyboard', fillInText: partialPrompt(ref) })] : []),
    ],
  };
}

export { findDeliveriesDue, findJobsNeedingAttention, paymentsToRemind, todayInBangkok, type DeliveryDue, type JobRow, type JobWithDiff } from '../../../shared/dueJobs.js';
import { findJobsNeedingAttention, paymentsToRemind, todayInBangkok, type DeliveryDue, type JobRow, type JobWithDiff } from '../../../shared/dueJobs.js';

/** LINE takes 5 messages in one push and counts the push once: the morning never needs more than one. */
const PUSH_LIMIT = 5;
const clip = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const baht = (amount: number) => `฿${amount.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;

/** เลขา's words in a plain white bubble, with taps under them when there are any. */
function wordsBubble(sentence: string, taps: Record<string, unknown> | null): LineMessage {
  if (!taps) return { type: 'text', text: sentence };
  return {
    type: 'flex', altText: sentence.slice(0, 380),
    contents: { type: 'bubble', size: 'kilo', body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: 'md', contents: [
      { type: 'text', text: sentence, size: 'sm', color: C.text, wrap: true },
      { ...taps, margin: 'lg' },
    ] } },
  } as LineMessage;
}

/** ส่งแล้ว / ยังไม่ส่ง under a job to deliver (lineDeliveryActions.ts). */
function deliverButtons(item: DeliveryDue) {
  const done = encodeDeliverAction('done', item.id);
  const later = encodeDeliverAction('later', item.id);
  if (!done || !later) return null;
  const name = clip(item.name || 'งาน', 120);
  return { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
    duePill('ส่งแล้ว', { data: done, displayText: `ส่งงานแล้ว · ${name}` }, true),
    duePill('ยังไม่ส่ง', { data: later, displayText: `ยังไม่ได้ส่ง · ${name}` }),
  ] };
}

export interface ReminderBubbleJob { id: string; name?: string; isPosted?: boolean; pending?: number; remindKind?: string | null;
  installments?: { id: string; status?: string; dueDate?: string | null }[] }

/** เตือนงานตามวันและเวลา (send-job-reminders.ts): เลขา's words in the 08:00 messages' bubble, with the taps of what it is about
 *  (shared/jobReminders.ts reminderKindOf): ส่งแล้ว / ยังไม่ส่ง under the work not delivered yet, ได้รับแล้ว / ยังไม่ได้ under
 *  money still owed (the next installment of a job paid in installments), none for anything else. `buttons: false` is the
 *  fallback if LINE refuses them. */
export function jobReminderBubble(sentence: string, job: ReminderBubbleJob, buttons = true): LineMessage {
  const kind = reminderKindOf(job);
  let taps: Record<string, unknown> | null = null;
  if (buttons && kind === 'deliver' && job.isPosted === false) taps = deliverButtons({ id: job.id, name: job.name || 'งาน' } as DeliveryDue);
  if (buttons && kind === 'payment' && Number(job.pending) > 0) {
    const next = job.installments?.length
      ? job.installments.filter(row => row.status !== 'paid').sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))[0]
      : null;
    if (!job.installments?.length || next) taps = dueButtons({ id: next ? `${job.id}:${next.id}` : job.id, name: job.name || 'งาน' } as JobWithDiff);
  }
  return wordsBubble(sentence, taps);
}

function deliverySentence(d: DeliveryDue, call: string): string {
  const what = `${clip(d.name || 'งาน')}${d.client ? ` ให้${clip(d.client, 40)}` : ''}`;
  return d.diffDays < 0 ? `${call}${what} เลยกำหนดส่งมา ${-d.diffDays} วันแล้วนะครับ`
    : d.diffDays === 0 ? `${call}วันนี้ต้องส่ง ${what} นะครับ`
    : d.diffDays === 1 ? `${call}พรุ่งนี้ต้องส่ง ${what} นะครับ`
    : `${call}อีก ${d.diffDays} วันต้องส่ง ${what} นะครับ`;
}

function paymentSentence(job: JobWithDiff, call: string): string {
  const what = `${clip(job.name || 'งาน')}${job.client ? ` จาก${clip(job.client, 40)}` : ''} ${baht(job.pending)}`;
  return job.diffDays < 0 ? `${call}ยังไม่ได้รับเงิน ${what} เลยกำหนดมา ${-job.diffDays} วันแล้วนะครับ`
    : job.diffDays === 0 ? `${call}วันนี้ครบกำหนดรับเงิน ${what} นะครับ`
    : job.diffDays === 1 ? `${call}พรุ่งนี้ครบกำหนดรับเงิน ${what} ครับ`
    : `${call}อีก ${job.diffDays} วันครบกำหนดรับเงิน ${what} ครับ`;
}

/** "เลขาชวนดู" (morningInsights.ts): what เลขา noticed, in its words, with a tap to the page that deals with it. */
function insightBubble(insight: MorningInsight): LineMessage {
  const sentence = [`เลขาชวนดูครับ ${insight.title}`, ...insight.lines].join('\n');
  const link = lineAppLink(insight.link.path, insight.link.label);
  return wordsBubble(sentence, link ? { type: 'box', layout: 'horizontal', contents: [
    { ...duePill(insight.link.label, {}, true), action: { type: 'uri', label: insight.link.label.slice(0, 20), uri: link.uri } },
  ] } : null);
}

const MAX_CARD_ROWS = 5;
function shortDate(date: string): string {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' });
}

/**
 * เงินที่ต้องตามวันนี้ as one card. Owner, 2026-11-15 ("เลยกำหนดเป็นการ์ด") for the money already late; 2026-12-13 ("ถ้ามันจะเยอะ
 * ... ทำเป็นการ์ดมาเลย แบบว่า 1234"): money due today joins the same card when there is more than one thing to chase, numbered
 * 1, 2, 3 … across both groups (due today first, then the most late), ได้รับแล้ว / ยังไม่ได้ / ได้ไม่ครบ under each, up to 5
 * shown and the rest counted. Money not due yet is never here (paymentsToRemind).
 */
export function buildOverdueCard(jobs: JobWithDiff[], options: { test?: boolean; now?: Date; buttons?: boolean } = {}): LineMessage {
  const byDate = (a: JobWithDiff, b: JobWithDiff) => (a.dueDate || a.payDate || '').localeCompare(b.dueDate || b.payDate || '');
  const today = jobs.filter(job => job.diffDays === 0).sort(byDate);
  const late = jobs.filter(job => job.diffDays < 0).sort((a, b) => a.diffDays - b.diffDays || byDate(a, b));
  const all = [...today, ...late];
  const total = all.reduce((sum, job) => sum + job.pending, 0);
  let hasButtons = false;
  let number = 0;
  const section = (list: JobWithDiff[], heading: string, color: string, meta: (job: JobWithDiff) => string) => {
    const shown = list.slice(0, Math.max(0, MAX_CARD_ROWS - number));
    if (!shown.length) return null;
    const rows = shown.map(job => {
      number += 1;
      const row = lineJobItem({ name: `${number}. ${job.name || 'งาน'}`, client: job.client, amount: `฿ ${job.pending.toLocaleString('th-TH')}`, meta: meta(job), metaColor: color });
      const buttons = options.buttons !== false ? dueButtons(job) : null;
      if (buttons) hasButtons = true;
      return buttons ? { type: 'box', layout: 'vertical', margin: 'md', contents: [{ ...row, margin: 'none' }, buttons] } : { ...row, margin: 'md' };
    });
    return { type: 'box', layout: 'vertical', margin: 'lg', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
        { type: 'box', layout: 'vertical', width: '8px', height: '8px', cornerRadius: '4px', backgroundColor: color, flex: 0, contents: [] },
        { type: 'text', text: `${heading} · ${list.length} รายการ`, size: 'xs', weight: 'bold', color, wrap: true, flex: 1 },
      ] },
      ...rows,
    ] };
  };
  const body: any[] = [
    section(today, 'ครบกำหนดวันนี้', C.accent, () => ''),
    section(late, 'เลยกำหนด', C.negative, job => { const date = job.dueDate || job.payDate; return `${date ? `กำหนด ${shortDate(date)} · ` : ''}เลย ${-job.diffDays} วัน`; }),
  ].filter(Boolean);
  const hidden = all.length - number;
  const note = options.test ? 'ข้อมูลตัวอย่างสำหรับทดสอบเท่านั้น\nไม่มีการเพิ่มงานหรือเปลี่ยนยอดเงินจริง'
    : `${hidden > 0 ? `แสดง ${number} จาก ${all.length} รายการ · อีก ${hidden} รายการดูในแอป\n` : ''}${hasButtons ? 'รับเงินแล้ว? กดปุ่มใต้รายการ บันทึกให้ทันที' : 'รับเงินแล้ว? อัปเดตสถานะในแอปได้เลย'}`;
  const parts = [today.length ? `ครบกำหนดวันนี้ ${today.length}` : '', late.length ? `เลยกำหนด ${late.length}` : ''].filter(Boolean).join(' · ');
  return lineCard({
    compact: true, character: late.length ? 'urgent' : 'reminder', title: options.test ? 'ทดสอบแจ้งเตือน' : 'เตือนรับเงิน',
    subtitle: `${late.length ? 'ครบกำหนดและเลยกำหนดชำระ' : 'ครบกำหนดชำระวันนี้'} · ${shortDate(todayInBangkok(options.now))}`,
    altText: `${options.test ? '[ทดสอบ] ' : ''}เงินที่ต้องตาม ${all.length} รายการ รวม ฿${total.toLocaleString('th-TH')}`,
    metric: { label: options.test ? 'ยอดตัวอย่าง · ไม่ใช่ยอดจริง' : 'ยอดที่ต้องตามวันนี้', value: `฿ ${total.toLocaleString('th-TH')}`, note: `${all.length} รายการ · ${parts}` },
    body, note, footer: lineAppLink('/receivables', 'ดูรายการรอรับเงิน'),
    footerStyle: hasButtons ? 'secondary' : 'primary',
  });
}

export interface MorningMessages { messages: LineMessage[]; /** The things เลขา noticed that made it into the push (the rest wait). */ insightsShown: MorningInsight[] }

/**
 * The 08:00 push (owner, 2026-11-15, with another assistant's chat as the example: plain messages "เหมือนคุยเลขาแบบชิวๆ",
 * "ส่งมาเป็นทีละข้อความดิ", buttons to confirm, "ไม่ต้องส่งมาเป็นการ์ด มันดูรกไป", then "เลยกำหนดเป็นการ์ด"): work to deliver
 * first, one message each from เลขา (ส่งแล้ว / ยังไม่ส่ง); then the money already late as one card (buildOverdueCard); then
 * money due today (ได้รับแล้ว / ยังไม่ได้ / ได้ไม่ครบ) and in the next 2 days (no buttons), one message each; then
 * เลขาชวนดู when there is room. The first message calls the person by the name they gave เลขา. One push holds 5 (LINE
 * counts it once): past that the last message counts the jobs that did not fit. `buttons: false` is the fallback if LINE
 * refuses the buttons.
 */
export function buildMorningMessages(input: {
  deliveries?: DeliveryDue[]; payments?: JobWithDiff[]; insights?: MorningInsight[]; name?: string | null; buttons?: boolean; intro?: string; test?: boolean; now?: Date;
}): MorningMessages {
  const deliveries = input.deliveries ?? [];
  const sorted = [...(input.payments ?? [])].sort((a, b) => a.diffDays - b.diffDays || (a.dueDate || a.payDate || '').localeCompare(b.dueDate || b.payDate || ''));
  // Owner, 2026-12-13: money is reminded on its due day and after it, never days ahead ("ถ้ามันหลายโปรเจกต์มันจะต้องแจ้งเตือน
  // ประมาณสามรอบ"). One thing due today stays เลขา's own message; more than one, or anything late, is one numbered card.
  const owed = paymentsToRemind(sorted);
  const carded = owed.length > 1 || owed.some(job => job.diffDays < 0);
  const late = carded ? owed : [];
  const payments = carded ? [] : owed;
  const buttons = input.buttons !== false;
  const name = input.name?.trim().slice(0, 40);
  const room = PUSH_LIMIT - (input.intro ? 1 : 0) - (late.length ? 1 : 0);
  const total = deliveries.length + payments.length;
  let showD = deliveries.length;
  let showP = payments.length;
  if (total > room) {
    const slots = Math.max(0, room - 1);
    // Work to deliver comes first, so it gets the larger half; whatever one side leaves, the other uses.
    showD = Math.min(deliveries.length, Math.max(Math.ceil(slots / 2), slots - payments.length));
    showP = Math.min(payments.length, slots - showD);
    showD = Math.min(deliveries.length, slots - showP);
  }
  const messages: LineMessage[] = input.intro ? [{ type: 'text', text: input.intro }] : [];
  const first = () => messages.length === (input.intro ? 1 : 0);
  // The first of เลขา's own messages calls the person by name (the card in between has its own heading).
  let named = false;
  const call = () => { if (!name || named) return ''; named = true; return `คุณ${name} `; };
  for (const d of deliveries.slice(0, showD)) messages.push(wordsBubble(deliverySentence(d, call()), buttons ? deliverButtons(d) : null));
  if (late.length) messages.push(buildOverdueCard(late, { buttons, test: input.test, now: input.now }));
  for (const job of payments.slice(0, showP)) messages.push(wordsBubble(paymentSentence(job, call()), buttons && job.diffDays <= 0 ? dueButtons(job) : null));
  if (total > room) {
    const rest = [deliveries.length - showD ? `งานที่ต้องส่งอีก ${deliveries.length - showD} งาน` : '', payments.length - showP ? `เงินรอรับอีก ${payments.length - showP} รายการ` : ''].filter(Boolean);
    messages.push({ type: 'text', text: `${first() ? `${call()}มี` : 'และยังมี'}${rest.join(' และ')} ดูในแอปได้ครับ` });
  }
  const insightsShown = (input.insights ?? []).slice(0, Math.max(0, PUSH_LIMIT - messages.length));
  messages.push(...insightsShown.map(insightBubble));
  return { messages, insightsShown };
}

/** In-memory examples only, for ทดสอบแจ้งเตือนเข้า LINE in Settings: the same selection and words as the 08:00 push. */
export function buildReminderTestMessages(now = new Date()): LineMessage[] {
  const today = Date.parse(todayInBangkok(now) + 'T00:00:00Z');
  const samples: JobRow[] = [
    { id: 'demo-overdue', name: 'ออกแบบแพ็กเกจ', client: 'ลูกค้าตัวอย่าง A', status: 'pending', pending: 4500, payDate: new Date(today - 3 * 86400000).toISOString().slice(0, 10) },
    { id: 'demo-today', name: 'ถ่ายภาพสินค้า', client: 'ลูกค้าตัวอย่าง B', status: 'pending', pending: 3000, payDate: new Date(today).toISOString().slice(0, 10) },
    { id: 'demo-today-2', name: 'ตัดต่อวิดีโอ', client: 'ลูกค้าตัวอย่าง C', status: 'pending', pending: 2500, payDate: new Date(today).toISOString().slice(0, 10) },
  ];
  return buildMorningMessages({ payments: findJobsNeedingAttention(samples, now), test: true, now,
    intro: 'ข้อความทดสอบครับ แจ้งเตือนจริงหน้าตาแบบนี้ ข้อมูลเป็นตัวอย่าง กดปุ่มแล้วไม่บันทึกอะไร' }).messages;
}
