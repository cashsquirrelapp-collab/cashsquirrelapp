import type { Job } from './types.js';
import { getOutstandingAmount, getReceivedForMonth } from './installmentPayments.js';

// How the person dressed their board on ตารางงาน (owner, 2026-12-22: "ให้ผู้ใช้แต่งบอร์ดของตัวเองได้ เช่นใส่ปก ตกแต่งเองได้ คล้ายวิชั่นบอร์ด
// แต่เป็นบอร์ดเกี่ยวกับงานและการรับเงิน"): a cover, a name, a line of their own, the paper under the columns, and pictures and
// notes pinned to it. Kept in the account's settings; a picture of their own is a private file in คลังเอกสาร, named here by its id.
// Nothing is there until they choose it.

/** The covers the app draws (BoardArt.tsx). A saved id never changes meaning. */
export const BOARD_DRAWN = ['sunrise', 'calendar', 'coins', 'receipts', 'hills', 'path', 'desk', 'acorns'] as const;
/** The photographs it brings (public/board-covers; owner, 2026-12-22: "หาภาพประมาณนี้ให้หน่อยแล้วก็เอามาใส่ได้เลย"). */
export const BOARD_PHOTOS = ['seadesk', 'camera', 'coffee', 'lamp', 'peaks', 'dusk', 'sandbar', 'harbor'] as const;
export const BOARD_COVERS = [...BOARD_PHOTOS, ...BOARD_DRAWN] as const;
export type BoardDrawnId = typeof BOARD_DRAWN[number];
export type BoardPhotoId = typeof BOARD_PHOTOS[number];
export type BoardCoverId = typeof BOARD_COVERS[number];
/** What lies under the columns. */
export const BOARD_PAPERS = ['plain', 'dots', 'grid', 'lines'] as const;
export type BoardPaper = typeof BOARD_PAPERS[number];

export const BOARD_TITLE_MAX = 40;
export const BOARD_LINE_MAX = 80;
export const BOARD_PINS_MAX = 8;
export const BOARD_NOTE_MAX = 60;
export const BOARD_NOTE_TONES = 5;
export const BOARD_FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BOARD_PIN_ID = /^pin-[a-z0-9]{4,20}$/;

/** A picture (`file`) with or without words, or a note (`text` alone) on one of five papers. */
export interface BoardPin { id: string; file?: string; text?: string; tone?: number }
export interface BoardLook {
  cover?: BoardCoverId;
  /** The person's own picture, shown while no drawn cover is chosen: its id in คลังเอกสาร, and how far down it is shown from (0–100). */
  picture?: string;
  focus?: number;
  title?: string;
  line?: string;
  /** The money on the cover is left out (someone else is looking at the screen). */
  hideMoney?: boolean;
  paper?: BoardPaper;
  pins?: BoardPin[];
}

const words = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** The look as it can be shown: anything unknown or empty is left out, so an old or broken one never stops the board. */
export function boardLookOf(settings: { boardLook?: unknown } | null | undefined): BoardLook {
  const saved = (settings?.boardLook ?? {}) as Record<string, unknown>;
  const look: BoardLook = {};
  if ((BOARD_COVERS as readonly unknown[]).includes(saved.cover)) look.cover = saved.cover as BoardCoverId;
  if (typeof saved.picture === 'string' && BOARD_FILE_ID.test(saved.picture)) look.picture = saved.picture;
  if (look.picture && typeof saved.focus === 'number' && saved.focus >= 0 && saved.focus <= 100) look.focus = Math.round(saved.focus);
  const title = words(saved.title, BOARD_TITLE_MAX), line = words(saved.line, BOARD_LINE_MAX);
  if (title) look.title = title;
  if (line) look.line = line;
  if (saved.hideMoney === true) look.hideMoney = true;
  if (saved.paper !== 'plain' && (BOARD_PAPERS as readonly unknown[]).includes(saved.paper)) look.paper = saved.paper as BoardPaper;
  const seen = new Set<string>();
  const pins = (Array.isArray(saved.pins) ? saved.pins : []).flatMap((pin: Record<string, unknown> | null): BoardPin[] => {
    if (!pin || typeof pin.id !== 'string' || !BOARD_PIN_ID.test(pin.id) || seen.has(pin.id)) return [];
    const file = typeof pin.file === 'string' && BOARD_FILE_ID.test(pin.file) ? pin.file : undefined, text = words(pin.text, BOARD_NOTE_MAX);
    if (!file && !text) return [];
    seen.add(pin.id);
    const tone = Number.isInteger(pin.tone) && (pin.tone as number) >= 0 && (pin.tone as number) < BOARD_NOTE_TONES ? pin.tone as number : undefined;
    return [{ id: pin.id, ...(file ? { file } : {}), ...(text ? { text } : {}), ...(tone === undefined ? {} : { tone }) }];
  }).slice(0, BOARD_PINS_MAX);
  if (pins.length) look.pins = pins;
  return look;
}
/** What is saved after a change; nothing chosen is nothing kept. */
export function editLook(look: BoardLook, patch: Partial<BoardLook>): BoardLook | undefined {
  const next = boardLookOf({ boardLook: { ...look, ...patch } });
  return Object.keys(next).length ? next : undefined;
}
/** A cover stands on the board once there is a picture, a name, a line or something pinned. */
export const hasCover = (look: BoardLook) => Boolean(look.cover || look.picture || look.title || look.line || look.pins?.length);
/** The person's own picture while it is the one shown. */
export const ownCover = (look: BoardLook) => (look.cover ? undefined : look.picture);
/** The files the board shows; คลังเอกสาร says so beside them. */
export const lookFiles = (look: BoardLook) => [look.picture, ...(look.pins ?? []).map(pin => pin.file)].filter((id): id is string => Boolean(id));
export const newPinId = () => `pin-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 24);

/** The three figures on the cover: the money that came in this month, all that is still to come, and the work not delivered. */
export function boardFigures(jobs: readonly Job[], monthKey: string): { received: number; owed: number; open: number } {
  return {
    received: jobs.reduce((sum, job) => sum + getReceivedForMonth(job, monthKey), 0),
    owed: jobs.reduce((sum, job) => sum + getOutstandingAmount(job), 0),
    open: jobs.filter(job => job.isPosted === false).length,
  };
}
