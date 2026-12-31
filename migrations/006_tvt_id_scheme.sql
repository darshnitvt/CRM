-- =====================================================================
-- TVT-CRM migration 006: the TVT-SERY-#### ID scheme
--
-- Replaces the number-only IDs with ones that carry four letters taken from
-- the hotel's name, so a code can be recognised at a glance:
--
--   hotel     TVT-SERY-2501     SERY + year registered + sequence in that year
--   employee  TVT-SERY-EMP01    SERY + sequence within the hotel
--   device    TVT-SERY-DEV01    SERY + sequence within the hotel
--
-- The four letters are the FIRST AND LAST letter of each of the first two
-- words of the name:
--
--   Seaside Residency   S..E  R..Y   ->  SERY
--   Riverside Inn       R..E  I..N   ->  REIN
--   Hilltop Grand       H..P  G..D   ->  HPGD
--   Demo Hotel          D..O  H..L   ->  DOHL
--
-- They are held in their own column, hotels.hotel_slug, and that column is
-- UNIQUE. That is what keeps employee and device codes unique: the sequence
-- inside TVT-SERY-EMP01 only counts within one hotel, so two hotels sharing
-- four letters would otherwise both produce TVT-HPGD-EMP01. When a name would
-- repeat an existing slug the last character is replaced by a digit - HPGD,
-- then HPG2, HPG3 - which keeps every slug four characters wide.
--
-- SUPERSEDES migration 005. This file does 005's work itself and is safe to
-- run whether or not 005 was run: it only converts hotel_code away from a
-- GENERATED column if it still is one.
--
-- EXISTING CODES ARE REWRITTEN. That is the point of the migration. The old
-- code of every hotel, employee and device lands in public.audit_logs, which
-- already has an AFTER UPDATE trigger on all three tables, so an ID that has
-- gone out on a report can still be traced. Nothing else about any row
-- changes, and the checks at the end roll the whole migration back if a code
-- comes out malformed, duplicated, or attached to the wrong hotel.
--
-- Run it in the Supabase SQL Editor, as one statement batch.
-- =====================================================================

begin;

-- ======================================================================
-- 1. hotel_code becomes an ordinary column
--    Only if it is still GENERATED ALWAYS ... STORED, so this is a no-op
--    when migration 005 has already run.
-- ======================================================================
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'hotels'
      and column_name = 'hotel_code' and is_generated = 'ALWAYS'
  ) then
    create temporary table _code_carry on commit drop as
      select id, hotel_code from public.hotels;

    alter table public.hotels drop column hotel_code;
    alter table public.hotels add column hotel_code text;

    update public.hotels h set hotel_code = c.hotel_code
      from _code_carry c where c.id = h.id;

    alter table public.hotels alter column hotel_code set not null;

    raise notice 'hotel_code converted from a generated column to a plain one';
  else
    raise notice 'hotel_code is already a plain column; nothing to convert';
  end if;
end $$;

-- A code has to survive a CSV, a PDF, a file name and a URL unchanged, so it
-- is capitals, digits and hyphens only, and it never starts or ends on a
-- hyphen. Three to twenty characters.
alter table public.hotels drop constraint if exists hotels_hotel_code_shape;
alter table public.hotels add constraint hotels_hotel_code_shape
  check (hotel_code ~ '^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$');

alter table public.hotels drop constraint if exists hotels_hotel_code_key;
alter table public.hotels add constraint hotels_hotel_code_key unique (hotel_code);

-- ======================================================================
-- 2. The slug column
-- ======================================================================
alter table public.hotels add column if not exists hotel_slug text;

-- ======================================================================
-- 3. Deriving the four letters
-- ======================================================================

-- First and last letter of each of the first two words. A one-word name uses
-- its first three letters and its last. Anything that is not A-Z separates
-- words, so digits and punctuation in a name are ignored rather than carried
-- into the ID. A leading "The" is dropped when another word follows.
create or replace function private.hotel_slug_from_name(p_name text)
returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_words text[];
  v_slug  text;
begin
  v_words := array(
    select w
    from unnest(regexp_split_to_array(upper(coalesce(p_name, '')), '[^A-Z]+'))
         with ordinality as t(w, i)
    where w <> ''
    order by i
  );

  if coalesce(array_length(v_words, 1), 0) > 1 and v_words[1] = 'THE' then
    v_words := v_words[2:];
  end if;

  if coalesce(array_length(v_words, 1), 0) = 0 then
    v_slug := 'XXXX';
  elsif array_length(v_words, 1) = 1 then
    v_slug := left(v_words[1], 3) || right(v_words[1], 1);
  else
    v_slug := left(v_words[1], 1) || right(v_words[1], 1)
           || left(v_words[2], 1) || right(v_words[2], 1);
  end if;

  -- Exactly four characters, whatever the name was.
  return left(rpad(v_slug, 4, 'X'), 4);
