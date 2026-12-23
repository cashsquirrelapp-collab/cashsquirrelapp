import test, { after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { lineAssistantCommand } from '../backend/src/ai/lineBridge.js';
import type { UserRow } from '../backend/src/services/lineAssistant.js';

// Exercise the real confirmation/adapter path with only in-memory HTTP responses. No LINE send or DB call.
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const proposalId = 'p_0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const env = { APP_URL: 'https://line-confirm.example.test', SUPABASE_URL: 'https://line-confirm.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role', LIFF_ID: '' };
const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
Object.assign(process.env, env);
after(() => { for (const [key, value] of Object.entries(previous)) if (value === undefined) delete process.env[key]; else process.env[key] = value; });
const realFetch = globalThis.fetch;
let proposal: Record<string, unknown>;
let writes: any[];
let unknown: string[];
let notes: any[];
let kept: string[];
const user = (id: string): UserRow => ({ user_id: id, jobs: [], expenses: [], goals: [], settings: {} });
const profile = { name: 'ร้าน A', address: '', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '' };
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
beforeEach(() => {
  writes = []; unknown = []; notes = []; kept = [];
  proposal = { id: proposalId, user_id: owner, kind: 'edit_document', job_id: 'document-a', base_version: 2,
    record: { id: 'document-a', documentType: 'quotation', documentNo: 'QT-2569-1', createdDate: '2026-10-24', issuer: profile, client: profile,
      items: [{ id: 'line-a', description: 'ออกแบบ', quantity: 1, price: 100 }], vatRate: 0, whtRate: 0 },
    title: 'แก้ไขเอกสาร', changes: [{ label: 'รายการ', value: 'ออกแบบ' }], created_at: '2026-10-24T00:00:00Z' };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url.host !== 'line-confirm.supabase.co') { unknown.push(url.origin); throw new Error('External network disabled'); }
    if (url.pathname.endsWith('/rpc/cashflow_ai_claim_proposal')) {
      assert.equal(body.p_id, proposalId);
      return json(body.p_user_id === owner ? [proposal] : []);
    }
    if (url.pathname.endsWith('/rpc/cashflow_apply_changes')) { assert.equal(body.p_user_id, owner); writes.push(body); return json(true); }
    // The confirmed card noted in LINE's short history (owner, 2026-12-09: "บันทึกงยัง" was answered as if it waited).
    if (url.pathname.endsWith('/rpc/cashflow_patch_private')) { assert.equal(body.p_user_id, owner); notes.push(body.p_patch); return json(null); }
    if (url.pathname.endsWith('/cashflow_ai_proposals') && init?.method === 'PATCH') {
      assert.equal(url.searchParams.get('user_id'), `eq.${owner}`);
      assert.equal(url.searchParams.get('id'), `eq.${proposalId}`);
      return json(null);
    }
    // A category or job type of its own on a confirmed card is kept (owner, 2026-12-10): the owner's settings and job types.
    if (url.pathname.endsWith('/cashflow_documents') && (init?.method ?? 'GET') === 'GET') {
      assert.equal(url.searchParams.get('user_id'), `eq.${owner}`);
      kept.push(url.searchParams.get('id') ?? '');
      return json([]);
    }
    // An old job changed or deleted keeps every old job's picture (owner, 2026-12-23): the owner's own jobs are read for it, none here.
    if (url.pathname.endsWith('/cashflow_account_snapshot')) {
      assert.equal(url.searchParams.get('user_id'), `eq.${owner}`);
      return json({ user_id: owner, jobs: [], versions: { cashflow_jobs: {} } });
    }
    // A deleted job's files (owner, 2026-12-06): the owner's own rows only, none kept here.
    if (url.pathname.endsWith('/cashflow_vault_files') && (init?.method ?? 'GET') === 'GET') {
      assert.equal(url.searchParams.get('user_id'), `eq.${owner}`);
      return json([]);
    }
    unknown.push(url.pathname); throw new Error('Unexpected mocked route');
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; assert.deepEqual(unknown, []); });
const uris = (value: unknown): string[] => Array.isArray(value) ? value.flatMap(uris)
  : value && typeof value === 'object' ? [typeof (value as any).uri === 'string' ? (value as any).uri : '', ...Object.values(value).flatMap(uris)].filter(Boolean) : [];

