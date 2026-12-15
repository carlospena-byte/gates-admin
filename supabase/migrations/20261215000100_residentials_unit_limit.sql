-- gates-admin: contracted unit limit per residential
--
-- The price is per unit, so the platform admin sets how many units a residential
-- has contracted (e.g. 100, 200, 300). Once units.count reaches the limit, no more
-- units can be created. NULL = no limit (residentials created before this existed).

alter table public.residentials
  add column if not exists unit_limit integer;

alter table public.residentials
  drop constraint if exists residentials_unit_limit_check;
alter table public.residentials
  add constraint residentials_unit_limit_check
  check (unit_limit is null or unit_limit >= 1);

-- Residential owners can UPDATE their own row, so extend the platform-admin-only
-- guard to cover the limit (otherwise an owner could raise it themselves).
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
     or new.unit_limit is distinct from old.unit_limit then
    raise exception 'Only platform admins can change the negotiated price or unit limit';
  end if;
  return new;
end;
$$;

-- Lowering the limit below the units that already exist is refused.
create or replace function public.guard_residential_unit_limit_not_below_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  if new.unit_limit is not null
     and (tg_op = 'INSERT' or new.unit_limit is distinct from old.unit_limit) then
    select count(*) into current_count from public.units where residential_id = new.id;
    if new.unit_limit < current_count then
      raise exception 'unit_limit_below_count' using errcode = 'P0001', detail = current_count::text;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_residential_unit_limit_not_below_count() from public, anon, authenticated;

drop trigger if exists residentials_guard_unit_limit_not_below_count on public.residentials;
create trigger residentials_guard_unit_limit_not_below_count
before insert or update on public.residentials
for each row execute function public.guard_residential_unit_limit_not_below_count();

-- Block creating units past the limit (covers the admin panel, the app and any API client).
create or replace function public.enforce_residential_unit_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  max_units integer;
  current_count integer;
begin
  select unit_limit into max_units from public.residentials where id = new.residential_id for share;
  if max_units is null then
    return new;
  end if;
  select count(*) into current_count from public.units where residential_id = new.residential_id;
  if current_count >= max_units then
    raise exception 'unit_limit_reached' using errcode = 'P0001', detail = max_units::text;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_residential_unit_limit() from public, anon, authenticated;

drop trigger if exists units_enforce_unit_limit on public.units;
create trigger units_enforce_unit_limit
before insert on public.units
for each row execute function public.enforce_residential_unit_limit();
