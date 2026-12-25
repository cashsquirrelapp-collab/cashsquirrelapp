import { partClosed, partsOf, partStagePatch, partTickPatch } from '../../../shared/jobParts.js';
import type { AppSettings, Job, JobPart } from '../../../shared/types.js';
import { groupNamesOf, groupOrder, NO_STAGE, PAID_STAGE, SENT_STAGE, workStagesOf } from '../../../shared/workStages.js';
import type { LineMessage } from './line.js';
import { lineAppLink } from './lineCards.js';
import { duePaymentDependencies, type DuePaymentDependencies } from './lineDuePayments.js';

// ตั้งสถานะ and ส่งแล้ว on the card of a งานย่อย changed in LINE (owner, 2026-12-25, of a clip that only got a brief: "มันเลยทำให้กูไม่รู้ว่าคลิปนี้ระบุสถานะยัง
// ส่งงานยัง ... บางคนเขาไม่รู้นะว่ามันมีอะไรแบบนี้ ถ้าอยากรู้ต้องเข้าไปดูในแอปเองอีก"). The buttons do what the board does with that piece (shared/jobParts.ts):
// the status is one of the account's own words, the tick is that status's own, and neither touches the job or its money. Read afresh and
// saved through the same versioned save as the payment buttons (lineDuePayments.ts). No model, no tokens.

/** `ask`: which status; `set`: that status chosen (`stageId`); `sent`: the tick. */
export interface PieceAction { kind: 'ask' | 'set' | 'sent'; jobId: string; partId: string; stageId?: string }
const JOB = '[A-Za-z0-9_.-]{1,128}', KEY = '[a-z0-9][a-z0-9-]{0,39}';
const ACTION_RE = new RegExp(`^piece:(?:(ask|sent):(${JOB}):(${KEY})|set:(${JOB}):(${KEY}):(${KEY}))$`);

export function decodePieceAction(data: string): PieceAction | null {
  const match = ACTION_RE.exec(data.trim());
  if (!match) return null;
  return match[1] ? { kind: match[1] as 'ask' | 'sent', jobId: match[2], partId: match[3] } : { kind: 'set', jobId: match[4], partId: match[5], stageId: match[6] };
}
/** The press as LINE sends it back; null where an id could not be read again. */
export function encodePieceAction(action: PieceAction): string | null {
  const data = ['piece', action.kind, action.jobId, action.partId, ...(action.kind === 'set' ? [action.stageId ?? ''] : [])].join(':');
  return decodePieceAction(data) ? data : null;
}

const clip = (words: string, size: number) => ([...words].length > size ? `${[...words].slice(0, size - 1).join('')}…` : words);
const text = (value: string): LineMessage => ({ type: 'text', text: value });
type User = { user_id: string; settings?: unknown };
const settingsOf = (user: User) => (user.settings ?? {}) as AppSettings;
/** LINE shows at most 13 buttons over the keyboard. */
const TAPS_MAX = 13;

/** Which status, one tap each, in the board's order with the one it is at left out; an account that has none yet is told how to make them. */
function askStage(user: User, job: Job, part: JobPart): LineMessage {
  const settings = settingsOf(user), stages = workStagesOf(settings), names = groupNamesOf(settings), at = partClosed(part) ? SENT_STAGE : part.stage;
  const board = lineAppLink(`/calendar?view=board&job=${encodeURIComponent(job.id)}&part=${encodeURIComponent(part.id)}`, 'เปิดบอร์ด');
  const open = board ? [{ type: 'action', action: { type: 'uri', ...board } }] : [];
  if (!stages.length) return { type: 'text', text: 'บัญชีนี้ยังไม่ได้ตั้งสถานะงานของตัวเองครับ ตั้งเป็นคำที่ใช้อยู่ได้เลย\nพิมพ์บอกผมได้ เช่น “ตั้งสถานะ ดราฟต์ 1, รอลูกค้าตรวจ, แก้ไข”', ...(open.length ? { quickReply: { items: open } } : {}) } as LineMessage;
  const choices = groupOrder(stages, settings.stageOrder).filter(id => id !== NO_STAGE && id !== PAID_STAGE && id !== at)
    .map(id => ({ id, label: id === SENT_STAGE ? names.sent : stages.find(stage => stage.id === id)!.label }));
  const fits = choices.length <= TAPS_MAX, taps = choices.slice(0, fits ? TAPS_MAX : TAPS_MAX - open.length).flatMap(({ id, label }) => {
    const data = encodePieceAction({ kind: 'set', jobId: job.id, partId: part.id, stageId: id });
    return data ? [{ type: 'action', action: { type: 'postback', label: clip(label, 20), data, displayText: clip(`${part.name} ${label}`, 300) } }] : [];
  });
  // LINE on a computer shows no buttons over the keyboard: the words say how to answer there.
  const example = stages.find(stage => stage.id !== at)?.label ?? names.sent;
  return { type: 'text', text: `${part.name} อยู่สถานะไหนครับ เลือกด้านล่างได้เลย\nหรือพิมพ์บอก เช่น “${part.name} สถานะ ${example}”`, quickReply: { items: [...taps, ...(fits ? [] : open)] } } as LineMessage;
}

