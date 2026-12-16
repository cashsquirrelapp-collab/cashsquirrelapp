import { createHash } from 'node:crypto';
import { z } from 'zod';
import { billUsage, FILE_READS_KEY, fileReadsRefusal, tierOfPlanInfo } from '../ai/fileReads.js';
import { loadFileReads } from '../ai/supabaseDb.js';
import { patchPrivate } from '../repositories/accounts.js';
import { deleteVaultFiles } from '../services/vault.js';
import { VAULT_DELETE_MAX } from '../../../shared/vault.js';
import { isTalkMode, TALK_MODES } from '../../../shared/talkStyle.js';
import { notifyBillingIssues } from '../services/ownerAlerts.js';
import { ATTACHMENT_MAX_BASE64, ATTACHMENT_TYPES, FILE_READS_PER_10_MIN, MAX_FILES, TEXT_ATTACHMENT_MAX_BASE64, checkAttachments, checkHistoryFiles, storedAttachment } from '../ai/attachment.js';
import { aiConfig, aiConfigFor } from '../ai/config.js';
import { buildLineInbox, inboxReply } from '../ai/lineInbox.js';
import { accountSnapshot } from '../repositories/accounts.js';
import { forgetCancelledCards, forgetRoomMemory, lineMemoryTurns, saveRoomMemory, type UserRow } from '../services/lineAssistant.js';
import { memoryText } from '../ai/lineBridge.js';
import type { LineCardData } from '../../../shared/lineInbox.js';
import type { AssistantProgress } from '../../../shared/assistantProgress.js';
import { dueActionOutcome, duePartialOutcome, dueRefFromDigestId } from '../services/lineDuePayments.js';
import { confirmProposal, handleMessage, MESSAGE_RATE, reviseProposal, usageStatus } from '../ai/service.js';
import { appendTurns, BROWSER_CONVERSATION_ID, clearRoomMessages, CONVERSATION_ID, deleteConversations, INBOX_MESSAGES, LINE_ROOM_TITLE, inboxConversationId, listConversations, loadConversation, replaceStoredCard, updateConversation, type StoredTurn } from '../ai/conversations.js';
import { assistantPlan, supabaseAssistantDb } from '../ai/supabaseDb.js';
import { CONTINUE_ID, openInApp } from '../ai/lineContinue.js';
import { transcribeVoice, VOICE_MAX_BASE64 } from '../ai/transcription.js';
import { COLUMN_FIELDS, MAX_COLUMNS, MAX_SAMPLES, suggestColumns } from '../ai/columnMapping.js';
import { IMPORT_CHAT_ISSUES, IMPORT_CHAT_KINDS, IMPORT_CHAT_TARGETS, importChat } from '../ai/importChat.js';
import { HttpError, withGuard } from '../http/guard.js';
import { hasConsent } from '../repositories/consents.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';

/**
 * One Excel file brought in with เลขา's help, counted once a month against the plan (shared/plans.ts excelImportsPerMonth),
 * whichever helper asks first (the column suggestions or the import chat). Returns why it is refused, or null.
 */
async function excelRefusal(user: { id: string } & Parameters<typeof assistantPlan>[0], file: string): Promise<string | null> {
  const [plan, reads] = await Promise.all([assistantPlan(user), loadFileReads(user.id)]);
  const key = createHash('sha256').update(file).digest('hex').slice(0, 16);
  if (reads.files?.includes(key)) return null;
  const refused = fileReadsRefusal(tierOfPlanInfo(plan), reads, { bills: 0, excel: 1 });
  if (refused) return refused;
  await patchPrivate(user.id, { [FILE_READS_KEY]: { ...reads, excel: reads.excel + 1, files: [...(reads.files ?? []), key].slice(-40) } })
    .catch(() => console.error('assistant: excel import not counted'));
  return null;
}

/** เลขากระรอก sends the person's words, files or voice to the AI service only after they agreed (428 until then). */
async function requireAiConsent(userId: string) {
  if (!(await hasConsent(userId, 'ai'))) throw new HttpError(428, 'กรุณาอ่านและกดยินยอมการใช้เลขากระรอกก่อน', 'ai_consent_required');
}

// /api/assistant — เลขากระรอก. GET: is it on, the plan, tokens left. POST: send a message, confirm or cancel a
// proposal. Off unless AI_ENABLED=true; the keys stay on the server. The browser never chooses the model, the
// user id or the cost.

