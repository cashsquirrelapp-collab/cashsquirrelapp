import { NO_PICTURE, type BoardCoverId } from '../../../shared/boardLook.js';
import { autoPictures, picturesOf } from '../../../shared/jobPicture.js';
import { lineAppLink } from './lineLinks.js';

// A job in LINE wears the photograph it has on the board (owner, 2026-12-23: "การ์ดในไลน์ต่อเลย ... มีรูปภาพ ... การ์ดทุกการ์ดอ่ะ ไปดูว่า
// เป็นบันทึกงานอะไรยังไง"): the same rule (shared/jobPicture.ts), the person's own choice included, and none where they took the
// pictures away. LINE shows JPEG and PNG only, so each cover has its own cuts under /line/job-cover: `<id>-v1.jpg` 900×346 for the
// top of a card, `<id>-s-v1.jpg` 144×144 beside a job in a list (made from public/board-covers with ffmpeg).

type PicturedJob = { id: string; name?: string; type?: string; startDate?: string | null; cover?: string | null; photo?: string | null };
type Account = { jobs?: readonly unknown[]; settings?: unknown };

/** Every job's picture in this account; `added` are jobs saved a moment ago, not in the account as it was read. */
export function jobPicturesOf(user: Account, added: readonly PicturedJob[] = []): Map<string, BoardCoverId> {
  try {
    const jobs = (user.jobs ?? []) as PicturedJob[];
    const fresh = new Set(added.map(job => job.id));
    const all = added.length ? [...jobs.filter(job => !fresh.has(job.id)), ...added] : jobs;
    return picturesOf(all as Parameters<typeof picturesOf>[0], autoPictures(user.settings as Parameters<typeof autoPictures>[0]));
  } catch { return new Map(); }
}
/** One job's picture, null when it has none. */
export function jobPictureOf(user: Account, job: PicturedJob): BoardCoverId | null {
  return job.cover === NO_PICTURE ? null : jobPicturesOf(user, [job]).get(job.id) ?? null;
}

export const JOB_PICTURE = { width: 900, height: 346 };
/** The address of a cover for LINE: the top of a card, or the small square beside a name. */
export const jobPictureUrl = (cover: BoardCoverId, small = false): string | undefined => lineAppLink(`/line/job-cover/${cover}${small ? '-s' : ''}-v1.jpg`)?.uri;
