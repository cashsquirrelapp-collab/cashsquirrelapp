import { KEPT_WRITES, RECENT_ROWS_MS, SHOWN_CELLS, UNDO_MS, sheetRowUrl, type GoogleRecord, type SheetMap, type SheetWrite } from '../../../shared/googleSheets.js';
import { withoutColumnParts, chooseTab, dataColumns, deletedRowOf, displayValue, exampleRowsOf, incomeTypeFor, isExampleText, isIncomeTypeColumn, letter, rowCells, valueFor, type DeletedRecordRow, type RowCell, type RowKind } from '../../../shared/sheetRow.js';
import { evaluateRow, shiftFormula } from '../../../shared/sheetFormula.js';
import { isValidWhtRate, roundMoney, whtAmountFor } from '../../../shared/wht.js';
import { loadGoogle, saveGoogle } from '../repositories/google.js';
import { DUE_HEADER, MONTH_TAB_NAMES, PAYMENT_CHOICES, PAYMENT_HEADER, PENDING_HEADER, RECEIVED_HEADER, paymentCellOf, paymentChoiceOf, pendingFormula } from '../../../shared/paymentColumn.js';
import { CALC_MARK, LEGACY_INCOME_HEADERS, templateShapes } from '../../../shared/bookTemplates.js';
import type { SheetMapColumn, SheetMapTab } from '../../../shared/googleSheets.js';
import { monthTabs, type MonthSources } from '../../../shared/monthTabs.js';
import { docColumnOf, docShouldWrite, docValueFor, type DocFacts } from '../../../shared/sheetDocs.js';
import { wht50StatusOf, type WhtTrackingJob } from '../../../shared/vaultStatus.js';
import type { VaultFile } from '../../../shared/vault.js';
import { withSheetLock } from './sheetLock.js';
/** One writer at a time on the account's sheet (services/sheetLock.ts); nothing to wait for where Google is not set up. */
const lockedSheet = <T, B>(userId: string, work: () => Promise<T>, busy: B): Promise<T | B> => (googleConfigured() ? withSheetLock(userId, work, busy) : work());
import { GoogleError, accessToken, decryptToken, googleConfigured, googleOps, readSpreadsheet, type SheetOps } from './googleSheets.js';

// บันทึกลงชีตของคุณ (ฟีเจอร์ทดลอง sheetWrite, plan phase 3). A job or expense confirmed in เลขา's chat (web or LINE) is also
// written as one new row of the customer's connected sheet, laid out by their confirmed sheet map (shared/sheetRow.ts).
// The row goes under the last row that has data in the mapped columns (rows the sheet's formulas fill in advance do not
// count); formula columns are never typed into, and a formula the new row lacks is copied from the row above. The chat
// card shows that row before ยืนยัน (preview) and offers ย้อนกลับ for 30 minutes after (undo). A failed sheet write never
// costs the app's save: it is reported on the card.

export interface RowPlan {
  tab: string;
  /** The new row's number, as the sheet shows it. */
  row: number;
  headerRow: number | null;
  cells: RowCell[];
  /** The last rows already in the sheet (up to two), as the sheet shows them, for the preview. */
  before: { row: number; cells: Record<number, string> }[];
  header: Record<number, string>;
  /** What the customer's own formulas will make of the new row (null where the reader cannot tell). */
  computed?: Record<number, number | null>;
  /** Formula columns that will come out different from the app's own figure for the same thing. */
  differs?: { index: number; header: string; sheet: number; app: number }[];
  /** The amount before withholding, when the typed amount may be what came in after it (grossOffer). */
  gross?: GrossOffer;
}

/**
 * ยอดสุทธิ → ยอดก่อนหัก (owner's plan for the customer's formulas, 2026-11-14: "ลูกค้าพิมพ์ในแชทว่า ได้โอนมา 9,700 แต่ชีตเขา
 * กรอกค่าจ้างก่อนหัก → เลขาคิดย้อนให้ว่าค่าจ้างคือ 10,000 แล้วถามก่อน"; asked to build it 2026-11-15). When the customer's own
 * formulas withhold from the amount (a withholding column of 3% of it, or a "transferred" column of 97% of it) and the app's
 * record withholds nothing, the card asks whether the amount typed is what came in after withholding, and offers the amount
 * before it. The figure comes from the formula, read by the fixed reader (shared/sheetFormula.ts) and checked both ways:
 * the app's own withholding of it leaves exactly the typed amount, and the sheet's formulas are worked out again with it.
 * Only a formula proportional to the amount counts (no fixed part, no threshold); otherwise nothing is offered.
 */
export interface GrossOffer {
  /** The amount before withholding, and the app's rate and withholding for it. */
  value: number; rate: number; wht: number;
  /** The amount typed, which is what is left after withholding. */
  net: number;
  valueIndex: number; valueHeader: string;
  /** The sheet's own "transferred" and withholding columns, with what they show for the new amount. */
  netColumn?: { index: number; header: string; sheet: number };
  whtColumn?: { index: number; header: string; sheet: number };
}

const AMOUNT_TARGETS = new Set(['value', 'amount', 'income']);

export function grossOffer(input: { cells: RowCell[]; formulas: Record<number, string>; row: number; typed: Record<number, number | null>; record: Record<string, unknown> }): GrossOffer | null {
  const { cells, formulas, row, typed, record } = input;
  if (Number(record.whtRate) > 0 || Number(record.whtAmount) > 0) return null;
  // An installment plan is checked against the amount; it is changed in the app, not from here.
  if (Array.isArray(record.installments) && record.installments.length) return null;
  const amounts = cells.filter(cell => !cell.formula && AMOUNT_TARGETS.has(cell.target));
  if (amounts.length !== 1) return null;
  const amount = amounts[0];
  const net = asNumber(amount.value);
  if (!net || net <= 0) return null;
  const at = (value: number) => evaluateRow(formulas, row, { ...typed, [amount.index]: value });
  const zero = at(0), probe = at(1000), double = at(2000);
  let whtRate: number | null = null, netRate: number | null = null;
  let whtCell: RowCell | undefined, netCell: RowCell | undefined;
  for (const cell of cells) {
    if (!cell.formula) continue;
    const a = zero[cell.index], b = probe[cell.index], c = double[cell.index];
    if (a === null || a === undefined || b === null || b === undefined || c === null || c === undefined) continue;
    // Proportional to the amount: nothing at 0, twice as much at twice the amount.
    if (Math.abs(a) > 0.005 || Math.abs(c - 2 * b) > 0.01) continue;
    const share = b / 1000;
    if (cell.target === 'whtAmount' && share > 0 && share <= 0.15 && !whtCell) { whtRate = share; whtCell = cell; }
    else if (share >= 0.85 && share < 1 - 1e-9 && !netCell) { netRate = 1 - share; netCell = cell; }
  }
  const share = whtRate ?? netRate;
  if (share === null || (whtRate !== null && netRate !== null && Math.abs(whtRate - netRate) > 1e-6)) return null;
  const rate = Math.round(share * 10000) / 100;
  if (Math.abs(share * 100 - rate) > 1e-6 || !isValidWhtRate(rate) || rate <= 0) return null;
  // The amount whose withholding, as the app works it out, leaves exactly what was typed.
  const first = roundMoney(net / (1 - rate / 100));
  const value = [0, -0.01, 0.01, -0.02, 0.02].map(step => roundMoney(first + step)).find(candidate => roundMoney(candidate - whtAmountFor(candidate, rate)) === net);
  if (value === undefined) return null;
  const sheet = at(value);
  const shown = (cell: RowCell | undefined) => (cell && typeof sheet[cell.index] === 'number' ? { index: cell.index, header: cell.header, sheet: sheet[cell.index]! } : undefined);
  const netColumn = shown(netCell), whtColumn = shown(whtCell);
  // The sheet must come out the same with the new amount: what came in, and the app's own withholding (a threshold the
  // probes missed, such as "3% from 1,000 up", shows here).
  if (netColumn && Math.abs(netColumn.sheet - net) > 0.011) return null;
  if (whtColumn && Math.abs(whtColumn.sheet - whtAmountFor(value, rate)) > 0.011) return null;
  return { value, rate, wht: whtAmountFor(value, rate), net, valueIndex: amount.index, valueHeader: amount.header,
    ...(netColumn ? { netColumn } : {}), ...(whtColumn ? { whtColumn } : {}) };
}

