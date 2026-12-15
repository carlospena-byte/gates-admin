-- Billing rework:
--   * Free trial = one calendar month by default (was 30 days); a platform admin can set any end date.
--   * trial_ends_at / billing_from are admin-only (owners can UPDATE their own residential row).
--   * Invoices bill the contracted unit_limit (active units only when no limit is set).
--   * v_residential_upcoming: next charge per active residential, so the billing screen
--     shows who is about to be charged (invoices are issued 7 days before their due date).

alter table public.residentials
  alter column trial_ends_at set default ((current_date + interval '1 month')::date);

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
     or new.billing_from is distinct from old.billing_from then
    raise exception 'Only platform admins can change the negotiated price, unit limit or trial';
  end if;
  return new;
end;
$$;

create or replace function public._generate_residential_invoices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  -- Invoices are issued 7 days before their due date, for active residentials.
  with cycles as (
    select r.id as residential_id,
           (r.trial_ends_at + make_interval(months => n))::date as due_date,
           (r.trial_ends_at + make_interval(months => n + 1))::date - 1 as period_end,
           coalesce(r.billing_from, r.trial_ends_at) as billing_from
    from public.residentials r
    cross join lateral generate_series(
      0,
      greatest(0, (extract(year from age(current_date + 7, r.trial_ends_at)) * 12
                   + extract(month from age(current_date + 7, r.trial_ends_at)))::int)
    ) as n
    where r.is_active
      and r.trial_ends_at <= current_date + 7
  ),
  priced as (
    select c.*,
           coalesce(
             (select r2.unit_limit from public.residentials r2 where r2.id = c.residential_id),
             (select count(*)::int from public.units u where u.residential_id = c.residential_id and u.is_active)
           ) as units_count,   -- billed on contracted units, not on the ones created so far
           public._residential_price_per_unit(c.residential_id) as price_per_unit
    from cycles c
    where c.due_date <= current_date + 7
      and c.due_date >= c.billing_from
  ),
  ins as (
    insert into public.residential_invoices
      (residential_id, period_start, period_end, due_date, units_count, price_per_unit, amount)
    select residential_id, due_date, period_end, due_date, units_count, price_per_unit,
           round(
             case when exists (select 1 from public.residentials x
                               where x.id = priced.residential_id and x.price_per_unit_override is not null)
                  then price_per_unit * units_count          -- negotiated price overrides the monthly minimum
                  else greatest(price_per_unit * units_count, 140)
             end, 2)
    from priced
    on conflict (residential_id, due_date) do nothing
    returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end;
$$;

create or replace view public.v_residential_upcoming
with (security_invoker = true)
as
with base as (
  select r.id, r.name, r.trial_ends_at,
         coalesce(r.unit_limit, (select count(*)::int from public.units u where u.residential_id = r.id and u.is_active)) as units,
         coalesce(r.price_per_unit_override, 3.50) as price_per_unit,
         (r.price_per_unit_override is not null) as negotiated,
         greatest(current_date, coalesce(r.billing_from, r.trial_ends_at)) as from_date
  from public.residentials r
  where r.is_active
)
select
  b.id as residential_id,
  b.name as residential_name,
  b.trial_ends_at,
  (b.trial_ends_at > current_date) as in_trial,
  nxt.d as next_due_date,
  b.units,
  b.price_per_unit,
  round(case when b.negotiated then b.price_per_unit * b.units
             else greatest(b.price_per_unit * b.units, 140) end, 2) as amount
from base b
cross join lateral (
  select min(d) as d
  from (select (b.trial_ends_at + make_interval(months => n))::date as d
        from generate_series(0, 240) n) s
  where s.d >= b.from_date
    and not exists (select 1 from public.residential_invoices i where i.residential_id = b.id and i.due_date = s.d)
) nxt;

grant select on public.v_residential_upcoming to authenticated;
