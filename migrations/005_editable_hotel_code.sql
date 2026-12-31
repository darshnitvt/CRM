-- =====================================================================
-- SUPERSEDED BY 006_tvt_id_scheme.sql - DO NOT RUN THIS FILE.
--
-- 006 does everything this migration did (converting hotel_code away from a
-- GENERATED column so it can be edited) and then puts the TVT-SERY-2501
-- scheme in place. Running this one first is harmless but pointless; 006
-- detects either starting state on its own.
--
-- Kept only so the history of the change is readable.
-- =====================================================================

-- =====================================================================
-- TVT-CRM migration 005: make the hotel ID assignable and editable
--
-- Today hotels.hotel_code is a GENERATED ALWAYS ... STORED column:
--   'HTL-' || lpad(hotel_no::text, 4, '0')
-- Postgres refuses every write to such a column, so the ID can never be
-- corrected - not by the Super Admin, not by an import, not by anything.
--
-- This replaces it with an ordinary column that is still filled in
-- automatically on insert, so nothing changes for whoever just saves a hotel,
-- but the value can now be edited afterwards.
--
-- No ID changes. Every existing code is carried across exactly as it was,
-- and the check at the end fails the whole migration if even one differs.
--
-- Run it in the Supabase SQL Editor, as one statement batch.
-- =====================================================================

begin;

-- --------------------------------------------- 1. keep the current codes
-- A temporary table rather than a column, so nothing is left behind if this
-- runs twice.
create temporary table _hotel_code_before on commit drop as
  select id, hotel_code from public.hotels;

-- --------------------------------------- 2. swap generated for ordinary
-- The generated column has to go before an ordinary one of the same name can
-- exist. Nothing is lost: the value is derived, and step 1 holds a copy.
alter table public.hotels drop column hotel_code;
alter table public.hotels add column hotel_code text;

update public.hotels h
   set hotel_code = b.hotel_code
  from _hotel_code_before b
 where b.id = h.id;

alter table public.hotels alter column hotel_code set not null;

-- The shape a code must keep: letters, digits and dashes, 3 to 20 characters.
-- Deliberately looser than 'HTL-0001' so a different house style can be
-- adopted later without another migration, and deliberately not free text, so
-- a code can never hold a person's name or a space.
alter table public.hotels add constraint hotels_hotel_code_shape
  check (hotel_code ~ '^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$');

alter table public.hotels add constraint hotels_hotel_code_key unique (hotel_code);

-- ------------------------------------------- 3. fill it in automatically
-- Same rule as the generated column used, so a hotel saved with no code gets
-- exactly the ID it would have had before. hotel_no is still the identity
-- column, so the sequence keeps counting whatever anyone edits a code to.
create or replace function private.hotel_code_before_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.hotel_code is null or btrim(new.hotel_code) = '' then
    new.hotel_code := 'HTL-' || lpad(new.hotel_no::text,
                                     greatest(4, length(new.hotel_no::text)), '0');
  else
    new.hotel_code := upper(btrim(new.hotel_code));
  end if;
  return new;
end $$;

drop trigger if exists hotels_code_before_insert on public.hotels;
create trigger hotels_code_before_insert
  before insert on public.hotels
  for each row execute function private.hotel_code_before_insert();

-- An edit is upper-cased and trimmed too, so 'htl-0007 ' and 'HTL-0007' can
-- never both exist and defeat the unique index.
create or replace function private.hotel_code_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.hotel_code is distinct from old.hotel_code then
    if new.hotel_code is null or btrim(new.hotel_code) = '' then
      raise exception 'A hotel ID cannot be emptied' using errcode = '23514';
    end if;
    new.hotel_code := upper(btrim(new.hotel_code));
  end if;
  return new;
end $$;

drop trigger if exists hotels_code_before_update on public.hotels;
create trigger hotels_code_before_update
  before update on public.hotels
  for each row execute function private.hotel_code_before_update();

-- ------------------------------------------------- 4. editing it by hand
-- Only the Super Admin, and the audit trigger on hotels records the change as
-- it records every other one, so an ID that moves can always be traced.
create or replace function public.set_hotel_code(p_hotel_id uuid, p_code text)
returns public.hotels language plpgsql security definer set search_path = '' as $$
declare v_row public.hotels; v_code text;
begin
  perform private.require_super();

  v_code := upper(btrim(coalesce(p_code, '')));
  if v_code = '' then
    raise exception 'Enter an ID' using errcode = '23514';
  end if;
  if v_code !~ '^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$' then
    raise exception 'An ID uses letters, numbers and dashes only, 3 to 20 characters'
      using errcode = '23514';
  end if;
  if exists (select 1 from public.hotels
              where hotel_code = v_code and id <> p_hotel_id) then
    raise exception 'Another hotel already uses the ID %', v_code
      using errcode = '23505';
  end if;

  update public.hotels set hotel_code = v_code, updated_at = now()
   where id = p_hotel_id
   returning * into v_row;

  if not found then
    raise exception 'No such hotel' using errcode = 'P0002';
  end if;
  return v_row;
end $$;

revoke all on function public.set_hotel_code(uuid, text) from public;
grant execute on function public.set_hotel_code(uuid, text) to authenticated;

-- ----------------------------------------------------------- 5. the check
-- If a single code moved, this fails and the whole migration rolls back.
do $$
declare v_bad bigint;
begin
  select count(*) into v_bad
    from public.hotels h
    join _hotel_code_before b on b.id = h.id
   where h.hotel_code is distinct from b.hotel_code;
  if v_bad > 0 then
    raise exception 'Migration would change % hotel ID(s). Rolled back.', v_bad;
  end if;
  raise notice 'All hotel IDs carried across unchanged.';
end $$;

commit;

-- PostgREST caches the schema, so tell it about the new function and column.
notify pgrst, 'reload schema';
