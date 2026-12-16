import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { SheetMap, SheetMapTab } from '../shared/googleSheets';
import { docColumnOf, docShouldWrite, docValueFor } from '../shared/sheetDocs';
import { rowCells } from '../shared/sheetRow';
import { wht50StatusOf } from '../shared/vaultStatus';

// Owner, 2026-12-17: "อันไหนได้ใบทวี50แล้วกูไม่เห็นจดเลย จดอัตโนมัติด้วยดิ มึงดูทุกช่องเลย". The รายรับ tab's ได้ 50 ทวิ แล้ว,
// หลักฐานการหัก and เลขผู้เสียภาษีผู้จ่าย are filled from the app: certificates kept with the job, its rate, the client's tax id.

process.env.APP_URL = 'https://staging.krarok.com';
process.env.GOOGLE_CLIENT_ID = 'client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret-not-real';
process.env.GOOGLE_TOKEN_KEY = randomBytes(32).toString('base64');
const { writeOverRow } = await import('../backend/src/services/sheetWrite');
type SheetOps = import('../backend/src/services/googleSheets').SheetOps;

const GOT_CHOICES = ['ได้แล้ว', 'ยังไม่ได้', 'ไม่ต้องใช้'];
const EVIDENCE_CHOICES = ['50 ทวิ', 'e-WHT', 'ไม่ถูกหัก'];
const TAB: SheetMapTab = { name: 'รายรับ', headerRow: 0, kind: 'jobs', use: true, columns: [
  { index: 0, header: 'วันที่รับเงิน', target: 'paidDate' }, { index: 1, header: 'ผู้จ่ายเงิน', target: 'client' },
  { index: 2, header: 'เลขผู้เสียภาษีผู้จ่าย', target: 'keep' }, { index: 3, header: 'รายการ', target: 'name' },
  { index: 5, header: 'ยอดก่อนหัก', target: 'value' }, { index: 6, header: 'อัตราหัก', target: 'whtRate' },
  { index: 7, header: 'ภาษีถูกหัก (คำนวณ)', target: 'keep', formula: true },
  { index: 9, header: 'หลักฐานการหัก', target: 'keep', choices: EVIDENCE_CHOICES },
  { index: 10, header: 'ได้ 50 ทวิ แล้ว', target: 'keep', choices: GOT_CHOICES }, { index: 11, header: 'หมายเหตุ', target: 'note' },
] };
const col = (index: number) => TAB.columns.find(column => column.index === index)!;
const JOB = { id: 'j1', name: 'ตัดต่อ', client: 'บริษัท ก', value: 10000, received: 9700, pending: 0, status: 'done', paymentStatus: 'paid', payDate: '2026-12-10', creditTerm: 0, whtRate: 3, note: '' };

test('the three columns are known by their header, never a formula, a mapped column or a seller\'s id', () => {
  assert.equal(docColumnOf(col(10)), 'wht50Got');
  assert.equal(docColumnOf(col(9)), 'whtEvidence');
  assert.equal(docColumnOf(col(2)), 'payerTaxId');
  assert.equal(docColumnOf({ index: 4, header: 'เลขผู้เสียภาษีผู้ซื้อ', target: 'keep' }), 'payerTaxId', 'the VAT workbook\'s buyer is the payer');
  assert.equal(docColumnOf({ index: 4, header: 'เลขผู้เสียภาษีผู้ขาย', target: 'keep' }), null);
  assert.equal(docColumnOf(col(7)), null);
  assert.equal(docColumnOf(col(3)), null);
  assert.equal(docColumnOf({ index: 4, header: 'ได้ 50 ทวิ แล้ว', target: 'keep', formula: true }), null);
});