test('confirmed documents and expenses open their trusted saved-record destination, not jobs', async () => {
  const document = await lineAssistantCommand(user(owner), { action: 'confirm', proposalId });
  assert.ok(uris(document).includes('https://line-confirm.example.test/invoice?type=quotation&document=document-a'));
  assert.equal(writes[0].p_changes[0].table, 'cashflow_invoices');
  // เลขา asked later knows it was saved: the history ends with the tap and the saved record, not a card waiting.
  const history = notes.at(-1)?.chatHistory as { role: string; text: string }[];
  assert.deepEqual(history.slice(-2).map(turn => turn.role), ['user', 'assistant']);
  assert.match(history.at(-1)!.text, /^\[บันทึกแล้ว: /);
  proposal = { ...proposal, kind: 'edit_expense', job_id: 'expense-a', record: { id: 'expense-a', name: 'เดินทาง', amount: 100, category: 'เดินทาง', date: '2026-10-24' } };
  const expense = await lineAssistantCommand(user(owner), { action: 'confirm', proposalId });
  // The saved expense opens in its month, blinking (owner, 2026-10-28), through the app's existing ?expense= link.
  assert.ok(uris(expense).includes('https://line-confirm.example.test/incomeExpense?expense=expense-a'));
  assert.ok(!uris(expense).includes('https://line-confirm.example.test/jobs'));
  assert.equal(writes[1].p_changes[0].table, 'cashflow_expenses');
});

// Owner, 2026-12-09: a new document comes with its client link: under the card, which link it is, then the link alone.
test('a confirmed new document is saved with its client link, sent under the card as a line and the link', async () => {
  proposal = { ...proposal, kind: 'add_document', base_version: null };
  // A new document counts against the plan's documents (documentQuota.ts): a Pro account here, so no slot is claimed.
  const mocked = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === `/auth/v1/admin/users/${owner}`) return json({ id: owner, created_at: '2025-01-01T00:00:00Z', aud: 'authenticated' });
    if (url.pathname.endsWith('/subscriptions')) return json({ status: 'active', plan: 'pro', current_period_end: '2099-01-01T00:00:00Z' });
    return mocked(input, init);
  }) as typeof fetch;
  const picture = { type: 'image', originalContentUrl: 'https://files.example.test/a.jpg', previewImageUrl: 'https://files.example.test/a.jpg' };
  const messages = await lineAssistantCommand(user(owner), { action: 'confirm', proposalId },
    { take: async () => null, attach: async () => null, picture: async () => picture } as any);
  const saved = writes[0].p_changes[0].data;
  assert.match(saved.approvalLink.code, /^[A-Za-z0-9]{12}$/);
  assert.equal(saved.approvalRequestedAt, undefined, 'not marked as sent: the user sends it');
  assert.equal(messages.length, 4);
  const [card, intro, link, image] = messages as any[];
  assert.deepEqual(intro, { type: 'text', text: 'ลิงก์ให้ลูกค้าเซ็นใบเสนอราคา QT-2569-1 ส่งต่อได้เลยครับ' });
  assert.deepEqual(link, { type: 'text', text: `https://line-confirm.example.test/q/${saved.approvalLink.code}` });
  assert.deepEqual(image, picture);
  assert.ok(!uris(card).some(uri => uri.startsWith('https://line.me/R/share')), 'no share button on the card');
});

test('legacy job confirmations keep the jobs destination and foreign-owner claims never write or receive a destination', async () => {
  proposal = { ...proposal, kind: 'delete_job', job_id: 'job-a', record: null };
  const own = await lineAssistantCommand(user(owner), { action: 'confirm', proposalId });
  assert.ok(uris(own).includes('https://line-confirm.example.test/jobs'));
  const foreign = await lineAssistantCommand(user(other), { action: 'confirm', proposalId });
  assert.equal(writes.length, 1);
  assert.deepEqual(uris(foreign), []);
  assert.ok(JSON.stringify(foreign).includes('หมดเวลา'));
});

