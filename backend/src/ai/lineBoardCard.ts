import type { LineMessage } from '../services/line.js';
import { LINE_CARD_COLORS, lineAppLink, lineJobSquare } from '../services/lineCards.js';
import { sceneBand } from '../services/lineScenes.js';
import { linkLabel, linksIn } from './exactLinks.js';
import type { BoardCardInfo, BoardTag } from './types.js';

// The work board in LINE (owner, 2026-12-19: "คุยทั้งใน LINE แล้วก็ในเลขากระรอกได้เลย"): set up, it is one ticket in the reminder card's
// style (lineAppointmentCard.ts): what they do on the brick top, the statuses in order in their own colours, then the sets of
// งานย่อย. Jobs moved on it are one list, a row each. Both open the board.

const C = LINE_CARD_COLORS;
const TOP = '#A63F1B', TOP_SOFT = '#F6DCCD', MUTED = '#7D7772', LINE = '#E5E3DF';
/** The status colours as they are on the page (frontend calendar/stageTones.css, light): the fill and the words on it. Twelve in a row, a shade a row. */
export const TONE_COLORS: readonly (readonly [string, string])[] = [
  ['#FBEBB5', '#6B4A00'], ['#FFDDC6', '#8F3A0F'], ['#FBD3D0', '#932722'], ['#EBDACD', '#5E3F2A'], ['#F9D5E6', '#8C2A5C'], ['#E3E1DD', '#45423C'], ['#CBEBD8', '#145A38'], ['#CFE3FA', '#17497A'], ['#E4D7F7', '#553088'], ['#C5EAE8', '#0B5251'], ['#DDEFB7', '#384602'], ['#CCD8FE', '#283380'],
  ['#F6CF78', '#382900'], ['#FEB487', '#471E00'], ['#FEB0A8', '#4A1917'], ['#E2BFAB', '#38271D'], ['#FFABC9', '#47192C'], ['#C9C7C3', '#2C2B29'], ['#87DEA6', '#01351B'], ['#9ECCFF', '#092C4F'], ['#D5B7FF', '#33204A'], ['#79DADA', '#023333'], ['#C7E18A', '#263001'], ['#B4C5FE', '#1F2750'],
  ['#ECB40D', '#241901'], ['#FB7C05', '#2C1303'], ['#C92228', '#FFFFFF'], ['#925D3C', '#FFFFFF'], ['#C02272', '#FFFFFF'], ['#6F6B65', '#FFFFFF'], ['#05844B', '#FFFFFF'], ['#046FC7', '#FFFFFF'], ['#8845CB', '#FFFFFF'], ['#017F7F', '#FFFFFF'], ['#9EC202', '#171E02'], ['#4A5CE0', '#FFFFFF'],
  ['#513C01', '#FFFFFF'], ['#652E00', '#FFFFFF'], ['#741919', '#FFFFFF'], ['#563825', '#FFFFFF'], ['#6F1942', '#FFFFFF'], ['#413F3D', '#FFFFFF'], ['#014D29', '#FFFFFF'], ['#024077', '#FFFFFF'], ['#4E2975', '#FFFFFF'], ['#034A4A', '#FFFFFF'], ['#384601', '#FFFFFF'], ['#2B3680', '#FFFFFF'],
];
const STAGES_SHOWN = 12, SETS_SHOWN = 3, PIECES_SHOWN = 8, MOVES_SHOWN = 10, LINES_SHOWN = 12;
const clip = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);