/** The same card เลขา answers with, of the job and that piece as they stand now. */
async function pieceCard(user: User, job: Job, part: JobPart, today: string): Promise<LineMessage> {
  const [{ boardMessages }, { jobNow, pieceNow }, { jobPicturesOf, jobPictureUrl }] = await Promise.all([import('../ai/lineBoardCard.js'), import('./lineJobNow.js'), import('./lineJobPicture.js')]);
  const settings = settingsOf(user), pictures = jobPicturesOf(user as Parameters<typeof jobPicturesOf>[0]), cover = pictures.get(job.id);
  const [card] = boardMessages([{ move: { id: job.id, name: job.name || 'งาน', ...(job.client?.trim() ? { client: job.client.trim() } : {}), now: jobNow(job, settings, today), lines: [part.name],
    touched: [{ line: part.name, ids: [part.id], name: part.name, now: pieceNow(part, settings, today), words: [] }] } }], pictures.size ? () => (cover && jobPictureUrl(cover, true)) || null : undefined);
  return card;
}

export async function handlePieceAction(user: User, action: PieceAction, deps: DuePaymentDependencies = duePaymentDependencies): Promise<LineMessage> {
  const today = deps.today(), stageId = action.stageId ?? '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const row = await deps.loadJob(user.user_id, action.jobId);
    if (!row) return text('ไม่พบงานนี้แล้วครับ อาจถูกลบหรือย้ายไปแล้ว ดูรายการล่าสุดในแอปได้ครับ');
    const job = { ...row.data, id: action.jobId }, parts = partsOf(job), part = parts.find(item => item.id === action.partId);
    if (!part) return text('ไม่พบงานย่อยนี้แล้วครับ อาจถูกลบไปแล้ว ดูรายการล่าสุดในแอปได้ครับ');
    if (action.kind === 'ask') return askStage(user, job, part);
    if (action.kind === 'set' && stageId !== SENT_STAGE && !workStagesOf(settingsOf(user)).some(stage => stage.id === stageId)) return text('สถานะนี้ถูกลบไปแล้วครับ กดตั้งสถานะบนการ์ดอีกครั้งเพื่อเลือกใหม่ได้เลย');
    // Pressed twice, or done already elsewhere: nothing to save, and the card says how it stands.
    const there = action.kind === 'sent' ? part.sent === true : stageId === SENT_STAGE ? partClosed(part) : !partClosed(part) && part.stage === stageId;
    if (there) return pieceCard(user, job, part, today);
    const next: JobPart = { ...part, ...(action.kind === 'sent' ? partTickPatch(part, today) : partStagePatch(part, stageId, today)) };
    const saved = { ...row.data, parts: parts.map(item => (item.id === part.id ? next : item)) };
    if (await deps.saveJob(user.user_id, action.jobId, row.version, saved)) return pieceCard(user, { ...saved, id: action.jobId }, next, today);
  }
  return text('งานนี้เพิ่งถูกแก้จากอีกเครื่องครับ กรุณากดอีกครั้ง หรือเปลี่ยนในแอป');
}
