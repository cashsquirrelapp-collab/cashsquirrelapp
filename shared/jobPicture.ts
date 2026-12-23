import type { Job } from './types.js';
import { BOARD_COVERS, boardLookOf, NO_PICTURE, type BoardCoverId } from './boardLook.js';

// The photograph on a job's card, in the app and in LINE (owner, 2026-12-23, of six looks: "ที่ 5"). Chosen by what the job is called, then by its kind of work, else any of
// them. Once given, it stays (owner, 2026-12-23: "กูเซ็ตค่าไหนไว้ ควรเป็นแบบนั้นนะ"; a job's photograph changed because another job was added): it is kept on
// the job (`photo`), so adding, deleting, renaming or moving any job changes no picture. What the person chose (`cover`, JobDress.tsx) stands over it.
/** What a name says, the pictures nearest to it, and those that still suit it when these are on a job beside it. */
const ABOUT: readonly [RegExp, readonly BoardCoverId[], readonly BoardCoverId[]][] = [
  [/แต่งงาน|งานแต่ง|พรีเวดดิ้ง|งานหมั้น|รับปริญญา|ดอกไม้|wedding|flower/i, ['roses', 'flowers'], ['garden', 'resort', 'dusk']],
  [/เพลง|ดนตรี|คอนเสิร์ต|ลงเสียง|พากย์|พอดแค|podcast|music|concert|voice/i, ['music'], ['surfers', 'dusk', 'rain', 'lamp']],
  [/ภาพถ่าย|ถ่ายภาพ|ถ่ายรูป|ช่างภาพ|ภาพสินค้า|ภาพงาน|photo/i, ['camera'], ['filmset', 'garden', 'lamp', 'mist']],
  [/กาแฟ|คาเฟ่|ร้านอาหาร|อาหาร|เมนู|ขนม|coffee|cafe|food|menu/i, ['coffee', 'seacafe'], ['harbor', 'garden', 'lamp']],
  [/สกินแคร์|ครีม|ความงาม|เครื่องสำอาง|แต่งหน้า|beauty|skincare|makeup/i, ['flowers', 'garden'], ['roses', 'coffee', 'resort']],
  [/โรงแรม|รีสอร์ท|รีสอร์ต|ที่พัก|ทะเล|hotel|resort|beach/i, ['resort', 'sandbar'], ['surfers', 'dusk', 'seacafe']],
  [/ท่องเที่ยว|เที่ยว|ทริป|ทัวร์|เดินทาง|ตั๋ว|travel|trip|tour/i, ['flight', 'road', 'lake'], ['watarun', 'sandbar', 'peaks', 'summit']],
  [/แมว|หมา|สุนัข|สัตว์|\b(cat|dog|pet)s?\b/i, ['cat'], ['garden', 'lamp']],
  [/ปั้น|เซรามิก|แฮนด์เมด|งานฝีมือ|ซ่อม|ก่อสร้าง|ตกแต่ง|craft|handmade|repair/i, ['clay'], ['notes', 'lamp', 'garden']],
  [/วิดีโอ|วีดีโอ|คลิป|ตัดต่อ|หนัง|กองถ่าย|video|reel|clip|film|vlog|tiktok/i, ['filmset', 'camera'], ['bangkok', 'dusk', 'rain', 'music', 'road', 'surfers']],
  [/อีเวนต์|อีเว้นท์|เปิดตัว|คอนโด|อสังหา|event|launch/i, ['bangkok'], ['rain', 'watarun', 'filmset']],
  [/ออกแบบ|โลโก้|กราฟิก|แบนเนอร์|โปสเตอร์|บทความ|เขียน|แปล|คอนเทนต์|เว็บ|สอน|โค้ช|ปรึกษา|อบรม|บัญชี|design|logo|banner|poster|article|content|web|coach|consult/i, ['notes', 'seadesk'], ['seacafe', 'lamp', 'harbor', 'coffee', 'mist']],
];
/** Any twelve jobs begun one after another have twelve pictures, so what is on the screen together does not repeat. */
const APART = 11;

const spread = (text: string) => { let sum = 2166136261; for (const letter of text) sum = Math.imul(sum ^ letter.codePointAt(0)!, 16777619); return (sum ^ (sum >>> 15)) >>> 0; };
const from = <Item,>(list: readonly Item[], at: number) => [...list.slice(at % list.length), ...list.slice(0, at % list.length)];

