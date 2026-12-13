import type { Job } from '../../../shared/types.js';
import type { LineMessage } from '../services/line.js';
import type { UserRow } from '../services/lineAssistant.js';
import { lineAppLink, lineDoneCard } from '../services/lineCards.js';
import { proposalBaseVersion } from './proposals.js';
import { createToolbox, thaiDate } from './tools.js';
import { confirmProposal, type AssistantDb } from './service.js';
import { supabaseAssistantDb } from './supabaseDb.js';

// "ส่งงาน … แล้ว" in LINE, done in one message (owner, 2026-12-13, after "ส่ง behind พี่คิดแล้วนะ" took three messages and a
// confirm tap: "ลดขั้นตอนลงโดยการหาชื่อที่คล้ายกันที่กูบันทึกไว้ ... ควรหาชื่อที่ใกล้เคียงและปรับสถานะให้เลย หรือมันมีชื่อที่
// ใกล้เคียงหลายตัว ก็คอยเอามาถาม"). Rules only, no model: the words name a job, the closest work not yet delivered is found
// by its name (and client), and it is marked delivered at once through เลขา's own edit card (propose_edit_job) and
// confirmProposal, with every check they make; LINE shows a done card with แก้ไข. Several close names: เลขา asks which,
// with a tap each. No name close enough: เลขา answers as before.

/** Words about money or documents, not delivering work: "ส่งบิลแล้ว", "ส่งใบแจ้งหนี้แล้ว", "ส่งเงินแล้ว". */
const NOT_WORK = /เงิน|บิล|สลิป|ใบเสนอ|ใบแจ้ง|ใบเสร็จ|ใบกำกับ|ใบหัก|50\s*ทวิ|เอกสาร|โอน|จ่าย|บาท|฿|\d+(?:[.,]\d+)?\s*k\b|ภาษี|ข้อความ|อีเมล|เมล|ไลน์|รูปสลิป/i;
/** A question or not done yet: "ส่งงานแล้วหรือยัง", "ยังไม่ได้ส่ง", "ส่งได้ไหม". */
const NOT_DONE = /ยังไม่|ไม่ได้ส่ง|หรือยัง|รึยัง|ยัง\s*$|ไหม|มั้ย|มัย|เหรอ|หรอ|\?|ควร|จะส่ง|ต้องส่ง|พรุ่งนี้|เดี๋ยว/;
const PARTICLES = /(?:นะ|ครับ|ค่ะ|คะ|จ้า|จ้ะ|จ๊ะ|น้า|นะคะ|นะครับ|เลย|ละ|แล้วนะ|เรียบร้อย(?:แล้ว)?|ด้วย|ให้แล้ว|ไปแล้ว|ไป|แล้ว|ค้าบ|คับ|ฮะ|อะ|อ่ะ|เด้อ|จ้าา+|\s)+$/u;
const LEAD = /^(?:(?:เลขา|กระรอก)\s*)?(?:(?:ช่วย|ฝาก)?(?:ลง|บันทึก|ปรับ)(?:ว่า|สถานะ(?:ว่า)?)?\s*)?/u;
const LABEL = /^(?:งาน|โปรเจกต์|โปรเจค|โปรเจ็กต์|project|job)\s*/iu;

