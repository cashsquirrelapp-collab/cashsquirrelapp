import { randomUUID } from 'node:crypto';
import { currentStreak, pickLine, reengageDue, type ReengageState } from '../../../shared/reengage.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import type { Handler } from '../http/types.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { patchPrivate } from '../repositories/accounts.js';
import { loadPresenceByUserId } from '../repositories/presence.js';
import type { LineMessage } from '../services/line.js';
import { buildReengageMessage } from '../services/lineReengage.js';
import { todayInBangkok } from '../services/lineReminders.js';
import { checkLinkedAccountWriteAccess, type LinkedAccountWriteAccess } from '../services/linkedAccountAccess.js';
import { neverSent, notificationOutcomeCounts, recordChannelOutcome } from '../services/notificationOutcome.js';
import { stagingLineAllowed } from '../security/staging.js';
import { sendWht50ReminderPayload, type Wht50SendOutcome } from './send-wht50-reminder.js';

// เลขาทักก่อน (owner, 2026-12-07; rules in shared/reengage.ts): around midday (11:20, 12:20 and 13:20 Bangkok, each run
// alone in its invocation: cloudflare/schedule.ts), accounts linked to LINE that have not been seen in LINE or the app for
// three days get one short message. Workers Free allows 50 outgoing requests per invocation: the account list and the
// app visits take a few, and an account is started only when its most (lifecycle 2, claim, send 2 tries, marker = 6) still
// fits; the rest wait for the next run or the next day. One message per account and Bangkok day (its delivery claim).

export interface ReengageAccount { user_id: string; notif_settings: (ReengageState & { lineUserId?: string | null }) | null }
export interface ReengageDependencies {
  now(): Date;
  cronSecret(): string | undefined;
  listAccounts(): Promise<ReengageAccount[]>;
  appSeen(userIds: string[]): Promise<Map<string, string>>;
  checkAccess(userId: string): Promise<LinkedAccountWriteAccess>;
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  markSent(userId: string, patch: Record<string, unknown>): Promise<void>;
  send(lineUserId: string, message: LineMessage, retryKey: string): Promise<Wht50SendOutcome>;
  log(message: string): void;
  requestBudget?: number;
}

export const REENGAGE_REQUEST_BUDGET = 44;
export const REENGAGE_ACCOUNT_RESERVE = 6;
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
  claim: claimDelivery, release: releaseDelivery,
  markSent: (userId, patch) => patchPrivate(userId, patch),
  send: sendWht50ReminderPayload,
  log: message => console.error(message),
};

export function createReengageHandler(deps: ReengageDependencies = defaults): Handler {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
    const secret = deps.cronSecret();
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) { res.status(401).json({ error: 'Unauthorized' }); return; }
    const now = deps.now();
    const day = todayInBangkok(now);
    const outcomes = notificationOutcomeCounts();
    const budget = deps.requestBudget ?? REENGAGE_REQUEST_BUDGET;
    let processed = 0; let sent = 0; let skipped = 0; let deferred = 0; let used = 0;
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
          used += 1;
          if (!await deps.claim(key)) { skipped += 1; continue; }
          const streak = currentStreak(state);
          const line = pickLine(account.user_id, settings.reengageRecent, now);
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
      res.json({ processed, sent, skipped, deferred, ...outcomes });
    } catch {
      deps.log('send-reengage: account listing failed');
      res.status(500).json({ error: 'Reengage job failed' });
    }
  };
}

export default createReengageHandler();
