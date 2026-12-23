// Owner, 2026-12-13: "เวลาที่กูยืนยันงานไปสักงานหนึ่ง มึงควรแจ้งกูไปเบสิกเลย ... ถ้าไม่ตั้งก็เตือนในวันที่ต้องส่งงานจริงๆ เป็นเวลา
// 9 โมง ... ถ้าลูกค้าบอกเองและตั้งนาฬิกาเองก็ให้เปลี่ยนเวลาเองได้โดยการบอกมึง". A new job with a delivery day is reminded that
// day at 09:00 without being asked; a time the person gives wins; a reminder-only edit saves at once with its own card.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createToolbox, type Proposal, type ToolContext } from '../backend/src/ai/tools.js';
import { findDeliveriesDue } from '../shared/dueJobs.js';
import type { UserRow } from '../backend/src/services/lineAssistant.js';
import type { AssistantCard } from '../backend/src/ai/types.js';

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

// 2026-12-13 03:50 Bangkok.
const NOW = new Date('2026-12-12T20:50:00Z');
const job = (over: Record<string, unknown> = {}) => ({ id: 'job-orn', name: 'ORN Thngthai', client: 'ปล่อยจอย', type: 'ตัดต่อ', value: 1500, received: 0, pending: 1500,
  status: 'pending', isPosted: false, postDate: '2026-12-15', payDate: '2026-12-15', creditTerm: 0, whtRate: 0, whtAmount: 0, ...over });

