import test from 'node:test';
import assert from 'node:assert/strict';

// Owner, 2026-12-15: "ฝากทำให้น้องกระรอกเก็บไฟล์ทวิ 50 ด้วยนะ ตอนนี้เหมือนน้องจะอ่านแค่บันทึกงาน พอส่งไฟล์ pdf ไปน้องไม่ยอมเก็บ"; "ถ้ามีอันไหน
// ที่ใกล้เคียงกันแค่อันเดียวก็จับคู่เลย หรือถ้ามี 2 อันก็จะเอามาถามว่าอันไหน ... ถ้าไม่มีอันไหนที่ใกล้เคียงกัน ก็ถาม". A ใบ 50 ทวิ sent in
// LINE (a PDF or a picture): the short read copies what it says, code finds its job, and the file is kept as that job's
// certificate, or the jobs it may belong to are offered. Every person, company and amount here is made up.

Object.assign(process.env, { SUPABASE_URL: 'https://linecert.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test-admin', APP_URL: process.env.APP_URL || 'https://krarok.com' });
const { matchCert } = await import('../backend/src/ai/wht50Match');
const { parseSlipRead, slipFast, slipInstructions, CERT_TEXT } = await import('../backend/src/ai/slipFast');
const { handleLineFileMessage, handleLineImageSetPart } = await import('../backend/src/services/lineVaultChat');
const { certAskCard, certAskText, certKeptCard, settleCerts } = await import('../backend/src/services/lineCerts');
const { decodeVaultAction, vaultChooseCard } = await import('../backend/src/services/lineVaultChat');
const { handleMessage } = await import('../backend/src/ai/service');
const { aiConfig } = await import('../backend/src/ai/config');

const USER = '00000000-0000-4000-8000-000000000088';
const fileId = (n: number) => `22222222-3333-4444-8555-00000000000${n}`;
const pdf = () => Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64)]);
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);

// Jobs as the account keeps them (the newest last). Paid ones have the money in; `pending` 0 and paid.
const job = (id: string, name: string, client: string, value: number, over: Record<string, unknown> = {}) => ({ id, name, client, value, whtRate: 3, received: Math.round(value * 0.97 * 100) / 100, pending: 0,
  paymentStatus: 'paid', payDate: '2026-11-20', depositDate: null, installments: null, ...over });
const logo = job('j-logo', 'โลโก้ร้านกาแฟ', 'บริษัท กาแฟดี จำกัด', 10000);
const post = job('j-post', 'โพสต์เพจ 10 ชิ้น', 'บริษัท ขนมอร่อย จำกัด', 6000);
const photo = job('j-photo', 'ถ่ายรูปสินค้า', 'บริษัท ขนมอร่อย จำกัด', 10000, { payDate: '2026-12-05' });
const plain = job('j-plain', 'สอนวาดรูป', 'คุณเอ', 4000, { whtRate: 0, received: 4000 });
const cert = (over: Record<string, unknown> = {}) => ({ payer: 'บริษัท กาแฟดี จำกัด', paid: 10000, tax: 300, date: '2026-11-20', ...over });
const held = (jobId: string) => ({ id: fileId(9), kind: 'wht50', jobId, jobName: null, client: null, fileName: 'เก่า.pdf', mimeType: 'application/pdf', sizeBytes: 1, createdAt: '2026-11-21T00:00:00Z' });

