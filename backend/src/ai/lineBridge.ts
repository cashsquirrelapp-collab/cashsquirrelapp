import { documentPictureMessage } from '../services/lineDocumentPicture.js';
import { noteRoomAnswer } from '../services/lineRoom.js';
import type { CertRead } from './wht50Match.js';
import { HttpError } from '../http/guard.js';
import type { LineMessage } from '../services/line.js';
import { ROUND_SIZE, saveEntries, type EntryDone } from './entrySave.js';
import { savedEntriesMessage, type SavedEntryRow } from './lineEntrySaved.js';
import { withoutSavedWords } from './autoSave.js';
import { amountOf, bahtText, lineSavedCard, lineSavedListCard, savedJobNow, type SavedCardKind, type SavedListRow } from '../services/lineSavedCard.js';
import type { SavedRecordRef } from './lineEntryDelete.js';
import { lineAppLink, lineCard, lineDoneCard, lineReceiptLink, type DoneKind } from '../services/lineCards.js';
import { goalPercent, goalProgressText } from '../../../shared/goalProgress.js';
import type { UserRow } from '../services/lineAssistant.js';
import { aiConfig, aiConfigFor } from './config.js';
import { randomBytes } from 'node:crypto';
import { isChoiceCard } from './choices.js';
import { cardKind, cardLine, confirmAllMessage, LIST_CARD_ROWS, lineAssistantReply, listFocus, shapeLineReply } from './lineFormat.js';
import { continueTurns, continueWhy, keepForApp } from './lineContinue.js';
import { LINE_CARD_COLORS } from '../services/lineCards.js';
import type { BoardCoverId } from '../../../shared/boardLook.js';
import { jobNow, jobNowRows } from '../services/lineJobNow.js';
import { jobPicturesOf, jobPictureUrl } from '../services/lineJobPicture.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import { rateLimit } from '../security/rateLimit.js';
import { confirmProposal, handleMessage, MESSAGE_RATE, thaiDay, usageStatus, type AssistantDb, type ConfirmResult, type PlanInfo, type UsageStatus } from './service.js';
import { assistantPlanForUserId, supabaseAssistantDb } from './supabaseDb.js';
import type { AssistantCard, ChatFile, ChatTurn } from './types.js';
import { attachFilesToRecords, attachFileToRecord, cardGroupOf, dropCardGroup, dropFilesOfCancelled, saveCardGroup, takeFileForProposal, takeFilesForProposals } from '../services/lineFileLinks.js';
import { lineHistoryText, lineSavedHistoryText, recordRef, savedMark, type ChannelTurn } from './crossChannel.js';
import { notifyBillingIssues } from '../services/ownerAlerts.js';
import { hasConsent } from '../repositories/consents.js';
import { appOrigin } from '../config/env.js';
import { patchPrivate } from '../repositories/accounts.js';
import { QUESTIONS_LEAD } from './gateway.js';
import { pendingAiQuestions, type PendingAiQuestions } from '../services/lineAiQuestions.js';
import { buildLineUpgradeCard, buildLineUpgradeMessages, markUpgradeCardShown, upgradeCardDue } from '../services/lineUpgrade.js';
import { activeEntryBatch, ENTRY_BATCH_KEY, entryTurn, handedOverPaste, mayBeEntryTurn } from './batchTurn.js';
import { KIND_WORDS, type EntryKind } from './batchEntries.js';
import { entryQuestionMessages, entryReviewMessages } from './lineEntries.js';
import { createToolbox } from './tools.js';
import { presetRecordCall } from './presetRecord.js';
import { proposalBaseVersion } from './proposals.js';
import { asksForTable, lineSheetCard } from '../services/lineSheetCard.js';
import { loadGoogle } from '../repositories/google.js';
import { appointmentSetMessage, shortDay, timePicker } from './lineAppointmentCard.js';
import { boardMessages } from './lineBoardCard.js';

// LINE talks to the same เลขากระรอก as the app: the same Gemini, rules, tools and Krarok Tokens (one pool per
// account), with answers shaped for LINE (lineFormat.ts). The LINE handler has already checked the account
// link, its lifecycle and Pro before calling here.

export interface LineAnswer { messages: LineMessage[]; text: string; /** The confirmation cards this answer prepared. */ proposalIds?: string[];
  /** เลขา's own answer, for a reply built differently (several pictures as one card). */ reply?: { text: string; cards: AssistantCard[]; slipAsk?: string };
  /** The picture had nothing to do with money (slipFast.ts level 1): the kept copy can go. */ notMoney?: true;
  /** ใบ 50 ทวิ among the files (slipFast.ts): what each says and which file it is (`at`). */ certs?: (CertRead & { at: number })[];
  /** เลขา did not take the message (no agreement yet, or the day's fair use is used up): the text says why. */ unavailable?: 'consent' | 'daily';
  /** เลขา did not answer in time (LINE_AI_BUDGET_MS): nothing was read; one of several pictures is said as not read. */ tooSlow?: true }

/** Replaceable parts, for tests; production uses the real database, plan lookup and rate limiter. */
export interface LineBridgeDeps {
  env?: Record<string, string | undefined>;
  db?: AssistantDb;
  plan?: (userId: string) => Promise<PlanInfo & { email: string | null }>;
  rateLimit?: typeof rateLimit;
  run?: typeof handleMessage;
  now?: Date;
  /** How long เลขา may take in LINE before a short "try again" goes out instead (tests shorten it). */
  budgetMs?: number;
  /** Whether the account agreed to เลขากระรอก (shared/consents.ts); tests stand in for the record. */
  consented?: (userId: string) => Promise<boolean>;
  /** Keeps เลขา's questions while LINE asks them one at a time (services/lineAiQuestions.ts); tests stand in for it. */
  keepQuestions?: (userId: string, state: PendingAiQuestions) => Promise<void>;
  /** Keeps the conversation for ทำต่อในแอป and gives the link's id (ai/lineContinue.ts); tests stand in for it. */
  keepForApp?: typeof keepForApp;
  /** Keeps several cards as one group for ยืนยันทั้งหมด (services/lineFileLinks.ts); tests stand in for it. */
  saveGroup?: typeof saveCardGroup;
  /** The Plus / Pro card under an answer, at most once a week (services/lineUpgrade.ts); tests stand in for it. */
  upgradeDue?: (userId: string, now: Date, reason: 'low' | 'weekly') => Promise<boolean>;
  markUpgrade?: (userId: string, now: Date) => Promise<void>;
  /** The account's Google connection, for the เปิด Google Sheet card (repositories/google.ts); tests stand in for it. */
  loadGoogle?: typeof loadGoogle;
}