function fixture(options: { channel?: 'app' | 'line'; lineUserId?: string | null; tier?: 'free' | 'plus' | 'pro'; jobs?: Record<string, unknown>[] } = {}) {
  const proposals: Proposal[] = [];
  const context: ToolContext = {
    user: { user_id: 'owner', jobs: options.jobs ?? [], statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], settings: {},
      notif_settings: options.lineUserId === null ? {} : { lineUserId: options.lineUserId ?? 'U1' } } as unknown as ToolContext['user'],
    proposals: { async save(proposal) { proposals.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: options.channel ?? 'line',
    reminderTier: async () => options.tier ?? 'pro',
  };
  const run = (name: string, args: Record<string, unknown>) => createToolbox(context)({ id: 'call', name, args });
  return { run, proposals };
}
const addArgs = { name: 'ORN Thngthai', value: 1500, client: 'ปล่อยจอย', delivered: false, delivery_date: '2026-12-15', payment_status: 'unpaid', credit_term_days: 0, wht_rate: 0 };

test('a new job with a delivery day is reminded that day at 09:00 without being asked, and the card says so', async () => {
  const f = fixture();
  const outcome = await f.run('propose_add_job', addArgs);
  const result = outcome.result as Record<string, unknown>;
  assert.equal(result.ok, true, JSON.stringify(result));
  const record = f.proposals[0].record as Record<string, unknown>;
  assert.deepEqual([record.remindAt, record.remindTime, record.remindKind], ['2026-12-15', '09:00', 'deliver']);
  const row = f.proposals[0].changes.find(change => change.label === 'เตือนส่งงานใน LINE');
  assert.match(String(row?.value), /15 ธ\.ค\. 2569 เวลา 09:00 น\. \(ตั้งให้อัตโนมัติ\)/);
  assert.ok(!f.proposals[0].changes.some(change => change.label === 'เตือนเรื่อง'), 'no extra row');
  assert.match(String(result.delivery_reminder), /09:00/);
});

test('a time the person gives wins; delivered work, no delivery day, no LINE or a full month set nothing, the last two saying why', async () => {
  const own = fixture();
  await own.run('propose_add_job', { ...addArgs, remind_date: '2026-12-15', remind_time: '07:30' });
  assert.equal((own.proposals[0].record as Record<string, unknown>).remindTime, '07:30');
  assert.ok(!own.proposals[0].changes.some(change => /ตั้งให้อัตโนมัติ/.test(change.value)));

  const delivered = fixture();
  await delivered.run('propose_add_job', { ...addArgs, delivered: true, delivery_date: '2026-12-12', payment_status: 'unpaid' });
  assert.equal((delivered.proposals[0].record as Record<string, unknown>).remindTime ?? null, null);

  const noDay = fixture();
  await noDay.run('propose_add_job', { ...addArgs, delivery_date: undefined });
  assert.equal((noDay.proposals[0].record as Record<string, unknown>).remindTime ?? null, null);

  const noLine = fixture({ channel: 'app', lineUserId: null });
  await noLine.run('propose_add_job', addArgs);
  assert.equal((noLine.proposals[0].record as Record<string, unknown>).remindTime ?? null, null);
  assert.equal(noLine.proposals[0].changes.find(change => change.label === 'เตือนส่งงานใน LINE')?.value, 'ไม่ได้ตั้ง (บัญชียังไม่ได้เชื่อม LINE)');
  assert.equal((noLine.proposals[0].record as Record<string, unknown>).remindAt ?? null, null, 'nothing half-set');

  const full = fixture({ tier: 'free', jobs: [1, 2, 3, 4, 5].map(n => job({ id: `j${n}`, remindAt: '2026-12-20', remindTime: '10:00' })) });
  await full.run('propose_add_job', addArgs);
  assert.equal(full.proposals[0].changes.find(change => change.label === 'เตือนส่งงานใน LINE')?.value, 'ไม่ได้ตั้ง (โควต้าเตือนเดือนนี้ครบ)');
});

test('moving the delivery day moves its delivery reminder; a reminder set for something else stays', async () => {
  const f = fixture({ jobs: [job({ remindAt: '2026-12-15', remindTime: '09:00', remindKind: 'deliver' })] });
  await f.run('propose_edit_job', { job_id: 'job-orn', delivery_date: '2026-12-18' });
  assert.deepEqual([(f.proposals[0].record as Record<string, unknown>).remindAt, (f.proposals[0].record as Record<string, unknown>).remindTime], ['2026-12-18', '09:00']);
  const other = fixture({ jobs: [job({ remindAt: '2026-12-14', remindTime: '20:00', remindKind: 'other', remindNote: 'โทรหาลูกค้า' })] });
  await other.run('propose_edit_job', { job_id: 'job-orn', delivery_date: '2026-12-18' });
  assert.equal((other.proposals[0].record as Record<string, unknown>).remindAt, '2026-12-14');
});

test('the morning delivery push leaves out work whose own reminder comes today, so it is never said twice', () => {
  const now = new Date('2026-12-15T00:30:00Z');
  const list = findDeliveriesDue([job({ remindAt: '2026-12-15', remindTime: '09:00', remindKind: 'deliver' }) as never, job({ id: 'plain', name: 'อีกงาน' }) as never], now);
  assert.deepEqual(list.map(item => item.id), ['plain']);
});

test('LINE: the saved job says when เลขา will remind; แก้ไขเวลา on a job\'s reminder card is its own picker and command', async () => {
  const { appointmentSetMessage, lineJobReminderTimeCommand } = await import('../backend/src/ai/lineAppointmentCard');
  const { lineEventCommand } = await import('../backend/src/handlers/line-webhook');
  const info = { id: 'job-orn', jobId: 'job-orn', title: 'ORN Thngthai', date: '2026-12-15', start: '09:00', remindAt: '2026-12-15', remindTime: '09:00', about: 'ส่งงาน' };
  const all = JSON.stringify(appointmentSetMessage([info]));
  assert.match(all, /"data":"jrem:time:job-orn"/);
  assert.match(all, /"text":"ORN Thngthai"/);
  assert.match(all, /"label":"เปิดตารางงาน"/);
  const tap = lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data: 'jrem:time:job-orn', params: { datetime: '2026-12-15T13:00' } } } as never);
  assert.equal(tap, 'เปลี่ยนเวลาเตือนงานเลขา job-orn 2026-12-15T13:00');
  const moved = await lineJobReminderTimeCommand({ user_id: 'u1' } as UserRow, { jobId: 'job-orn', date: '2026-12-15', time: '13:00' }, { move: async () => ({ ...info, start: '13:00', remindTime: '13:00' }) });
  assert.match(JSON.stringify(moved), /เปลี่ยนเวลาแล้ว.*"text":"13:00","size":"xl"/);
});

test('LINE: a job reminder saved at once shows the reminder card, not "ตั้งเตือนเรียบร้อย" beside a card that still waits', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const card = { kind: 'confirm', id: 'p_00000001-0000-4000-8000-000000000000', title: 'แก้ไขงาน', changes: [{ label: 'งาน', value: 'ORN Thngthai' }, { label: 'เตือนใน LINE', value: '15 ธ.ค. 2569 เวลา 09:00 น.' }],
    status: 'applied', path: '/jobs?job=job-orn', saved: { kind: 'reminder', name: 'ORN Thngthai', ref: 'job_id=job-orn' },
    appointment: { id: 'job-orn', jobId: 'job-orn', title: 'ORN Thngthai', date: '2026-12-15', start: '09:00', remindAt: '2026-12-15', remindTime: '09:00', about: 'ส่งงาน' } } as AssistantCard;
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ฝากเตือนส่งงานด้วยนะ', [], {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' }, db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }), rateLimit: async () => undefined, consented: async () => true,
    run: (async () => ({ text: 'ตั้งเตือนให้แล้วครับ', cards: [card], route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async () => 'Abcdefghijklmnopqrstuv', saveGroup: async () => undefined,
  }))!;
  const all = JSON.stringify(answer.messages);
  assert.match(all, /jrem:time:job-orn/);
  assert.doesNotMatch(all, /ai:confirm/);
  assert.equal(answer.proposalIds, undefined);
});
