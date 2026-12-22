import type { BoardCoverId } from '../../../../shared/boardLook';

// The covers the app brings (owner, 2026-12-22: "เอารูปที่มึงทำออกให้หมด เอากราฟิกจริงๆที่เป็นโลกคนจริงๆมาใส่"): photographs, cut so what each
// shows stands clear of the name at the left. No faces, brands or readable screens. The colour is what is seen until one has loaded.
// seadesk is the owner's own picture. The others are free for commercial use under the Unsplash License (unsplash.com/license):
// notes Swello ZQ_htZAk8xY, seacafe Takafumi Yamashita FTvkl9IJ5zw, bangkok Pang Yuhao RpsQQ5idpUA, surfers Raghav Nyati NfUjtLXN0dQ,
// camera Tim Schmidbauer mTiMpuUyxL8, garden Hieu Do Quang 7b6TdVke8iI, watarun Kelvin Zyteng H3pF3zZMiAQ, mist Colton Duke PcZS-U1Fdyg,
// roses Viktoriia Yatsentiuk GPJNRlmAC-M, clay Vitaly Gariev njhQG79KrsU, music Studio Lego XLlyBSLdqoU, resort Milin John aVMaxZB08As,
// dusk Harli Marten n7a2OJDSZns, road Kiwihug gTRkLLQMvOg, filmset Anthony Lim yRXgGX7g4tM, coffee Hrushi Chavhan UfIQnvGQQtc,
// flowers Diana Shchurova EAt5DjRygrs, flight Stephen Mease -c1U_262vk4, peaks Karthik B K 6yzwQhC1bJE, sandbar Johnny Africa
// DSqXpNwzJgk, cat Tyler Hardie f8QhMk3Ilao, lamp Romina Mosquera 4tKkBX4PvwA, summit Maciej Marko s6xPbT4p2pk, rain kt Leung
// 4X3DU_uzjo0, harbor De An Sun y8O_ecI34eY, lake Carter Obasohan 07HrGJ5XbYQ.
const TONE: Record<BoardCoverId, string> = {
  seadesk: '#D9A877', notes: '#C09F8E', seacafe: '#B2B6A8', bangkok: '#5E4944', surfers: '#CA714F', camera: '#C99A72', garden: '#859185', watarun: '#CEAE88', mist: '#B17850',
  roses: '#423735', clay: '#766E6A', music: '#48422D', resort: '#D9D4CE', dusk: '#E2A9A0', road: '#776D68', filmset: '#939393', coffee: '#EFEDE8', flowers: '#9F956F',
  flight: '#765248', peaks: '#B07A5C', sandbar: '#3E9C97', cat: '#888480', lamp: '#6B5A1E', summit: '#80766E', rain: '#573223', harbor: '#59625F', lake: '#82959D',
};

/** The smallest cut of a cover: what the glass and the page's own ground take their colour from. */
export const coverWash = (cover: BoardCoverId) => `/board-covers/${cover}-440.webp`;

/** `card`: across the top of a job's card (cardPicture.ts); its words lie on it, so the colour stands in until it is there. `thumb` and `page`: beside a job's name, and over the opened job (JobPicture.tsx). `small`: a cover to choose, not the one on the board. `tall`: at the top of a phone, where a photograph has a cut of its own. `wide`: across the whole page of a computer. */
export function BoardArt({ cover, card = false, thumb = false, page = false, small = false, tall = false, wide = false }: { cover: BoardCoverId; card?: boolean; thumb?: boolean; page?: boolean; small?: boolean; tall?: boolean; wide?: boolean }) {
  const at = `/board-covers/${cover}`, style = { backgroundColor: TONE[cover] };
  if (card) return <img src={`${at}-440.webp`} srcSet={`${at}-440.webp 440w, ${at}-1100.webp 1100w`} sizes="(max-width: 743px) 88vw, 220px" style={style} alt="" loading="lazy" decoding="async" draggable={false} />;
  if (thumb) return <img src={`${at}-thumb.webp`} style={style} alt="" loading="lazy" decoding="async" draggable={false} />;
  if (page) return <img src={`${at}-440.webp`} srcSet={`${at}-440.webp 440w, ${at}-1100.webp 1100w, ${at}.webp 2200w`} sizes="(max-width: 743px) 100vw, 760px" style={style} alt="" decoding="async" draggable={false} />;
  if (small) return <img src={`${at}-thumb.webp`} style={style} alt="" decoding="async" draggable={false} />;
  if (tall) return <img key="tall" src={`${at}-tall.webp`} style={style} alt="" decoding="async" draggable={false} />;
  return <img key={cover} src={`${at}-440.webp`} srcSet={`${at}-440.webp 440w, ${at}-1100.webp 1100w, ${at}.webp 2200w`} sizes={wide ? '100vw' : '(max-width: 743px) 100vw, 1100px'} style={style} alt="" decoding="async" draggable={false} />;
}