/** An account without a paid plan: free tokens, a gift, given tokens, or a paid plan that has ended. */
const unpaid = (plan: PlanInfo) => plan.plan === 'trial' || plan.plan === 'lapsed';
const isPlansLink = (card: AssistantCard) => card.kind === 'upgrade' || (card.kind === 'navigation' && /^\/plans(?:[/?#]|$)/.test(card.path));

/**
 * LINE's answer has to go out inside the Worker's background time (about 30 s after LINE gets its 200; see
 * cloudflare/deferred.ts): the reads before the model, the model, the bookkeeping and the reply. Past this, เลขา stops
 * and says so plainly instead of the request being cut off with no answer at all (owner, 2026-10-28: "พิมพ์ข้อความแรก
 * ไป...อ่านแต่ว่าไม่สามารถตอบได้").
 */
export const LINE_AI_BUDGET_MS = 20_000;
const LINE_TOO_SLOW = 'ขอโทษครับ รอบนี้เลขาใช้เวลานานกว่าปกติ ส่งข้อความเดิมอีกครั้งได้เลยครับ (ไม่มีการหักโทเคน)';

/** "เช็กโทเคน", "โทเคนเหลือเท่าไหร่": a short question about tokens is answered from the pool, with no AI call. */
export const isTokenQuestion = (text: string) => text.trim().length <= 40 && /โท(เค|เค็)น|token/i.test(text);

/** The same share as the ring in the app: one pool per account for the app, LINE and voice, told as a share, never tokens
 * (owner, 2026-12-03). */
export function tokenBalanceText(status: UsageStatus): string {
  const shared = 'ใช้ร่วมกันทั้งเลขาในแอปและใน LINE';
  if (status.tokenLimit === null) return `ยังอ่านการใช้งานเลขาของบัญชีนี้ไม่ได้ กรุณาลองใหม่ภายหลัง\n${shared}`;
  const share = status.tokenLimit > 0 ? Math.max(0, Math.min(100, Math.round((status.tokensLeft ?? 0) / status.tokenLimit * 100))) : 0;
  const next = status.plan === 'trial' ? 'อัปเกรดเป็น Plus หรือ Pro เพื่อใช้เลขาได้มากขึ้นทุกเดือน'
    : status.plan === 'lapsed' ? 'Pro หมดอายุแล้ว ยังใช้เลขาได้จนครบสิทธิ์ที่เหลือ ต่ออายุเพื่อใช้ต่อทุกเดือน'
    : status.resetsAt ? `เริ่มรอบใหม่วันที่ ${thaiDay(new Date(status.resetsAt))}` : '';
  return [`การใช้งานเลขารอบนี้ เหลือ ${share}%`, next, shared].filter(Boolean).join('\n');
}

/** The AI's answer, or null when the real เลขา is not on for this account (the handler keeps its old behaviour).
 *  `files`: a picture or PDF sent in LINE (owner, 2026-11-06), read the same way as in the app's chat. */
async function keepQuestions(userId: string, state: PendingAiQuestions): Promise<void> {
  await patchPrivate(userId, { pendingAiQuestions: state });
}

export async function lineAssistantAnswer(user: UserRow, text: string, history: ChatTurn[], deps: LineBridgeDeps = {}, files: ChatFile[] = [], options: { slipFast?: boolean; limited?: boolean } = {}): Promise<LineAnswer | null> {
  const settings = aiConfig(deps.env ?? process.env);
  if (!settings.enabled) return null;
  const began = Date.now();
  const agreed = (deps.consented ?? (id => hasConsent(id, 'ai')))(user.user_id);
  agreed.catch(() => undefined);
  // The per-minute limit is checked beside the plan and the agreement, not after them (owner, 2026-12-22: "บันทึกงานมันแอบจะ
  // ช้าในไลน์"); it is still waited for before anything is answered. A token question answers without it, as before.
  // Never before the agreement (owner, 2026-11-05): it starts once the agreement is read, while the plan is still being read.
  const limited = options.limited || isTokenQuestion(text) ? null
    : agreed.then(ok => (ok ? (deps.rateLimit ?? rateLimit)(MESSAGE_RATE.scope, user.user_id, MESSAGE_RATE.limit, MESSAGE_RATE.seconds) : undefined));
  limited?.catch(() => undefined);
  const plan = await (deps.plan ?? assistantPlanForUserId)(user.user_id);
  const config = aiConfigFor(settings, plan.plan, plan.email);
  if (plan.plan === 'none' || !config.enabled) return null;
  const db = deps.db ?? supabaseAssistantDb;
  try {
    if (isTokenQuestion(text)) {
      const balance = tokenBalanceText(await usageStatus(db, config, user.user_id, plan, deps.now));
      return { messages: [{ type: 'text', text: balance }], text: balance };
    }
    // Not before the account has agreed to เลขากระรอก (owner, 2026-11-05): the agreement is made in the app, once.
    if (!(await agreed)) {
      const ask = `ก่อนคุยกับเลขากระรอกใน LINE กรุณาอ่านและกดยินยอมการใช้เลขาในแอปก่อนครับ (ครั้งเดียว) เปิดได้ที่ ${appOrigin()}/assistant`;
      return { messages: [{ type: 'text', text: ask }], text: ask, unavailable: 'consent' };
    }
    // The same per-minute limit as the app's chat: one bucket per account, wherever the message comes from.
    // A file sent in LINE has passed the LINE message limit and the file limit already (line-webhook.ts, lineVaultChat.ts).
    if (limited) await limited;
    const answerAt = Date.now();
    const reply = await (deps.run ?? handleMessage)(db, { config, now: deps.now, signal: AbortSignal.timeout(deps.budgetMs ?? LINE_AI_BUDGET_MS),
      onBillingIssue: issues => notifyBillingIssues(issues) }, user.user_id, plan, { text, history, channel: 'line', ...(files.length ? { attachments: files } : {}), ...(options.slipFast ? { slipFast: true } : {}) });
    // Where a LINE answer's time went, numbers only (owner, 2026-12-22: "บันทึกงานมันแอบจะช้าในไลน์"): the plan, the agreement
    // and the limit before เลขา, then เลขา itself (ai/service.ts logs its own parts as "ai: timing").
    console.info('line-ai: timing', { setupMs: answerAt - began, answerMs: Date.now() - answerAt });
    // เลขา's questions come one at a time (owner, 2026-11-14): the first now, the rest as each is answered; the line it adds
    // when it only asks ("รบกวนตอบคำถามด้านล่าง…") is left out.
    const asking = reply.cards.find((card): card is Extract<AssistantCard, { kind: 'questions' }> => card.kind === 'questions');
    if (asking) {
      try { await (deps.keepQuestions ?? keepQuestions)(user.user_id, pendingAiQuestions(asking.questions)); }
      catch { console.error('line-assistant: questions not kept'); }
    }
    // A ลบไฟล์ card's files wait under its id for a day: the LINE button can carry only the id (lineFormat.ts).
    for (const card of reply.cards) {
      if (card.kind !== 'vault_delete') continue;
      try { await (deps.saveGroup ?? saveCardGroup)(user.user_id, card.id, { cards: [card], files: 0 }); }
      catch { console.error('line-assistant: a delete card was not kept'); }
    }
    // Saved at once, the card says it alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); the line is still kept in
    // the history below, so เลขา knows what it said.
    const savedAtOnce = reply.cards.some(card => card.kind === 'confirm' && card.status === 'applied' && Boolean(card.saved));
    const shown = asking && reply.text.trim() === QUESTIONS_LEAD ? '' : savedAtOnce ? withoutSavedWords(reply.text) : reply.text;
    // The plans asked for in words only เลขา understood (owner, 2026-11-18, a screenshot: "มันขึ้นแบบนี้แทน", two "อัปเกรด Pro ·
    // เปิดหน้าในแอป" link cards under the answer): in LINE a link to the plans page becomes the Pro poster and the plan cards.
    const plansLink = reply.cards.some(isPlansLink);
    // Money saved at once (autoSave.ts, owner 2026-12-12: "บันทึกได้เลยไม่ต้องกดยืนยัน"): each a done slip with แก้ไข, under the
    // words; the rest of the answer as before.
    const savedNow = reply.cards.filter((card): card is ConfirmCard => card.kind === 'confirm' && card.status === 'applied' && Boolean(card.saved));
    // Several records waiting (owner, 2026-12-17, a Grab activity page of fifteen trips: a carousel of a card each went over
    // LINE's 50 KB and the whole answer was refused; "ถ้ามันหลายรายการ … ตอบแค่บรรทัดเดียว แล้วส่งการ์ดรายการยาวๆ การ์ดเดียว"):
    // one line of words and one list card with ยืนยันทั้งหมด, never a card a record. Cards to pick one of stay as they are.
    const waitingList = asking ? [] : reply.cards.filter((card): card is ConfirmCard => card.kind === 'confirm' && card.status !== 'applied' && !isChoiceCard(card));
    // Up to the rows one card lists, and only cards whose changes a row can say; a card too long for LINE, or a list longer
    // than one card, goes on in the app as before (continueWhy).
    const listMode = waitingList.length >= 2 && waitingList.length <= LIST_CARD_ROWS && !shapeLineReply('', waitingList).oversized;
    const cards = reply.cards.filter(card => !isPlansLink(card) && !savedNow.includes(card as ConfirmCard) && !(listMode && waitingList.includes(card as ConfirmCard)));
    // What the question is about stands out in a list of records (the delivery date, the payment date or the amount).
    const focus = listFocus(text);
    let shaped = shapeLineReply(listMode || savedNow.length >= 2 ? oneLine(shown) : shown, cards, undefined, { focus });
    // ทำต่อในแอป (owner's plan, item 4): an answer LINE cannot give complete goes on in the app's chat with this conversation.
    // Saved at once, there is nothing left to see there (owner, 2026-12-24, of a draft's link put on a job: a second card under the saved one).
    const more = continueWhy({ text, history, asking: Boolean(asking), left: shaped.left, oversized: shaped.oversized }), why = more === 'detail' && savedNow.length ? null : more;
    if (why) {
      try {
        const id = await (deps.keepForApp ?? keepForApp)(user.user_id, why, continueTurns(history, text, files, { text: reply.text, cards: reply.cards }));
        const link = lineAppLink(`/assistant?continue=${id}`, 'ทำต่อในแอป');
        if (link) shaped = shapeLineReply(shown, cards, undefined, { continueLink: link, why, focus });
      } catch { console.error('line-assistant: the conversation was not kept for the app'); }
    }
    // Nothing to say beside the saved cards: not shapeLineReply's "ขออภัย…" stand-in for an empty answer either.
    let messages = savedNow.length && !shown.trim() && !cards.length ? shaped.messages.filter(message => message.type !== 'text') : shaped.messages;
    if (savedNow.length) {
      // Reminders on the calendar get their own card with แก้ไขเวลา (lineAppointmentCard.ts); money its done slip.
      const reminders = savedNow.filter(card => card.appointment && (card.saved?.kind === 'appointment' || card.saved?.kind === 'reminder'));
      const boards = savedNow.filter(card => card.board && card.saved?.kind === 'board');
      const money = savedNow.filter(card => !reminders.includes(card) && !boards.includes(card));
      // A new job's delivery-day reminder is drawn inside the job's own card, with แก้ไขเวลา (owner, 2026-12-22: "รวมตั๋ว
      // เตือนส่งงานเข้าการ์ดงานเลย"); the tickets are for appointments and changed reminders only.
      const capsules = reminders.map(card => card.appointment!);
      const boardPictures = boards.length ? jobPicturesOf(user) : new Map<string, BoardCoverId>();
      const done = [...(money.length ? [savedMoneyMessage(money, user)] : []), ...(capsules.length ? [appointmentSetMessage(capsules)] : []),
        ...boardMessages(boards.map(card => card.board!), boardPictures.size ? id => pictureSquare(boardPictures.get(id)) : undefined)];
      const lead = messages[0]?.type === 'text' ? 1 : 0;
      messages = [...messages.slice(0, lead), ...done, ...messages.slice(lead)].slice(0, 5);
    }
    // ยืนยันทั้งหมด (owner, 2026-11-15): several cards LINE shows in full get one card that confirms them all. It takes the
    // last place, before ทำต่อในแอป for analysis; cards LINE could not show in full go on in the app instead.
    // Cards to pick one of (a money-in slip's jobs, choices.ts) are never confirmed together.
    if (listMode) {
      try {
        const groupId = `g${randomBytes(12).toString('hex')}`;
        await (deps.saveGroup ?? saveCardGroup)(user.user_id, groupId, { cards: waitingList, files: 0 });
        messages = [...messages.slice(0, 4), confirmAllMessage(groupId, waitingList)];
      } catch {
        // Not kept: the cards one by one, as before (shapeLineReply sizes the carousels).
        console.error('line-assistant: the cards were not grouped');
        messages = [...messages, ...shapeLineReply('', waitingList).messages].slice(0, 5);
      }
    }
    // Asked for a table (owner, 2026-12-11: "ขอตารางค่าใช้จ่าย ... ส่ง Google Sheet ... ที่เป็นไฟล์ของเขา"): the answer stays,
    // and the person's own sheet comes under it, or the way to make one (services/lineSheetCard.ts).
    // Never under an answer about appointments (owner, 2026-12-15: the sheet came under a meeting's reminder card).
    const aboutCalendar = reply.cards.some(card => card.kind === 'confirm' && Boolean((card as ConfirmCard).appointment || (card as ConfirmCard).board));
    if (!asking && !aboutCalendar && messages.length < 5 && asksForTable(text)) {
      try {
        const card = lineSheetCard(await (deps.loadGoogle ?? loadGoogle)(user.user_id));
        if (card) messages = [...messages, card];
      } catch { console.error('line-assistant: the sheet card was not added'); }
    }
    if (plansLink) {
      const now = deps.now ?? new Date();
      messages = messages.length < 5 ? [...messages, ...buildLineUpgradeMessages('menu', now, 5 - messages.length)] : [...messages.slice(0, 4), buildLineUpgradeCard('menu', now)];
    }
    // No usage line under answers (owner, 2026-12-03: "ไม่ต้องกำหนดโทเค็นแล้ว"): plans are told in bills and documents.
    const limit = plan.plan === 'trial' ? config.trialTokens : plan.tokens ?? config.proTokensPerCycle;
    // Plus / Pro (owner, 2026-11-16): under an answer to an account without a paid plan when its tokens run low, or once a
    // week anyway; never under a question, never past LINE's five messages, never more than once a week. Never in the first
    // days unless the allowance is nearly used up (owner, 2026-12-08; services/lineUpgrade.ts upgradeDecision).
    const low = reply.tokensLeft !== null && reply.tokensLeft <= Math.max(5, Math.round(limit * 0.1));
    if (unpaid(plan) && !asking && !plansLink && messages.length < 5) {
      const now = deps.now ?? new Date();
      try {
        if (await (deps.upgradeDue ?? upgradeCardDue)(user.user_id, now, low ? 'low' : 'weekly')) {
          messages = [...messages, ...buildLineUpgradeMessages(low ? 'low' : 'weekly', now, 5 - messages.length)];
          await (deps.markUpgrade ?? markUpgradeCardShown)(user.user_id, now);
        }
      } catch { console.error('line-assistant: the plans card was not added'); }
    }
    // LINE's short history keeps the questions and any card waiting, so a follow-up here or in the app knows them.
    const proposalIds = cards.flatMap(card => (card.kind === 'confirm' ? [card.id] : []));
    const historyText = memoryText(reply);
    // The app's LINE room shows this answer as its own chat does (services/lineRoom.ts), in place of the messages it became.
    noteRoomAnswer(user.user_id, messages, { text: reply.text, cards: reply.cards });
    return { messages, text: historyText, ...(proposalIds.length ? { proposalIds } : {}), reply: { text: reply.text, cards: reply.cards, ...(reply.slipAsk ? { slipAsk: reply.slipAsk } : {}) }, ...(reply.notMoney ? { notMoney: true as const } : {}),
      ...(reply.certs?.length ? { certs: reply.certs } : {}), ...(reply.unavailable ? { unavailable: reply.unavailable } : {}) };
  } catch (error) {
    // Too slow this time: a plain line to send it again (a failed request costs no tokens).
    if (error instanceof HttpError && error.code === 'ai_provider') return { messages: [{ type: 'text', text: LINE_TOO_SLOW }], text: LINE_TOO_SLOW, tooSlow: true };
    // Token, trial and pause answers are messages for the person.
    // Out of tokens: recording by typing still works, with no tokens (owner, 2026-11-14).
    if (error instanceof HttpError && error.status === 402) {
      // With the Plus / Pro card for an account without a paid plan (owner, 2026-11-16: "ตอนโทเคนหมด").
      const card = unpaid(plan) ? buildLineUpgradeMessages('out', deps.now ?? new Date(), 4) : [];
      if (card.length) void (deps.markUpgrade ?? markUpgradeCardShown)(user.user_id, deps.now ?? new Date());
      const said = `${error.message}\nพิมพ์จดรายรับรายจ่ายได้ตามปกติ เช่น “ค่ากาแฟ 60” หรือ “งานตัดต่อ 3000” ไม่ใช้โทเคน`;
      return { messages: [{ type: 'text', text: said }, ...card], text: error.message };
    }
    if (error instanceof HttpError && error.status !== 500) return { messages: [{ type: 'text', text: error.message }], text: error.message };
    throw error;
  }
}

/**
 * What เลขา's memory of the LINE room keeps of one answer: its words, its questions, the cards still waiting, and a mark per
 * record saved at once. The app's LINE room keeps its answers the same way (handlers/assistant.ts), so LINE knows them.
 */
export function memoryText(reply: { text: string; cards: AssistantCard[] }): string {
  const savedNow = reply.cards.filter((card): card is ConfirmCard => card.kind === 'confirm' && card.status === 'applied' && Boolean(card.saved));
  if (!savedNow.length) return lineHistoryText(reply.text, reply.cards as ChannelTurn['cards']);
  const cards = reply.cards.filter(card => !isPlansLink(card) && !savedNow.includes(card as ConfirmCard));
  return lineSavedHistoryText(reply.text, cards as ChannelTurn['cards'], savedNow.map(card => ({
    title: card.saved!.kind === 'appointment' || card.saved!.kind === 'reminder' ? 'ตั้งเตือนแล้ว' : card.saved!.kind === 'board' ? (card.board?.move ? 'อัปเดตในตารางงานแล้ว' : 'จัดบอร์ดแล้ว') : DONE[card.saved!.kind]?.title ?? 'บันทึกแล้ว',
    name: card.saved!.name, ref: card.saved!.ref })));
}

/** The card is still waiting for this account (not confirmed, cancelled or expired). */
export async function lineCardWaiting(user: UserRow, cardId: string, deps: { db?: AssistantDb } = {}): Promise<boolean> {
  const db = deps.db ?? supabaseAssistantDb;
  return Boolean(await db.getProposal?.(user.user_id, cardId));
}

/**
 * The category of an expense LINE has just saved, set from what the person says it was (owner, 2026-12-10: "อันนี้กูไป
 * ตลาดมาจ่ายค่าอาหารไป" about a slip saved a moment ago). The same edit tool and checks as เลขา's edit card, confirmed at once
 * by code: no model, no tokens. A category of the account's own is kept by confirmProposal. Null when the tool refuses.
 */
export async function lineEditSavedExpense(user: UserRow, expenseId: string, fields: { category: string }, deps: { db?: AssistantDb } = {}): Promise<ConfirmResult | null> {
  const db = deps.db ?? supabaseAssistantDb;
  const { user: account, versions, absentRecords } = await db.loadAccount(user.user_id);
  if (account.user_id !== user.user_id) return null;
  const proposals = { save: (proposal: Parameters<AssistantDb['saveProposal']>[0]) => db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }) };
  const run = createToolbox({ user: account, proposals, memory: { remember: async () => undefined }, channel: 'line' });
  const outcome = await run({ id: 'line-saved-record', name: 'propose_edit_expense', args: { expense_id: expenseId, category: fields.category } });
  if (outcome.card?.kind !== 'confirm') return null;
  return confirmProposal(db, user.user_id, outcome.card.id, { channel: 'line' });
}

/**
 * A paste of records the rules stepped away from (batchEntries.ts unsureEntries; owner, 2026-12-15: a list of names with
 * the amounts on the lines under them was read as 25 records and asked about one by one): เลขา reads the whole of it. Any
 * earlier paste still waiting on a question is dropped, so the next message is not taken as its answer.
 */
export async function linePastedForAssistant(user: UserRow, text: string, deps: { db?: AssistantDb; now?: Date } = {}): Promise<boolean> {
  const now = deps.now ?? new Date();
  if (!handedOverPaste(text, now)) return false;
  if (activeEntryBatch((user.notif_settings as Record<string, unknown> | undefined)?.[ENTRY_BATCH_KEY], now)) {
    await (deps.db ?? supabaseAssistantDb).saveEntryBatch?.(user.user_id, null).catch(() => console.error('line-assistant: the earlier pasted records were not dropped'));
  }
  return true;
}

/**
 * A paste of many records in LINE, and the answers to its questions (batchTurn.ts, owner 2026-11-16): every line read by
 * rules, what a line does not say asked one at a time with taps, then the summary, a card per kind and ยืนยันทั้งหมด. No
 * model, no tokens. Null when the message is neither (it goes on as before; a batch that was waiting is dropped).
 */
export async function lineEntryTurn(user: UserRow, text: string, deps: { db?: AssistantDb; now?: Date; saveGroup?: typeof saveCardGroup; guess?: (name: string) => Promise<string | null>;
  confirm?: (proposalId: string) => Promise<{ kind: string; path?: string; name?: string; client?: string; recordId?: string; jobId?: string }>;
  /** The rules keep a paste they are not sure of (เลขา could not take it: linePastedForAssistant). */ always?: boolean } = {}): Promise<{ messages: LineMessage[]; text: string } | null> {
  const now = deps.now ?? new Date();
  const state = (user.notif_settings as Record<string, unknown> | undefined)?.[ENTRY_BATCH_KEY];
  if (!mayBeEntryTurn(text, state, now, { always: deps.always })) return null;
  const db = deps.db ?? supabaseAssistantDb;
  const { user: account, versions, absentRecords } = await db.loadAccount(user.user_id);
  if (account.user_id !== user.user_id) return null;
  const reader = { ...account, notif_settings: { ...(account.notif_settings ?? {}), ...(user.notif_settings ?? {}) } } as UserRow;
  const proposals = { save: (proposal: Parameters<AssistantDb['saveProposal']>[0]) => db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }) };
  const turn = await entryTurn({ text, user: reader, now, channel: 'line', always: deps.always,
    execute: createToolbox({ user: reader, proposals, memory: { remember: async () => undefined }, now, channel: 'line', reminderTier: db.reminderTier ? () => db.reminderTier!(user.user_id) : undefined }),
    confirm: deps.confirm ?? (id => confirmProposal(db, user.user_id, id, { channel: 'line' })),
    // In runs of their own (entrySave.ts), so a paste of ten still fits Workers Free's 50 calls a run.
    ...(deps.confirm ? {} : { saveMany: (ids: string[]) => saveEntries(ids, { userId: user.user_id, channel: 'line', confirm: id => confirmProposal(db, user.user_id, id, { channel: 'line' }) }) }),
    guess: deps.guess ?? (name => guessEntryCategory(reader, name)) });
  const keep = turn && !('cleared' in turn) ? turn.state : null;
  if (turn || activeEntryBatch(state, now)) await db.saveEntryBatch?.(user.user_id, keep).catch(() => console.error('line-assistant: the pasted records were not kept'));
  if (!turn) return null;
  if ('cleared' in turn) return { messages: [{ type: 'text', text: turn.text }], text: turn.text };
  if (turn.questions.length) return { messages: entryQuestionMessages(turn), text: [turn.text, turn.questions[0].text].filter(Boolean).join('\n') };
  // Saved at once (owner, 2026-12-13): one numbered card of what was saved; what still waits (unpaid work) keeps its cards
  // and ยืนยันทั้งหมด as before.
  const savedCards = (turn.saved ?? []) as ConfirmCard[];
  const confirms = turn.cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm' && card.status !== 'applied');
  const groupId = `g${randomBytes(12).toString('hex')}`;
  if (confirms.length) {
    const kinds = Object.fromEntries(confirms.flatMap(card => (card.entry ? [[card.id, card.entry.kind]] : [])));
    await (deps.saveGroup ?? saveCardGroup)(user.user_id, groupId, { cards: confirms, files: 0, kinds });
  }
  if (!savedCards.length) return { messages: entryReviewMessages(groupId, turn), text: turn.text };
  const waiting = { ...turn, prepared: (turn.prepared ?? []).filter(item => !item.saved) };
  const rest = confirms.length ? entryReviewMessages(groupId, waiting).slice(1) : [];
  const marks = savedCards.map(card => card.saved?.ref).filter(Boolean).join(' · ');
  const byId = new Map(savedCards.map(card => [card.id, card]));
  const savedItems = (turn.prepared ?? []).filter(item => item.saved && item.proposalId && byId.has(item.proposalId) && item.entry.kind && item.entry.amount !== null && item.entry.date);
  // Each record this paste made, kept a day with the card for 🗑 and ลบทั้งหมด (lineEntryDelete.ts); a payment on older work
  // is not one of them, so its job is never removed from here.
  const refs = savedItems.flatMap((item, at): SavedRecordRef[] => {
    const saved = byId.get(item.proposalId!)!.saved;
    const id = /^(expense|job)_id=([\w-]{1,128})$/.exec(saved?.ref ?? '');
    const table = saved?.kind === 'add_expense' ? 'expense' : saved?.kind === 'add_job' ? 'job' : null;
    return id && table && id[1] === table ? [{ kind: 'saved_record', table, id: id[2], name: saved?.name || item.entry.name, amount: item.entry.amount!, at, ...(saved?.sheetRow ? { sheetRow: saved.sheetRow } : {}) }] : [];
  });
  const deleteGroup = `g${randomBytes(12).toString('hex')}`;
  const kept = refs.length ? await (deps.saveGroup ?? saveCardGroup)(user.user_id, deleteGroup, { cards: refs, files: 0 }).then(() => true, () => false) : false;
  const deletable = new Set(kept ? refs.map(ref => ref.at) : []);
  const pictures = savedJobPictures(savedCards, user);
  const rows = savedItems.map((item, at): SavedEntryRow => ({ ...(pictures.size && item.entry.kind === 'job' ? { picture: pictureSquare(pictures.get(item.proposalId!)) } : {}), kind: item.entry.kind!, name: byId.get(item.proposalId!)!.saved?.name || item.entry.name, amount: item.entry.amount!, date: item.entry.date!, category: item.entry.category,
    client: item.entry.client, path: byId.get(item.proposalId!)!.path, deletable: deletable.has(at),
    ...(item.entry.kind === 'job' && item.entry.deliverBy ? { sendOn: item.entry.deliverBy, ...reminderOfRow(byId.get(item.proposalId!)!) } : {}) }));
  // The card alone when everything was saved (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); what waits or failed is still said.
  const words = withoutSavedWords(turn.text);
  return { messages: [...(words ? [{ type: 'text', text: words.slice(0, 4800) }] : []), rows.length ? savedEntriesMessage(rows, turn.batch.today, kept ? deleteGroup : undefined) : savedListMessage(savedCards, user), ...rest].slice(0, 5) as LineMessage[],
    text: `${turn.text}${marks ? `\n[บันทึกแล้ว: ${marks}]` : ''}` };
}