test('which job a certificate belongs to: one that fits is the job; several are asked; none asks with the jobs still waiting', () => {
  // One job to the baht.
  assert.deepEqual(matchCert(cert({ paid: 6000, tax: 180, payer: 'บจก. ขนมอร่อย' }), [logo, post, plain] as never), { how: 'sure', job: post, near: false });
  // Two jobs of the same amount: the payer's own is the one.
  assert.deepEqual(matchCert(cert(), [logo, photo] as never), { how: 'sure', job: logo, near: false });
  // Two of the same amount and the same client: the month the money came in tells them apart.
  const nov = job('j-nov', 'ดูแลเพจ พ.ย.', 'บริษัท กาแฟดี จำกัด', 10000, { payDate: '2026-11-28' });
  const dec = job('j-dec', 'ดูแลเพจ ธ.ค.', 'บริษัท กาแฟดี จำกัด', 10000, { payDate: '2026-12-10' });
  assert.deepEqual(matchCert(cert({ date: '2026-12-10' }), [nov, dec] as never), { how: 'sure', job: dec, near: false });
  // ...and the one that holds a certificate already steps back for the one that does not.
  assert.deepEqual(matchCert(cert({ date: null }), [nov, dec] as never, [held('j-nov')] as never), { how: 'sure', job: dec, near: false });
  // Nothing tells them apart: asked, both offered.
  const asked = matchCert(cert({ date: null, payer: '' }), [nov, dec] as never);
  assert.equal(asked.how, 'ask');
  assert.deepEqual(asked.how === 'ask' && [asked.reason, asked.jobs.map(item => item.id)], ['several', ['j-nov', 'j-dec']]);
  // Close but not to the baht, one job: kept with it and said to be close.
  assert.deepEqual(matchCert(cert({ paid: 9800, tax: 294, payer: '' }), [logo, post] as never), { how: 'sure', job: logo, near: true });
  // A value saved with VAT in it: the tax to the baht and the amount close is the job, to the baht.
  assert.deepEqual(matchCert(cert({ paid: 10000, tax: 300, payer: '' }), [job('j-vat', 'งานรวม VAT', 'คุณบี', 10700, { whtAmount: 300 }), post] as never).how, 'sure');
  // An installment's certificate finds the job by the installment.
  const parts = job('j-parts', 'เว็บไซต์', 'บริษัท เว็บ จำกัด', 50000, { installments: [{ amount: 20000, status: 'paid', paidAt: '2026-11-01' }, { amount: 30000, status: 'pending' }] });
  assert.deepEqual(matchCert(cert({ paid: 20000, tax: 600, payer: '' }), [parts, logo] as never), { how: 'sure', job: parts, near: false });
  // Only the tax is readable.
  assert.deepEqual(matchCert(cert({ paid: null, tax: 180, payer: '' }), [logo, post] as never), { how: 'sure', job: post, near: false });
  // The only one that fits holds a certificate already, from another month: asked, never stacked on it silently.
  const again = matchCert(cert({ date: '2026-12-20' }), [logo, post] as never, [held('j-logo')] as never);
  assert.deepEqual(again.how === 'ask' && [again.reason, again.jobs.map(item => item.id)], ['has', ['j-logo']]);
  // Nothing fits: the jobs with withholding and no certificate, the payer's own first, the newest first; then the others.
  const none = matchCert(cert({ paid: 77777, tax: 2333.31, payer: 'บริษัท ขนมอร่อย จำกัด' }), [logo, post, photo, plain] as never, [held('j-logo')] as never);
  assert.deepEqual(none.how === 'ask' && [none.reason, none.jobs.map(item => item.id)], ['none', ['j-photo', 'j-post', 'j-plain', 'j-logo']]);
  // A job without withholding never takes a certificate by itself, even to the baht.
  assert.equal(matchCert(cert({ paid: 4000, tax: 120, payer: 'คุณเอ' }), [plain] as never).how, 'ask');
  // No job at all.
  assert.deepEqual(matchCert(cert(), []), { how: 'ask', jobs: [], reason: 'none' });
});

const usage = { inputTokens: 1800, cachedInputTokens: 0, outputTokens: 140, thinkingTokens: 0 };
const certJson = (over: Record<string, unknown> = {}) => JSON.stringify({ is_slip: false, money_document: true, bank_app: false, amount: 10000, date: '2026-11-20',
  sender_name: 'บริษัท กาแฟดี จำกัด', sender_bank: '', sender_last4: '', receiver_name: 'นาย สมชาย ใจดี', receiver_bank: '', receiver_last4: '',
  reference: '', memo: '', category: 'อื่นๆ', wht_cert: true, wht_tax: 300, ...over });