/** The name in "ส่ง X แล้ว", "X ส่งแล้ว", "ส่งงานแล้ว งาน X"; null when the words are not "this work is delivered". */
export function parseDelivered(text: string): string | null {
  const said = text.normalize('NFC').trim();
  if (!said || said.length > 90 || /\n/.test(said) || NOT_WORK.test(said) || NOT_DONE.test(said)) return null;
  const body = said.replace(LEAD, '');
  const shapes = [
    // "ส่งงานแล้วนะ งาน behind", "ส่งแล้ว: งาน behind"
    /^ส่ง(?:งาน|ไฟล์งาน|ไฟล์)?(?:ให้ลูกค้า)?(?:ไป)?แล้ว(?:นะ|ครับ|ค่ะ|คะ|จ้า|น้า)?\s*[:：-]?\s*(.+)$/u,
    // "ส่ง behind พี่คิดแล้วนะ", "ส่งงาน X ให้ลูกค้าแล้ว"
    /^ส่ง(?:งาน|ไฟล์งาน|ไฟล์)?\s*(.+?)\s*(?:ให้ลูกค้า|ให้)?\s*(?:ไป)?แล้ว/u,
    // "คลิป behind พี่คิดร้องเพลงส่งแล้ว", "งาน X ส่งงานให้ลูกค้าแล้ว"
    /^(.+?)\s*ส่ง(?:งาน|ไฟล์|ไฟล์งาน)?(?:ให้ลูกค้า|ให้)?(?:ไป)?(?:แล้ว|เรียบร้อย)/u,
  ];
  for (const shape of shapes) {
    const found = shape.exec(body)?.[1];
    if (!found) continue;
    const name = found.replace(PARTICLES, '').replace(LABEL, '').replace(PARTICLES, '').trim();
    if (name.length >= 2 && !/^(?:งาน|ไฟล์|มัน|อันนี้|อันนั้น|ทั้งหมด|หมด|ครบ|ให้|ไป|ลูกค้า|ให้ลูกค้า|ทุกงาน)$/.test(name)) return name;
  }
  return null;
}

