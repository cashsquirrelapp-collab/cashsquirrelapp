import type { LineMessage } from '../services/line.js';
import { LINE_CARD_COLORS, lineAppLink, lineJobSquare } from '../services/lineCards.js';
import { BUBBLE_BYTES, lineBytes } from '../services/lineSavedCard.js';
import { sceneBand } from '../services/lineScenes.js';
import { jobNowRows, pieceNowRows, stagePill, toneColor, type JobNow, type JobNowFact, type PieceNow } from '../services/lineJobNow.js';
import { encodePieceAction } from '../services/linePieceActions.js';
import { linkLabel, linksIn } from './exactLinks.js';
import type { BoardCardInfo, BoardTag, TouchedPiece } from './types.js';

export { TONE_COLORS } from '../services/lineJobNow.js';

// The work board in LINE (owner, 2026-12-19: "คุยทั้งใน LINE แล้วก็ในเลขากระรอกได้เลย"): set up, it is one ticket in the reminder card's
// style (lineAppointmentCard.ts): what they do on the brick top, the statuses in order in their own colours, then the sets of
// งานย่อย. Jobs moved on it are one list, a row each. Both open the board. Since 2026-12-24 a job on it says how it stands as on the
// computer (owner: "ช่องของสถานะมันไม่เห็นคล้ายๆบนคอม ... ชื่องาน สถานะ วันกำหนดส่ง จำนวนเงิน รับเงินหรือยัง"; services/lineJobNow.ts): one job in four
// lines under what changed on it, several each in two.

const C = LINE_CARD_COLORS;
const TOP = '#A63F1B', TOP_SOFT = '#F6DCCD', MUTED = '#7D7772', LINE = '#E5E3DF';
const STAGES_SHOWN = 12, SETS_SHOWN = 3, PIECES_SHOWN = 8, MOVES_SHOWN = 10, LINES_SHOWN = 12;
const clip = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);

/** ยังไม่มีสถานะ among several pieces: a quiet fill, so it still reads as the status. */
const NO_COLOR = [C.subtle, MUTED] as const;
const tag = (stage: BoardTag) => stagePill(stage.label, toneColor(stage.tone));
const top = (title: string, note?: string) => sceneBand(TOP, { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
  { type: 'text', text: title, size: 'md', weight: 'bold', color: C.white, wrap: true },
  ...(note ? [{ type: 'text', text: clip(note, 120), size: 'xs', color: TOP_SOFT, wrap: true }] : []),
] }, 'job');
const small = (text: string, margin = 'lg') => ({ type: 'text', text, size: 'xs', weight: 'bold', color: MUTED, margin });
/** The board, opened on one job and, when one งานย่อย changed, on that very piece (owner, 2026-12-24: "กูอยากให้มึงพาไปโปรเจคนั้นเลย ... เหมือนทิ้งไว้กลางทาง"). */
export function boardPath(move?: BoardCardInfo['move']): string {
  const pieces = [...new Set((move?.touched ?? []).flatMap(piece => piece.ids ?? []))];
  return `/calendar?view=board${move?.id ? `&job=${encodeURIComponent(move.id)}${pieces.length === 1 ? `&part=${encodeURIComponent(pieces[0])}` : ''}` : ''}`;
}
function ticket(head: ReturnType<typeof top>, contents: Record<string, unknown>[], move?: BoardCardInfo['move']): Record<string, unknown> {
  const open = lineAppLink(boardPath(move), 'เปิดบอร์ด');
  return { type: 'bubble', size: 'mega', header: head, body: { type: 'box', layout: 'vertical', paddingAll: '0px', spacing: 'none', backgroundColor: C.white, contents: [
    { type: 'box', layout: 'vertical', paddingAll: '16px', paddingTop: '4px', contents: [...contents,
      ...(open ? [{ type: 'separator', color: LINE, margin: 'lg' }, { type: 'text', text: open.label, size: 'sm', weight: 'bold', color: TOP, margin: 'md', action: { type: 'uri', ...open } }] : []),
    ] }] }, styles: { body: { backgroundColor: C.white } } };
}