/**
 * One job typed with the day it is sent ("รับงานถ่ายเมนูคาเฟ่ 6,000 ส่ง 8 ม.ค.", owner 2026-12-23): read by the rules
 * (services/jobLine.ts), prepared and saved with เลขา's own tool, so it is the card เลขา makes: its photograph, the pay day, the
 * delivery reminder with แก้ไขเวลา. No model, no tokens. Null when nothing was prepared (the draft saves it as before).
 */
export async function lineDatedJob(user: UserRow, text: string, deps: { db?: AssistantDb; now?: Date; confirm?: (proposalId: string) => Promise<ConfirmResult> } = {}): Promise<{ messages: LineMessage[]; text: string } | null> {
  const now = deps.now ?? new Date();
  const call = presetRecordCall(text, todayInBangkok(now));
  // Only a day still to send it on; a job sent already is the draft's.
  const asked = call?.args as { delivery_date?: string; delivered?: boolean } | undefined;
  if (call?.name !== 'propose_add_job' || !asked?.delivery_date || asked.delivered) return null;
  const db = deps.db ?? supabaseAssistantDb;
  const { user: account, versions, absentRecords } = await db.loadAccount(user.user_id);
  if (account.user_id !== user.user_id) return null;
  const reader = { ...account, notif_settings: { ...(account.notif_settings ?? {}), ...(user.notif_settings ?? {}) } } as UserRow;
  const proposals = { save: (proposal: Parameters<AssistantDb['saveProposal']>[0]) => db.saveProposal({ ...proposal, baseVersion: proposalBaseVersion(proposal, versions, absentRecords) }) };
  const run = createToolbox({ user: reader, proposals, memory: { remember: async () => undefined }, now, channel: 'line', reminderTier: db.reminderTier ? () => db.reminderTier!(user.user_id) : undefined });
  const card = (await run(call)).card as ConfirmCard | undefined;
  if (card?.kind !== 'confirm') return null;
  let done: ConfirmResult;
  try { done = await (deps.confirm ?? (id => confirmProposal(db, user.user_id, id, { channel: 'line', sheetAfterReply: true })))(card.id); }
  catch {
    // It may have been saved before the failure: said, never saved a second time.
    console.error('line-assistant: a dated job was not saved');
    const sorry = 'บันทึกงานนี้ไม่สำเร็จ กรุณาตรวจในหน้างานก่อนส่งใหม่อีกครั้ง';
    return { messages: [{ type: 'text', text: sorry }], text: sorry };
  }
  const ref = recordRef(done);
  const saved: ConfirmCard = { ...card, status: 'applied', ...(done.path ? { path: done.path } : {}),
    saved: { kind: done.kind, ...(done.name ? { name: done.name } : {}), ...(done.client ? { client: done.client } : {}), ...(done.startDate ? { startDate: done.startDate } : {}), ...(done.photo ? { photo: done.photo } : {}), ref },
    ...(done.reminder && done.jobId ? { appointment: { id: done.jobId, jobId: done.jobId, title: done.name || 'งาน', date: done.reminder.at, start: done.reminder.time,
      remindAt: done.reminder.at, remindTime: done.reminder.time, ...(done.reminder.about ? { about: done.reminder.about } : {}) } } : {}) };
  const named = [done.name, done.client].filter(Boolean).join(' · ');
  return { messages: [savedMoneyMessage([saved], reader)], text: `บันทึกงาน “${done.name || 'งาน'}” แล้วครับ\n${savedMark('เพิ่มงานแล้ว', named, ref)}` };
}