test('each 50 ทวิ state gets its word: a kept file ได้แล้ว, 1% e-WHT and no tax ไม่ต้องใช้, waiting ยังไม่ได้', () => {
  const words = (status: Parameters<typeof docValueFor>[2]['wht50Status']) => [docValueFor('wht50Got', col(10), { wht50Status: status }), docValueFor('whtEvidence', col(9), { wht50Status: status })];
  assert.deepEqual(words('have'), ['ได้แล้ว', '50 ทวิ']);
  assert.deepEqual(words('waiting'), ['ยังไม่ได้', '50 ทวิ']);
  assert.deepEqual(words('notYet'), ['ยังไม่ได้', '50 ทวิ']);
  assert.deepEqual(words('eWht'), ['ไม่ต้องใช้', 'e-WHT']);
  assert.deepEqual(words('notNeeded'), ['ไม่ต้องใช้', '50 ทวิ']);
  assert.deepEqual(words('none'), ['ไม่ต้องใช้', 'ไม่ถูกหัก']);
  assert.deepEqual(words(undefined), [null, null], 'nothing known, nothing written');
  // The status comes from the vault the way the 50 ทวิ page counts it.
  const file = { id: 'f', kind: 'wht50', jobId: 'j1' } as never;
  assert.equal(wht50StatusOf(JOB, [file]), 'have');
  assert.equal(wht50StatusOf(JOB, []), 'waiting');
  assert.equal(wht50StatusOf({ ...JOB, whtRate: 1 }, []), 'eWht');
  assert.equal(wht50StatusOf({ ...JOB, whtRate: 0 }, []), 'none');
});

test('a tax id is written only when it has 13 digits, as text so a leading 0 stays', () => {
  assert.equal(docValueFor('payerTaxId', col(2), { clientTaxId: '0105556123456' }), "'0105556123456");
  assert.equal(docValueFor('payerTaxId', col(2), { clientTaxId: '0-1055-56123-45-6' }), "'0105556123456");
  assert.equal(docValueFor('payerTaxId', col(2), { clientTaxId: '12345' }), null);
  assert.equal(docValueFor('payerTaxId', col(2), {}), null);
});

test('what is already in the cell: empty filled; ได้แล้ว always wins; the person\'s word kept unless the rate contradicts it', () => {
  assert.equal(docShouldWrite('wht50Got', '', 'ยังไม่ได้', col(10)), true);
  assert.equal(docShouldWrite('wht50Got', 'ยังไม่ได้', 'ได้แล้ว', col(10)), true, 'a kept certificate shows');
  assert.equal(docShouldWrite('wht50Got', 'ไม่ต้องใช้', 'ได้แล้ว', col(10)), true);
  assert.equal(docShouldWrite('wht50Got', 'ได้แล้ว', 'ยังไม่ได้', col(10)), false, 'a ได้แล้ว typed by the person stays');
  assert.equal(docShouldWrite('wht50Got', 'ไม่ต้องใช้', 'ยังไม่ได้', col(10)), false);
  assert.equal(docShouldWrite('wht50Got', 'ยังไม่ได้', 'ไม่ต้องใช้', col(10)), true, 'the tax was taken off the job');
  assert.equal(docShouldWrite('wht50Got', 'ได้แล้ว', 'ได้แล้ว', col(10)), false, 'the same word is not written again');
  assert.equal(docShouldWrite('whtEvidence', '50 ทวิ', 'e-WHT', col(9)), false, 'the person\'s choice between two kinds of evidence stays');
  assert.equal(docShouldWrite('whtEvidence', 'ไม่ถูกหัก', '50 ทวิ', col(9)), true);
  assert.equal(docShouldWrite('whtEvidence', '50 ทวิ', 'ไม่ถูกหัก', col(9)), true);
  assert.equal(docShouldWrite('payerTaxId', '0105556999999', "'0105556123456", col(2)), false, 'a tax id typed is kept');
  assert.equal(docShouldWrite('payerTaxId', '', "'0105556123456", col(2)), true);
});

test('a new job row carries the three columns; an expense row and a job without facts leave them empty', () => {
  const cells = rowCells(TAB, 'job', { ...JOB, wht50Status: 'have', clientTaxId: '0105556123456' });
  const at = (index: number) => cells.find(cell => cell.index === index)!.value;
  assert.equal(at(10), 'ได้แล้ว');
  assert.equal(at(9), '50 ทวิ');
  assert.equal(at(2), "'0105556123456");
  assert.equal(at(7), null, 'the formula column is left to the sheet');
  const bare = rowCells(TAB, 'job', JOB);
  assert.equal(bare.find(cell => cell.index === 10)!.value, null);
  assert.equal(bare.find(cell => cell.index === 2)!.value, null);
});

