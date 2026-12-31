-- =====================================================================
-- TVT-CRM migration 003: hotel_amounts(), for the Amounts list
--
-- The Amounts screen now lists every hotel for a chosen period instead of
-- asking you to pick one from a dropdown. performance_by_hotel() answers the
-- same question for a calendar month only, so this takes a from/to date.
--
-- Safe to run more than once, and it deletes nothing.
-- Run it in the Supabase SQL Editor.
-- =====================================================================

begin;

-- 29. Every hotel's money and hours over any period, for the Amounts list.
--     performance_by_hotel() answers the same question for a calendar month
--     only; this one takes a from/to, so a day, a week, a month or a year all
--     come from one call. locked_months says how many calendar months inside
--     the period are already final, which is what decides whether the amount
--     shown is an estimate or the finished figure.
create or replace function public.hotel_amounts(p_from date, p_to date)
returns table (hotel_id uuid, hotel_code text, hotel_name text, city text,
               currency text, status public.hotel_status,
               employees integer, hourly_rate numeric,
               total_minutes bigint, approved_minutes bigint,
               approval_rate numeric, amount numeric,
               locked_months integer, total_months integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select h.id, h.hotel_code, h.name, h.city, h.currency::text, h.status,
           (select count(*)::integer from public.employees e
             where e.hotel_id = h.id and e.status <> 'inactive'),
           private.rate_for(h.id, null, p_to),
           coalesce(c.total_minutes, 0), coalesce(c.approved_minutes, 0),
           case when coalesce(c.total_minutes, 0) = 0 then 0
                else round(c.approved_minutes * 100.0 / c.total_minutes, 1) end,
           coalesce(c.amount, 0),
           (select count(*)::integer from public.monthly_statements s
             where s.hotel_id = h.id and s.status = 'locked'
               and s.period_month between date_trunc('month', p_from)::date
                                      and date_trunc('month', p_to)::date),
           (
             (extract(year from p_to)::integer * 12 + extract(month from p_to)::integer)
           - (extract(year from p_from)::integer * 12 + extract(month from p_from)::integer)
           + 1
           )
      from public.hotels h
      left join lateral (
           select sum(a.total_minutes)::bigint as total_minutes,
                  sum(a.approved_minutes)::bigint as approved_minutes,
                  sum(a.amount) as amount
             from private.amounts_for(h.id, p_from, p_to) a) c on true
     where h.status <> 'closed'
     order by h.hotel_no;
end $$;

grant execute on function public.hotel_amounts(date, date) to authenticated;

commit;

notify pgrst, 'reload schema';