const provider = (text: string) => ({ name: 'anthropic', run: async () => ({ provider: 'anthropic', model: 'claude-sonnet-5-5', text, usage, toolCalls: [], cards: [], steps: 1 }) }) as never;
const account = (jobs: unknown[] = [logo, post]) => ({ user_id: 'u1', jobs, expenses: [], goals: [], settings: {}, statuses: [], notif_settings: {}, issuer_profile: { name: 'สตูดิโอตัวอย่าง', bankAccountName: 'นาย สมชาย ใจดี' } }) as never;
const readCert = (text: string, over: Record<string, unknown> = {}) => slipFast({ user: account(), accountName: 'สมชาย', file: { name: 'ทวิ.pdf', mimeType: 'application/pdf', data: 'AAAA' } as never, apiKey: 'k', model: 'claude-sonnet-5-5', tokenUsd: 0.004,
  now: new Date('2026-12-15T03:00:00Z'), provider: provider(text), execute: async () => { throw new Error('nothing is prepared from a certificate'); }, cert: true, ...over } as never);

test('the short read: a ใบ 50 ทวิ is copied, not prepared; only in LINE, only with something to match by', async () => {
  assert.match(slipInstructions(['อื่นๆ'], '2026-12-15'), /"wht_cert":boolean,"wht_tax":number\|null/);
  assert.match(slipInstructions(['อื่นๆ'], '2026-12-15'), /50 ทวิ/);
  const parsed = parseSlipRead(certJson({ wht_tax: '300.00' }))!;
  assert.equal(parsed.wht_cert, true);
  assert.equal(parsed.wht_tax, 300);
  // Never both: a slip stays a slip; a read without the new keys is not a certificate.
  assert.equal(parseSlipRead(certJson({ is_slip: true }))!.wht_cert, false);
  const old = JSON.parse(certJson()); delete old.wht_cert; delete old.wht_tax;
  assert.deepEqual([parseSlipRead(JSON.stringify(old))!.wht_cert, parseSlipRead(JSON.stringify(old))!.wht_tax], [false, null]);

  const out = await readCert(certJson());
  assert.deepEqual(out.cert, { payer: 'บริษัท กาแฟดี จำกัด', paid: 10000, tax: 300, date: '2026-11-20' });
  assert.equal(out.reply?.text, CERT_TEXT);
  assert.equal(out.reply?.cards.length, 0);
  assert.equal(out.reply?.routing?.reason, 'wht50_cert');
  assert.deepEqual(out.reply?.certs, [{ at: 0, payer: 'บริษัท กาแฟดี จำกัด', paid: 10000, tax: 300, date: '2026-11-20' }]);
  assert.ok(out.costUsd > 0 && out.reply!.tokens >= 1, 'the read is charged as any other');
  // A date it cannot have is left out; the rest still finds the job.
  assert.equal((await readCert(certJson({ date: '2027-01-05' }))).cert?.date, null);
  // The app's chat: เลขา reads it as before.
  const app = await readCert(certJson(), { cert: false });
  assert.deepEqual([app.reply, app.cert], [null, undefined]);
  // Nothing to match by.
  assert.equal((await readCert(certJson({ amount: null, wht_tax: null }))).reply, null);
  // An account with no job yet: เลขา prepares one, and LINE still learns the file is a certificate.
  const empty = await readCert(certJson(), { user: account([]) });
  assert.equal(empty.reply, null);
  assert.equal(empty.cert?.paid, 10000);
});

function lineDeps(over: Record<string, unknown> = {}, jobs: unknown[] = [logo, post, photo]) {
  const calls: string[] = [];
  const parts = new Map<number, unknown>();
  let claimed = false;
  return { calls, deps: {
    owner: async () => ({ user: { user_id: USER, notif_settings: {}, jobs }, auth: { id: USER } }),
    read: async () => pdf(),
    store: async (_s: unknown, _a: unknown, _b: Buffer, meta: { fileName: string; kind: string; jobId: string }) => {
      calls.push(`store:${meta.kind}:${meta.jobId}`);
      const n = Number(meta.fileName.match(/\d+$/)?.[0] ?? 1);
      return { id: fileId(n), fileName: meta.fileName };
    },
    remember: async (_u: string, file: string, ids: string[]) => { calls.push(`remember:${file.slice(-1)}:${ids.length}`); },
    saveHistory: async (_u: unknown, said: string, answer: string) => { calls.push(`history:${said}=>${answer}`); },
    rateLimit: async () => undefined,
    vaultFiles: async () => [],
    attachCert: async (_u: string, file: string, target: { id: string }) => { calls.push(`attach:${file.slice(-1)}>${target.id}`); return true; },
    markCert: async (_u: string, file: string) => { calls.push(`mark:${file.slice(-1)}`); },
    saveSlips: async (_u: string, all: unknown[]) => ({ saved: [], rest: all, repeats: [] }),
    note: async (_u: string, _g: string, index: number, part: unknown) => { parts.set(index, part); return new Map(parts); },
    claim: async () => { const first = !claimed; claimed = true; return first; },
    finish: async () => undefined,
    drop: async () => undefined,
    link: async () => undefined,
    saveGroup: async () => undefined,
    ...over,
  } as any };
}
const certAnswer = (certs: unknown[], text = CERT_TEXT) => async () => ({ messages: [{ type: 'text', text }], text, reply: { text, cards: [] }, certs });

