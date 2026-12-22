-- Billing interval: a residential can pay every 1, 2, 3, 4, 6 or 12 months instead of monthly.
--
--   * billing_interval_months = months covered by each invoice (and the gap between cycle dates).
--       1  monthly (default, previous behaviour)   6  six months in one payment, or a year in 2 payments
--       3  quarterly                               12 a full year in one payment
--       4  a year in 3 payments                    2  bimonthly
--   * Cycle dates stay anchored on trial_ends_at: due_n = anchor + n * interval months,
--     the invoice for due_n covers due_n .. due_(n+1) - 1 day (prepaid, as before).
--   * Amount = monthly total * interval (the monthly minimum / negotiated-price rules are unchanged),
--     frozen when the invoice is generated. A platform admin can adjust a pending invoice's amount
--     (e.g. a discount for paying the year upfront) with update_residential_invoice_amount.
--   * The interval can't change once the residential has invoices (it would leave gaps or overlaps
--     in the cycle); set it while the residential is still in trial / before its first invoice.
--   * Suspension is unchanged: 10 days after any pending invoice's due date.

alter table public.residentials
  add column if not exists billing_interval_months smallint not null default 1;

alter table public.residentials
  drop constraint if exists residentials_billing_interval_check;
alter table public.residentials
  add constraint residentials_billing_interval_check check (billing_interval_months in (1, 2, 3, 4, 6, 12));

-- ----------------------------------------------------------------------------
-- Guards
-- ----------------------------------------------------------------------------

-- Same protection as the price / trial: only platform admins change it.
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
    if new.price_per_unit_override is not null or new.price_note is not null or new.unit_limit is not null
       or new.billing_interval_months <> 1 then
      raise exception 'Only platform admins can set the negotiated price, unit limit or billing interval';
    end if;
  elsif new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note
     or new.unit_limit is distinct from old.unit_limit
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.billing_from is distinct from old.billing_from
     or new.billing_interval_months is distinct from old.billing_interval_months
     or new.country_code is distinct from old.country_code
     or new.timezone is distinct from old.timezone
     or new.is_active is distinct from old.is_active
     or new.deactivation_reason is distinct from old.deactivation_reason
     or new.auto_suspended_at is distinct from old.auto_suspended_at
     or new.suspension_grace_until is distinct from old.suspension_grace_until then
    raise exception 'Only platform admins can change the price, unit limit, trial, billing interval, country, timezone or activation';
  end if;
  return new;
end;
$$;

create or replace function public.guard_billing_interval_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.billing_interval_months is distinct from old.billing_interval_months
     and exists (select 1 from public.residential_invoices i
                 where i.residential_id = new.id and i.status <> 'void') then
    raise exception 'billing_interval_locked';
  end if;
  return new;
end;
$$;

drop trigger if exists residentials_billing_interval_locked on public.residentials;
create trigger residentials_billing_interval_locked
before update of billing_interval_months on public.residentials
for each row execute function public.guard_billing_interval_change();

-- ----------------------------------------------------------------------------
-- Nightly generation: one invoice per payment (every billing_interval_months)
-- ----------------------------------------------------------------------------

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
           r.billing_interval_months as step,
           (r.trial_ends_at + make_interval(months => n * r.billing_interval_months))::date as due_date,
           (r.trial_ends_at + make_interval(months => (n + 1) * r.billing_interval_months))::date - 1 as period_end,
           coalesce(r.billing_from, r.trial_ends_at) as billing_from
    from public.residentials r
    cross join lateral generate_series(
      0,
      greatest(0, ((extract(year from age(current_date + 7, r.trial_ends_at)) * 12
                    + extract(month from age(current_date + 7, r.trial_ends_at)))::int) / r.billing_interval_months)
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
             end * step, 2)
    from priced
    on conflict (residential_id, due_date) do nothing
    returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end;
$$;

-- ----------------------------------------------------------------------------
-- "Issue now": one early invoice at a time, same cycle rule
-- ----------------------------------------------------------------------------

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

  if exists (select 1 from public.residential_invoices i
             where i.residential_id = r.id and i.status <> 'void' and i.due_date >= current_date) then
    raise exception 'An invoice for the next cycle was already issued';
  end if;

  select d, n into v_due, v_n
  from (select (r.trial_ends_at + make_interval(months => g * r.billing_interval_months))::date as d, g as n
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
    r.id, v_due,
    (r.trial_ends_at + make_interval(months => (v_n + 1) * r.billing_interval_months))::date - 1,
    v_due, v_units, v_price,
    round(case when r.price_per_unit_override is not null then v_price * v_units
               else greatest(v_price * v_units, 140) end * r.billing_interval_months, 2)
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Upcoming charges (amount covers the whole interval; the interval is appended as the last column)
-- ----------------------------------------------------------------------------

create or replace view public.v_residential_upcoming
with (security_invoker = true)
as
with base as (
  select r.id, r.name, r.trial_ends_at, r.billing_interval_months,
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
             else greatest(b.price_per_unit * b.units, 140) end * b.billing_interval_months, 2) as amount,
  not exists (select 1 from public.residential_invoices i
              where i.residential_id = b.id and i.status <> 'void' and i.due_date >= current_date) as can_issue_now,
  b.billing_interval_months
from base b
cross join lateral (
  select min(d) as d
  from (select (b.trial_ends_at + make_interval(months => n * b.billing_interval_months))::date as d
        from generate_series(0, 240) n) s
  where s.d >= b.from_date
    and not exists (select 1 from public.residential_invoices i where i.residential_id = b.id and i.due_date = s.d)
) nxt;

grant select on public.v_residential_upcoming to authenticated;

-- ----------------------------------------------------------------------------
-- Adjust the amount of a pending invoice (e.g. a discount for paying upfront)
-- ----------------------------------------------------------------------------

create or replace function public.update_residential_invoice_amount(_invoice_id uuid, _amount numeric, _notes text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can change invoices';
  end if;
  if _amount is null or _amount < 0 then
    raise exception 'Invalid amount';
  end if;
  update public.residential_invoices
  set amount = round(_amount, 2),
      notes = coalesce(nullif(btrim(_notes), ''), notes)
  where id = _invoice_id and status = 'pending';
  if not found then
    raise exception 'Only pending invoices can be changed';
  end if;
end;
$$;

revoke all on function public.update_residential_invoice_amount(uuid, numeric, text) from public, anon;
grant execute on function public.update_residential_invoice_amount(uuid, numeric, text) to authenticated;