// 2,000 characters: a turn can carry what was read from a file sent earlier (note_from_file), 2026-10-24.
// An earlier message may bring back the text of the spreadsheet or document it sent (2026-11-04), never a picture or PDF.
const historyFileSchema = z.object({ name: z.string().max(200), mimeType: z.literal('text/plain'), data: z.string().min(4).max(TEXT_ATTACHMENT_MAX_BASE64) }).strict();
const turnSchema = z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000), attachments: z.array(historyFileSchema).min(1).max(MAX_FILES).optional() }).strict();
const actionSchema = z.discriminatedUnion('action', [
  // Import: the fields of the columns the import's rules could not name (free for every account, no tokens).
  z.object({ action: z.literal('map-columns'), sheet: z.string().max(120),
    columns: z.array(z.object({ index: z.number().int().min(0).max(499), header: z.string().max(120), samples: z.array(z.string().max(120)).max(MAX_SAMPLES) }).strict()).min(1).max(MAX_COLUMNS),
    taken: z.array(z.enum(COLUMN_FIELDS)).max(COLUMN_FIELDS.length), fingerprint: z.string().regex(/^[0-9a-f]{64}$/).optional() }).strict(),
  // Import chat (owner, 2026-10-31): a typed message about the file being imported, free for every account with caps.
  z.object({ action: z.literal('import-chat'), text: z.string().trim().min(1).max(400), fingerprint: z.union([z.string().regex(/^[0-9a-f]{64}$/), z.literal('')]),
    today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    sheets: z.array(z.object({ name: z.string().max(120), kind: z.enum(IMPORT_CHAT_KINDS), include: z.boolean(), rows: z.number().int().min(0).max(100_000),
      columns: z.array(z.object({ index: z.number().int().min(0).max(499), header: z.string().max(120), target: z.enum(IMPORT_CHAT_TARGETS),
        samples: z.array(z.string().max(120)).max(3) }).strict()).max(MAX_COLUMNS) }).strict()).min(1).max(8),
    issues: z.array(z.object({ code: z.enum(IMPORT_CHAT_ISSUES), count: z.number().int().min(0).max(100_000) }).strict()).max(24) }).strict(),
  z.object({
    action: z.literal('message'),
    text: z.string().trim().min(1).max(6000),
    history: z.array(turnSchema).max(12).optional(),
    pageName: z.string().trim().max(40).optional(),
    attachment: z.object({ name: z.string().max(200), mimeType: z.enum(ATTACHMENT_TYPES), data: z.string().min(4).max(ATTACHMENT_MAX_BASE64) }).strict().optional(),
    // Up to 5 pictures or PDFs in one message (owner, 2026-10-31); `attachment` stays for an app opened before this.
    attachments: z.array(z.object({ name: z.string().max(200), mimeType: z.enum(ATTACHMENT_TYPES), data: z.string().min(4).max(ATTACHMENT_MAX_BASE64) }).strict()).min(1).max(MAX_FILES).optional(),
    // The chat this message belongs to, kept in the account's history (2026-10-24); or the notifications thread.
    conversationId: z.string().regex(BROWSER_CONVERSATION_ID).optional(),
    thread: z.literal('line').optional(),
  }).strict(),
  z.object({ action: z.literal('conversation-update'), id: z.string().regex(CONVERSATION_ID),
    title: z.string().trim().min(1).max(120).optional(), pinned: z.boolean().optional(), archived: z.boolean().optional() }).strict(),
  z.object({ action: z.literal('conversations-delete'), ids: z.array(z.string().regex(CONVERSATION_ID)).min(1).max(100) }).strict(),
  // ทำต่อในแอป from LINE (ai/lineContinue.ts): the conversation LINE kept opens as one chat here. No model call, no tokens.
  z.object({ action: z.literal('continue-line'), id: z.string().regex(CONTINUE_ID) }).strict(),
  z.object({
    action: z.literal('transcribe'),
    audio: z.object({ mimeType: z.literal('audio/wav'), data: z.string().min(4).max(VOICE_MAX_BASE64) }).strict(),
    language: z.enum(['th-TH', 'en-US']).optional(),
  }).strict(),
  z.object({ action: z.literal('confirm'), proposalId: z.string().regex(/^p_[0-9a-f-]{36}$/) }).strict(),
  z.object({ action: z.literal('cancel'), proposalId: z.string().regex(/^p_[0-9a-f-]{36}$/) }).strict(),
  // Fields changed on a confirmation card before confirming (2026-10-24); the card is prepared again, no model call.
  // A full document card has 10 party fields, 15 item fields and 3 tax/date fields. The service still checks
  // each key against the proposal tool's allowlist; item_1_price and similar keys include numeric indices.
  z.object({ action: z.literal('revise'), proposalId: z.string().regex(/^p_[0-9a-f-]{36}$/),
    edits: z.record(z.string().regex(/^[a-z_][a-z0-9_]{0,29}$/), z.union([z.string().max(200), z.number()])).refine(value => Object.keys(value).length > 0 && Object.keys(value).length <= 28) }).strict(),
  // The notifications thread: a payment button on a reminder, or the amount typed after ได้ไม่ครบ.
  // `shown` is the button's line in the thread ("ได้รับเงินแล้ว · งาน"), kept with the answer.
  z.object({ action: z.literal('line-due'), kind: z.enum(['paid', 'later', 'partial']), id: z.string().regex(/^[A-Za-z0-9_.-]{1,128}(?::[A-Za-z0-9_.-]{1,128})?$/),
    shown: z.string().trim().min(1).max(200).optional() }).strict(),
  z.object({ action: z.literal('line-partial'), text: z.string().trim().min(1).max(200) }).strict(),
  // A quick reply (รอรับเงิน, สรุปเดือนนี้, กำลังดำเนินการ): the thread answers it at once; this keeps it.
  // How เลขา talks to this account (Settings › วิธีพูดของเลขา, shared/talkStyle.ts).
  z.object({ action: z.literal('vault-delete'), ids: z.array(z.uuid()).min(1).max(VAULT_DELETE_MAX) }).strict(),
  z.object({ action: z.literal('talk-mode'), mode: z.enum(TALK_MODES as [string, ...string[]]) }).strict(),
  z.object({ action: z.literal('line-quick'), kind: z.enum(['unpaid', 'month', 'wip']), text: z.string().trim().min(1).max(60) }).strict(),
  // ล้างประวัติ of the LINE room (2026-12-15): its messages and เลขา's LINE memory go; nothing else does.
  z.object({ action: z.literal('line-clear') }).strict(),
]);