test('LINE, a PDF of a ใบ 50 ทวิ, one job fits: kept as that job\'s certificate at once, said on the file, with เปลี่ยนงาน', async () => {
  const { deps, calls } = lineDeps({ answer: certAnswer([{ at: 0, ...cert({ paid: 6000, tax: 180, payer: 'บริษัท ขนมอร่อย จำกัด' }) }]) });
  const reply = await handleLineFileMessage('Uline', { id: '900001', type: 'file', fileName: 'ทวิ-ขนมอร่อย.pdf', quoteToken: 'QuoteTok_456' }, 'token', deps) as any[];
  assert.ok(calls.includes('store:other:line-pending'), 'held first, like any file');
  assert.ok(calls.includes('attach:1>j-post'), calls.join(' | '));
  assert.deepEqual(reply.map(message => message.type), ['text', 'flex']);
  assert.deepEqual([reply[0].text, reply[0].quoteToken], ['✅ เก็บใบ 50 ทวิเรียบร้อย!', 'QuoteTok_456']);
  const card = JSON.stringify(reply[1]);
  assert.match(card, /แนบเอกสารเรียบร้อย/);
  assert.match(card, /ใบ 50 ทวิ · โพสต์เพจ 10 ชิ้น/);
  assert.match(card, /฿6,000/);
  assert.match(card, /฿180/);
  assert.match(card, new RegExp(`"vault:more:wht50:${fileId(1)}:j-post"`), 'เปลี่ยนงาน: the other jobs, without this one');
  assert.doesNotMatch(card, /เก็บและแนบกับงานนี้|ยืนยันบันทึก/, 'no button to press first, no job card');
  assert.ok(calls.some(call => call.startsWith('history:[ส่งไฟล์] ทวิ-ขนมอร่อย.pdf=>[เก็บใบ 50 ทวิแล้ว:') && call.includes('แนบกับงาน โพสต์เพจ 10 ชิ้น')), calls.join(' | '));
  assert.ok(!calls.some(call => call.startsWith('mark:')));
});

test('LINE, two jobs fit: the question on the file, then ONE card with a button per job; nothing is kept until one is tapped', async () => {
  const twin = job('j-twin', 'โลโก้ร้านชา', 'คุณชา', 10000);
  const { deps, calls } = lineDeps({ answer: certAnswer([{ at: 0, ...cert({ payer: '', date: null }) }]) }, [logo, twin, post]);
  const reply = await handleLineFileMessage('Uline', { id: '900002', type: 'file', fileName: 'ทวิ.pdf', quoteToken: 'QuoteTok_789' }, 'token', deps) as any[];
  assert.ok(!calls.some(call => call.startsWith('attach:')), 'not kept yet');
  assert.deepEqual(reply.map(message => message.type), ['text', 'flex']);
  assert.deepEqual([reply[0].text, reply[0].quoteToken], ['ใบ 50 ทวิ ยอด ฿10,000 ตรงกับ 2 งาน เป็นของงานไหนครับ', 'QuoteTok_789']);
  const card = JSON.stringify(reply[1]);
  for (const id of ['j-logo', 'j-twin']) assert.match(card, new RegExp(`vault:attach:wht50:${fileId(1)}:${id}`));
  assert.doesNotMatch(card, /j-post/, 'only the jobs that fit');
  assert.match(card, new RegExp(`"vault:more:wht50:${fileId(1)}:j-logo:j-twin"`), 'งานอื่น: without the two already offered');
  assert.match(card, new RegExp(`vault:drop:other:${fileId(1)}`), 'ไม่เก็บ');
  assert.ok(calls.some(call => call.includes('รอเลือกงานบนการ์ด')));
});