test('writing over a row follows the same rule (ได้แล้ว shows, a person\'s ได้แล้ว stays)', async () => {
  const run = async (current: string[], facts: Record<string, unknown>) => {
    const written: { index: number; value: unknown }[][] = [];
    const ops = { async write(_tab: string, _row: number, cells: { index: number; value: unknown }[]) { written.push(cells); return []; } } as unknown as SheetOps;
    const map: SheetMap = { tabs: [TAB] } as SheetMap;
    await writeOverRow(ops, map, 'job', { ...JOB, ...facts }, { tab: 'รายรับ', row: 2 }, { first: 2, rows: [current] });
    return written[0] ?? [];
  };
  const row = ['10/12/2026', 'บริษัท ก', '', 'ตัดต่อ', '', '10000', '3%', '300', '9700', '50 ทวิ', 'ยังไม่ได้', ''];
  const got = await run(row, { wht50Status: 'have' });
  assert.deepEqual(got.find(cell => cell.index === 10), { index: 10, value: 'ได้แล้ว' });
  assert.ok(!got.some(cell => cell.index === 9), 'the same evidence word is not written again');
  const kept = await run([...row.slice(0, 10), 'ได้แล้ว', ''], { wht50Status: 'waiting' });
  assert.ok(!kept.some(cell => cell.index === 10));
});

test('wired in: a certificate kept in LINE, uploaded or moved in the vault updates the row; the app brings rows up to date once a session', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../backend/src/services/lineCerts.ts'), /afterReply\(async \(\) => \(await import\('\.\/sheetWrite\.js'\)\)\.syncSheetDocsIfOn\(userId, \[job\.id\]\)\)/);
  assert.match(read('../backend/src/services/lineFileLinks.ts'), /syncSheetDocsIfOn\(userId, \[\.\.\.certJobs\]\)/);
  assert.match(read('../backend/src/handlers/vault.ts'), /file\.kind === 'wht50' && file\.jobId\) await .*syncSheetDocsIfOn/);
  assert.match(read('../backend/src/handlers/vault-upload.ts'), /file\.kind === 'wht50' && file\.jobId\) await .*syncSheetDocsIfOn/);
  assert.match(read('../frontend/src/features/labs/SheetSource.tsx'), /googleApi\.syncDocs\(account\)/);
  const write = read('../backend/src/services/sheetWrite.ts');
  assert.equal((write.match(/withDocFacts\(userId, (?:input\.)?kind/g) ?? []).length, 3, 'chat cards, batches and app saves all carry the facts');
});

test('อัตราหัก follows the column: its drop-down of "3%" gets "3%" even with no row above, and "0%" for nothing withheld', () => {
  const rateTab: SheetMapTab = { ...TAB, columns: TAB.columns.map(column => (column.index === 6 ? { ...column, choices: ['0%', '1%', '2%', '3%', '5%'] } : column)) };
  const at = (record: Record<string, unknown>, tab = rateTab) => rowCells(tab, 'job', record).find(cell => cell.index === 6)!.value;
  assert.equal(at(JOB), '3%', 'a bare 3 would be read as 300% by the workbook\'s formula');
  assert.equal(at({ ...JOB, whtRate: 0 }), '0%');
  assert.equal(at(JOB, TAB), 3, 'a column of the person\'s own with no % anywhere keeps numbers');
  assert.equal(at({ ...JOB, whtRate: 0 }, TAB), null);
});

test('หมายเหตุ never grows: the other columns\' "header: value" parts are left out when read and when written', async () => {
  const { withoutColumnParts } = await import('../shared/sheetRow');
  const grown = 'ประเภทเงินได้: 40(2) · ภาษีถูกหัก (คำนวณ): – · เงินเข้าจริง (คำนวณ): 1,000.00 · ค้างรับ (คำนวณ): 1,000.00 · ประเภทเงินได้: 40(2) · ภาษีถูกหัก (คำนวณ): –';
  const headers = ['ประเภทเงินได้', 'ภาษีถูกหัก (คำนวณ)', 'เงินเข้าจริง (คำนวณ)', 'ค้างรับ (คำนวณ)'];
  assert.equal(withoutColumnParts(grown, headers), '');
  assert.equal(withoutColumnParts(`ส่งงานแล้ว · ${grown}`, headers), 'ส่งงานแล้ว', 'the person\'s own words stay');
  assert.equal(withoutColumnParts('เวลา: 10 โมง', headers), 'เวลา: 10 โมง', 'a label of no column of this tab stays');
  assert.equal(withoutColumnParts('ถ่าย 2 คลิป', headers), 'ถ่าย 2 คลิป');
  // Written: the note column gets the person's own note only.
  const tab: SheetMapTab = { ...TAB, columns: [...TAB.columns, { index: 4, header: 'ประเภทเงินได้', target: 'keep' }] };
  const at = (note: string) => rowCells(tab, 'job', { ...JOB, note }).find(cell => cell.index === 11)!.value;
  assert.equal(at('ส่งงานแล้ว · ประเภทเงินได้: 40(2) · ได้ 50 ทวิ แล้ว: ได้แล้ว'), 'ส่งงานแล้ว');
  assert.equal(at('ประเภทเงินได้: 40(2)'), null, 'nothing of its own, nothing written');
});

