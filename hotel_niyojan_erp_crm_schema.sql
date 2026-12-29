-- =====================================================================
-- Hotel and Niyojan ERP CRM
-- Database schema for Supabase (PostgreSQL 15 or later)
-- Run once in the Supabase SQL Editor on a new, empty project.
--
-- The system has three users: super_admin, hotel_admin and niyojan.
-- The Super Admin runs the CRM. The CRM is not a separate user.
-- =====================================================================

begin;

create extension if not exists btree_gist with schema extensions;

-- Internal helper functions live here. Do not expose this schema in the API.
create schema if not exists private;

-- =====================================================================
-- 1. ENUM TYPES
-- =====================================================================
create type public.user_role           as enum ('super_admin','hotel_admin','niyojan');
create type public.hotel_status        as enum ('active','suspended','closed');
create type public.employee_status     as enum ('pending','active','inactive');
create type public.device_status       as enum ('available','assigned','faulty','retired');
create type public.recording_source    as enum ('api','manual');
create type public.sync_status         as enum ('running','success','partial','failed');
create type public.period_status       as enum ('open','locked');
create type public.referral_method     as enum ('fixed_monthly','percent_of_bill','per_hour');
create type public.referral_effect     as enum ('charge','credit');
create type public.referral_target     as enum ('referred_hotel','referrer_hotel');
create type public.invoice_status      as enum ('draft','issued','cancelled');
create type public.invoice_item_type   as enum ('hourly','referral','adjustment');
create type public.payroll_status      as enum ('draft','paid');
create type public.ticket_source       as enum ('hotel','niyojan','super_admin');
create type public.ticket_status       as enum ('open','in_progress','waiting','resolved','closed');
create type public.ticket_priority     as enum ('low','normal','high','urgent');
create type public.message_visibility  as enum ('internal','hotel','niyojan');

-- =====================================================================
-- 2. TABLES
-- =====================================================================

-- ---------- Module A: Hotels and logins ----------

-- hotels: One row per hotel, created by the Super Admin.
create table public.hotels (
  id                uuid primary key default gen_random_uuid(), -- Internal hotel key
  hotel_no          bigint generated always as identity unique, -- Running number used to build the Hotel ID
  hotel_code        text not null generated always as ('HTL-' || lpad(hotel_no::text, greatest(4, length(hotel_no::text)), '0')) stored unique, -- Hotel ID, for example HTL-0001. This is what Niyojan sees
  name              text not null, -- Hotel name. Never shown to Niyojan
  phone             text, -- Hotel phone
  email             text, -- Hotel contact email
  address_line      text, -- Street address
  city              text, -- City
  state             text, -- State
  country           text, -- Country
  postal_code       text, -- Postal code
  onboarded_on      date not null default current_date, -- Date the hotel joined
  currency          char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'), -- Billing currency for this hotel
  generated_email   text unique, -- Optional Gmail created from the Hotel ID
  status            public.hotel_status not null default 'active', -- Current state of the hotel
  last_employee_no  integer not null default 0, -- Last employee number used. Kept by the system
  last_device_no    integer not null default 0, -- Last device number used. Kept by the system
  created_by        uuid, -- Super Admin who created the hotel
  created_at        timestamptz not null default now(), -- When the row was created
  updated_at        timestamptz not null default now() -- When the row was last changed
);

-- profiles: Login profile for every user. Extends auth.users from Supabase Auth.
create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade, -- Same key as the Supabase Auth user
  role              public.user_role not null, -- Decides which interface and data the user gets
  hotel_id          uuid references public.hotels(id) on delete restrict, -- Hotel of a hotel admin. Empty for other roles
  full_name         text not null, -- Name of the user
  is_demo           boolean not null default false, -- True for demo credentials given by the Super Admin
  access_expires_at timestamptz, -- Access stops at this time. Empty means no expiry
  is_active         boolean not null default true, -- False blocks the user at once
  created_by        uuid references public.profiles(id) on delete set null, -- Super Admin who gave the login
  created_at        timestamptz not null default now(), -- When the row was created
  updated_at        timestamptz not null default now(), -- When the row was last changed
  constraint profiles_role_hotel_ck check ((role = 'hotel_admin') = (hotel_id is not null))
);
alter table public.hotels add constraint hotels_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

-- hotel_owners: Owner details of a hotel. Kept apart because it is personal data.
create table public.hotel_owners (
  id          uuid primary key default gen_random_uuid(), -- Owner key
  hotel_id    uuid not null references public.hotels(id) on delete cascade, -- Hotel the owner belongs to
  full_name   text not null, -- Owner name
  phone       text, -- Owner phone
  email       text, -- Owner email
  is_primary  boolean not null default true, -- Main owner contact. One per hotel
  created_at  timestamptz not null default now(), -- When the row was created
  updated_at  timestamptz not null default now() -- When the row was last changed
);
create unique index hotel_owners_one_primary on public.hotel_owners(hotel_id) where is_primary;

-- ---------- Module B: Employees, devices and charges ----------

-- employees: Hotel employees whose work is recorded.
create table public.employees (
  id               uuid primary key default gen_random_uuid(), -- Internal employee key
  hotel_id         uuid not null references public.hotels(id) on delete restrict, -- Hotel of the employee
  employee_no      integer not null, -- Running number inside the hotel. Filled by the system
  employee_code    text not null unique, -- Employee ID, for example EMP-0001-001. This is what Niyojan sees
  full_name        text not null, -- Employee name. Never shown to Niyojan
  phone            text, -- Employee phone
  email            text, -- Employee email
  job_title        text, -- Job in the hotel
  joined_on        date, -- Joining date
  left_on          date, -- Leaving date
  generated_email  text unique, -- Optional Gmail created from the Employee ID
  status           public.employee_status not null default 'pending', -- Pending until the Super Admin approves
  created_at       timestamptz not null default now(), -- When the row was created
  updated_at       timestamptz not null default now(), -- When the row was last changed
  unique (hotel_id, employee_no),
  unique (id, hotel_id)
);

-- devices: Recording devices given to a hotel.
create table public.devices (
  id             uuid primary key default gen_random_uuid(), -- Internal device key
  hotel_id       uuid not null references public.hotels(id) on delete restrict, -- Hotel holding the device
  device_no      integer not null, -- Running number inside the hotel. Filled by the system
  device_code    text not null unique, -- Device ID, for example DEV-0001-01. This is what Niyojan sees
  model          text, -- Device model
  serial_number  text unique, -- Maker serial number
  status         public.device_status not null default 'available', -- Current state of the device
  created_at     timestamptz not null default now(), -- When the row was created
  updated_at     timestamptz not null default now(), -- When the row was last changed
  unique (hotel_id, device_no),
  unique (id, hotel_id)
);

-- device_assignments: Which employee used which device, and when.
create table public.device_assignments (
  id           uuid primary key default gen_random_uuid(), -- Assignment key
  hotel_id     uuid not null references public.hotels(id) on delete restrict, -- Hotel of both the device and the employee
  device_id    uuid not null, -- Device given
  employee_id  uuid not null, -- Employee using the device
  starts_on    date not null default current_date, -- First day of use
  ends_on      date, -- Last day of use. Empty means still in use
  created_at   timestamptz not null default now(), -- When the row was created
  updated_at   timestamptz not null default now(), -- When the row was last changed
  foreign key (device_id, hotel_id) references public.devices(id, hotel_id) on delete restrict,
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  constraint device_assignments_dates_ck check (ends_on is null or ends_on >= starts_on),
  constraint device_assignments_no_overlap exclude using gist
    (device_id with =, daterange(starts_on, ends_on, '[]') with &&)
);