const squash = (value: string) => value.normalize('NFC').toLowerCase().replace(/[\s\-_.,:;'"“”‘’()[\]{}!/\\|]+/g, '');
const words = (value: string) => value.normalize('NFC').toLowerCase().split(/[\s\-_.,:;'"“”‘’()[\]{}!/\\|]+/).filter(word => word.length >= 2);
const pairs = (value: string) => { const out = new Set<string>(); for (let at = 0; at < value.length - 1; at += 1) out.add(value.slice(at, at + 2)); return out; };

/** How close the words are to a job, 0 to 1: its whole name contains them (or they contain it), else each word found in its
 *  name or client, else the letters in common (Thai has no spaces, so pairs of letters still find "พี่คิด" in a long name). */
export function jobCloseness(query: string, job: Pick<Job, 'name' | 'client'>): number {
  const q = squash(query);
  const name = squash(job.name || '');
  const both = name + squash(job.client || '');
  if (!q || !name) return 0;
  if (name === q) return 1;
  if (name.includes(q) || (q.length >= 4 && q.includes(name))) return 0.95;
  const list = words(query);
  const found = list.length ? list.filter(word => both.includes(squash(word))).length / list.length : 0;
  const a = pairs(q), b = pairs(both);
  let common = 0;
  for (const pair of a) if (b.has(pair)) common += 1;
  const letters = a.size ? common / a.size : 0;
  return Math.max(found * 0.9, letters * 0.8);
}

const CLOSE = 0.6;
/** The jobs the words name, closest first; one when it clearly stands out. */
export function closestJobs(query: string, jobs: Job[]): { pick: Job | null; close: Job[] } {
  const scored = jobs.map(job => ({ job, score: jobCloseness(query, job) })).filter(item => item.score >= CLOSE).sort((a, b) => b.score - a.score);
  if (!scored.length) return { pick: null, close: [] };
  const [first, second] = scored;
  const pick = !second || first.score - second.score >= 0.15 || (first.score === 1 && second.score < 1) ? first.job : null;
  return { pick, close: scored.slice(0, 4).map(item => item.job) };
}

const today = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const label = (job: Job) => (job.client ? `${job.name} (${job.client})` : job.name);
/** The tap that names one job exactly ("ส่งงานแล้ว: ตัดต่อ Behind (พี่คิด)"). */
export const DELIVERED_PICK = /^ส่งงานแล้ว:\s*(.+)$/u;

export interface DeliveredDeps { db?: AssistantDb; now?: Date; confirm?: (proposalId: string) => Promise<{ path?: string }> }

/** เลขา's answer to "ส่งงาน … แล้ว", or null to let เลขา answer as before. */
export async function lineDeliveredTurn(user: UserRow, text: string, deps: DeliveredDeps = {}): Promise<{ messages: LineMessage[]; text: string } | null> {
  const picked = DELIVERED_PICK.exec(text.trim())?.[1]?.trim();
  const query = picked ?? parseDelivered(text);
  if (!query) return null;
  const now = deps.now ?? new Date();
  const db = deps.db ?? supabaseAssistantDb;
  const { user: account, versions, absentRecords } = await db.loadAccount(user.user_id);
  if (account.user_id !== user.user_id) return null;
  const jobs = ((account.jobs || []) as Job[]).filter(job => job && typeof job.id === 'string' && job.name);
  const working = jobs.filter(job => job.isPosted === false);
  const exact = picked ? working.filter(job => label(job) === picked || job.name === picked) : [];
  const { pick, close } = exact.length === 1 ? { pick: exact[0], close: exact } : closestJobs(query, working);

  if (!pick && close.length > 1) {
    const reply = `งานที่ชื่อใกล้เคียง "${query}" มี ${close.length} งานครับ ส่งงานไหนแล้ว เลือกด้านล่างได้เลย`;
    return { text: reply, messages: [{ type: 'text', text: [reply, ...close.map(job => `• ${label(job)}`)].join('\n'), quickReply: { items: close.map(job => ({
      type: 'action' as const, action: { type: 'message' as const, label: job.name.slice(0, 20), text: `ส่งงานแล้ว: ${label(job)}`.slice(0, 300) } })) } }] };
  }
  if (!pick) {
    // Already delivered: say so instead of a guess.
    const { pick: done } = closestJobs(query, jobs.filter(job => job.isPosted !== false));
    if (!done) return null;
    const reply = `งาน ${done.name} ลงว่าส่งงานแล้วตั้งแต่ ${thaiDate(done.postDate)} ครับ`;
    return { text: reply, messages: [{ type: 'text', text: reply }] };
  }

  const day = today(now);
  // Delivered today unless the plan said an earlier day (that day already passed, so it stands).
  const deliveryDate = pick.postDate && pick.postDate.slice(0, 10) <= day ? undefined : day;
  let changed: Record<string, unknown> | null = null;
  const proposals = { save: (proposal: Parameters<AssistantDb['saveProposal']>[0]) => {
    changed = (proposal as { record?: Record<string, unknown> | null }).record ?? null;
    return db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) });
  } };
  const run = createToolbox({ user: account, proposals, memory: { remember: async () => undefined }, channel: 'line', now });
  const outcome = await run({ id: `line-delivered-${pick.id}`, name: 'propose_edit_job', args: { job_id: pick.id, delivered: true, ...(deliveryDate ? { delivery_date: deliveryDate } : {}) } });
  if (outcome.card?.kind !== 'confirm') return null;
  const done = await (deps.confirm ?? (id => confirmProposal(db, user.user_id, id, { channel: 'line' })))(outcome.card.id);
  // The pay date as saved: counted again from the delivery day when the credit term runs from it.
  const after = (changed ?? {}) as { payDate?: string; dueDate?: string; postDate?: string };
  const payDay = after.payDate || after.dueDate || pick.payDate || pick.dueDate;
  const due = pick.pending > 0 && payDay ? thaiDate(payDay) : '';
  const reply = `ลงว่าส่งงาน ${pick.name} แล้วครับ`;
  const footer = lineAppLink(done.path || `/jobs?job=${encodeURIComponent(pick.id)}`, 'แก้ไข');
  return { text: reply, messages: [
    { type: 'text', text: reply },
    lineDoneCard({ kind: 'job', status: 'ส่งงานแล้ว', altText: reply, rows: [{ name: pick.name, lines: [
      pick.client ? `ลูกค้า: ${pick.client}` : null,
      `วันที่ส่งงาน: ${thaiDate(after.postDate || deliveryDate || pick.postDate)}`,
      due ? `ครบกำหนดรับเงิน: ${due}` : null,
    ] }], ...(footer ? { footer } : {}) }),
  ] };
}
