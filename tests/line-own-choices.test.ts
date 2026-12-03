import assert from 'node:assert/strict';
import test from 'node:test';
import { ownChoices } from '../backend/src/services/lineOwnChoices.ts';

test('LINE form offers the account\'s own categories and job types, kept ones first, without the built-in chips', () => {
  const choices = ownChoices({
    settings: { expenseCategories: ['ค่าเช่าสตูดิโอ'] },
    job_types: ['Sponsored Post', 'ถ่ายงานแต่ง'],
    expenses: [{ category: 'อื่นๆ', date: '2026-12-01' }, { category: 'ค่ากาแฟทีม', date: '2026-12-02' }, { category: 'ค่าเดินทาง/น้ำมัน', date: '2026-12-03' }, { category: 'ค่าเช่าสตูดิโอ', date: '2026-11-01' }],
    jobs: [{ type: 'สอนพิเศษ' }, { type: 'ยังไม่ระบุ' }, { type: 'ถ่ายงานแต่ง' }],
  });
  assert.deepEqual(choices.categories, ['ค่าเช่าสตูดิโอ', 'ค่ากาแฟทีม']);
  assert.deepEqual(choices.jobTypes, ['ถ่ายงานแต่ง', 'สอนพิเศษ']);
});

test('an account with nothing of its own gets empty lists', () => {
  assert.deepEqual(ownChoices({}), { categories: [], jobTypes: [] });
});