// Owner, 2026-11-06: a receipt sent in LINE is read into a card; confirming that card attaches the file to its record.
test('a card prepared from a file sent in LINE gets the file attached when confirmed; other cards never look', async () => {
  proposal = { ...proposal, kind: 'edit_expense', job_id: 'expense-a', record: { id: 'expense-a', name: 'ค่าเน็ต', amount: 599, category: 'อื่น ๆ', date: '2026-11-06' } };
  const file = '11111111-2222-4333-8444-555555555555';
  const calls: unknown[] = [];
  const links = {
    take: async (userId: string, id: string) => { calls.push(['take', userId, id]); return file; },
    attach: async (userId: string, fileId: string, done: { kind: string; recordId?: string }) => { calls.push(['attach', userId, fileId, done.kind, done.recordId]); return 'ค่าเน็ต'; },
  };
  const fromFile = { ...user(owner), notif_settings: { lineFileProposals: { [proposalId]: { fileId: file, at: '2026-11-06T08:00:00Z' } } } } as UserRow;
  const card = await lineAssistantCommand(fromFile, { action: 'confirm', proposalId }, links as any);
  assert.deepEqual(calls, [['take', owner, proposalId], ['attach', owner, file, 'edit_expense', 'expense-a']]);
  assert.ok(JSON.stringify(card).includes('แนบกับ ค่าเน็ต ในคลังเอกสารแล้ว'));
  // A card with no file never looks.
  calls.length = 0;
  await lineAssistantCommand(user(owner), { action: 'confirm', proposalId }, links as any);
  assert.deepEqual(calls, []);
});

// Owner, 2026-12-13: a confirmed job is reminded on its delivery day without being asked, and "ก็โอเค" to two cards:
// เพิ่มงานแล้ว, then the reminder capsule (design C) with แก้ไขเวลา; the done card no longer repeats the reminder line.
test('a confirmed new job with a reminder comes as เพิ่มงานแล้ว, then the reminder capsule with แก้ไขเวลา', async () => {
  const job = { id: 'job-orn', name: 'ORN Thngthai', client: 'ปล่อยจอย', type: 'ตัดต่อ', value: 1500, received: 0, pending: 1500, status: 'pending', creditTerm: 0,
    postDate: '2026-12-15', startDate: '2026-12-13', isPosted: false, payDate: '2026-12-15', note: '', whtRate: 0, whtAmount: 0, excludeHolidays: false, installments: [],
    paymentStatus: 'unpaid', remindAt: '2026-12-15', remindTime: '09:00', remindKind: 'deliver' };
  proposal = { ...proposal, kind: 'add_job', job_id: 'job-orn', base_version: null, record: job, title: 'เพิ่มงานใหม่ 1 งาน',
    changes: [{ label: 'งาน', value: 'ORN Thngthai' }, { label: 'เตือนส่งงานใน LINE', value: '15 ธ.ค. 2569 เวลา 09:00 น. (ตั้งให้อัตโนมัติ)' }] };
  // A job's confirm also looks for the account's Google sheet (none here) and its role.
  const mocked = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname.endsWith('/cashflow_private_state') || url.pathname.endsWith('/cashflow_user_roles')) return json([]);
    return mocked(input, init);
  }) as typeof fetch;
  const messages = await lineAssistantCommand(user(owner), { action: 'confirm', proposalId }) as any[];
  assert.equal(messages.length, 2);
  const [done, capsule] = messages.map(message => JSON.stringify(message));
  assert.doesNotMatch(done, /เตือนใน LINE/, 'the reminder is the capsule\'s, not a line on the done card');
  assert.match(capsule, /"data":"jrem:time:job-orn"/);
  assert.match(capsule, /"text":"09:00","size":"xl"/);
  assert.match(capsule, /"text":"ORN Thngthai"/);
  // An edit that does not touch the reminder gets the done card alone.
  proposal = { ...proposal, kind: 'edit_job', base_version: 1, title: 'แก้ไขงาน', changes: [{ label: 'งาน', value: 'ORN Thngthai' }, { label: 'ชื่อใหม่', value: 'ORN' }] };
  assert.equal((await lineAssistantCommand(user(owner), { action: 'confirm', proposalId })).length, 1);
});
