-- The live database's order functions, as the owner exported them on 2026-12-04 (tiers of 2026-11-16, 3 months and a year of
-- 2026-12-04). The owner ran them by hand, so supabase/migrations does not hold them. Loaded by tests/sales-database.test.ts only.
-- The first amount check had another name; the live table no longer has it (20261025170000_pro_amounts_with_fee.sql).
alter table public.cashflow_prepaid_orders drop constraint if exists cashflow_prepaid_orders_check;
alter table public.cashflow_prepaid_orders add column if not exists tier text not null default 'pro';
alter table public.cashflow_prepaid_orders add constraint cashflow_prepaid_orders_tier_check check (tier in ('pro','plus'));
create or replace function public.cashflow_plus_month_amount(p_at timestamptz) returns bigint language sql immutable as $$ select 11500::bigint $$;
drop function if exists public.cashflow_reserve_prepaid_checkout(uuid,text,text,text,text,boolean);
CREATE OR REPLACE FUNCTION public.cashflow_pro_month_amount(p_at timestamp with time zone)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_at >= timestamptz '2026-11-15 20:00:00+00' then 18800::bigint else 17700::bigint end;
$function$;

CREATE OR REPLACE FUNCTION public.cashflow_refresh_effective_subscription(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s public.subscriptions; effective_end timestamptz; prepaid_end timestamptz;
  pro_end timestamptz; plus_end timestamptz; card_pro_end timestamptz; card_plus_end timestamptz; other_end timestamptz;
begin
  select * into s from public.subscriptions where user_id=p_user_id for update;
  if not found then return; end if;
  select max(c.period_end) filter (where o.tier='pro'), max(c.period_end) filter (where o.tier='plus')
    into card_pro_end, card_plus_end
    from public.cashflow_card_cycles c join public.cashflow_prepaid_orders o on o.id=c.order_id
    where c.user_id=p_user_id and not c.refunded
      and (s.pro_access_reset_at is null or o.created_at>s.pro_access_reset_at);
  select max(entitled_until) filter (where tier='pro'), max(entitled_until) filter (where tier='plus')
    into pro_end, plus_end
    from public.cashflow_prepaid_orders
    where user_id=p_user_id and status='paid' and (s.pro_access_reset_at is null or created_at>s.pro_access_reset_at);
  pro_end := greatest(pro_end, card_pro_end);
  plus_end := greatest(plus_end, card_plus_end);
  prepaid_end := greatest(pro_end, plus_end);
  if s.pro_access_reset_at is not null then
    effective_end := prepaid_end;
  else
    other_end := greatest(s.manual_current_period_end,s.legacy_current_period_end,s.stripe_entitled_until,s.promptpay_entitled_until);
    effective_end := greatest(other_end, prepaid_end);
  end if;
  update public.subscriptions set
    prepaid_entitled_until=prepaid_end,
    current_period_end=case when s.plan='admin_revoked' then null else effective_end end,
    plan=case
      when s.plan in ('admin_grant','admin_revoked') then s.plan
      when pro_end>now() then 'pro_prepaid'
      when plus_end>now() then 'plus_prepaid'
      when s.pro_access_reset_at is not null then 'admin_removed'
      when s.manual_current_period_end>now() then 'pro_manual'
      when plus_end is not null and plus_end>=coalesce(pro_end,'-infinity'::timestamptz) and plus_end>=coalesce(other_end,'-infinity'::timestamptz) then 'plus_monthly'
      when effective_end is not null or s.stripe_subscription_id is not null then 'pro_monthly'
      else s.plan end,
    status=case
      when s.plan='admin_revoked' then 'canceled'
      when s.plan='admin_grant' then 'active'
      when effective_end>now() then 'active'
      when s.pro_access_reset_at is not null then 'canceled'
      when s.card_subscription_id=s.stripe_subscription_id then case when s.stripe_subscription_status in ('active','trialing') then 'incomplete' else s.stripe_subscription_status end
      when s.stripe_subscription_status is not null then s.stripe_subscription_status
      when effective_end is not null or s.plan in ('pro_monthly','pro_prepaid','plus_monthly','plus_prepaid') then 'canceled'
      else coalesce(s.status,'inactive') end,
    updated_at=now() where user_id=p_user_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_fulfill_prepaid(p_order_id text, p_user_id uuid, p_session_id text, p_customer_id text, p_payment_id text, p_livemode boolean, p_amount bigint, p_currency text, p_period text, p_months smallint, p_paid_at timestamp with time zone, p_refunded boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders; s public.subscriptions; next_end timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into s from public.subscriptions where user_id=p_user_id for update;
  if not found then raise exception 'missing_subscription'; end if;
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found or o.request is null or p_payment_id is null or (case when o.request#>>'{metadata,payment_flow}'='direct_promptpay'
      then p_session_id is not null or o.intent_id is distinct from p_payment_id
      else p_session_id is null or o.intent_id is not null end)
    or p_paid_at is null or not isfinite(p_paid_at) or p_paid_at>now()+interval '5 minutes'
    or p_paid_at<o.created_at-interval '5 minutes' or p_refunded is null
    or o.customer_id is distinct from p_customer_id or s.stripe_customer_id is distinct from p_customer_id
    or o.livemode is distinct from p_livemode or s.stripe_livemode is distinct from p_livemode
    or p_currency is distinct from 'thb' or o.amount is distinct from p_amount
    or o.period is distinct from p_period or o.months is distinct from p_months
    or (o.session_id is not null and o.session_id<>p_session_id)
    or (o.payment_id is not null and o.payment_id<>p_payment_id)
    or (o.paid_at is not null and o.paid_at<>p_paid_at) then raise exception 'prepaid_evidence_mismatch'; end if;
  -- A refund is terminal: duplicate or delayed success must not restore access.
  if o.status='refunded' or (o.status='paid' and not p_refunded) then return 'duplicate'; end if;
  -- Calendar months in Bangkok, clamp month-end and leap years. No 30/180/365-day shortcuts.
  next_end := ((p_paid_at at time zone 'Asia/Bangkok') + make_interval(months=>o.months)) at time zone 'Asia/Bangkok';
  update public.cashflow_prepaid_orders set session_id=p_session_id,payment_id=p_payment_id,paid_at=p_paid_at,
    entitled_until=next_end,status=case when p_refunded then 'refunded' else 'paid' end where id=p_order_id;
  select max(entitled_until) into next_end from public.cashflow_prepaid_orders where user_id=p_user_id and status='paid';
  update public.subscriptions set prepaid_entitled_until=next_end where user_id=p_user_id;
  perform public.cashflow_release_billing_checkout(p_user_id,p_order_id);
  perform public.cashflow_refresh_effective_subscription(p_user_id);
  return case when p_refunded then 'refunded' else 'paid' end;
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_prepare_prepaid_checkout(p_order_id text, p_user_id uuid, p_customer_id text, p_request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders; s public.subscriptions;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found then raise exception 'missing_order'; end if;
  select * into s from public.subscriptions where user_id=p_user_id for update;
  if s.stripe_checkout_reservation_id is distinct from p_order_id or s.stripe_customer_id is distinct from p_customer_id
    or p_customer_id is null or s.stripe_livemode is distinct from o.livemode then raise exception 'order_owner_mismatch'; end if;
  if o.request is not null then return o.request; end if;
  if o.expires_at<=now() or o.status<>'reserved' or p_request is null
    or (p_request->>'mode' is distinct from 'payment' and not coalesce((p_request->>'mode'='subscription'
      and p_request#>>'{metadata,auto_renew}'='true' and p_request#>>'{metadata,save_card}'='true'
      and p_request#>>'{metadata,consent_version}' in ('krarok-card-20261021-v1','krarok-card-20261021-v2','krarok-card-20261024-v3','krarok-card-20261025-v4','krarok-card-20261116-v5')
      and p_request#>>'{metadata,payment_flow}'='custom_card'
      and length(p_request#>>'{metadata,consent_text}')>30
      and p_request#>'{subscription_data,metadata}'=p_request->'metadata' and o.method='card'),false))
    or (p_request#>>'{metadata,renewal_step_amount}' is not null and not coalesce((o.tier='pro' and o.period='month' and o.amount=17700
      and p_request#>>'{metadata,renewal_step_amount}' in ('18800','27100') and p_request#>>'{metadata,renewal_step_from}'='2026-12-01'),false))
    or coalesce(p_request#>>'{metadata,tier}','pro') is distinct from o.tier
    or p_request->>'customer' is distinct from p_customer_id
    or p_request->>'client_reference_id' is distinct from p_user_id::text
    or p_request#>>'{metadata,period}' is distinct from o.period
    or p_request#>>'{metadata,months}' is distinct from o.months::text
    or p_request#>>'{metadata,checkout_reservation_id}' is distinct from o.id
    or p_request#>>'{line_items,0,price}' is distinct from o.price_id
    or p_request#>>'{line_items,0,quantity}' is distinct from '1'
    or jsonb_array_length(p_request->'line_items')<>1 then raise exception 'order_request_mismatch'; end if;
  update public.cashflow_prepaid_orders set customer_id=p_customer_id,request=p_request where id=p_order_id;
  update public.subscriptions set stripe_checkout_request=p_request where user_id=p_user_id;
  return p_request;
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_prepare_direct_qr(p_order_id text, p_user_id uuid, p_customer_id text, p_request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders; s public.subscriptions;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found then raise exception 'missing_order'; end if;
  select * into s from public.subscriptions where user_id=p_user_id for update;
  if s.stripe_checkout_reservation_id is distinct from p_order_id or s.stripe_customer_id is distinct from p_customer_id
    or p_customer_id is null or s.stripe_livemode is distinct from o.livemode then raise exception 'order_owner_mismatch'; end if;
  if o.request is not null then return o.request; end if;
  if o.method<>'promptpay' or o.expires_at<=now() or o.status<>'reserved' or p_request is null
    or p_request->>'customer' is distinct from p_customer_id
    or p_request->>'amount' is distinct from o.amount::text or p_request->>'currency' is distinct from 'thb'
    or p_request->>'confirm' is distinct from 'true'
    or p_request->'allowed_payment_method_types' is distinct from '["promptpay"]'::jsonb
    or p_request#>>'{payment_method_data,type}' is distinct from 'promptpay'
    or nullif(p_request#>>'{payment_method_data,billing_details,email}','') is null
    or p_request#>>'{metadata,app_user_id}' is distinct from p_user_id::text
    or p_request#>>'{metadata,payment_flow}' is distinct from 'direct_promptpay'
    or p_request#>>'{metadata,offer_version}' is distinct from 'krarok_prepaid_20261020'
    or p_request#>>'{metadata,price_id}' is distinct from o.price_id
    or p_request#>>'{metadata,period}' is distinct from o.period
    or p_request#>>'{metadata,months}' is distinct from o.months::text
    or p_request#>>'{metadata,checkout_reservation_id}' is distinct from o.id
    then raise exception 'order_request_mismatch'; end if;
  update public.cashflow_prepaid_orders set customer_id=p_customer_id,request=p_request where id=p_order_id;
  -- No Checkout Session ID is invented. The order's immutable request holds the lock,
  -- including after a timeout, and prevents admin actions while payment is possible.
  return p_request;
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_attach_direct_qr(p_order_id text, p_user_id uuid, p_intent_id text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found or o.request#>>'{metadata,payment_flow}' is distinct from 'direct_promptpay'
    or p_intent_id is null or p_intent_id not like 'pi_%' or o.session_id is not null
    or (o.intent_id is not null and o.intent_id<>p_intent_id) then raise exception 'order_intent_mismatch'; end if;
  update public.cashflow_prepaid_orders set intent_id=p_intent_id,
    status=case when status='reserved' then 'open' else status end where id=p_order_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_finish_direct_qr(p_order_id text, p_user_id uuid, p_intent_id text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found or o.request#>>'{metadata,payment_flow}' is distinct from 'direct_promptpay'
    or o.intent_id is distinct from p_intent_id or p_intent_id is null then raise exception 'order_intent_mismatch'; end if;
  if o.status in ('paid','refunded') then return; end if;
  update public.cashflow_prepaid_orders set status='expired' where id=p_order_id;
  perform public.cashflow_release_billing_checkout(p_user_id,p_order_id);
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_attach_prepaid_checkout(p_order_id text, p_user_id uuid, p_session_id text, p_url text, p_expires_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found or o.request is null or p_session_id is null
    or (o.session_id is not null and o.session_id<>p_session_id)
    or abs(extract(epoch from o.expires_at-p_expires_at))>1
    or (p_url is not null and p_url not like 'https://checkout.stripe.com/%') then raise exception 'order_session_mismatch'; end if;
  update public.cashflow_prepaid_orders set session_id=p_session_id,checkout_url=coalesce(p_url,checkout_url),
    status=case when status='reserved' then 'open' else status end where id=p_order_id;
  update public.subscriptions set stripe_checkout_session_id=p_session_id,stripe_checkout_url=p_url
    where user_id=p_user_id and stripe_checkout_reservation_id=p_order_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.cashflow_finish_prepaid_checkout(p_order_id text, p_user_id uuid, p_session_id text, p_state text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.cashflow_prepaid_orders;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  select * into o from public.cashflow_prepaid_orders where id=p_order_id and user_id=p_user_id for update;
  if not found or p_state is distinct from 'expired' or p_session_id is null
    or (o.session_id is not null and o.session_id<>p_session_id) then raise exception 'order_session_mismatch'; end if;
  if o.status in ('paid','refunded') then return; end if;
  update public.cashflow_prepaid_orders set status='expired',session_id=p_session_id where id=p_order_id;
  perform public.cashflow_release_billing_checkout(p_user_id,p_order_id);
end; $function$;

alter table public.cashflow_prepaid_orders drop constraint if exists cashflow_prepaid_orders_amount_check;
alter table public.cashflow_prepaid_orders add constraint cashflow_prepaid_orders_amount_check check (
     (tier = 'pro'  and period = 'month'    and months = 1  and amount in (15900, 17700, 18800, 27100))
  or (tier = 'pro'  and period = 'quarter'  and months = 3  and amount in (48900))
  or (tier = 'pro'  and period = 'halfYear' and months = 6  and amount in (84900, 89500))
  or (tier = 'pro'  and period = 'year'     and months = 12 and amount in (149000, 156200))
  or (tier = 'plus' and period = 'month'    and months = 1  and amount in (11500))
  or (tier = 'plus' and period = 'quarter'  and months = 3  and amount in (29200))
  or (tier = 'plus' and period = 'year'     and months = 12 and amount in (93800))
);

CREATE OR REPLACE FUNCTION public.cashflow_reserve_prepaid_checkout(p_user_id uuid, p_order_id text, p_period text, p_method text, p_price_id text, p_livemode boolean, p_tier text DEFAULT 'pro'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r jsonb; o public.cashflow_prepaid_orders; m smallint; a bigint; expiry timestamptz := now()+interval '45 minutes';
begin
  if p_period is null or p_method is null or p_price_id is null or p_livemode is null or p_tier is null
    or p_order_id is null or p_user_id is null or p_method not in ('card','promptpay') or p_tier not in ('pro','plus') then raise exception 'invalid_plan'; end if;
  select months,amount into m,a from (values
    ('pro','month',1,public.cashflow_pro_month_amount(now())),('pro','quarter',3,48900),('pro','halfYear',6,89500),('pro','year',12,156200),
    ('plus','month',1,public.cashflow_plus_month_amount(now())),('plus','quarter',3,29200),('plus','year',12,93800)
  ) as plans(tier,period,months,amount) where tier=p_tier and period=p_period;
  if not found then raise exception 'invalid_plan'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  if exists(select 1 from public.subscriptions where user_id=p_user_id and plan='admin_revoked') then
    return jsonb_build_object('result','admin_revoked'); end if;
  if exists(select 1 from public.subscriptions where user_id=p_user_id and prepaid_entitled_until>now()) then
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