/** The light model's category guess for an account that agreed to เลขา (guessCategory.ts, about USD 0.0002); null otherwise. */
async function guessEntryCategory(user: UserRow, name: string): Promise<string | null> {
  try {
    const [{ aiConfig }, { guessCategory }, { hasConsent }, { allExpenseCategories, fitCategory }] = await Promise.all([
      import('./config.js'), import('./guessCategory.js'), import('../repositories/consents.js'), import('../../../shared/expenseCategory.js')]);
    const config = aiConfig();
    if (!config.geminiKey || !(await hasConsent(user.user_id, 'ai'))) return null;
    return fitCategory((await guessCategory(config, name, allExpenseCategories(user.settings))).choice, name, user.settings);
  } catch { return null; }
}

/**
 * Several records saved at once, as one card numbered 1, 2, 3 … (owner, 2026-12-13: "ถ้ามันจะเยอะ ... ทำเป็นการ์ดมาเลย แบบว่า
 * 1234"): each row its amount, category and day; แก้ไข opens the records. One record is its own done slip.
 */
export function savedListMessage(saved: ConfirmCard[], user: PictureAccount = {}): LineMessage {
  if (saved.length === 1) return savedMoneyMessage(saved, user);
  const pictures = savedJobPictures(saved, user);
  const row = (card: ConfirmCard, ...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
  // The look of the card of many records (owner, 2026-12-22: "ออกแบบ UI ใหม่", services/lineSavedCard.ts): each record its kind
  // pill, the name with the amount in its colour, a short line under it, a job's reminder in its cream box with แก้ไขเวลา.
  const rows = saved.map((card): SavedListRow & { figure: number | null } => {
    const name = card.saved?.name || row(card, 'งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ') || card.title;
    const amount = row(card, ...MONEY_WORDS) ?? '—';
    // A job in the list (owner, 2026-12-21: "ถ้า…บันทึกงานเยอะๆหลายๆงานก็เอาเป็นข้อมูลย่อๆก็ได้เหมือนรายจ่าย"): its client, then
    // when the money comes, as short as an expense's category and date.
    if (card.saved?.kind === 'add_job') {
      const reminder = jobReminderOf(card);
      const kind: SavedCardKind = jobPaid(card) ? 'income' : 'job';
      return { ...(pictures.size ? { picture: pictureSquare(pictures.get(card.id)) } : {}), kind, name, amount: kind === 'income' ? `+${amount}` : amount, figure: amountOf(amount), label: clientOf(card) ?? NO_CLIENT, lines: [jobPaymentLine(card)],
        reminder: reminder ? { label: reminderLabel(card), when: reminderWhen(reminder), action: timePicker(reminder) } : null };
    }
    const expense = card.saved?.kind === 'add_expense';
    return { kind: expense ? 'expense' : 'income', name, amount: `${expense ? '−' : '+'}${amount}`, figure: amountOf(amount),
      label: expense ? row(card, 'หมวดหมู่', 'หมวด') : clientOf(card), lines: [row(card, 'วันที่', 'วันที่รับเงิน', 'วันที่จ่าย')] };
  });
  const total = (kind: SavedCardKind) => rows.filter(item => item.kind === kind && item.figure !== null).reduce((sum, item) => sum + item.figure!, 0);
  const totals = ([['income', '+'], ['expense', '−'], ['job', 'รอรับ ']] as const).flatMap(([kind, sign]) => (total(kind) ? [{ kind, text: `${sign}${bahtText(total(kind))}` }] : []));
  const allExpense = saved.every(card => card.saved?.kind === 'add_expense');
  const allIncome = saved.every(card => card.saved?.kind !== 'add_expense');
  const open = lineAppLink(allExpense ? '/incomeExpense' : allIncome ? '/jobs' : '/incomeExpense', 'ดูในแอป');
  return lineSavedListCard({
    altText: `บันทึกแล้ว ${saved.length} รายการ`, rows, totals, ...(saved.every(card => card.saved?.kind === 'add_job') ? { head: 'job' as const } : {}),
    buttons: open ? [{ label: open.label, action: { type: 'uri', uri: open.uri }, primary: true }] : [],
  });
}

const DONE: Record<string, { title: string; character: 'working' | 'received' | 'cancelled' | 'spent' }> = {
  add_job: { title: 'เพิ่มงานแล้ว', character: 'working' },
  add_expense: { title: 'บันทึกรายจ่ายแล้ว', character: 'spent' },
  record_payment: { title: 'บันทึกรับเงินแล้ว', character: 'received' },
  edit_job: { title: 'แก้ไขงานแล้ว', character: 'working' },
  delete_job: { title: 'ลบงานแล้ว', character: 'cancelled' },
  // Goals, open to every plan since 2026-12-07.
  add_goal: { title: 'ตั้งเป้าหมายแล้ว', character: 'working' },
  edit_goal: { title: 'แก้ไขเป้าหมายแล้ว', character: 'working' },
  delete_goal: { title: 'ลบเป้าหมายแล้ว', character: 'cancelled' },
  goal_deposit: { title: 'บันทึกเงินเข้าเป้าหมายแล้ว', character: 'working' },
  goal_withdraw: { title: 'บันทึกถอนจากเป้าหมายแล้ว', character: 'working' },
};

type ConfirmCard = Extract<AssistantCard, { kind: 'confirm' }>;
const MONEY_WORDS = ['จำนวนเงิน', 'ยอดรับ', 'ยอดเงิน', 'มูลค่างาน', 'มูลค่า'];
/** Money saved at once, said in LINE: one slim done slip per record (the slip a saved expense or income has everywhere), side
 *  by side when several; แก้ไข opens it, and an expense also has ดูใบรับรองแทนใบเสร็จ. */
// A saved job, said in full (owner, 2026-12-21: "อยากให้…ได้เห็นข้อมูลว่าโอเคเข้าวันที่เท่าไหร่ลูกค้าชื่ออะไร…ถ้าไม่มีตรงลูกค้าก็ให้ขีดว่า
// ไม่มีชื่อลูกค้า"): the job card's own rows, read back from what was saved.
const NO_CLIENT = 'ไม่มีชื่อลูกค้า';
const fieldOf = (card: ConfirmCard, ...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
const clientOf = (card: ConfirmCard) => {
  const client = (card.saved?.client ?? fieldOf(card, 'ลูกค้า', 'ได้จาก') ?? '').trim();
  return client && !/^(?:-|—|ไม่ระบุ|ไม่มี|ไม่ระบุลูกค้า|ไม่มีลูกค้า)$/.test(client) ? client : null;
};
/** When the money comes: "23 ธ.ค. 2569", "เมื่อส่งงาน", "30 วันหลังส่งงาน" (the card's ครบกำหนดรับเงิน without "(เครดิต 0 วัน)"). */
const dueOf = (card: ConfirmCard) => {
  const due = fieldOf(card, 'ครบกำหนดรับเงิน');
  if (!due) return null;
  const after = due.match(/^เครดิต (\d+) วันหลังส่งงาน$/);
  if (after) return after[1] === '0' ? 'เมื่อส่งงาน' : `${after[1]} วันหลังส่งงาน`;
  return due.replace(/ \(เครดิต 0 วัน\)$/, '');
};
/** Where the money of a saved job stands, as one line label and value. */
function jobPayment(card: ConfirmCard): { label: string; value: string } | null {
  const paid = fieldOf(card, 'การชำระ');
  if (paid && /^จ่ายครบแล้ว /.test(paid)) return { label: 'รับเงินแล้ว', value: paid.replace(/^จ่ายครบแล้ว /, '') };
  if (paid && paid !== 'ยังไม่จ่าย') return { label: 'การชำระ', value: paid };
  return { label: 'วันรับเงิน', value: dueOf(card) ?? 'ยังไม่กำหนด' };
}
// The job's reminder inside its card (owner, 2026-12-22: "รวมตั๋วเตือนส่งงานเข้าการ์ดงานเลย"): when it comes, and แก้ไขเวลา, the
// picker the ticket had; no ticket of its own under the card.
const jobReminderOf = (card: ConfirmCard) => (card.appointment?.jobId && card.appointment.remindAt && card.appointment.remindTime ? card.appointment : null);
const reminderLabel = (card: ConfirmCard) => `เตือน${card.appointment?.about || 'ส่งงาน'}`;
const reminderWhen = (info: NonNullable<ReturnType<typeof jobReminderOf>>) => `${shortDay(info.remindAt!)} ${info.remindTime} น.`;
/** "ไม่ได้ตั้ง (โควต้าเตือนเดือนนี้ครบแล้ว)": the card's own words when the reminder could not be set. */
const reminderRefused = (card: ConfirmCard) => {
  const value = fieldOf(card, 'เตือนส่งงานใน LINE');
  return value && /^ไม่ได้ตั้ง/.test(value) ? value : null;
};
/** A pasted job's reminder, for its row: the time it was set for, or that the month's reminders were used up. */
function reminderOfRow(card: ConfirmCard): Pick<SavedEntryRow, 'remind' | 'noReminder'> {
  if (reminderRefused(card)) return /โควต้า/.test(reminderRefused(card)!) ? { noReminder: true } : {};
  const time = /เวลา (\d{1,2}:\d{2})/.exec(fieldOf(card, 'เตือนส่งงานใน LINE') ?? '')?.[1];
  return time ? { remind: time } : {};
}
/** The short line of a job in a list card ("รับเงิน 23 ธ.ค. 2569"), like an expense's date. */
function jobPaymentLine(card: ConfirmCard): string | null {
  const pay = jobPayment(card);
  if (!pay) return null;
  if (pay.label === 'วันรับเงิน') return pay.value === 'ยังไม่กำหนด' ? 'ยังไม่กำหนดวันรับเงิน' : `รับเงิน${pay.value.startsWith('เมื่อ') ? '' : ' '}${pay.value}`;
  return pay.label === 'รับเงินแล้ว' ? `รับเงินแล้ว ${pay.value}` : pay.value;
}
/** Money of a saved job already in (paid in full or in part): its card is money in. */
const jobPaid = (card: ConfirmCard) => { const pay = jobPayment(card); return pay?.label === 'รับเงินแล้ว' || pay?.label === 'การชำระ'; };
// A saved job wears the photograph it has on the board (owner, 2026-12-23; services/lineJobPicture.ts). The jobs just saved are not in
// the account as it was read, so they are added to it: the board picks each picture knowing the jobs begun around it.
type PictureAccount = { jobs?: readonly unknown[]; settings?: unknown };
const savedJobId = (card: ConfirmCard) => /^job_id=([\w-]{1,128})$/.exec(card.saved?.ref ?? '')?.[1] ?? new URLSearchParams(card.path?.split('?')[1] ?? '').get('job');
function savedJobPictures(saved: ConfirmCard[], user: PictureAccount): Map<string, BoardCoverId> {
  const jobs = saved.filter(card => card.saved?.kind === 'add_job').flatMap(card => {
    const id = savedJobId(card);
    return id ? [{ card: card.id, id, name: card.saved?.name || fieldOf(card, 'งาน', 'ชื่องาน') || '', type: fieldOf(card, 'ประเภทงาน') ?? '', startDate: card.saved?.startDate ?? todayInBangkok(), photo: card.saved?.photo }] : [];
  });
  const all = jobs.length ? jobPicturesOf(user, jobs) : new Map<string, BoardCoverId>();
  return new Map(jobs.flatMap(job => (all.has(job.id) ? [[job.card, all.get(job.id)!] as const] : [])));
}
const pictureSquare = (cover: BoardCoverId | undefined) => (cover && jobPictureUrl(cover, true)) || null;
function savedJobMessage(card: ConfirmCard, user: PictureAccount): LineMessage {
  const other = fieldOf(card, 'ประเภท') === 'รายรับอื่น (ไม่ใช่ค่างาน)';
  const name = card.saved?.name || fieldOf(card, 'งาน', 'ชื่องาน', 'รายรับ') || card.title;
  const client = clientOf(card);
  const pay = jobPayment(card);
  const type = fieldOf(card, 'ประเภทงาน');
  const wht = fieldOf(card, 'หัก ณ ที่จ่าย');
  const net = fieldOf(card, 'รับจริง');
  const status = other ? undefined : fieldOf(card, 'สถานะงาน');
  const title = DONE[card.saved!.kind]?.title ?? 'บันทึกแล้ว';
  const reminder = jobReminderOf(card);
  const refused = reminder ? null : reminderRefused(card);
  const amount = fieldOf(card, ...MONEY_WORDS) ?? '—';
  // A job paid already, or other income: the money-in card; otherwise the work card (owner, 2026-12-22: "ออกแบบ UI ใหม่").
  const paid = jobPaid(card);
  // Money still to come is never the money-in card, whoever sends it (owner, 2026-12-24).
  const kind: SavedCardKind = paid ? 'income' : 'job';
  const cover = kind === 'job' && !other ? savedJobPictures([card], user).get(card.id) ?? null : null;
  const facts = [
    // Its status, its day and whether it is paid, as in the computer's table (owner, 2026-12-24); a card prepared without them says the old line.
    ...(other ? [] : card.now ? savedJobNow(card.now, pay?.label === 'วันรับเงิน') : status ? [{ label: 'สถานะงาน', value: status }] : []),
    ...(wht && wht !== 'ไม่มี' ? [{ label: 'หัก ณ ที่จ่าย', value: wht }] : []),
    ...(net ? [{ label: 'รับจริง', value: net, bold: true }] : []),
    ...(pay ? [{ ...pay, day: pay.label === 'วันรับเงิน' }] : []),
    ...card.changes.filter(item => /^งวด/.test(item.label) && item.value).slice(0, 6).map(item => ({ label: item.label, value: item.value })),
  ];
  const edit = lineAppLink(card.path || '/jobs', 'แก้ไขงาน');
  return lineSavedCard({
    kind, cover,
    altText: [`${title}: ${name}`, client ?? NO_CLIENT, amount, jobPaymentLine(card),
      reminder ? `${reminderLabel(card)} ${reminderWhen(reminder)}` : null].filter(Boolean).join(' · '),
    tag: other ? { text: 'รายรับอื่น' } : paid ? { text: pay?.label === 'รับเงินแล้ว' ? 'รับเงินแล้ว' : 'รับบางส่วน' } : { text: 'งานใหม่' },
    label: other ? null : type,
    amount: kind === 'income' ? `+${amount}` : amount, name,
    under: other ? (client ? { text: `ได้จาก ${client}` } : null) : { text: client ?? NO_CLIENT, muted: !client },
    facts,
    reminder: reminder ? { label: reminderLabel(card), when: reminderWhen(reminder), action: timePicker(reminder, 'แก้ไขเวลาเตือน') } : null,
    note: refused ? `${reminderLabel(card)}: ${refused}` : null,
    buttons: edit ? [{ label: edit.label, action: { type: 'uri', uri: edit.uri }, primary: true }] : [],
  });
}

export function savedMoneyMessage(saved: ConfirmCard[], user: PictureAccount = {}): LineMessage {
  // Several saved together (owner, 2026-12-17: "ถ้าเป็นรายการยาวๆ แนะนำให้ทำการ์ดเดียว"): one card, a row each.
  if (saved.length > 1) return savedListMessage(saved, user);
  const card = saved[0];
  if (card.saved?.kind === 'add_job') return savedJobMessage(card, user);
  // One expense or one payment (owner, 2026-12-22: "ถ้ารายจ่าย 1 รายการก็ไม่ค่อยมีสีสัน"): its own head, the amount large in its
  // colour, the name, then the day and the account; แก้ไข opens it, an expense also has ดูใบรับรองแทนใบเสร็จ.
  const expense = card.saved!.kind === 'add_expense';
  const row = (...labels: string[]) => card.changes.find(item => labels.includes(item.label) && item.value && item.value !== '—')?.value;
  const name = card.saved!.name || row('งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ') || card.title;
  const client = clientOf(card);
  const amount = row(...MONEY_WORDS) ?? '—';
  const title = DONE[card.saved!.kind]?.title ?? 'บันทึกแล้ว';
  const receipt = expense ? lineReceiptLink(card.path) : undefined;
  const edit = lineAppLink(card.path || (expense ? '/incomeExpense' : '/jobs'), 'แก้ไข');
  return lineSavedCard({
    kind: expense ? 'expense' : 'income',
    altText: [`${title}: ${name}`, amount, expense ? row('หมวดหมู่', 'หมวด') : client].filter(Boolean).join(' · '),
    label: expense ? row('หมวดหมู่', 'หมวด') : null,
    amount: `${expense ? '−' : '+'}${amount}`, name,
    under: client ? { text: expense ? client : `จาก ${client}` } : null,
    facts: [
      { label: expense ? 'วันที่จ่าย' : 'วันที่รับเงิน', value: row('วันที่', 'วันที่รับเงิน', 'วันที่จ่าย') ?? '' },
      { label: expense ? 'จ่ายจากบัญชี' : 'เข้าบัญชี', value: row('บัญชี', 'จ่ายจากบัญชี') ?? '' },
    ],
    buttons: [
      ...(receipt ? [{ label: receipt.label, action: { type: 'uri', uri: receipt.uri } }] : []),
      ...(edit ? [{ label: edit.label, action: { type: 'uri', uri: edit.uri }, primary: true }] : []),
    ],
  });
}

/** One line of the answer, when a list card carries the rest (owner, 2026-12-17: "ข้อความที่มึงตอบ…บรรทัดเดียวก็ได้"). */
export function oneLine(text: string): string {
  const first = text.split(/\n+/).map(line => line.trim()).find(Boolean) ?? '';
  if (first.length <= 160) return first;
  const cut = first.slice(0, 160);
  const end = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('ครับ') >= 0 ? cut.lastIndexOf('ครับ') + 4 : -1);
  return (end > 60 ? cut.slice(0, end) : cut).trim();
}

/** The file links, replaceable for tests (lineFileLinks.ts). */
export interface LineFileLinkDeps { take: typeof takeFileForProposal; attach: typeof attachFileToRecord; dropFiles?: typeof dropFilesOfCancelled; picture?: (userId: string, documentId: string) => Promise<LineMessage | null>;
  /** Writes the saved record into LINE's short history (tests replace it). */
  keepHistory?: (user: UserRow, mark: string) => Promise<void>;
  /** Takes cancelled cards out of LINE's short history (tests replace it). */
  forget?: (user: UserRow, ids: string[]) => Promise<void> }

/** A card confirmed by a tap, said in LINE's short history: เลขา asked later ("บันทึกยัง") knows it was saved (crossChannel.ts). */
const keepSavedInHistory = async (user: UserRow, mark: string) =>
  (await import('../services/lineAssistant.js')).saveChatHistory(user, '[กดยืนยันบนการ์ด]', mark);

/** A cancelled card is forgotten: its mark, and its exchange when nothing else is left of it (crossChannel.ts). */
const forgetInHistory = async (user: UserRow, ids: string[]) => {
  const kept = await (await import('../services/lineAssistant.js')).forgetCancelledCards(user.user_id, user.notif_settings, ids);
  if (kept) user.notif_settings = { ...(user.notif_settings || {}), chatHistory: kept };
};

/** ยืนยัน / ยกเลิก on a confirmation card in LINE. A card prepared from a file sent in LINE gets that file attached. */
export async function lineAssistantCommand(user: UserRow, command: { action: 'confirm' | 'cancel'; proposalId: string },
  links: LineFileLinkDeps = { take: takeFileForProposal, attach: attachFileToRecord }): Promise<LineMessage[]> {
  if (command.action === 'cancel') {
    const cancelled = await supabaseAssistantDb.cancelProposal(user.user_id, command.proposalId);
    if (cancelled) await (links.forget ?? forgetInHistory)(user, [command.proposalId]).catch(() => console.error('line-assistant: the cancelled card was not forgotten'));
    // A card prepared from a picture sent in LINE takes its picture out of คลังเอกสาร with it.
    const fromFile = (user.notif_settings as { lineFileProposals?: Record<string, unknown> } | undefined)?.lineFileProposals?.[command.proposalId];
    const dropped = cancelled && fromFile ? await (links.dropFiles ?? dropFilesOfCancelled)(user.user_id, [command.proposalId]).catch(() => 0) : 0;
    return [cancelled
      ? lineDoneCard({ kind: 'cancelled', status: 'ยกเลิกรายการแล้ว', altText: 'ยกเลิกรายการแล้ว ไม่ได้บันทึก',
        rows: [{ name: 'รายการนี้ไม่ได้ถูกบันทึก', lines: [dropped ? 'ลบรูปที่ส่งมาออกจากคลังเอกสารแล้ว' : null, 'พิมพ์บอกเลขาใหม่ได้เลย เมื่อพร้อม'] }] })
      : { type: 'text', text: 'รายการนี้ยืนยันไปแล้วหรือหมดเวลาแล้วครับ' }];
  }
  try {
    const done = await confirmProposal(supabaseAssistantDb, user.user_id, command.proposalId, { channel: 'line' });
    // An appointment (settings.appointments, owner 2026-12-12) is saved as a settings change that opens the calendar.
    const appointment = done.path === '/calendar';
    const label = appointment ? { title: /^ลบ/.test(done.title ?? '') ? 'ลบนัดแล้ว' : 'บันทึกนัดแล้ว', character: 'working' as const }
      : DONE[done.kind] ?? { title: 'บันทึกแล้ว', character: 'working' as const };
    // Saved already: attaching the file never costs the confirmation.
    // Only a card prepared from a file sent in LINE looks for it (the account's private state comes with notif_settings).
    let attached: string | null = null;
    const fromFile = (user.notif_settings as { lineFileProposals?: Record<string, unknown> } | undefined)?.lineFileProposals?.[command.proposalId];
    if (fromFile) {
      try {
        const fileId = await links.take(user.user_id, command.proposalId);
        if (fileId) attached = await links.attach(user.user_id, fileId, done as { kind: string; jobId?: string; recordId?: string });
      } catch { console.error('line-assistant: the file was not attached'); }
    }
    // Which record, by name and client (owner, 2026-11-15: "กูไม่รู้ว่ามันเป็นงานคลิปไหน มึงเขียนกำกับด้วย"), as the slim slip of
    // design B: a finished record has no big header.
    const name = (done as { name?: string }).name;
    const client = (done as { client?: string }).client;
    await (links.keepHistory ?? keepSavedInHistory)(user, savedMark(label.title, name ? (client ? `${name} · ${client}` : name) : null, recordRef(done)))
      .catch(() => console.error('line-assistant: the confirmed card was not noted in the chat history'));
    const kind: DoneKind = /^delete/.test(done.kind) ? 'cancelled' : /goal/.test(done.kind) ? 'goal' : /expense/.test(done.kind) ? 'expense' : done.kind === 'record_payment' ? 'income'
      : /document|issuer/.test(done.kind) ? 'document' : 'job';
    const sheetLine = done.sheet?.status === 'written' ? `ลงชีต: แถว ${done.sheet.row} แท็บ ${done.sheet.tab} ใน ${done.sheet.file}`
      : done.sheet?.status === 'failed' ? `ยังไม่ได้ลงชีต: ${done.sheet.error}` : null;
    // A new document made by ยืนยัน on เลขา's card arrives as its picture too (owner, 2026-12-08), after the card.
    const documentId = done.kind === 'add_document' ? (done as { documentId?: string }).documentId : undefined;
    const picture = documentId ? await (links.picture ?? documentPictureMessage)(user.user_id, documentId) : null;
    // ...and its client link right under the card: a line saying which link it is, then the link alone (owner, 2026-12-09).
    const clientLink = documentId ? (done as { clientLink?: { url: string; intro: string } }).clientLink : undefined;
    return [lineDoneCard({
      kind, status: label.title, altText: name ? `${label.title}: ${name}` : label.title,
      rows: [{ name: name ? (client ? `${name} · ${client}` : name) : label.title, lines: [done.goal ? goalProgressText(done.goal.current, done.goal.target) : 'บันทึกในแอปแล้ว', attached ? `แนบกับ ${attached} ในคลังเอกสารแล้ว` : null, sheetLine] }],
      // How the job stands now, as in the computer's table (owner, 2026-12-24).
      ...(done.job && done.job.type !== OTHER_INCOME_TYPE ? { rowsUnder: jobNowRows(jobNow(done.job, user.settings, todayInBangkok())) } : {}),
      ...(done.goal ? { progress: goalPercent(done.goal.current, done.goal.target) } : {}),
      action: kind === 'expense' && done.kind === 'add_expense' && !attached ? lineReceiptLink(done.path) : undefined,
      footer: lineAppLink(done.path || '/jobs', kind === 'goal' ? 'ดูเป้าหมาย' : appointment ? 'เปิดตารางงาน' : 'เปิดในแอป'),
    }), ...(clientLink ? [{ type: 'text', text: clientLink.intro }, { type: 'text', text: clientLink.url }] as LineMessage[] : []), ...(picture ? [picture] : []),
      // When เลขา reminds about the job, as the reminder capsule with แก้ไขเวลา (owner, 2026-12-13: a saved job is reminded on
      // its delivery day without being asked; "ก็โอเค" to both cards, เพิ่มงานแล้ว then the capsule).
      ...(done.reminder && kind === 'job' && done.jobId ? [appointmentSetMessage([{ id: done.jobId, jobId: done.jobId, title: name || 'งาน', date: done.reminder.at,
        start: done.reminder.time, remindAt: done.reminder.at, remindTime: done.reminder.time, ...(done.reminder.about ? { about: done.reminder.about } : {}) }])] : [])];
  } catch (error) {
    if (error instanceof HttpError && error.status < 500) return [{ type: 'text', text: error.message }];
    throw error;
  }
}

/** Replaceable parts of the group commands, for tests. */
export interface LineGroupDeps {
  confirm?: (userId: string, proposalId: string) => Promise<{ kind: string; path?: string; jobId?: string; recordId?: string;
    sheet?: { status: string; url?: string; tab?: string; row?: number; file?: string } | null }>;
  cancel?: (userId: string, proposalId: string) => Promise<boolean>;
  drop?: typeof dropCardGroup;
  take?: typeof takeFilesForProposals;
  attach?: typeof attachFilesToRecords;
  dropFiles?: typeof dropFilesOfCancelled;
  forget?: (user: UserRow, ids: string[]) => Promise<void>;
  now?: Date;
}

/**
 * บันทึกทั้งหมด / ดูทีละใบ / ยกเลิกทั้งหมด on the one card for several pictures (owner, 2026-11-06: "การ์ดเดียว + บันทึก
 * ทั้งหมด"). Every card is confirmed on its own, so each keeps the app's checks; one already confirmed with ดูทีละใบ is
 * counted, not saved twice.
 */
/** ลบ N ไฟล์ / ไม่ลบ on เลขา's ลบไฟล์ card (owner, 2026-12-05): only this account's files, the ones the card listed. */
export async function lineVaultDeleteCommand(user: UserRow, command: { action: 'delete' | 'keep'; groupId: string },
  deps: { now?: Date; drop?: typeof dropCardGroup; remove?: (userId: string, ids: string[]) => Promise<{ deleted: number }> } = {}): Promise<LineMessage[]> {
  const group = cardGroupOf(user.notif_settings, command.groupId, deps.now);
  const card = group?.cards.find((item): item is Extract<AssistantCard, { kind: 'vault_delete' }> => Boolean(item) && (item as AssistantCard).kind === 'vault_delete');
  if (!card) return [{ type: 'text', text: 'การ์ดนี้หมดเวลาแล้ว หรือกดไปแล้วครับ พิมพ์บอกเลขาอีกครั้งได้เลย' }];
  await (deps.drop ?? dropCardGroup)(user.user_id, command.groupId).catch(() => undefined);
  if (command.action === 'keep') return [{ type: 'text', text: 'ไม่ได้ลบไฟล์ใดครับ ไฟล์ทั้งหมดยังอยู่ในคลังเอกสาร' }];
  const remove = deps.remove ?? (async (userId: string, ids: string[]) => (await import('../services/vault.js')).deleteVaultFiles({ kind: 'user', id: userId }, ids));
  const { deleted } = await remove(user.user_id, card.files.map(file => file.id));
  return [lineDoneCard({ kind: 'cancelled', status: 'ลบแล้ว', altText: `ลบ ${deleted} ไฟล์ออกจากคลังเอกสารแล้ว`,
    rows: card.files.slice(0, 10).map(file => ({ name: file.fileName || 'ไฟล์', lines: [file.recordName ? `เคยอยู่กับ ${file.recordName}` : 'ลบออกจากคลังเอกสารแล้ว'] })),
    ...(card.files.length > 10 ? { more: `และอีก ${card.files.length - 10} ไฟล์` } : {}),
    note: deleted === card.files.length ? `ลบ ${deleted} ไฟล์แล้ว งานและรายจ่ายยังอยู่ครบ` : `ลบได้ ${deleted} จาก ${card.files.length} ไฟล์ ไฟล์ที่เหลือถูกลบไปก่อนแล้ว งานและรายจ่ายยังอยู่ครบ` })];
}

export async function lineGroupCommand(user: UserRow, command: { action: 'confirm' | 'cancel' | 'show'; groupId: string; kind?: EntryKind }, deps: LineGroupDeps = {}): Promise<LineMessage[]> {
  const group = cardGroupOf(user.notif_settings, command.groupId, deps.now);
  if (!group) return [{ type: 'text', text: 'การ์ดนี้หมดเวลาแล้วครับ ส่งใหม่หรือพิมพ์บอกเลขาอีกครั้งได้เลย' }];
  const every = group.cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => Boolean(card) && (card as AssistantCard).kind === 'confirm');
  // ยืนยันรายรับ / รายจ่าย / งาน on a paste of many records: only that kind's cards; the group stays for the rest.
  const cards = command.kind ? every.filter(card => group.kinds?.[card.id] === command.kind) : every;
  if (!cards.length) return [{ type: 'text', text: 'ไม่มีรายการในกลุ่มนี้ที่รอยืนยันแล้วครับ' }];
  if (command.action === 'show') return lineAssistantReply('', cards);
  const drop = deps.drop ?? dropCardGroup;
  if (command.action === 'cancel') {
    for (const card of cards) await (deps.cancel ?? ((id, proposal) => supabaseAssistantDb.cancelProposal(id, proposal)))(user.user_id, card.id).catch(() => false);
    await drop(user.user_id, command.groupId).catch(() => undefined);
    await (deps.forget ?? forgetInHistory)(user, cards.map(card => card.id)).catch(() => console.error('line-assistant: the cancelled cards were not forgotten'));
    const dropped = group.files ? await (deps.dropFiles ?? dropFilesOfCancelled)(user.user_id, cards.map(card => card.id)).catch(() => 0) : 0;
    return [lineDoneCard({ kind: 'cancelled', status: 'ยกเลิกทั้งหมดแล้ว', altText: `ยกเลิก ${cards.length} รายการแล้ว`,
      rows: cards.slice(0, 10).map(card => ({ name: cardLine(card).name, lines: ['ไม่ได้บันทึก'] })),
      ...(cards.length > 10 ? { more: `และอีก ${cards.length - 10} รายการ` } : {}),
      note: dropped ? `ลบรูปที่ส่งมา ${dropped} รูปออกจากคลังเอกสารแล้ว ส่งรูปใหม่หรือพิมพ์บอกเลขาได้เลย` : group.files ? 'รูปยังอยู่ในคลังเอกสาร ส่งรูปใหม่หรือพิมพ์บอกเลขาได้เลย' : 'พิมพ์บอกเลขาใหม่ได้เลย เมื่อพร้อม' })];
  }
  let saved = 0;
  let already = 0;
  let failed = 0;
  let path: string | undefined;
  const confirmed: { id: string; done: { kind: string; jobId?: string; recordId?: string } }[] = [];
  // Rows written to the person's sheet, so the answer says where and opens them selected (owner, 2026-11-16).
  const sheetRows: { url: string; tab: string; file: string; row: number }[] = [];
  // What became of each card, named in the card that answers (owner, 2026-11-15: "เขียนกำกับ ... ว่าแก้ไขคลิปไหนบ้าง").
  const marks = new Map<string, { text: string; bad?: boolean }>();
  // A long list (owner, 2026-12-17: fifteen Grab trips in one card) is saved in runs of its own, five at a time with their
  // sheet rows written together (entrySave.ts), so the answer comes inside LINE's time; what a run did not save is tried here.
  const batched = !deps.confirm && cards.length > ROUND_SIZE
    ? await saveEntries(cards.map(card => card.id), { userId: user.user_id, channel: 'line', confirm: id => confirmProposal(supabaseAssistantDb, user.user_id, id, { channel: 'line' }) })
      .catch(() => new Map<string, EntryDone>())
    : new Map<string, EntryDone>();
  for (const card of cards) {
    try {
      const early = batched.get(card.id);
      const done = early ?? await (deps.confirm ?? ((id, proposal) => confirmProposal(supabaseAssistantDb, id, proposal, { channel: 'line' })))(user.user_id, card.id);
      saved += 1;
      path ??= done.path;
      confirmed.push({ id: card.id, done });
      marks.set(card.id, { text: 'บันทึกแล้ว' });
      const sheet = (done as { sheet?: { status: string; url?: string; tab?: string; row?: number; file?: string } | null }).sheet;
      if (sheet?.status === 'written' && sheet.row) sheetRows.push({ url: sheet.url ?? '', tab: sheet.tab ?? '', file: sheet.file ?? '', row: sheet.row });
    } catch (error) {
      // Confirmed already (ดูทีละใบ), or no longer waiting: counted, never saved twice.
      if (error instanceof HttpError && error.status === 409) { already += 1; marks.set(card.id, { text: 'ยืนยันไว้ก่อนแล้ว' }); }
      else { failed += 1; marks.set(card.id, { text: 'ยังไม่สำเร็จ', bad: true }); }
    }
  }
  if (!failed && !command.kind) await drop(user.user_id, command.groupId).catch(() => undefined);
  // Each saved record gets the picture เลขา said it came from (owner, 2026-11-06: "ทำให้ส่งหลายรูปแล้วผูกบิลอัตโนมัติด้วย"),
  // taken in one read and attached in a batch; saved already, so attaching never costs a record.
  let attached = 0;
  const fromFiles = (user.notif_settings as { lineFileProposals?: Record<string, unknown> } | undefined)?.lineFileProposals ?? {};
  const linked = confirmed.filter(item => fromFiles[item.id]);
  if (linked.length) {
    try {
      const files = await (deps.take ?? takeFilesForProposals)(user.user_id, linked.map(item => item.id));
      const items = linked.flatMap(item => (files.get(item.id) ? [{ fileId: files.get(item.id) as string, done: item.done }] : []));
      if (items.length) attached = (await (deps.attach ?? attachFilesToRecords)(user.user_id, items)).filter(Boolean).length;
    } catch { console.error('line-assistant: the pictures were not attached'); }
  }
  // The slim slip of design B: each record by name and client, with what became of it; the kind of most of them colours it.
  const kinds = cards.map(card => cardKind(card));
  const common = (['job', 'expense', 'income', 'document'] as const).map(kind => ({ kind, count: kinds.filter(item => item === kind).length })).sort((a, b) => b.count - a.count)[0];
  const edits = cards.every(card => card.title.startsWith('แก้ไข'));
  const firstTab = sheetRows[0]?.tab;
  const tabRows = sheetRows.filter(item => item.tab === firstTab).map(item => item.row);
  const first = tabRows.length ? Math.min(...tabRows) : 0;
  const last = tabRows.length ? Math.max(...tabRows) : 0;
  const sheetUrl = sheetRows[0]?.url ? sheetRows[0].url.replace(/range=A\d+:([A-Z]+)\d+/, (_, column: string) => `range=A${first}:${column}${last}`) : '';
  const sheetLine = sheetRows.length ? `ลงชีต ${sheetRows[0].file} แท็บ ${firstTab} ${first === last ? `แถว ${first}` : `แถว ${first}–${last}`}${sheetRows.length > tabRows.length ? ` และแท็บอื่นอีก ${sheetRows.length - tabRows.length} แถว` : ''}` : null;
  return [lineDoneCard({
    kind: command.kind ?? (common?.count ? common.kind : 'job'),
    status: failed ? `บันทึกแล้ว ${saved} จาก ${cards.length} รายการ` : edits ? `แก้ไขแล้ว ${saved + already} รายการ`
      : command.kind ? `บันทึก${KIND_WORDS[command.kind]}แล้ว ${saved + already} รายการ` : `บันทึกแล้ว ${saved + already} รายการ`,
    altText: `บันทึกแล้ว ${saved} รายการ`,
    rows: cards.slice(0, LIST_CARD_ROWS).map(card => {
      const line = cardLine(card);
      const mark = marks.get(card.id);
      return { name: line.name, lines: [`${mark?.text ?? 'บันทึกแล้ว'} · ${line.detail}`], bad: mark?.bad };
    }),
    ...(cards.length > LIST_CARD_ROWS ? { more: `และอีก ${cards.length - LIST_CARD_ROWS} รายการ` } : {}),
    extra: attached ? [{ label: 'แนบรูปกับรายการ', value: `${attached} รูป` }] : undefined,
    ...(failed ? { note: 'กด “บันทึกทั้งหมด” อีกครั้ง หรือ “ดูทีละใบ” เพื่อดูรายการที่ยังไม่สำเร็จ' } : sheetLine ? { note: `${sheetLine} กดดูในชีต ระบบจะเลือกแถวใหม่ไว้ให้` } : {}),
    // The sheet last (owner, 2026-11-16: "ชีตควรที่จะอยู่ด้านล่างสุดเลย"): ดูในชีต opens the new rows selected.
    footer: sheetUrl ? { label: 'ดูในชีต', uri: sheetUrl } : lineAppLink(path || '/incomeExpense', 'เปิดในแอป'),
  })];
}
