import { z } from 'zod';

// ฟีเจอร์ทดลอง, phase 2 (owner, 2026-11-12: "เราไปหาเขา"): an account connects its own Google account and picks one of its
// own Google Sheets. The app only ever reaches files the person picked or the app made for them (Google's drive.file
// permission), reads them to draw a sheet map (which column is what) and an overview, and writes nothing into them yet
// (writing is phase 3, always after a confirm card). What is kept per account, under `google` in its
// cashflow_private_state row (server-only table, no SQL): the Google e-mail, the refresh token encrypted with the
// server's key, the picked file and the confirmed map.

/** A file the person picked or the app made in their Drive. */
export interface GoogleFile { id: string; name: string; url: string }

/** One column of a tab as the person confirmed it. `target` is one of the importer's fields (sheetImport.ts), or keep or
 *  ignore. `formula`: the column is worked out by the sheet's own formulas, so the app never writes into it. */
/** choices: a category column's own drop-down (a sheet made from our template), so เลขา writes one of them. */
export interface SheetMapColumn { index: number; header: string; target: string; formula?: boolean; choices?: string[] }
export interface SheetMapTab {
  name: string;
  /** Google's own id of the tab (#gid= in its address), so a link opens this tab. Absent on maps saved before it was kept. */
  gid?: number;
  /** Zero-based row of the headers, or null for a tab without one. */
  headerRow: number | null;
  kind: 'jobs' | 'expenses' | 'mixed';
  /** Counted in the overview (a data tab), or left out (a summary, a list of codes, a read-me). */
  use: boolean;
  columns: SheetMapColumn[];
}
export interface SheetMap { fileId: string; at: string; tabs: SheetMapTab[] }

/** What the app gets from GET /api/google. */
export interface GoogleStatus {
  /** The server has its Google keys (false on a server not set up yet: the panel says so instead of a broken button). */
  configured: boolean;
  connected: boolean;
  email?: string;
  file?: GoogleFile | null;
  map?: SheetMap | null;
}

/** One cell as read from the sheet, in the importer's shape (SheetCell) plus whether a formula makes it. */
export interface LiveCell { raw: string | number | boolean | null; text: string; date?: string; formula?: true }
export interface LiveTab { name: string; rows: LiveCell[][]; /** More rows than were read. */ truncated: boolean; /** Google's id of the tab. */ gid?: number }

/** Reading limits: enough for a year of one person's records, small enough for one request. */
export const LIVE_READ = { tabs: 12, rows: 400, columns: 40 } as const;

const target = z.string().regex(/^[A-Za-z]{2,24}$/);
export const sheetMapColumnSchema = z.object({
  index: z.number().int().min(0).max(LIVE_READ.columns),
  header: z.string().max(200),
  target,
  formula: z.boolean().optional(),
  choices: z.array(z.string().max(60)).max(40).optional(),
}).strict();
export const sheetMapTabSchema = z.object({
  name: z.string().min(1).max(120),
  gid: z.number().int().min(0).max(2_147_483_647).optional(),
  headerRow: z.number().int().min(0).max(LIVE_READ.rows).nullable(),
  kind: z.enum(['jobs', 'expenses', 'mixed']),
  use: z.boolean(),
  columns: z.array(sheetMapColumnSchema).max(LIVE_READ.columns + 1),
}).strict();
export const sheetMapSchema = z.object({
  fileId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
  at: z.string().max(40),
  tabs: z.array(sheetMapTabSchema).max(LIVE_READ.tabs),
}).strict();
export const googleFileSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
  name: z.string().max(300),
  url: z.string().url().max(500),
}).strict();

/** The last row เลขา wrote into the sheet (phase 3): shown on the chat card after ยืนยัน, and undone within 30 minutes.
 *  `cells` are the cells written or given a formula, so undo empties exactly those. */
export interface SheetWrite {
  proposalId: string;
  at: string;
  ok: boolean;
  fileId?: string;
  tab?: string;
  row?: number;
  cells?: string[];
  error?: string;
  undone?: boolean;
  /** The tab's id and the last column written, so the card's ดูในชีต opens that very row. */
  gid?: number;
  span?: number;
  /** What the sheet's own formulas showed in the row right after it was written, read back ("ภาษีหัก 90.00"). */
  sheetValues?: { header: string; text: string }[];
  /** The written row as the sheet shows it, read back, column by column (owner, 2026-11-26: "ขึ้นพรีวิวชีต ... แค่ช่องเดียว
   *  ช่องที่เราลงไป"): the card's small done box draws this one row. `formula` = the sheet's own formula filled it. */
  shown?: { letter: string; header: string; text: string; formula?: boolean }[];
}
export const UNDO_MS = 30 * 60_000;
/** How many recent writes are kept (a paste of many records confirms up to 40 cards at once). */
export const KEPT_WRITES = 40;
/** Columns of the written row kept for the card's one-row preview. */
export const SHOWN_CELLS = 16;
const sheetWriteSchema = z.object({
  proposalId: z.string().max(80),
  at: z.string().max(40),
  ok: z.boolean(),
  fileId: z.string().max(200).optional(),
  tab: z.string().max(120).optional(),
  row: z.number().int().min(1).max(10_000_000).optional(),
  cells: z.array(z.string().max(200)).max(LIVE_READ.columns * 2).optional(),
  error: z.string().max(300).optional(),
  undone: z.boolean().optional(),
  gid: z.number().int().min(0).max(2_147_483_647).optional(),
  span: z.number().int().min(0).max(LIVE_READ.columns).optional(),
  sheetValues: z.array(z.object({ header: z.string().max(200), text: z.string().max(100) })).max(10).optional(),
  shown: z.array(z.object({ letter: z.string().max(4), header: z.string().max(80), text: z.string().max(100), formula: z.boolean().optional() })).max(SHOWN_CELLS).optional(),
});

