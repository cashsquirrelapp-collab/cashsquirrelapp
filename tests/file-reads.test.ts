import assert from 'node:assert/strict';
import test from 'node:test';
import { fileReadsOf, fileReadsRefusal, tierOfPlanInfo } from '../backend/src/ai/fileReads.ts';

const NOW = new Date('2026-12-15T05:00:00Z');

test('bills and Excel files are counted per Bangkok month; a new month starts again', () => {
  assert.deepEqual(fileReadsOf({ fileReads: { month: '2026-12', bills: 4, excel: 1 } }, NOW), { month: '2026-12', bills: 4, excel: 1, files: [] });
  assert.deepEqual(fileReadsOf({ fileReads: { month: '2026-11', bills: 9, excel: 1 } }, NOW), { month: '2026-12', bills: 0, excel: 0 });
  assert.deepEqual(fileReadsOf(undefined, NOW), { month: '2026-12', bills: 0, excel: 0 });
});

test('which plan เลขา\'s plan record stands for', () => {
  assert.equal(tierOfPlanInfo({ plan: 'trial', free: true }), 'free');
  assert.equal(tierOfPlanInfo({ plan: 'trial', signup: true }), 'free');
  assert.equal(tierOfPlanInfo({ plan: 'lapsed' }), 'free');
  assert.equal(tierOfPlanInfo({ plan: 'pro', tier: 'plus' }), 'plus');
  assert.equal(tierOfPlanInfo({ plan: 'pro' }), 'pro');
  assert.equal(tierOfPlanInfo({ plan: 'trial' }), 'pro');
});

test('Free reads 10 bills a month, Plus 50; past it the answer says what the next plan gives, in bills not tokens', () => {
  const used = (bills: number) => ({ month: '2026-12', bills, excel: 0 });
  assert.equal(fileReadsRefusal('free', used(9), { bills: 1, excel: 0 }), null);
  const full = fileReadsRefusal('free', used(10), { bills: 1, excel: 0 })!;
  assert.match(full, /ครบ 10 ใบแล้ว อัปเกรดเป็น Plus เพื่อส่งได้ 50 ใบต่อเดือน หรือ Pro ส่งได้ไม่จำกัด/);
  assert.doesNotMatch(full, /โทเคน/);
  assert.match(fileReadsRefusal('free', used(8), { bills: 3, excel: 0 })!, /ได้อีก 2 ใบ แต่ส่งมา 3 ไฟล์/);
  assert.equal(fileReadsRefusal('plus', used(49), { bills: 1, excel: 0 }), null);
  assert.match(fileReadsRefusal('plus', used(50), { bills: 1, excel: 0 })!, /อัปเกรดเป็น Pro เพื่อส่งได้ไม่จำกัด/);
  // Pro: no number shown, only the fair-use ceiling no real business meets.
  assert.equal(fileReadsRefusal('pro', used(299), { bills: 1, excel: 0 }), null);
  assert.ok(fileReadsRefusal('pro', used(300), { bills: 1, excel: 0 }));
});

test('Excel files: Free 1, Plus 5, Pro 20 a month', () => {
  const used = (excel: number) => ({ month: '2026-12', bills: 0, excel });
  assert.equal(fileReadsRefusal('free', used(0), { bills: 0, excel: 1 }), null);
  assert.match(fileReadsRefusal('free', used(1), { bills: 0, excel: 1 })!, /นำเข้าไฟล์ Excel ครบ 1 ไฟล์แล้ว อัปเกรดเป็น Plus เพื่อนำเข้าได้ 5 ไฟล์ต่อเดือน/);
  assert.equal(fileReadsRefusal('plus', used(4), { bills: 0, excel: 1 }), null);
  assert.equal(fileReadsRefusal('pro', used(19), { bills: 0, excel: 1 }), null);
  assert.ok(fileReadsRefusal('pro', used(20), { bills: 0, excel: 1 }));
});

test('two bills or fewer left: said under the answer; Pro never sees a count (owner, 2026-12-04)', async () => {
  const { billsLeftLine, billUsage } = await import('../backend/src/ai/fileReads.ts');
  assert.equal(billsLeftLine('free', 7), null);
  assert.equal(billsLeftLine('free', 8), 'เดือนนี้เหลืออีก 2 ใบ');
  assert.equal(billsLeftLine('free', 9), 'เดือนนี้เหลืออีก 1 ใบ');
  assert.match(billsLeftLine('free', 10)!, /ครบ 10 ใบแล้ว/);
  assert.equal(billsLeftLine('plus', 48), 'เดือนนี้เหลืออีก 2 ใบ');
  assert.equal(billsLeftLine('pro', 299), null);
  assert.deepEqual(billUsage('free', { month: '2026-12', bills: 3, excel: 0 }), { used: 3, limit: 10 });
  assert.deepEqual(billUsage('pro', { month: '2026-12', bills: 3, excel: 0 }), { used: 3, limit: null });
});

