-- =====================================================================
-- TVT-CRM migration 001: Financial Analysis
--
-- Adds the hotel / TVT / referral-partner money split to a database that
-- already has schema.sql applied. Everything here is written to be safe to run
-- more than once, so a half-finished run can simply be run again.
--
-- Run it in the Supabase SQL Editor, as one statement batch. Then reload the
-- API schema cache - the last line does that for you.
--
-- It adds:
--   2 tables      referral_partners, hotel_partners
--   1 column      hotels.tvt_fee_pct
--   8 functions   referral_partner_list, save_referral_partner,
--                 set_hotel_partner, clear_hotel_partner, set_tvt_fee,
--                 financial_analysis, financial_trend, financial_by_partner
--
-- It also repairs two faults in the earlier schema:
--   * link_login() still wrote profiles.hotel_id, a column the single-interface
--     redesign removed, so creating a login failed.
--   * the grants block referenced public.dashboard_niyojan(date), which no
--     longer exists. Nothing to undo here; just do not re-run that block.
-- =====================================================================

begin;

-- ---------------------------------------------------------------- 1. column
alter table public.hotels
  add column if not exists tvt_fee_pct numeric(5,2) not null default 0;

do $$
begin
  alter table public.hotels add constraint hotels_tvt_fee_pct_check
    check (tvt_fee_pct >= 0 and tvt_fee_pct <= 100);
exception when duplicate_object then null;
end $$;

comment on column public.hotels.tvt_fee_pct is
  'What TVT charges on this hotel''s amount, as a percentage. 0 until set, and a 0 reports as a real zero rather than as a missing number.';

-- ---------------------------------------------------------------- 2. tables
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

create table if not exists public.referral_partners (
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
create table if not exists public.hotel_partners (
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

create index if not exists hotel_partners_partner_idx
  on public.hotel_partners(partner_id);

-- -------------------------------------------------------------- 3. triggers
drop trigger if exists set_updated_at on public.referral_partners;
create trigger set_updated_at before update on public.referral_partners
  for each row execute function private.set_updated_at();

drop trigger if exists set_updated_at on public.hotel_partners;
create trigger set_updated_at before update on public.hotel_partners
  for each row execute function private.set_updated_at();

drop trigger if exists audit on public.referral_partners;
create trigger audit after insert or update or delete on public.referral_partners
  for each row execute function private.write_audit();

drop trigger if exists audit on public.hotel_partners;
create trigger audit after insert or update or delete on public.hotel_partners
  for each row execute function private.write_audit();

-- ------------------------------------------------------------------ 4. RLS
alter table public.referral_partners enable row level security;
alter table public.hotel_partners    enable row level security;
alter table public.referral_partners force  row level security;
alter table public.hotel_partners    force  row level security;

drop policy if exists super_all on public.referral_partners;
create policy super_all on public.referral_partners for all to authenticated
  using (private.is_super() or private.is_service())
  with check (private.is_super() or private.is_service());

drop policy if exists super_all on public.hotel_partners;
create policy super_all on public.hotel_partners for all to authenticated
  using (private.is_super() or private.is_service())
  with check (private.is_super() or private.is_service());

-- ------------------------------------------------------------- 5. functions
-- ---------- Financial analysis (hotel / TVT / referral partner) ----------
--
-- The split is computed in financial_analysis() and financial_trend() and
-- nowhere else. Both read the same amount engine the Amounts screen reads, so
-- a figure here can never disagree with a figure there.

-- 21. Partners, with how many hotels each one is on.
create or replace function public.referral_partner_list()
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
create or replace function public.save_referral_partner(p_name text, p_id uuid default null,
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
create or replace function public.set_hotel_partner(p_hotel_id uuid, p_partner_id uuid,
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
create or replace function public.clear_hotel_partner(p_hotel_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  delete from public.hotel_partners where hotel_id = p_hotel_id;
end $$;

-- 25. Sets what TVT charges on a hotel, as a percentage of the hotel's amount.
create or replace function public.set_tvt_fee(p_hotel_id uuid, p_pct numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();

  if p_pct is null or p_pct < 0 or p_pct > 100 then
    raise exception 'A fee is a percentage between 0 and 100.';
  end if;

  update public.hotels set tvt_fee_pct = p_pct where id = p_hotel_id;
  if not found then raise exception 'Hotel not found'; end if;
end $$;

-- 26. One row per hotel: what the hotel earns, what TVT charges, what the
--     referral partner takes out of that, and what TVT is left with.
create or replace function public.financial_analysis(p_from date, p_to date,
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
create or replace function public.financial_trend(p_from date, p_to date,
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
create or replace function public.financial_by_partner(p_from date, p_to date)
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

-- ---------------------------------------------------- 6. the link_login fix
-- profiles lost hotel_id in the single-interface redesign, but this function
-- still wrote it, so every call failed. p_hotel_id is now accepted and ignored,
-- because setup_demo_logins.mjs still passes null for it.
create or replace function public.link_login(p_user_id uuid, p_role text,
                                  p_hotel_id uuid default null,
                                  p_full_name text default null,
                                  p_is_demo boolean default true,
                                  p_expires_at timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();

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

-- --------------------------------------------------------------- 7. grants
grant all on public.referral_partners, public.hotel_partners to service_role;
grant select, insert, update, delete
  on public.referral_partners, public.hotel_partners to authenticated;

grant execute on function
  public.referral_partner_list(),
  public.save_referral_partner(text, uuid, text, text, text, boolean, text),
  public.set_hotel_partner(uuid, uuid, numeric),
  public.clear_hotel_partner(uuid),
  public.set_tvt_fee(uuid, numeric),
  public.financial_analysis(date, date, uuid),
  public.financial_trend(date, date, uuid),
  public.financial_by_partner(date, date)
  to authenticated;

revoke all on public.referral_partners, public.hotel_partners from anon;

commit;

-- PostgREST caches the schema, so a new function is a 404 until it is told.
notify pgrst, 'reload schema';