const MONEY_TARGETS = new Set(['value', 'amount', 'income', 'expense', 'received', 'pending', 'whtAmount']);
const asNumber = (value: string | number | null): number | null => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?[\d,]+(?:\.\d+)?$/.test(value.trim())) return Number(value.replace(/,/g, ''));
  return null;
};

/** Where the record goes and what it writes, read from the sheet as it is now. */
/** One read of a tab, shared by the rows of several cards going into it (a paste of many records). */
export type TabRead = { last: number; recent: string[][] };

/**
 * Where the record goes and what it writes, read from the sheet as it is now. `offset`: how many rows other cards of the same
 * answer take before this one (owner, 2026-11-16: "อยู่ลำดับที่ 6 แล้วอันต่อไปเป็นพรีวิวก็จะเป็นลำดับที่ 7 ลำดับที่ 8 ไม่ต้อง
 * เป็นลำดับ 6 ซ้ำกัน"); `reads` keeps each tab's read for them.
 */
export async function planRow(ops: SheetOps, map: SheetMap, kind: RowKind, record: Record<string, unknown>,
  options: { offset?: number; reads?: Map<string, TabRead> } = {}): Promise<RowPlan | null> {
  const tab = chooseTab(map, kind);
  if (!tab) return null;
  const headerRow = tab.headerRow === null ? null : tab.headerRow + 1;
  const lastColumn = Math.max(0, ...tab.columns.map(column => column.index));
  let read = options.reads?.get(tab.name);
  if (!read) {
    const lastRow = Math.max(headerRow ?? 0, await ops.lastRow(tab.name, dataColumns(tab)));
    const start = Math.max((headerRow ?? 0) + 1, lastRow - 29);
    read = { last: lastRow, recent: lastRow >= start ? await ops.readRows(tab.name, start, lastRow, lastColumn) : [] };
    options.reads?.set(tab.name, read);
  }
  const { last, recent } = read;
  const samples: Record<number, string[]> = {};
  for (const column of tab.columns) samples[column.index] = recent.map(row => row[column.index] ?? '').filter(Boolean);
  const pick = (cells: string[]) => Object.fromEntries(tab.columns.map(column => [column.index, cells[column.index] ?? '']));
  const row = last + 1 + Math.max(0, options.offset ?? 0);
  const cells = rowCells(tab, kind, record, samples);
  // The customer's formulas for the new row: its own (a row filled in advance) or the row above's, copied down as the
  // write will copy them. Read by the fixed formula reader; a formula it cannot read stays "คำนวณเอง".
  const formulaColumns = cells.filter(cell => cell.formula).map(cell => cell.index);
  let computed: Record<number, number | null> | undefined;
  let gross: GrossOffer | null = null;
  const differs: NonNullable<RowPlan['differs']> = [];
  if (formulaColumns.length) {
    const own = await ops.formulaTexts(tab.name, row, formulaColumns).catch(() => ({} as Record<number, string>));
    const missing = formulaColumns.filter(column => !own[column]);
    const above = missing.length && last > (headerRow ?? 0) ? await ops.formulaTexts(tab.name, last, missing).catch(() => ({} as Record<number, string>)) : {};
    const formulas: Record<number, string> = { ...Object.fromEntries(Object.entries(above).map(([column, formula]) => [column, shiftFormula(formula, last, row)])), ...own };
    const typed = Object.fromEntries(cells.filter(cell => !cell.formula && cell.value !== null).map(cell => [cell.index, asNumber(cell.value)]));
    computed = evaluateRow(formulas, row, typed);
    // Where the sheet's formula and the app count the same thing differently (a 3% the app does not withhold).
    for (const cell of cells) {
      const sheet = computed[cell.index];
      if (!cell.formula || sheet === null || sheet === undefined || !MONEY_TARGETS.has(cell.target)) continue;
      const column = tab.columns.find(item => item.index === cell.index)!;
      const app = asNumber(valueFor({ ...column, formula: false }, kind, record, samples[cell.index] ?? [], tab.kind === 'mixed')) ?? 0;
      if (Math.abs(sheet - app) >= 0.01) differs.push({ index: cell.index, header: cell.header, sheet, app });
    }
    if (kind === 'job') gross = grossOffer({ cells, formulas, row, typed, record });
  }
  return {
    tab: tab.name,
    row,
    headerRow,
    cells,
    before: recent.slice(-2).map((cells, index, list) => ({ row: last - list.length + 1 + index, cells: pick(cells) })),
    header: Object.fromEntries(tab.columns.map(column => [column.index, column.header])),
    ...(computed ? { computed } : {}),
    ...(differs.length ? { differs } : {}),
    ...(gross ? { gross } : {}),
  };
}

/** A figure the way the column shows its money: two decimals when the rows above have them. */
const moneyLike = (value: number, shown: string[]) => value.toLocaleString('en-US', shown.some(text => /\.\d{2}$/.test(text.trim()))
  ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 });

/** Writes the planned row. Returns the cells it wrote or gave a formula (undo empties exactly these). */
export async function writeRow(ops: SheetOps, plan: RowPlan): Promise<string[]> {
  const formulaColumns = plan.cells.filter(cell => cell.formula).map(cell => cell.index);
  const copied: string[] = [];
  if (formulaColumns.length && plan.row - 1 > (plan.headerRow ?? 0)) {
    const present = await ops.formulaColumns(plan.tab, plan.row, formulaColumns);
    const missing = formulaColumns.filter(column => !present.has(column));
    const above = await ops.formulaColumns(plan.tab, plan.row - 1, missing);
    copied.push(...await ops.copyFormulas(plan.tab, plan.row - 1, plan.row, missing.filter(column => above.has(column))));
  }
  const values = plan.cells.filter((cell): cell is RowCell & { value: string | number } => !cell.formula && cell.value !== null).map(cell => ({ index: cell.index, value: cell.value }));
  const written = await ops.write(plan.tab, plan.row, values);
  return [...written, ...copied];
}

/** The preview the chat card shows: columns with their letters and headers, the last rows, and the new row. */
export function previewOf(plan: RowPlan, file: { name: string; url: string }) {
  return {
    file: file.name,
    url: file.url,
    tab: plan.tab,
    row: plan.row,
    columns: plan.cells.map(cell => ({ index: cell.index, letter: letter(cell.index), header: cell.header, formula: cell.formula })),
    before: plan.before.map(item => ({ row: item.row, cells: plan.cells.map(cell => item.cells[cell.index] ?? '') })),
    cells: plan.cells.map(cell => (cell.formula ? null : displayValue(cell.value))),
    /** What the sheet's formulas will show in the formula cells ("2,910.00"), or null: "คำนวณเอง". */
    computed: plan.cells.map(cell => {
      const value = cell.formula ? plan.computed?.[cell.index] : null;
      return value === null || value === undefined ? null : moneyLike(value, plan.before.map(item => item.cells[cell.index] ?? ''));
    }),
    differs: (plan.differs ?? []).map(item => {
      const shown = plan.before.map(row => row.cells[item.index] ?? '');
      return { header: item.header, sheet: moneyLike(item.sheet, shown), app: moneyLike(item.app, shown) };
    }),
    /** ยอดก่อนหัก: the amount before withholding, as the card offers it (the edit it makes: value + wht_rate). */
    ...(plan.gross ? { gross: grossShown(plan, plan.gross) } : {}),
  };
}

function grossShown(plan: RowPlan, gross: GrossOffer) {
  const style = (index: number, value: number) => moneyLike(value, plan.before.map(row => row.cells[index] ?? ''));
  return {
    value: gross.value, rate: gross.rate,
    valueText: style(gross.valueIndex, gross.value), netText: style(gross.valueIndex, gross.net), whtText: style(gross.valueIndex, gross.wht),
    valueHeader: gross.valueHeader,
    ...(gross.netColumn ? { netHeader: gross.netColumn.header, sheetNet: style(gross.netColumn.index, gross.netColumn.sheet) } : {}),
  };
}
export type SheetPreview = ReturnType<typeof previewOf>;

export type SheetWriteResult =
  | { status: 'written'; file: string; url: string; tab: string; row: number; fileId?: string; gid?: number }
  | { status: 'failed'; error: string };

/** The account's sheet, ready to write: connected, a picked file, a confirmed map. Null when any is missing. */
export async function sheetContext(userId: string, known?: GoogleRecord | null): Promise<{ record: GoogleRecord; ops: SheetOps; token: string } | null> {
  if (!googleConfigured()) return null;
  const record = known === undefined ? await loadGoogle(userId) : known;
  if (!record?.file || !record.map || record.map.fileId !== record.file.id) return null;
  const refresh = decryptToken(record.enc);
  if (!refresh) return null;
  const { token } = await accessToken(refresh);
  return { record, ops: googleOps(token, record.file.id), token };
}

