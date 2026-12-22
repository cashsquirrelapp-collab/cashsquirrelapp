import React from 'react';
import { BOARD_PHOTOS, type BoardCoverId, type BoardDrawnId, type BoardPhotoId } from '../../../../shared/boardLook';

// The covers the app draws for a board (owner, 2026-12-22: "เช่นใส่ปก ตกแต่งเองได้ คล้ายวิชั่นบอร์ด แต่เป็นบอร์ดเกี่ยวกับงานและการรับเงิน"). Each is
// something from a working day: the morning, the month, the money, the bills, the climb, the way there, the desk, the acorns
// put by. Flat shapes in solid colours, no gradients. What each shows stands on the right, where a phone's narrower cut keeps it and
// the board's name never covers it.

const W = 1200, H = 320;
const times = (count: number) => Array.from({ length: count }, (_, index) => index);

function Sunrise() {
  return <>
    <rect width={W} height={H} fill="#8F3414" />
    <circle cx="880" cy="300" r="290" fill="#A63F1B" /><circle cx="880" cy="300" r="225" fill="#C64E20" />
    <circle cx="880" cy="300" r="160" fill="#E65F2B" /><circle cx="880" cy="300" r="96" fill="#F7B24A" />
    <rect y="232" width={W} height="88" fill="#241A16" />
    {[[748, 246, 264], [790, 264, 180], [832, 282, 96], [856, 300, 48]].map(([x, y, w]) => <rect key={y} x={x} y={y} width={w} height="7" rx="3.5" fill="#F7B24A" />)}
  </>;
}

/** A month: the days with work on them filled, today ringed, the day the money comes in green. */
function Calendar() {
  const fill: Record<number, string> = { 2: '#E65F2B', 3: '#E65F2B', 8: '#241A16', 11: '#F2B544', 16: '#A63F1B', 17: '#A63F1B', 18: '#A63F1B', 24: '#12804F' };
  return <>
    <rect width={W} height={H} fill="#E4E1DC" />
    {times(28).map(day => {
      const x = 560 + (day % 7) * 86, y = 8 + Math.floor(day / 7) * 80;
      return <g key={day}><rect x={x} y={y} width="74" height="68" rx="14" fill={fill[day] ?? '#FFFFFF'} />{day === 13 && <rect x={x + 5} y={y + 5} width="64" height="58" rx="10" fill="none" stroke="#E65F2B" strokeWidth="6" />}</g>;
    })}
    <path d="M766 285l10 10 19-22" fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="translate(74 -2)" />
  </>;
}

/** Coins put by month after month. */
function Coins() {
  return <>
    <rect width={W} height={H} fill="#0F4A35" />
    <rect y="276" width={W} height="44" fill="#0B3828" />
    {[2, 3, 5, 6, 9].map((count, pile) => times(count).map(at => (
      <rect key={`${pile}-${at}`} x={600 + pile * 116 + (at % 2 ? 3 : -3)} y={250 - at * 26} width="96" height="24" rx="12" fill={at % 2 ? '#F2B544' : '#F9D27C'} />
    )))}
  </>;
}

/** Bills on a line, one of them paid. */
function Receipts() {
  const bill = (x: number, height: number, lines: number, paid = false) => (
    <g key={x}>
      <path d={`M${x} 0h132v${height}l-16.5-13-16.5 13-16.5-13-16.5 13-16.5-13-16.5 13-16.5-13-16.5 13z`} fill="#FFFFFF" />
      {times(lines).map(line => <rect key={line} x={x + 20} y={30 + line * 26} width={line === lines - 1 ? 44 : line % 2 ? 72 : 92} height="9" rx="4.5" fill={line === lines - 1 ? '#241A16' : '#D9D5D0'} />)}
      {paid && <><circle cx={x + 88} cy={height - 52} r="25" fill="#12804F" /><path d={`M${x + 77} ${height - 52}l8 8 15-17`} fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /></>}
    </g>
  );
  return <>
    <rect width={W} height={H} fill="#E65F2B" />
    {bill(560, 176, 4)}{bill(716, 252, 6, true)}{bill(872, 148, 3)}{bill(1028, 222, 5)}
  </>;
}

/** The climb, with a flag at the top. */
function Hills() {
  return <>
    <rect width={W} height={H} fill="#BFD6E0" />
    <circle cx="640" cy="92" r="46" fill="#FFFFFF" />
    <path d="M420 320L700 128l110 76L930 58l270 176v86z" fill="#7FA5B5" />
    <path d="M930 58l58 38-34 22-26-14-30 20-20-20z" fill="#FFFFFF" />
    <path d="M300 320l250-96 160 60 200-88 290 124z" fill="#3E6B7D" />
    <path d="M0 320v-40l330-34 330 44 300-34 240 34v30z" fill="#1F4453" />
    <path d="M930 60V10" stroke="#241A16" strokeWidth="6" strokeLinecap="round" /><path d="M933 10l52 14-52 16z" fill="#E65F2B" />
  </>;
}

/** The way from taking the job to the money: stops along a road. */
function Path() {
  return <>
    <rect width={W} height={H} fill="#1E1B1A" />
    <path d="M-20 262C180 262 250 210 420 210s170 72 320 72 120-168 250-168 120 60 240 60" fill="none" stroke="#3A3532" strokeWidth="44" strokeLinecap="round" />
    <path d="M-20 262C180 262 250 210 420 210s170 72 320 72 120-168 250-168 120 60 240 60" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeDasharray="22 20" strokeLinecap="round" />
    {[[566, 246, '#5FA8D3'], [740, 282, '#F2B544'], [872, 186, '#E65F2B']].map(([x, y, tone]) => <g key={x}><circle cx={x} cy={y} r="24" fill={tone as string} /><circle cx={x} cy={y} r="9" fill="#1E1B1A" /></g>)}
    <path d="M1064 26c32 0 56 24 56 55 0 38-56 85-56 85s-56-47-56-85c0-31 24-55 56-55z" fill="#2FA36B" />
    <path d="M1041 80l16 16 31-34" fill="none" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}

