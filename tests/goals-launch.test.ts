import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goalPercent, goalProgressText, readGoalProgress, GOAL_PROGRESS_LABEL } from '../shared/goalProgress.ts';
import { isPhaseOneFeatureAvailable } from '../shared/featureAvailability.ts';
import { buildGoalsMessage } from '../backend/src/services/lineAssistant.ts';
import { lineDoneCard } from '../backend/src/services/lineCards.ts';

// Goals open to every plan, Free included (owner, 2026-12-07: "ทำเป้าหมายให้มันเสร็จ ... ทำครบแล้วปล่อยเลย", "ทุกแพ็กเกจ รวม Free").

// Taken out again on 2026-12-14 (owner: "ซ่อนเป้าหมายเอาเลย"): closed for every account; the parts below stay for when it opens.
test('goals are closed for every account, the owner too', () => {
  assert.equal(isPhaseOneFeatureAvailable('split', false), false);
  assert.equal(isPhaseOneFeatureAvailable('split', true), false);
});

test('progress is said one way and read back for the bar', () => {
  assert.equal(goalPercent(38500, 60000), 64);
  assert.equal(goalPercent(0, 0), 0);
  assert.equal(goalPercent(70000, 60000), 100);
  const text = goalProgressText(38500, 60000);
  assert.equal(text, '฿38,500 จาก ฿60,000 · 64%');
  assert.deepEqual(readGoalProgress(text), { current: '฿38,500', target: '฿60,000', percent: 64 });
  assert.equal(readGoalProgress('อะไรก็ได้'), null);
  assert.equal(GOAL_PROGRESS_LABEL, 'ความคืบหน้า');
});

test('LINE เป้าหมาย: every goal with its bar and what is left, ฿0 (no AI)', () => {
  process.env.APP_URL = 'https://krarok.com';
  const goals = [
    { name: 'ทริปญี่ปุ่น', type: 'save', target: 60000, current: 38500, deadline: '2027-12-31' },
    { name: 'กล้องตัวใหม่', type: 'buy', target: 45000, current: 45000, deadline: '2027-06-30' },
  ];
  const text = JSON.stringify(buildGoalsMessage({ goals }));
  assert.match(text, /ทริปญี่ปุ่น/); assert.match(text, /64%/); assert.match(text, /อีก ฿\s?21,500/);
  assert.match(text, /ถึงเป้าแล้ว/);
  assert.match(text, /"width":"64%"/);
  assert.match(text, /เก็บแล้วทั้งหมด/); assert.match(text, /฿\s?83,500/);
  assert.match(text, /split/);
  const empty = JSON.stringify(buildGoalsMessage({ goals: [] }));
  assert.match(empty, /ยังไม่มีเป้าหมาย/); assert.match(empty, /ตั้งเป้าเก็บเงิน/);
});

test('LINE: typing เป้าหมาย answers with the goals card before any AI', () => {
  const source = readFileSync(new URL('../backend/src/services/lineAssistant.ts', import.meta.url), 'utf8');
  assert.match(source, /เป้าหมาย: buildGoalsMessage/);
  assert.match(source, /ดูเป้าหมาย: buildGoalsMessage/);
});

test('a saved goal card in LINE says เป้าหมาย and draws its progress', () => {
  const text = JSON.stringify(lineDoneCard({ kind: 'goal', status: 'บันทึกเงินเข้าเป้าหมายแล้ว', altText: 'x', rows: [{ name: 'ทริปญี่ปุ่น', lines: [goalProgressText(38500, 60000)] }], progress: 64 }));
  assert.match(text, /บันทึกเงินเข้าเป้าหมายแล้ว/);
  assert.match(text, /"width":"64%"/);
  assert.match(text, /฿38,500 จาก ฿60,000 · 64%/);
});

test('goal colours stay in the warm CI family; old green or blue goals show in CI orange', async () => {
  const { GOAL_COLORS, goalTone } = await import('../frontend/src/features/goals/SplitParts.tsx');
  for (const color of GOAL_COLORS) assert.doesNotMatch(color.acc, /059669|2563EB|7C3AED|DC2626/i);
  assert.deepEqual(goalTone({ bg: '#ECFDF5', acc: '#059669' }), GOAL_COLORS[0]);
  assert.deepEqual(goalTone({ bg: '#FDF6EC', acc: '#C17817' }), GOAL_COLORS[2]);
});
