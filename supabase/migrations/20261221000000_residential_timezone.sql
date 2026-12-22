-- gates-admin: the residential's timezone.
--
-- Supabase's database runs in UTC, so `current_date` flips to tomorrow at
-- 18:00 in UTC-6. Overdue installments showed an extra day of atraso for the
-- last hours of the local day, and booking installments could be due a day
-- late/early. The fix is a timezone that belongs to the residential itself
-- (not to billing), chosen when it is created, that every module can use.
--
--   1. residentials.timezone (IANA name, default America/El_Salvador). Backfilled
--      from the country. Only platform admins change it, like the country.
--   2. residential_timezone(id): readable by every authenticated user, since
--      residents and guards cannot read other residentials columns freely.
--   3. v_charge_installments uses the local date for is_overdue,
--      days_overdue and the late fee.
--   4. Booking installments take their due_date / period from the booking's
--      local day (amenity_bookings.tz_offset_minutes, same approach as
--      amenity_blackout_local_tz) instead of the UTC day.
--
-- Not touched on purpose: recurring-charge generation day and payment
-- paid_on defaults (still `current_date`); visits and incidents still use the
-- device offset they send today.

-- ----------------------------------------------------------------------------
-- 1. residentials.timezone
-- ----------------------------------------------------------------------------

alter table public.residentials
  add column if not exists timezone text not null default 'America/El_Salvador';

update public.residentials
set timezone = case country_code
  when 'GT' then 'America/Guatemala'
  when 'HN' then 'America/Tegucigalpa'
  when 'NI' then 'America/Managua'
  when 'CR' then 'America/Costa_Rica'
  when 'PA' then 'America/Panama'
  when 'BZ' then 'America/Belize'
  else 'America/El_Salvador'
end
where timezone = 'America/El_Salvador' and country_code <> 'SV';

-- A bad name would break every date calculation for the residential, so
-- reject it on write (`at time zone` raises for unknown zones).
create or replace function public.validate_residential_timezone()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform now() at time zone new.timezone;
  return new;
exception when others then
  raise exception 'invalid timezone: %', new.timezone;
end;
$$;

drop trigger if exists residentials_timezone_valid on public.residentials;
create trigger residentials_timezone_valid
before insert or update of timezone on public.residentials
for each row execute function public.validate_residential_timezone();

-- Same protection as the country: only platform admins change it.
create or replace function public.guard_residential_negotiated_price()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.price_per_unit_override is not null or new.price_note is not null or new.unit_limit is not null then
      raise exception 'Only platform admins can set the negotiated price or unit limit';
    end if;
  elsif new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note
     or new.unit_limit is distinct from old.unit_limit
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.billing_from is distinct from old.billing_from
     or new.country_code is distinct from old.country_code
     or new.timezone is distinct from old.timezone
     or new.is_active is distinct from old.is_active
     or new.deactivation_reason is distinct from old.deactivation_reason
     or new.auto_suspended_at is distinct from old.auto_suspended_at
     or new.suspension_grace_until is distinct from old.suspension_grace_until then
    raise exception 'Only platform admins can change the price, unit limit, trial, country, timezone or activation';
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Resolver every module can call
-- ----------------------------------------------------------------------------

-- Returns just the zone name, so any authenticated user (admin, resident,
-- guard) can resolve their residential's zone without reading the row.
create or replace function public.residential_timezone(_residential_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.timezone from public.residentials r where r.id = _residential_id),
    'America/El_Salvador'
  );
$$;

revoke all on function public.residential_timezone(uuid) from public, anon;
grant execute on function public.residential_timezone(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Read model with the local date
-- ----------------------------------------------------------------------------

-- Dropped, not replaced: `i.*` now also expands columns added to the table
-- after the view was created (e.g. import_batch_id), which `create or replace`
-- rejects. Nothing depends on the view at the catalog level.
drop view if exists public.v_charge_installments;

create view public.v_charge_installments
with (security_invoker = true)
as
select
  i.*,
  coalesce(c.name, i.description, '') as charge_name,
  case when i.charge_id is null then 'booking' else 'charge' end as source,
  u.name as unit_name,
  u.location_id as unit_location_id,
  f.late_fee,
  i.base_amount + f.late_fee as total_due,
  greatest(i.base_amount + f.late_fee - i.paid_amount, 0) as balance,
  (i.status in ('pending', 'partial') and i.due_date < t.today) as is_overdue,
  case
    when i.status in ('pending', 'partial') and i.due_date < t.today
    then t.today - i.due_date
    else 0
  end as days_overdue
from public.charge_installments i
left join public.charges c on c.id = i.charge_id
join public.units u on u.id = i.unit_id
left join public.residential_billing_settings s on s.residential_id = i.residential_id
cross join lateral (
  select (now() at time zone public.residential_timezone(i.residential_id))::date as today
) t
cross join lateral (
  select case
    when i.status = 'cancelled' then 0
    else public.charge_late_fee(
      i.base_amount, i.late_fee_type, i.late_fee_value,
      coalesce(s.late_fee_recurrence, 'once'), i.due_date,
      coalesce(i.paid_at, t.today)
    )
  end as late_fee
) f;

grant select on public.v_charge_installments to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Booking installments: due on the booking's local day
-- ----------------------------------------------------------------------------

create or replace function public.booking_installment_local_dates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_local date;
begin
  if new.booking_id is null then
    return new;
  end if;

  select ((b.start_time at time zone 'utc') + b.tz_offset_minutes * interval '1 minute')::date
    into v_local
  from public.amenity_bookings b
  where b.id = new.booking_id;

  if v_local is not null then
    new.due_date := v_local;
    new.period := date_trunc('month', v_local)::date;
  end if;
  return new;
end;
$$;

revoke all on function public.booking_installment_local_dates() from public, anon, authenticated;

drop trigger if exists charge_installments_booking_local_dates on public.charge_installments;
create trigger charge_installments_booking_local_dates
before insert on public.charge_installments
for each row execute function public.booking_installment_local_dates();

-- Backfill open booking installments that were stored with the UTC day.
-- Paid ones are left alone so their history does not move.
update public.charge_installments i
set due_date = x.local_day,
    period = date_trunc('month', x.local_day)::date
from (
  select b.id,
         ((b.start_time at time zone 'utc') + b.tz_offset_minutes * interval '1 minute')::date as local_day
  from public.amenity_bookings b
) x
where i.booking_id = x.id
  and i.paid_amount = 0
  and i.status in ('pending', 'partial')
  and i.due_date is distinct from x.local_day;