const tag = (stage: BoardTag) => {
  const [fill, ink] = TONE_COLORS[stage.tone ?? 5] ?? TONE_COLORS[5];
  return { type: 'box', layout: 'vertical', flex: 0, backgroundColor: fill, cornerRadius: '6px', paddingTop: '2px', paddingBottom: '2px', paddingStart: '8px', paddingEnd: '8px',
    contents: [{ type: 'text', text: clip(stage.label, 30), size: 'sm', color: ink, flex: 0 }] };
};
const top = (title: string, note?: string) => sceneBand(TOP, { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
  { type: 'text', text: title, size: 'md', weight: 'bold', color: C.white, wrap: true },
  ...(note ? [{ type: 'text', text: clip(note, 120), size: 'xs', color: TOP_SOFT, wrap: true }] : []),
] }, 'job');
const small = (text: string, margin = 'lg') => ({ type: 'text', text, size: 'xs', weight: 'bold', color: MUTED, margin });
function ticket(head: ReturnType<typeof top>, contents: Record<string, unknown>[]): Record<string, unknown> {
  const open = lineAppLink('/calendar?view=board', 'เปิดบอร์ด');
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

/** One piece and what changed on it. Its links are told short and open when pressed, so the person can see they are the right ones. */
function changed(line: string) {
  const links = linksIn(line).filter(link => link.length <= 1000), at = line.indexOf(': ');
  const words = links.reduce((text, link) => text.split(link).join(''), at > 0 ? line.slice(at + 2) : line).replace(/\s+/g, ' ').replace(/ ·(?= |$)/g, ' ·').trim();
  return { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', contents: [
    ...(at > 0 ? [{ type: 'text', text: clip(line.slice(0, at), 80), size: 'xs', weight: 'bold', color: C.text, wrap: true }] : []),
    ...(words ? [{ type: 'text', text: clip(words, 240), size: 'xs', color: MUTED, wrap: true }] : []),
    ...links.slice(0, 5).map(link => ({ type: 'text', text: linkLabel(link), size: 'xs', color: TOP, decoration: 'underline', wrap: true, action: { type: 'uri', label: 'เปิดลิงก์', uri: link } })),
  ] };
}

/** `picture`: the job's small photograph (services/lineJobPicture.ts); null for a job without one where others have theirs. */
type Moved = NonNullable<BoardCardInfo['move']> & { picture?: string | null };
function movesBubble(moves: Moved[]) {
  return ticket(top(moves.length > 1 ? `อัปเดตตารางงานแล้ว ${moves.length} งาน` : 'อัปเดตตารางงานแล้ว'), [
    ...moves.slice(0, MOVES_SHOWN).map((move, index) => ({ type: 'box', layout: 'vertical', spacing: 'xs', margin: index ? 'lg' : 'md', contents: [
      ...(move.picture === undefined ? [{ type: 'text', text: clip(move.name, 80), size: 'sm', weight: 'bold', color: C.text, wrap: true }]
        : [{ type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [lineJobSquare(move.picture, move.name), { type: 'text', text: clip(move.name, 80), size: 'sm', weight: 'bold', color: C.text, wrap: true, flex: 1 }] }]),
      ...(move.status ? [{ type: 'box', layout: 'horizontal', contents: [tag(move.status), { type: 'filler' }] }] : []),
      ...(move.pieces ? [{ type: 'text', text: clip(`งานย่อย: ${move.pieces}`, 200), size: 'xs', color: MUTED, wrap: true }] : []),
      ...(move.lines ?? []).slice(0, LINES_SHOWN).map(changed),
      ...((move.lines?.length ?? 0) > LINES_SHOWN ? [{ type: 'text', text: `และอีก ${move.lines!.length - LINES_SHOWN} ชิ้น`, size: 'xs', color: MUTED }] : []),
    ] })),
    ...(moves.length > MOVES_SHOWN ? [{ type: 'text', text: `และอีก ${moves.length - MOVES_SHOWN} งาน`, size: 'xs', color: MUTED, margin: 'md' }] : []),
  ]);
}

/** The board just set up, then the jobs moved on it: one card each, nothing when neither. */
export function boardMessages(done: readonly BoardCardInfo[], pictureOf?: (jobId: string) => string | null): LineMessage[] {
  const setUp = done.filter(info => !info.move).at(-1), moves = done.flatMap((info): Moved[] => (info.move ? [{ ...info.move, ...(pictureOf && info.move.id ? { picture: pictureOf(info.move.id) } : {}) }] : []));
  return [
    ...(setUp ? [{ type: 'flex', altText: `จัดบอร์ดแล้ว: ${(setUp.stages ?? []).map(stage => stage.label).join(', ')}`.slice(0, 400), contents: setUpBubble(setUp) } as LineMessage] : []),
    ...(moves.length ? [{ type: 'flex', altText: `อัปเดตตารางงานแล้ว: ${moves.map(move => move.name).join(', ')}`.slice(0, 400), contents: movesBubble(moves) } as LineMessage] : []),
  ];
}
