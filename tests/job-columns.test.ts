import assert from 'node:assert/strict';
import test from 'node:test';
import type { Job } from '../shared/types.ts';
import { COLUMNS_MAX, FIELDS_MAX, columnSum, columnUse, editColumn, fieldOf, fieldOrder, jobColumnsOf, shiftColumn, tidyColumns, withColumn, withField, type JobColumn } from '../shared/jobColumns.ts';
import { validateChanges } from '../shared/validation.ts';
import { jobsCsvText } from '../frontend/src/utils.ts';

// The person's own columns (owner, 2026-12-19): made by them, kept on the job, never part of its money.
const column = (id: string, kind: JobColumn['kind'], over: Partial<JobColumn> = {}): JobColumn => ({ id: `cf-${id}`, label: id, kind, ...over });
const MONEY = column('comm', 'money', { label: 'ค่าคอมมิชชัน' }), TEXT = column('room', 'text', { label: 'เลขที่ห้อง' }), DAY = column('paid', 'date'), TICK = column('sign', 'check', { label: 'เซ็นสัญญา' });
const PICK = column('from', 'choice', { label: 'ช่องทาง', options: [{ id: 'st-shop', label: 'หน้าร้าน', tone: 1 }, { id: 'st-live', label: 'ไลฟ์', tone: 2 }] });
const job = (id: string, fields?: Job['fields']): Job => ({ id, name: id, type: 'งาน', client: '', value: 5000, received: 0, pending: 5000, status: 'pending', creditTerm: 0, startDate: '2026-12-01', postDate: '2026-12-20', payDate: null, isPosted: false, note: '', ...(fields ? { fields } : {}) } as Job);

test('a column starts from nothing, takes a typed name, and refuses an empty, a repeated or one too many', () => {
  assert.deepEqual(jobColumnsOf({}), []);
  const one = withColumn([], '  ค่าคอม   มิชชัน ', 'money')!;
  assert.equal(one[0].label, 'ค่าคอม มิชชัน');
  assert.match(one[0].id, /^cf-[a-z0-9]{6}$/);
  assert.equal(withColumn(one, 'ค่าคอม มิชชัน', 'text'), null);
  assert.equal(withColumn(one, '   ', 'text'), null);
  let full: JobColumn[] = [];
  for (let i = 0; i < COLUMNS_MAX; i += 1) full = withColumn(full, `ช่อง ${i}`, 'text')!;
  assert.equal(withColumn(full, 'อีกช่อง', 'text'), null);
  assert.equal(tidyColumns([...full, MONEY]).length, COLUMNS_MAX);
});
test('renamed, moved, and its choices kept; a name already there is not taken twice', () => {
  const list = [MONEY, TEXT, PICK];
  assert.equal(editColumn(list, MONEY.id, { label: 'ค่านายหน้า' })[0].label, 'ค่านายหน้า');
  assert.equal(editColumn(list, MONEY.id, { label: 'เลขที่ห้อง' })[0].label, 'ค่าคอมมิชชัน');
  assert.deepEqual(shiftColumn(list, PICK.id, -1).map(item => item.id), [MONEY.id, PICK.id, TEXT.id]);
  assert.deepEqual(shiftColumn(list, MONEY.id, -1), list);
  assert.equal(tidyColumns([{ ...PICK, options: [{ id: 'st-shop', label: 'หน้าร้าน', tone: 1, price: 300 } as never] }])[0].options![0].hasOwnProperty('price'), false);
});
test('what a job holds is read in the shape of its column, and nothing else', () => {
  const held = job('a', { [MONEY.id]: 3600, [TEXT.id]: '12A/88', [DAY.id]: '2026-12-28', [TICK.id]: true, [PICK.id]: 'st-shop' });
  assert.deepEqual([MONEY, TEXT, DAY, TICK, PICK].map(item => fieldOf(held, item)), [3600, '12A/88', '2026-12-28', true, 'st-shop']);
  assert.equal(fieldOf(job('b', { [MONEY.id]: '3600' }), MONEY), null);
  assert.equal(fieldOf(job('b', { [DAY.id]: 'พรุ่งนี้' }), DAY), null);
  assert.equal(fieldOf(job('b', { [PICK.id]: 'st-gone' }), PICK), null);
  assert.deepEqual(withField(held, TICK.id, false)[TICK.id], undefined);
  assert.equal(withField(held, MONEY.id, 0)[MONEY.id], 0);
  assert.equal(Object.keys(held.fields!).length, 5);
});
test('a column taken out leaves its values behind, with room for only so many', () => {
  let fields: Job['fields'] = {};
  for (let i = 0; i < FIELDS_MAX + 5; i += 1) fields = withField({ fields }, `cf-${String(i).padStart(4, '0')}`, i + 1);
  assert.equal(Object.keys(fields).length, FIELDS_MAX);
  assert.equal(fields![`cf-${String(FIELDS_MAX + 4).padStart(4, '0')}`], FIELDS_MAX + 5);
});
test('added up, counted and sorted, the empty ones last', () => {
  const jobs = [job('a', { [MONEY.id]: 500.1 }), job('b', { [MONEY.id]: 1500.2, [PICK.id]: 'st-live' }), job('c', { [PICK.id]: 'st-shop', [TICK.id]: true })];
  assert.equal(columnSum(jobs, MONEY), 2000.3);
  assert.equal(columnUse(jobs, MONEY), 2);
  assert.deepEqual(jobs.map(item => fieldOrder(item, PICK)), [null, 1, 0]);
  assert.deepEqual(jobs.map(item => fieldOrder(item, TICK)), [0, 0, 1]);
});
test('saved data: a job and the settings take them, and refuse what no column makes', () => {
  const saves = (table: string, id: string, data: object) => { try { validateChanges([{ table, id, op: 'set', version: 1, data }]); return true; } catch { return false; } };
  const held = (fields: Job['fields']) => saves('cashflow_jobs', 'a', job('a', fields)), settings = (jobColumns: unknown) => saves('cashflow_documents', 'settings', { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, jobColumns });
  assert.equal(held({ [MONEY.id]: 3600, [TICK.id]: true }), true);
  assert.equal(held({ other: 1 }), false);
  assert.equal(held({ [TEXT.id]: 'ก'.repeat(501) }), false);
  assert.equal(settings([MONEY, PICK]), true);
  assert.equal(settings([MONEY, { ...TEXT, id: MONEY.id }]), false);
  assert.equal(settings([{ ...MONEY, kind: 'formula' }]), false);
});
test('the CSV carries them after its own columns, safe to open in a sheet', () => {
  const lines = jobsCsvText([job('a', { [MONEY.id]: 3600, [TEXT.id]: '=1+1', [PICK.id]: 'st-live', [TICK.id]: true }), job('b')], [MONEY, TEXT, PICK, TICK]).split('\n');
  assert.ok(lines[0].endsWith('"ค่าคอมมิชชัน","เลขที่ห้อง","ช่องทาง","เซ็นสัญญา"') || lines[0].endsWith('ค่าคอมมิชชัน,เลขที่ห้อง,ช่องทาง,เซ็นสัญญา'), lines[0]);
  assert.match(lines[1], /,3600,"?'=1\+1"?,"?ไลฟ์"?,"?ใช่"?$/);
  assert.equal(jobsCsvText([job('b')]).split('\n')[0].includes('ค่าคอมมิชชัน'), false);
});