test('a full month offers Plus and Pro in the chat; a read that breaks on our side gives the bill back', async () => {
  const { handleMessage } = await import('../backend/src/ai/service.ts');
  const { aiConfig } = await import('../backend/src/ai/config.ts');
  const month = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  const saves: { bills: number }[] = [];
  const db = (bills: number) => ({
    async loadAccount() { return { user: { user_id: 'u1', statuses: [], goals: [], expenses: [], jobs: [], settings: {}, notif_settings: { fileReads: { month, bills, excel: 0 } } } as any, versions: {} }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 1 } as const; },
    async settle() {}, async usage() { return { tokens: 0, requests: 0 }; },
    async saveProposal() {}, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
    async saveFileReads(_: string, reads: { bills: number }) { saves.push({ bills: reads.bills }); },
  }) as any;
  const config = aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' });
  const picture = { name: 'bill.jpg', mimeType: 'image/jpeg' as const, data: 'AAAA' };
  const broken = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
  const full = await handleMessage(db(10), { config, fetchImpl: broken }, 'u1', { plan: 'trial', free: true }, { text: 'บิลนี้', attachments: [picture] });
  assert.match(full.text, /ครบ 10 ใบแล้ว/);
  // Plus and Pro offered right in the chat (owner, 2026-12-04); LINE turns this card into its plan cards.
  assert.deepEqual(full.cards, [{ kind: 'upgrade', what: 'bills', tiers: ['plus', 'pro'] }]);
  assert.equal(saves.length, 0);
  await assert.rejects(() => handleMessage(db(4), { config, fetchImpl: broken }, 'u1', { plan: 'trial', free: true }, { text: 'บิลนี้', attachments: [picture] }));
  assert.deepEqual(saves, [{ bills: 5 }, { bills: 4 }]);
});