test('reading a sheet: a note cell holding the tab\'s own column parts gives each part once, however many times it was written back', async () => {
  const { analyzeSheet, buildImportPlan } = await import('../frontend/src/features/import/sheetImport');
  const cell = (text: string) => ({ text, raw: text });
  const grown = 'ส่งแล้ว · ประเภทเงินได้: 40(2) · ประเภทเงินได้: 40(2) · ประเภทเงินได้: 40(2)';
  const grid = { name: 'รายรับ', rows: [['รายการ', 'ยอดก่อนหัก', 'ประเภทเงินได้', 'หมายเหตุ'].map(cell), ['ตัดต่อ', '1000', '40(2)', grown].map(cell)] };
  const targets = ['name', 'value', 'keep', 'note'];
  const found = analyzeSheet(grid);
  const analysis = { ...found, kind: 'jobs' as const, columns: found.columns.map(column => ({ ...column, target: targets[column.index] as never })) };
  const plan = buildImportPlan([{ grid, analysis }], { amountsAreNet: false, today: '2026-12-17' } as never,
    { statuses: [], jobTypes: [], existingJobs: [], existingExpenses: [] } as never, [grid]);
  assert.equal(plan.rows.find(row => row.job)?.job?.note, 'ส่งแล้ว · ประเภทเงินได้: 40(2)');
});

test('the app\'s note: ประเภทเงินได้, formula and 50 ทวิ columns are not kept in it, and a note that had them is cleaned at the next reading', async () => {
  const { readTabs, mapOf } = await import('../frontend/src/features/labs/sheetMap');
  const { planSheetSync } = await import('../frontend/src/features/labs/sheetSync');
  const c = (text: string) => ({ raw: /^[\d,.]+$/.test(text) ? Number(text.replace(/,/g, '')) : text || null, text });
  const head = ['รายการ', 'ผู้จ่ายเงิน', 'ยอดก่อนหัก', 'ประเภทเงินได้', 'ภาษีถูกหัก (คำนวณ)', 'ได้ 50 ทวิ แล้ว', 'ช่องทางรับเงิน', 'หมายเหตุ'].map(c);
  const live = { name: 'รายรับ', gid: 5, truncated: false, rows: [head, ['ตัดต่อ', 'บริษัท ก', '1,000', '40(2)', '–', 'ไม่ต้องใช้', 'โอน', 'ส่งแล้ว'].map(c)] };
  const guessed = mapOf('file-1', readTabs([live as never]));
  const targets = ['name', 'client', 'value', 'keep', 'keep', 'keep', 'keep', 'note'];
  const map = { ...guessed, tabs: guessed.tabs.map(tab => ({ ...tab, kind: 'jobs' as const, use: true, columns: tab.columns.map(column => ({ ...column, target: targets[column.index], ...(column.index === 4 ? { formula: true } : {}) })) })) };
  const run = (jobs: unknown[]) => planSheetSync({ jobs: jobs as never, tabs: [live as never], map, fileId: 'file-1', statuses: [], jobTypes: [], today: '2026-12-17' });
  const first = run([]);
  assert.equal(first.add[0].note, 'ส่งแล้ว · ช่องทางรับเงิน: โอน', 'a column of the person\'s own is still kept; the filled ones are not');
  const legacy = { ...first.add[0], id: 'j1', note: 'ส่งแล้ว · ประเภทเงินได้: 40(2) · ภาษีถูกหัก (คำนวณ): – · ช่องทางรับเงิน: โอน', sheetLink: { ...first.add[0].sheetLink!, sig: 'read-before-the-fix' } };
  const again = run([legacy]);
  assert.equal(again.update.find(item => item.id === 'j1')?.fields.note, 'ส่งแล้ว · ช่องทางรับเงิน: โอน');
});