/** One exchange of the notifications thread, kept in the account's history; a failure never costs the answer. */
async function keepInThread(userId: string, mine: string, reply: { text?: string; card?: LineCardData }) {
  const turns: StoredTurn[] = [
    { role: 'user', text: mine },
    { role: 'assistant', text: reply.text || '', ...(reply.card ? { cards: [{ kind: 'line' as const, card: reply.card }] } : {}) },
  ];
  await appendTurns(userId, await inboxConversationId(userId), turns, { title: LINE_ROOM_TITLE, keep: INBOX_MESSAGES }).catch(() => console.warn('assistant: notifications thread not kept'));
}

export default withGuard(async (req, res) => {
  if (!['GET', 'POST'].includes(req.method || '')) throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  // Group workspaces are not supported yet: the assistant works on the signed-in person's own account only.
  if (req.headers['x-finance-group'] !== undefined) throw new HttpError(400, 'เลขากระรอกใช้ได้กับบัญชีส่วนตัวเท่านั้นในตอนนี้');
  const config = aiConfig(process.env);
  const db = supabaseAssistantDb;

  // Status, chat and dictation share one policy; the browser cannot supply a role or subscription plan.
  const configFor = (plan: Awaited<ReturnType<typeof assistantPlan>>) => aiConfigFor(config, plan.plan, user.email);
  const requestConfigFor = (plan: Awaited<ReturnType<typeof assistantPlan>>) => {
    if (plan.plan === 'none') throw new HttpError(403, 'เลขากระรอกเป็นสิทธิ์ของสมาชิก Pro', 'ai_pro_only');
    return configFor(plan);
  };

  if (req.method === 'GET' && req.query.view === 'line') {
    // The "แจ้งเตือนอัตโนมัติ" thread: built from this account's own data, whether or not the AI is on.
    await rateLimit('assistant-read', user.id, 60, 60);
    const [account, history] = await Promise.all([
      accountSnapshot(user.id),
      inboxConversationId(user.id).then(id => loadConversation(user.id, id, INBOX_MESSAGES)).catch(() => null),
    ]);
    res.json({ ...buildLineInbox(account as unknown as UserRow), history: history ?? [] });
    return;
  }
  // How เลขา talks to this account: the mode chosen in Settings or in the chat (auto when none).
  if (req.method === 'GET' && req.query.view === 'talk') {
    await rateLimit('assistant-read', user.id, 60, 60);
    const mode = ((await accountSnapshot(user.id)).notif_settings ?? {}).talkMode;
    res.json({ mode: isTalkMode(mode) ? mode : 'auto' });
    return;
  }
  // The account's chat history (2026-10-24): the list, then one conversation when it is opened.
  if (req.method === 'GET' && req.query.view === 'conversations') {
    await rateLimit('assistant-read', user.id, 60, 60);
    res.json({ conversations: await listConversations(user.id).catch(() => []) });
    return;
  }
  if (req.method === 'GET' && req.query.view === 'conversation') {
    await rateLimit('assistant-read', user.id, 60, 60);
    const id = String(req.query.id || '');
    if (!CONVERSATION_ID.test(id)) throw new HttpError(400, 'ไม่พบบทสนทนา');
    const messages = await loadConversation(user.id, id).catch(() => null);
    if (!messages) throw new HttpError(404, 'ไม่พบบทสนทนานี้');
    res.json({ messages });
    return;
  }
  if (req.method === 'GET') {
    await rateLimit('assistant-read', user.id, 60, 60);
    // ?bills=1: this month's bills read by เลขา too, for the plans page ("ใช้ไป X จาก 10 ใบ", owner 2026-12-04).
    const withBills = req.query.bills === '1';
    const [plan, reads] = await Promise.all([assistantPlan(user), withBills ? loadFileReads(user.id) : Promise.resolve(null)]);
    const status = await usageStatus(db, configFor(plan), user.id, plan);
    res.json(reads ? { ...status, bills: billUsage(tierOfPlanInfo(plan), reads) } : status);
    return;
  }

  const parsed = actionSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'ข้อความไม่ถูกต้อง หรือยาวเกิน 6,000 ตัวอักษร');
  const body = parsed.data;
  if (body.action === 'map-columns') {
    // Not before the account has agreed to เลขากระรอก (owner, 2026-11-05): the import goes on with its own rules.
    if (!(await hasConsent(user.id, 'ai'))) { res.json({ columns: [], available: false, consent: 'ai' }); return; }
    // For every signed-in account, Pro or not (owner, 2026-10-30): its own small limits, no Krarok tokens.
    await rateLimit('import-columns-minute', user.id, 6, 60);
    await rateLimit('import-columns-day', user.id, 30, 86_400);
    // Excel files brought in with เลขา's help a month (shared/plans.ts excelImportsPerMonth): past it the import goes on
    // with its own rules, without the AI's suggestions.
    if (await excelRefusal(user, body.fingerprint ?? `${body.sheet}:${body.columns.map(column => column.header).join('|')}`)) { res.json({ columns: [], available: false, limit: 'excel' }); return; }
    res.json(await suggestColumns(db, config, user.id, { sheet: body.sheet, columns: body.columns, taken: body.taken }));
    return;
  }
  if (body.action === 'import-chat') {
    await requireAiConsent(user.id);
    // Free for every signed-in account, Pro or not (owner, 2026-10-31): 10 messages a file, 3 files a day, 6 a minute.
    const fileKey = `${user.id}:${body.fingerprint || 'no-fingerprint'}`;
    let firstForFile = true;
    try { await rateLimit('import-chat-file-first', fileKey, 1, 86_400); } catch (error) {
      if (error instanceof HttpError && error.status === 429) firstForFile = false; else throw error;
    }
    if (firstForFile) await rateLimit('import-chat-files', user.id, 3, 86_400);
    // A new file is one Excel import of the month (shared/plans.ts excelImportsPerMonth), counted once.
    const excelRefused = await excelRefusal(user, body.fingerprint || `chat:${user.id}`);
    if (excelRefused) { res.json({ reply: excelRefused, actions: [], available: true }); return; }
    await rateLimit('import-chat-file', fileKey, 10, 86_400);
    await rateLimit('import-chat-minute', user.id, 6, 60);
    res.json(await importChat(db, config, user.id, { text: body.text, today: body.today, sheets: body.sheets, issues: body.issues }));
    return;
  }
  if (body.action === 'transcribe') {
    await requireAiConsent(user.id);
    await rateLimit('assistant-voice-minute', user.id, 6, 60);
    await rateLimit('assistant-voice-window', user.id, 20, 600);
    const plan = await assistantPlan(user);
    res.json(await transcribeVoice(db, { config: requestConfigFor(plan) }, user.id, plan, body));
    return;
  }
  if (body.action === 'confirm') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    res.json(await confirmProposal(db, user.id, body.proposalId));
    return;
  }
  if (body.action === 'revise') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    const info = await assistantPlan(user);
    const revised = await reviseProposal(db, user.id, body.proposalId, body.edits, { isAdmin: info.plan === 'admin' });
    await replaceStoredCard(user.id, body.proposalId, revised.card).catch(() => console.warn('assistant: stored card not replaced'));
    res.json(revised);
    return;
  }
  if (body.action === 'conversation-update') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    await updateConversation(user.id, body.id, body);
    res.json({ ok: true });
    return;
  }
  if (body.action === 'continue-line') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    const opened = await openInApp(user.id, body.id);
    if (!opened) throw new HttpError(404, 'ลิงก์นี้หมดเวลาแล้ว พิมพ์บอกเลขาต่อในแอปได้เลย', 'line_continue_gone');
    res.json(opened);
    return;
  }
  if (body.action === 'conversations-delete') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    await deleteConversations(user.id, body.ids);
    res.json({ ok: true });
    return;
  }
  if (body.action === 'line-due' || body.action === 'line-partial') {
    // The same recording as LINE's 08:00 buttons (lineDuePayments): reread, apply, save with its version.
    await rateLimit('assistant-confirm', user.id, 30, 60);
    if (body.action === 'line-due') {
      const ref = dueRefFromDigestId(body.id);
      if (!ref) throw new HttpError(400, 'รายการไม่ถูกต้อง');
      const reply = inboxReply(await dueActionOutcome({ user_id: user.id }, { kind: body.kind, ref }));
      if (body.shown) await keepInThread(user.id, body.shown, reply);
      res.json(reply);
      return;
    }
    const account = await accountSnapshot(user.id) as unknown as UserRow;
    const outcome = await duePartialOutcome({ user_id: user.id, jobs: account.jobs as never }, body.text);
    const reply = outcome ? inboxReply(outcome) : { text: 'พิมพ์ยอดต่อท้ายข้อความ เช่น รับเงินบางส่วน #ABC123 ยอด 5000' };
    await keepInThread(user.id, body.text, reply);
    res.json(reply);
    return;
  }
  // ลบ on เลขา's ลบไฟล์ card (owner, 2026-12-05): only this account's own files, checked again here; files only.
  if (body.action === 'vault-delete') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    res.json(await deleteVaultFiles({ kind: 'user', id: user.id }, body.ids));
    return;
  }
  if (body.action === 'talk-mode') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    await patchPrivate(user.id, { talkMode: body.mode });
    res.json({ mode: body.mode });
    return;
  }
  if (body.action === 'line-quick') {
    // The card is made again here from the account's own data, so what is kept is the server's, not the browser's.
    await rateLimit('assistant-confirm', user.id, 30, 60);
    const card = buildLineInbox(await accountSnapshot(user.id) as unknown as UserRow).quick[body.kind];
    await keepInThread(user.id, body.text, { card });
    res.json({ card });
    return;
  }
  if (body.action === 'line-clear') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    await Promise.all([clearRoomMessages(user.id), forgetRoomMemory(user.id)]);
    res.json({ ok: true });
    return;
  }
  if (body.action === 'cancel') {
    await rateLimit('assistant-confirm', user.id, 30, 60);
    const cancelled = await db.cancelProposal(user.id, body.proposalId);
    // Cancelled in the app (its LINE room too): forgotten by เลขา in LINE as well, as a tap in LINE does.
    if (cancelled) await accountSnapshot(user.id).then(snapshot => forgetCancelledCards(user.id, (snapshot as { notif_settings?: Parameters<typeof forgetCancelledCards>[1] }).notif_settings, [body.proposalId]))
      .catch(() => console.error('assistant: the cancelled card was not forgotten in LINE'));
    res.json({ cancelled });
    return;
  }
  await rateLimit(MESSAGE_RATE.scope, user.id, MESSAGE_RATE.limit, MESSAGE_RATE.seconds);
  const attachments = checkAttachments(body.attachments?.length ? body.attachments : body.attachment ? [body.attachment] : []);
  // Counted per file: 25 files in 10 minutes (five messages of five), as one file a message had 10.
  for (let file = 0; file < attachments.length; file += 1) await rateLimit('assistant-file', user.id, FILE_READS_PER_10_MIN, 600);
  const earlierFiles = checkHistoryFiles(body.history ?? [], attachments);
  // The app's LINE room (owner, 2026-12-15: LINE and the app are one room): เลขา reads LINE's own memory, the same one LINE
  // reads, instead of what the page shows; what is said here is added to it below, so LINE knows it too.
  const lineState = body.thread === 'line'
    ? await accountSnapshot(user.id).then(snapshot => (snapshot as { notif_settings?: Parameters<typeof lineMemoryTurns>[0] }).notif_settings ?? {}).catch(() => null)
    : null;
  const history = lineState ? lineMemoryTurns(lineState) : body.history?.map((turn, index) => (earlierFiles[index].length && turn.role === 'user'
    ? { role: turn.role, text: turn.text, attachments: earlierFiles[index] } : { role: turn.role, text: turn.text }));
  // Nothing goes to the AI service before the account has agreed to it (owner, 2026-11-05; shared/consents.ts).
  await requireAiConsent(user.id);
  const plan = await assistantPlan(user);
  // Live steps (owner, 2026-11-04: "อยากให้มีสถานะบอกว่ากำลังทำไรด้วย แบบของ Claude หรือ GPT"): a chat that asks for them
  // (Accept: application/x-ndjson) gets one JSON line per step as the request runs, then the answer as the last line. The
  // stream starts only at the first step, after every check and the token reservation have passed, so a refusal is still
  // an ordinary JSON error; anything that fails after that ends the stream with an error line.
  const wantsSteps = String(req.headers.accept ?? '').includes('application/x-ndjson');
  let streaming = false;
  const line = (value: unknown) => { res.write(`${JSON.stringify(value)}\n`); };
  const onProgress = wantsSteps ? (event: AssistantProgress) => {
    if (!streaming && !res.headersSent) {
      streaming = true;
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
    }
    if (streaming) line({ progress: event });
  } : undefined;
  try {
    const result = await handleMessage(db, { config: requestConfigFor(plan), onBillingIssue: issues => notifyBillingIssues(issues), onProgress }, user.id, plan, { text: body.text, history, pageName: body.pageName, ...(lineState ? { room: 'line' as const } : {}), ...(attachments.length ? { attachments } : {}) });
    // Kept in the account's history: the message (a file only by its name and kind) and the answer with its cards.
    // A history failure never costs the answer; before the migration runs the chat simply is not kept.
    const keepIn = body.thread === 'line' ? await inboxConversationId(user.id) : body.conversationId;
    if (keepIn) {
      await appendTurns(user.id, keepIn, [
        { role: 'user', text: body.text, ...(attachments.length ? { attachment: storedAttachment(attachments) } : {}) },
        { role: 'assistant', text: result.text, ...(result.cards?.length || result.memo ? { cards: [...(result.cards ?? []), ...(result.memo ? [{ kind: 'memo' as const, text: result.memo }] : [])] } : {}) },
      ], body.thread === 'line' ? { title: LINE_ROOM_TITLE, keep: INBOX_MESSAGES } : {}).catch(() => console.warn('assistant: chat history not kept'));
    }
    if (lineState) {
      const said = `${body.text}${attachments.map(file => ` [แนบไฟล์: ${file.name}]`).join('')}`;
      await saveRoomMemory(user.id, lineState, said.slice(0, 2000), memoryText({ text: result.text, cards: result.cards ?? [] }).slice(0, 1000))
        .catch(() => console.warn('assistant: LINE memory not kept'));
    }
    if (streaming) { line({ result }); res.end(); } else res.json(result);
  } catch (error) {
    if (!streaming) throw error;
    const status = error instanceof HttpError ? error.status : 500;
    console.error('API request failed', { path: '/api/assistant', status, type: error instanceof Error ? error.name : 'UnknownError', streamed: true });
    line({ error: status === 500 ? 'บริการไม่พร้อมใช้งาน กรุณาลองใหม่' : (error as Error).message, status, ...(error instanceof HttpError && error.code ? { code: error.code } : {}) });
    res.end();
  }
}, { csrf: true });
