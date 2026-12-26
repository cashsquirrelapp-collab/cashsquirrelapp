import { BOARD_COVERS, type BoardCoverId } from '../../../../shared/boardLook';
import { BoardArt } from './BoardArt';

// The photographs on the templates' example jobs (owner, 2026-12-26: "ภาพที่โชว์ควรจะเป็นอาชีพนั้นๆ", "รูปที่เอามาต้องไม่ติดลิขสิทธิ์นะ"): each shows the trade's own work, with no
// brand to read and no face to know (photo-2 is cut clear of the camera's maker, software-2 is softened so its words cannot be read). They are pictures of the templates only, never covers a board or a job can wear. All free for commercial use under the
// Unsplash License (unsplash.com/license), each page read on 2026-12-26: property Yaroslav Alekseenko _TPTXZd9mOo, Leohoho nyWBX6cuR14, Tierra Mallorca rgJ1J8SDEAY;
// contractor Acton Crawford A4xwAcZOAyo, Toolmash Expo PkHf7BUWbtk, Solømen i6V6diaf71A; interior Spacejoy XM-miHibz64, Sven Mieke fteR0e2BzKo, Kam Idris _HqHX3LBN18;
// event Jonathan Borba buJVJ-_HiC0, SR Engineers and Consultants BfqRSrbFHDY, Riccardo Vosti 00C4DqSeoKM; wedding Samantha Gades x40Q9jrEVT0, engin akyurt MeNE7Ockq4w,
// Beatriz Pérez Moya M2T1j-6Fn8w; booking israel palacio Y20JJ_ddy9M, William Shu G8RhW9reUuc, Gio Bartlett OPQ_0C_JHxM; photo Marco Xu ToUPBCO62Lw, joe boshra 71cWN5BH0Ec,
// Olga Serjantu qu2JENeCaE4; editing Skye Studios PzkeY0i98io, Jakob Owens kbd1oAf-9Ms, Onur Binay O2-EZNGZIyk; design Kit L58uwc_d9zY, Andy Brown r8DbXbFTqpQ,
// Clair xT-OoC3Zg_c; creator Kadarius Seegars 2c1orP6z2eo, charlesdeluvio 3hRl61WieaE; marketing Paymo JXyY3jRV9oI, dlxmedia.hu rqMWNKRLVuw, Kate Trysh Dnkr_lmdKi8;
// software Kelly Sikkema gcHFXsdcmJE, Mohammad Rahmani oXlXu2qukGE, Nubelson Fernandes wn9XQFCpZxg; teaching Ivan Aleksic PDRFeeDniCk, Headway F2KRf_QfCqw,
// Benoît Deschasaux O04ybN0h1C8; consulting Jakub Żerdzicki 8wLZi9OhsWU, Richard Heinen vT7r4YYbX0w, Dylan Gillis KdeqA3aTnBY; made tata toto Ohcd8kxKdQs,
// Brooke Lark pGM4sjt_BdQ; general Andrew Neel cckf4TsHAuw. The rest are the app's own covers (BoardArt.tsx).
const own = (name: string) => [`${name}-1`, `${name}-2`, `${name}-3`];
/** In the order of a template's example jobs. */
export const TRADE_PICTURES: Record<string, readonly string[]> = {
  property: own('property'), contractor: own('contractor'), interior: own('interior'), event: own('event'), wedding: own('wedding'), booking: own('booking'), photo: own('photo'),
  editing: own('editing'), design: own('design'), creator: ['creator-1', 'creator-2', 'sandbar'], marketing: own('marketing'), software: own('software'), teaching: own('teaching'),
  consulting: own('consulting'), made_to_order: ['made-1', 'made-2', 'clay'], general: ['general-1', 'notes', 'seadesk'],
};

export function TradeArt({ board, at }: { board: string; at: number }) {
  const name = (TRADE_PICTURES[board] ?? TRADE_PICTURES.general)[at];
  return (BOARD_COVERS as readonly string[]).includes(name)
    ? <BoardArt cover={name as BoardCoverId} card />
    : <img src={`/trade-covers/${name}.webp`} width={560} height={336} alt="" loading="lazy" decoding="async" draggable={false} />;
}

/** One small square of a trade's first photographs (public/trade-faces, cut from the same files): on the button that opens the templates, and on the landing. */
export function TradeFaces({ boards }: { boards: readonly string[] }) {
  return <span className="tf" aria-hidden="true">{boards.map(board => <img key={board} src={`/trade-faces/${board}.webp`} width={48} height={48} alt="" decoding="async" draggable={false} />)}</span>;
}
/** Three trades far apart, so the button says there is one for every kind of work. */
export const FACES = ['property', 'event', 'photo'] as const;