test('LINE, no job fits: asked which job, with the jobs still waiting for a certificate; without a quote token the words still come', async () => {
  const { deps } = lineDeps({ answer: certAnswer([{ at: 0, ...cert({ paid: 45000, tax: 1350, payer: 'บริษัท ใหม่ จำกัด' }) }]) });
  const reply = await handleLineFileMessage('Uline', { id: '900003', type: 'image' }, 'token', { ...deps, read: async () => jpeg() }) as any[];
  assert.equal(reply[0].text, 'ยังไม่พบงานที่ยอดตรงกับใบ 50 ทวิ นี้ ยอด ฿45,000 เป็นของงานไหนครับ');
  assert.equal(reply[0].quoteToken, undefined);
  const card = JSON.stringify(reply[1]);
  for (const id of ['j-photo', 'j-post', 'j-logo']) assert.match(card, new RegExp(`vault:attach:wht50:${fileId(1)}:${id}`));
  // Many jobs and none fits: the three most likely only, so the card stays short; งานอื่น opens the rest.
  const many = [1, 2, 3, 4, 5, 6].map(n => job(`j-m${n}`, `งานที่ ${n}`, 'คุณเอ', 1000 * n));
  const long = lineDeps({ answer: certAnswer([{ at: 0, ...cert({ paid: 45000, tax: 1350, payer: '' }) }]) }, many);
  const tall = JSON.stringify((await handleLineFileMessage('Uline', { id: '900005', type: 'file', fileName: 'ทวิ.pdf' }, 'token', long.deps) as any[])[1]);
  assert.equal(tall.match(/vault:attach:wht50/g)?.length, 3);
  assert.match(tall, new RegExp(`"vault:more:wht50:${fileId(1)}:j-m6:j-m5:j-m4"`), 'งานอื่น leaves out the three shown');
});

test('LINE, an account with no job: เลขา\'s card adds one from the certificate, and the held file is marked a ใบ 50 ทวิ for it', async () => {
  const PROPOSAL = 'p_aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
  const jobCard = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มงาน', changes: [{ label: 'งาน', value: 'ค่าบริการ' }] };
  const { deps, calls } = lineDeps({ answer: async () => ({ messages: [{ type: 'text', text: 'ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย' }, { type: 'flex', altText: 'เพิ่มงาน', contents: {} }],
    text: 'ไฟล์นี้คือหนังสือรับรอง', proposalIds: [PROPOSAL], reply: { text: 'ไฟล์นี้คือหนังสือรับรอง', cards: [jobCard] }, certs: [{ at: 0, ...cert() }] }) }, []);
  const reply = await handleLineFileMessage('Uline', { id: '900004', type: 'file', fileName: 'ทวิ.pdf' }, 'token', deps) as any[];
  assert.ok(calls.includes('mark:1'), calls.join(' | '));
  assert.ok(!calls.some(call => call.startsWith('attach:')));
  assert.ok(calls.includes('remember:1:1'), 'the card remembers the file, as before');
  assert.match(JSON.stringify(reply), /กดยืนยันแล้วผมเก็บไฟล์นี้ในคลังเอกสารและแนบกับรายการให้/);
});