// The template's example rows go before anything is written (owner, 2026-11-18: "ถ้าเกิด user กรอกข้อมูลลงไปแล้ว ... ลบตัวอย่าง
// ... อัตโนมัติ ไม่ว่าจะเป็นรายรับหรือรายจ่ายทุกอย่าง"): the first write to a file from any channel (เลขา's cards, LINE's forms,
// the app's forms, copies, imports) clears them in every tab first, once per file, so the new row lands where they were.
// A failure leaves them for the next write; the write itself goes ahead.
async function clearExamplesOnce(userId: string, context: { record: GoogleRecord; ops: SheetOps; token: string }): Promise<GoogleRecord> {
  const fileId = context.record.file!.id;
  if (context.record.examplesCleared === fileId) return context.record;
  try {
    for (const tab of await readSpreadsheet(context.token, fileId)) {
      const rows = exampleRowsOf(tab.rows);
      if (rows.length) await context.ops.deleteRows(tab.name, rows);
    }
    const next: GoogleRecord = { ...((await loadGoogle(userId)) ?? context.record), examplesCleared: fileId };
    await saveGoogle(userId, next);
    return next;
  } catch { return context.record; }
}

const ERRORS: Record<GoogleError['code'], string> = {
  reconnect: 'การเชื่อม Google หมดอายุ กรุณาเชื่อมใหม่ที่ ตั้งค่า › ฟีเจอร์ทดลอง',
  scope: 'ยังไม่ได้อนุญาตให้เขียนไฟล์ใน Google Drive',
  notFound: 'ไม่พบไฟล์หรือแท็บในชีต อาจถูกลบหรือเปลี่ยนชื่อ',
  denied: 'ไม่มีสิทธิ์เขียนไฟล์นี้',
  notSheet: 'ไฟล์นี้ไม่ใช่ Google Sheets',
  failed: 'Google ไม่ตอบกลับ',
};

// One LINE message that saves a record also asks the model, reads the account and replies, and Workers Free allows 50
// outside calls a run (owner, 2026-12-13: "บันทึกรายรับ 5000 บาท" got no answer: "Too many subrequests", 49 calls, 8 of
// them the sheet). The sheet write, about 9 calls, runs as a run of its own through the Worker's own binding (SELF, the
// same way lineSplit.ts splits LINE deliveries), guarded by the cron secret; it costs this run one call and still returns
// what the card shows. Undefined: no binding here (Node, tests), written in this run as before.
type SelfBinding = { fetch(input: string, init?: RequestInit): Promise<Response> };
const selfBinding = () => (globalThis as { __krarokSelf?: SelfBinding }).__krarokSelf;
export const SHEET_WRITE_PATH = '/api/sheet-write';
async function sheetWriteElsewhere(userId: string, proposalId: string, kind: RowKind, record: Record<string, unknown>): Promise<SheetWriteResult | null | undefined> {
  const self = selfBinding();
  const secret = process.env.CRON_SECRET;
  const base = process.env.APP_URL?.replace(/\/$/, '');
  if (!self || !secret || !base) return undefined;
  try {
    const answer = await self.fetch(base + SHEET_WRITE_PATH, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ userId, proposalId, kind, record }) });
    if (!answer.ok) return { status: 'failed', error: ERRORS.failed };
    return ((await answer.json()) as { result: SheetWriteResult | null }).result;
  } catch {
    return { status: 'failed', error: ERRORS.failed };
  }
}

