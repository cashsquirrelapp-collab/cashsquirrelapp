import { randomUUID } from 'node:crypto';
import { currentStreak, personalLine, pickLine, reengageDue, reengageFacts, type ReengageFacts, type ReengageState } from '../../../shared/reengage.js';
import { isGreetingDay } from '../../../shared/festivals.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import type { Handler } from '../http/types.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { patchPrivate } from '../repositories/accounts.js';
import { loadPresenceByUserId } from '../repositories/presence.js';
import type { LineMessage } from '../services/line.js';
import { buildReengageMessage } from '../services/lineReengage.js';
import { reengageProfile, rewriteReengage, type RewriteResult } from '../services/reengageWriter.js';
import { todayInBangkok } from '../services/lineReminders.js';
import { checkLinkedAccountWriteAccess, type LinkedAccountWriteAccess } from '../services/linkedAccountAccess.js';
import { neverSent, notificationOutcomeCounts, recordChannelOutcome } from '../services/notificationOutcome.js';
import { assistantOpenFor, salesLocked } from '../services/licence.js';
import { stagingLineAllowed } from '../security/staging.js';
import { sendWht50ReminderPayload, type Wht50SendOutcome } from './send-wht50-reminder.js';

// เลขาทักก่อน (owner, 2026-12-07; rules in shared/reengage.ts): around midday (11:20, 12:20 and 13:20 Bangkok, each run
// alone in its invocation: cloudflare/schedule.ts), accounts linked to LINE that have not been seen in LINE or the app for
// three weeks get one short message. Workers Free allows 50 outgoing requests per invocation: the account list and the
// app visits take a few, and an account is started only when its most (lifecycle 2, claim, send 2 tries, marker = 6) still
// fits; the rest wait for the next run or the next day. One message per account and Bangkok day (its delivery claim).
// Since 2026-12-07 (owner: "รู้ลักษณะนิสัยเขา", "คุมต้นทุนให้น้อยที่สุด"): every other message's
// line comes from the person's own records (฿0), and when เลขา remembers how they like to be spoken to, the
// cheapest model rewrites the line in their way (services/reengageWriter.ts, about ฿0.02). Reading the records and the
// memories is 2 more requests, the rewrite at most 2 (its one retry), and the plan 2 since the lock: 12 per account.

export interface ReengageAccount { user_id: string; notif_settings: (ReengageState & { lineUserId?: string | null }) | null }
export interface ReengageDependencies {
  now(): Date;
  cronSecret(): string | undefined;
  listAccounts(): Promise<ReengageAccount[]>;
  appSeen(userIds: string[]): Promise<Map<string, string>>;
  checkAccess(userId: string): Promise<LinkedAccountWriteAccess>;
  /** Whether LINE answers this account (services/licence.ts): since 11 Jan 2570 only Pro's are said hello to. */
  open?(userId: string): Promise<boolean>;
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  markSent(userId: string, patch: Record<string, unknown>): Promise<void>;
  send(lineUserId: string, message: LineMessage, retryKey: string): Promise<Wht50SendOutcome>;
  /** The person's records and what เลขา remembers about them (profile null: nothing worth a model call). */
  personal(userId: string): Promise<{ facts: ReengageFacts; profile: string | null }>;
  rewrite(base: string, profile: string): Promise<RewriteResult | null>;
  log(message: string): void;
  requestBudget?: number;
}

export const REENGAGE_REQUEST_BUDGET = 44;
export const REENGAGE_ACCOUNT_RESERVE = 12;
const PRESENCE_CHUNK = 150;

const defaults: ReengageDependencies = {
  now: () => new Date(), cronSecret: () => process.env.CRON_SECRET,
  listAccounts: async () => {
    const accounts: ReengageAccount[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await getSupabaseAdmin().from('cashflow_account_snapshot')
        .select('user_id,notif_settings').not('notif_settings->>lineUserId', 'is', null)
        .order('user_id').range(offset, offset + pageSize - 1);
      if (error) throw error;
      const page = (data || []) as ReengageAccount[];
      accounts.push(...page);
      if (page.length < pageSize) return accounts;
    }
  },
  appSeen: async userIds => {
    const seen = new Map<string, string>();
    for (let at = 0; at < userIds.length; at += PRESENCE_CHUNK) {
      for (const [id, time] of await loadPresenceByUserId(getSupabaseAdmin(), userIds.slice(at, at + PRESENCE_CHUNK))) seen.set(id, time);
    }
    return seen;
  },
  checkAccess: checkLinkedAccountWriteAccess,
  open: userId => assistantOpenFor(userId),
  claim: claimDelivery, release: releaseDelivery,
  markSent: (userId, patch) => patchPrivate(userId, patch),
  send: sendWht50ReminderPayload,
  personal: async userId => {
    const db = getSupabaseAdmin();
    const [records, memories] = await Promise.all([
      db.from('cashflow_account_snapshot').select('jobs').eq('user_id', userId).maybeSingle(),
      db.from('cashflow_ai_memories').select('kind,value').eq('user_id', userId).order('updated_at', { ascending: false }).limit(30),
    ]);
    const jobs = records.error ? [] : (records.data as { jobs?: unknown } | null)?.jobs;
    return { facts: reengageFacts(jobs, new Date()), profile: memories.error ? null : reengageProfile((memories.data ?? []) as never) };
  },
  rewrite: (base, profile) => rewriteReengage(base, profile, { apiKey: process.env.GEMINI_API_KEY?.trim() }),
  log: message => console.error(message),
};

