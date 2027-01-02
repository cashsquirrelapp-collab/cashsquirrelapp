import { getSupabaseAdmin } from '../config/supabase.js';
import { configuredStripeLivemode } from '../config/stripe.js';
import type { MemberPayment } from '../../../shared/memberRound.js';

// Every paid plan payment, for member and round numbers (shared/memberRound.ts): paid prepaid orders (card or QR; a
// refunded one has status 'refunded' and is left out) and each automatic monthly card charge (cashflow_card_cycles; a
// refunded one is left out). Orders from before Plus existed carry no tier and are Pro.
export async function loadMemberPayments(): Promise<MemberPayment[]> {
  const db = getSupabaseAdmin();
  const livemode = configuredStripeLivemode();
  const [orders, cycles] = await Promise.all([
    // ซื้อขาด (tier 'web', shared/salesSystem.ts) is not a plan: its buyers have no member number.
    db.from('cashflow_prepaid_orders').select('user_id,tier,paid_at').eq('status', 'paid').in('tier', ['pro', 'plus']).eq('livemode', livemode).not('paid_at', 'is', null).limit(10000),
    db.from('cashflow_card_cycles').select('user_id,period_start,refunded,order:cashflow_prepaid_orders!inner(tier,livemode)')
      .eq('refunded', false).eq('cashflow_prepaid_orders.livemode', livemode).limit(10000),
  ]);
  if (orders.error) throw orders.error;
  const tierOf = (tier: unknown): 'plus' | 'pro' => (tier === 'plus' ? 'plus' : 'pro');
  const list: MemberPayment[] = ((orders.data || []) as { user_id: string; tier: string | null; paid_at: string }[])
    .map(row => ({ user_id: row.user_id, tier: tierOf(row.tier), paid_at: row.paid_at }));
  // The card charges are a bonus source: if they cannot be read, the orders alone still give every first payment.
  if (!cycles.error) for (const row of (cycles.data || []) as unknown as { user_id: string; period_start: string; order: { tier: string | null } | { tier: string | null }[] }[]) {
    const order = Array.isArray(row.order) ? row.order[0] : row.order;
    list.push({ user_id: row.user_id, tier: tierOf(order?.tier), paid_at: row.period_start });
  }
  return list.filter(p => p.user_id && Number.isFinite(Date.parse(p.paid_at)));
}