-- hourly_rates: Hourly charge billed to the hotel. Set for the whole hotel or for one employee.
create table public.hourly_rates (
  id              uuid primary key default gen_random_uuid(), -- Charge key
  hotel_id        uuid not null references public.hotels(id) on delete cascade, -- Hotel that is charged
  employee_id     uuid, -- Employee the charge is for. Empty means the charge applies to the whole hotel
  hourly_rate     numeric(10,2) not null check (hourly_rate >= 0), -- Charge for one approved hour
  effective_from  date not null default current_date, -- First day the charge applies
  effective_to    date, -- Last day the charge applies. Empty means current
  created_by      uuid references public.profiles(id) on delete set null, -- Super Admin who set the charge
  created_at      timestamptz not null default now(), -- When the row was created
  updated_at      timestamptz not null default now(), -- When the row was last changed
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete cascade,
  constraint hourly_rates_dates_ck check (effective_to is null or effective_to >= effective_from),
  constraint hourly_rates_no_overlap exclude using gist
    (hotel_id with =, (coalesce(employee_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
     daterange(effective_from, effective_to, '[]') with &&)
);

-- employee_pay_rates: Pay per hour the hotel gives its employee. Used for payroll only.
create table public.employee_pay_rates (
  id              uuid primary key default gen_random_uuid(), -- Pay rate key
  hotel_id        uuid not null references public.hotels(id) on delete cascade, -- Hotel of the employee
  employee_id     uuid not null, -- Employee who is paid
  pay_rate        numeric(10,2) not null check (pay_rate >= 0), -- Pay for one approved hour
  effective_from  date not null default current_date, -- First day the pay applies
  effective_to    date, -- Last day the pay applies. Empty means current
  created_at      timestamptz not null default now(), -- When the row was created
  updated_at      timestamptz not null default now(), -- When the row was last changed
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete cascade,
  constraint employee_pay_rates_dates_ck check (effective_to is null or effective_to >= effective_from),
  constraint employee_pay_rates_no_overlap exclude using gist
    (employee_id with =, daterange(effective_from, effective_to, '[]') with &&)
);

-- ---------- Module C: Recordings ----------

-- api_sync_runs: One row for each data fetch from the Minute app.
create table public.api_sync_runs (
  id              uuid primary key default gen_random_uuid(), -- Sync key
  started_at      timestamptz not null default now(), -- When the fetch started
  finished_at     timestamptz, -- When the fetch ended
  status          public.sync_status not null default 'running', -- Result of the fetch
  rows_received   integer not null default 0, -- Rows sent by the app
  rows_saved      integer not null default 0, -- Rows added or updated
  rows_failed     integer not null default 0 -- Rows not saved. See api_sync_errors
);

-- api_sync_errors: Rows from the Minute app that could not be saved.
create table public.api_sync_errors (
  id           uuid primary key default gen_random_uuid(), -- Error key
  sync_run_id  uuid not null references public.api_sync_runs(id) on delete cascade, -- Fetch the row came from
  payload      jsonb not null, -- The row as it was received
  reason       text not null, -- Why it was not saved
  is_resolved  boolean not null default false, -- True once the Super Admin has dealt with it
  resolved_by  uuid references public.profiles(id) on delete set null, -- Who dealt with it
  created_at   timestamptz not null default now() -- When the row was created
);

-- recordings: Recorded and approved time. The video itself stays in the Minute app.
create table public.recordings (
  id                     uuid primary key default gen_random_uuid(), -- Recording key
  hotel_id               uuid not null references public.hotels(id) on delete restrict, -- Hotel where the work was recorded
  employee_id            uuid not null, -- Employee who recorded
  device_id              uuid, -- Device used
  external_recording_id  text unique, -- Recording ID in the Minute app. Stops the same recording being saved twice
  work_date              date not null, -- Day of the work
  total_minutes          integer not null check (total_minutes between 1 and 1440), -- Time recorded, in minutes
  approved_minutes       integer, -- Time approved, in minutes. Empty means not reviewed yet
  total_hours            numeric(8,2) generated always as (round(total_minutes / 60.0, 2)) stored, -- Time recorded in hours, for display
  approved_hours         numeric(8,2) generated always as (round(approved_minutes / 60.0, 2)) stored, -- Time approved in hours, for display
  approval_status        text generated always as (case when approved_minutes is null then 'pending' when approved_minutes = 0 then 'rejected' when approved_minutes < total_minutes then 'partial' else 'approved' end) stored, -- Pending, approved, partial or rejected. Worked out from the minutes
  source                 public.recording_source not null default 'manual', -- API or manual entry
  sync_run_id            uuid references public.api_sync_runs(id) on delete set null, -- Fetch that brought the row in
  notes                  text, -- Internal note. Never shown to Niyojan
  created_by             uuid references public.profiles(id) on delete set null, -- Who typed the row. Empty for API rows
  created_at             timestamptz not null default now(), -- When the row was created
  updated_at             timestamptz not null default now(), -- When the row was last changed
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  foreign key (device_id, hotel_id) references public.devices(id, hotel_id) on delete restrict,
  constraint recordings_approved_ck check (approved_minutes between 0 and total_minutes)
);

-- ---------- Module D: Billing ----------

-- billing_periods: One calendar month for one hotel. Locking it freezes the hours.
create table public.billing_periods (
  id            uuid primary key default gen_random_uuid(), -- Period key
  hotel_id      uuid not null references public.hotels(id) on delete restrict, -- Hotel being billed
  period_month  date not null check (extract(day from period_month) = 1), -- First day of the month
  status        public.period_status not null default 'open', -- Open or locked
  locked_at     timestamptz, -- When it was locked
  locked_by     uuid references public.profiles(id) on delete set null, -- Who locked it
  created_at    timestamptz not null default now(), -- When the row was created
  updated_at    timestamptz not null default now(), -- When the row was last changed
  unique (hotel_id, period_month),
  unique (id, hotel_id)
);

-- daily_charges: Charge of each employee for each day. Saved when the month is locked, so it can never change later.
create table public.daily_charges (
  id                 uuid primary key default gen_random_uuid(), -- Row key
  hotel_id           uuid not null, -- Hotel that is charged
  billing_period_id  uuid not null, -- Month the day belongs to
  employee_id        uuid not null, -- Employee who worked
  work_date          date not null, -- Day of the work
  total_minutes      integer not null check (total_minutes >= 0), -- Time recorded on the day
  approved_minutes   integer not null check (approved_minutes >= 0), -- Time approved on the day
  hourly_rate        numeric(10,2), -- Charge for one hour on that day
  amount             numeric(12,2) not null, -- Approved hours multiplied by the hourly charge
  created_at         timestamptz not null default now(), -- When the row was created
  foreign key (billing_period_id, hotel_id) references public.billing_periods(id, hotel_id) on delete cascade,
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  unique (employee_id, work_date)
);

-- referrals: Referral terms. Every term can be edited by the Super Admin.
create table public.referrals (
  id                 uuid primary key default gen_random_uuid(), -- Referral key
  referred_hotel_id  uuid not null references public.hotels(id) on delete cascade, -- Hotel that joined through the referral
  referrer_hotel_id  uuid references public.hotels(id) on delete restrict, -- Hotel that referred, if the referrer is a hotel
  referrer_name      text, -- Name of the referrer, if it is not a hotel
  applies_to         public.referral_target not null default 'referred_hotel', -- Whose bill the amount goes on
  effect             public.referral_effect not null default 'charge', -- Charge adds to the bill. Credit reduces it
  method             public.referral_method not null default 'fixed_monthly', -- Fixed amount, percentage, or amount per hour
  value              numeric(10,2) not null check (value >= 0), -- Amount, percentage or rate, as per the method
  starts_on          date not null default current_date, -- First day the referral applies
  ends_on            date, -- Last day the referral applies. Empty means no end
  is_active          boolean not null default true, -- False stops the referral
  created_at         timestamptz not null default now(), -- When the row was created
  updated_at         timestamptz not null default now(), -- When the row was last changed
  constraint referrals_referrer_ck check (referrer_hotel_id is not null or referrer_name is not null),
  constraint referrals_self_ck check (referrer_hotel_id is distinct from referred_hotel_id),
  constraint referrals_target_ck check (applies_to = 'referred_hotel' or referrer_hotel_id is not null),
  constraint referrals_percent_ck check (method <> 'percent_of_bill' or value <= 100),
  constraint referrals_dates_ck check (ends_on is null or ends_on >= starts_on)
);

-- invoices: Final monthly charges of a hotel (the bill).
create table public.invoices (
  id                 uuid primary key default gen_random_uuid(), -- Invoice key
  invoice_no         bigint generated always as identity unique, -- Running invoice number
  hotel_id           uuid not null, -- Hotel being billed
  billing_period_id  uuid not null, -- Month being billed
  currency           char(3) not null, -- Currency, copied from the hotel
  hourly_amount      numeric(12,2) not null default 0, -- Sum of the hourly lines. Kept by the system
  referral_amount    numeric(12,2) not null default 0, -- Sum of the referral lines. Kept by the system
  adjustment_amount  numeric(12,2) not null default 0, -- Sum of the adjustment lines. Kept by the system
  total_amount       numeric(12,2) generated always as (hourly_amount + referral_amount + adjustment_amount) stored, -- Total charges of the month
  status             public.invoice_status not null default 'draft', -- Current state of the bill
  issued_at          timestamptz, -- When the hotel could first see the final charges
  created_at         timestamptz not null default now(), -- When the row was created
  updated_at         timestamptz not null default now(), -- When the row was last changed
  foreign key (billing_period_id, hotel_id) references public.billing_periods(id, hotel_id) on delete restrict,
  unique (id, hotel_id)
);
create unique index invoices_one_live_per_period on public.invoices(billing_period_id) where status <> 'cancelled';

-- invoice_items: Lines of a bill: hourly, referral and adjustment.
create table public.invoice_items (
  id           uuid primary key default gen_random_uuid(), -- Line key
  invoice_id   uuid not null references public.invoices(id) on delete cascade, -- Bill the line is on
  item_type    public.invoice_item_type not null, -- Hourly, referral or adjustment
  employee_id  uuid references public.employees(id) on delete restrict, -- Employee, for an hourly line
  referral_id  uuid references public.referrals(id) on delete restrict, -- Referral, for a referral line
  description  text not null, -- Text shown on the bill
  minutes      integer check (minutes >= 0), -- Approved minutes, for an hourly line
  hourly_rate  numeric(10,2), -- Charge used. Copied so later changes do not affect old bills
  amount       numeric(12,2) not null, -- Line amount. Negative for a credit
  created_at   timestamptz not null default now(), -- When the row was created
  constraint invoice_items_type_ck check (
    (item_type = 'hourly' and employee_id is not null and minutes is not null and hourly_rate is not null) or
    (item_type = 'referral' and referral_id is not null) or item_type = 'adjustment')
);

-- ---------- Module E: Payroll ----------

-- payroll_runs: Payroll of one hotel for one month.
create table public.payroll_runs (
  id                 uuid primary key default gen_random_uuid(), -- Payroll key
  hotel_id           uuid not null, -- Hotel paying its staff
  billing_period_id  uuid not null unique, -- Month being paid
  status             public.payroll_status not null default 'draft', -- Draft or paid
  paid_at            timestamptz, -- When it was marked paid
  created_at         timestamptz not null default now(), -- When the row was created
  updated_at         timestamptz not null default now(), -- When the row was last changed
  foreign key (billing_period_id, hotel_id) references public.billing_periods(id, hotel_id) on delete restrict,
  unique (id, hotel_id)
);

-- payroll_items: Pay of one employee in a payroll.
create table public.payroll_items (
  id              uuid primary key default gen_random_uuid(), -- Line key
  payroll_run_id  uuid not null, -- Payroll the line is in
  hotel_id        uuid not null, -- Hotel of the payroll and the employee
  employee_id     uuid not null, -- Employee who is paid
  minutes         integer not null check (minutes >= 0), -- Approved minutes in the month
  gross_amount    numeric(12,2) not null, -- Approved hours multiplied by the pay rate
  bonus           numeric(12,2) not null default 0 check (bonus >= 0), -- Added by the hotel
  deduction       numeric(12,2) not null default 0 check (deduction >= 0), -- Taken off by the hotel
  net_amount      numeric(12,2) generated always as (gross_amount + bonus - deduction) stored, -- Amount to pay the employee
  remarks         text, -- Note from the hotel
  created_at      timestamptz not null default now(), -- When the row was created
  updated_at      timestamptz not null default now(), -- When the row was last changed
  foreign key (payroll_run_id, hotel_id) references public.payroll_runs(id, hotel_id) on delete cascade,
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  unique (payroll_run_id, employee_id)
);

-- ---------- Module F: Tickets ----------

-- tickets: Queries raised by hotels, Niyojan or the Super Admin.
create table public.tickets (
  id           uuid primary key default gen_random_uuid(), -- Ticket key
  ticket_no    bigint generated always as identity unique, -- Ticket number shown to users
  source       public.ticket_source not null, -- Who raised it
  raised_by    uuid references public.profiles(id) on delete set null, -- User who raised it
  hotel_id     uuid references public.hotels(id) on delete restrict, -- Hotel it is about. Can be empty for a Niyojan ticket
  employee_id  uuid, -- Employee it is about
  device_id    uuid, -- Device it is about
  category     text not null default 'other' check (category in ('hours','ids','billing','payroll','device','login','other')), -- Type of query
  subject      text not null, -- Short title
  description  text not null, -- Full query
  priority     public.ticket_priority not null default 'normal', -- Set by the Super Admin
  status       public.ticket_status not null default 'open', -- Current state
  assigned_to  uuid references public.profiles(id) on delete set null, -- Super Admin user working on it
  resolved_at  timestamptz, -- When it was resolved
  closed_at    timestamptz, -- When it was closed
  created_at   timestamptz not null default now(), -- When the row was created
  updated_at   timestamptz not null default now(), -- When the row was last changed
  foreign key (employee_id, hotel_id) references public.employees(id, hotel_id) on delete restrict,
  foreign key (device_id, hotel_id) references public.devices(id, hotel_id) on delete restrict,
  constraint tickets_hotel_ck check ((source <> 'hotel' or hotel_id is not null) and (hotel_id is not null or (employee_id is null and device_id is null)))
);

-- ticket_forwards: Tickets the Super Admin has sent on to Niyojan. No row means Niyojan cannot see the ticket.
create table public.ticket_forwards (
  id            uuid primary key default gen_random_uuid(), -- Forward key
  ticket_id     uuid not null unique references public.tickets(id) on delete cascade, -- Ticket that was forwarded
  note          text not null, -- What Niyojan reads in place of the hotel's own words
  forwarded_by  uuid references public.profiles(id) on delete set null, -- Super Admin who forwarded it
  forwarded_at  timestamptz not null default now() -- When it was forwarded
);

-- ticket_messages: Replies on a ticket. Visibility decides which side can read each one.
create table public.ticket_messages (
  id           uuid primary key default gen_random_uuid(), -- Message key
  ticket_id    uuid not null references public.tickets(id) on delete cascade, -- Ticket the message is on
  author_id    uuid references public.profiles(id) on delete set null, -- User who wrote it
  author_role  public.user_role not null, -- Side that wrote it. Filled by the system
  visibility   public.message_visibility not null, -- Internal, hotel side or Niyojan side. Filled by the system for hotel and Niyojan
  body         text not null, -- Message text
  created_at   timestamptz not null default now() -- When the row was created
);

-- ---------- Module G: History ----------

-- audit_logs: History of every change in the main tables.
create table public.audit_logs (
  id          bigint generated always as identity primary key, -- Log key
  table_name  text not null, -- Table that changed
  record_id   uuid not null, -- Row that changed
  hotel_id    uuid, -- Hotel of the row. No foreign key, so history stays if a row is removed
  action      text not null check (action in ('INSERT','UPDATE','DELETE')), -- What was done
  old_data    jsonb, -- Row before the change
  new_data    jsonb, -- Row after the change
  changed_by  uuid, -- User who made the change. Empty for system changes
  changed_at  timestamptz not null default now() -- When it was changed
);

-- =====================================================================
-- 3. INDEXES (primary keys and unique columns are already indexed)
-- =====================================================================
create index profiles_hotel_idx            on public.profiles(hotel_id);
create index assignments_employee_idx      on public.device_assignments(employee_id);
create index hourly_rates_employee_idx     on public.hourly_rates(employee_id);
create index sync_errors_run_idx           on public.api_sync_errors(sync_run_id);
create index recordings_hotel_date_idx     on public.recordings(hotel_id, work_date);
create index recordings_employee_date_idx  on public.recordings(employee_id, work_date);
create index recordings_device_idx         on public.recordings(device_id);
create index recordings_date_idx           on public.recordings(work_date);
create index daily_charges_hotel_idx      on public.daily_charges(hotel_id, work_date);
create index referrals_referred_idx        on public.referrals(referred_hotel_id);
create index referrals_referrer_idx        on public.referrals(referrer_hotel_id);
create index invoices_hotel_idx            on public.invoices(hotel_id);
create index invoice_items_invoice_idx     on public.invoice_items(invoice_id);
create index payroll_items_employee_idx    on public.payroll_items(employee_id);
create index tickets_hotel_idx             on public.tickets(hotel_id);
create index tickets_status_idx            on public.tickets(status);
create index ticket_messages_ticket_idx    on public.ticket_messages(ticket_id, created_at);
create index audit_logs_record_idx         on public.audit_logs(table_name, record_id);
create index audit_logs_hotel_idx          on public.audit_logs(hotel_id, changed_at desc);

-- =====================================================================
-- 4. ACCESS HELPERS
-- =====================================================================

-- Role of the logged-in user. Null if blocked or expired, so access stops at once.
create function private.my_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  left join public.hotels h on h.id = p.hotel_id
  where p.id = (select auth.uid()) and p.is_active
    and (p.access_expires_at is null or p.access_expires_at > now())
    and (p.hotel_id is null or h.status = 'active')
$$;

create function private.my_hotel() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.hotel_id from public.profiles p
  where p.id = (select auth.uid()) and private.my_role() = 'hotel_admin'
$$;

create function private.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = 'super_admin', false)
$$;

create function private.is_service() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'role' = 'service_role', false)
$$;

