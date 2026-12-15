-- A negotiated per-unit price overrides the 140 monthly minimum (list price keeps it).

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
           (select count(*)::int from public.units u where u.residential_id = c.residential_id and u.is_active) as units_count,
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
