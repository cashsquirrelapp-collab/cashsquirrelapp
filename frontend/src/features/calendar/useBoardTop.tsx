import React from 'react';
import type { AppSettings, Job } from '../../../../shared/types';
import { boardLookOf, hasCover, ownCover, type BoardLook } from '../../../../shared/boardLook';
import { toLocalDateKey } from '../../utils';
import { BoardCover } from './BoardCover';
import { BoardDresser } from './BoardDresser';
import { daysToDeliver } from './boardData';

// แต่งบอร์ด (owner, 2026-12-22) for the four views of งาน. A picture the person chose is the top of the page in every one of them (owner,
// 2026-12-23: "เอาหน้างานกับหน้าตารางงานมารวมกันเป็นอันเดียว"), so nothing jumps when the view is changed. Nothing stands there until they put it
// there; a name or pins without a picture stay over the board alone.
export function useBoardTop({ settings, jobs, phone, onDressBoard, onTemplates, onCrown }: {
  settings: AppSettings; jobs: readonly Job[]; phone: boolean;
  /** The cover, paper and pins (settings.boardLook), worked out on the latest ones. */
  onDressBoard?: (change: (look: BoardLook) => Partial<BoardLook>) => void;
  /** Opens the board templates (TradeBoards.tsx): on a computer always from the row where work is added, on a phone from the header or, once there is one, the picture. */
  onTemplates?: () => void;
  /** The cover stands at the very top of the page, so the phone's bar lies on it. */
  onCrown?: (on: boolean) => void;
}) {
  const [dressing, setDressing] = React.useState(false);
  const look = React.useMemo(() => boardLookOf(settings), [settings.boardLook]); // eslint-disable-line react-hooks/exhaustive-deps
  const covered = hasCover(look), crowned = Boolean(look.cover || ownCover(look));
  const dress = onDressBoard && (() => {
    // The sheet leaves the upper half of a phone in sight: the cover is brought there, so it is seen changing.
    if (phone) document.getElementById('main-content')?.scrollTo({ top: 0, behavior: 'smooth' });
    setDressing(true);
  });
  const todayKey = toLocalDateKey();
  const late = crowned ? jobs.filter(job => job.isPosted === false && (daysToDeliver(job, todayKey) ?? 0) < 0).length : 0;
  React.useLayoutEffect(() => { onCrown?.(crowned); return () => onCrown?.(false); }, [crowned, onCrown]);
  const cover = covered && <BoardCover phone={phone} top={crowned} late={late} look={look} jobs={jobs} onDress={dress} onTemplates={phone ? onTemplates : undefined} />;
  return {
    crowned,
    /** Stands beside the open panel on a wide computer. */
    beside: `bd-beside${dressing ? ' is-open' : ''}`,
    /** The cover as the first thing on the page. */
    crown: crowned && cover,
    /** What there is without a picture, over the board only. */
    plain: !crowned && cover,
    board: { paper: look.paper, onDress: covered ? undefined : dress, onTemplates: phone && covered ? undefined : onTemplates },
    /** แต่งบอร์ด in the page's own bar while there is no picture, in every view. */
    onDress: crowned ? undefined : dress,
    onTemplates: phone && crowned ? undefined : onTemplates,
    dresser: onDressBoard && <BoardDresser phone={phone} open={dressing} look={look} onChange={onDressBoard} onClose={() => setDressing(false)} />,
  };
}