export type Pictured = Pick<Job, 'id' | 'name' | 'type' | 'startDate' | 'cover' | 'photo'>;
const ownCover = (job: Pictured) => BOARD_COVERS.find(one => one === job.cover);
const kept = (job: Pictured) => BOARD_COVERS.find(one => one === job.photo);
const inOrder = <Item extends Pictured>(jobs: readonly Item[]) => [...jobs].sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || (a.id < b.id ? -1 : 1));
/** The picture nearest to what a job is called that none of these has. */
function suited(job: Pictured, taken: readonly BoardCoverId[]): BoardCoverId {
  const at = spread(job.id), about = [job.name, job.type].map(words => ABOUT.find(([says]) => says.test(words || ''))).find(Boolean);
  const all = [...(about ? [...from(about[1], at), ...from(about[2], at)] : []), ...from(BOARD_COVERS, at)];
  return all.find(one => !taken.includes(one))!;
}
/** What each job was given, before any choice. Jobs from before pictures were kept are worked out among themselves alone, so one with its own never moves them. */
function given(jobs: readonly Pictured[]): Map<string, BoardCoverId> {
  const all = new Map<string, BoardCoverId>(), before: BoardCoverId[] = [];
  for (const job of inOrder(jobs)) {
    const own = kept(job), picture = own ?? suited(job, before);
    all.set(job.id, picture);
    if (own) continue;
    before.push(picture);
    if (before.length > APART) before.shift();
  }
  return all;
}

/** The list after a change, every job in it with its picture kept: those that were there as they were shown, a new one with its own, unlike those begun just before it. */
export function keepPhotos<Item extends Pictured>(before: readonly Pictured[], after: Item[]): Item[] {
  if (before === after || after.every(kept)) return after;
  const had = given(before), now = new Map<string, BoardCoverId>(), near: BoardCoverId[] = [];
  for (const job of inOrder(after)) {
    const picture = kept(job) ?? had.get(job.id) ?? suited(job, near);
    now.set(job.id, picture);
    near.push(picture);
    if (near.length > APART) near.shift();
  }
  return after.map(job => (kept(job) ? job : { ...job, photo: now.get(job.id) }));
}
/** The jobs with no picture kept yet, each with the one it shows now. They are kept all at once or not at all: theirs are worked out among themselves, so keeping
 *  only some of them, or removing or renaming one, would move the rest (the server does this before it changes a job: backend/src/ai/service.ts). */
export function photosToKeep<Item extends Pictured>(jobs: readonly Item[]): (Item & { photo: BoardCoverId })[] {
  if (jobs.every(kept)) return [];
  const shown = given(jobs);
  return jobs.filter(job => !kept(job)).map(job => ({ ...job, photo: shown.get(job.id)! }));
}
/** The picture a new job is given among these. */
export const photoFor = (jobs: readonly Pictured[], job: Pictured): BoardCoverId => kept(job) ?? kept(keepPhotos(jobs, [...jobs.filter(one => one.id !== job.id), job]).find(one => one.id === job.id)!)!;

/** `auto` false: only the pictures people chose (แต่งบอร์ด › พื้น). */
export function cardPictures(jobs: readonly Pictured[], auto = true): Map<string, BoardCoverId> {
  const chosen = given(jobs);
  // What the person chose comes last, so choosing for one job never changes the picture of another.
  for (const job of jobs) { const own = ownCover(job); if (own) chosen.set(job.id, own); else if (!auto || job.cover === NO_PICTURE) chosen.delete(job.id); }
  return chosen;
}

const known = [new WeakMap<readonly Pictured[], Map<string, BoardCoverId>>(), new WeakMap<readonly Pictured[], Map<string, BoardCoverId>>()];
/** Whether jobs get a picture by themselves in this account. */
export const autoPictures = (settings: Parameters<typeof boardLookOf>[0]) => !boardLookOf(settings).noPictures;
/** The pictures of the whole list, worked out once for it: every view shows a job with the same one. */
export function picturesOf(jobs: readonly Pictured[], auto = true): Map<string, BoardCoverId> {
  const held = known[auto ? 1 : 0], had = held.get(jobs);
  if (had) return had;
  const made = cardPictures(jobs, auto);
  held.set(jobs, made);
  return made;
}