/** The kept record (server only). */
/** `writes`: the recent writes, one per card (owner, 2026-11-16: ten cards confirmed together each keep their own row). */
/** Rows the app itself wrote lately (เลขา's cards, the app's forms, LINE's forms, copies of older records): a reading of the
 *  sheet never adds one of them as a new record while the record it was written for may still be on its way to the app
 *  (frontend/src/features/labs/sheetSync.ts). Kept for RECENT_ROWS_MS. */
export interface RecentRow { fileId: string; tab: string; row: number; at: string }
export const RECENT_ROWS_MS = 3 * 60_000;
export interface GoogleRecord { email: string; enc: string; at: string; file?: GoogleFile | null; map?: SheetMap | null; lastWrite?: SheetWrite | null; writes?: SheetWrite[]; recentRows?: RecentRow[];
  /** The file whose template example rows were cleared (once, before its first write; services/sheetWrite.ts). */
  examplesCleared?: string;
  /** The file the month tabs were added to (once; services/sheetWrite.ts addMonthTabs). */
  monthTabs?: string;
  /** The file whose month tabs got การชำระ chips (once; services/sheetWrite.ts addMonthChips). */
  monthChips?: string;
  /** The file whose month tabs got the ledger look of รายรับ (once, also over tabs made before it; addSheetMonthTabs). */
  monthLook?: string }
const recordSchema = z.object({
  email: z.string().max(320),
  enc: z.string().min(20).max(4000),
  at: z.string().max(40),
  file: googleFileSchema.nullable().optional(),
  map: sheetMapSchema.nullable().optional(),
  lastWrite: sheetWriteSchema.nullable().optional(),
  writes: z.array(sheetWriteSchema).max(KEPT_WRITES).optional(),
  recentRows: z.array(z.object({ fileId: z.string().max(200), tab: z.string().max(120), row: z.number().int().min(1).max(10_000_000), at: z.string().max(40) })).max(600).optional(),
  examplesCleared: z.string().max(200).optional(),
  monthTabs: z.string().max(200).optional(),
  monthChips: z.string().max(200).optional(),
  monthLook: z.string().max(200).optional(),
});

/** A stored record; anything unreadable counts as not connected. */
export function readGoogleRecord(value: unknown): GoogleRecord | null {
  const parsed = recordSchema.safeParse(value);
  return parsed.success ? parsed.data as GoogleRecord : null;
}

/** The record as the app sees it: never the token, and the map only while it belongs to the picked file. */
export function googleStatus(record: GoogleRecord | null, configured: boolean): GoogleStatus {
  if (!record) return { configured, connected: false, file: null, map: null };
  const file = record.file ?? null;
  return { configured, connected: true, email: record.email, file, map: file && record.map?.fileId === file.id ? record.map : null };
}

/** Google's spreadsheet serial day (1899-12-30 is day 0) as YYYY-MM-DD. */
export function serialToDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000);
  return date.toISOString().slice(0, 10);
}

/** Where a job in the app sits in the connected sheet (หน้างานจากชีต, ฟีเจอร์ทดลอง sheetJobs): kept on the job as `sheetLink`,
 *  so its details say "อยู่ในชีต … แถว 6" and ดูในชีต opens that row. `missing`: the row was not found at the last reading
 *  (the job stays in the app; nothing is deleted on the app's side). */
export interface SheetLink { fileId: string; tab: string; row: number; gid?: number; missing?: true; /** What the sheet's columns held when app and sheet last agreed (sheetSync.ts). */ sig?: string;
  /** What the app itself last wrote over the row (sheetSync.ts writtenSig), until a reading finds the two agreeing. */ wrote?: string }

const columnLetters = (index: number): string => { let s = '', n = index + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** The address that opens the file at a tab, with one row selected (Google selects `range` when it opens): ดูในชีต. */
export function sheetRowUrl(fileId: string, gid?: number | null, row?: number | null, lastColumn = 0, lastRow?: number | null): string {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/edit`;
  if (gid === undefined || gid === null || !Number.isInteger(gid)) return base;
  // Several new rows open selected together (owner, 2026-11-16: "พาไปหน้าที่เราบันทึก ... จุดโฟกัสอะว่าไหนที่เป็นบันทึกใหม่").
  const end = lastRow && row && lastRow > row ? lastRow : row;
  const range = row && row > 0 ? `&range=A${row}:${columnLetters(Math.max(0, lastColumn))}${end}` : '';
  return `${base}#gid=${gid}${range}`;
}