export function createReengageHandler(deps: ReengageDependencies = defaults): Handler {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
    const secret = deps.cronSecret();
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const now = deps.now();
    // A festival's greeting went to everyone this morning (shared/festivals.ts): the hello waits a day.
    if (isGreetingDay(now)) { res.json({ processed: 0, sent: 0, skipped: 0, deferred: 0, greetingDay: true }); return; }
    const day = todayInBangkok(now);
    const outcomes = notificationOutcomeCounts();
    const budget = deps.requestBudget ?? REENGAGE_REQUEST_BUDGET;
    let processed = 0; let sent = 0; let skipped = 0; let deferred = 0; let used = 0; let personal = 0; let rewritten = 0; let aiCostUsd = 0;
    try {
      used += 1;
      const accounts = (await deps.listAccounts()).filter(account => account.notif_settings?.lineUserId && stagingLineAllowed(account.notif_settings.lineUserId));
      used += Math.max(1, Math.ceil(accounts.length / PRESENCE_CHUNK));
      const appSeen = accounts.length ? await deps.appSeen(accounts.map(account => account.user_id)) : new Map<string, string>();
      for (const account of accounts) {
        processed += 1;
        const settings = account.notif_settings!;
        const state: ReengageState = { ...settings, appSeenAt: appSeen.get(account.user_id) ?? null };
        if (!reengageDue(state, now)) { skipped += 1; continue; }
        if (used + REENGAGE_ACCOUNT_RESERVE > budget) { deferred += 1; continue; }
        const key = `reengage:${account.user_id}:${day}`;
        let failureCounted = false;
        try {
          used += 2;
          const access = await deps.checkAccess(account.user_id);
          if (!access.allowed) { if (access.status === 503) outcomes.failed += 1; else skipped += 1; continue; }
          if (deps.open && salesLocked(now)) {
            used += 2;
            if (!await deps.open(account.user_id)) { skipped += 1; continue; }
          }
          used += 1;
          if (!await deps.claim(key)) { skipped += 1; continue; }
          const streak = currentStreak(state);
          let line = pickLine(account.user_id, settings.reengageRecent, now);
          used += 2;
          const about = await deps.personal(account.user_id).catch(() => null);
          const own = about ? personalLine(about.facts, settings.reengageRecent) : null;
          if (own) { line = own; personal += 1; }
          if (about?.profile) {
            used += 2;
            const written = await deps.rewrite(line.text, about.profile).catch(() => null);
            if (written) { aiCostUsd += written.costUsd; if (written.text) { line = { ...line, text: written.text }; rewritten += 1; } }
          }
          const message = buildReengageMessage(line, { now, streak });
          let outcome: Wht50SendOutcome;
          used += 2;
          try { outcome = await deps.send(settings.lineUserId!, message, randomUUID()); }
          catch (error) { outcome = neverSent(error) ? 'rejected' : 'unknown'; }
          recordChannelOutcome(outcomes, 'line', outcome);
          if (outcome === 'rejected') {
            outcomes.failed += 1; failureCounted = true;
            used += 1;
            await deps.release(key);
            continue;
          }
          if (outcome === 'unknown') { outcomes.uncertain += 1; deps.log('send-reengage: uncertain LINE acceptance; retained daily claim'); }
          else sent += 1;
          used += 1;
          const recent = [line.id, ...(settings.reengageRecent ?? []).filter(id => id !== line.id)].slice(0, 12);
          try { await deps.markSent(account.user_id, { reengageSentAt: now.toISOString(), reengageStreak: streak + 1, reengageRecent: recent }); }
          catch { outcomes.markerFailed += 1; deps.log('send-reengage: sent marker failed; delivery claim retained'); }
        } catch {
          if (!failureCounted) outcomes.failed += 1;
          deps.log('send-reengage: account processing failed');
        }
      }
      res.json({ processed, sent, skipped, deferred, personal, rewritten, aiCostUsd: Math.round(aiCostUsd * 1e6) / 1e6, ...outcomes });
    } catch {
      deps.log('send-reengage: account listing failed');
      res.status(500).json({ error: 'Reengage job failed' });
    }
  };
}

export default createReengageHandler();
