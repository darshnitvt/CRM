-- =====================================================================
-- TVT-CRM migration 002: remove the ticket feature
--
-- *** THIS DELETES DATA. *** It drops public.tickets, public.ticket_forwards
-- and public.ticket_messages and everything in them. Every ticket ever raised,
-- every message on one, and every note forwarded to Niyojan goes with them, and
-- nothing in this file can bring them back.
--
-- Before running it, if you may ever want that history, take a copy first:
--   Supabase > Table Editor > tickets > Export > CSV, and the same for
--   ticket_messages and ticket_forwards.
--
-- The audit_logs rows for those tables are NOT deleted: they record what
-- happened and stay readable on the History screen, which is the point of them.
--
-- Run it in the Supabase SQL Editor, as one statement batch.
--
-- Order matters here. dashboard_super_admin() is replaced BEFORE the tables go,
-- because the version live on your database counts open tickets - drop the
-- tables first and the dashboard breaks until this file finishes.
-- =====================================================================

begin;

-- ------------------------------------------- 1. the dashboard, without tickets
create or replace function public.dashboard_super_admin(p_month date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m_start date; m_end date; v_total bigint; v_approved bigint; v_amount numeric;
begin
  perform private.require_super();
  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;

  select coalesce(sum(t.total_minutes), 0), coalesce(sum(t.approved_minutes), 0),
         coalesce(sum(t.amount), 0)
    into v_total, v_approved, v_amount
    from public.hotels h
    cross join lateral (select sum(a.total_minutes) as total_minutes,
                               sum(a.approved_minutes) as approved_minutes,
                               sum(a.amount) as amount
                          from private.amounts_for(h.id, m_start, m_end) a) t
   where h.status <> 'closed';

  return jsonb_build_object(
    'period_month', m_start,
    'hotels', (select count(*) from public.hotels where status = 'active'),
    'employees_pending', (select count(*) from public.employees where status = 'pending'),
    'total_minutes', v_total,
    'approved_minutes', v_approved,
    'amount', v_amount,
    'import_errors', (select count(*) from public.import_errors e
                       join public.import_batches b on b.id = e.batch_id
                      where b.started_at >= m_start
                        and b.started_at < (m_start + interval '1 month')));
end $$;

-- ----------------------------------------------------- 2. the function that
-- forwarded a ticket to Niyojan
drop function if exists public.forward_ticket(uuid, text);

-- ------------------------------------------------------------- 3. the tables
-- cascade takes their indexes, triggers and foreign keys with them.
drop table if exists public.ticket_messages cascade;
drop table if exists public.ticket_forwards cascade;
drop table if exists public.tickets         cascade;

-- --------------------------------------------- 4. their trigger functions
drop function if exists private.ticket_before_update();
drop function if exists private.ticket_message_before_insert();

-- ------------------------------------- 5. anything else that uses a ticket type
-- Your database still carries functions from the older schema - niyojan_tickets()
-- and niyojan_raise_ticket() among them - whose arguments or return columns are
-- ticket enums. A type cannot be dropped while a function's signature uses it,
-- so they have to go first. Their exact signatures differ between the versions
-- this database has been through, so rather than guess them, this looks them up:
-- it asks Postgres which functions actually depend on the four types and drops
-- exactly those, naming each one as it goes. Nothing else is touched.
do $$
declare r record; n int := 0;
begin
  for r in
    select distinct p.oid::regprocedure::text as sig
      from pg_proc p
      join pg_namespace ns on ns.oid = p.pronamespace
      join pg_depend d on d.objid = p.oid and d.classid = 'pg_proc'::regclass
      join pg_type t on t.oid = d.refobjid and d.refclassid = 'pg_type'::regclass
     where t.typnamespace = 'public'::regnamespace
       and t.typname in ('ticket_source', 'ticket_status',
                         'ticket_priority', 'message_visibility')
       and ns.nspname in ('public', 'private')
  loop
    raise notice 'dropping %', r.sig;
    execute format('drop function if exists %s', r.sig);
    n := n + 1;
  end loop;
  raise notice 'dropped % function(s) that used a ticket type', n;
end $$;

-- ---------------------------------------------------------- 6. their enums
-- Last, because a type cannot go while a column or a signature still uses it.
drop type if exists public.ticket_source;
drop type if exists public.ticket_status;
drop type if exists public.ticket_priority;
drop type if exists public.message_visibility;

commit;

-- PostgREST caches the schema, so tell it the tables and the function are gone.
notify pgrst, 'reload schema';