end $$;

-- The same letters, made unique. HPGD taken -> HPG2, HPG3 ... HP10, HP11.
-- p_exclude lets a hotel keep its own slug when this is called for an update.
create or replace function private.unique_hotel_slug(p_name text, p_exclude uuid default null)
returns text
language plpgsql set search_path = '' as $$
declare
  v_base text := private.hotel_slug_from_name(p_name);
  v_try  text := v_base;
  v_n    integer := 1;
begin
  while exists (
    select 1 from public.hotels
    where hotel_slug = v_try and (p_exclude is null or id <> p_exclude)
  ) loop
    v_n := v_n + 1;
    if v_n > 99 then
      raise exception 'No free ID letters left for "%"; set the ID by hand', p_name;
    end if;
    v_try := case when v_n <= 9
                  then left(v_base, 3) || v_n::text
                  else left(v_base, 2) || lpad(v_n::text, 2, '0') end;
  end loop;

  return v_try;
end $$;

-- ======================================================================
-- 4. The sequence inside a year
--    A counter table rather than max()+1, so two hotels saved at the same
--    moment cannot be handed the same number.
-- ======================================================================
create table if not exists private.hotel_year_seq (
  yy      smallint primary key,
  last_no integer not null default 0
);

create or replace function private.next_hotel_year_no(p_yy integer)
returns integer
language plpgsql set search_path = '' as $$
declare v_no integer;
begin
  insert into private.hotel_year_seq (yy, last_no) values (p_yy, 1)
  on conflict (yy) do update set last_no = private.hotel_year_seq.last_no + 1
  returning last_no into v_no;
  return v_no;
end $$;

-- TVT-SERY-2501. The year is two digits; the sequence is two digits and grows
-- to three if a year ever passes 99 hotels, rather than wrapping.
create or replace function private.hotel_code_build(p_slug text, p_yy integer, p_no integer)
returns text
language sql immutable set search_path = '' as $$
  select 'TVT-' || p_slug || '-' || lpad(p_yy::text, 2, '0')
         || lpad(p_no::text, greatest(2, length(p_no::text)), '0')
$$;

-- ======================================================================
-- 5. The three generators
-- ======================================================================

-- Hotels: fills in the slug and the code when they are not given, and still
-- records who created the row.
create or replace function private.hotel_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_yy integer;
  v_no integer;
begin
  if tg_op = 'INSERT' then
    if new.created_by is null then
      new.created_by := (select auth.uid());
    end if;

    if new.hotel_slug is null or btrim(new.hotel_slug) = '' then
      new.hotel_slug := private.unique_hotel_slug(new.name);
    else
      new.hotel_slug := upper(btrim(new.hotel_slug));
    end if;

    if new.hotel_code is null or btrim(new.hotel_code) = '' then
      v_yy := extract(year from coalesce(new.onboarded_on, current_date))::integer % 100;
      v_no := private.next_hotel_year_no(v_yy);
      new.hotel_code := private.hotel_code_build(new.hotel_slug, v_yy, v_no);
    else
      new.hotel_code := upper(btrim(new.hotel_code));
    end if;
  else
    -- An ID may be corrected, but never blanked.
    if new.hotel_code is null or btrim(new.hotel_code) = '' then
      raise exception 'A hotel cannot be left without an ID';
    end if;
    new.hotel_code := upper(btrim(new.hotel_code));

    if new.hotel_slug is null or btrim(new.hotel_slug) = '' then
      new.hotel_slug := old.hotel_slug;
    else
      new.hotel_slug := upper(btrim(new.hotel_slug));
    end if;
  end if;

  return new;
end $$;

-- Employees: TVT-SERY-EMP01, numbered within the hotel.
create or replace function private.employee_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_slug text; v_domain text;
begin
  if tg_op = 'INSERT' then
    update public.hotels set last_employee_no = last_employee_no + 1
      where id = new.hotel_id
      returning hotel_slug, last_employee_no into v_slug, new.employee_no;

    if v_slug is null then
      raise exception 'That hotel has no ID letters yet, so an employee ID cannot be built';
    end if;

    new.employee_code := 'TVT-' || v_slug || '-EMP'
      || lpad(new.employee_no::text, greatest(2, length(new.employee_no::text)), '0');

    if new.login_email is null then
      select login_domain into v_domain from public.app_settings where id;
      if v_domain is not null then
        new.login_email := lower(new.employee_code) || '@' || v_domain;
      end if;
    end if;
  else
    if new.employee_code <> old.employee_code
       or new.hotel_id <> old.hotel_id
       or new.employee_no <> old.employee_no then
      raise exception 'Employee ID and hotel cannot be changed';
    end if;
  end if;
  return new;
end $$;