/** A desk from above. */
function Desk() {
  return <>
    <rect width={W} height={H} fill="#EFAE3C" />
    <g transform="rotate(-7 640 160)"><rect x="560" y="48" width="168" height="232" rx="6" fill="#FFFFFF" />{times(5).map(line => <rect key={line} x="584" y={82 + line * 30} width={line === 4 ? 62 : line % 2 ? 98 : 118} height="9" rx="4.5" fill={line === 4 ? '#12804F' : '#D9D5D0'} />)}</g>
    <rect x="762" y="30" width="282" height="182" rx="14" fill="#241A16" /><rect x="776" y="44" width="254" height="154" rx="5" fill="#F6F5F3" />
    {[['#C9DDEB', 3], ['#F7C6AE', 2], ['#BFE3CE', 4]].map(([tone, count], at) => <g key={tone}>{times(count as number).map(card => <rect key={card} x={790 + at * 78} y={58 + card * 32} width="68" height="25" rx="5" fill={tone as string} />)}</g>)}
    <path d="M738 222h330l22 62a10 10 0 0 1-9 14H725a10 10 0 0 1-9-14z" fill="#3B302B" /><rect x="862" y="254" width="82" height="32" rx="6" fill="#241A16" />
    <path d="M412 122h-30" stroke="#FFFFFF" strokeWidth="15" strokeLinecap="round" /><circle cx="462" cy="122" r="50" fill="#FFFFFF" /><circle cx="462" cy="122" r="36" fill="#6B3A20" />
    <g transform="rotate(38 1140 260)"><rect x="1070" y="250" width="130" height="18" rx="3" fill="#E65F2B" /><path d="M1070 250l-24 9 24 9z" fill="#F6F5F3" /></g>
  </>;
}

const Acorn = ({ x, y, turn, nut, cap }: { x: number; y: number; turn: number; nut: string; cap: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d="M-27 -4h54c0 30-12 47-27 56-15-9-27-26-27-56z" fill={nut} />
    <path d="M-34 -4c0-19 15-30 34-30s34 11 34 30c0 5-3 7-7 7h-54c-4 0-7-2-7-7z" fill={cap} /><path d="M0-34c0-8 3-12 8-15" fill="none" stroke={cap} strokeWidth="7" strokeLinecap="round" />
  </g>
);
/** What the squirrel puts by. */
function Acorns() {
  const nuts = ['#E65F2B', '#F2B544', '#FFFFFF'], caps = ['#5B2A14', '#A63F1B', '#E65F2B'];
  return <>
    <rect width={W} height={H} fill="#3A1C10" />
    {times(3).flatMap(row => times(12).map(at => <Acorn key={`${row}-${at}`} x={40 + at * 108 + (row % 2 ? 54 : 0)} y={52 + row * 108} turn={((at * 37 + row * 61) % 70) - 35} nut={nuts[(at + row * 2) % 3]} cap={caps[(at + row * 2) % 3]} />))}
  </>;
}

const ART: Record<BoardDrawnId, () => React.JSX.Element> = { sunrise: Sunrise, calendar: Calendar, coins: Coins, receipts: Receipts, hills: Hills, path: Path, desk: Desk, acorns: Acorns };

// The photographs (owner, 2026-12-22: "หาภาพประมาณนี้ ... ไม่ติดลิขสิทธิ์"), cut so what each shows stands on the right like the drawings.
// seadesk is the owner's own picture. The others are free for commercial use under the Unsplash License (unsplash.com/license): camera
// Tim Schmidbauer mTiMpuUyxL8, coffee Hrushi Chavhan UfIQnvGQQtc, lamp Romina Mosquera 4tKkBX4PvwA, peaks Karthik B K 6yzwQhC1bJE, dusk
// Harli Marten n7a2OJDSZns, sandbar Johnny Africa DSqXpNwzJgk, harbor De An Sun y8O_ecI34eY. The colour is what is seen until one has loaded.
const PHOTO: Record<BoardPhotoId, string> = { seadesk: '#D9A877', camera: '#C99A72', coffee: '#EFEDE8', lamp: '#6B5A1E', peaks: '#B07A5C', dusk: '#E2A9A0', sandbar: '#3E9C97', harbor: '#59625F' };
const isPhoto = (cover: BoardCoverId): cover is BoardPhotoId => (BOARD_PHOTOS as readonly string[]).includes(cover);

/** `small`: a cover to choose, not the one on the board. `tall`: at the top of a phone, where a photograph has a cut of its own. */
export function BoardArt({ cover, small = false, tall = false }: { cover: BoardCoverId; small?: boolean; tall?: boolean }) {
  if (isPhoto(cover)) {
    const at = `/board-covers/${cover}`;
    if (tall) return <img key="tall" src={`${at}-tall.webp`} style={{ backgroundColor: PHOTO[cover] }} alt="" decoding="async" draggable={false} />;
    return <img key={cover} src={`${at}-440.webp`} srcSet={`${at}-440.webp 440w, ${at}-1100.webp 1100w, ${at}.webp 2200w`} sizes={small ? '120px' : '(max-width: 743px) 100vw, 1100px'} style={{ backgroundColor: PHOTO[cover] }} alt="" decoding="async" draggable={false} />;
  }
  const Drawn = ART[cover];
  return <svg className="bc-drawn" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false"><Drawn /></svg>;
}
