import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import {
  analyzeSheet, buildImportPlan, defaultIncluded, parseStatus, planTotals, splitSideBySide, type ImportRow, type SheetGrid,
} from '../frontend/src/features/import/sheetImport.ts';
import { readWorkbook } from '../frontend/src/features/import/readWorkbook.ts';
import type { Expense, Job } from '../shared/types.ts';

// The owner's four test files (2026-12-07: "ย้ายได้ทั้งหมด ห้ามพลาด เพราะมันคือประสบการณ์แรก"; everything in them is made
// up): the same two months of a person's money written four ways. Counted by hand from the files: 4 incomes ฿66,580 and
// 98 expenses ฿46,912.75, including four rows written twice on one day (two bowls of noodles), which must all go in.

const statuses = [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' as const }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' as const }];
const FILES = ['owner-basic-thai.csv', 'owner-english-dmy.csv', 'owner-negative-buddhist-year.csv', 'owner-monthly-tabs.xlsx'];
const on = (row: ImportRow) => row.kind !== 'skip' && (row.state === 'ready' || row.state === 'check');
const bytesOf = (file: string) => { const b = readFileSync(new URL(`./fixtures/import/${file}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

function plan(file: string, existing: { jobs: Job[]; expenses: Expense[] } = { jobs: [], expenses: [] }, fingerprint = file) {
  const grids = readWorkbook(XLSX, bytesOf(file), file).filter(g => g.rows.some(r => r.some(c => c.text))).flatMap(splitSideBySide);
  const sheets = grids.map(grid => ({ grid, analysis: analyzeSheet(grid) })).filter(s => defaultIncluded(s.analysis));
  return buildImportPlan(sheets, { amountsAreNet: false, today: '2026-12-07', source: { fileName: file, fingerprint } },
    { statuses, jobTypes: [], existingJobs: existing.jobs, existingExpenses: existing.expenses }, grids);
}

for (const file of FILES) {
  test(`${file}: every row goes in with the default ticks, nothing waits`, () => {
    const result = plan(file);
    assert.deepEqual(planTotals(result.rows, on), { jobs: 4, expenses: 98, value: 66580, received: 66580, pending: 0, expenseAmount: 46912.75 });
    assert.equal(result.rows.filter(row => row.state === 'confirm').length, 0);
    const twins = result.rows.filter(row => row.issues.includes('sameInFile'));
    assert.deepEqual(twins.map(row => [row.expense!.date, row.expense!.name, row.expense!.amount]), [
      ['2026-10-08', 'ก๋วยเตี๋ยวเรือ', 55], ['2026-10-12', 'ข้าวมันไก่', 60], ['2026-10-31', 'กาแฟ Amazon', 65], ['2026-11-06', 'ก๋วยเตี๋ยวเรือ', 55],
    ]);
    const months = result.rows.filter(on).map(row => (row.expense?.date ?? row.job!.postDate ?? '').slice(0, 7));
    assert.deepEqual([months.filter(m => m === '2026-10').length, months.filter(m => m === '2026-11').length], [49, 53]);
  });
}

const imported = (file: string) => {
  const rows = plan(file).rows.filter(on);
  return {
    jobs: rows.filter(row => row.job).map((row, at) => ({ ...row.job!, id: `j${at}` }) as Job),
    expenses: rows.filter(row => row.expense).map((row, at) => ({ ...row.expense!, id: `e${at}` }) as Expense),
  };
};

test('the same file again adds nothing, and the twins are not counted twice', () => {
  const again = plan('owner-basic-thai.csv', imported('owner-basic-thai.csv'));
  assert.deepEqual(planTotals(again.rows, on), { jobs: 0, expenses: 0, value: 0, received: 0, pending: 0, expenseAmount: 0 });
  // The same records in another format (another file): matched by what they say, the twins included.
  const otherFile = plan('owner-english-dmy.csv', imported('owner-basic-thai.csv'));
  assert.equal(planTotals(otherFile.rows, on).expenses, 0);
});

test('the app holds one bowl of noodles on 8 Oct, the file two: only the second goes in', () => {
  const held = { jobs: [], expenses: [{ id: 'x', name: 'ก๋วยเตี๋ยวเรือ', amount: 55, date: '2026-10-08', category: 'อาหาร/รับรองลูกค้า' } as Expense] };
  const rows = plan('owner-basic-thai.csv', held).rows.filter(row => row.expense?.date === '2026-10-08' && row.expense.name === 'ก๋วยเตี๋ยวเรือ');
  assert.deepEqual(rows.map(row => row.state), ['skip', 'check']);
});

test('a job done again every month, in month tabs, goes in each month; another client is another job', () => {
  const cells = (rows: unknown[][]) => rows.map(r => r.map(v => ({ raw: v as string | number, text: String(v) })));
  const tab = (name: string, month: string, rows: unknown[][]): SheetGrid => ({ name, rows: cells([['วันที่', 'ชื่องาน', 'ลูกค้า', 'ราคา', 'สถานะ'], ...rows.map(r => [`${r[0]}/${month}/2026`, ...r.slice(1)])]) });
  const grids = [
    tab('ต.ค.', '10', [[5, 'ดูแลเพจ', 'ร้าน A', 5000, 'จ่ายเงินครบแล้ว'], [12, 'ถ่ายรูปสินค้า', 'ร้าน B', 3000, 'จ่ายเงินครบแล้ว']]),
    tab('พ.ย.', '11', [[5, 'ดูแลเพจ', 'ร้าน A', 5000, 'จ่ายเงินครบแล้ว'], [20, 'ถ่ายรูปสินค้า', 'ร้าน C', 3500, 'ยังไม่จ่าย']]),
    tab('ธ.ค.', '12', [[5, 'ดูแลเพจ', 'ร้าน A', 5000, 'ยังไม่จ่าย']]),
  ];
  const sheets = grids.map(grid => ({ grid, analysis: analyzeSheet(grid) })).filter(s => defaultIncluded(s.analysis));
  const result = buildImportPlan(sheets, { amountsAreNet: false, today: '2026-12-07' }, { statuses, jobTypes: [], existingJobs: [], existingExpenses: [] }, grids);
  assert.deepEqual(planTotals(result.rows, on), { jobs: 5, expenses: 0, value: 21500, received: 13000, pending: 8500, expenseAmount: 0 });
  // Paid with no day of payment: the row's own date is used and the row is marked to check, not held back.
  assert.ok(result.rows.filter(row => row.job?.received).every(row => row.state === 'check' && row.issues.includes('paidDateFromDate')));
});

test('status words people write for "paid in full" are read as paid; delivery words are not payment', () => {
  const read = (text: string) => parseStatus({ text, raw: text } as never).payment;
  for (const text of ['จ่ายเงินครบแล้ว', 'จ่ายครบ', 'ชำระเงินแล้ว', 'รับเงินครบแล้ว', 'เงินเข้าแล้ว', 'โอนแล้ว']) assert.equal(read(text), 'paid', text);
  assert.equal(read('จ่ายไม่ครบ'), 'partial');
  assert.equal(read('ยังไม่จ่ายเงินครบ'), 'unpaid');
  assert.equal(read('ส่งงานครบแล้ว'), undefined);
});
