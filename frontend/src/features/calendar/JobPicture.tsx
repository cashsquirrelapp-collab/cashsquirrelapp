import type { BoardCoverId } from '../../../../shared/boardLook';
import { BoardArt } from './BoardArt';
import './board.css';

// A job's photograph (cardPicture.ts) away from its card (owner, 2026-12-23: "ฝากทำส่วนของปฏิทิน ตาราง และ ไทม์ไลน์ รวมด้วยนะ … เวลากดเข้าไปแล้ว…จะต้องเห็นปก
// ข้างบนด้วย"): small beside its name in the table, the calendar and the timeline, and across the top of the job once it is opened. The same
// picture everywhere, so a job is known before its name is read.

export function JobThumb({ picture, className = '' }: { picture: BoardCoverId | undefined; className?: string }) {
  return picture ? <span className={`job-thumb ${className}`} aria-hidden="true"><BoardArt cover={picture} thumb /></span> : null;
}

export function JobCover({ picture }: { picture: BoardCoverId | undefined }) {
  return picture ? <div className="job-cover" data-testid="job-cover" aria-hidden="true"><BoardArt cover={picture} page /></div> : null;
}