function setUpBubble(info: BoardCardInfo) {
  const stages = info.stages ?? [], sets = info.templates ?? [];
  return ticket(top('จัดบอร์ดแล้ว', info.about), [
    ...(stages.length ? [small('สถานะ เรียงตามลำดับงาน'), ...stages.slice(0, STAGES_SHOWN).map((stage, index) => ({ type: 'box', layout: 'horizontal', spacing: 'md', margin: 'sm', alignItems: 'center', contents: [
      { type: 'text', text: String(index + 1), size: 'xs', color: MUTED, flex: 0 }, tag(stage), { type: 'filler' }] })),
      ...(stages.length > STAGES_SHOWN ? [{ type: 'text', text: `และอีก ${stages.length - STAGES_SHOWN} สถานะ`, size: 'xs', color: MUTED, margin: 'sm' }] : [])] : []),
    ...(sets.length ? [...(stages.length ? [{ type: 'separator', color: LINE, margin: 'lg' }] : []), small('ชุดงานย่อย กดใส่ในงานได้เลย'), ...sets.slice(0, SETS_SHOWN).map(set => ({ type: 'box', layout: 'vertical', margin: 'md', contents: [
      { type: 'text', text: clip(set.name, 60), size: 'sm', weight: 'bold', color: C.text, wrap: true },
      { type: 'text', text: clip(set.pieces.slice(0, PIECES_SHOWN).join(', ') + (set.pieces.length > PIECES_SHOWN ? ` และอีก ${set.pieces.length - PIECES_SHOWN}` : ''), 260), size: 'xs', color: MUTED, wrap: true },
    ] })),
      ...(sets.length > SETS_SHOWN ? [{ type: 'text', text: `และอีก ${sets.length - SETS_SHOWN} ชุด`, size: 'xs', color: MUTED, margin: 'sm' }] : [])] : []),
    ...(info.removed?.length ? [{ type: 'text', text: clip(`เอาออก: ${info.removed.join(', ')}`, 200), size: 'xs', color: MUTED, wrap: true, margin: 'lg' }] : []),
  ]);
}