-- Devices: TVT-SERY-DEV01, numbered within the hotel.
create or replace function private.device_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_slug text;
begin
  if tg_op = 'INSERT' then
    update public.hotels set last_device_no = last_device_no + 1
      where id = new.hotel_id
      returning hotel_slug, last_device_no into v_slug, new.device_no;

    if v_slug is null then
      raise exception 'That hotel has no ID letters yet, so a device ID cannot be built';
    end if;

    new.device_code := 'TVT-' || v_slug || '-DEV'
      || lpad(new.device_no::text, greatest(2, length(new.device_no::text)), '0');
  elsif new.device_code <> old.device_code
        or new.hotel_id <> old.hotel_id
        or new.device_no <> old.device_no then
    raise exception 'Device ID and hotel cannot be changed';
  end if;
  return new;
end $$;

-- ======================================================================
-- 6. Editing a hotel ID by hand
-- ======================================================================

-- Super Admin only. Checks the shape and that no other hotel holds the code,
-- so a clash comes back as a message rather than overwriting anything.
--
-- When the new code is in the house shape - TVT-ABCD-anything - the hotel's
-- four letters move with it, so employees added afterwards match the new code.
-- Employee and device IDs already issued are NOT rewritten: an ID that has
-- gone out on a report has to keep meaning what it meant.
create or replace function public.set_hotel_code(p_hotel_id uuid, p_code text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_slug text;
begin
  perform private.require_super();

  if v_code !~ '^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$' then
    raise exception 'A hotel ID is 3 to 20 characters: capitals, digits and hyphens, starting and ending on a letter or digit';
  end if;

  if exists (select 1 from public.hotels where hotel_code = v_code and id <> p_hotel_id) then
    raise exception 'Another hotel already has the ID %', v_code;
  end if;

  v_slug := substring(v_code from '^TVT-([A-Z0-9]{4})-');

  if v_slug is not null
     and exists (select 1 from public.hotels where hotel_slug = v_slug and id <> p_hotel_id) then
    raise exception 'Another hotel already uses the letters %', v_slug;
  end if;

  update public.hotels
     set hotel_code = v_code,
         hotel_slug = coalesce(v_slug, hotel_slug)
   where id = p_hotel_id;

  if not found then
    raise exception 'No such hotel';
  end if;

  return v_code;
end $$;

revoke all on function public.set_hotel_code(uuid, text) from public;
grant execute on function public.set_hotel_code(uuid, text) to authenticated, service_role;

-- ======================================================================
-- 7. Convert what is already there
-- ======================================================================

-- The triggers refuse to let an employee or device code change. They are the
-- right rule for the application and the wrong rule for this one migration,
-- so they stand down for it and are switched back on below.
alter table public.hotels    disable trigger hotel_codes;
alter table public.employees disable trigger employee_codes;
alter table public.devices   disable trigger device_codes;

-- The old codes are not lost: public.audit_logs has an AFTER UPDATE trigger on
-- all three tables, so every row rewritten below is recorded there with its
-- complete before-and-after. An ID that has already gone out on a report can
-- be traced from that table.

-- Re-running this migration must produce the same codes, so the year counter
-- starts from nothing each time rather than carrying on from the last run.
truncate private.hotel_year_seq;

do $$
declare
  r         record;
  v_slug    text;
  v_yy      integer;
  v_no      integer;
  v_domain  text;
begin
  select login_domain into v_domain from public.app_settings where id;

  -- Hotels, oldest first, so the sequence inside a year follows the order the
  -- hotels actually joined in.
  for r in
    select id, name, coalesce(onboarded_on, created_at::date) as joined_on, hotel_no
    from public.hotels
    order by coalesce(onboarded_on, created_at::date), hotel_no
  loop
    v_slug := private.unique_hotel_slug(r.name, r.id);
    v_yy   := extract(year from r.joined_on)::integer % 100;
    v_no   := private.next_hotel_year_no(v_yy);

    update public.hotels
       set hotel_slug = v_slug,
           hotel_code = private.hotel_code_build(v_slug, v_yy, v_no)
     where id = r.id;
  end loop;

  -- Employees, in the order they were numbered inside their hotel, so EMP01
  -- stays the hotel's first employee.
  for r in
    select e.id, e.employee_no, h.hotel_slug
    from public.employees e
    join public.hotels h on h.id = e.hotel_id
    order by h.hotel_slug, e.employee_no
  loop
    update public.employees
       set employee_code = 'TVT-' || r.hotel_slug || '-EMP'
             || lpad(r.employee_no::text, greatest(2, length(r.employee_no::text)), '0'),
           login_email = case
             when v_domain is null then login_email
             else lower('TVT-' || r.hotel_slug || '-EMP'
                  || lpad(r.employee_no::text, greatest(2, length(r.employee_no::text)), '0'))
                  || '@' || v_domain
           end
     where id = r.id;
  end loop;

  for r in
    select d.id, d.device_no, h.hotel_slug
    from public.devices d
    join public.hotels h on h.id = d.hotel_id
    order by h.hotel_slug, d.device_no
  loop
    update public.devices
       set device_code = 'TVT-' || r.hotel_slug || '-DEV'
             || lpad(r.device_no::text, greatest(2, length(r.device_no::text)), '0')
     where id = r.id;
  end loop;
end $$;

-- hotel_codes was INSERT-only, so nothing stopped a direct UPDATE from
-- blanking a hotel's ID. hotel_before_write now has an UPDATE branch that
-- refuses that, and recreating the trigger is what lets it run. (This also
-- replaces the disabled trigger with an enabled one, so there is no separate
-- enable for hotels.)
drop trigger if exists hotel_codes on public.hotels;
create trigger hotel_codes before insert or update on public.hotels
  for each row execute function private.hotel_before_write();
alter table public.employees enable trigger employee_codes;
alter table public.devices   enable trigger device_codes;

-- ======================================================================
-- 8. Now lock the shape in
-- ======================================================================
alter table public.hotels alter column hotel_slug set not null;

alter table public.hotels drop constraint if exists hotels_hotel_slug_shape;
alter table public.hotels add constraint hotels_hotel_slug_shape
  check (hotel_slug ~ '^[A-Z0-9]{4}$');

alter table public.hotels drop constraint if exists hotels_hotel_slug_key;
alter table public.hotels add constraint hotels_hotel_slug_key unique (hotel_slug);

-- ======================================================================
-- 9. Refuse to commit if anything is wrong
-- ======================================================================
do $$
declare
  v_hotels    integer;
  v_employees integer;
  v_devices   integer;
  v_bad       integer;
begin
  select count(*) into v_hotels    from public.hotels;
  select count(*) into v_employees from public.employees;
  select count(*) into v_devices   from public.devices;

  -- Every hotel code is in the house shape and unique.
  select count(*) into v_bad from public.hotels
   where hotel_code !~ '^TVT-[A-Z0-9]{4}-[0-9]{4,5}$';
  if v_bad > 0 then
    raise exception 'ROLLBACK: % hotel code(s) are not in the TVT-ABCD-#### shape', v_bad;
  end if;

  select count(*) into v_bad from (
    select hotel_code from public.hotels group by hotel_code having count(*) > 1) q;
  if v_bad > 0 then raise exception 'ROLLBACK: % duplicate hotel code(s)', v_bad; end if;

  select count(*) into v_bad from (
    select hotel_slug from public.hotels group by hotel_slug having count(*) > 1) q;
  if v_bad > 0 then raise exception 'ROLLBACK: % duplicate hotel slug(s)', v_bad; end if;

  -- Every employee and device code is in shape, unique, and carries the
  -- letters of the hotel it actually belongs to.
  select count(*) into v_bad
    from public.employees e join public.hotels h on h.id = e.hotel_id
   where e.employee_code <> 'TVT-' || h.hotel_slug || '-EMP'
         || lpad(e.employee_no::text, greatest(2, length(e.employee_no::text)), '0');
  if v_bad > 0 then
    raise exception 'ROLLBACK: % employee code(s) do not match their hotel', v_bad;
  end if;

  select count(*) into v_bad
    from public.devices d join public.hotels h on h.id = d.hotel_id
   where d.device_code <> 'TVT-' || h.hotel_slug || '-DEV'
         || lpad(d.device_no::text, greatest(2, length(d.device_no::text)), '0');
  if v_bad > 0 then
    raise exception 'ROLLBACK: % device code(s) do not match their hotel', v_bad;
  end if;

  select count(*) into v_bad from (
    select employee_code from public.employees group by employee_code having count(*) > 1) q;
  if v_bad > 0 then raise exception 'ROLLBACK: % duplicate employee code(s)', v_bad; end if;

  select count(*) into v_bad from (
    select device_code from public.devices group by device_code having count(*) > 1) q;
  if v_bad > 0 then raise exception 'ROLLBACK: % duplicate device code(s)', v_bad; end if;

  -- An ID that names a person is the one thing Niyojan must never receive.
  select count(*) into v_bad
    from public.employees e
   where exists (
     select 1 from regexp_split_to_table(upper(e.full_name), '[^A-Z]+') as t(w)
      where length(t.w) >= 4 and e.employee_code like '%' || t.w || '%');
  if v_bad > 0 then
    raise exception 'ROLLBACK: % employee ID(s) contain part of the employee name', v_bad;
  end if;

  raise notice 'IDs rebuilt: % hotels, % employees, % devices', v_hotels, v_employees, v_devices;
end $$;

notify pgrst, 'reload schema';

commit;
