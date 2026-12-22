import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ImagePlus } from 'lucide-react';
import { NO_PICTURE, type BoardCoverId } from '../../../../shared/boardLook';
import { T, tr } from '../../i18n/tr';
import { BoardArt } from './BoardArt';
import { COVER_NAMES } from './coverNames';
import './board.css';

// A job's picture and tone, chosen by the person (owner, 2026-12-23, of the form that adds a job: "มันดูเลี่ยนและดูเฉยไปนิดนึง … เพิ่มมูดโทนให้คน
// ตกแต่งได้ด้วยก็ดี"). Until one is chosen the job wears the picture its name suggests (cardPicture.ts), and the form shows it change as the
// name is typed. The choice is kept on the job (`cover`) and seen everywhere the job is.

type Mood = 'warm' | 'bright' | 'calm' | 'deep';
const MOODS: readonly { id: Mood; label: string; covers: readonly BoardCoverId[] }[] = [
  { id: 'warm', label: T("โทนอุ่น"), covers: ['seadesk', 'camera', 'mist', 'watarun', 'notes', 'peaks', 'clay', 'lamp'] },
  { id: 'bright', label: T("โทนสดใส"), covers: ['surfers', 'sandbar', 'flowers', 'dusk', 'flight', 'coffee'] },
  { id: 'calm', label: T("โทนสงบ"), covers: ['seacafe', 'garden', 'resort', 'harbor', 'lake', 'road', 'cat'] },
  { id: 'deep', label: T("โทนเข้ม"), covers: ['bangkok', 'music', 'filmset', 'roses', 'summit', 'rain'] },
];
export const moodOf = (cover: BoardCoverId | undefined): Mood => MOODS.find(mood => cover && mood.covers.includes(cover))?.id ?? 'warm';

/** The four tones, and the pictures of the one that is open. */
export function CoverChoice({ picture, chosen, auto = true, onChoose }: {
  /** What the job wears now. */ picture: BoardCoverId | undefined; /** The person chose it, or chose none. */ chosen: boolean;
  /** Jobs get a picture by themselves: a job without one says so ('none'), and can go back to the one its name gives. */ auto?: boolean;
  onChoose: (cover: string | null) => void;
}) {
  const [mood, setMood] = React.useState<Mood>(() => moodOf(picture));
  const open = MOODS.find(item => item.id === mood)!;
  return (
    <div className="jd" data-testid="cover-choice">
      <div className="jd-moods" role="group" aria-label={tr("โทนของภาพ")}>
        {MOODS.map(item => <button key={item.id} type="button" aria-pressed={mood === item.id} onClick={() => setMood(item.id)}>{tr(item.label)}</button>)}
      </div>
      <div className="jd-covers" role="group" aria-label={tr("ภาพของงาน")}>
        {open.covers.map(cover => (
          <button key={cover} type="button" aria-pressed={picture === cover} aria-label={tr("ภาพ {0}", tr(COVER_NAMES[cover]))} onClick={() => onChoose(cover)}>
            <BoardArt cover={cover} card />{picture === cover && <i aria-hidden="true"><Check /></i>}
          </button>
        ))}
      </div>
      {(picture || (auto && chosen)) && (
        <div className="jd-ways">
          {picture && <button type="button" className="jd-auto" onClick={() => onChoose(auto ? NO_PICTURE : null)}>{tr("ไม่ใส่ภาพ")}</button>}
          {auto && chosen && <button type="button" className="jd-auto" onClick={() => onChoose(null)}>{tr("กลับไปใช้ภาพตามชื่องาน")}</button>}
        </div>
      )}
    </div>
  );
}

/** The button on a picture that opens the choice. */
export const CoverButton = ({ open, onToggle }: { open: boolean; onToggle: () => void }) => (
  <button type="button" className="jd-change" aria-expanded={open} onPointerDown={event => event.stopPropagation()} onClick={onToggle}>{open ? tr("เสร็จแล้ว") : tr("เปลี่ยนภาพ")}</button>
);

/** Where a job has no picture: the way to put one on, small, never asked for. */
export const AddCover = ({ open, onToggle }: { open: boolean; onToggle: () => void }) => (
  <button type="button" className="jd-add" aria-expanded={open} onClick={onToggle}><ImagePlus aria-hidden="true" />{open ? tr("เสร็จแล้ว") : tr("ใส่ภาพ")}</button>
);
/** What is said once the picture was changed or taken off (`auto` as in CoverChoice). */
export const coverWords = (cover: string | null, auto = true) => (cover === NO_PICTURE || (!cover && !auto) ? tr("เอาภาพของงานออกแล้ว") : tr("เปลี่ยนภาพของงานแล้ว"));

/** Across the top of the form: the picture the job is going to wear, one melting into the next. */
export function FormCover({ picture, children }: { picture: BoardCoverId; children?: React.ReactNode }) {
  return (
    <div className="job-cover is-form" data-testid="form-cover" data-cover={picture}>
      <AnimatePresence initial={false}>
        <motion.div key={picture} className="jd-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: 'easeOut' }}><BoardArt cover={picture} page /></motion.div>
      </AnimatePresence>
      {children}
    </div>
  );
}
