-- gates-admin: negotiated price per unit per residential
--
-- Public list price stays on the plan; a platform admin can override the
-- per-unit price for one residential (e.g. large communities) and record why.
--   monthly total = max(plan.base_price + coalesce(override, plan.price_per_unit) * units,
--                       plan.min_monthly_price)
-- The minimum allowed override (1.00) is enforced in the admin UI and in the
-- create-residential Edge Function, not here, so it can change without a migration.

alter table public.residentials
  add column if not exists price_per_unit_override numeric,
  add column if not exists price_note text;

alter table public.residentials
  drop constraint if exists residentials_price_per_unit_override_check;
alter table public.residentials
  add constraint residentials_price_per_unit_override_check
  check (price_per_unit_override is null or price_per_unit_override >= 0);

-- Residential owners can UPDATE their own row ("residentials: update owner"),
-- so without this guard an owner could lower their own price. Only platform
-- admins (or service role / SQL editor, where auth.uid() is null) may set it.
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
    if new.price_per_unit_override is not null or new.price_note is not null then
      raise exception 'Only platform admins can set the negotiated price';
    end if;
  elsif new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note then
    raise exception 'Only platform admins can change the negotiated price';
  end if;
  return new;
end;
$$;

drop trigger if exists residentials_guard_negotiated_price on public.residentials;
create trigger residentials_guard_negotiated_price
before insert or update on public.residentials
for each row execute function public.guard_residential_negotiated_price();