test('a job\'s file keeps the kind it was held as when its card is confirmed (a marked certificate stays ใบ 50 ทวิ)', async () => {
  const { getSupabaseAdmin } = await import('../backend/src/config/supabase');
  const links = await import('../backend/src/services/lineFileLinks');
  const updates: Record<string, unknown>[] = [];
  const admin = getSupabaseAdmin() as any;
  const original = admin.from;
  admin.from = (table: string) => {
    const chain: any = { select: () => chain, eq: () => chain, in: async () => ({ data: [{ id: 'job-1', data: { name: 'ค่าบริการ', client: 'บริษัท กาแฟดี จำกัด' } }, { id: 'exp-1', data: { name: 'ค่ากาแฟ' } }] }),
      update: (patch: Record<string, unknown>) => { updates.push({ table, ...patch }); return { eq: () => ({ eq: () => ({ select: async () => ({ data: [{ id: fileId(1) }], error: null }) }) }) }; } };
    return chain;
  };
  try {
    await links.attachFilesToRecords(USER, [{ fileId: fileId(1), done: { kind: 'add_job', jobId: 'job-1' } }, { fileId: fileId(2), done: { kind: 'add_expense', recordId: 'exp-1' } }]);
  } finally { admin.from = original; }
  assert.deepEqual(updates, [
    { table: 'cashflow_vault_files', job_id: 'job-1', job_name: 'ค่าบริการ', client: 'บริษัท กาแฟดี จำกัด' },
    { table: 'cashflow_vault_files', kind: 'expense', job_id: 'exp-1', job_name: 'ค่ากาแฟ', client: null },
  ]);
});

test('several pictures at once, all certificates: each to its own job, two of one amount to two jobs, one card for those kept', async () => {
  const twin = job('j-twin', 'โลโก้ร้านชา', 'บริษัท กาแฟดี จำกัด', 10000);
  const attached: string[] = [];
  const items = [1, 2, 3].map(n => ({ cert: cert(n === 3 ? { paid: 999, tax: 29.97, payer: '' } : { date: null }), fileId: fileId(n), fileName: `รูปจาก LINE ${n}` }));
  const settled = await settleCerts(USER, [logo, twin, post] as never, items, { vaultFiles: async () => [], attachCert: async (_u, file, target) => { attached.push(`${file.slice(-1)}>${target.id}`); return true; } });
  // The first cannot tell the two apart and is asked; nothing is guessed for the third either.
  assert.deepEqual(settled!.map(outcome => ('kept' in outcome ? outcome.kept.id : outcome.ask.reason)), ['several', 'several', 'none']);
  assert.equal(attached.length, 0);
  // With the month on them, each goes to its own job; the second finds the first already taken.
  const dated = [{ ...items[0], cert: cert({ date: '2026-11-20' }) }, { ...items[1], cert: cert({ date: '2026-11-20' }) }];
  const two = await settleCerts(USER, [logo, job('j-same', 'โลโก้ร้านชา', 'บริษัท กาแฟดี จำกัด', 10000)] as never, dated,
    { vaultFiles: async () => [held('j-logo')] as never, attachCert: async (_u, file, target) => { attached.push(`${file.slice(-1)}>${target.id}`); return true; } });
  assert.deepEqual(attached, ['1>j-same'], 'the job with no certificate first');
  assert.deepEqual(two!.map(outcome => ('kept' in outcome ? outcome.kept.id : outcome.ask.reason)), ['j-same', 'several']);
  // No job at all: null, เลขา reads it as before. A write that fails: asked, with that job to tap.
  assert.equal(await settleCerts(USER, [], items, { vaultFiles: async () => [] }), null);
  const failed = await settleCerts(USER, [post] as never, [{ cert: cert({ paid: 6000, tax: 180 }), fileId: fileId(1), fileName: 'ทวิ.pdf' }], { vaultFiles: async () => [], attachCert: async () => false });
  assert.deepEqual('ask' in failed![0] && failed![0].ask.jobs.map(item => item.id), ['j-post']);

  // In LINE: three pictures, all certificates read the short way.
  const setEvent = (index: number) => ({ id: `90010${index}`, type: 'image', imageSet: { id: 'CERTSET0001', index, total: 3 } });
  const answers = [{ at: 0, ...cert({ paid: 6000, tax: 180, payer: 'บริษัท ขนมอร่อย จำกัด' }) }, { at: 1, ...cert() }, { at: 2, ...cert({ paid: 51000, tax: 1530, payer: '' }) }];
  const { deps, calls } = lineDeps({ read: async () => jpeg(), answer: certAnswer(answers) });
  assert.deepEqual(await handleLineImageSetPart('U', setEvent(1), 't', deps), []);
  assert.deepEqual(await handleLineImageSetPart('U', setEvent(2), 't', deps), []);
  const out = await handleLineImageSetPart('U', setEvent(3), 't', deps) as any[];
  assert.ok(calls.includes('attach:1>j-post') && calls.includes('attach:2>j-logo'), calls.join(' | '));
  assert.deepEqual(out.map(message => message.type), ['flex', 'flex'], 'one card for the two kept, one asking about the third; no "รูปที่ไม่ได้บันทึก" line');
  assert.match(JSON.stringify(out[0]), /ใบ 50 ทวิ · โพสต์เพจ 10 ชิ้น/);
  assert.match(JSON.stringify(out[0]), /ใบ 50 ทวิ · โลโก้ร้านกาแฟ/);
  assert.match(JSON.stringify(out[1]), new RegExp(`vault:attach:wht50:${fileId(3)}:`));
  assert.ok(calls.some(call => call.startsWith('history:[ส่งรูป 3 รูป]') && call.includes('เก็บใบ 50 ทวิแล้ว')));
});

