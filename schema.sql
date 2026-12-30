-- =====================================================================
-- TVT-CRM
-- Database schema for Supabase (PostgreSQL 15 or later)
--
-- Built from the Final Documentation, sections 7 and 8:
--   18 tables, 12 enum types, 23 functions, Row Level Security on all.
--
-- The CRM pays the hotel for approved hours. The hotel is never charged.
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
create type public.user_role          as enum ('super_admin','hotel_admin','niyojan');
create type public.hotel_status       as enum ('active','suspended','closed');
create type public.employee_status    as enum ('pending','active','inactive');
create type public.device_status      as enum ('available','assigned','faulty','retired');
create type public.recording_source   as enum ('api','upload','manual');
create type public.import_source      as enum ('api','file','folder');
create type public.import_status      as enum ('running','done','partial','failed','skipped');
create type public.month_status       as enum ('open','locked');
create type public.ticket_source      as enum ('hotel','niyojan','super_admin');
create type public.ticket_status      as enum ('open','in_progress','waiting','resolved','closed');
create type public.ticket_priority    as enum ('low','normal','high','urgent');
create type public.message_visibility as enum ('internal','hotel','niyojan');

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
  hotel_code        text not null generated always as
                      ('HTL-' || lpad(hotel_no::text, greatest(4, length(hotel_no::text)), '0')) stored unique,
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
  -- Which screens this hotel sees. The Super Admin turns them on and off from
  -- the hotel's own page; Employees has no flag because hours need employees.
  feature_hours       boolean not null default true,
  feature_amounts     boolean not null default true,
  feature_performance boolean not null default true,
  feature_tickets     boolean not null default true,
  feature_history     boolean not null default true,
  last_employee_no  integer not null default 0,
  last_device_no    integer not null default 0,
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- profiles: login profile for every user. Extends auth.users.
create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  role              public.user_role not null,
  hotel_id          uuid references public.hotels(id) on delete restrict,
  full_name         text not null,
  is_demo           boolean not null default false,
  access_expires_at timestamptz,
  is_active         boolean not null default true,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint profiles_role_hotel_ck check ((role = 'hotel_admin') = (hotel_id is not null))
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

-- ---------- Module E: Tickets ----------

create table public.tickets (
  id           uuid primary key default gen_random_uuid(),
  ticket_no    bigint generated always as identity unique,
  source       public.ticket_source not null,
  raised_by    uuid references public.profiles(id) on delete set null,
  hotel_id     uuid references public.hotels(id) on delete restrict,
  employee_id  uuid,
  device_id    uuid,
  category     text not null default 'other'
                 check (category in ('hours','ids','amounts','device','login','other')),
  subject      text not null,
  description  text not null,
  priority     public.ticket_priority not null default 'normal',
  status       public.ticket_status not null default 'open',
  assigned_to  uuid references public.profiles(id) on delete set null,
  resolved_at  timestamptz,
  closed_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  foreign key (device_id, hotel_id)   references public.devices(id, hotel_id)   on delete restrict,
  constraint tickets_hotel_ck check (
    (source <> 'hotel' or hotel_id is not null)
    and (hotel_id is not null or (employee_id is null and device_id is null)))
);

-- ticket_forwards: no row means Niyojan cannot see the ticket.
create table public.ticket_forwards (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null unique references public.tickets(id) on delete cascade,
  note          text not null,
  forwarded_by  uuid references public.profiles(id) on delete set null,
  forwarded_at  timestamptz not null default now()
);

create table public.ticket_messages (
  id           uuid primary key default gen_random_uuid(),
  ticket_id    uuid not null references public.tickets(id) on delete cascade,
  author_id    uuid references public.profiles(id) on delete set null,
  author_role  public.user_role not null,
  visibility   public.message_visibility not null,
  body         text not null,
  created_at   timestamptz not null default now()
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
create index profiles_hotel_idx          on public.profiles(hotel_id);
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
create index tickets_status_idx          on public.tickets(status, created_at desc);
create index tickets_hotel_idx           on public.tickets(hotel_id);
create index ticket_messages_ticket_idx  on public.ticket_messages(ticket_id, created_at);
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

create function private.my_hotel() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.hotel_id from public.profiles p
    join public.hotels h on h.id = p.hotel_id
   where p.id = (select auth.uid())
     and p.is_active
     and (p.access_expires_at is null or p.access_expires_at > now())
     and h.status = 'active'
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

create function private.require_niyojan() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.my_role() = 'niyojan' or private.is_super() or private.is_service()) then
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