/** The account's certificates and its clients' tax ids, read once for many jobs (shared/sheetDocs.ts). */
async function docSources(userId: string): Promise<{ files: VaultFile[]; taxIds: Map<string, string> }> {
  const [files, taxIds] = await Promise.all([
    import('./vault.js').then(module => module.listVaultFiles({ kind: 'user', id: userId })).catch(() => [] as VaultFile[]),
    clientTaxIds(userId).catch(() => new Map<string, string>()),
  ]);
  return { files, taxIds };
}
const clientKey = (name: unknown) => String(name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
/** A client's 13-digit tax id from the documents the person made for them (the newest one that has it). */
async function clientTaxIds(userId: string): Promise<Map<string, string>> {
  const { getSupabaseAdmin } = await import('../config/supabase.js');
  const { data, error } = await getSupabaseAdmin().from('cashflow_invoices').select('client:data->client, created:data->createdDate').eq('user_id', userId).limit(1000);
  if (error) throw error;
  const out = new Map<string, string>();
  const rows = ((data ?? []) as { client?: { name?: string; taxId?: string } | null; created?: string | null }[])
    .sort((a, b) => String(b.created ?? '').localeCompare(String(a.created ?? '')));
  for (const row of rows) {
    const key = clientKey(row.client?.name); const id = String(row.client?.taxId ?? '').replace(/\D/g, '');
    if (key && id.length === 13 && !out.has(key)) out.set(key, id);
  }
  return out;
}
function factsOf(job: Record<string, unknown>, sources: { files: VaultFile[]; taxIds: Map<string, string> }): DocFacts {
  const status = typeof job.id === 'string' ? wht50StatusOf(job as unknown as WhtTrackingJob, sources.files) : undefined;
  const clientTaxId = sources.taxIds.get(clientKey(job.client));
  return { ...(status ? { wht50Status: status } : {}), ...(clientTaxId ? { clientTaxId } : {}) };
}
/** Jobs with what their withholding columns should say; expenses and a failed read pass through unchanged. */
export async function withDocFacts(userId: string, kind: RowKind, records: Record<string, unknown>[], map?: SheetMap | null): Promise<Record<string, unknown>[]> {
  if (kind !== 'job' || !records.length) return records;
  // A sheet without these columns needs nothing read.
  if (map !== undefined && !chooseTab(map, 'job')?.columns.some(column => docColumnOf(column))) return records;
  try {
    const found = await docSources(userId);
    return records.map(record => ({ ...record, ...factsOf(record, found) }));
  } catch { return records; }
}

/**
 * ได้ 50 ทวิ แล้ว, หลักฐานการหัก and เลขผู้เสียภาษีผู้จ่าย brought up to date in every job row linked to a job (owner,
 * 2026-12-17: "อันไหนได้ใบทวี50แล้วกูไม่เห็นจดเลย"): after a certificate is kept, and once a session for rows written before.
 * One read of the tab, one write of the cells that change (shared/sheetDocs.ts docShouldWrite). Null when no sheet is ready.
 */
export async function syncSheetDocs(userId: string, onlyJobs?: string[]): Promise<{ written: number; error?: string } | null> {
  return lockedSheet(userId, () => syncSheetDocsUnlocked(userId, onlyJobs), { written: 0, error: ERRORS.failed });
}
async function syncSheetDocsUnlocked(userId: string, onlyJobs?: string[]): Promise<{ written: number; error?: string } | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { written: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  const { ops, record: google } = context;
  const tab = chooseTab(google.map, 'job');
  const docs = tab ? tab.columns.flatMap(column => { const doc = docColumnOf(column); return doc ? [{ column, doc }] : []; }) : [];
  const noteAt = tab?.columns.find(column => column.target === 'note' && !column.formula)?.index;
  if (!tab || (!docs.length && noteAt === undefined)) return { written: 0 };
  try {
    const { getSupabaseAdmin } = await import('../config/supabase.js');
    const { data, error } = await getSupabaseAdmin().from('cashflow_jobs').select('data').eq('user_id', userId);
    if (error) throw error;
    const fileId = google.file!.id;
    const jobs = (data ?? []).map(row => row.data as Record<string, unknown>).filter(job => {
      const link = job.sheetLink as { fileId?: string; tab?: string; row?: number; missing?: boolean } | undefined;
      return link && !link.missing && link.fileId === fileId && link.tab === tab.name && Number.isInteger(link.row)
        && (!onlyJobs || onlyJobs.includes(String(job.id)));
    });
    const first = (tab.headerRow === null ? 0 : tab.headerRow + 1) + 1;
    const last = Math.min(await ops.lastRow(tab.name, dataColumns(tab)), first + MAX_DELETE_SCAN);
    if (last < first) return { written: 0 };
    const rows = await ops.readRows(tab.name, first, last, Math.max(0, ...tab.columns.map(item => item.index)));
    const nameAt = tab.columns.find(column => column.target === 'name' && !column.formula)?.index;
    const sources = await docSources(userId);
    const cells: { row: number; index: number; value: string }[] = [];
    // หมายเหตุ cleared of what the other columns show (shared/sheetRow.ts withoutColumnParts), every row of the tab.
    if (noteAt !== undefined) {
      const headers = tab.columns.filter(column => column.index !== noteAt).map(column => column.header);
      rows.forEach((current, offset) => {
        const note = current[noteAt] ?? '';
        const clean = withoutColumnParts(note, headers);
        if (clean !== note && clean !== note.trim()) cells.push({ row: first + offset, index: noteAt, value: clean });
      });
    }
    for (const job of jobs) {
      const row = (job.sheetLink as { row: number }).row;
      const current = rows[row - first];
      // The row must still be this job's (rows move when others are deleted in the sheet): its name, when the tab has one.
      if (!current || (nameAt !== undefined && (current[nameAt] ?? '').trim() !== String(job.name ?? '').trim())) continue;
      const facts = factsOf(job, sources);
      for (const { column, doc } of docs) {
        const wanted = docValueFor(doc, column, facts);
        if (wanted !== null && docShouldWrite(doc, current[column.index] ?? '', wanted, column)) cells.push({ row, index: column.index, value: wanted });
      }
    }
    if (cells.length) await ops.writeMany(tab.name, cells);
    return { written: cells.length };
  } catch (error) { return { written: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
}

/** The same, only for an account whose บันทึกลงชีตของคุณ is on; never throws (a certificate kept never fails on the sheet). */
export async function syncSheetDocsIfOn(userId: string, onlyJobs?: string[]): Promise<void> {
  try {
    const [{ loadLabs }, { labState }, { isOwnerUserId }] = await Promise.all([import('../repositories/labs.js'), import('../../../shared/labs.js'), import('../repositories/roles.js')]);
    const [labs, owner] = await Promise.all([loadLabs(userId), isOwnerUserId(userId)]);
    if (!labState(labs, owner).on.includes('sheetWrite')) return;
    const result = await syncSheetDocs(userId, onlyJobs);
    if (result?.error) console.error('sheet-docs: the withholding columns were not brought up to date');
  } catch { console.error('sheet-docs: failed'); }
}

/** Called after the app saved a confirmed job or expense: writes the same record into the sheet, keeps what was written
 *  for the card and for undo. Null when the account has no sheet ready (nothing is said then). */
export async function writeRecordToSheet(userId: string, proposalId: string, kind: RowKind, record: Record<string, unknown>, now = new Date(), inline = false): Promise<SheetWriteResult | null> {
  if (!inline) {
    const elsewhere = await sheetWriteElsewhere(userId, proposalId, kind, record);
    if (elsewhere !== undefined) return elsewhere;
  }
  return lockedSheet(userId, () => writeRecordHere(userId, proposalId, kind, record, now), { status: 'failed' as const, error: ERRORS.failed });
}

async function writeRecordHere(userId: string, proposalId: string, kind: RowKind, record: Record<string, unknown>, now: Date): Promise<SheetWriteResult | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try {
    const known = await loadGoogle(userId);
    // Connected with a file but no confirmed map yet: say so rather than guess the columns.
    if (known?.file && (!known.map || known.map.fileId !== known.file.id)) return { status: 'failed', error: 'ยังไม่ได้บันทึกแผนที่ชีต กรุณาตรวจและบันทึกแผนที่ที่ ตั้งค่า › ฟีเจอร์ทดลอง' };
    context = await sheetContext(userId, known);
  }
  catch (error) {
    const message = error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed;
    await keepWrite(userId, { proposalId, at: now.toISOString(), ok: false, error: message }).catch(() => undefined);
    return { status: 'failed', error: message };
  }
  if (!context) return null;
  const { ops } = context;
  const google = await clearExamplesOnce(userId, context);
  try {
    const [withFacts] = await withDocFacts(userId, kind, [record], google.map);
    const plan = await planRow(ops, google.map!, kind, withFacts);
    if (!plan) return { status: 'failed', error: kind === 'expense' ? 'แผนที่ชีตยังไม่มีแท็บรายจ่าย' : 'แผนที่ชีตยังไม่มีแท็บรายรับหรืองาน' };
    const cells = await writeRow(ops, plan);
    // ดูในชีต on the card opens this very row: the tab's id, and the row across the mapped columns.
    const gid = await ops.tabId(plan.tab).catch(() => undefined);
    const span = Math.max(0, ...plan.cells.map(cell => cell.index));
    // What the customer's formulas actually showed, read back from the sheet (the card says "ชีตคิดได้ …").
    // The whole row is read back too: the card's done box shows this one row as the sheet has it.
    const back = (await ops.readRows(plan.tab, plan.row, plan.row, span).catch(() => [] as string[][]))[0] ?? [];
    const sheetValues = plan.cells.filter(cell => cell.formula && (back[cell.index] ?? '').trim()).slice(0, 10)
      .map(cell => ({ header: cell.header.slice(0, 200), text: String(back[cell.index]).trim().slice(0, 100) }));
    const shown = shownRow(plan, back);
    // Noted as written by the app, so a reading of the sheet does not add it before the saved record reaches the app.
    const recentRows = [...(google.recentRows ?? []).filter(item => now.getTime() - Date.parse(item.at) < RECENT_ROWS_MS), { fileId: google.file!.id, tab: plan.tab, row: plan.row, at: now.toISOString() }].slice(-600);
    await saveGoogle(userId, withWrite({ ...google, recentRows }, { proposalId, at: now.toISOString(), ok: true, fileId: google.file!.id, tab: plan.tab, row: plan.row, cells, ...(gid === undefined ? {} : { gid }), span, ...(sheetValues.length ? { sheetValues } : {}), ...(shown.length ? { shown } : {}) }));
    return { status: 'written', file: google.file!.name, url: gid === undefined ? google.file!.url : sheetRowUrl(google.file!.id, gid, plan.row, span), tab: plan.tab, row: plan.row,
      fileId: google.file!.id, ...(gid === undefined ? {} : { gid }) };
  } catch (error) {
    const message = error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed;
    await saveGoogle(userId, withWrite(google, { proposalId, at: now.toISOString(), ok: false, error: message })).catch(() => undefined);
    return { status: 'failed', error: message };
  }
}

/** The written row for the card's one-row preview: each mapped column with its letter, header and what the sheet shows
 *  (read back; the planned value when the read gave nothing), capped to SHOWN_CELLS columns in sheet order. */
export function shownRow(plan: Pick<RowPlan, 'cells'>, back: string[]) {
  return [...plan.cells].sort((a, b) => a.index - b.index).slice(0, SHOWN_CELLS).map(cell => {
    const read = String(back[cell.index] ?? '').trim();
    const text = read || (cell.formula || cell.value === null || cell.value === undefined ? '' : String(displayValue(cell.value) ?? ''));
    return { letter: letter(cell.index), header: cell.header.slice(0, 80), text: text.slice(0, 100), ...(cell.formula ? { formula: true } : {}) };
  });
}

/** The record with this write kept: the last one, and in the recent list (one per card). */
export function withWrite(record: GoogleRecord, write: SheetWrite): GoogleRecord {
  return { ...record, lastWrite: write, writes: [...(record.writes ?? []).filter(item => item.proposalId !== write.proposalId), write].slice(-KEPT_WRITES) };
}
const writeOf = (record: GoogleRecord | null | undefined, proposalId: string) =>
  record?.writes?.find(item => item.proposalId === proposalId) ?? (record?.lastWrite?.proposalId === proposalId ? record.lastWrite : null);

async function keepWrite(userId: string, write: SheetWrite) {
  const record = await loadGoogle(userId);
  if (record) await saveGoogle(userId, withWrite(record, write));
}

/** What became of the sheet write for this card (the card asks after ยืนยัน). */
export function writeFor(record: GoogleRecord | null, proposalId: string, now = Date.now()) {
  const write = writeOf(record, proposalId);
  if (!write) return null;
  if (!write.ok) return { status: 'failed' as const, error: write.error ?? ERRORS.failed };
  return {
    status: write.undone ? 'undone' as const : 'written' as const,
    file: record?.file?.id === write.fileId ? record?.file?.name ?? '' : '',
    url: record?.file?.id === write.fileId ? (write.gid === undefined ? record?.file?.url ?? '' : sheetRowUrl(write.fileId!, write.gid, write.row, write.span ?? 0)) : '',
    tab: write.tab ?? '', row: write.row ?? 0,
    canUndo: !write.undone && now - Date.parse(write.at) < UNDO_MS && record?.file?.id === write.fileId,
    ...(write.sheetValues?.length ? { values: write.sheetValues } : {}),
    ...(write.shown?.length ? { shown: write.shown } : {}),
  };
}

// Deleted in the app, deleted in the sheet (owner, 2026-11-17: "ถ้ากูลบโปรเจกต์นั้นออกแล้วใน Google Sheet ก็ต้องลบออกด้วยดิ"):
// a job or an expense taken from the connected sheet (its sheetLink) is deleted there too, the whole row. Rows move (a row
// inserted above, a sort), so the row is checked before it goes: the linked row when it still has the record's name and
// amount; otherwise the row of the same tab with the same name and amount nearest to it; otherwise nothing is deleted. A header
// row is never touched. Google keeps the sheet's version history, so a row deleted by mistake can be brought back there.
export type { DeletedRecordRow };
export interface DeleteRowsResult { deleted: number; notFound: number; error?: string }
const MAX_DELETE_SCAN = 3000;
const plainText = (text: unknown) => String(text ?? '').toLowerCase().replace(/\s+/g, '');
const moneyIn = (text: string) => { const cleaned = String(text).replace(/[^0-9.-]/g, ''); const value = cleaned ? Number(cleaned) : NaN; return Number.isFinite(value) ? value : NaN; };

type TabRows = { first: number; rows: string[][] };

/** Where each record's row is now: { tab, row } or null. The tabs read on the way are kept in `reads` (from the first data row). */
export async function locateRecordRows(ops: SheetOps, map: SheetMap, rows: DeletedRecordRow[], reads = new Map<string, TabRows>(), loose = false) {
  const chosen = new Map<string, Set<number>>();
  const found: ({ tab: string; row: number } | null)[] = [];
  for (const item of rows) {
    const tab = map.tabs.find(candidate => candidate.name === item.tab);
    const nameColumns = tab?.columns.filter(column => column.target === 'name' || (item.kind === 'job' && column.target === 'project')).map(column => column.index) ?? [];
    const moneyTargets = item.kind === 'job' ? ['value', 'amount', 'income'] : ['amount', 'expense'];
    const moneyColumns = tab?.columns.filter(column => moneyTargets.includes(column.target)).map(column => column.index) ?? [];
    if (!tab || !nameColumns.length || !plainText(item.name)) { found.push(null); continue; }
    const first = (tab.headerRow === null ? 0 : tab.headerRow + 1) + 1;
    let read = reads.get(tab.name);
    if (!read) {
      const last = Math.min(await ops.lastRow(tab.name, dataColumns(tab)), first + MAX_DELETE_SCAN);
      const lastColumn = Math.max(0, ...tab.columns.map(column => column.index));
      read = { first, rows: last >= first ? await ops.readRows(tab.name, first, last, lastColumn) : [] };
      reads.set(tab.name, read);
    }
    const sameName = (cells: string[]) => nameColumns.some(index => plainText(cells[index]) === plainText(item.name));
    const sameMoney = (cells: string[]) => !moneyColumns.length || moneyColumns.some(index => Math.abs(moneyIn(cells[index] ?? '') - item.amount) < 0.005);
    const taken = chosen.get(tab.name) ?? new Set<number>();
    const cellsAt = (row: number) => read!.rows[row - read!.first] ?? [];
    // loose (an edit made outside the app's forms, whose old values are not known): the linked row still counts when its name
    // or its amount is the record's; one of the two changed in the edit.
    const atLinked = cellsAt(item.row);
    const linkedHolds = loose ? sameName(atLinked) || (moneyColumns.length > 0 && sameMoney(atLinked)) : sameName(atLinked) && sameMoney(atLinked);
    let row: number | null = item.row >= first && !taken.has(item.row) && linkedHolds ? item.row : null;
    if (row === null) {
      let nearest = Infinity;
      read.rows.forEach((cells, index) => {
        const candidate = read!.first + index;
        if (!taken.has(candidate) && sameName(cells) && sameMoney(cells) && Math.abs(candidate - item.row) < nearest) { nearest = Math.abs(candidate - item.row); row = candidate; }
      });
    }
    if (row === null) { found.push(null); continue; }
    taken.add(row);
    chosen.set(tab.name, taken);
    found.push({ tab: tab.name, row });
  }
  return { found, reads };
}

/** Finds each deleted record's row in the sheet and deletes those rows; what could not be found is counted. */
export async function deleteRecordRows(ops: SheetOps, map: SheetMap, rows: DeletedRecordRow[]): Promise<DeleteRowsResult> {
  const { found } = await locateRecordRows(ops, map, rows);
  const byTab = new Map<string, number[]>();
  for (const spot of found) if (spot) byTab.set(spot.tab, [...(byTab.get(spot.tab) ?? []), spot.row]);
  let deleted = 0;
  for (const [tab, picked] of byTab) { await ops.deleteRows(tab, picked); deleted += picked.length; }
  return { deleted, notFound: found.filter(spot => !spot).length };
}

// Added or changed in the app, the same in the sheet (owner, 2026-11-18: "ค่าใน Google Sheet กับค่าในโปรแกรมกูมันทำไมไม่
// เหมือนกัน ... กูอยากทำให้มันแบบเหมือนกัน"): a job or an expense saved from the app's own forms goes into the connected sheet
// as well. A new one becomes a new row under the last, written as เลขา's cards write (planRow, writeRow); a changed one is
// written over its own row, found the way a delete finds it (by the name and amount it had before), the customer's formula
// columns never touched. Where its row cannot be found, nothing is written.
export type AppRowResult = { status: 'written'; fileId: string; tab: string; row: number; gid?: number } | { status: 'notFound' } | { status: 'failed'; error: string };

/** Writes a record saved in the app into its row of the given tab (an existing row: formulas and kept columns left as they are). */
export async function writeOverRow(ops: SheetOps, map: SheetMap, kind: RowKind, record: Record<string, unknown>, spot: { tab: string; row: number }, read: TabRows | undefined): Promise<string[]> {
  const tab = map.tabs.find(candidate => candidate.name === spot.tab);
  if (!tab) return [];
  const near = (read?.rows ?? []).slice(Math.max(0, spot.row - read!.first - 15), Math.max(0, spot.row - read!.first + 15));
  const samples: Record<number, string[]> = {};
  for (const column of tab.columns) samples[column.index] = near.map(cells => cells[column.index] ?? '').filter(Boolean);
  const current = read ? read.rows[spot.row - read.first] ?? [] : [];
  const values = rowCells(tab, kind, record, samples)
    // A type of income the row already has is the person's (or was given before): never written over.
    .filter(cell => !(isIncomeTypeColumn(tab.columns.find(column => column.index === cell.index)!) && (current[cell.index] ?? '').trim()))
    // The withholding columns follow their own rule (shared/sheetDocs.ts docShouldWrite: a kept certificate always shows).
    .filter(cell => { const column = tab.columns.find(item => item.index === cell.index)!; const doc = kind === 'job' ? docColumnOf(column) : null;
      return !doc || cell.value === null || docShouldWrite(doc, current[cell.index] ?? '', String(cell.value), column); })
    // A payment or due date the record no longer has is cleared (2026-11-24): a job set back to not received kept its
    // วันที่รับเงิน in the row, and the next reading of the sheet made it paid again. Other empty values leave the cell alone.
    .map(cell => (cell.value === null && (cell.target === 'paidDate' || cell.target === 'dueDate') && (current[cell.index] ?? '').trim() ? { ...cell, value: '' } : cell))
    .filter((cell): cell is RowCell & { value: string | number } => !cell.formula && cell.value !== null).map(cell => ({ index: cell.index, value: cell.value }));
  return ops.write(tab.name, spot.row, values);
}

/** Notes the rows the app just wrote, so a reading of the sheet does not take them for new records (shared RecentRow). */
export async function rememberRows(userId: string, fileId: string, tab: string, rows: number[], now = Date.now()) {
  if (!rows.length) return;
  const record = await loadGoogle(userId);
  if (!record) return;
  const at = new Date(now).toISOString();
  const kept = (record.recentRows ?? []).filter(item => now - Date.parse(item.at) < RECENT_ROWS_MS);
  await saveGoogle(userId, { ...record, recentRows: [...kept, ...rows.map(row => ({ fileId, tab, row, at }))].slice(-600) });
}

/** The rows written lately into this file (the reading hands them to the app). */
export const recentRowsOf = (record: GoogleRecord | null, now = Date.now()) => (record?.recentRows ?? [])
  .filter(item => item.fileId === record?.file?.id && now - Date.parse(item.at) < RECENT_ROWS_MS).map(({ tab, row }) => ({ tab, row }));

/**
 * Several records of one kind as new rows under the last, in one go (copying older records, an Excel import): one read of
 * the tab, one write of every value and one copy of the formula columns from the last row down, so a hundred rows stay
 * well inside the Worker's request budget. Null when the map has no tab for the kind.
 */
export async function writeRowsBatch(ops: SheetOps, map: SheetMap, kind: RowKind, records: Record<string, unknown>[]): Promise<{ tab: string; rows: number[] } | null> {
  const tab = chooseTab(map, kind);
  if (!tab || !records.length) return tab ? { tab: tab.name, rows: [] } : null;
  const headerRow = tab.headerRow === null ? null : tab.headerRow + 1;
  const lastColumn = Math.max(0, ...tab.columns.map(column => column.index));
  const last = Math.max(headerRow ?? 0, await ops.lastRow(tab.name, dataColumns(tab)));
  const start = Math.max((headerRow ?? 0) + 1, last - 29);
  const recent = last >= start ? await ops.readRows(tab.name, start, last, lastColumn) : [];
  const samples: Record<number, string[]> = {};
  for (const column of tab.columns) samples[column.index] = recent.map(row => row[column.index] ?? '').filter(Boolean);
  const rows = records.map((_, index) => last + 1 + index);
  const cells = records.flatMap((record, index) => rowCells(tab, kind, record, samples)
    .filter((cell): cell is RowCell & { value: string | number } => !cell.formula && cell.value !== null)
    .map(cell => ({ row: rows[index], index: cell.index, value: cell.value })));
  const formulaColumns = tab.columns.filter(column => column.formula).map(column => column.index);
  if (formulaColumns.length && last > (headerRow ?? 0)) {
    const present = await ops.formulaColumns(tab.name, last, formulaColumns);
    if (present.size) await ops.copyFormulasDown(tab.name, last, rows[0], rows[rows.length - 1], [...present]);
  }
  await ops.writeMany(tab.name, cells);
  return { tab: tab.name, rows };
}

export type AppRowsResult = { status: 'written'; fileId: string; tab: string; rows: number[]; gid?: number } | { status: 'failed'; error: string };

/** Older records copied into the sheet, or an Excel import's: written in one go and linked by the app to their rows. */
/** Rows are found and written by one writer at a time (services/sheetLock.ts). */
export async function saveAppRecords(userId: string, kind: RowKind, records: Record<string, unknown>[]): Promise<AppRowsResult | null> {
  return lockedSheet(userId, () => saveAppRecordsUnlocked(userId, kind, records), { status: 'failed' as const, error: ERRORS.failed });
}
async function saveAppRecordsUnlocked(userId: string, kind: RowKind, records: Record<string, unknown>[]): Promise<AppRowsResult | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { status: 'failed', error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  const { ops } = context;
  const google = await clearExamplesOnce(userId, context);
  try {
    const written = await writeRowsBatch(ops, google.map!, kind, await withDocFacts(userId, kind, records, google.map));
    if (!written) return { status: 'failed', error: kind === 'expense' ? 'แผนที่ชีตยังไม่มีแท็บรายจ่าย' : 'แผนที่ชีตยังไม่มีแท็บรายรับหรืองาน' };
    await rememberRows(userId, google.file!.id, written.tab, written.rows).catch(() => undefined);
    const gid = await ops.tabId(written.tab).catch(() => undefined);
    return { status: 'written', fileId: google.file!.id, tab: written.tab, rows: written.rows, ...(gid === undefined ? {} : { gid }) };
  } catch (error) {
    return { status: 'failed', error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed };
  }
}

export async function saveAppRecord(userId: string, input: { kind: RowKind; record: Record<string, unknown>; before?: DeletedRecordRow | null; loose?: boolean }): Promise<AppRowResult | null> {
  return lockedSheet(userId, () => saveAppRecordUnlocked(userId, input), { status: 'failed' as const, error: ERRORS.failed });
}
async function saveAppRecordUnlocked(userId: string, input: { kind: RowKind; record: Record<string, unknown>; before?: DeletedRecordRow | null; loose?: boolean }): Promise<AppRowResult | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { status: 'failed', error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  const { record: google, ops } = context;
  const fileId = google.file!.id;
  const [record] = await withDocFacts(userId, input.kind, [input.record], google.map);
  input = { ...input, record };
  try {
    if (input.before) {
      if (input.before.fileId !== fileId) return { status: 'notFound' };
      await clearExamplesOnce(userId, context);
      const { found: [spot], reads } = await locateRecordRows(ops, google.map!, [input.before], new Map(), input.loose);
      if (!spot) return { status: 'notFound' };
      await writeOverRow(ops, google.map!, input.kind, input.record, spot, reads.get(spot.tab));
      const gid = await ops.tabId(spot.tab).catch(() => undefined);
      return { status: 'written', fileId, tab: spot.tab, row: spot.row, ...(gid === undefined ? {} : { gid }) };
    }
    await clearExamplesOnce(userId, context);
    const plan = await planRow(ops, google.map!, input.kind, input.record);
    if (!plan) return { status: 'failed', error: input.kind === 'expense' ? 'แผนที่ชีตยังไม่มีแท็บรายจ่าย' : 'แผนที่ชีตยังไม่มีแท็บรายรับหรืองาน' };
    await writeRow(ops, plan);
    await rememberRows(userId, fileId, plan.tab, [plan.row]).catch(() => undefined);
    const gid = await ops.tabId(plan.tab).catch(() => undefined);
    return { status: 'written', fileId, tab: plan.tab, row: plan.row, ...(gid === undefined ? {} : { gid }) };
  } catch (error) {
    return { status: 'failed', error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed };
  }
}

/** The account's connected sheet: deletes the rows of records deleted in the app. Null when no sheet is ready; never throws. */
export async function deleteSheetRows(userId: string, rows: DeletedRecordRow[]): Promise<DeleteRowsResult | null> {
  return lockedSheet(userId, () => deleteSheetRowsUnlocked(userId, rows), { deleted: 0, notFound: 0, error: ERRORS.failed } as DeleteRowsResult);
}
async function deleteSheetRowsUnlocked(userId: string, rows: DeletedRecordRow[]): Promise<DeleteRowsResult | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { deleted: 0, notFound: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  const mine = rows.filter(row => row.fileId === context!.record.file!.id);
  if (!mine.length) return { deleted: 0, notFound: rows.length };
  try { return await deleteRecordRows(context.ops, context.record.map!, mine); }
  catch (error) { return { deleted: 0, notFound: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
}

// The template's example rows out of the sheet (owner, 2026-11-18: "เอาตัวอย่างออกด้วยดิ ... ใน Google Sheet อ่ะเอามาทำไม"):
// workbooks made before then came with invented rows ending in "(ตัวอย่าง)". The server reads the sheet itself and deletes
// only rows where a typed cell (never a formula's result) ends that way, in every tab, bottom first.
export async function deleteExampleRows(userId: string): Promise<{ deleted: number; error?: string } | null> {
  return lockedSheet(userId, () => deleteExampleRowsUnlocked(userId), { deleted: 0, error: ERRORS.failed });
}
async function deleteExampleRowsUnlocked(userId: string): Promise<{ deleted: number; error?: string } | null> {
  try {
    const record = await loadGoogle(userId);
    if (!googleConfigured() || !record?.file) return null;
    const refresh = decryptToken(record.enc);
    if (!refresh) return null;
    const { token } = await accessToken(refresh);
    const ops = googleOps(token, record.file.id);
    let deleted = 0;
    for (const tab of await readSpreadsheet(token, record.file.id)) {
      const rows = exampleRowsOf(tab.rows);
      if (!rows.length) continue;
      await ops.deleteRows(tab.name, rows);
      deleted += rows.length;
    }
    await saveGoogle(userId, { ...((await loadGoogle(userId)) ?? record), examplesCleared: record.file.id }).catch(() => undefined);
    return { deleted };
  } catch (error) {
    return { deleted: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed };
  }
}

// Changed outside the app's forms (owner, 2026-11-18: "อัปเดตให้หมดด้วยให้มันทุกตรงทุกละเอียดทุกนิ้วให้มันตรง"): a job paid with
// a LINE button, an edit confirmed with เลขา, a 50 ทวิ ticked off: the record's row in the connected sheet gets the new
// values at once, found by its link (its name or its amount still the record's). Only for an account whose sheet is ready and
// whose บันทึกลงชีตของคุณ is on; never throws, and the change in the app stands either way.
export async function writeEditedRecordToSheet(userId: string, kind: RowKind, record: Record<string, unknown>): Promise<AppRowResult | null> {
  const row = deletedRowOf(kind, record);
  if (!row) return null;
  try {
    const [{ loadLabs }, { labState }, { isOwnerUserId }] = await Promise.all([import('../repositories/labs.js'), import('../../../shared/labs.js'), import('../repositories/roles.js')]);
    const [labs, owner] = await Promise.all([loadLabs(userId), isOwnerUserId(userId)]);
    if (!labState(labs, owner).on.includes('sheetWrite')) return null;
    return await saveAppRecord(userId, { kind, record, before: row, loose: true });
  } catch { return null; }
}

/** The job rows written before 2026-11-18 left ประเภทเงินได้ empty, so the sheet's reports counted no income: each row with
 *  a job and no type gets the type the column uses most (else 40(2)), in one write. Rows that have one are left alone. */
export async function fillIncomeTypes(ops: SheetOps, map: SheetMap): Promise<number> {
  const tab = chooseTab(map, 'job');
  const column = tab?.columns.find(isIncomeTypeColumn);
  if (!tab || !column) return 0;
  const first = (tab.headerRow === null ? 0 : tab.headerRow + 1) + 1;
  const last = Math.min(await ops.lastRow(tab.name, dataColumns(tab)), first + MAX_DELETE_SCAN);
  if (last < first) return 0;
  const rows = await ops.readRows(tab.name, first, last, Math.max(0, ...tab.columns.map(item => item.index)));
  const type = incomeTypeFor(rows.map(cells => cells[column.index] ?? ''), column.choices);
  const data = dataColumns(tab);
  const cells = rows.flatMap((cells, index) => (data.some(at => (cells[at] ?? '').trim()) && !(cells[column.index] ?? '').trim() ? [{ row: first + index, index: column.index, value: type }] : []));
  if (cells.length) await ops.writeMany(tab.name, cells);
  return cells.length;
}

/**
 * การชำระ for a workbook of ours made before it (shared/paymentColumn.ts; owner, 2026-11-24), then รับแล้ว and ค้างรับ beside
 * it, then วันนัดรับเงิน (owner, 2026-11-25): whichever of them the tab lacks, after its last column. Each job row is given
 * its job's word, money in so far and due day from the app (a row no job is linked to: รับครบแล้ว when it has a payment
 * date, else ยังไม่จ่าย; the rest left for the person), ค้างรับ works itself out by its own formula, and the map is told,
 * so the app reads and writes there from now on. Only our รายรับ tab (its headers are the template's, in order), and
 * each column once. Returns the new map, or null when nothing was done.
 */
export async function addPaymentColumn(ops: SheetOps, map: SheetMap, jobs: Record<string, unknown>[], now = new Date()): Promise<{ map: SheetMap; filled: number } | null> {
  const tab = chooseTab(map, 'job');
  if (!tab || tab.headerRow === null || !ops.choiceColumn) return null;
  if (tab.columns.some(column => ['installment', 'installmentStatus'].includes(column.target))) return null;
  const status = tab.columns.find(column => column.target === 'status');
  if (status && status.header.trim() !== PAYMENT_HEADER) return null;
  const mapHas = (target: string) => tab.columns.some(column => column.target === target);
  if (status && mapHas('received') && mapHas('dueDate')) return null;
  const headerRow = tab.headerRow + 1;
  const width = Math.max(...tab.columns.map(column => column.index)) + 8;
  const [headers = []] = await ops.readRows(tab.name, headerRow, headerRow, width);
  if (!isOurIncomeTab(tab.name, headers)) return null;
  const has = (header: string) => headers.some(cell => cell.trim() === header);
  const needPayment = !status && !has(PAYMENT_HEADER);
  const needParts = !mapHas('received') && !has(RECEIVED_HEADER) && Boolean(ops.addColumns);
  const needDue = !mapHas('dueDate') && !has(DUE_HEADER) && Boolean(ops.addColumns);
  if (!needPayment && !needParts && !needDue) return null;
  let column = headers.length;
  while (column > 0 && !(headers[column - 1] ?? '').trim()) column -= 1;
  const first = headerRow + 1;
  const last = Math.min(await ops.lastRow(tab.name, dataColumns(tab)), first + MAX_DELETE_SCAN);
  const bottom = Math.max(last, headerRow + 1000);
  const added: SheetMapColumn[] = [];
  const statusAt = needPayment ? column : headers.findIndex(cell => cell.trim() === PAYMENT_HEADER);
  if (needPayment) {
    await ops.write(tab.name, headerRow, [{ index: column, value: PAYMENT_HEADER }]);
    await ops.choiceColumn(tab.name, column, headerRow, bottom, PAYMENT_CHOICES);
    added.push({ index: column, header: PAYMENT_HEADER, target: 'status', choices: [...PAYMENT_CHOICES] });
    column += 1;
  }
  // รับแล้ว looks like the amount; ค้างรับ like the worked-out เงินเข้าจริง (grey), its formula in every row; วันนัดรับเงิน
  // like วันที่รับเงิน.
  const value = tab.columns.find(item => item.target === 'value');
  const paidDate = tab.columns.find(item => item.target === 'paidDate');
  const at = (pattern: RegExp) => headers.findIndex(header => pattern.test(header));
  const wht = at(/^ภาษีถูกหัก/), net = at(/^เงินเข้าจริง/);
  const extra: Parameters<NonNullable<SheetOps['addColumns']>>[3] = [];
  let receivedAt = needParts ? -1 : headers.findIndex(cell => cell.trim() === RECEIVED_HEADER);
  if (needParts && value) {
    receivedAt = column;
    const letters = { value: letter(value.index), wht: wht >= 0 ? letter(wht) : null, status: letter(statusAt), received: letter(column) };
    const pendingHeader = `${PENDING_HEADER}${CALC_MARK}`;
    extra.push({ index: column, header: RECEIVED_HEADER, formatFrom: value.index },
      { index: column + 1, header: pendingHeader, formatFrom: net >= 0 ? net : value.index, formula: row => pendingFormula(letters, row) });
    added.push({ index: column, header: RECEIVED_HEADER, target: 'received' }, { index: column + 1, header: pendingHeader, target: 'keep', formula: true });
    column += 2;
  }
  let dueAt = -1;
  if (needDue && paidDate) {
    dueAt = column;
    extra.push({ index: column, header: DUE_HEADER, formatFrom: paidDate.index });
    added.push({ index: column, header: DUE_HEADER, target: 'dueDate' });
    column += 1;
  }
  if (extra.length) await ops.addColumns!(tab.name, headerRow, bottom, extra);
  if (!added.length) return null;
  const rows = last >= first ? await ops.readRows(tab.name, first, last, Math.max(...tab.columns.map(item => item.index))) : [];
  const linked = new Map<number, Record<string, unknown>>();
  for (const job of jobs) {
    const link = job.sheetLink as { fileId?: string; tab?: string; row?: number } | undefined;
    if (link?.fileId === map.fileId && link.tab === tab.name && typeof link.row === 'number') linked.set(link.row, job);
  }
  const data = dataColumns(tab);
  const dateSamples = paidDate ? rows.map(cells => cells[paidDate.index] ?? '').filter(Boolean) : [];
  const cells = rows.flatMap((cells, index) => {
    if (!data.some(at => (cells[at] ?? '').trim()) || exampleText(cells)) return [];
    const row = first + index;
    const job = linked.get(row);
    const out: { row: number; index: number; value: string | number }[] = [];
    // The word: the job's (just the word once รับแล้ว holds the amount); an unlinked row keeps one already there.
    if (needPayment || job) {
      const word = job ? (receivedAt >= 0 ? paymentChoiceOf(job) : paymentCellOf(job))
        : paidDate && (cells[paidDate.index] ?? '').trim() ? 'รับครบแล้ว' : 'ยังไม่จ่าย';
      if (word !== (cells[statusAt] ?? '').trim()) out.push({ row, index: statusAt, value: word });
    }
    if (job && needParts && receivedAt >= 0) out.push({ row, index: receivedAt, value: Math.round((Number(job.received) || 0) * 100) / 100 });
    if (job && dueAt >= 0) {
      const due = valueFor({ index: dueAt, header: DUE_HEADER, target: 'dueDate' }, 'job', job, dateSamples, false);
      if (due !== null && due !== '') out.push({ row, index: dueAt, value: due });
    }
    return out;
  });
  if (cells.length) await ops.writeMany(tab.name, cells);
  const next: SheetMap = { ...map, at: now.toISOString(), tabs: map.tabs.map(item => (item === tab ? { ...item, columns: [...item.columns, ...added] } : item)) };
  return { map: next, filled: new Set(cells.map(cell => cell.row)).size };
}
/**
 * The month tabs ม.ค. to ธ.ค. (shared/monthTabs.ts; owner, 2026-11-25) for a workbook of ours: after รายจ่าย, each a view
 * the sheet fills from รายรับ and รายจ่าย by its own formulas, built from where the map says each thing is. Only our รายรับ.
 * Returns how many tabs were added (null: not ours, or nothing to build from).
 */
export async function addMonthTabs(ops: SheetOps, map: SheetMap): Promise<number | null> {
  if (!ops.addMonthTabs) return null;
  const at = await monthSourcesOf(ops, map);
  return at ? ops.addMonthTabs(at.expense?.tab ?? at.income.tab, monthTabs(at)) : null;
}
/** Where a month tab reads from (our workbooks' รายรับ and รายจ่าย); null for a sheet that is not ours. */
async function monthSourcesOf(ops: SheetOps, map: SheetMap): Promise<MonthSources | null> {
  const income = chooseTab(map, 'job');
  if (!income || income.headerRow !== 0) return null;
  const [headers = []] = await ops.readRows(income.name, 1, 1, Math.max(...income.columns.map(column => column.index)) + 8);
  if (!isOurIncomeTab(income.name, headers)) return null;
  const find = (tab: SheetMapTab, target: string) => { const column = tab.columns.find(item => item.target === target && !item.formula); return column ? letter(column.index) : null; };
  const date = find(income, 'paidDate'), value = find(income, 'value');
  if (!date || !value) return null;
  const pending = headers.findIndex(header => header.trim().startsWith(PENDING_HEADER));
  const expenseTab = chooseTab(map, 'expense');
  const expense = expenseTab && expenseTab.headerRow === 0 && find(expenseTab, 'date') && find(expenseTab, 'amount')
    ? { tab: expenseTab.name, date: find(expenseTab, 'date')!, name: find(expenseTab, 'name'), category: find(expenseTab, 'category'), amount: find(expenseTab, 'amount')! } : null;
  const sources: MonthSources = {
    income: { tab: income.name, date, due: find(income, 'dueDate'), client: find(income, 'client'), name: find(income, 'name'), value,
      status: find(income, 'status'), received: find(income, 'received'), pending: pending >= 0 ? letter(pending) : null },
    expense,
  };
  return sources;
}
/**
 * การชำระ in the month tabs as chips like รายรับ's (owner, 2026-11-25, picked "ชิปสีไว้ดูอย่างเดียว"): to look at only, the
 * month tab warns before an edit; the word is changed in รายรับ and the month tab follows. Null: not ours, or no การชำระ.
 */
export async function addMonthChips(ops: SheetOps, map: SheetMap): Promise<number | null> {
  const income = chooseTab(map, 'job');
  if (!income || income.headerRow !== 0 || !ops.monthChips) return null;
  const status = income.columns.find(column => column.target === 'status' && !column.formula && column.header.trim() === PAYMENT_HEADER);
  if (!status) return null;
  return ops.monthChips({ tab: income.name, column: status.index }, MONTH_TAB_NAMES);
}

/** Raised when the month tabs' look changes, so tabs that had the earlier one get the new one once. */
const MONTH_LOOK_VERSION = 6;
/** The look laid again over month tabs made before it, their list formulas typed again too (dates as text, 2026-12-17). */
async function lookAgain(ops: SheetOps, map: SheetMap): Promise<number> {
  const at = await monthSourcesOf(ops, map).catch(() => null);
  const tabs = at ? monthTabs(at) : [];
  return ops.monthLook!(MONTH_TAB_NAMES, at ? title => tabs.find(tab => tab.title === title)?.rows ?? null : undefined);
}
export async function addSheetMonthTabs(userId: string): Promise<{ added: number; error?: string } | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { added: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  const fileId = context.record.map!.fileId;
  // Once per file: the person may delete a month tab they do not want, and it stays deleted. The chips come once too, also
  // to month tabs added before them.
  // The look (owner, 2026-12-16: "ให้มันเหมือนรายรับรายจ่ายด้านหน้า", then the top of "แบบ C") comes once per version too,
  // over month tabs made before it.
  const lookKey = `${fileId}#${MONTH_LOOK_VERSION}`;
  if (context.record.monthTabs === fileId && context.record.monthChips === fileId && context.record.monthLook === lookKey) return { added: 0 };
  try {
    let added = 0;
    if (context.record.monthTabs !== fileId) {
      const made = await addMonthTabs(context.ops, context.record.map!);
      if (made === null) return { added: 0 };
      added = made;
    }
    const chips = context.record.monthChips === fileId ? 0 : await addMonthChips(context.ops, context.record.map!);
    // New tabs are made with the look; older ones get it laid over them.
    const look = context.record.monthLook === lookKey || !context.ops.monthLook ? null
      : added === MONTH_TAB_NAMES.length ? 0 : await lookAgain(context.ops, context.record.map!);
    const latest = await loadGoogle(userId);
    if (latest) await saveGoogle(userId, { ...latest, monthTabs: fileId, ...(chips !== null ? { monthChips: fileId } : {}), ...(look !== null ? { monthLook: lookKey } : {}) });
    return { added };
  } catch (error) { return { added: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
}
const exampleText = (cells: string[]) => isExampleText(...cells);
/** Our workbooks' รายรับ: its headers, as far as the file has them, are the template's. */
function isOurIncomeTab(name: string, headers: string[]): boolean {
  const have = headers.map(header => header.trim());
  while (have.length && !have[have.length - 1]) have.pop();
  const fits = (headers: readonly string[]) => have.every((header, i) => (headers[i] ?? '').trim() === header);
  return have.length >= 6 && (templateShapes().some(shape => shape.tabs.some(tab => tab.name === name && fits(tab.headers)))
    || (name === 'รายรับ' && LEGACY_INCOME_HEADERS.some(fits)));
}

export async function addSheetPaymentColumn(userId: string): Promise<{ added: boolean; filled: number; error?: string } | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { added: false, filled: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  try {
    const { getSupabaseAdmin } = await import('../config/supabase.js');
    const { data, error } = await getSupabaseAdmin().from('cashflow_jobs').select('data').eq('user_id', userId);
    if (error) throw error;
    const done = await addPaymentColumn(context.ops, context.record.map!, (data ?? []).map(row => row.data as Record<string, unknown>));
    if (!done) return { added: false, filled: 0 };
    const latest = await loadGoogle(userId);
    if (latest?.map?.fileId === done.map.fileId) await saveGoogle(userId, { ...latest, map: done.map });
    return { added: true, filled: done.filled };
  } catch (error) { return { added: false, filled: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
}

export async function fillSheetIncomeTypes(userId: string): Promise<{ filled: number; error?: string } | null> {
  let context: Awaited<ReturnType<typeof sheetContext>>;
  try { context = await sheetContext(userId); }
  catch (error) { return { filled: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
  if (!context) return null;
  try { return { filled: await fillIncomeTypes(context.ops, context.record.map!) }; }
  catch (error) { return { filled: 0, error: error instanceof GoogleError ? ERRORS[error.code] : ERRORS.failed }; }
}

/** ย้อนกลับ: empties the cells of the last write, within 30 minutes, if it is still the connected file. */
export async function undoWrite(userId: string, proposalId: string, now = Date.now()): Promise<boolean> {
  const context = await sheetContext(userId);
  const write = writeOf(context?.record, proposalId);
  if (!context || !write?.ok || write.undone || write.fileId !== context.record.file?.id || now - Date.parse(write.at) >= UNDO_MS) return false;
  await context.ops.clear(write.tab ?? '', write.cells ?? []);
  const undone = { ...write, undone: true };
  const record = withWrite(context.record, undone);
  await saveGoogle(userId, context.record.lastWrite?.proposalId === proposalId ? record : { ...record, lastWrite: context.record.lastWrite });
  return true;
}