// Owner, 2026-12-04: "PDF ด้วยนะกันไว้หน่อย คนใช้ฟรีอาจจะใช้เยอะ". A PDF counts one bill per page; one file at most
// Free 5, Plus 10, Pro 20 pages.
const pdf = (pages: number, compressed = false) => {
  const objects = compressed ? '' : Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj\n`).join('');
  return Buffer.from(`%PDF-1.7\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count ${pages} >> endobj\n${objects}%%EOF`, 'latin1').toString('base64');
};

test('PDF pages are counted from the file itself, compressed page objects included', async () => {
  const { pdfPageCount } = await import('../backend/src/ai/pdfPages.ts');
  assert.equal(pdfPageCount(pdf(1)), 1);
  assert.equal(pdfPageCount(pdf(7)), 7);
  assert.equal(pdfPageCount(pdf(40, true)), 40);
  assert.equal(pdfPageCount(Buffer.from('%PDF-1.4 nothing readable').toString('base64')), 1);
});

test('a PDF counts a bill per page, and each plan reads only so many pages of one file', async () => {
  const { countTurnFiles, pdfPagesRefusal } = await import('../backend/src/ai/fileReads.ts');
  const files = [{ name: 'bill.jpg', mimeType: 'image/jpeg', data: 'AAAA' }, { name: 'statement.pdf', mimeType: 'application/pdf', data: pdf(4) }, { name: 'sheet.csv', mimeType: 'text/plain', data: 'YQ==' }];
  assert.deepEqual(countTurnFiles(files), { bills: 5, excel: 1, longestPdf: { name: 'statement.pdf', pages: 4 } });
  assert.equal(pdfPagesRefusal('free', { name: 'a.pdf', pages: 5 }), null);
  assert.match(pdfPagesRefusal('free', { name: 'a.pdf', pages: 6 })!, /มี 6 หน้า.*ไม่เกิน 5 หน้า.*Plus อ่านได้ไฟล์ละ 10 หน้า หรือ Pro 20 หน้า/);
  assert.match(pdfPagesRefusal('plus', { name: 'a.pdf', pages: 11 })!, /ไม่เกิน 10 หน้า.*Pro อ่านได้ไฟล์ละ 20 หน้า/);
  assert.equal(pdfPagesRefusal('pro', { name: 'a.pdf', pages: 20 }), null);
  assert.match(pdfPagesRefusal('pro', { name: 'a.pdf', pages: 21 })!, /แบ่งไฟล์/);
  assert.equal(pdfPagesRefusal('pro', null), null);
});

test('in the chat: a long PDF is refused with Plus and Pro offered and nothing counted; pages count toward the month', async () => {
  const { handleMessage } = await import('../backend/src/ai/service.ts');
  const { aiConfig } = await import('../backend/src/ai/config.ts');
  const month = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  const saves: { bills: number }[] = [];
  const db = (bills: number) => ({
    async loadAccount() { return { user: { user_id: 'u1', statuses: [], goals: [], expenses: [], jobs: [], settings: {}, notif_settings: { fileReads: { month, bills, excel: 0 } } } as any, versions: {} }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 1 } as const; },
    async settle() {}, async usage() { return { tokens: 0, requests: 0 }; },
    async saveProposal() {}, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
    async saveFileReads(_: string, reads: { bills: number }) { saves.push({ bills: reads.bills }); },
  }) as any;
  const config = aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' });
  const broken = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
  const long = await handleMessage(db(0), { config, fetchImpl: broken }, 'u1', { plan: 'trial', free: true }, { text: 'สรุปไฟล์นี้', attachments: [{ name: 'report.pdf', mimeType: 'application/pdf', data: pdf(30) }] });
  assert.match(long.text, /มี 30 หน้า/);
  assert.deepEqual(long.cards, [{ kind: 'upgrade', what: 'bills', tiers: ['plus', 'pro'] }]);
  assert.equal(saves.length, 0);
  // 4 pages with 8 bills already this month: past Free's 10.
  const over = await handleMessage(db(8), { config, fetchImpl: broken }, 'u1', { plan: 'trial', free: true }, { text: 'บิล', attachments: [{ name: 'b.pdf', mimeType: 'application/pdf', data: pdf(4) }] });
  assert.match(over.text, /ได้อีก 2 ใบ แต่ส่งมา 4 ใบ \(PDF นับหน้าละ 1 ใบ\)/);
  assert.equal(saves.length, 0);
});

test('thirty slips sent at the same moment on Free: ten are read, twenty get the limit, the count ends at ten', async () => {
  // Owner, 2026-12-17: "ลูกค้าที่ส่ง 30 ใบก็สามารถบันทึกได้แค่ 10 ใบเหมือนเดิม กฎเดิม". Pictures sent together run at the same
  // moment; each used to read the count first and write it after, so many more than ten got through.
  const { handleMessage } = await import('../backend/src/ai/service.ts');
  const { aiConfig } = await import('../backend/src/ai/config.ts');
  const month = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  let stored = { month, bills: 0, excel: 0 };
  let queue: Promise<unknown> = Promise.resolve();
  const db = {
    async loadAccount() { return { user: { user_id: 'u1', statuses: [], goals: [], expenses: [], jobs: [], settings: {}, notif_settings: { fileReads: { month, bills: 0, excel: 0 } } } as any, versions: {} }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 1 } as const; },
    async settle() {}, async usage() { return { tokens: 0, requests: 0 }; },
    async saveProposal() {}, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
    async saveFileReads() { throw new Error('the count is changed one run at a time, never written from an old reading'); },
    // One run at a time, as the database lease does.
    changeFileReads(_: string, change: (current: typeof stored) => typeof stored | null) {
      const run = queue.then(async () => { await new Promise(resolve => setTimeout(resolve, 1)); const current = stored; const next = change(current); if (next) stored = next; return current; });
      queue = run.catch(() => undefined);
      return run;
    },
  } as any;
  const config = aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' });
  const picture = { name: 'slip.jpg', mimeType: 'image/jpeg' as const, data: 'AAAA' };
  // The read itself is not the point: a model that answers nothing.
  const quiet = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
  const answers = await Promise.allSettled(Array.from({ length: 30 }, () => handleMessage(db, { config, fetchImpl: quiet }, 'u1', { plan: 'trial', free: true }, { text: 'สลิป', attachments: [picture] })));
  const limited = answers.filter(answer => answer.status === 'fulfilled' && /ครบ 10 ใบแล้ว/.test(answer.value.text)).length;
  assert.equal(limited, 20, 'twenty past the limit');
  // The ten that were read failed on our side here (no model), so each gave its own bill back: none of the twenty did.
  assert.equal(stored.bills, 0);
});

test('LINE: past the limit with pictures sent together, the limit is said once; the rest stay quiet and are not kept', async () => {
  const { isBillLimitText } = await import('../backend/src/ai/fileReads.ts');
  assert.ok(isBillLimitText('เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านครบ 10 ใบแล้ว อัปเกรดเป็น Plus'));
  assert.ok(isBillLimitText('เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านได้อีก 2 ใบ แต่ส่งมา 5 ไฟล์'));
  assert.ok(isBillLimitText('เดือนนี้ส่งบิลและสลิปให้เลขาอ่านเยอะเป็นพิเศษ ระบบพักการอ่านไฟล์ไว้ก่อน'));
  assert.ok(!isBillLimitText('บันทึกให้แล้วครับ'));
  const fs = await import('node:fs');
  const source = fs.readFileSync(new URL('../backend/src/services/lineVaultChat.ts', import.meta.url), 'utf8');
  assert.match(source, /bills-over:\$\{access\.user\.user_id\}:\$\{groupIdFor\(event\.imageSet\.id\)\}/);
});
