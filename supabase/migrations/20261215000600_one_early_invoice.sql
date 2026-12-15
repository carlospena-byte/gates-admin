-- (v2: one early invoice at a time) Platform admins can issue a residential's next invoice ahead of the nightly job
-- (which only issues them 7 days before the due date), e.g. to record an advance payment.
create or replace function public.generate_residential_invoice_now(_residential_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.residentials%rowtype;
  v_due date;
  v_n integer;
  v_units integer;
  v_price numeric;
  v_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can issue invoices';
  end if;

  select * into r from public.residentials where id = _residential_id;
  if not found then
    raise exception 'Residential not found';
  end if;

  -- Only one early invoice at a time: if a not-void invoice already covers an upcoming date, the next
  -- cycle is issued by the nightly job 7 days before it is due.
  if exists (select 1 from public.residential_invoices i
             where i.residential_id = r.id and i.status <> 'void' and i.due_date >= current_date) then
    raise exception 'An invoice for the next cycle was already issued';
  end if;

  -- Same cycle rule as v_residential_upcoming: first cycle date not before today / billing_from, not yet invoiced.
  select d, n into v_due, v_n
  from (select (r.trial_ends_at + make_interval(months => g))::date as d, g as n
        from generate_series(0, 240) g) s
  where s.d >= greatest(current_date, coalesce(r.billing_from, r.trial_ends_at))
    and not exists (select 1 from public.residential_invoices i where i.residential_id = r.id and i.due_date = s.d)
  order by s.d
  limit 1;
  if v_due is null then
    raise exception 'No upcoming cycle to invoice';
  end if;

  v_units := coalesce(r.unit_limit,
    (select count(*)::int from public.units u where u.residential_id = r.id and u.is_active));
  v_price := public._residential_price_per_unit(r.id);

  insert into public.residential_invoices
    (residential_id, period_start, period_end, due_date, units_count, price_per_unit, amount)
  values (
    r.id, v_due, (r.trial_ends_at + make_interval(months => v_n + 1))::date - 1, v_due, v_units, v_price,
    round(case when r.price_per_unit_override is not null then v_price * v_units
               else greatest(v_price * v_units, 140) end, 2)
  )
  returning id into v_id;
  return v_id;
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
             else greatest(b.price_per_unit * b.units, 140) end, 2) as amount,
  -- the "issue now" button is offered only when no open invoice already covers an upcoming date
  not exists (select 1 from public.residential_invoices i
              where i.residential_id = b.id and i.status <> 'void' and i.due_date >= current_date) as can_issue_now
from base b
cross join lateral (
  select min(d) as d
  from (select (b.trial_ends_at + make_interval(months => n))::date as d
        from generate_series(0, 240) n) s
  where s.d >= b.from_date
    and not exists (select 1 from public.residential_invoices i where i.residential_id = b.id and i.due_date = s.d)
) nxt;

grant select on public.v_residential_upcoming to authenticated;