/** The words of a change; its links are told short and open when pressed, so the person can see they are the right ones. */
function said(typed: string): Record<string, unknown>[] {
  // "ลิงก์ดราฟต์ 2: https://…": the heading it has in the brief, and the link beside it (briefLinks.ts).
  const filed = /^([^\n]{1,80}?): (https?:\/\/\S+)$/.exec(typed);
  if (filed && filed[2].length <= 1000) return [{ type: 'box', layout: 'horizontal', spacing: 'md', contents: [
    { type: 'text', text: clip(filed[1], 40), size: 'xs', color: MUTED, flex: 5, wrap: true },
    // The heading says which one it is; beside it only whose page, on one line.
    { type: 'text', text: linkLabel(filed[2]).replace(/(?:\/[^/]*)?…$/, ''), size: 'xs', color: TOP, decoration: 'underline', align: 'end', flex: 4, wrap: false, action: { type: 'uri', label: 'เปิดลิงก์', uri: filed[2] } }] }];
  const links = linksIn(typed).filter(link => link.length <= 1000);
  const words = links.reduce((text, link) => text.split(link).join(''), typed).replace(/\s+/g, ' ').replace(/ ·(?= |$)/g, ' ·').trim();
  return [...(words ? [{ type: 'text', text: clip(words, 240), size: 'xs', color: MUTED, wrap: true }] : []),
    ...links.slice(0, 5).map(link => ({ type: 'text', text: linkLabel(link), size: 'xs', color: TOP, decoration: 'underline', wrap: true, action: { type: 'uri', label: 'เปิดลิงก์', uri: link } }))];
}
const named = (name: string) => ({ type: 'text', text: clip(name, 80), size: 'xs', weight: 'bold', color: C.text, wrap: true });
/** ตั้งสถานะ and ส่งแล้ว for the one piece on the card (services/linePieceActions.ts), so nobody has to open the app to find that it can be set. */
function pieceButtons(jobId: string | undefined, partId: string | undefined, now: PieceNow) {
  const ask = jobId && partId ? encodePieceAction({ kind: 'ask', jobId, partId }) : null, sent = ask && !/^ส่งแล้ว/.test(now.sent) ? encodePieceAction({ kind: 'sent', jobId: jobId!, partId: partId! }) : null;
  const button = (label: string, data: string, displayText: string) => ({ type: 'button', style: 'secondary', color: C.subtle, height: 'sm', flex: 1, action: { type: 'postback', label, data, displayText: clip(displayText, 300) } });
  const label = now.status.color ? 'เปลี่ยนสถานะ' : 'ตั้งสถานะ';
  return ask ? [{ type: 'box', layout: 'horizontal', spacing: 'sm', margin: 'md', contents: [button(label, ask, `${label} ${now.name}`), ...(sent ? [button('ส่งแล้ว', sent, `${now.name} ส่งแล้ว`)] : [])] }] : [];
}
/** One thing changed, by its name: a งานย่อย with its status in its colour, whether it went out and its day, then the words. `alone`: the only thing on the card. */
function changed(line: string, piece?: TouchedPiece, alone?: { jobId?: string }) {
  const at = line.indexOf(': '), now = piece?.now;
  if (piece && now && alone) return { type: 'box', layout: 'vertical', margin: 'lg', contents: [{ type: 'text', text: clip(piece.name, 80), size: 'sm', weight: 'bold', color: C.text, wrap: true }, ...pieceNowRows(now),
    ...(piece.words.length ? [{ type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', contents: piece.words.flatMap(said) }] : []), ...pieceButtons(alone.jobId, piece.ids?.length === 1 ? piece.ids[0] : undefined, now)] };
  return { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', contents: piece ? [named(piece.name),
    ...(now ? [{ type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [stagePill(now.status.text, now.status.color ?? NO_COLOR, 24),
      { type: 'text', text: now.sent, size: 'xs', color: MUTED, wrap: true, flex: 1 }] }] : (piece.ids?.length ?? 0) > 1 ? [{ type: 'text', text: 'สถานะของแต่ละชิ้นไม่เหมือนกัน', size: 'xs', color: MUTED, wrap: true }] : []),
    ...(now?.due ? [{ type: 'text', text: `กำหนดส่ง ${now.due.text}`, size: 'xs', color: now.due.tone === 'late' ? C.negative : MUTED, wrap: true }] : []),
    ...piece.words.flatMap(said),
  ] : [...(at > 0 ? [named(line.slice(0, at))] : []), ...said(at > 0 ? line.slice(at + 2) : line)] };
}

/** `picture`: the job's small photograph (services/lineJobPicture.ts); null for a job without one where others have theirs. */
type Moved = NonNullable<BoardCardInfo['move']> & { picture?: string | null };
/** What was changed on a job, a line each. */
const changes = (move: Moved, shown = LINES_SHOWN, single = false) => {
  const lines = [...(move.pieces ? [move.pieces] : []), ...(move.lines ?? [])], alone = single && lines.length === 1 ? { jobId: move.id } : undefined, of = (line: string) => move.touched?.find(piece => piece.line === line);
  return [
  ...(move.pieces ? [of(move.pieces) ? changed(move.pieces, of(move.pieces), alone) : { type: 'text', text: clip(`งานย่อย: ${move.pieces}`, 200), size: 'xs', color: MUTED, wrap: true }] : []),
  ...(move.lines ?? []).slice(0, shown).map(line => changed(line, of(line), alone)),
  ...((move.lines?.length ?? 0) > shown ? [{ type: 'text', text: `และอีก ${move.lines!.length - shown} ชิ้น`, size: 'xs', color: MUTED }] : []),
  ];
};
/** The job by its photograph, its name and its client; pressed, it opens the job on the board. */
function title(move: Moved, margin: string) {
  const open = move.id ? lineAppLink(boardPath(move), 'เปิดงานนี้') : undefined, press = open ? { action: { type: 'uri', ...open } } : {};
  const words = [{ type: 'text', text: clip(move.name, 80), size: 'sm', weight: 'bold', color: C.text, wrap: true },
    ...(move.client ? [{ type: 'text', text: clip(move.client, 60), size: 'xs', color: MUTED, wrap: false }] : [])];
  return move.picture === undefined ? { type: 'box', layout: 'vertical', margin, contents: words, ...press }
    : { type: 'box', layout: 'horizontal', spacing: 'md', margin, alignItems: 'center', ...press, contents: [lineJobSquare(move.picture, move.name), { type: 'box', layout: 'vertical', flex: 1, contents: words }] };
}
const words = (fact: JobNowFact) => ({ type: 'text', text: fact.text, size: 'xs', color: fact.tone === 'late' ? C.negative : fact.tone === 'good' ? C.positive : MUTED, flex: 0 });
/** Among several: the status and the day, then the amount and whether it came. */
const inShort = (now: JobNow) => [
  { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [...(now.status.color ? [stagePill(now.status.text, now.status.color, 24)] : [words(now.status)]), words({ ...now.due, text: now.due.tone === 'none' ? 'ไม่มีกำหนดส่ง' : /^ส่งแล้ว/.test(now.due.text) ? now.due.text : `ส่ง ${now.due.text}` }), { type: 'filler' }] },
  { type: 'box', layout: 'horizontal', spacing: 'md', contents: [{ type: 'text', text: now.amount, size: 'xs', weight: 'bold', color: C.text, flex: 0 }, words(now.paid), { type: 'filler' }] },
];
const status = (move: Moved) => (move.status ? [{ type: 'box', layout: 'horizontal', contents: [tag(move.status), { type: 'filler' }] }] : []);

/** One job: what it is, what changed on it, and how it stands now in the four lines of the computer's table. */
function moveBubble(move: Moved) {
  const what = changes(move, LINES_SHOWN, true);
  return ticket(top('อัปเดตตารางงานแล้ว'), [title(move, 'md'), ...(move.now ? [] : status(move)), ...what,
    ...(move.now ? [...(what.length ? [{ type: 'separator', color: LINE, margin: 'lg' }] : []), ...jobNowRows(move.now, Boolean(move.touched?.length))] : [])], move);
}
function movesBubble(moves: Moved[]) {
  // As many as one card holds (LINE refuses a card past its size outright); the rest are counted.
  const made = (count: number) => ticket(top(`อัปเดตตารางงานแล้ว ${moves.length} งาน`), [
    ...moves.slice(0, count).map((move, index) => ({ type: 'box', layout: 'vertical', spacing: 'sm', margin: index ? 'xl' : 'md', contents: [
      title(move, 'none'), ...(move.now ? inShort(move.now) : status(move)), ...changes(move, moves.length > 3 ? 3 : LINES_SHOWN),
    ] })),
    ...(moves.length > count ? [{ type: 'text', text: `และอีก ${moves.length - count} งาน`, size: 'xs', color: MUTED, margin: 'md' }] : []),
  ]);
  let count = Math.min(MOVES_SHOWN, moves.length), card = made(count);
  while (count > 1 && lineBytes(card) > BUBBLE_BYTES) card = made(count -= 1);
  return card;
}

/** The board just set up, then the jobs moved on it: one card each, nothing when neither. */
export function boardMessages(done: readonly BoardCardInfo[], pictureOf?: (jobId: string) => string | null): LineMessage[] {
  const setUp = done.filter(info => !info.move).at(-1), moves = done.flatMap((info): Moved[] => (info.move ? [{ ...info.move, ...(pictureOf && info.move.id ? { picture: pictureOf(info.move.id) } : {}) }] : []));
  return [
    ...(setUp ? [{ type: 'flex', altText: `จัดบอร์ดแล้ว: ${(setUp.stages ?? []).map(stage => stage.label).join(', ')}`.slice(0, 400), contents: setUpBubble(setUp) } as LineMessage] : []),
    ...(moves.length ? [{ type: 'flex', altText: `อัปเดตตารางงานแล้ว: ${moves.map(move => [move.name, move.touched?.length === 1 ? [move.touched[0].name, move.touched[0].now?.status?.text].filter(Boolean).join(' ') : move.now?.status.text].filter(Boolean).join(' · ')).join(', ')}`.slice(0, 400), contents: moves.length > 1 ? movesBubble(moves) : moveBubble(moves[0]) } as LineMessage] : []),
  ];
}