test('the cards: what the certificate says a row each, jobs with a button each, names cut for LINE', () => {
  const long = job('j-long', 'ออกแบบโลโก้และชุดอัตลักษณ์องค์กรฉบับสมบูรณ์', 'บริษัท กาแฟดี จำกัด', 10000);
  const ask = JSON.stringify(certAskCard(fileId(1), 'ทวิ.pdf', cert(), [long, { ...post, id: 'not ok id!' }] as never));
  assert.match(ask, /ผู้จ่ายเงิน/);
  assert.match(ask, /ภาษีที่หักไว้/);
  assert.match(ask, /20 พ.ย. 2569/);
  assert.match(ask, /"label":"ออกแบบโลโก้และชุดอั…"/, 'a button label of 20 characters, LINE shows it whole');
  assert.match(ask, /หัก ณ ที่จ่าย ฿300/);
  assert.doesNotMatch(ask, /not ok id/, 'an id LINE\'s button cannot carry is left out');
  assert.equal(certAskText(cert(), { how: 'ask', jobs: [logo] as never, reason: 'has' }), 'งาน “โลโก้ร้านกาแฟ” มีใบ 50 ทวิแล้ว ใบนี้ ยอด ฿10,000 เป็นของงานไหนครับ');
  assert.match(JSON.stringify(certKeptCard(fileId(1), 'ทวิ.pdf', logo as never, cert(), true)), /ไม่ตรงทุกบาท/);
  // What LINE refuses (and then the chat gets no answer at all): an empty text, a label over 20 characters.
  const odd = [certAskCard(fileId(1), 'ทวิ.pdf', cert({ payer: '  ', paid: null }), [{ ...logo, name: '   ' }, { ...post, name: '🐿️'.repeat(12) }] as never),
    certKeptCard(fileId(1), 'ทวิ.pdf', { ...logo, name: '' } as never, cert({ payer: '' }))];
  const walk = (node: unknown, seen: { texts: string[]; labels: string[] }) => {
    if (Array.isArray(node)) node.forEach(item => walk(item, seen));
    else if (node && typeof node === 'object') {
      const item = node as Record<string, unknown>;
      if (item.type === 'text') seen.texts.push(String(item.text));
      if (typeof item.label === 'string') seen.labels.push(item.label);
      Object.values(item).forEach(value => walk(value, seen));
    }
    return seen;
  };
  const seen = walk(odd, { texts: [], labels: [] });
  assert.ok(seen.texts.every(text => text.trim().length > 0), 'no empty text');
  assert.ok(seen.labels.every(label => label.length >= 1 && label.length <= 20), seen.labels.join(' | '));
  assert.ok(odd.every(card => JSON.stringify(card).length < 30000));
});