create function private.require_super() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not (private.is_super() or private.is_service()) then
    raise exception 'Only the Super Admin can do this' using errcode = '42501';
  end if;
end $$;

create function private.require_niyojan() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(private.my_role() not in ('niyojan','super_admin'), true) then
    raise exception 'Only Niyojan can do this' using errcode = '42501';
  end if;
end $$;

-- =====================================================================
-- 5. TRIGGER FUNCTIONS
-- =====================================================================

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- Builds EMP-0001-001 and stops hotels approving their own staff.
create function private.employee_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_no bigint;
begin
  if tg_op = 'INSERT' then
    update public.hotels set last_employee_no = last_employee_no + 1
      where id = new.hotel_id returning hotel_no, last_employee_no into v_no, new.employee_no;
    new.employee_code := 'EMP-' || lpad(v_no::text, greatest(4, length(v_no::text)), '0')
      || '-' || lpad(new.employee_no::text, greatest(3, length(new.employee_no::text)), '0');
    if private.my_role() = 'hotel_admin' then
      new.status := 'pending'; new.generated_email := null;
    end if;
  else
    if new.employee_code <> old.employee_code or new.hotel_id <> old.hotel_id or new.employee_no <> old.employee_no then
      raise exception 'Employee ID and hotel cannot be changed';
    end if;
    if private.my_role() = 'hotel_admin' and
       ((new.status = 'active' and old.status <> 'active') or new.generated_email is distinct from old.generated_email) then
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
  elsif new.device_code <> old.device_code or new.hotel_id <> old.hotel_id or new.device_no <> old.device_no then
    raise exception 'Device ID and hotel cannot be changed';
  end if;
  return new;
end $$;

-- Blocks any change to recordings of a locked month.
create function private.recording_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.recordings;
begin
  if tg_op <> 'INSERT' then
    if exists (select 1 from public.billing_periods where hotel_id = old.hotel_id
               and period_month = date_trunc('month', old.work_date)::date and status = 'locked') then
      raise exception 'This month is locked';
    end if;
    if tg_op = 'DELETE' then return old; end if;
  end if;
  insert into public.billing_periods(hotel_id, period_month)
    values (new.hotel_id, date_trunc('month', new.work_date)::date) on conflict do nothing;
  -- FOR SHARE makes a write wait if the month is being locked at the same moment
  perform 1 from public.billing_periods where hotel_id = new.hotel_id
    and period_month = date_trunc('month', new.work_date)::date for share;
  if exists (select 1 from public.billing_periods where hotel_id = new.hotel_id
             and period_month = date_trunc('month', new.work_date)::date and status = 'locked') then
    raise exception 'This month is locked';
  end if;
  if tg_op = 'INSERT' then
    if exists (select 1 from public.employees where id = new.employee_id and status = 'pending') then
      raise exception 'The employee is not approved yet';
    end if;
    if new.source = 'manual' then new.created_by := coalesce((select auth.uid()), new.created_by); end if;
  end if;
  return new;
end $$;

-- Lines can change only while the bill is a draft. Totals are kept in step.
create function private.invoice_items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- No parent row means the draft itself is being deleted
  if exists (select 1 from public.invoices
             where id in (case when tg_op <> 'DELETE' then new.invoice_id end, case when tg_op <> 'INSERT' then old.invoice_id end)
               and status <> 'draft') then
    raise exception 'Only a draft bill can be changed';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create function private.invoice_items_total() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.invoices i set
    hourly_amount     = coalesce((select sum(amount) from public.invoice_items x where x.invoice_id = i.id and item_type = 'hourly'), 0),
    referral_amount   = coalesce((select sum(amount) from public.invoice_items x where x.invoice_id = i.id and item_type = 'referral'), 0),
    adjustment_amount = coalesce((select sum(amount) from public.invoice_items x where x.invoice_id = i.id and item_type = 'adjustment'), 0)
  where i.id in (case when tg_op <> 'DELETE' then new.invoice_id end, case when tg_op <> 'INSERT' then old.invoice_id end);
  return null;
end $$;

create function private.payroll_items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.payroll_runs where id = (case when tg_op = 'DELETE' then old.payroll_run_id else new.payroll_run_id end) and status = 'paid') then
    raise exception 'This payroll is already paid';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create function private.ticket_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'resolved' then new.resolved_at := now(); new.closed_at := null;
    elsif new.status = 'closed' then new.closed_at := now();
    else new.resolved_at := null; new.closed_at := null; end if;
  end if;
  return new;
end $$;

-- Fills in the author and side. A hotel or Niyojan reply reopens a waiting or resolved ticket.
create function private.ticket_message_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role public.user_role := private.my_role();
begin
  if v_role is null then return new; end if;
  new.author_id := (select auth.uid()); new.author_role := v_role;
  if v_role = 'hotel_admin' then new.visibility := 'hotel';
  elsif v_role = 'niyojan' then new.visibility := 'niyojan'; end if;
  if exists (select 1 from public.tickets where id = new.ticket_id and status = 'closed') then
    raise exception 'This ticket is closed';
  end if;
  if v_role <> 'super_admin' then
    update public.tickets set status = 'in_progress' where id = new.ticket_id and status in ('waiting','resolved');
  end if;
  return new;
end $$;

create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; r jsonb;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and (o - 'updated_at') = (n - 'updated_at') then return null; end if;
  r := coalesce(n, o);
  insert into public.audit_logs(table_name, record_id, hotel_id, action, old_data, new_data, changed_by)
  values (tg_table_name, (r ->> 'id')::uuid,
          case when tg_table_name = 'hotels' then (r ->> 'id')::uuid else (r ->> 'hotel_id')::uuid end,
          tg_op, o, n, (select auth.uid()));
  return null;
end $$;

-- ---------- Attach the triggers ----------
do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
           where c.table_schema = 'public' and c.column_name = 'updated_at' loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['hotels','profiles','hotel_owners','employees','devices','device_assignments',
      'hourly_rates','employee_pay_rates','recordings','billing_periods','referrals','invoices','payroll_runs','payroll_items','tickets','ticket_forwards'] loop
    execute format('create trigger write_audit after insert or update or delete on public.%I for each row execute function private.write_audit()', t);
  end loop;
end $$;