-- Builds EMP-0001-001 and keeps approval in the Super Admin's hands.
create function private.employee_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_no bigint; v_domain text;
begin
  if tg_op = 'INSERT' then
    update public.hotels set last_employee_no = last_employee_no + 1
      where id = new.hotel_id returning hotel_no, last_employee_no into v_no, new.employee_no;
    new.employee_code := 'EMP-' || lpad(v_no::text, greatest(4, length(v_no::text)), '0')
      || '-' || lpad(new.employee_no::text, greatest(3, length(new.employee_no::text)), '0');

    if private.my_role() = 'hotel_admin' then
      new.status := 'pending';
      new.login_email := null;
    end if;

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
    if private.my_role() = 'hotel_admin' and
       ((new.status = 'active' and old.status <> 'active')
        or new.login_email is distinct from old.login_email) then
      raise exception 'Only the Super Admin can approve an employee' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- Builds DEV-0001-01.
create function private.device_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_no bigint;
begin
  if tg_op = 'INSERT' then
    update public.hotels set last_device_no = last_device_no + 1
      where id = new.hotel_id returning hotel_no, last_device_no into v_no, new.device_no;
    new.device_code := 'DEV-' || lpad(v_no::text, greatest(4, length(v_no::text)), '0')
      || '-' || lpad(new.device_no::text, greatest(2, length(new.device_no::text)), '0');
  elsif new.device_code <> old.device_code
        or new.hotel_id <> old.hotel_id
        or new.device_no <> old.device_no then
    raise exception 'Device ID and hotel cannot be changed';
  end if;
  return new;
end $$;

-- Builds the hotel's own login email when a domain is set.
create function private.hotel_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_domain text;
begin
  if tg_op = 'INSERT' and new.created_by is null then
    new.created_by := (select auth.uid());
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

-- Stamps the ticket's own timestamps when its state moves.
create function private.ticket_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'resolved' and old.status <> 'resolved' then new.resolved_at := now(); end if;
  if new.status = 'closed'   and old.status <> 'closed'   then new.closed_at := now(); end if;
  if new.status not in ('resolved','closed') then
    new.resolved_at := null; new.closed_at := null;
  end if;
  return new;
end $$;

-- The side writing a message cannot choose to speak as another side.
create function private.ticket_message_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role public.user_role;
begin
  v_role := private.my_role();
  if v_role is null then raise exception 'Not allowed' using errcode = '42501'; end if;

  new.author_id := (select auth.uid());
  new.author_role := v_role;

  if v_role = 'hotel_admin' then new.visibility := 'hotel';
  elsif v_role = 'niyojan'  then new.visibility := 'niyojan';
  end if;

  return new;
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
create trigger set_updated_at before update on public.tickets             for each row execute function private.set_updated_at();

create trigger hotel_codes      before insert           on public.hotels     for each row execute function private.hotel_before_write();
create trigger employee_codes   before insert or update on public.employees  for each row execute function private.employee_before_write();
create trigger device_codes     before insert or update on public.devices    for each row execute function private.device_before_write();
create trigger recording_locked before insert or update or delete on public.recordings for each row execute function private.recording_guard();
create trigger ticket_stamps    before update           on public.tickets    for each row execute function private.ticket_before_update();
create trigger ticket_message_author before insert      on public.ticket_messages for each row execute function private.ticket_message_before_insert();

create trigger audit after insert or update or delete on public.hotels             for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.hotel_owners       for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.employees          for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.devices            for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.device_assignments for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.hourly_rates       for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.recordings         for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.monthly_statements for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.tickets            for each row execute function private.write_audit();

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
-- 7. THE 22 FUNCTIONS (section 8.1)
-- =====================================================================

