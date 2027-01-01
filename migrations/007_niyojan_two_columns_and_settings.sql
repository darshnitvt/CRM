-- =====================================================================
-- TVT-CRM migration 007: the Niyojan report becomes Date + Hours,
--                        and app_settings stops being world-readable
--
-- TWO CHANGES, both of them narrowing what can be seen.
--
-- 1. report_ids() is the only thing Niyojan ever receives. It used to carry
--    six columns:
--
--      work_date, hotel_code, employee_code, device_code,
--      total_hours, approved_hours
--
--    Since migration 006 the codes carry four letters of the hotel's name
--    (TVT-HPGD-EMP01), so the report named the business after all. It also
--    had one row per employee per day, which let anyone counting rows work
--    out how many people a hotel employs.
--
--    It now returns exactly two columns, one row per date:
--
--      work_date, approved_hours
--
--    Approved hours, not recorded hours: that is the figure the Super Admin
--    has signed off, and the one every amount is based on. A day whose rows
--    are still unreviewed counts 0 for those rows, which is correct -- nothing
--    has been approved yet.
--
--    Because the RETURNS TABLE changes, the function has to be dropped and
--    recreated; Postgres will not replace a function with a different return
--    type. The argument list is unchanged, so p_hotel_id still works when the
--    report is generated for one hotel.
--
-- 2. app_settings had "create policy settings_read ... using (true)", so ANY
--    logged-in account could read it -- a penetration test confirmed it was
--    the one row a non-super login could reach, and it discloses login_domain.
--    Only the Super Admin signs in, so the policy is narrowed to match every
--    other table. The super_all policy already covers the Super Admin, so this
--    is a straight removal.
--
-- Safe to run more than once. Ends with a guard block that rolls the whole
-- thing back if the new report still exposes a name-bearing column.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. app_settings: drop the read-to-everyone policy
-- ---------------------------------------------------------------------

drop policy if exists settings_read on public.app_settings;


-- ---------------------------------------------------------------------
-- 2. report_ids(): two columns, one row per date
-- ---------------------------------------------------------------------

-- The return type changes, so the old one must go first. Dropping a function
-- drops its grants with it, which is why the grant is re-issued below.
drop function if exists public.report_ids(date, date, uuid);

create function public.report_ids(p_from date, p_to date,
                                  p_hotel_id uuid default null)
returns table (work_date date, approved_hours numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select r.work_date,
           round(sum(coalesce(r.approved_minutes, 0)) / 60.0, 2)
      from public.recordings r
     where r.work_date between p_from and p_to
       and (p_hotel_id is null or r.hotel_id = p_hotel_id)
     group by r.work_date
     order by r.work_date;
end $$;

comment on function public.report_ids(date, date, uuid) is
  'The Niyojan report. Two columns only: the date, and the approved hours for '
  'that date. No hotel, no employee, no device, no name, no amount. Nothing '
  'that identifies a business or a person may ever be added to this result.';

grant execute on function public.report_ids(date, date, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Guard: refuse the migration if either change did not take
-- ---------------------------------------------------------------------

do $$
declare
  v_cols     text;
  v_policy   integer;
  v_banned   text;
begin
  -- (a) the report must return exactly work_date and approved_hours.
  -- A RETURNS TABLE column is listed in information_schema.parameters with
  -- parameter_mode = 'TABLE', which is a far steadier read than parsing
  -- pg_get_function_result() by hand.
  select string_agg(pa.parameter_name, ', ' order by pa.ordinal_position)
    into v_cols
    from information_schema.routines ro
    join information_schema.parameters pa
      on pa.specific_name = ro.specific_name
     and pa.specific_schema = ro.specific_schema
   where ro.specific_schema = 'public'
     and ro.routine_name = 'report_ids'
     and pa.parameter_mode = 'TABLE';

  -- (b) no column of the report may name a business, a person or money
  select string_agg(c, ', ') into v_banned
    from unnest(string_to_array(v_cols, ', ')) c
   where c ~* 'name|phone|email|contact|amount|rate|address|hotel|employee|device|code';
  if v_banned is not null then
    raise exception 'report_ids() exposes forbidden column(s): %', v_banned;
  end if;

  -- (c) app_settings must no longer be readable by every login
  select count(*) into v_policy
    from pg_policies
   where schemaname = 'public' and tablename = 'app_settings'
     and policyname = 'settings_read';
  if v_policy <> 0 then
    raise exception 'settings_read policy is still present on app_settings';
  end if;

  raise notice 'migration 007 OK: report_ids -> (%), settings_read removed', v_cols;
end $$;

commit;

-- =====================================================================
-- After running this, reload the API schema cache so PostgREST picks up the
-- new signature (Supabase: Settings > API > "Reload schema", or run):
--
--   notify pgrst, 'reload schema';
-- =====================================================================
