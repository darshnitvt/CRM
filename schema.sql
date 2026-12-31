-- =====================================================================
-- TVT-CRM
-- Database schema for Supabase (PostgreSQL 15 or later)
--
-- Built from the Final Documentation, sections 7 and 8:
--   17 tables, 8 enum types, 27 functions, Row Level Security on all.
--
-- The CRM pays the hotel for approved hours. The hotel is never charged.
--
-- Financial Analysis splits that one amount three ways - hotel, TVT and the
-- referral partner - from two percentages held per hotel. See 'Module A2'.
--
-- One interface: the Super Admin. Hotels and Niyojan do not sign in. They are
-- sent reports, and report_ids() is what keeps the Niyojan report free of names.
--
-- Run once in the Supabase SQL Editor on a new, empty project.
-- =====================================================================

begin;

create extension if not exists btree_gist with schema extensions;

-- Internal helpers. Do not expose this schema in the API.
create schema if not exists private;

-- =====================================================================
-- 1. ENUM TYPES (section 7.9)
-- =====================================================================
-- One interface, one role. Hotels and Niyojan receive reports as files; they
-- do not sign in, so there is nothing for another role to mean.
create type public.user_role          as enum ('super_admin');
create type public.hotel_status       as enum ('active','suspended','closed');
create type public.employee_status    as enum ('pending','active','inactive');
create type public.device_status      as enum ('available','assigned','faulty','retired');
create type public.recording_source   as enum ('api','upload','manual');
create type public.import_source      as enum ('api','file','folder');
create type public.import_status      as enum ('running','done','partial','failed','skipped');
create type public.month_status       as enum ('open','locked');

-- =====================================================================
-- 2. TABLES
-- =====================================================================

-- ---------- Module A: Hotels and logins ----------

-- app_settings: one row of system settings.
create table public.app_settings (
  id            boolean primary key default true check (id),
  login_domain  text,
  updated_at    timestamptz not null default now()
);
insert into public.app_settings (id) values (true);

