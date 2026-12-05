import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from './accounts.js';
import { readMemberRoundSetting, type MemberRound, type MemberRoundSetting } from '../../../shared/memberRound.js';

// The owner's event round (shared/memberRound.ts), kept under memberRound in the owner's cashflow_private_state row, as
// the owner's AI switch is (repositories/aiSwitch.ts): a table only server code reads or writes, so no new SQL. The newest
// saved setting wins.

const KEY = 'memberRound';
const CACHE_MS = 30_000;
let cached: { at: number; value: MemberRoundSetting | null } | null = null;

export async function loadMemberRound(fresh = false): Promise<MemberRoundSetting | null> {
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select(`value:data->${KEY}`).not(`data->${KEY}`, 'is', null).limit(20);
  if (error) throw error;
  const value = ((data || []) as { value?: unknown }[]).map(row => readMemberRoundSetting(row.value))
    .filter((item): item is MemberRoundSetting => item !== null)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] ?? null;
  cached = { at: Date.now(), value };
  return value;
}

/** Only the owner's admin page calls this (admin-member-rounds). null ends the round. */
export async function saveMemberRound(userId: string, round: MemberRound | null, now = new Date()): Promise<MemberRoundSetting> {
  const value: MemberRoundSetting = { round, at: now.toISOString() };
  await patchPrivate(userId, { [KEY]: value });
  cached = { at: Date.now(), value };
  return value;
}
