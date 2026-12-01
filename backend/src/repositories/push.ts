import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from './accounts.js';
import { PUSH_MAX_DEVICES, readDevices, type PushDevice } from '../../../shared/webPush.js';

// The devices an account turned notifications on, kept in its private state (never sent back to the app).

export async function loadDevices(userId: string): Promise<PushDevice[]> {
  const found = await getSupabaseAdmin().from('cashflow_private_state').select('push:data->push').eq('user_id', userId).maybeSingle();
  if (found.error) throw found.error;
  return readDevices((found.data as { push?: unknown } | null)?.push);
}

export async function saveDevices(userId: string, devices: PushDevice[]): Promise<void> {
  await patchPrivate(userId, devices.length ? { push: { subs: devices.slice(-PUSH_MAX_DEVICES) } } : {}, devices.length ? [] : ['push']);
}

/** A browser has one subscription: signing in as someone else on it takes the device away from the account before. */
export async function releaseFromOthers(userId: string, endpoint: string): Promise<void> {
  const found = await getSupabaseAdmin().from('cashflow_private_state').select('user_id,push:data->push').contains('data', { push: { subs: [{ endpoint }] } });
  if (found.error) throw found.error;
  for (const row of (found.data || []) as { user_id: string; push: unknown }[]) {
    if (row.user_id !== userId) await saveDevices(row.user_id, readDevices(row.push).filter(device => device.endpoint !== endpoint));
  }
}