test('the whole way through เลขา\'s service: one ใบ 50 ทวิ in LINE comes back as a certificate with no card and no long read', async () => {
  let reads = 0;
  const counting = { name: 'anthropic', run: async () => { reads += 1; return { provider: 'anthropic', model: 'claude-sonnet-5-5', text: certJson(), usage, toolCalls: [], cards: [], steps: 1 }; } } as never;
  const db = {
    async loadAccount() { return { user: account(), versions: {} }; },
    async reserve() { return { ok: true, usedTokens: 0, usedRequests: 0 }; },
    async settle(input: { tokens: number }) { return input.tokens; },
    async usage() { return { tokens: 0, requests: 0 }; },
    async saveProposal() { throw new Error('nothing is prepared from a certificate'); }, async claimProposal() { return null; }, async finishProposal() {}, async cancelProposal() { return false; },
    async applyChanges() { return true; }, async memories() { return []; }, async remember() {},
  };
  const config = aiConfig({ AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', ANTHROPIC_API_KEY: 'k', AI_SMART_MODEL: 'claude-sonnet-5-5', GEMINI_API_KEY: 'g' });
  const plan = { plan: 'pro' as const, tokens: 1650, bucket: '2026-12-01' };
  const reply = await handleMessage(db as never, { config, now: new Date('2026-12-15T03:00:00Z'), providers: { anthropic: counting } } as never, 'u1', plan as never,
    { text: 'ช่วยอ่านไฟล์นี้', channel: 'line', attachments: [{ name: 'ทวิ.pdf', mimeType: 'application/pdf', data: 'JVBERi0xLjcK' }], slipFast: true });
  assert.equal(reads, 1, 'one short read, เลขา is not asked');
  assert.equal(reply.text, CERT_TEXT);
  assert.equal(reply.cards.length, 0);
  assert.deepEqual(reply.certs, [{ at: 0, payer: 'บริษัท กาแฟดี จำกัด', paid: 10000, tax: 300, date: '2026-11-20' }]);
});

test('งานอื่น / เปลี่ยนงาน: the jobs to choose from leave out the ones the card before already showed', () => {
  const F = fileId(1);
  assert.deepEqual(decodeVaultAction(`vault:more:wht50:${F}:j-logo:j-twin`), { step: 'choose', kind: 'wht50', fileId: F, skip: ['j-logo', 'j-twin'] });
  assert.deepEqual(decodeVaultAction(`vault:choose:wht50:${F}`), { step: 'choose', kind: 'wht50', fileId: F }, 'the plain list is as before');
  // Only for a ใบ 50 ทวิ, only ids a button can carry, at most five.
  for (const bad of [`vault:more:contract:${F}:j1`, `vault:more:wht50:${F}`, `vault:more:wht50:${F}:a:b:c:d:e:f`, `vault:more:wht50:${F}:not ok`, `vault:more:wht50:${F}:${'x'.repeat(41)}`]) assert.equal(decodeVaultAction(bad), null, bad);
  const jobs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => ({ id: `j-${id}`, name: `งาน ${id}` }));
  const file = { id: F, fileName: 'ทวิ.pdf' };
  const targets = (card: unknown) => [...JSON.stringify(card).matchAll(/vault:attach:wht50:[0-9a-f-]{36}:(j-[a-g])/g)].map(found => found[1]);
  assert.deepEqual(targets(vaultChooseCard(file, 'wht50', jobs)), ['j-g', 'j-f', 'j-e', 'j-d', 'j-c'], 'the five newest, as before');
  assert.deepEqual(targets(vaultChooseCard(file, 'wht50', jobs, ['j-g', 'j-f', 'j-e'])), ['j-d', 'j-c', 'j-b', 'j-a'], 'the three shown are left out');
  // Every job was shown already: said so, with the page to attach it later; the file is kept either way.
  const none = JSON.stringify(vaultChooseCard(file, 'wht50', jobs.slice(0, 2), ['j-a', 'j-b']));
  assert.match(none, /ยังไม่มีงานอื่นให้เลือก/);
  assert.match(none, /เก็บเป็นใบ 50 ทวิ ?แล้ว ยังไม่ได้แนบกับงาน/);
  assert.match(none, /line-documents\?file=/);
  assert.doesNotMatch(none, /vault:attach/);
  // An account with no job at all keeps its old card.
  assert.match(JSON.stringify(vaultChooseCard(file, 'wht50', [])), /ยังไม่มีรายการให้แนบ/);
  // A job id a button cannot carry: the plain list.
  assert.match(JSON.stringify(certKeptCard(F, 'ทวิ.pdf', { ...logo, id: 'x'.repeat(60) } as never, cert())), new RegExp(`"vault:choose:wht50:${F}"`));
});
