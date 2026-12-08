import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINE_JOB_EXAMPLES } from '../backend/src/services/lineEntryRouting.js';
import { parseLineQuickDraft } from '../backend/src/services/lineQuickDraft.js';

// The welcome card and greeting text teach by example, so each example must really become a job draft
// (owner, 2026-10-22: the app records jobs and their income, not coffee).
test('every LINE job example becomes a job draft', () => {
  for (const example of LINE_JOB_EXAMPLES) {
    const draft = parseLineQuickDraft(example);
    assert.equal(draft?.intent, 'add_job', example);
    assert.ok((draft?.jobValue || 0) > 0, `${example} has an amount`);
    assert.ok(!/กาแฟ|ค่าเดินทาง/.test(example), 'no personal expense examples');
  }
});

test('the welcome after linking promises only what the plan includes', async () => {
  process.env.APP_URL = 'https://cards.example.com';
  const { buildLineWelcome, buildLineDisconnected } = await import('../backend/src/services/lineLinkCards.js');
  const quickReply = { items: [{ type: 'action' as const, action: { type: 'message' as const, label: 'รอรับเงิน', text: 'รอรับเงิน' } }] };
  const pro = buildLineWelcome({ pro: true, quickReply }) as any;
  const free = buildLineWelcome({ pro: false, quickReply }) as any;
  assert.ok(JSON.stringify(pro).includes('ยินดีต้อนรับครับ'));
  assert.deepEqual(pro.quickReply, quickReply);
  assert.ok(pro.contents.footer && JSON.stringify(pro.contents.footer).includes('openAddJob'));
  assert.equal(free.quickReply, undefined);
  // No plans on the welcome (owner, 2026-12-08: no Pro offer in the first days), even when the account could not be read.
  assert.doesNotMatch(JSON.stringify(free), /Pro|\/plans|แพ็กเกจ/);
  assert.ok(JSON.stringify(free.contents.footer).includes('openAddJob'));
  // The greeting's brick band, short like every card since 2026-12-07 (small mascot, no city picture); the sheet line only
  // where the features are shown.
  assert.equal(pro.contents.header.paddingTop, '10px');
  assert.ok(JSON.stringify(pro.contents.header).includes('mascot-v6-') && !JSON.stringify(pro).includes('/line/greeting-city-v1.png'));
  assert.ok(!JSON.stringify(pro).includes('มีชีตหรือ Excel อยู่แล้ว?'));
  assert.ok(JSON.stringify(buildLineWelcome({ pro: true, sheets: true })).includes('มีชีตหรือ Excel อยู่แล้ว?'));
  assert.equal(parseLineQuickDraft(LINE_JOB_EXAMPLES[0])?.intent, 'add_job');
  const bye = JSON.stringify(buildLineDisconnected());
  assert.ok(bye.includes('ยกเลิกการเชื่อมต่อแล้ว') && bye.includes('อยู่ครบ ไม่มีการลบ'));
});

test('after linking, the webhook welcomes with the version for the account plan', async () => {
  process.env.APP_URL = 'https://cards.example.com';
  const { welcomeAfterLink } = await import('../backend/src/handlers/line-webhook.js');
  const quick = () => ({ items: [] });
  const user = { user_id: '11111111-1111-4111-8111-111111111111' } as any;
  const pro = await welcomeAfterLink('U1', { findUserByLineId: async () => user, isProUser: async () => true, getQuickReply: quick }) as any;
  assert.ok(pro.quickReply && JSON.stringify(pro).includes('openAddJob'));
  const free = await welcomeAfterLink('U1', { findUserByLineId: async () => user, isProUser: async () => false, getQuickReply: quick }) as any;
  // Every account chats with เลขา in LINE (owner, 2026-12-03): the same welcome.
  assert.ok(free.quickReply && JSON.stringify(free).includes('openAddJob'));
  const broken = await welcomeAfterLink('U1', { findUserByLineId: async () => { throw new Error('db down'); }, isProUser: async () => true, getQuickReply: quick }) as any;
  assert.ok(JSON.stringify(broken).includes('ยินดีต้อนรับครับ') && !broken.quickReply, 'a failed lookup still welcomes, promising nothing extra');
});
