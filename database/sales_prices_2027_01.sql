-- Krarok, 2027-01-03: the prices of January 2570 in one file. The owner runs this once in the Supabase SQL editor, after the new
-- version is live and after the create-prices button on the admin page's payment check was pressed.
-- It replaces database/pro_month_169_2027_01.sql and database/web_licence_2027_01.sql, which need not be run.
-- It changes five things; every earlier order, amount, renewal and plan stays exactly as it is:
--   1. orders may be of tier 'web' (ซื้อขาด, the website paid once) beside 'pro' and 'plus';
--   2. the amount check also accepts 16900 for a month of Pro, and 6900 and 9900 for ซื้อขาด (in satang, no fee added);
--   3. cashflow_pro_month_amount answers 16900 (฿169) from the moment this is run;
--   4. cashflow_web_licence_amount answers 6900 (฿69) until 10 Jan 2570 and 9900 (฿99) from 11 Jan 2570 00:00 Bangkok;
--   5. cashflow_reserve_prepaid_checkout reserves ซื้อขาด (copied from the live function of 2026-12-04, with those lines added).
-- ซื้อขาด never counts as a plan: cashflow_refresh_effective_subscription reads 'pro' and 'plus' orders only.
-- Safe to run twice. The app sees the new amounts by itself within a minute.
begin;

alter table public.cashflow_prepaid_orders drop constraint if exists cashflow_prepaid_orders_tier_check;
alter table public.cashflow_prepaid_orders add constraint cashflow_prepaid_orders_tier_check check (tier in ('pro', 'plus', 'web'));

alter table public.cashflow_prepaid_orders drop constraint if exists cashflow_prepaid_orders_amount_check;
alter table public.cashflow_prepaid_orders add constraint cashflow_prepaid_orders_amount_check check (
     (tier = 'pro'  and period = 'month'    and months = 1    and amount in (15900, 16900, 17700, 18800, 27100))
  or (tier = 'pro'  and period = 'quarter'  and months = 3    and amount in (48900))
  or (tier = 'pro'  and period = 'halfYear' and months = 6    and amount in (84900, 89500))
  or (tier = 'pro'  and period = 'year'     and months = 12   and amount in (149000, 156200))
  or (tier = 'plus' and period = 'month'    and months = 1    and amount in (11500))
  or (tier = 'plus' and period = 'quarter'  and months = 3    and amount in (29200))
  or (tier = 'plus' and period = 'year'     and months = 12   and amount in (93800))
  or (tier = 'web'  and period = 'once'     and months = 1200 and amount in (6900, 9900))
);

create or replace function public.cashflow_pro_month_amount(p_at timestamptz)
 returns bigint
 language sql
 immutable
 set search_path to ''
as $function$
  select 16900::bigint;
$function$;
revoke all on function public.cashflow_pro_month_amount(timestamptz) from public, anon, authenticated;
grant execute on function public.cashflow_pro_month_amount(timestamptz) to service_role;

create or replace function public.cashflow_web_licence_amount(p_at timestamptz)
 returns bigint
 language sql
 immutable
 set search_path to ''
as $function$
  select case when p_at < timestamptz '2027-01-10 17:00:00+00' then 6900::bigint else 9900::bigint end;
$function$;
revoke all on function public.cashflow_web_licence_amount(timestamptz) from public, anon, authenticated;
grant execute on function public.cashflow_web_licence_amount(timestamptz) to service_role;

CREATE OR REPLACE FUNCTION public.cashflow_reserve_prepaid_checkout(p_user_id uuid, p_order_id text, p_period text, p_method text, p_price_id text, p_livemode boolean, p_tier text DEFAULT 'pro'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r jsonb; o public.cashflow_prepaid_orders; m smallint; a bigint; expiry timestamptz := now()+interval '45 minutes';
begin
  if p_period is null or p_method is null or p_price_id is null or p_livemode is null or p_tier is null
    or p_order_id is null or p_user_id is null or p_method not in ('card','promptpay') or p_tier not in ('pro','plus','web') then raise exception 'invalid_plan'; end if;
  select months,amount into m,a from (values
    ('pro','month',1,public.cashflow_pro_month_amount(now())),('pro','quarter',3,48900),('pro','halfYear',6,89500),('pro','year',12,156200),
    ('plus','month',1,public.cashflow_plus_month_amount(now())),('plus','quarter',3,29200),('plus','year',12,93800),
    ('web','once',1200,public.cashflow_web_licence_amount(now()))
  ) as plans(tier,period,months,amount) where tier=p_tier and period=p_period;
  if not found then raise exception 'invalid_plan'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  if exists(select 1 from public.subscriptions where user_id=p_user_id and plan='admin_revoked') then
    return jsonb_build_object('result','admin_revoked'); end if;
  -- Bought once: never sold to the same account twice. Paid time of a plan does not stop it, and it never stops a plan.
  if p_tier='web' and exists(select 1 from public.cashflow_prepaid_orders where user_id=p_user_id and tier='web' and status='paid') then
    return jsonb_build_object('result','licence_active'); end if;
  if p_tier<>'web' and exists(select 1 from public.subscriptions where user_id=p_user_id and prepaid_entitled_until>now()) then
    return jsonb_build_object('result','prepaid_active'); end if;
  select * into o from public.cashflow_prepaid_orders where user_id=p_user_id
    and status in ('reserved','open') and request is not null order by created_at limit 1 for update;
  if found then
    if o.period<>p_period or o.method<>p_method or o.tier<>p_tier then return jsonb_build_object('result','period_mismatch'); end if;
    return jsonb_build_object('result','resumed','order_id',o.id);
  end if;
  r := public.cashflow_reserve_billing_checkout(p_user_id,p_order_id,p_method,expiry,expiry+interval '5 minutes',p_livemode);
  if r->>'result'='reserved' then
    insert into public.cashflow_prepaid_orders(id,user_id,tier,period,months,amount,method,price_id,livemode,customer_id,expires_at)
      values(p_order_id,p_user_id,p_tier,p_period,m,a,p_method,p_price_id,p_livemode,r->>'customer_id',expiry);
    return jsonb_build_object('result','reserved','order_id',p_order_id);
  elsif r->>'result'='resumed' then
    select * into o from public.cashflow_prepaid_orders where id=r->>'reservation_id' and user_id=p_user_id;
    if not found then return jsonb_build_object('result','pending'); end if;
    if o.period<>p_period or o.method<>p_method or o.tier<>p_tier then return jsonb_build_object('result','period_mismatch'); end if;
    return jsonb_build_object('result','resumed','order_id',o.id);
  end if;
  return r;
end; $function$;

commit;

-- What to see after it ran: one row, 16900 and 6900 (9900 from 11 Jan 2570).
select public.cashflow_pro_month_amount(now()) as pro_169, public.cashflow_web_licence_amount(now()) as lifetime_69_then_99;
