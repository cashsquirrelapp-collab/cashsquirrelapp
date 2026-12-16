import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { LiveCell, LiveTab } from '../shared/googleSheets';
import type { Expense } from '../shared/types';

// Owner, 2026-12-17: "ส่งสลิปไปประมาณ 3 ใบ 4 ใบ…ในแชทบอกว่าบันทึกแล้วแต่ไม่เข้า Google Sheet แล้วก็ไม่ขึ้นแอปด้วย". Four slips
// saved at once each found the same next empty row; two were written over, and the app's next reading took them for rows
// deleted in the sheet and deleted them. Now one writer at a time, and a record that lost its row is sent again, not deleted.

process.env.SUPABASE_URL ??= 'https://example.supabase.co';
const { withSheetLock, sheetLockKey } = await import('../backend/src/services/sheetLock');
type Deps = import('../backend/src/services/sheetLock').LockDeps;

function fakeLock(answers: string[], options: { failClaim?: boolean } = {}) {
  const log: string[] = [];
  let clock = 0;
  const deps: Deps = {
    async claim(key) { if (options.failClaim) throw new Error('db down'); log.push(`claim ${key}`); return answers.shift() ?? 'busy'; },
    async release(key) { log.push(`release ${key}`); },
    async clear(key) { log.push(`clear ${key}`); },
    async sleep(ms) { clock += ms; log.push(`sleep ${ms}`); },
    now: () => clock,
  };
  return { deps, log };
}

test('the lock: the work runs once it is claimed, and the lock is always given back', async () => {
  const { deps, log } = fakeLock(['busy', 'busy', 'claimed']);
  const out = await withSheetLock('u1', async () => 'wrote', 'busy', deps, 10_000);
  assert.equal(out, 'wrote');
  assert.equal(log.filter(line => line.startsWith('claim')).length, 3, 'waited for the other writer');
  assert.equal(log.at(-1), `release ${sheetLockKey('u1')}`);
  const failing = fakeLock(['claimed']);
  await assert.rejects(withSheetLock('u1', async () => { throw new Error('sheet down'); }, 'busy', failing.deps));
  assert.equal(failing.log.at(-1), `release ${sheetLockKey('u1')}`, 'given back even when the write fails');
});

test('the lock: held the whole wait, the work is left (the app sends the record later); a "done" key is cleared; no database, written anyway', async () => {
  let ran = false;
  const { deps, log } = fakeLock([]);
  assert.equal(await withSheetLock('u1', async () => { ran = true; }, 'busy', deps, 3000), 'busy');
  assert.equal(ran, false);
  assert.ok(!log.some(line => line.startsWith('release')), 'never released a lock it did not hold');
  const done = fakeLock(['done', 'claimed']);
  assert.equal(await withSheetLock('u1', async () => 'wrote', 'busy', done.deps), 'wrote');
  assert.ok(done.log.includes(`clear ${sheetLockKey('u1')}`));
  const down = fakeLock([], { failClaim: true });
  assert.equal(await withSheetLock('u1', async () => 'wrote', 'busy', down.deps), 'wrote');
});

test('every write that finds or moves rows goes through the lock', () => {
  const source = readFileSync(new URL('../backend/src/services/sheetWrite.ts', import.meta.url), 'utf8');
  for (const name of ['saveAppRecordUnlocked', 'saveAppRecordsUnlocked', 'deleteSheetRowsUnlocked', 'deleteExampleRowsUnlocked', 'syncSheetDocsUnlocked', 'writeRecordHere']) {
    assert.match(source, new RegExp(`lockedSheet\\(userId, \\(\\) => ${name}\\(`), name);
    assert.doesNotMatch(source, new RegExp(`export async function ${name}\\(`), `${name} is reached only through the lock`);
  }
});

test('reading the sheet: a record whose row another record holds is unlinked and sent again, never deleted', async () => {
  const { readTabs, mapOf } = await import('../frontend/src/features/labs/sheetMap');
  const { planSheetExpenseSync } = await import('../frontend/src/features/labs/sheetSync');
  const cell = (text: string, extra: Partial<LiveCell> = {}): LiveCell => ({ raw: /^[\d,.]+$/.test(text) ? Number(text.replace(/,/g, '')) : text || null, text, ...extra });
  const head = ['วันที่', 'รายการ', 'หมวดหมู่', 'จำนวนเงิน'].map(text => cell(text));
  const rows = [
    [cell('14/12/2026', { date: '2026-12-14' }), cell('ค่าข้าว'), cell('อาหาร'), cell('60')],
    [cell('14/12/2026', { date: '2026-12-14' }), cell('น.ส.บุญล้อม อักษร'), cell('อื่น ๆ'), cell('30')],
    [cell('23/11/2026', { date: '2026-11-23' }), cell('UNIQLO เสื้อโปโล'), cell('อื่น ๆ'), cell('592')],
  ];
  const tab: LiveTab = { name: 'รายจ่าย', gid: 9, truncated: false, rows: [head, ...rows] };
  const map = mapOf('file-1', readTabs([tab]));
  const link = (row: number) => ({ fileId: 'file-1', tab: 'รายจ่าย', row, gid: 9 });
  const expense = (id: string, name: string, amount: number, date: string, row: number): Expense => ({ id, name, amount, date, category: 'อื่น ๆ', note: '', sheetLink: link(row) } as Expense);
  const expenses = [
    expense('a', 'ค่าข้าว', 60, '2026-12-14', 2),
    expense('b', 'น.ส.บุญล้อม อักษร', 30, '2026-12-14', 3),
    expense('c', 'UNIQLO เสื้อโปโล', 592, '2026-11-23', 4),
    expense('lost1', 'SCB มณี SHOP', 120, '2026-12-16', 3),
    expense('lost2', 'กัลยกร กลิ่นพักตร์', 250, '2026-12-16', 4),
  ];
  const changes = planSheetExpenseSync({ expenses, tabs: [tab], map, fileId: 'file-1', today: '2026-12-17' });
  assert.deepEqual(changes.remove, [], 'nothing deleted');
  for (const id of ['lost1', 'lost2']) {
    const update = changes.update.find(item => item.id === id);
    assert.ok(update && 'sheetLink' in update.fields && update.fields.sheetLink === undefined, `${id} unlinked`);
  }
  // A row really deleted in the sheet still deletes its expense.
  const deleted = planSheetExpenseSync({ expenses: expenses.slice(0, 3), tabs: [{ ...tab, rows: [head, rows[0], rows[2]] }], map, fileId: 'file-1', today: '2026-12-17' });
  assert.deepEqual(deleted.remove, ['b']);
  const source = readFileSync(new URL('../frontend/src/features/labs/SheetSource.tsx', import.meta.url), 'utf8');
  assert.equal((source.match(/unlinked\.has\((?:job|expense)\.id\) \? \{ \.\.\.(?:job|expense), sheetLink: undefined \}/g) ?? []).length, 2, 'sent again at once, jobs and expenses');
});