create trigger employee_before_write before insert or update on public.employees for each row execute function private.employee_before_write();
create trigger device_before_write before insert or update on public.devices for each row execute function private.device_before_write();
create trigger recording_guard before insert or update or delete on public.recordings for each row execute function private.recording_guard();
create trigger invoice_items_guard before insert or update or delete on public.invoice_items for each row execute function private.invoice_items_guard();
create trigger invoice_items_total after insert or update or delete on public.invoice_items for each row execute function private.invoice_items_total();
create trigger payroll_items_guard before insert or update or delete on public.payroll_items for each row execute function private.payroll_items_guard();
create trigger ticket_before_update before update on public.tickets for each row execute function private.ticket_before_update();
create trigger ticket_message_before_insert before insert on public.ticket_messages for each row execute function private.ticket_message_before_insert();

-- =====================================================================
-- 6. BUSINESS FUNCTIONS (called from the app with supabase.rpc)
-- =====================================================================

-- Charge for an employee on a day: the employee's own charge, or else the hotel charge.
create function private.rate_for(p_hotel uuid, p_employee uuid, p_day date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select hourly_rate from public.hourly_rates where hotel_id = p_hotel and employee_id = p_employee
       and effective_from <= p_day and (effective_to is null or effective_to >= p_day)),
    (select hourly_rate from public.hourly_rates where hotel_id = p_hotel and employee_id is null
       and effective_from <= p_day and (effective_to is null or effective_to >= p_day)))
$$;

-- One row per employee per day. Locked months come from daily_charges. Open months are worked out live.
create function private.charges_for(p_hotel uuid, p_from date, p_to date)
returns table (employee_id uuid, work_date date, total_minutes integer, approved_minutes integer, hourly_rate numeric, amount numeric, is_locked boolean)
language sql stable security definer set search_path = '' as $$
  select d.employee_id, d.work_date, d.total_minutes, d.approved_minutes, d.hourly_rate, d.amount, true
    from public.daily_charges d where d.hotel_id = p_hotel and d.work_date between p_from and p_to
  union all
  select x.employee_id, x.work_date, x.t, x.a, x.rate, case when x.a = 0 then 0 else round(x.a / 60.0 * x.rate, 2) end, false
    from (select r.employee_id, r.work_date, sum(r.total_minutes)::integer as t, coalesce(sum(r.approved_minutes), 0)::integer as a,
                 private.rate_for(p_hotel, r.employee_id, r.work_date) as rate
          from public.recordings r where r.hotel_id = p_hotel and r.work_date between p_from and p_to
            and not exists (select 1 from public.billing_periods b where b.hotel_id = p_hotel
                            and b.period_month = date_trunc('month', r.work_date)::date and b.status = 'locked')
          group by r.employee_id, r.work_date) x
$$;

