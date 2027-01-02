-- Krarok, 2027-01-03: a month of Pro costs exactly ฿169, with no payment fee on top. The owner runs this once in the Supabase
-- SQL editor, after the new version is live and after the create-prices button on the admin page's payment check was pressed.
-- It changes two things; every earlier order, amount, renewal and plan stays exactly as it is:
--   1. the amount check also accepts 16900 (฿169, in satang) for a month of Pro;
--   2. cashflow_pro_month_amount, which writes the amount of every new order, answers 16900 from the moment this is run.
-- Safe to run twice. To go back, run step 2 with 18800 in place of 16900.
begin;

alter table public.cashflow_prepaid_orders drop constraint if exists cashflow_prepaid_orders_amount_check;
alter table public.cashflow_prepaid_orders add constraint cashflow_prepaid_orders_amount_check check (
     (tier = 'pro'  and period = 'month'    and months = 1  and amount in (15900, 16900, 17700, 18800, 27100))
  or (tier = 'pro'  and period = 'quarter'  and months = 3  and amount in (48900))
  or (tier = 'pro'  and period = 'halfYear' and months = 6  and amount in (84900, 89500))
  or (tier = 'pro'  and period = 'year'     and months = 12 and amount in (149000, 156200))
  or (tier = 'plus' and period = 'month'    and months = 1  and amount in (11500))
  or (tier = 'plus' and period = 'quarter'  and months = 3  and amount in (29200))
  or (tier = 'plus' and period = 'year'     and months = 12 and amount in (93800))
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

commit;

-- What to see after it ran: one row, 16900.
select public.cashflow_pro_month_amount(now()) as pro_month_amount_now;
