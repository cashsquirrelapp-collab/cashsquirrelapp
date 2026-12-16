import test from 'node:test';
import assert from 'node:assert/strict';

// Owner, 2026-12-16: a slip saved in LINE and deleted in LINE kept its row in the sheet, and the app took the row back in.
test('a record written into the sheet by the server learns its row; one already linked is left alone; a changed record is tried once more', async () => {
  const { linkSavedRows } = await import('../backend/src/services/sheetLinkSave');
  const { writtenSig } = await import('../shared/sheetSig');
  const rows: Record<string, { data: Record<string, unknown>; version: number }> = {
    e1: { data: { id: 'e1', name: 'SCB มณี SHOP (สมาน)', amount: 60, category: 'อื่น ๆ', date: '2026-12-16' }, version: 1 },
    e2: { data: { id: 'e2', name: 'กาแฟ', amount: 45, category: 'อาหาร', date: '2026-12-16', sheetLink: { fileId: 'f', tab: 'รายจ่าย', row: 7 } }, version: 3 },
    e3: { data: { id: 'e3', name: 'ค่าเน็ต', amount: 540, category: 'โทรศัพท์-เน็ต', date: '2026-12-01' }, version: 2 },
  };
  let staleOnce = true;
  const saved: { id: string; version: number; data: Record<string, unknown> }[] = [];
  const deps = {
    load: async (_user: string, table: string, id: string) => { assert.equal(table, 'cashflow_expenses'); return rows[id] ? structuredClone(rows[id]) : null; },
    save: async (_user: string, _table: string, id: string, version: number, data: Record<string, unknown>) => {
      if (id === 'e3' && staleOnce) { staleOnce = false; rows.e3.version = 5; return false; }
      assert.equal(version, rows[id].version);
      saved.push({ id, version, data });
      return true;
    },
  };
  const count = await linkSavedRows('u1', 'expense', [{ id: 'e1', row: 39 }, { id: 'e2', row: 40 }, { id: 'e3', row: 41 }, { id: 'missing', row: 42 }, { id: 'bad id!', row: 43 }],
    { fileId: 'f', tab: 'รายจ่าย', gid: 144465207 }, deps);
  assert.equal(count, 2);
  assert.deepEqual(saved.map(item => item.id), ['e1', 'e3']);
  assert.deepEqual(saved[0].data.sheetLink, { fileId: 'f', tab: 'รายจ่าย', row: 39, gid: 144465207, wrote: writtenSig('expense', rows.e1.data) });
  assert.equal(saved[1].version, 5);
});

test('linking never throws: a failed read is only logged', async () => {
  const { linkSavedRows } = await import('../backend/src/services/sheetLinkSave');
  const error = console.error; console.error = () => undefined;
  try {
    const count = await linkSavedRows('u1', 'job', [{ id: 'j1', row: 5 }], { fileId: 'f', tab: 'รายรับ' },
      { load: async () => { throw new Error('down'); }, save: async () => true });
    assert.equal(count, 0);
  } finally { console.error = error; }
});