-- Employees of a hotel with today's hourly charge. For the Super Admin and the hotel.
create function public.employee_charges(p_hotel_id uuid)
returns table (employee_id uuid, employee_code text, full_name text, status public.employee_status, hourly_rate numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query select e.id, e.employee_code, e.full_name, e.status, private.rate_for(e.hotel_id, e.id, current_date)
    from public.employees e where e.hotel_id = p_hotel_id order by e.employee_no;
end $$;

-- Sets a new charge from a date and closes the old one. Leave the employee empty for a hotel-wide charge.
create function public.set_hourly_rate(p_hotel_id uuid, p_rate numeric, p_employee_id uuid default null, p_from date default current_date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_super();
  if exists (select 1 from public.billing_periods where hotel_id = p_hotel_id and status = 'locked'
             and period_month >= date_trunc('month', p_from)::date) then
    raise exception 'The charge cannot start inside a locked month';
  end if;
  delete from public.hourly_rates where hotel_id = p_hotel_id and employee_id is not distinct from p_employee_id and effective_from >= p_from;
  update public.hourly_rates set effective_to = p_from - 1
    where hotel_id = p_hotel_id and employee_id is not distinct from p_employee_id
      and (effective_to is null or effective_to >= p_from);
  insert into public.hourly_rates(hotel_id, employee_id, hourly_rate, effective_from, created_by)
    values (p_hotel_id, p_employee_id, p_rate, p_from, (select auth.uid())) returning id into v_id;
  return v_id;
end $$;

-- Saves rows from the Minute app. Bad rows go to api_sync_errors and do not stop the rest.
-- Row format: {"recording_id","employee_code","device_code","work_date","total_minutes","approved_minutes"}
create function public.ingest_recordings(p_rows jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_run uuid; r jsonb; e public.employees; v_dev uuid; ok integer := 0; bad integer := 0;
begin
  if not private.is_service() then perform private.require_super(); end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'A list of rows is needed'; end if;
  insert into public.api_sync_runs(rows_received) values (jsonb_array_length(p_rows)) returning id into v_run;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if coalesce(r ->> 'recording_id', '') = '' then raise exception 'recording_id is missing'; end if;
      e := null; v_dev := null;
      select * into e from public.employees where employee_code = r ->> 'employee_code';
      if e.id is null then raise exception 'Unknown Employee ID %', coalesce(r ->> 'employee_code', '(empty)'); end if;
      if coalesce(r ->> 'device_code', '') <> '' then
        select id into v_dev from public.devices where device_code = r ->> 'device_code' and hotel_id = e.hotel_id;
        if v_dev is null then raise exception 'Device ID % is not in this hotel', r ->> 'device_code'; end if;
      end if;
      insert into public.recordings as x (hotel_id, employee_id, device_id, external_recording_id, work_date, total_minutes, approved_minutes, source, sync_run_id)
      values (e.hotel_id, e.id, v_dev, r ->> 'recording_id', (r ->> 'work_date')::date, (r ->> 'total_minutes')::integer,
              (r ->> 'approved_minutes')::integer, 'api', v_run)
      on conflict (external_recording_id) do update set hotel_id = excluded.hotel_id, employee_id = excluded.employee_id,
        device_id = excluded.device_id, work_date = excluded.work_date, total_minutes = excluded.total_minutes,
        approved_minutes = excluded.approved_minutes, sync_run_id = excluded.sync_run_id
      where (x.hotel_id, x.employee_id, x.device_id, x.work_date, x.total_minutes, x.approved_minutes) is distinct from
            (excluded.hotel_id, excluded.employee_id, excluded.device_id, excluded.work_date, excluded.total_minutes, excluded.approved_minutes);
      ok := ok + 1;
    exception when others then
      bad := bad + 1;
      insert into public.api_sync_errors(sync_run_id, payload, reason) values (v_run, r, sqlerrm);
    end;
  end loop;
  update public.api_sync_runs set finished_at = now(), rows_saved = ok, rows_failed = bad,
    status = (case when bad = 0 then 'success' when ok = 0 then 'failed' else 'partial' end)::public.sync_status where id = v_run;
  return v_run;
end $$;

-- Locks a month once every recording has been reviewed, and saves the charge of each day.
create function public.lock_billing_period(p_hotel_id uuid, p_month date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', p_month)::date; v_id uuid;
begin
  perform private.require_super();
  if m >= date_trunc('month', current_date)::date then raise exception 'The month has not ended yet'; end if;
  insert into public.billing_periods(hotel_id, period_month) values (p_hotel_id, m) on conflict do nothing;
  select id into v_id from public.billing_periods where hotel_id = p_hotel_id and period_month = m for update;
  if exists (select 1 from public.recordings where hotel_id = p_hotel_id and approved_minutes is null
             and work_date >= m and work_date < m + interval '1 month') then
    raise exception 'Some recordings are still pending approval';
  end if;
  if exists (select 1 from public.billing_periods where id = v_id and status = 'locked') then return v_id; end if;
  if exists (select 1 from private.charges_for(p_hotel_id, m, (m + interval '1 month')::date - 1) c where c.amount is null) then
    raise exception 'An hourly charge is missing for this month';
  end if;
  insert into public.daily_charges(hotel_id, billing_period_id, employee_id, work_date, total_minutes, approved_minutes, hourly_rate, amount)
    select p_hotel_id, v_id, c.employee_id, c.work_date, c.total_minutes, c.approved_minutes, c.hourly_rate, c.amount
    from private.charges_for(p_hotel_id, m, (m + interval '1 month')::date - 1) c;
  update public.billing_periods set status = 'locked', locked_at = now(), locked_by = (select auth.uid()) where id = v_id;
  return v_id;
end $$;

-- Opens a month again. Not allowed after the bill has been issued or payroll has been paid.
create function public.unlock_billing_period(p_period_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  perform 1 from public.billing_periods where id = p_period_id for update;
  if exists (select 1 from public.invoices where billing_period_id = p_period_id and status not in ('draft','cancelled')) then
    raise exception 'Cancel the issued bill first';
  end if;
  if exists (select 1 from public.payroll_runs where billing_period_id = p_period_id and status = 'paid') then
    raise exception 'Payroll for this month is already paid';
  end if;
  delete from public.invoices where billing_period_id = p_period_id and status = 'draft';
  delete from public.payroll_runs where billing_period_id = p_period_id;
  delete from public.daily_charges where billing_period_id = p_period_id;
  update public.billing_periods set status = 'open', locked_at = null, locked_by = null where id = p_period_id;
end $$;

-- Makes or refreshes the draft bill: hourly lines, then referral lines.
create function public.generate_invoice(p_period_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare bp public.billing_periods; v_inv uuid; v_status public.invoice_status; m_end date; f record;
        v_base numeric; v_min bigint; v_amt numeric; v_total numeric;
begin
  perform private.require_super();
  select * into bp from public.billing_periods where id = p_period_id for update;
  if bp.id is null then raise exception 'Month not found'; end if;
  if bp.status <> 'locked' then raise exception 'Lock the month first'; end if;
  m_end := (bp.period_month + interval '1 month')::date;
  select id, status into v_inv, v_status from public.invoices where billing_period_id = p_period_id and status <> 'cancelled';
  if v_inv is null then
    insert into public.invoices(hotel_id, billing_period_id, currency)
      select bp.hotel_id, bp.id, h.currency from public.hotels h where h.id = bp.hotel_id returning id into v_inv;
  elsif v_status <> 'draft' then raise exception 'The bill is already issued';
  else delete from public.invoice_items where invoice_id = v_inv
         and (item_type <> 'adjustment' or description = 'Referral credit limited to the bill amount');
  end if;

  insert into public.invoice_items(invoice_id, item_type, employee_id, description, minutes, hourly_rate, amount)
    select v_inv, 'hourly', c.employee_id, 'Approved hours, ' || e.employee_code, sum(c.approved_minutes), c.hourly_rate, sum(c.amount)
    from private.charges_for(bp.hotel_id, bp.period_month, m_end - 1) c join public.employees e on e.id = c.employee_id
    where c.approved_minutes > 0 group by c.employee_id, e.employee_code, c.hourly_rate;

  for f in select rf.*, h.hotel_code, h.currency from public.referrals rf join public.hotels h on h.id = rf.referred_hotel_id
           where rf.is_active and rf.starts_on < m_end and (rf.ends_on is null or rf.ends_on >= bp.period_month)
             and bp.hotel_id = case rf.applies_to when 'referred_hotel' then rf.referred_hotel_id else rf.referrer_hotel_id end loop
    if f.method = 'fixed_monthly' then v_amt := f.value;
    else
      if f.referred_hotel_id <> bp.hotel_id then
        if f.currency <> (select currency from public.hotels where id = bp.hotel_id) then
          raise exception 'Referral hotels use different currencies. Use a fixed amount';
        end if;
        if exists (select 1 from public.billing_periods where hotel_id = f.referred_hotel_id and period_month = bp.period_month and status = 'open') then
          raise exception 'Lock this month for % first', f.hotel_code;
        end if;
      end if;
      select coalesce(sum(c.approved_minutes), 0), coalesce(sum(c.amount), 0) into v_min, v_base
        from private.charges_for(f.referred_hotel_id, bp.period_month, m_end - 1) c;
      v_amt := case f.method when 'percent_of_bill' then v_base * f.value / 100 else v_min / 60.0 * f.value end;
    end if;
    insert into public.invoice_items(invoice_id, item_type, referral_id, description, amount)
      values (v_inv, 'referral', f.id, 'Referral ' || f.effect || ', ' || f.hotel_code, round(case f.effect when 'credit' then -v_amt else v_amt end, 2));
  end loop;

  select total_amount into v_total from public.invoices where id = v_inv;
  if v_total < 0 then
    insert into public.invoice_items(invoice_id, item_type, description, amount)
      values (v_inv, 'adjustment', 'Referral credit limited to the bill amount', -v_total);
  end if;
  return v_inv;
end $$;

-- Shows the final charges to the hotel. After this the lines cannot change.
create function public.issue_invoice(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if exists (select 1 from public.invoices where id = p_invoice_id and total_amount < 0) then raise exception 'The bill total is below zero'; end if;
  update public.invoices set status = 'issued', issued_at = now()
    where id = p_invoice_id and status = 'draft';
  if not found then raise exception 'Only a draft bill can be issued'; end if;
end $$;

create function public.cancel_invoice(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  perform 1 from public.invoices where id = p_invoice_id for update;
  update public.invoices set status = 'cancelled' where id = p_invoice_id;
end $$;

-- Monthly cost of a hotel, for the hotel and the Super Admin.
-- Before the bill is issued it is an estimate from approved hours. After that it is the final amount. Daily totals are always included.
create function public.monthly_costing(p_hotel_id uuid, p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a date := date_trunc('month', p_month)::date; b date := (date_trunc('month', p_month) + interval '1 month')::date;
        inv public.invoices; v_lines jsonb; v_days jsonb; v_sum numeric; v_missing boolean;
begin
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.work_date), '[]') into v_days
    from (select c.work_date, round(sum(c.total_minutes) / 60.0, 2) as total_hours, round(sum(c.approved_minutes) / 60.0, 2) as approved_hours, sum(c.amount) as amount
          from private.charges_for(p_hotel_id, a, b - 1) c group by c.work_date) x;
  select i.* into inv from public.invoices i join public.billing_periods bp on bp.id = i.billing_period_id
    where i.hotel_id = p_hotel_id and bp.period_month = a and i.status not in ('draft','cancelled');
  if inv.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('type', it.item_type, 'employee_code', e.employee_code, 'full_name', e.full_name, 'description', it.description,
        'approved_hours', round(it.minutes / 60.0, 2), 'hourly_rate', it.hourly_rate, 'amount', it.amount) order by it.item_type, e.employee_code), '[]')
      into v_lines from public.invoice_items it left join public.employees e on e.id = it.employee_id where it.invoice_id = inv.id;
    return jsonb_build_object('month', a, 'type', 'final', 'currency', inv.currency, 'invoice_id', inv.id, 'invoice_no', inv.invoice_no,
      'hourly_amount', inv.hourly_amount, 'referral_amount', inv.referral_amount, 'adjustment_amount', inv.adjustment_amount,
      'total_amount', inv.total_amount, 'daily', v_days, 'lines', v_lines);
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.employee_code), '[]'), coalesce(sum(x.amount), 0), coalesce(bool_or(x.hourly_rate is null), false)
    into v_lines, v_sum, v_missing
  from (select e.employee_code, e.full_name, round(sum(c.approved_minutes) / 60.0, 2) as approved_hours, c.hourly_rate, sum(c.amount) as amount
        from private.charges_for(p_hotel_id, a, b - 1) c join public.employees e on e.id = c.employee_id
        where c.approved_minutes > 0 group by e.id, c.hourly_rate) x;
  return jsonb_build_object('month', a, 'type', 'estimate', 'currency', (select currency from public.hotels where id = p_hotel_id),
    'hourly_amount', v_sum, 'total_amount', v_sum, 'charge_missing', v_missing, 'daily', v_days, 'lines', v_lines);
end $$;

-- Charge of every employee for every day. For the hotel and the Super Admin.
create function public.daily_charge_report(p_hotel_id uuid, p_from date default date_trunc('month', current_date)::date, p_to date default current_date)
returns table (work_date date, employee_code text, full_name text, total_hours numeric, approved_hours numeric, hourly_rate numeric, amount numeric, currency text, is_final boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query select c.work_date, e.employee_code, e.full_name, round(c.total_minutes / 60.0, 2), round(c.approved_minutes / 60.0, 2),
      c.hourly_rate, c.amount, h.currency::text, c.is_locked
    from private.charges_for(p_hotel_id, p_from, p_to) c join public.employees e on e.id = c.employee_id join public.hotels h on h.id = e.hotel_id
    order by c.work_date desc, e.employee_code;
end $$;

-- ---------- Performance ----------

-- One hotel: this month, last month, last 6 months and each employee. For the hotel and the Super Admin.
create function public.performance_report(p_hotel_id uuid, p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a date := date_trunc('month', p_month)::date; b date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  if not (private.is_super() or coalesce(private.my_hotel() = p_hotel_id, false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object('month', a,
    'trend', (select jsonb_agg(to_jsonb(x) order by x.month) from (select m::date as month, round(coalesce(sum(r.total_minutes), 0) / 60.0, 2) total_hours,
        round(coalesce(sum(r.approved_minutes), 0) / 60.0, 2) approved_hours, coalesce(round(coalesce(sum(r.approved_minutes), 0) * 100.0 / nullif(sum(r.total_minutes), 0), 1), 0) approval_rate,
        count(distinct r.employee_id) employees_recorded
        from generate_series(a - interval '5 months', a, interval '1 month') m
        left join public.recordings r on r.hotel_id = p_hotel_id and r.work_date >= m::date and r.work_date < (m + interval '1 month')::date group by m) x),
    'employees', (select coalesce(jsonb_agg(to_jsonb(x) order by x.approved_hours desc, x.employee_code), '[]') from (select e.employee_code, e.full_name, count(distinct r.work_date) days_recorded,
        round(sum(r.total_minutes) / 60.0, 2) total_hours, round(coalesce(sum(r.approved_minutes), 0) / 60.0, 2) approved_hours,
        round(coalesce(sum(r.approved_minutes), 0) * 100.0 / sum(r.total_minutes), 1) approval_rate
        from public.recordings r join public.employees e on e.id = r.employee_id where r.hotel_id = p_hotel_id and r.work_date >= a and r.work_date < b group by e.id) x));
end $$;

-- All hotels side by side for one month. Super Admin only.
create function public.performance_by_hotel(p_month date default current_date)
returns table (hotel_id uuid, hotel_code text, hotel_name text, employees_recorded bigint, total_hours numeric, approved_hours numeric, approval_rate numeric,
  last_month_approved_hours numeric, monthly_cost numeric, currency text, cost_type text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare a date := date_trunc('month', p_month)::date; b date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  if not private.is_super() then raise exception 'Only the Super Admin can do this' using errcode = '42501'; end if;
  return query select h.id, h.hotel_code, h.name, count(distinct r.employee_id) filter (where r.work_date >= a),
      round(coalesce(sum(r.total_minutes) filter (where r.work_date >= a), 0) / 60.0, 2), round(coalesce(sum(r.approved_minutes) filter (where r.work_date >= a), 0) / 60.0, 2),
      coalesce(round(coalesce(sum(r.approved_minutes) filter (where r.work_date >= a), 0) * 100.0 / nullif(sum(r.total_minutes) filter (where r.work_date >= a), 0), 1), 0),
      round(coalesce(sum(r.approved_minutes) filter (where r.work_date < a), 0) / 60.0, 2),
      (c.j ->> 'total_amount')::numeric, c.j ->> 'currency', c.j ->> 'type'
    from public.hotels h
    left join public.recordings r on r.hotel_id = h.id and r.work_date >= (a - interval '1 month')::date and r.work_date < b
    cross join lateral (select public.monthly_costing(h.id, a) as j) c
    where h.status <> 'closed' or r.id is not null
    group by h.id, c.j order by 6 desc, 2;
end $$;

-- Makes the payroll of a locked month from approved hours and pay rates.
create function public.generate_payroll(p_period_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare bp public.billing_periods; v_run uuid; v_status public.payroll_status; v_missing text;
begin
  select * into bp from public.billing_periods where id = p_period_id for update;
  if not (private.is_super() or coalesce(private.my_hotel() = bp.hotel_id, false)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if bp.status <> 'locked' then raise exception 'The month is not locked yet'; end if;
  select id, status into v_run, v_status from public.payroll_runs where billing_period_id = p_period_id;
  if v_status = 'paid' then raise exception 'This payroll is already paid'; end if;
  if v_run is null then
    insert into public.payroll_runs(hotel_id, billing_period_id) values (bp.hotel_id, bp.id) returning id into v_run;
  end if;
  create temp table if not exists pg_temp.pay_calc(employee_id uuid, minutes integer, gross numeric) on commit drop;
  delete from pg_temp.pay_calc where true;
  select string_agg(distinct e.employee_code, ', ') into v_missing
    from public.recordings r join public.employees e on e.id = r.employee_id
    left join public.employee_pay_rates pr on pr.employee_id = r.employee_id and pr.effective_from <= r.work_date and (pr.effective_to is null or pr.effective_to >= r.work_date)
    where r.hotel_id = bp.hotel_id and r.approved_minutes > 0 and r.work_date >= bp.period_month and r.work_date < bp.period_month + interval '1 month' and pr.id is null;
  if v_missing is not null then raise exception 'Pay rate is missing for %', v_missing; end if;
  insert into pg_temp.pay_calc select r.employee_id, sum(r.approved_minutes), round(sum(r.approved_minutes / 60.0 * pr.pay_rate), 2)
    from public.recordings r
    join public.employee_pay_rates pr on pr.employee_id = r.employee_id and pr.effective_from <= r.work_date and (pr.effective_to is null or pr.effective_to >= r.work_date)
    where r.hotel_id = bp.hotel_id and r.approved_minutes > 0 and r.work_date >= bp.period_month and r.work_date < bp.period_month + interval '1 month'
    group by r.employee_id;
  delete from public.payroll_items i where i.payroll_run_id = v_run and not exists (select 1 from pg_temp.pay_calc c where c.employee_id = i.employee_id);
  insert into public.payroll_items(payroll_run_id, hotel_id, employee_id, minutes, gross_amount)
    select v_run, bp.hotel_id, c.employee_id, c.minutes, c.gross from pg_temp.pay_calc c
    on conflict (payroll_run_id, employee_id) do update set minutes = excluded.minutes, gross_amount = excluded.gross_amount;
  return v_run;
end $$;

create function public.mark_payroll_paid(p_run_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_super() or exists (select 1 from public.payroll_runs where id = p_run_id and hotel_id = private.my_hotel())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.payroll_runs set status = 'paid', paid_at = now() where id = p_run_id and status = 'draft';
end $$;

-- Sends a ticket to Niyojan with a note that has no hotel details. Calling it again changes the note.
create function public.forward_ticket(p_ticket_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if (select source from public.tickets where id = p_ticket_id) = 'niyojan' then raise exception 'Niyojan raised this ticket'; end if;
  insert into public.ticket_forwards(ticket_id, note, forwarded_by) values (p_ticket_id, p_note, (select auth.uid()))
    on conflict (ticket_id) do update set note = excluded.note;
  update public.tickets set status = 'in_progress' where id = p_ticket_id and status = 'open';
end $$;

-- ---------- Niyojan functions: IDs and hours only, never names ----------

create function public.niyojan_recordings(p_from date, p_to date, p_hotel_code text default null, p_employee_code text default null, p_device_code text default null)
returns table (hotel_code text, employee_code text, device_code text, work_date date, total_hours numeric, approved_hours numeric, approval_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_niyojan();
  return query select h.hotel_code, e.employee_code, d.device_code, r.work_date, r.total_hours, r.approved_hours, r.approval_status
    from public.recordings r join public.hotels h on h.id = r.hotel_id join public.employees e on e.id = r.employee_id
    left join public.devices d on d.id = r.device_id
    where r.work_date between p_from and p_to and (p_hotel_code is null or h.hotel_code = p_hotel_code)
      and (p_employee_code is null or e.employee_code = p_employee_code) and (p_device_code is null or d.device_code = p_device_code)
    order by r.work_date desc, h.hotel_code, e.employee_code;
end $$;

create function public.niyojan_ids()
returns table (hotel_code text, employee_code text, current_device_code text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_niyojan();
  return query select h.hotel_code, e.employee_code, (select string_agg(d.device_code, ', ' order by d.device_code) from public.device_assignments a
      join public.devices d on d.id = a.device_id where a.employee_id = e.id and a.starts_on <= current_date and (a.ends_on is null or a.ends_on >= current_date))
    from public.employees e join public.hotels h on h.id = e.hotel_id where e.status <> 'pending' order by e.employee_code;
end $$;

create function public.niyojan_tickets()
returns table (ticket_id uuid, ticket_no bigint, raised_by_us boolean, hotel_code text, employee_code text, device_code text, category text, subject text, details text, status public.ticket_status, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_niyojan();
  return query select t.id, t.ticket_no, t.source = 'niyojan', h.hotel_code, e.employee_code, d.device_code, t.category,
      case when t.source = 'niyojan' then t.subject else 'Forwarded ticket ' || t.ticket_no end,
      case when t.source = 'niyojan' then t.description else f.note end, t.status, coalesce(f.forwarded_at, t.created_at)
    from public.tickets t left join public.ticket_forwards f on f.ticket_id = t.id
    left join public.hotels h on h.id = t.hotel_id left join public.employees e on e.id = t.employee_id left join public.devices d on d.id = t.device_id
    where t.source = 'niyojan' or f.id is not null order by 11 desc;
end $$;

create function public.niyojan_raise_ticket(p_subject text, p_description text, p_category text default 'other', p_hotel_code text default null, p_employee_code text default null, p_device_code text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_h uuid; v_e uuid; v_d uuid; v_no bigint;
begin
  if private.my_role() is distinct from 'niyojan' then raise exception 'Only Niyojan can do this' using errcode = '42501'; end if;
  if p_employee_code is not null then
    select id, hotel_id into v_e, v_h from public.employees where employee_code = p_employee_code;
    if v_e is null then raise exception 'Unknown Employee ID'; end if;
  end if;
  if p_device_code is not null then
    select id, coalesce(v_h, hotel_id) into v_d, v_h from public.devices where device_code = p_device_code and (v_h is null or hotel_id = v_h);
    if v_d is null then raise exception 'Unknown Device ID'; end if;
  end if;
  if p_hotel_code is not null then
    select id into v_h from public.hotels where hotel_code = p_hotel_code and (v_h is null or id = v_h);
    if v_h is null then raise exception 'Unknown Hotel ID'; end if;
  end if;
  insert into public.tickets(source, raised_by, hotel_id, employee_id, device_id, category, subject, description)
    values ('niyojan', (select auth.uid()), v_h, v_e, v_d, p_category, p_subject, p_description) returning ticket_no into v_no;
  return v_no;
end $$;

-- ---------- Dashboards: each returns one JSON object for a month ----------

create function public.dashboard_super_admin(p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a date := date_trunc('month', p_month)::date; b date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  if not private.is_super() then raise exception 'Only the Super Admin can do this' using errcode = '42501'; end if;
  return jsonb_build_object(
    'active_hotels', (select count(*) from public.hotels where status = 'active'),
    'active_employees', (select count(*) from public.employees where status = 'active'),
    'employees_to_approve', (select count(*) from public.employees where status = 'pending'),
    'total_hours', (select coalesce(round(sum(total_minutes) / 60.0, 2), 0) from public.recordings where work_date >= a and work_date < b),
    'approved_hours', (select coalesce(round(sum(approved_minutes) / 60.0, 2), 0) from public.recordings where work_date >= a and work_date < b),
    'recordings_pending', (select count(*) from public.recordings where work_date >= a and work_date < b and approved_minutes is null),
    'charges_today', (select coalesce(jsonb_object_agg(currency, amt), '{}') from (select h.currency, sum(c.amount) amt from public.hotels h
        cross join lateral private.charges_for(h.id, current_date, current_date) c group by h.currency) x),
    'open_tickets', (select count(*) from public.tickets where status not in ('resolved','closed')),
    'sync_errors', (select count(*) from public.api_sync_errors where not is_resolved),
    'hotels', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.performance_by_hotel(a) x));
end $$;

create function public.dashboard_hotel(p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h uuid := private.my_hotel(); a date := date_trunc('month', p_month)::date; b date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  if h is null then raise exception 'Only a hotel can do this' using errcode = '42501'; end if;
  return jsonb_build_object(
    'active_employees', (select count(*) from public.employees where hotel_id = h and status = 'active'),
    'total_hours', (select coalesce(round(sum(total_minutes) / 60.0, 2), 0) from public.recordings where hotel_id = h and work_date >= a and work_date < b),
    'approved_hours', (select coalesce(round(sum(approved_minutes) / 60.0, 2), 0) from public.recordings where hotel_id = h and work_date >= a and work_date < b),
    'monthly_costing', public.monthly_costing(h, a) - 'lines',
    'charges_today', (select coalesce(sum(amount), 0) from private.charges_for(h, current_date, current_date)),
    'open_tickets', (select count(*) from public.tickets where hotel_id = h and source = 'hotel' and status not in ('resolved','closed')),
    'employees', (select coalesce(jsonb_agg(to_jsonb(x) order by x.employee_code), '[]') from (select e.employee_code, e.full_name, round(sum(r.total_minutes) / 60.0, 2) total_hours,
        coalesce(round(sum(r.approved_minutes) / 60.0, 2), 0) approved_hours from public.recordings r join public.employees e on e.id = r.employee_id
        where r.hotel_id = h and r.work_date >= a and r.work_date < b group by e.id) x));
end $$;

create function public.dashboard_niyojan(p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a date := date_trunc('month', p_month)::date; b date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  perform private.require_niyojan();
  return jsonb_build_object(
    'total_hours', (select coalesce(round(sum(total_minutes) / 60.0, 2), 0) from public.recordings where work_date >= a and work_date < b),
    'approved_hours', (select coalesce(round(sum(approved_minutes) / 60.0, 2), 0) from public.recordings where work_date >= a and work_date < b),
    'open_tickets', (select count(*) from public.niyojan_tickets() t where t.status not in ('resolved','closed')),
    'hotels', (select coalesce(jsonb_agg(to_jsonb(x) order by x.hotel_code), '[]') from (select h.hotel_code, round(sum(r.total_minutes) / 60.0, 2) total_hours,
        coalesce(round(sum(r.approved_minutes) / 60.0, 2), 0) approved_hours from public.recordings r join public.hotels h on h.id = r.hotel_id
        where r.work_date >= a and r.work_date < b group by h.id) x));
end $$;

-- =====================================================================
-- 7. ROW LEVEL SECURITY
-- =====================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- Super Admin: full access to the working tables
  foreach t in array array['hotels','profiles','hotel_owners','employees','devices','device_assignments','hourly_rates',
      'employee_pay_rates','api_sync_errors','recordings','referrals','tickets','ticket_messages'] loop
    execute format('create policy super_admin_all on public.%I for all to authenticated using ((select private.is_super())) with check ((select private.is_super()))', t);
  end loop;
  -- Super Admin: read only here. These are changed by functions, so the rules cannot be skipped.
  foreach t in array array['api_sync_runs','billing_periods','daily_charges','invoices','payroll_runs','payroll_items','ticket_forwards','audit_logs'] loop
    execute format('create policy super_admin_read on public.%I for select to authenticated using ((select private.is_super()))', t);
  end loop;
  -- Hotel admin: read own hotel
  foreach t in array array['hotel_owners','employees','devices','device_assignments','hourly_rates','employee_pay_rates',
      'recordings','billing_periods','daily_charges','payroll_runs','payroll_items'] loop
    execute format('create policy hotel_read_own on public.%I for select to authenticated using (hotel_id = (select private.my_hotel()))', t);
  end loop;
end $$;

create policy hotel_read_own on public.hotels for select to authenticated using (id = (select private.my_hotel()));
create policy read_own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy hotel_add_employee on public.employees for insert to authenticated with check (hotel_id = (select private.my_hotel()));
create policy hotel_edit_employee on public.employees for update to authenticated using (hotel_id = (select private.my_hotel())) with check (hotel_id = (select private.my_hotel()));
create policy hotel_add_pay on public.employee_pay_rates for insert to authenticated with check (hotel_id = (select private.my_hotel()));
create policy hotel_edit_pay on public.employee_pay_rates for update to authenticated using (hotel_id = (select private.my_hotel())) with check (hotel_id = (select private.my_hotel()));
create policy hotel_delete_pay on public.employee_pay_rates for delete to authenticated using (hotel_id = (select private.my_hotel()));
create policy hotel_edit_payroll on public.payroll_items for update to authenticated using (hotel_id = (select private.my_hotel())) with check (hotel_id = (select private.my_hotel()));
create policy hotel_read_own on public.invoices for select to authenticated using (hotel_id = (select private.my_hotel()) and status <> 'draft');
create policy super_admin_read on public.invoice_items for select to authenticated using ((select private.is_super()));
create policy super_admin_adjust on public.invoice_items for insert to authenticated with check ((select private.is_super()) and item_type = 'adjustment');
create policy super_admin_remove_adjust on public.invoice_items for delete to authenticated using ((select private.is_super()) and item_type = 'adjustment');
create policy hotel_read_own on public.invoice_items for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and i.hotel_id = (select private.my_hotel()) and i.status <> 'draft'));

create policy hotel_read_own on public.tickets for select to authenticated using (source = 'hotel' and hotel_id = (select private.my_hotel()));
create policy hotel_raise on public.tickets for insert to authenticated with check (source = 'hotel' and hotel_id = (select private.my_hotel())
  and raised_by = (select auth.uid()) and status = 'open' and priority = 'normal' and assigned_to is null);

create function private.niyojan_can_see(p_ticket uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = 'niyojan', false) and exists (select 1 from public.tickets t left join public.ticket_forwards f on f.ticket_id = t.id
    where t.id = p_ticket and (t.source = 'niyojan' or f.id is not null))
$$;
create function private.hotel_can_see(p_ticket uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tickets where id = p_ticket and source = 'hotel' and hotel_id = private.my_hotel())
$$;
create policy hotel_messages_read on public.ticket_messages for select to authenticated using (visibility = 'hotel' and private.hotel_can_see(ticket_id));
create policy hotel_messages_add on public.ticket_messages for insert to authenticated with check (visibility = 'hotel' and private.hotel_can_see(ticket_id));
create policy niyojan_messages_read on public.ticket_messages for select to authenticated using (visibility = 'niyojan' and private.niyojan_can_see(ticket_id));
create policy niyojan_messages_add on public.ticket_messages for insert to authenticated with check (visibility = 'niyojan' and private.niyojan_can_see(ticket_id));

-- Hotel history leaves out logins, referrals, tickets and draft bills
create policy hotel_history on public.audit_logs for select to authenticated using (hotel_id = (select private.my_hotel())
  and (table_name in ('employees','devices','device_assignments','hourly_rates','employee_pay_rates','billing_periods','payroll_runs','payroll_items')
       or (table_name = 'invoices' and new_data ->> 'status' <> 'draft' and coalesce(old_data ->> 'status', '') <> 'draft')));

-- =====================================================================
-- 8. GRANTS
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema private from public, anon;

grant usage on schema public to authenticated, service_role;
grant usage on schema private to authenticated, service_role;
grant execute on all functions in schema private to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to service_role;

grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.hotels, public.profiles, public.hotel_owners, public.employees,
  public.devices, public.device_assignments, public.hourly_rates, public.employee_pay_rates, public.recordings, public.referrals to authenticated;
grant update on public.api_sync_errors to authenticated;
grant insert, delete on public.invoice_items to authenticated;
grant insert, update on public.tickets to authenticated;
grant insert on public.ticket_messages to authenticated;
grant update (bonus, deduction, remarks) on public.payroll_items to authenticated;

-- =====================================================================
-- 9. DESCRIPTIONS (shown in the Supabase Table Editor)
-- =====================================================================
comment on table public.hotels is 'One row per hotel, created by the Super Admin.';
comment on column public.hotels.id is 'Internal hotel key';
comment on column public.hotels.hotel_no is 'Running number used to build the Hotel ID';
comment on column public.hotels.hotel_code is 'Hotel ID, for example HTL-0001. This is what Niyojan sees';
comment on column public.hotels.name is 'Hotel name. Never shown to Niyojan';
comment on column public.hotels.phone is 'Hotel phone';
comment on column public.hotels.email is 'Hotel contact email';
comment on column public.hotels.address_line is 'Street address';
comment on column public.hotels.city is 'City';
comment on column public.hotels.state is 'State';
comment on column public.hotels.country is 'Country';
comment on column public.hotels.postal_code is 'Postal code';
comment on column public.hotels.onboarded_on is 'Date the hotel joined';
comment on column public.hotels.currency is 'Billing currency for this hotel';
comment on column public.hotels.generated_email is 'Optional Gmail created from the Hotel ID';
comment on column public.hotels.status is 'Current state of the hotel';
comment on column public.hotels.last_employee_no is 'Last employee number used. Kept by the system';
comment on column public.hotels.last_device_no is 'Last device number used. Kept by the system';
comment on column public.hotels.created_by is 'Super Admin who created the hotel';
comment on column public.hotels.created_at is 'When the row was created';
comment on column public.hotels.updated_at is 'When the row was last changed';
comment on table public.profiles is 'Login profile for every user. Extends auth.users from Supabase Auth.';
comment on column public.profiles.id is 'Same key as the Supabase Auth user';
comment on column public.profiles.role is 'Decides which interface and data the user gets';
comment on column public.profiles.hotel_id is 'Hotel of a hotel admin. Empty for other roles';
comment on column public.profiles.full_name is 'Name of the user';
comment on column public.profiles.is_demo is 'True for demo credentials given by the Super Admin';
comment on column public.profiles.access_expires_at is 'Access stops at this time. Empty means no expiry';
comment on column public.profiles.is_active is 'False blocks the user at once';
comment on column public.profiles.created_by is 'Super Admin who gave the login';
comment on column public.profiles.created_at is 'When the row was created';
comment on column public.profiles.updated_at is 'When the row was last changed';
comment on table public.hotel_owners is 'Owner details of a hotel. Kept apart because it is personal data.';
comment on column public.hotel_owners.id is 'Owner key';
comment on column public.hotel_owners.hotel_id is 'Hotel the owner belongs to';
comment on column public.hotel_owners.full_name is 'Owner name';
comment on column public.hotel_owners.phone is 'Owner phone';
comment on column public.hotel_owners.email is 'Owner email';
comment on column public.hotel_owners.is_primary is 'Main owner contact. One per hotel';
comment on column public.hotel_owners.created_at is 'When the row was created';
comment on column public.hotel_owners.updated_at is 'When the row was last changed';
comment on table public.employees is 'Hotel employees whose work is recorded.';
comment on column public.employees.id is 'Internal employee key';
comment on column public.employees.hotel_id is 'Hotel of the employee';
comment on column public.employees.employee_no is 'Running number inside the hotel. Filled by the system';
comment on column public.employees.employee_code is 'Employee ID, for example EMP-0001-001. This is what Niyojan sees';
comment on column public.employees.full_name is 'Employee name. Never shown to Niyojan';
comment on column public.employees.phone is 'Employee phone';
comment on column public.employees.email is 'Employee email';
comment on column public.employees.job_title is 'Job in the hotel';
comment on column public.employees.joined_on is 'Joining date';
comment on column public.employees.left_on is 'Leaving date';
comment on column public.employees.generated_email is 'Optional Gmail created from the Employee ID';
comment on column public.employees.status is 'Pending until the Super Admin approves';
comment on column public.employees.created_at is 'When the row was created';
comment on column public.employees.updated_at is 'When the row was last changed';
comment on table public.devices is 'Recording devices given to a hotel.';
comment on column public.devices.id is 'Internal device key';
comment on column public.devices.hotel_id is 'Hotel holding the device';
comment on column public.devices.device_no is 'Running number inside the hotel. Filled by the system';
comment on column public.devices.device_code is 'Device ID, for example DEV-0001-01. This is what Niyojan sees';
comment on column public.devices.model is 'Device model';
comment on column public.devices.serial_number is 'Maker serial number';
comment on column public.devices.status is 'Current state of the device';
comment on column public.devices.created_at is 'When the row was created';
comment on column public.devices.updated_at is 'When the row was last changed';
comment on table public.device_assignments is 'Which employee used which device, and when.';
comment on column public.device_assignments.id is 'Assignment key';
comment on column public.device_assignments.hotel_id is 'Hotel of both the device and the employee';
comment on column public.device_assignments.device_id is 'Device given';
comment on column public.device_assignments.employee_id is 'Employee using the device';
comment on column public.device_assignments.starts_on is 'First day of use';
comment on column public.device_assignments.ends_on is 'Last day of use. Empty means still in use';
comment on column public.device_assignments.created_at is 'When the row was created';
comment on column public.device_assignments.updated_at is 'When the row was last changed';
comment on table public.hourly_rates is 'Hourly charge billed to the hotel. Set for the whole hotel or for one employee.';
comment on column public.hourly_rates.id is 'Charge key';
comment on column public.hourly_rates.hotel_id is 'Hotel that is charged';
comment on column public.hourly_rates.employee_id is 'Employee the charge is for. Empty means the charge applies to the whole hotel';
comment on column public.hourly_rates.hourly_rate is 'Charge for one approved hour';
comment on column public.hourly_rates.effective_from is 'First day the charge applies';
comment on column public.hourly_rates.effective_to is 'Last day the charge applies. Empty means current';
comment on column public.hourly_rates.created_by is 'Super Admin who set the charge';
comment on column public.hourly_rates.created_at is 'When the row was created';
comment on column public.hourly_rates.updated_at is 'When the row was last changed';
comment on table public.employee_pay_rates is 'Pay per hour the hotel gives its employee. Used for payroll only.';
comment on column public.employee_pay_rates.id is 'Pay rate key';
comment on column public.employee_pay_rates.hotel_id is 'Hotel of the employee';
comment on column public.employee_pay_rates.employee_id is 'Employee who is paid';
comment on column public.employee_pay_rates.pay_rate is 'Pay for one approved hour';
comment on column public.employee_pay_rates.effective_from is 'First day the pay applies';
comment on column public.employee_pay_rates.effective_to is 'Last day the pay applies. Empty means current';
comment on column public.employee_pay_rates.created_at is 'When the row was created';
comment on column public.employee_pay_rates.updated_at is 'When the row was last changed';
comment on table public.api_sync_runs is 'One row for each data fetch from the Minute app.';
comment on column public.api_sync_runs.id is 'Sync key';
comment on column public.api_sync_runs.started_at is 'When the fetch started';
comment on column public.api_sync_runs.finished_at is 'When the fetch ended';
comment on column public.api_sync_runs.status is 'Result of the fetch';
comment on column public.api_sync_runs.rows_received is 'Rows sent by the app';
comment on column public.api_sync_runs.rows_saved is 'Rows added or updated';
comment on column public.api_sync_runs.rows_failed is 'Rows not saved. See api_sync_errors';
comment on table public.api_sync_errors is 'Rows from the Minute app that could not be saved.';
comment on column public.api_sync_errors.id is 'Error key';
comment on column public.api_sync_errors.sync_run_id is 'Fetch the row came from';
comment on column public.api_sync_errors.payload is 'The row as it was received';
comment on column public.api_sync_errors.reason is 'Why it was not saved';
comment on column public.api_sync_errors.is_resolved is 'True once the Super Admin has dealt with it';
comment on column public.api_sync_errors.resolved_by is 'Who dealt with it';
comment on column public.api_sync_errors.created_at is 'When the row was created';
comment on table public.recordings is 'Recorded and approved time. The video itself stays in the Minute app.';
comment on column public.recordings.id is 'Recording key';
comment on column public.recordings.hotel_id is 'Hotel where the work was recorded';
comment on column public.recordings.employee_id is 'Employee who recorded';
comment on column public.recordings.device_id is 'Device used';
comment on column public.recordings.external_recording_id is 'Recording ID in the Minute app. Stops the same recording being saved twice';
comment on column public.recordings.work_date is 'Day of the work';
comment on column public.recordings.total_minutes is 'Time recorded, in minutes';
comment on column public.recordings.approved_minutes is 'Time approved, in minutes. Empty means not reviewed yet';
comment on column public.recordings.total_hours is 'Time recorded in hours, for display';
comment on column public.recordings.approved_hours is 'Time approved in hours, for display';
comment on column public.recordings.approval_status is 'Pending, approved, partial or rejected. Worked out from the minutes';
comment on column public.recordings.source is 'API or manual entry';
comment on column public.recordings.sync_run_id is 'Fetch that brought the row in';
comment on column public.recordings.notes is 'Internal note. Never shown to Niyojan';
comment on column public.recordings.created_by is 'Who typed the row. Empty for API rows';
comment on column public.recordings.created_at is 'When the row was created';
comment on column public.recordings.updated_at is 'When the row was last changed';
comment on table public.billing_periods is 'One calendar month for one hotel. Locking it freezes the hours.';
comment on column public.billing_periods.id is 'Period key';
comment on column public.billing_periods.hotel_id is 'Hotel being billed';
comment on column public.billing_periods.period_month is 'First day of the month';
comment on column public.billing_periods.status is 'Open or locked';
comment on column public.billing_periods.locked_at is 'When it was locked';
comment on column public.billing_periods.locked_by is 'Who locked it';
comment on column public.billing_periods.created_at is 'When the row was created';
comment on column public.billing_periods.updated_at is 'When the row was last changed';
comment on table public.daily_charges is 'Charge of each employee for each day. Saved when the month is locked, so it can never change later.';
comment on column public.daily_charges.id is 'Row key';
comment on column public.daily_charges.hotel_id is 'Hotel that is charged';
comment on column public.daily_charges.billing_period_id is 'Month the day belongs to';
comment on column public.daily_charges.employee_id is 'Employee who worked';
comment on column public.daily_charges.work_date is 'Day of the work';
comment on column public.daily_charges.total_minutes is 'Time recorded on the day';
comment on column public.daily_charges.approved_minutes is 'Time approved on the day';
comment on column public.daily_charges.hourly_rate is 'Charge for one hour on that day';
comment on column public.daily_charges.amount is 'Approved hours multiplied by the hourly charge';
comment on column public.daily_charges.created_at is 'When the row was created';
comment on table public.referrals is 'Referral terms. Every term can be edited by the Super Admin.';
comment on column public.referrals.id is 'Referral key';
comment on column public.referrals.referred_hotel_id is 'Hotel that joined through the referral';
comment on column public.referrals.referrer_hotel_id is 'Hotel that referred, if the referrer is a hotel';
comment on column public.referrals.referrer_name is 'Name of the referrer, if it is not a hotel';
comment on column public.referrals.applies_to is 'Whose bill the amount goes on';
comment on column public.referrals.effect is 'Charge adds to the bill. Credit reduces it';
comment on column public.referrals.method is 'Fixed amount, percentage, or amount per hour';
comment on column public.referrals.value is 'Amount, percentage or rate, as per the method';
comment on column public.referrals.starts_on is 'First day the referral applies';
comment on column public.referrals.ends_on is 'Last day the referral applies. Empty means no end';
comment on column public.referrals.is_active is 'False stops the referral';
comment on column public.referrals.created_at is 'When the row was created';
comment on column public.referrals.updated_at is 'When the row was last changed';
comment on table public.invoices is 'Final monthly charges of a hotel (the bill).';
comment on column public.invoices.id is 'Invoice key';
comment on column public.invoices.invoice_no is 'Running invoice number';
comment on column public.invoices.hotel_id is 'Hotel being billed';
comment on column public.invoices.billing_period_id is 'Month being billed';
comment on column public.invoices.currency is 'Currency, copied from the hotel';
comment on column public.invoices.hourly_amount is 'Sum of the hourly lines. Kept by the system';
comment on column public.invoices.referral_amount is 'Sum of the referral lines. Kept by the system';
comment on column public.invoices.adjustment_amount is 'Sum of the adjustment lines. Kept by the system';
comment on column public.invoices.total_amount is 'Total charges of the month';
comment on column public.invoices.status is 'Current state of the bill';
comment on column public.invoices.issued_at is 'When the hotel could first see the final charges';
comment on column public.invoices.created_at is 'When the row was created';
comment on column public.invoices.updated_at is 'When the row was last changed';
comment on table public.invoice_items is 'Lines of a bill: hourly, referral and adjustment.';
comment on column public.invoice_items.id is 'Line key';
comment on column public.invoice_items.invoice_id is 'Bill the line is on';
comment on column public.invoice_items.item_type is 'Hourly, referral or adjustment';
comment on column public.invoice_items.employee_id is 'Employee, for an hourly line';
comment on column public.invoice_items.referral_id is 'Referral, for a referral line';
comment on column public.invoice_items.description is 'Text shown on the bill';
comment on column public.invoice_items.minutes is 'Approved minutes, for an hourly line';
comment on column public.invoice_items.hourly_rate is 'Charge used. Copied so later changes do not affect old bills';
comment on column public.invoice_items.amount is 'Line amount. Negative for a credit';
comment on column public.invoice_items.created_at is 'When the row was created';
comment on table public.payroll_runs is 'Payroll of one hotel for one month.';
comment on column public.payroll_runs.id is 'Payroll key';
comment on column public.payroll_runs.hotel_id is 'Hotel paying its staff';
comment on column public.payroll_runs.billing_period_id is 'Month being paid';
comment on column public.payroll_runs.status is 'Draft or paid';
comment on column public.payroll_runs.paid_at is 'When it was marked paid';
comment on column public.payroll_runs.created_at is 'When the row was created';
comment on column public.payroll_runs.updated_at is 'When the row was last changed';
comment on table public.payroll_items is 'Pay of one employee in a payroll.';
comment on column public.payroll_items.id is 'Line key';
comment on column public.payroll_items.payroll_run_id is 'Payroll the line is in';
comment on column public.payroll_items.hotel_id is 'Hotel of the payroll and the employee';
comment on column public.payroll_items.employee_id is 'Employee who is paid';
comment on column public.payroll_items.minutes is 'Approved minutes in the month';
comment on column public.payroll_items.gross_amount is 'Approved hours multiplied by the pay rate';
comment on column public.payroll_items.bonus is 'Added by the hotel';
comment on column public.payroll_items.deduction is 'Taken off by the hotel';
comment on column public.payroll_items.net_amount is 'Amount to pay the employee';
comment on column public.payroll_items.remarks is 'Note from the hotel';
comment on column public.payroll_items.created_at is 'When the row was created';
comment on column public.payroll_items.updated_at is 'When the row was last changed';
comment on table public.tickets is 'Queries raised by hotels, Niyojan or the Super Admin.';
comment on column public.tickets.id is 'Ticket key';
comment on column public.tickets.ticket_no is 'Ticket number shown to users';
comment on column public.tickets.source is 'Who raised it';
comment on column public.tickets.raised_by is 'User who raised it';
comment on column public.tickets.hotel_id is 'Hotel it is about. Can be empty for a Niyojan ticket';
comment on column public.tickets.employee_id is 'Employee it is about';
comment on column public.tickets.device_id is 'Device it is about';
comment on column public.tickets.category is 'Type of query';
comment on column public.tickets.subject is 'Short title';
comment on column public.tickets.description is 'Full query';
comment on column public.tickets.priority is 'Set by the Super Admin';
comment on column public.tickets.status is 'Current state';
comment on column public.tickets.assigned_to is 'Super Admin user working on it';
comment on column public.tickets.resolved_at is 'When it was resolved';
comment on column public.tickets.closed_at is 'When it was closed';
comment on column public.tickets.created_at is 'When the row was created';
comment on column public.tickets.updated_at is 'When the row was last changed';
comment on table public.ticket_forwards is 'Tickets the Super Admin has sent on to Niyojan. No row means Niyojan cannot see the ticket.';
comment on column public.ticket_forwards.id is 'Forward key';
comment on column public.ticket_forwards.ticket_id is 'Ticket that was forwarded';
comment on column public.ticket_forwards.note is 'What Niyojan reads in place of the hotel''s own words';
comment on column public.ticket_forwards.forwarded_by is 'Super Admin who forwarded it';
comment on column public.ticket_forwards.forwarded_at is 'When it was forwarded';
comment on table public.ticket_messages is 'Replies on a ticket. Visibility decides which side can read each one.';
comment on column public.ticket_messages.id is 'Message key';
comment on column public.ticket_messages.ticket_id is 'Ticket the message is on';
comment on column public.ticket_messages.author_id is 'User who wrote it';
comment on column public.ticket_messages.author_role is 'Side that wrote it. Filled by the system';
comment on column public.ticket_messages.visibility is 'Internal, hotel side or Niyojan side. Filled by the system for hotel and Niyojan';
comment on column public.ticket_messages.body is 'Message text';
comment on column public.ticket_messages.created_at is 'When the row was created';
comment on table public.audit_logs is 'History of every change in the main tables.';
comment on column public.audit_logs.id is 'Log key';
comment on column public.audit_logs.table_name is 'Table that changed';
comment on column public.audit_logs.record_id is 'Row that changed';
comment on column public.audit_logs.hotel_id is 'Hotel of the row. No foreign key, so history stays if a row is removed';
comment on column public.audit_logs.action is 'What was done';
comment on column public.audit_logs.old_data is 'Row before the change';
comment on column public.audit_logs.new_data is 'Row after the change';
comment on column public.audit_logs.changed_by is 'User who made the change. Empty for system changes';
comment on column public.audit_logs.changed_at is 'When it was changed';

commit;