-- 1. Employees of a hotel with today's rate.
--    hourly_rate is what this employee is actually paid at; own_rate is set only
--    when that comes from a rate of their own rather than the hotel's.
create function public.employee_rates(p_hotel_id uuid)
returns table (employee_id uuid, employee_code text, full_name text,
               status public.employee_status, hourly_rate numeric, own_rate numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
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
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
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

  insert into public.profiles(id, role, hotel_id, full_name, is_demo, access_expires_at, created_by)
  values (p_user_id, p_role::public.user_role, p_hotel_id,
          coalesce(p_full_name, 'User'), p_is_demo, p_expires_at, (select auth.uid()))
  on conflict (id) do update
     set role = excluded.role,
         hotel_id = excluded.hotel_id,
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
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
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
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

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
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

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

-- 15. Sends a ticket to Niyojan with a note written by the Super Admin.
create function public.forward_ticket(p_ticket_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if coalesce(trim(p_note), '') = '' then
    raise exception 'Write the note Niyojan should read';
  end if;

  insert into public.ticket_forwards(ticket_id, note, forwarded_by)
  values (p_ticket_id, p_note, (select auth.uid()))
  on conflict (ticket_id) do update set note = excluded.note, forwarded_at = now();
end $$;

-- ---------- Niyojan: IDs and hours only, never names ----------

-- 16. Total and approved hours by date and ID.
create function public.niyojan_recordings(p_from date, p_to date,
                                          p_hotel_code text default null,
                                          p_employee_code text default null,
                                          p_device_code text default null)
returns table (hotel_code text, employee_code text, device_code text, work_date date,
               total_hours numeric, approved_hours numeric, approval_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_niyojan();
  return query
    select h.hotel_code, e.employee_code, d.device_code, r.work_date,
           r.total_hours, r.approved_hours, r.approval_status
      from public.recordings r
      join public.hotels h on h.id = r.hotel_id
      join public.employees e on e.id = r.employee_id
      left join public.devices d on d.id = r.device_id
     where r.work_date between p_from and p_to
       and (p_hotel_code is null or h.hotel_code = upper(p_hotel_code))
       and (p_employee_code is null or e.employee_code = upper(p_employee_code))
       and (p_device_code is null or d.device_code = upper(p_device_code))
     order by r.work_date desc, e.employee_code;
end $$;

-- 17. The list of active Hotel, Employee and Device IDs.
create function public.niyojan_ids()
returns table (hotel_code text, employee_code text, device_code text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_niyojan();
  return query
    select h.hotel_code, e.employee_code,
           (select d.device_code
              from public.device_assignments da
              join public.devices d on d.id = da.device_id
             where da.employee_id = e.id and da.ends_on is null
             limit 1)
      from public.hotels h
      join public.employees e on e.hotel_id = h.id
     where h.status = 'active' and e.status = 'active'
     order by h.hotel_code, e.employee_code;
end $$;

-- 18. Niyojan's own tickets and the ones forwarded to it.
create function public.niyojan_tickets()
returns table (id uuid, ticket_no bigint, subject text, description text, category text,
               status public.ticket_status, priority public.ticket_priority,
               is_forwarded boolean, hotel_code text, employee_code text, device_code text,
               created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_niyojan();
  return query
    select t.id, t.ticket_no, t.subject,
           -- A forwarded ticket shows the Super Admin's note, never the hotel's words.
           case when f.id is not null then f.note else t.description end,
           t.category, t.status, t.priority,
           f.id is not null,
           h.hotel_code, e.employee_code, d.device_code, t.created_at
      from public.tickets t
      left join public.ticket_forwards f on f.ticket_id = t.id
      left join public.hotels h on h.id = t.hotel_id
      left join public.employees e on e.id = t.employee_id
      left join public.devices d on d.id = t.device_id
     where t.source = 'niyojan' or f.id is not null
     order by t.created_at desc;
end $$;

-- 19. Raises a ticket using CRM IDs.
create function public.niyojan_raise_ticket(p_subject text, p_description text,
                                            p_category text default 'other',
                                            p_hotel_code text default null,
                                            p_employee_code text default null,
                                            p_device_code text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_hotel uuid; v_emp uuid; v_dev uuid; v_id uuid;
begin
  if private.my_role() is distinct from 'niyojan' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if coalesce(p_employee_code, '') <> '' then
    select id, hotel_id into v_emp, v_hotel from public.employees
     where employee_code = upper(p_employee_code);
    if v_emp is null then raise exception 'No employee with the ID %', p_employee_code; end if;
  end if;

  if coalesce(p_device_code, '') <> '' then
    select id, hotel_id into v_dev, v_hotel from public.devices
     where device_code = upper(p_device_code);
    if v_dev is null then raise exception 'No device with the ID %', p_device_code; end if;
  end if;

  if v_hotel is null and coalesce(p_hotel_code, '') <> '' then
    select id into v_hotel from public.hotels where hotel_code = upper(p_hotel_code);
    if v_hotel is null then raise exception 'No hotel with the ID %', p_hotel_code; end if;
  end if;

  insert into public.tickets(source, raised_by, hotel_id, employee_id, device_id,
                             category, subject, description)
  values ('niyojan', (select auth.uid()), v_hotel, v_emp, v_dev,
          p_category, p_subject, p_description)
  returning id into v_id;
  return v_id;
end $$;

-- ---------- Dashboards ----------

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
    'open_tickets', (select count(*) from public.tickets
                      where status in ('open', 'in_progress', 'waiting')),
    'import_errors', (select count(*) from public.import_errors e
                       join public.import_batches b on b.id = e.batch_id
                      where b.started_at >= m_start
                        and b.started_at < (m_start + interval '1 month')));
end $$;

-- 21. A hotel's own home figures for one month.
create function public.dashboard_hotel(p_month date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_hotel uuid; m_start date; m_end date; h public.hotels;
        v_total bigint; v_approved bigint; v_amount numeric; v_final boolean;
begin
  v_hotel := private.my_hotel();
  if v_hotel is null then raise exception 'No hotel for this login' using errcode = '42501'; end if;

  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;
  select * into h from public.hotels where id = v_hotel;

  select coalesce(sum(total_minutes), 0), coalesce(sum(approved_minutes), 0),
         coalesce(sum(amount), 0)
    into v_total, v_approved, v_amount
    from private.amounts_for(v_hotel, m_start, m_end);

  v_final := private.month_locked(v_hotel, m_start);

  return jsonb_build_object(
    'period_month', m_start,
    'employees', (select count(*) from public.employees
                   where hotel_id = v_hotel and status = 'active'),
    'total_minutes', v_total,
    'approved_minutes', v_approved,
    'approval_rate', case when v_total = 0 then 0
                          else round(v_approved * 100.0 / v_total, 1) end,
    'amount', v_amount,
    'currency', h.currency,
    'is_final', v_final,
    'open_tickets', (select count(*) from public.tickets
                      where hotel_id = v_hotel
                        and status in ('open', 'in_progress', 'waiting')));
end $$;

-- 22. Niyojan's home figures: hours and IDs, never names or amounts.
create function public.dashboard_niyojan(p_month date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m_start date; m_end date;
begin
  perform private.require_niyojan();
  m_start := date_trunc('month', p_month)::date;
  m_end := (m_start + interval '1 month')::date - 1;

  return jsonb_build_object(
    'period_month', m_start,
    'hotels', (select count(*) from public.hotels where status = 'active'),
    'employees', (select count(*) from public.employees where status = 'active'),
    'total_hours', coalesce((select round(sum(total_minutes) / 60.0, 2)
                               from public.recordings
                              where work_date between m_start and m_end), 0),
    'approved_hours', coalesce((select round(sum(approved_minutes) / 60.0, 2)
                                  from public.recordings
                                 where work_date between m_start and m_end), 0),
    'open_tickets', (select count(*) from public.tickets t
                      left join public.ticket_forwards f on f.ticket_id = t.id
                     where (t.source = 'niyojan' or f.id is not null)
                       and t.status in ('open', 'in_progress', 'waiting')),
    'by_hotel', coalesce((
      select jsonb_agg(jsonb_build_object(
               'hotel_code', x.hotel_code,
               'total_hours', x.total_hours,
               'approved_hours', x.approved_hours) order by x.hotel_code)
        from (select h.hotel_code,
                     round(sum(r.total_minutes) / 60.0, 2) as total_hours,
                     round(sum(r.approved_minutes) / 60.0, 2) as approved_hours
                from public.recordings r
                join public.hotels h on h.id = r.hotel_id
               where r.work_date between m_start and m_end
               group by h.hotel_code) x), '[]'::jsonb));
end $$;


-- =====================================================================
-- 8. ROW LEVEL SECURITY (section 9)
--
-- The rule behind every policy below:
--   * Super Admin  sees and changes everything.
--   * A hotel      sees only its own rows, and changes only the few things
--                  it is allowed to: its employees, its devices, its tickets.
--   * Niyojan      gets NO table access at all. It reads only through the
--                  niyojan_* functions, which return IDs and hours and never
--                  a hotel name, an employee name, a contact detail or an
--                  amount. This is the privacy boundary in section 1.5, and
--                  it is enforced here by the absence of any niyojan policy.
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
alter table public.tickets               enable row level security;
alter table public.ticket_forwards       enable row level security;
alter table public.ticket_messages       enable row level security;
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
alter table public.tickets               force row level security;
alter table public.ticket_forwards       force row level security;
alter table public.ticket_messages       force row level security;
alter table public.audit_logs            force row level security;

-- ---------- The Super Admin: one policy per table ----------

do $$
declare t text;
begin
  foreach t in array array[
    'app_settings','hotels','profiles','hotel_owners','employees','devices',
    'device_assignments','hourly_rates','import_batches','import_files',
    'import_errors','recordings','monthly_statements','daily_amounts',
    'tickets','ticket_forwards',
    'ticket_messages','audit_logs']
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

-- ---------- A hotel sees its own rows ----------

create policy hotel_read_self on public.hotels
  for select to authenticated using (id = private.my_hotel());

create policy hotel_read_owners on public.hotel_owners
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_employees on public.employees
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_devices on public.devices
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_assignments on public.device_assignments
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_rates on public.hourly_rates
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_recordings on public.recordings
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_statements on public.monthly_statements
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_amounts on public.daily_amounts
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_read_history on public.audit_logs
  for select to authenticated using (hotel_id = private.my_hotel());

-- import_batches, import_files and import_errors belong to the Super Admin's
-- upload screen, so they get no hotel policy either.

-- ---------- A hotel adds its own employees and devices ----------
-- The triggers above force a new employee to 'pending' and clear its login
-- email, so a hotel can propose an employee but never approve one.

create policy hotel_add_employee on public.employees
  for insert to authenticated with check (hotel_id = private.my_hotel());

create policy hotel_edit_employee on public.employees
  for update to authenticated
  using (hotel_id = private.my_hotel())
  with check (hotel_id = private.my_hotel());

create policy hotel_add_device on public.devices
  for insert to authenticated with check (hotel_id = private.my_hotel());

create policy hotel_edit_device on public.devices
  for update to authenticated
  using (hotel_id = private.my_hotel())
  with check (hotel_id = private.my_hotel());

create policy hotel_add_assignment on public.device_assignments
  for insert to authenticated with check (hotel_id = private.my_hotel());

create policy hotel_edit_assignment on public.device_assignments
  for update to authenticated
  using (hotel_id = private.my_hotel())
  with check (hotel_id = private.my_hotel());

-- ---------- Tickets ----------

create policy hotel_read_tickets on public.tickets
  for select to authenticated using (hotel_id = private.my_hotel());

create policy hotel_raise_ticket on public.tickets
  for insert to authenticated
  with check (hotel_id = private.my_hotel()
              and source = 'hotel'
              and raised_by = (select auth.uid()));

-- A hotel reads the messages on its own tickets, but never an internal note.
create policy hotel_read_messages on public.ticket_messages
  for select to authenticated
  using (visibility <> 'internal'
         and exists (select 1 from public.tickets t
                      where t.id = ticket_id and t.hotel_id = private.my_hotel()));

create policy hotel_write_messages on public.ticket_messages
  for insert to authenticated
  with check (visibility = 'hotel'
              and author_id = (select auth.uid())
              and exists (select 1 from public.tickets t
                           where t.id = ticket_id and t.hotel_id = private.my_hotel()));

-- Niyojan's own messages travel through niyojan_* functions only; ticket_forwards
-- has no policy beyond the Super Admin's, because the note is written there and
-- read back through niyojan_tickets().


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
grant execute on function private.my_role(), private.my_hotel(), private.is_super(),
                         private.is_service(), private.month_locked(uuid, date)
  to authenticated;

grant select on public.app_settings, public.hotels, public.profiles,
               public.hotel_owners, public.employees, public.devices,
               public.device_assignments, public.hourly_rates,
               public.import_batches, public.import_files, public.import_errors,
               public.recordings, public.monthly_statements, public.daily_amounts,
               public.tickets, public.ticket_forwards, public.ticket_messages,
               public.audit_logs
  to authenticated;

grant insert, update, delete on
               public.app_settings, public.hotels, public.hotel_owners,
               public.employees, public.devices, public.device_assignments,
               public.hourly_rates, public.import_batches, public.import_files,
               public.import_errors, public.recordings, public.monthly_statements,
               public.tickets, public.ticket_forwards, public.ticket_messages
  to authenticated;

-- profiles, daily_amounts and audit_logs are written by
-- functions and triggers only, so no write grant is given here.

-- The 22 functions are the real interface.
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
  public.forward_ticket(uuid, text),
  public.niyojan_recordings(date, date, text, text, text),
  public.niyojan_ids(),
  public.niyojan_tickets(),
  public.niyojan_raise_ticket(text, text, text, text, text, text),
  public.dashboard_super_admin(date),
  public.dashboard_hotel(date),
  public.dashboard_niyojan(date)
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
-- 20 tables and 22 functions above are already saved. In that case make the bucket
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