-- hotels: one row per hotel, created by the Super Admin.
create table public.hotels (
  id                uuid primary key default gen_random_uuid(),
  hotel_no          bigint generated always as identity unique,
  -- The hotel's four letters, taken from its name: Seaside Residency -> SERY.
  -- UNIQUE, and that is what keeps employee and device IDs unique too - the
  -- sequence in TVT-SERY-EMP01 only counts within one hotel, so two hotels
  -- sharing four letters would both produce TVT-SERY-EMP01.
  hotel_slug        text not null unique check (hotel_slug ~ '^[A-Z0-9]{4}$'),
  -- TVT-SERY-2501: the letters, the year the hotel registered, and its
  -- sequence within that year. Filled in by private.hotel_before_write when it
  -- is not given, and editable afterwards through public.set_hotel_code - an
  -- ID that is wrong has to be correctable. Capitals, digits and hyphens only,
  -- so it survives a CSV, a PDF, a file name and a URL unchanged.
  hotel_code        text not null unique
                      check (hotel_code ~ '^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$'),
  name              text not null,
  phone             text,
  email             text,
  address_line      text,
  city              text,
  state             text,
  country           text,
  postal_code       text,
  onboarded_on      date not null default current_date,
  currency          char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  login_email       text unique,
  status            public.hotel_status not null default 'active',
  -- How many people work here, and how many of them are on the Minute app.
  -- The second number is what the device IDs have to cover.
  employee_count    integer check (employee_count is null or employee_count >= 0),
  minute_app_users  integer check (minute_app_users is null or minute_app_users >= 0),
  constraint hotels_minute_users_ck check (
    minute_app_users is null or employee_count is null
    or minute_app_users <= employee_count),
  -- What TVT charges on this hotel's amount, as a percentage. 0 until it is
  -- set, and a 0 reports as a real zero rather than as a missing number.
  tvt_fee_pct       numeric(5,2) not null default 0
                      check (tvt_fee_pct >= 0 and tvt_fee_pct <= 100),
  last_employee_no  integer not null default 0,
  last_device_no    integer not null default 0,
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- profiles: login profile for every user. Extends auth.users.
create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  role              public.user_role not null default 'super_admin',
  full_name         text not null,
  is_demo           boolean not null default false,
  access_expires_at timestamptz,
  is_active         boolean not null default true,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
alter table public.hotels add constraint hotels_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

-- hotel_owners: owner details, kept apart because it is personal data.
create table public.hotel_owners (
  id          uuid primary key default gen_random_uuid(),
  hotel_id    uuid not null references public.hotels(id) on delete cascade,
  full_name   text not null,
  phone       text,
  email       text,
  is_primary  boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index hotel_owners_one_primary on public.hotel_owners(hotel_id) where is_primary;

-- ---------- Module A2: Referral partners and the money split ----------
--
-- HOW ONE HOTEL'S MONEY BECOMES THREE NUMBERS
--
--   hotel_amount       = approved_hours x hourly_rate     (the amount engine, as before)
--   tvt_fee            = hotel_amount x hotels.tvt_fee_pct / 100
--   partner_commission = hotel_amount x hotel_partners.commission_pct / 100
--   tvt_net            = tvt_fee - partner_commission
--
-- Both percentages default to 0, so a hotel with no rates set reports its real
-- hotel_amount and zero for the other two. Nothing is ever estimated or filled
-- in: a number that has not been configured reads as zero, not as a guess.
--
-- The split model itself is still to be settled. When it is, financial_analysis()
-- and financial_trend() are the ONLY two places that compute it - change the two
-- expressions there and every figure, chart, table and export follows.

create table public.referral_partners (
  id            uuid primary key default gen_random_uuid(),
  partner_no    bigint generated always as identity unique,
  partner_code  text not null generated always as
                  ('REF-' || lpad(partner_no::text, greatest(4, length(partner_no::text)), '0')) stored unique,
  name          text not null,
  contact_name  text,
  email         text,
  phone         text,
  is_active     boolean not null default true,
  notes         text,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- One partner per hotel, with the percentage that partner earns on that hotel.
-- hotel_id is unique rather than merely indexed: a hotel referred by two partners
-- at once is not a thing this system can price, so it is not a thing it can
-- record. (The surrogate id is there because the audit trigger reads one.)
create table public.hotel_partners (
  id              uuid primary key default gen_random_uuid(),
  hotel_id        uuid not null unique references public.hotels(id) on delete cascade,
  partner_id      uuid not null references public.referral_partners(id) on delete restrict,
  commission_pct  numeric(5,2) not null default 0
                    check (commission_pct >= 0 and commission_pct <= 100),
  started_on      date not null default current_date,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------- Module B: Employees, devices and rates ----------

create table public.employees (
  id             uuid primary key default gen_random_uuid(),
  hotel_id       uuid not null references public.hotels(id) on delete restrict,
  employee_no    integer not null,
  employee_code  text not null unique,
  full_name      text not null,
  phone          text,
  email          text,
  job_title      text,
  joined_on      date,
  left_on        date,
  login_email    text unique,
  status         public.employee_status not null default 'pending',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (hotel_id, employee_no),
  unique (id, hotel_id)
);

create table public.devices (
  id             uuid primary key default gen_random_uuid(),
  hotel_id       uuid not null references public.hotels(id) on delete restrict,
  device_no      integer not null,
  device_code    text not null unique,
  model          text,
  serial_number  text unique,
  status         public.device_status not null default 'available',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (hotel_id, device_no),
  unique (id, hotel_id)
);

create table public.device_assignments (
  id           uuid primary key default gen_random_uuid(),
  hotel_id     uuid not null references public.hotels(id) on delete restrict,
  device_id    uuid not null,
  employee_id  uuid not null,
  starts_on    date not null default current_date,
  ends_on      date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (device_id, hotel_id) references public.devices(id, hotel_id) on delete restrict,
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  constraint device_assignments_dates_ck check (ends_on is null or ends_on >= starts_on),
  constraint device_assignments_no_overlap exclude using gist
    (device_id with =, daterange(starts_on, ends_on, '[]') with &&)
);

-- hourly_rates: what the CRM pays the hotel for one approved hour.
create table public.hourly_rates (
  id              uuid primary key default gen_random_uuid(),
  hotel_id        uuid not null references public.hotels(id) on delete cascade,
  employee_id     uuid,
  hourly_rate     numeric(10,2) not null check (hourly_rate >= 0),
  effective_from  date not null default current_date,
  effective_to    date,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete cascade,
  constraint hourly_rates_dates_ck check (effective_to is null or effective_to >= effective_from),
  constraint hourly_rates_no_overlap exclude using gist
    (hotel_id with =,
     (coalesce(employee_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
     daterange(effective_from, effective_to, '[]') with &&)
);

-- ---------- Module C: Recordings and imports ----------

create table public.import_batches (
  id             uuid primary key default gen_random_uuid(),
  source         public.import_source not null,
  name           text,
  status         public.import_status not null default 'running',
  rows_received  integer not null default 0,
  rows_saved     integer not null default 0,
  rows_failed    integer not null default 0,
  started_by     uuid references public.profiles(id) on delete set null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz
);

create table public.import_files (
  id             uuid primary key default gen_random_uuid(),
  batch_id       uuid not null references public.import_batches(id) on delete cascade,
  file_path      text not null,
  storage_path   text,
  size_bytes     bigint,
  checksum       text,
  status         public.import_status not null default 'running',
  rows_received  integer not null default 0,
  rows_saved     integer not null default 0,
  rows_failed    integer not null default 0,
  created_at     timestamptz not null default now()
);
-- A file that was already loaded in full cannot be loaded again (rule 5.3).
create unique index import_files_done_checksum on public.import_files(checksum)
  where status = 'done' and checksum is not null;

create table public.import_errors (
  id           uuid primary key default gen_random_uuid(),
  batch_id     uuid not null references public.import_batches(id) on delete cascade,
  file_id      uuid references public.import_files(id) on delete cascade,
  payload      jsonb not null,
  reason       text not null,
  is_resolved  boolean not null default false,
  resolved_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- recordings: recorded and approved time. The video stays in the Minute app.
create table public.recordings (
  id                     uuid primary key default gen_random_uuid(),
  hotel_id               uuid not null references public.hotels(id) on delete restrict,
  employee_id            uuid not null,
  device_id              uuid,
  external_recording_id  text unique,
  work_date              date not null,
  total_minutes          integer not null check (total_minutes between 1 and 1440),
  approved_minutes       integer,
  total_hours            numeric(8,2) generated always as (round(total_minutes / 60.0, 2)) stored,
  approved_hours         numeric(8,2) generated always as (round(approved_minutes / 60.0, 2)) stored,
  approval_status        text generated always as (
                           case when approved_minutes is null then 'pending'
                                when approved_minutes = 0 then 'rejected'
                                when approved_minutes < total_minutes then 'partial'
                                else 'approved' end) stored,
  source                 public.recording_source not null default 'manual',
  import_batch_id        uuid references public.import_batches(id) on delete set null,
  import_file_id         uuid references public.import_files(id) on delete set null,
  notes                  text,
  created_by             uuid references public.profiles(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  foreign key (device_id, hotel_id)   references public.devices(id, hotel_id)   on delete restrict,
  constraint recordings_approved_ck check (approved_minutes between 0 and total_minutes)
);

-- ---------- Module D: Amounts ----------

-- monthly_statements: what the CRM owes one hotel for one month.
create table public.monthly_statements (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null references public.hotels(id) on delete restrict,
  period_month      date not null check (extract(day from period_month) = 1),
  status            public.month_status not null default 'open',
  total_minutes     integer,
  approved_minutes  integer,
  total_amount      numeric(12,2),
  currency          char(3),
  locked_at         timestamptz,
  locked_by         uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (hotel_id, period_month),
  unique (id, hotel_id)
);

-- daily_amounts: saved when the month is locked, so it can never change later.
create table public.daily_amounts (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null,
  statement_id      uuid not null,
  employee_id       uuid not null,
  work_date         date not null,
  total_minutes     integer not null check (total_minutes >= 0),
  approved_minutes  integer not null check (approved_minutes >= 0),
  hourly_rate       numeric(10,2),
  amount            numeric(12,2) not null,
  created_at        timestamptz not null default now(),
  foreign key (statement_id, hotel_id) references public.monthly_statements(id, hotel_id) on delete cascade,
  foreign key (employee_id, hotel_id)  references public.employees(id, hotel_id) on delete restrict,
  unique (employee_id, work_date)
);

-- ---------- Module F: History ----------

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   uuid not null,
  hotel_id    uuid,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data    jsonb,
  new_data    jsonb,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);

-- =====================================================================
-- 3. INDEXES
-- =====================================================================
create index employees_hotel_idx         on public.employees(hotel_id, status);
create index devices_hotel_idx           on public.devices(hotel_id);
create index assignments_employee_idx    on public.device_assignments(employee_id);
create index hourly_rates_lookup_idx     on public.hourly_rates(hotel_id, employee_id, effective_from desc);
create index recordings_hotel_date_idx   on public.recordings(hotel_id, work_date);
create index recordings_employee_idx     on public.recordings(employee_id, work_date);
-- The cast to timestamp is required: date_trunc(text, timestamptz) is only
-- STABLE (it depends on the session time zone) and Postgres prefers it for a
-- date argument, which an index expression will not accept.
create index recordings_month_idx        on public.recordings(hotel_id, (date_trunc('month', work_date::timestamp)::date));
create index import_files_batch_idx      on public.import_files(batch_id);
create index import_errors_batch_idx     on public.import_errors(batch_id) where not is_resolved;
create index statements_hotel_idx        on public.monthly_statements(hotel_id, period_month desc);
create index daily_amounts_statement_idx on public.daily_amounts(statement_id);
create index daily_amounts_lookup_idx    on public.daily_amounts(hotel_id, work_date);
create index hotel_partners_partner_idx on public.hotel_partners(partner_id);
create index audit_logs_hotel_idx        on public.audit_logs(hotel_id, changed_at desc);
create index audit_logs_table_idx        on public.audit_logs(table_name, changed_at desc);

-- =====================================================================
-- 4. WHO IS ASKING
-- =====================================================================
create function private.my_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles
   where id = (select auth.uid())
     and is_active
     and (access_expires_at is null or access_expires_at > now())
$$;


create function private.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = 'super_admin', false)
$$;

create function private.is_service() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
$$;

create function private.require_super() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_super() or private.is_service()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;


-- True when the month holding this day is locked for the hotel.
create function private.month_locked(p_hotel uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.monthly_statements
                  where hotel_id = p_hotel
                    and period_month = date_trunc('month', p_day)::date
                    and status = 'locked')
$$;

-- =====================================================================
-- 5. TRIGGER FUNCTIONS
-- =====================================================================
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ---------- Building an ID ----------

-- The four letters of a hotel: the FIRST AND LAST letter of each of the first
-- two words of its name.
--   Seaside Residency  S..E R..Y -> SERY      Riverside Inn  R..E I..N -> REIN
-- A one-word name uses its first three letters and its last. Anything that is
-- not A-Z separates words, so digits and punctuation are ignored rather than
-- carried into the ID, and a leading "The" is dropped when a word follows.
create function private.hotel_slug_from_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare v_words text[]; v_slug text;
begin
  v_words := array(
    select w
    from unnest(regexp_split_to_array(upper(coalesce(p_name, '')), '[^A-Z]+'))
         with ordinality as t(w, i)
    where w <> '' order by i);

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

  return left(rpad(v_slug, 4, 'X'), 4);  -- always exactly four
end $$;

-- The same letters, made unique: HPGD taken -> HPG2, HPG3 ... HP10.
create function private.unique_hotel_slug(p_name text, p_exclude uuid default null)
returns text language plpgsql set search_path = '' as $$
declare v_base text := private.hotel_slug_from_name(p_name);
        v_try text := v_base; v_n integer := 1;
begin
  while exists (select 1 from public.hotels
                 where hotel_slug = v_try and (p_exclude is null or id <> p_exclude)) loop
    v_n := v_n + 1;
    if v_n > 99 then
      raise exception 'No free ID letters left for "%"; set the ID by hand', p_name;
    end if;
    v_try := case when v_n <= 9 then left(v_base, 3) || v_n::text
                  else left(v_base, 2) || lpad(v_n::text, 2, '0') end;
  end loop;
  return v_try;
end $$;

-- How many hotels have registered in one year. A counter table rather than
-- max()+1, so two hotels saved at the same moment cannot share a number.
create table private.hotel_year_seq (
  yy      smallint primary key,
  last_no integer not null default 0
);

create function private.next_hotel_year_no(p_yy integer) returns integer
language plpgsql set search_path = '' as $$
declare v_no integer;
begin
  insert into private.hotel_year_seq (yy, last_no) values (p_yy, 1)
  on conflict (yy) do update set last_no = private.hotel_year_seq.last_no + 1
  returning last_no into v_no;
  return v_no;
end $$;

-- TVT-SERY-2501. Two digits for the year; two for the sequence, growing to
-- three if a year ever passes 99 hotels rather than wrapping.
create function private.hotel_code_build(p_slug text, p_yy integer, p_no integer)
returns text language sql immutable set search_path = '' as $$
  select 'TVT-' || p_slug || '-' || lpad(p_yy::text, 2, '0')
         || lpad(p_no::text, greatest(2, length(p_no::text)), '0')
$$;

-- Builds TVT-SERY-EMP01 and keeps approval in the Super Admin's hands.
create function private.employee_before_write() returns trigger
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
    -- An ID that has gone out on a report has to keep meaning what it meant.
    if new.employee_code <> old.employee_code
       or new.hotel_id <> old.hotel_id
       or new.employee_no <> old.employee_no then
      raise exception 'Employee ID and hotel cannot be changed';
    end if;
  end if;
  return new;
end $$;

-- Builds TVT-SERY-DEV01.
create function private.device_before_write() returns trigger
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

-- Builds TVT-SERY-2501 and records who created the hotel.
create function private.hotel_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_yy integer; v_no integer;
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
    -- An ID may be corrected through set_hotel_code, but never blanked.
    if new.hotel_code is null or btrim(new.hotel_code) = '' then
      raise exception 'A hotel cannot be left without an ID';
    end if;
    new.hotel_code := upper(btrim(new.hotel_code));
    new.hotel_slug := coalesce(nullif(upper(btrim(new.hotel_slug)), ''), old.hotel_slug);
  end if;
  return new;
end $$;

-- A locked month cannot change (design rule 7.1).
create function private.recording_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.recordings;
begin
  r := case when tg_op = 'DELETE' then old else new end;

  if private.month_locked(r.hotel_id, r.work_date) then
    raise exception 'The month of % is locked, so its hours cannot be changed', r.work_date;
  end if;
  if tg_op = 'UPDATE' and old.work_date <> new.work_date
     and private.month_locked(old.hotel_id, old.work_date) then
    raise exception 'The month of % is locked, so its hours cannot be moved', old.work_date;
  end if;

  if tg_op <> 'DELETE' and new.created_by is null and new.source = 'manual' then
    new.created_by := (select auth.uid());
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Every change in the main tables is recorded.
create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_new jsonb; v_hotel uuid; v_id uuid;
begin
  v_old := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_new := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_hotel := coalesce((v_new ->> 'hotel_id')::uuid, (v_old ->> 'hotel_id')::uuid);
  v_id := coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid);

  if tg_table_name = 'hotels' then
    v_hotel := v_id;
  end if;

  insert into public.audit_logs(table_name, record_id, hotel_id, action, old_data, new_data, changed_by)
  values (tg_table_name, v_id, v_hotel, tg_op, v_old, v_new, (select auth.uid()));

  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- ---------- Attach the triggers ----------
create trigger set_updated_at before update on public.hotels              for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.profiles            for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.hotel_owners        for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.employees           for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.devices             for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.device_assignments  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.hourly_rates        for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.recordings          for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.monthly_statements  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.referral_partners   for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.hotel_partners      for each row execute function private.set_updated_at();

create trigger hotel_codes      before insert or update on public.hotels     for each row execute function private.hotel_before_write();
create trigger employee_codes   before insert or update on public.employees  for each row execute function private.employee_before_write();
create trigger device_codes     before insert or update on public.devices    for each row execute function private.device_before_write();
create trigger recording_locked before insert or update or delete on public.recordings for each row execute function private.recording_guard();

create trigger audit after insert or update or delete on public.hotels             for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.hotel_owners       for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.employees          for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.devices            for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.device_assignments for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.hourly_rates       for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.recordings         for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.monthly_statements for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.referral_partners  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.hotel_partners     for each row execute function private.write_audit();

-- =====================================================================
-- 6. AMOUNT ENGINE
-- =====================================================================

-- Rate for an employee on a day: the employee's own rate, else the hotel rate.
create function private.rate_for(p_hotel uuid, p_employee uuid, p_day date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select hourly_rate from public.hourly_rates
      where hotel_id = p_hotel and employee_id = p_employee
        and effective_from <= p_day and (effective_to is null or effective_to >= p_day)),
    (select hourly_rate from public.hourly_rates
      where hotel_id = p_hotel and employee_id is null
        and effective_from <= p_day and (effective_to is null or effective_to >= p_day)))
$$;

-- One row per employee per day. Locked months come from daily_amounts,
-- open months are worked out live.
create function private.amounts_for(p_hotel uuid, p_from date, p_to date)
returns table (employee_id uuid, work_date date, total_minutes integer,
               approved_minutes integer, hourly_rate numeric, amount numeric, is_locked boolean)
language sql stable security definer set search_path = '' as $$
  select d.employee_id, d.work_date, d.total_minutes, d.approved_minutes,
         d.hourly_rate, d.amount, true
    from public.daily_amounts d
   where d.hotel_id = p_hotel and d.work_date between p_from and p_to
  union all
  select x.employee_id, x.work_date, x.t, x.a, x.rate,
         case when x.a = 0 or x.rate is null then 0 else round(x.a / 60.0 * x.rate, 2) end, false
    from (select r.employee_id, r.work_date,
                 sum(r.total_minutes)::integer as t,
                 coalesce(sum(r.approved_minutes), 0)::integer as a,
                 private.rate_for(p_hotel, r.employee_id, r.work_date) as rate
            from public.recordings r
           where r.hotel_id = p_hotel and r.work_date between p_from and p_to
             and not private.month_locked(p_hotel, r.work_date)
           group by r.employee_id, r.work_date) x
$$;

-- =====================================================================
-- 7. THE FUNCTIONS (section 8.1, plus Financial Analysis)
-- =====================================================================

-- 1. Employees of a hotel with today's rate.
--    hourly_rate is what this employee is actually paid at; own_rate is set only
--    when that comes from a rate of their own rather than the hotel's.
create function public.employee_rates(p_hotel_id uuid)
returns table (employee_id uuid, employee_code text, full_name text,
               status public.employee_status, hourly_rate numeric, own_rate numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select e.id, e.employee_code, e.full_name, e.status,
           private.rate_for(e.hotel_id, e.id, current_date),
           (select r.hourly_rate from public.hourly_rates r
             where r.hotel_id = e.hotel_id and r.employee_id = e.id
               and r.effective_from <= current_date
               and (r.effective_to is null or r.effective_to >= current_date))
      from public.employees e where e.hotel_id = p_hotel_id order by e.employee_no;
end $$;

-- 2. Sets a new rate from a date and closes the old one.
create function public.set_hourly_rate(p_hotel_id uuid, p_rate numeric,
                                       p_employee_id uuid default null,
                                       p_from date default current_date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_super();
  if exists (select 1 from public.monthly_statements
              where hotel_id = p_hotel_id and status = 'locked'
                and period_month >= date_trunc('month', p_from)::date) then
    raise exception 'The rate cannot start inside a locked month';
  end if;

  delete from public.hourly_rates
   where hotel_id = p_hotel_id and employee_id is not distinct from p_employee_id
     and effective_from >= p_from;

  update public.hourly_rates set effective_to = p_from - 1
   where hotel_id = p_hotel_id and employee_id is not distinct from p_employee_id
     and (effective_to is null or effective_to >= p_from);

  insert into public.hourly_rates(hotel_id, employee_id, hourly_rate, effective_from, created_by)
  values (p_hotel_id, p_employee_id, p_rate, p_from, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- 2b. Ends an employee's own rate, so they fall back to the hotel's rate.
create function public.clear_hourly_rate(p_hotel_id uuid, p_employee_id uuid,
                                         p_from date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if p_employee_id is null then
    raise exception 'This removes an employee rate. The hotel rate cannot be removed, only changed';
  end if;
  if exists (select 1 from public.monthly_statements
              where hotel_id = p_hotel_id and status = 'locked'
                and period_month >= date_trunc('month', p_from)::date) then
    raise exception 'The rate cannot change inside a locked month';
  end if;

  -- A rate that never applied is deleted; one that did is closed off, so the
  -- months already paid keep the rate they were paid at.
  delete from public.hourly_rates
   where hotel_id = p_hotel_id and employee_id = p_employee_id
     and effective_from >= p_from;

  update public.hourly_rates set effective_to = p_from - 1
   where hotel_id = p_hotel_id and employee_id = p_employee_id
     and (effective_to is null or effective_to >= p_from);
end $$;

-- 2c. Adds many employees at once from a file. A bad row is reported and skipped;
--     the rest are still added. Row format: {full_name, phone, email, job_title,
--     joined_on}. Running the same file twice adds nobody twice.
create function public.ingest_employees(p_hotel_id uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_name text; v_email text; v_phone text;
        ok integer := 0; dup integer := 0; bad integer := 0;
        added jsonb := '[]'::jsonb; problems jsonb := '[]'::jsonb; v_code text;
begin
  perform private.require_super();
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'A list of rows is needed';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_name  := nullif(btrim(coalesce(r ->> 'full_name', '')), '');
      v_email := lower(nullif(btrim(coalesce(r ->> 'email', '')), ''));
      v_phone := nullif(btrim(coalesce(r ->> 'phone', '')), '');

      if v_name is null then raise exception 'The name is empty'; end if;

      -- Already here? Same name in this hotel, or the same email anywhere.
      if exists (select 1 from public.employees e
                  where e.hotel_id = p_hotel_id and lower(e.full_name) = lower(v_name))
         or (v_email is not null
             and exists (select 1 from public.employees e where lower(e.email) = v_email)) then
        dup := dup + 1;
        continue;
      end if;

      insert into public.employees (hotel_id, full_name, phone, email, job_title, joined_on)
      values (p_hotel_id, v_name, v_phone, v_email,
              nullif(btrim(coalesce(r ->> 'job_title', '')), ''),
              nullif(r ->> 'joined_on', '')::date)
      returning employee_code into v_code;

      ok := ok + 1;
      added := added || jsonb_build_object('employee_code', v_code, 'full_name', v_name);
    exception when others then
      bad := bad + 1;
      problems := problems || jsonb_build_object('row', r, 'reason', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('rows_received', jsonb_array_length(p_rows),
                            'rows_saved', ok, 'rows_skipped', dup, 'rows_failed', bad,
                            'added', added, 'problems', problems);
end $$;

-- 3. Sets the login domain and fills in the login emails that are missing.
create function public.set_login_domain(p_domain text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  update public.app_settings set login_domain = p_domain, updated_at = now() where id;

  update public.hotels set login_email = lower(hotel_code) || '@' || p_domain
   where login_email is null;

  update public.employees set login_email = lower(employee_code) || '@' || p_domain
   where login_email is null;
end $$;

-- 4. Connects a login to a role and a hotel.
create function public.link_login(p_user_id uuid, p_role text,
                                  p_hotel_id uuid default null,
                                  p_full_name text default null,
                                  p_is_demo boolean default true,
                                  p_expires_at timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();

  -- p_hotel_id is accepted and ignored: profiles lost its hotel_id when the
  -- hotel and Niyojan interfaces went, and callers still pass null for it.
  insert into public.profiles(id, role, full_name, is_demo, access_expires_at, created_by)
  values (p_user_id, p_role::public.user_role,
          coalesce(p_full_name, 'User'), p_is_demo, p_expires_at, (select auth.uid()))
  on conflict (id) do update
     set role = excluded.role,
         full_name = coalesce(p_full_name, public.profiles.full_name),
         is_demo = excluded.is_demo,
         access_expires_at = excluded.access_expires_at,
         is_active = true,
         updated_at = now();
end $$;

-- 5. Opens an import: an API fetch, a file or a folder.
create function public.start_import(p_source text, p_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_super();
  insert into public.import_batches(source, name, started_by)
  values (p_source::public.import_source, p_name, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- 6. Saves rows from the Minute app or an upload. Bad rows do not stop the rest.
--    Row format: {recording_id, employee_code, device_code, work_date,
--                 total_minutes, approved_minutes}
create function public.ingest_recordings(p_rows jsonb,
                                         p_batch_id uuid default null,
                                         p_file_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_batch uuid; r jsonb; e public.employees; v_dev uuid;
        v_ext text; v_date date; v_total integer; v_approved integer;
        ok integer := 0; bad integer := 0;
begin
  if not private.is_service() then perform private.require_super(); end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'A list of rows is needed';
  end if;

  v_batch := p_batch_id;
  if v_batch is null then
    insert into public.import_batches(source, started_by)
    values ('api', (select auth.uid())) returning id into v_batch;
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      e := null; v_dev := null;

      select * into e from public.employees
       where employee_code = upper(coalesce(r ->> 'employee_code', ''))
          or lower(login_email) = lower(coalesce(r ->> 'employee_code', ''));
      if e.id is null then
        raise exception 'Unknown employee %', coalesce(r ->> 'employee_code', '(empty)');
      end if;
      if e.status <> 'active' then
        raise exception 'Employee % is not approved yet', e.employee_code;
      end if;

      if coalesce(r ->> 'device_code', '') <> '' then
        select id into v_dev from public.devices
         where device_code = upper(r ->> 'device_code') and hotel_id = e.hotel_id;
        if v_dev is null then
          raise exception 'Device % is not in this hotel', r ->> 'device_code';
        end if;
      end if;

      v_date := (r ->> 'work_date')::date;
      v_total := (r ->> 'total_minutes')::integer;
      v_approved := nullif(r ->> 'approved_minutes', '')::integer;

      -- A row without a recording_id is the total for that employee and day.
      v_ext := nullif(r ->> 'recording_id', '');
      if v_ext is null then
        v_ext := 'day:' || e.employee_code || ':' || to_char(v_date, 'YYYY-MM-DD');
      end if;

      insert into public.recordings as x
        (hotel_id, employee_id, device_id, external_recording_id, work_date,
         total_minutes, approved_minutes, source, import_batch_id, import_file_id)
      values (e.hotel_id, e.id, v_dev, v_ext, v_date, v_total, v_approved,
              (case when p_file_id is null then 'api' else 'upload' end)::public.recording_source,
              v_batch, p_file_id)
      on conflict (external_recording_id) do update
         set hotel_id = excluded.hotel_id,
             employee_id = excluded.employee_id,
             device_id = excluded.device_id,
             work_date = excluded.work_date,
             total_minutes = excluded.total_minutes,
             approved_minutes = excluded.approved_minutes,
             import_batch_id = excluded.import_batch_id,
             import_file_id = excluded.import_file_id
       where (x.hotel_id, x.employee_id, x.device_id, x.work_date, x.total_minutes, x.approved_minutes)
             is distinct from
             (excluded.hotel_id, excluded.employee_id, excluded.device_id,
              excluded.work_date, excluded.total_minutes, excluded.approved_minutes);

      ok := ok + 1;
    exception when others then
      bad := bad + 1;
      insert into public.import_errors(batch_id, file_id, payload, reason)
      values (v_batch, p_file_id, r, sqlerrm);
    end;
  end loop;

  update public.import_batches
     set rows_received = rows_received + jsonb_array_length(p_rows),
         rows_saved = rows_saved + ok,
         rows_failed = rows_failed + bad
   where id = v_batch;

  return jsonb_build_object('batch_id', v_batch,
                            'rows_received', jsonb_array_length(p_rows),
                            'rows_saved', ok,
                            'rows_failed', bad);
end $$;

-- 7. Closes an import and sets its result.
create function public.finish_import(p_batch_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.import_batches;
begin
  perform private.require_super();
  select * into b from public.import_batches where id = p_batch_id;
  if b.id is null then raise exception 'Import not found'; end if;

  update public.import_batches
     set finished_at = now(),
         status = (case when b.rows_saved = 0 and b.rows_failed > 0 then 'failed'
                        when b.rows_failed > 0 then 'partial'
                        else 'done' end)::public.import_status
   where id = p_batch_id;

  update public.import_files
     set status = (case when rows_saved = 0 and rows_failed > 0 then 'failed'
                        when rows_failed > 0 then 'partial'
                        else 'done' end)::public.import_status
   where batch_id = p_batch_id and status = 'running';
end $$;

-- 8. Amount of each employee for each day.
create function public.daily_amount_report(p_hotel_id uuid, p_from date, p_to date)
returns table (employee_id uuid, employee_code text, full_name text, work_date date,
               total_minutes integer, approved_minutes integer,
               hourly_rate numeric, amount numeric, is_locked boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select a.employee_id, e.employee_code, e.full_name, a.work_date,
           a.total_minutes, a.approved_minutes, a.hourly_rate, a.amount, a.is_locked
      from private.amounts_for(p_hotel_id, p_from, p_to) a
      join public.employees e on e.id = a.employee_id
     order by a.work_date desc, e.employee_code;
end $$;

-- 9. Monthly amount with daily totals. Estimate while open, final once locked.
create function public.monthly_amount(p_hotel_id uuid, p_month date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m_start date; m_end date; h public.hotels; st public.monthly_statements; result jsonb;
begin
  perform private.require_super();

  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;

  select * into h from public.hotels where id = p_hotel_id;
  if h.id is null then raise exception 'Hotel not found'; end if;

  select * into st from public.monthly_statements
   where hotel_id = p_hotel_id and period_month = m_start;

  select jsonb_build_object(
    'hotel_id', h.id,
    'hotel_code', h.hotel_code,
    'period_month', m_start,
    'status', coalesce(st.status, 'open'),
    'currency', coalesce(st.currency, h.currency),
    'is_final', coalesce(st.status = 'locked', false),
    'total_minutes', coalesce(sum(a.total_minutes), 0),
    'approved_minutes', coalesce(sum(a.approved_minutes), 0),
    'total_amount', coalesce(sum(a.amount), 0),
    'days', coalesce(
      (select jsonb_agg(d order by d ->> 'work_date')
         from (select jsonb_build_object(
                        'work_date', x.work_date,
                        'total_minutes', sum(x.total_minutes),
                        'approved_minutes', sum(x.approved_minutes),
                        'amount', sum(x.amount)) as d
                 from private.amounts_for(p_hotel_id, m_start, m_end) x
                group by x.work_date) s), '[]'::jsonb))
  into result
  from private.amounts_for(p_hotel_id, m_start, m_end) a;

  return result;
end $$;

-- 10. Locks a finished month and saves its amounts.
create function public.lock_month(p_hotel_id uuid, p_month date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m_start date; m_end date; h public.hotels; v_stmt uuid;
        v_total integer; v_approved integer; v_amount numeric;
begin
  perform private.require_super();

  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;

  select * into h from public.hotels where id = p_hotel_id;
  if h.id is null then raise exception 'Hotel not found'; end if;

  -- Every recording must be reviewed before the month can be final.
  if exists (select 1 from public.recordings
              where hotel_id = p_hotel_id
                and work_date between m_start and m_end
                and approved_minutes is null) then
    raise exception 'Some hours in this month have not been reviewed yet. Set approved time on every row first.';
  end if;

  insert into public.monthly_statements(hotel_id, period_month, status)
  values (p_hotel_id, m_start, 'open')
  on conflict (hotel_id, period_month) do nothing;

  select id into v_stmt from public.monthly_statements
   where hotel_id = p_hotel_id and period_month = m_start for update;

  if (select status from public.monthly_statements where id = v_stmt) = 'locked' then
    raise exception 'This month is already locked';
  end if;

  -- Save the amount of each employee for each day, so it can never change.
  delete from public.daily_amounts where statement_id = v_stmt;

  insert into public.daily_amounts
    (hotel_id, statement_id, employee_id, work_date, total_minutes, approved_minutes, hourly_rate, amount)
  select p_hotel_id, v_stmt, a.employee_id, a.work_date,
         a.total_minutes, a.approved_minutes, a.hourly_rate, a.amount
    from private.amounts_for(p_hotel_id, m_start, m_end) a;

  select coalesce(sum(total_minutes), 0), coalesce(sum(approved_minutes), 0), coalesce(sum(amount), 0)
    into v_total, v_approved, v_amount
    from public.daily_amounts where statement_id = v_stmt;

  update public.monthly_statements
     set status = 'locked', locked_at = now(), locked_by = (select auth.uid()),
         total_minutes = v_total, approved_minutes = v_approved,
         total_amount = v_amount, currency = h.currency
   where id = v_stmt;

  return v_stmt;
end $$;

-- 11. Opens a month again so it can be corrected.
create function public.unlock_month(p_hotel_id uuid, p_month date) returns void
language plpgsql security definer set search_path = '' as $$
declare m_start date; v_stmt uuid;
begin
  perform private.require_super();
  m_start := date_trunc('month', p_month)::date;

  select id into v_stmt from public.monthly_statements
   where hotel_id = p_hotel_id and period_month = m_start for update;
  if v_stmt is null then raise exception 'That month has never been locked'; end if;

  delete from public.daily_amounts where statement_id = v_stmt;

  update public.monthly_statements
     set status = 'open', locked_at = null, locked_by = null,
         total_minutes = null, approved_minutes = null, total_amount = null, currency = null
   where id = v_stmt;
end $$;

-- 13. Performance of one hotel and its employees, with a 6-month trend.
create function public.performance_report(p_hotel_id uuid, p_month date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m_start date; m_end date; h public.hotels;
        v_total bigint; v_approved bigint; v_days integer;
begin
  perform private.require_super();

  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;

  select * into h from public.hotels where id = p_hotel_id;
  if h.id is null then raise exception 'Hotel not found'; end if;

  select coalesce(sum(total_minutes), 0), coalesce(sum(approved_minutes), 0),
         count(distinct work_date)
    into v_total, v_approved, v_days
    from private.amounts_for(p_hotel_id, m_start, m_end);

  return jsonb_build_object(
    'hotel_id', h.id,
    'hotel_code', h.hotel_code,
    'period_month', m_start,
    'total_minutes', v_total,
    'approved_minutes', v_approved,
    'approval_rate', case when v_total = 0 then 0 else round(v_approved * 100.0 / v_total, 1) end,
    'days_recorded', v_days,
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object(
               'employee_id', t.employee_id,
               'employee_code', t.employee_code,
               'full_name', t.full_name,
               'total_minutes', t.total_minutes,
               'approved_minutes', t.approved_minutes,
               'approval_rate', case when t.total_minutes = 0 then 0
                                     else round(t.approved_minutes * 100.0 / t.total_minutes, 1) end,
               'days_recorded', t.days_recorded) order by t.employee_code)
        from (select a.employee_id, e.employee_code, e.full_name,
                     sum(a.total_minutes)::bigint as total_minutes,
                     sum(a.approved_minutes)::bigint as approved_minutes,
                     count(distinct a.work_date)::integer as days_recorded
                from private.amounts_for(p_hotel_id, m_start, m_end) a
                join public.employees e on e.id = a.employee_id
               group by a.employee_id, e.employee_code, e.full_name) t), '[]'::jsonb),
    'trend', coalesce((
      select jsonb_agg(jsonb_build_object(
               'period_month', g.m,
               'total_minutes', coalesce(v.total_minutes, 0),
               'approved_minutes', coalesce(v.approved_minutes, 0),
               'approval_rate', case when coalesce(v.total_minutes, 0) = 0 then 0
                                     else round(v.approved_minutes * 100.0 / v.total_minutes, 1) end,
               'amount', coalesce(v.amount, 0)) order by g.m)
        from (select (date_trunc('month', m_start) - (n || ' month')::interval)::date as m
                from generate_series(5, 0, -1) as n) g
        left join lateral (
             select sum(a.total_minutes)::bigint as total_minutes,
                    sum(a.approved_minutes)::bigint as approved_minutes,
                    sum(a.amount) as amount
               from private.amounts_for(p_hotel_id, g.m,
                      ((g.m + interval '1 month')::date - 1)) a) v on true), '[]'::jsonb));
end $$;

-- 14. All hotels side by side, with monthly amounts.
create function public.performance_by_hotel(p_month date default current_date)
returns table (hotel_id uuid, hotel_code text, name text,
               total_minutes bigint, approved_minutes bigint, approval_rate numeric,
               amount numeric, currency char(3), previous_amount numeric)
language plpgsql stable security definer set search_path = '' as $$
declare m_start date; m_end date; p_start date; p_end date;
begin
  perform private.require_super();

  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;
  p_start := (m_start - interval '1 month')::date;
  p_end := m_start - 1;

  return query
    select h.id, h.hotel_code, h.name,
           coalesce(c.total_minutes, 0), coalesce(c.approved_minutes, 0),
           case when coalesce(c.total_minutes, 0) = 0 then 0
                else round(c.approved_minutes * 100.0 / c.total_minutes, 1) end,
           coalesce(c.amount, 0), h.currency, coalesce(p.amount, 0)
      from public.hotels h
      left join lateral (
           select sum(a.total_minutes)::bigint as total_minutes,
                  sum(a.approved_minutes)::bigint as approved_minutes,
                  sum(a.amount) as amount
             from private.amounts_for(h.id, m_start, m_end) a) c on true
      left join lateral (
           select sum(a.amount) as amount
             from private.amounts_for(h.id, p_start, p_end) a) p on true
     where h.status <> 'closed'
     order by coalesce(c.amount, 0) desc, h.hotel_no;
end $$;

-- ---------- Reports (sections 2.5 and 4.4) ----------

-- The Niyojan report. IDs and hours, and nothing else: no hotel name, no
-- employee name, no contact detail, no amount. This function IS the privacy
-- boundary now that Niyojan has no login, so nothing that names a person or a
-- business may ever be added to its result.
create function public.report_ids(p_from date, p_to date,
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
create function public.report_hours(p_from date, p_to date,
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

-- 20. The Super Admin's home figures for one month.
create function public.dashboard_super_admin(p_month date default current_date)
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





-- ---------- Financial analysis (hotel / TVT / referral partner) ----------
--
-- The split is computed in financial_analysis() and financial_trend() and
-- nowhere else. Both read the same amount engine the Amounts screen reads, so
-- a figure here can never disagree with a figure there.

-- 21. Partners, with how many hotels each one is on.
create function public.referral_partner_list()
returns table (partner_id uuid, partner_code text, name text, contact_name text,
               email text, phone text, is_active boolean, hotels integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select p.id, p.partner_code, p.name, p.contact_name, p.email, p.phone, p.is_active,
           (select count(*)::integer from public.hotel_partners hp where hp.partner_id = p.id)
      from public.referral_partners p
     order by p.partner_no;
end $$;

-- 22. Adds a partner, or edits one when p_id is given.
create function public.save_referral_partner(p_name text, p_id uuid default null,
                                             p_contact_name text default null,
                                             p_email text default null,
                                             p_phone text default null,
                                             p_is_active boolean default true,
                                             p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_super();

  if coalesce(btrim(p_name), '') = '' then
    raise exception 'A partner needs a name.';
  end if;

  if p_id is null then
    insert into public.referral_partners(name, contact_name, email, phone, is_active, notes, created_by)
    values (btrim(p_name), p_contact_name, p_email, p_phone, p_is_active, p_notes, (select auth.uid()))
    returning id into v_id;
  else
    update public.referral_partners
       set name = btrim(p_name), contact_name = p_contact_name, email = p_email,
           phone = p_phone, is_active = p_is_active, notes = p_notes
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'Partner not found'; end if;
  end if;

  return v_id;
end $$;

-- 23. Puts a hotel on a partner at a percentage, or moves it to another partner.
create function public.set_hotel_partner(p_hotel_id uuid, p_partner_id uuid,
                                         p_commission_pct numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();

  if p_commission_pct is null or p_commission_pct < 0 or p_commission_pct > 100 then
    raise exception 'A commission is a percentage between 0 and 100.';
  end if;
  if not exists (select 1 from public.hotels where id = p_hotel_id) then
    raise exception 'Hotel not found';
  end if;
  if not exists (select 1 from public.referral_partners where id = p_partner_id) then
    raise exception 'Partner not found';
  end if;

  insert into public.hotel_partners(hotel_id, partner_id, commission_pct, created_by)
  values (p_hotel_id, p_partner_id, p_commission_pct, (select auth.uid()))
  on conflict (hotel_id) do update
     set partner_id = excluded.partner_id,
         commission_pct = excluded.commission_pct,
         updated_at = now();
end $$;

-- 24. Takes a hotel off its partner. The hotel keeps every past figure; only
--     what is earned from now on changes, because the percentage is read live.
create function public.clear_hotel_partner(p_hotel_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  delete from public.hotel_partners where hotel_id = p_hotel_id;
end $$;

-- 25. Sets what TVT charges on a hotel, as a percentage of the hotel's amount.
create function public.set_tvt_fee(p_hotel_id uuid, p_pct numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();

  if p_pct is null or p_pct < 0 or p_pct > 100 then
    raise exception 'A fee is a percentage between 0 and 100.';
  end if;

  update public.hotels set tvt_fee_pct = p_pct where id = p_hotel_id;
  if not found then raise exception 'Hotel not found'; end if;
end $$;

-- 25b. Corrects a hotel's ID by hand. The database assigns TVT-SERY-2501 the
--      moment the hotel is saved; this is the only way to change it.
--
--      When the new code is in the house shape - TVT-ABCD-anything - the
--      hotel's four letters move with it, so employees added afterwards match
--      the new code. Employee and device IDs ALREADY ISSUED are not rewritten:
--      an ID that has gone out on a report has to keep meaning what it meant.
create function public.set_hotel_code(p_hotel_id uuid, p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); v_slug text;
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
     set hotel_code = v_code, hotel_slug = coalesce(v_slug, hotel_slug)
   where id = p_hotel_id;
  if not found then raise exception 'Hotel not found'; end if;

  return v_code;
end $$;

-- 26. One row per hotel: what the hotel earns, what TVT charges, what the
--     referral partner takes out of that, and what TVT is left with.
create function public.financial_analysis(p_from date, p_to date,
                                          p_hotel_id uuid default null)
returns table (hotel_id uuid, hotel_code text, hotel_name text, currency text,
               approved_hours numeric, hotel_amount numeric,
               tvt_fee_pct numeric, tvt_fee numeric,
               partner_id uuid, partner_code text, partner_name text,
               commission_pct numeric, partner_commission numeric,
               tvt_net numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select h.id, h.hotel_code, h.name, h.currency::text,
           round(a.approved_minutes / 60.0, 2),
           round(a.amount, 2),
           h.tvt_fee_pct,
           round(a.amount * h.tvt_fee_pct / 100.0, 2),
           pr.id, pr.partner_code, pr.name,
           coalesce(hp.commission_pct, 0),
           round(a.amount * coalesce(hp.commission_pct, 0) / 100.0, 2),
           round(a.amount * h.tvt_fee_pct / 100.0, 2)
             - round(a.amount * coalesce(hp.commission_pct, 0) / 100.0, 2)
      from public.hotels h
      left join public.hotel_partners hp on hp.hotel_id = h.id
      left join public.referral_partners pr on pr.id = hp.partner_id
      cross join lateral (
        select coalesce(sum(x.approved_minutes), 0)::numeric as approved_minutes,
               coalesce(sum(x.amount), 0)::numeric as amount
          from private.amounts_for(h.id, p_from, p_to) x) a
     where p_hotel_id is null or h.id = p_hotel_id
     order by h.hotel_no;
end $$;

-- 27. The same three numbers month by month, for the trend chart.
create function public.financial_trend(p_from date, p_to date,
                                       p_hotel_id uuid default null)
returns table (period_month date, hotel_amount numeric, tvt_fee numeric,
               partner_commission numeric, tvt_net numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select m.month,
           round(sum(m.amt), 2),
           round(sum(m.amt * m.fee_pct / 100.0), 2),
           round(sum(m.amt * m.com_pct / 100.0), 2),
           round(sum(m.amt * m.fee_pct / 100.0), 2)
             - round(sum(m.amt * m.com_pct / 100.0), 2)
      from (select date_trunc('month', x.work_date::timestamp)::date as month,
                   x.amount as amt,
                   h.tvt_fee_pct as fee_pct,
                   coalesce(hp.commission_pct, 0) as com_pct
              from public.hotels h
              left join public.hotel_partners hp on hp.hotel_id = h.id
              cross join lateral private.amounts_for(h.id, p_from, p_to) x
             where p_hotel_id is null or h.id = p_hotel_id) m
     group by m.month
     order by m.month;
end $$;

-- 28. What each referral partner has earned, across all of their hotels.
create function public.financial_by_partner(p_from date, p_to date)
returns table (partner_id uuid, partner_code text, partner_name text,
               hotels integer, hotel_amount numeric, commission numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return query
    select pr.id, pr.partner_code, pr.name,
           count(distinct f.hotel_id)::integer,
           round(coalesce(sum(f.hotel_amount), 0), 2),
           round(coalesce(sum(f.partner_commission), 0), 2)
      from public.referral_partners pr
      join public.hotel_partners hp on hp.partner_id = pr.id
      join public.financial_analysis(p_from, p_to) f on f.hotel_id = hp.hotel_id
     group by pr.id, pr.partner_code, pr.name, pr.partner_no
     order by pr.partner_no;
end $$;

-- 29. Every hotel's money and hours over any period, for the Amounts list.
--     performance_by_hotel() answers the same question for a calendar month
--     only; this one takes a from/to, so a day, a week, a month or a year all
--     come from one call. locked_months says how many calendar months inside
--     the period are already final, which is what decides whether the amount
--     shown is an estimate or the finished figure.
create function public.hotel_amounts(p_from date, p_to date)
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

-- =====================================================================
-- 8. ROW LEVEL SECURITY (section 9)
--
-- The rule behind every policy below:
--   * The Super Admin is the only login, and sees everything.
--   * Hotels and Niyojan never sign in. They receive generated reports, and
--     the Niyojan report carries IDs and hours only: no hotel name, no employee
--     name, no contact detail, no amount. The privacy boundary of section 1.5
--     now lives in report_ids() rather than in a policy.
-- =====================================================================

alter table public.app_settings          enable row level security;
alter table public.hotels                enable row level security;
alter table public.profiles              enable row level security;
alter table public.hotel_owners          enable row level security;
alter table public.employees             enable row level security;
alter table public.devices               enable row level security;
alter table public.device_assignments    enable row level security;
alter table public.hourly_rates          enable row level security;
alter table public.import_batches        enable row level security;
alter table public.import_files          enable row level security;
alter table public.import_errors         enable row level security;
alter table public.recordings            enable row level security;
alter table public.monthly_statements    enable row level security;
alter table public.daily_amounts         enable row level security;
alter table public.referral_partners     enable row level security;
alter table public.hotel_partners        enable row level security;
alter table public.audit_logs            enable row level security;

-- Nobody bypasses RLS by owning the table.
alter table public.app_settings          force row level security;
alter table public.hotels                force row level security;
alter table public.profiles              force row level security;
alter table public.hotel_owners          force row level security;
alter table public.employees             force row level security;
alter table public.devices               force row level security;
alter table public.device_assignments    force row level security;
alter table public.hourly_rates          force row level security;
alter table public.import_batches        force row level security;
alter table public.import_files          force row level security;
alter table public.import_errors         force row level security;
alter table public.recordings            force row level security;
alter table public.monthly_statements    force row level security;
alter table public.daily_amounts         force row level security;
alter table public.referral_partners     force row level security;
alter table public.hotel_partners        force row level security;
alter table public.audit_logs            force row level security;

-- ---------- The Super Admin: one policy per table ----------

do $$
declare t text;
begin
  foreach t in array array[
    'app_settings','hotels','profiles','hotel_owners','employees','devices',
    'device_assignments','hourly_rates','import_batches','import_files',
    'import_errors','recordings','monthly_statements','daily_amounts',
    'referral_partners','hotel_partners','audit_logs']
  loop
    -- is_service() is here as well as is_super() so that the service key, which
    -- the setup script and the seed use, is not stopped by a policy. The function
    -- layer already trusts it the same way (private.require_super).
    execute format(
      'create policy super_all on public.%I for all to authenticated
         using (private.is_super() or private.is_service())
         with check (private.is_super() or private.is_service())', t);
  end loop;
end $$;

-- ---------- Every login reads its own profile ----------

create policy own_profile_read on public.profiles
  for select to authenticated using (id = (select auth.uid()));

-- ---------- The settings row: everyone reads, only the Super Admin writes ----------

create policy settings_read on public.app_settings
  for select to authenticated using (true);

-- Nothing below the Super Admin needs a policy any more. Hotels and Niyojan
-- have no login: they receive a report file, generated here. That is a stronger
-- boundary than RLS ever was, because there is no session to get wrong.


-- =====================================================================
-- 9. GRANTS
--
-- No role gets a blanket grant on the schema. Table access is handed out
-- one table at a time, and only where a policy above can narrow it; every
-- other read goes through a function.
-- =====================================================================

revoke all on schema private from anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;

-- The service role is the setup script and the Edge Functions. It bypasses RLS,
-- so it needs the table rights outright; Supabase grants a new table nothing.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;

-- The private schema is never exposed to the API (Settings > API > Exposed schemas),
-- so these three helpers only ever tell a login about itself. Row Level Security
-- expressions are evaluated as the table owner, but granting them makes the policies
-- work even if that ever changes.
grant usage on schema private to authenticated;
grant execute on function private.my_role(), private.is_super(),
                         private.is_service(), private.month_locked(uuid, date)
  to authenticated;

grant select on public.app_settings, public.hotels, public.profiles,
               public.hotel_owners, public.employees, public.devices,
               public.device_assignments, public.hourly_rates,
               public.import_batches, public.import_files, public.import_errors,
               public.recordings, public.monthly_statements, public.daily_amounts,
               public.referral_partners, public.hotel_partners,
               public.audit_logs
  to authenticated;

grant insert, update, delete on
               public.app_settings, public.hotels, public.hotel_owners,
               public.employees, public.devices, public.device_assignments,
               public.hourly_rates, public.import_batches, public.import_files,
               public.import_errors, public.recordings, public.monthly_statements,
               public.referral_partners, public.hotel_partners
  to authenticated;

-- profiles, daily_amounts and audit_logs are written by
-- functions and triggers only, so no write grant is given here.

-- The functions are the real interface.
grant execute on function
  public.employee_rates(uuid),
  public.set_hourly_rate(uuid, numeric, uuid, date),
  public.clear_hourly_rate(uuid, uuid, date),
  public.ingest_employees(uuid, jsonb),
  public.set_login_domain(text),
  public.link_login(uuid, text, uuid, text, boolean, timestamptz),
  public.start_import(text, text),
  public.ingest_recordings(jsonb, uuid, uuid),
  public.finish_import(uuid),
  public.daily_amount_report(uuid, date, date),
  public.monthly_amount(uuid, date),
  public.lock_month(uuid, date),
  public.unlock_month(uuid, date),
  public.performance_report(uuid, date),
  public.performance_by_hotel(date),
  public.report_ids(date, date, uuid),
  public.report_hours(date, date, uuid),
  public.dashboard_super_admin(date),
  public.referral_partner_list(),
  public.save_referral_partner(text, uuid, text, text, text, boolean, text),
  public.set_hotel_partner(uuid, uuid, numeric),
  public.clear_hotel_partner(uuid),
  public.set_tvt_fee(uuid, numeric),
  public.set_hotel_code(uuid, text),
  public.financial_analysis(date, date, uuid),
  public.financial_trend(date, date, uuid),
  public.financial_by_partner(date, date),
  public.hotel_amounts(date, date)
  to authenticated;

-- Nothing at all is readable without a login. (anon only: the service role keeps
-- the rights granted above, and authenticated keeps the narrow ones.)
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;


commit;

-- =====================================================================
-- 10. FILE STORAGE (section 5.4)
--
-- The uploaded CSV and Excel files are kept exactly as they arrived, in a
-- private bucket. Only the Super Admin can list, read or write them; a hotel
-- never sees another hotel's file, because a hotel never sees the bucket.
--
-- This part runs after commit on purpose: storage.objects belongs to Supabase, so
-- if your project refuses the policy below ("must be owner of table objects"), the
-- 17 tables and 27 functions above are already saved. In that case make the bucket
-- by hand instead: Storage > New bucket > name "hour-files", Public bucket OFF,
-- then add the same policy from Storage > Policies.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hour-files', 'hour-files', false, 52428800, null)
on conflict (id) do update
  set public = false, file_size_limit = 52428800;

do $$
begin
  if exists (select 1 from pg_policies
              where schemaname = 'storage' and tablename = 'objects'
                and policyname = 'hour_files_super_admin') then
    drop policy hour_files_super_admin on storage.objects;
  end if;
end $$;

create policy hour_files_super_admin on storage.objects
  for all to authenticated
  using (bucket_id = 'hour-files' and (private.is_super() or private.is_service()))
  with check (bucket_id = 'hour-files' and (private.is_super() or private.is_service()));


-- =====================================================================
-- After this file runs
--
--   1. Authentication -> Sign In / Providers: turn OFF "Allow new users to
--      sign up". Only the Super Admin issues logins (section 11).
--   2. Run setup_demo_logins.mjs with SUPABASE_URL and SUPABASE_SECRET_KEY
--      set. It creates the Super Admin, Niyojan and a demo hotel, links each
--      login with link_login(), and prints the passwords once.
--   3. Put the project URL and the publishable (anon) key in web/.env.local.
--      The secret key never goes in the website or in GitHub.
-- =====================================================================
