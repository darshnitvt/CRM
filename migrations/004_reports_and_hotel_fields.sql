-- =====================================================================
-- TVT-CRM migration 004: the two report functions, and the two hotel columns
--
-- Your database was built from an earlier schema.sql and then had migrations
-- 001 and 003 applied on top. Two things from the single-interface redesign
-- never reached it:
--
--   * report_ids() and report_hours()  - the Reports screen and the "Hours and
--     approvals" half of Financial analysis both call report_hours, which is
--     why Financial analysis reports
--     "Could not find the function public.report_hours ... in the schema cache".
--
--   * hotels.employee_count and hotels.minute_app_users - how many people work
--     at a hotel, and how many of them are on the Minute app. The Hotels screen
--     writes both, so adding or editing a hotel fails without them.
--
-- Everything here is additive. It deletes nothing and is safe to run twice.
-- Run it in the Supabase SQL Editor.
--
-- NOT included, on purpose - your database also still carries leftovers from
-- the old design: the five hotels.feature_* columns, profiles.hotel_id, the
-- niyojan_* and dashboard_hotel/dashboard_niyojan functions, and the three
-- ticket tables. None of them is referenced by the app any more, so none of
-- them breaks anything. Dropping a column destroys what is in it, so that is
-- your call, not a side effect of a fix. See migration 002 for the tickets.
-- =====================================================================

begin;

-- ---------------------------------------------------- 1. the hotel columns
alter table public.hotels
  add column if not exists employee_count   integer,
  add column if not exists minute_app_users integer;

do $$
begin
  alter table public.hotels add constraint hotels_employee_count_check
    check (employee_count is null or employee_count >= 0);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.hotels add constraint hotels_minute_app_users_check
    check (minute_app_users is null or minute_app_users >= 0);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.hotels add constraint hotels_minute_users_ck check (
    minute_app_users is null or employee_count is null
    or minute_app_users <= employee_count);
exception when duplicate_object then null;
end $$;

comment on column public.hotels.employee_count is
  'How many people work at this hotel.';
comment on column public.hotels.minute_app_users is
  'How many of them are on the Minute app. This is what the device IDs have to cover.';

-- --------------------------------------------------- 2. the two reports
-- The Niyojan report. IDs and hours, and nothing else: no hotel name, no
-- employee name, no contact detail, no amount. This function IS the privacy
-- boundary now that Niyojan has no login, so nothing that names a person or a
-- business may ever be added to its result.
create or replace function public.report_ids(p_from date, p_to date,
                                  p_hotel_id uuid default null)
returns table (work_date date, hotel_code text, employee_code text,
               device_code text, total_hours numeric, approved_hours numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select r.work_date, h.hotel_code, e.employee_code, d.device_code,
           round(r.total_minutes / 60.0, 2),
           round(coalesce(r.approved_minutes, 0) / 60.0, 2)
      from public.recordings r
      join public.hotels h on h.id = r.hotel_id
      join public.employees e on e.id = r.employee_id
      left join public.devices d on d.id = r.device_id
     where r.work_date between p_from and p_to
       and (p_hotel_id is null or r.hotel_id = p_hotel_id)
     order by r.work_date, h.hotel_code, e.employee_code;
end $$;

-- The hotel report: total hours, approved hours and the date. One row per
-- hotel per day, so a day, a week, a month or a year all come from one call.
create or replace function public.report_hours(p_from date, p_to date,
                                    p_hotel_id uuid default null)
returns table (work_date date, hotel_id uuid, hotel_code text, hotel_name text,
               employees integer, total_hours numeric, approved_hours numeric,
               approval_rate numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select r.work_date, h.id, h.hotel_code, h.name,
           count(distinct r.employee_id)::integer,
           round(sum(r.total_minutes) / 60.0, 2),
           round(sum(coalesce(r.approved_minutes, 0)) / 60.0, 2),
           case when sum(r.total_minutes) = 0 then 0
                else round(sum(coalesce(r.approved_minutes, 0)) * 100.0
                           / sum(r.total_minutes), 1) end
      from public.recordings r
      join public.hotels h on h.id = r.hotel_id
     where r.work_date between p_from and p_to
       and (p_hotel_id is null or r.hotel_id = p_hotel_id)
     group by r.work_date, h.id, h.hotel_code, h.name
     order by r.work_date, h.hotel_code;
end $$;

-- --------------------------------------------------------------- 3. grants
grant execute on function
  public.report_ids(date, date, uuid),
  public.report_hours(date, date, uuid)
  to authenticated;

commit;

-- PostgREST caches the schema, so a new function stays a 404 until it is told.
notify pgrst, 'reload schema';
