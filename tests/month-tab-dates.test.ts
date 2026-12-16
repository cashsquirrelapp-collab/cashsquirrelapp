import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MONTH_LAYOUT, monthTabRows, type MonthSources } from '../shared/monthTabs';

// Owner, 2026-12-17, a screenshot of ธ.ค.: the job the app wrote showed 46373 under วันที่รับเงิน while the rows above
// showed dates. A FILTER keeps a date's look only when the cell it came from has one; the month tabs now show text dates.
const at: MonthSources = {
  income: { tab: 'รายรับ', date: 'A', due: 'P', client: 'B', name: 'D', value: 'F', status: 'M', received: 'N', pending: 'O' },
  expense: { tab: 'รายจ่าย', date: 'A', name: 'B', category: 'C', amount: 'D' },
};

test('the date columns of a month tab show dd/mm/yyyy text, blanks stay blank, other columns stay plain lists', () => {
  const first = monthTabRows(12, at)[MONTH_LAYOUT.firstRow];
  for (const column of MONTH_LAYOUT.dates) {
    assert.match(first[column], /^=IFERROR\(ARRAYFORMULA\(IF\(FILTER\(.+\)="","",TEXT\(FILTER\(.+\),"dd\/mm\/yyyy"\)\)\),"/);
  }
  assert.match(first[0], /"ยังไม่มีรายรับเดือนนี้"\)$/);
  assert.match(first[MONTH_LAYOUT.expenseFrom], /"ยังไม่มีรายจ่ายเดือนนี้"\)$/);
  assert.match(first[2], /^=IFERROR\(FILTER\('รายรับ'!D2:D,/);
  assert.doesNotMatch(first[3], /TEXT\(/, 'money stays a number, so the totals add up');
});

test('the look laid again types each month tab’s list formulas again, only into tabs that exist', async () => {
  const { googleOps } = await import('../backend/src/services/googleSheets');
  const sent: { url: string; body: any }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (!init?.method || init.method === 'GET') {
      return new Response(JSON.stringify({ sheets: [{ properties: { sheetId: 7, title: 'ธ.ค.' } }, { properties: { sheetId: 1, title: 'รายรับ' } }] }), { status: 200 });
    }
    sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
  try {
    const ops = googleOps('token', 'file');
    assert.equal(await ops.monthLook!(['ธ.ค.', 'ม.ค.'], title => (title === 'ธ.ค.' ? monthTabRows(12, at) : null)), 1);
    const values = sent.find(item => item.url.includes('values:batchUpdate'));
    assert.ok(values, 'the formulas are typed');
    const data = values!.body.data as { range: string; values: string[][] }[];
    assert.ok(data.every(item => item.range.startsWith("'ธ.ค.'!") && /[A-Z]9$/.test(item.range)));
    assert.ok(data.some(item => item.range.endsWith('!A9') && item.values[0][0].includes('TEXT(')));
    assert.equal(values!.body.valueInputOption, 'USER_ENTERED');
  } finally { globalThis.fetch = realFetch; }
});
