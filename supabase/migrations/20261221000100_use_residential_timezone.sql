-- gates-admin: visits, amenity bookings and notifications follow the
-- residential's timezone (residentials.timezone, see 20261221000000).
--
-- Before, "which local day is this?" depended on whatever UTC offset the
-- caller's phone sent (create_fastlane_visit._tz_offset_minutes,
-- amenity_bookings.tz_offset_minutes), so two people in the same residential
-- could disagree, and a wrong device clock/zone shifted valid_until or the
-- blackout day. The server now decides, using the residential's own zone
-- (DST-aware, unlike a fixed offset).
--
--   1. residential_utc_offset_minutes(): the zone's offset at an instant.
--   2. amenity_bookings.tz_offset_minutes is derived by a BEFORE trigger, so
--      every function that already reads it (blackout check, billing due
--      date, admin alerts) follows the residential zone with no rewrite. The
--      value the app sends is ignored.
--   3. create_fastlane_visit computes valid_from / valid_until in the
--      residential zone and ignores _tz_offset_minutes (kept so older app
--      versions keep working).
--   4. update_fastlane_visit(): same rule when a pending invitation is edited
--      (the app used to compute the instants on the device).
--   5. notify_new_installment compares the due date with the residential's
--      today instead of the UTC date.
--
-- Incidents have no timezone logic on the server: they store timestamps and
-- each client formats them.

-- ----------------------------------------------------------------------------
-- 1. Offset helper
-- ----------------------------------------------------------------------------

create or replace function public.residential_utc_offset_minutes(_residential_id uuid, _at timestamptz)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (
    extract(epoch from (
      (_at at time zone public.residential_timezone(_residential_id)) - (_at at time zone 'utc')
    )) / 60
  )::integer;
$$;

revoke all on function public.residential_utc_offset_minutes(uuid, timestamptz) from public, anon;
grant execute on function public.residential_utc_offset_minutes(uuid, timestamptz) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Bookings: the server decides the local offset
-- ----------------------------------------------------------------------------

create or replace function public.amenity_booking_set_local_offset()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.tz_offset_minutes := public.residential_utc_offset_minutes(new.residential_id, new.start_time);
  return new;
end;
$$;

-- Named so it sorts before amenity_bookings_reject_blackout (BEFORE triggers
-- fire alphabetically) and the blackout check sees the server's offset.
drop trigger if exists amenity_bookings_a_local_offset on public.amenity_bookings;
create trigger amenity_bookings_a_local_offset
before insert or update of start_time, residential_id on public.amenity_bookings
for each row execute function public.amenity_booking_set_local_offset();

-- Open bookings stored with whatever offset the phone sent.
update public.amenity_bookings b
set tz_offset_minutes = public.residential_utc_offset_minutes(b.residential_id, b.start_time)
where b.end_time >= now()
  and b.tz_offset_minutes is distinct from public.residential_utc_offset_minutes(b.residential_id, b.start_time);

-- ----------------------------------------------------------------------------
-- 3. FastLane visits
-- ----------------------------------------------------------------------------

create or replace function public.create_fastlane_visit(
  _residential_id uuid,
  _unit_id uuid,
  _visit_date date,
  _phone text default null,
  _name text default null,
  _arrival_time time without time zone default null,
  _notes text default null,
  _tz_offset_minutes integer default 0
)
returns public.visitors
language plpgsql
security definer
set search_path = public
as $$
declare
  _code text;
  _visitor public.visitors;
  _is_member boolean;
  _tz text := public.residential_timezone(_residential_id);
  _valid_from timestamptz;
  _valid_until timestamptz;
begin
  if not (is_residential_admin(_residential_id) or is_residential_security(_residential_id)) then
    select exists(
      select 1 from public.unit_members
      where unit_id = _unit_id and user_id = auth.uid()
    ) into _is_member;

    if not _is_member then
      raise exception 'Not authorized to create a visit for this unit';
    end if;
  end if;

  loop
    _code := upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from public.visitors where access_code = _code);
  end loop;

  -- Arrival time narrows access to start then instead of midnight. The
  -- window is the visit date in the RESIDENTIAL's timezone (_tz_offset_minutes
  -- is ignored; it only exists for older app versions).
  _valid_from := (_visit_date + coalesce(_arrival_time, '00:00:00'::time)) at time zone _tz;
  _valid_until := ((_visit_date + 1)::timestamp at time zone _tz) - interval '1 second';

  insert into public.visitors (
    residential_id, unit_id, invited_by, name, phone, visit_type, status,
    access_code, valid_from, valid_until, notes
  )
  values (
    _residential_id, _unit_id, auth.uid(), _name, _phone, 'fastlane', 'pending_registration',
    _code, _valid_from, _valid_until, _notes
  )
  returning * into _visitor;

  return _visitor;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Editing a pending FastLane invitation
-- ----------------------------------------------------------------------------

-- SECURITY INVOKER on purpose: the existing "members update own unit" RLS
-- policy decides who may edit, exactly as the app's direct update did.
create or replace function public.update_fastlane_visit(
  _visit_id uuid,
  _visit_date date,
  _arrival_time time without time zone,
  _name text default null,
  _notes text default null
)
returns public.visitors
language plpgsql
set search_path = public
as $$
declare
  _visitor public.visitors;
  _residential uuid;
  _tz text;
begin
  select v.residential_id into _residential from public.visitors v where v.id = _visit_id;
  if _residential is null then
    raise exception 'Visit not found';
  end if;
  _tz := public.residential_timezone(_residential);

  update public.visitors
  set name = _name,
      notes = _notes,
      valid_from = (_visit_date + coalesce(_arrival_time, '00:00:00'::time)) at time zone _tz,
      valid_until = ((_visit_date + 1)::timestamp at time zone _tz) - interval '1 second'
  where id = _visit_id and status = 'pending_registration'
  returning * into _visitor;

  if not found then
    raise exception 'Visit can no longer be edited';
  end if;
  return _visitor;
end;
$$;

revoke all on function public.update_fastlane_visit(uuid, date, time, text, text) from public, anon;
grant execute on function public.update_fastlane_visit(uuid, date, time, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. New-charge notification: not-yet-due is judged on the local date
-- ----------------------------------------------------------------------------

create or replace function public.notify_new_installment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_charge text;
  v_today date := (now() at time zone public.residential_timezone(new.residential_id))::date;
begin
  if new.booking_id is not null
     or new.status <> 'pending' or new.paid_amount > 0 or new.due_date < v_today then
    return new;
  end if;

  select name into v_charge from public.charges where id = new.charge_id;

  insert into public.user_notifications (user_id, residential_id, type, title, body, data)
  select
    m.user_id,
    new.residential_id,
    'charge',
    'Nuevo cobro',
    format(
      '%s: $%s, vence el %s.',
      coalesce(v_charge, 'Cobro'),
      to_char(new.base_amount, 'FM999,999,990.00'),
      to_char(new.due_date, 'DD/MM/YYYY')
    ),
    jsonb_build_object('type', 'charge', 'unit_id', new.unit_id, 'residential_id', new.residential_id)
  from public.unit_members m
  where m.unit_id = new.unit_id;

  return new;
end;
$$;
