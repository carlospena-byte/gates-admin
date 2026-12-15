-- gates-admin: platform billing — what each residential pays Vecinoo
--
-- Rules:
--   * 30-day free trial from registration. The trial's last day (trial_ends_at)
--     is the residential's billing anchor: first charge that day, then the same
--     day every month (day clamped to the month's last day, always computed from
--     the anchor so it never drifts: 31 Jan -> 28 Feb -> 31 Mar).
--   * Prepaid: the invoice due on cycle date d_n covers d_n .. d_(n+1) - 1 day.
--   * Amount frozen at generation:
--       max(price_per_unit * active_units, 140)   -- price_per_unit = negotiated or 3.50
--     Keep the constants in sync with src/lib/planPricing.ts.
--   * Payments are recorded by hand by a platform admin.
--   * "Overdue" is never stored: a pending invoice whose due_date has passed.
--   * 10 days overdue -> the residential is deactivated automatically
--     (is_active = false, auto_suspended_at set). A platform admin can reactivate
--     it by hand; that grants a grace window (suspension_grace_until) up to the
--     next billing cycle date, after which the nightly job may suspend it again.
--     Recording the payment of the blocking invoice(s) reactivates it too.

-- ----------------------------------------------------------------------------
-- residentials: trial / billing anchor / suspension bookkeeping
-- ----------------------------------------------------------------------------

alter table public.residentials
  add column if not exists trial_ends_at date,
  add column if not exists billing_from date,
  add column if not exists auto_suspended_at timestamptz,
  add column if not exists suspension_grace_until date;

-- Existing residentials: anchor on their registration date + 30 days, but never
-- bill retroactively — invoices start from the migration date onward.
update public.residentials
set trial_ends_at = (created_at at time zone 'UTC')::date + 30,
    billing_from = current_date
where trial_ends_at is null;

alter table public.residentials
  alter column trial_ends_at set not null,
  alter column trial_ends_at set default (current_date + 30);

-- ----------------------------------------------------------------------------
-- Invoices
-- ----------------------------------------------------------------------------

create table if not exists public.residential_invoices (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  due_date date not null,
  units_count integer not null default 0,
  price_per_unit numeric(12,2) not null,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'pending',
  paid_at date,
  method text,
  reference text,
  notes text,
  paid_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (residential_id, due_date),
  constraint residential_invoices_status_check check (status in ('pending', 'paid', 'void')),
  constraint residential_invoices_method_check check (method is null or method in ('cash', 'transfer', 'check', 'other'))
);

create index if not exists idx_residential_invoices_status_due
  on public.residential_invoices (status, due_date);

drop trigger if exists update_residential_invoices_updated_at on public.residential_invoices;
create trigger update_residential_invoices_updated_at before update on public.residential_invoices
for each row execute function public.update_updated_at_column();

alter table public.residential_invoices enable row level security;

drop policy if exists "residential_invoices: platform admin all" on public.residential_invoices;
create policy "residential_invoices: platform admin all"
  on public.residential_invoices for all to authenticated
  using ((select public.is_platform_admin()))
  with check ((select public.is_platform_admin()));

grant select on public.residential_invoices to authenticated;

-- Read model with the computed overdue state and the auto-suspension deadline.
create or replace view public.v_residential_invoices
with (security_invoker = true)
as
select
  i.*,
  r.name as residential_name,
  r.is_active as residential_is_active,
  r.auto_suspended_at as residential_auto_suspended_at,
  r.suspension_grace_until as residential_grace_until,
  (i.status = 'pending' and i.due_date < current_date) as is_overdue,
  case when i.status = 'pending' and i.due_date < current_date then current_date - i.due_date else 0 end as days_overdue,
  (i.due_date + 10) as suspend_on
from public.residential_invoices i
join public.residentials r on r.id = i.residential_id;

grant select on public.v_residential_invoices to authenticated;

-- ----------------------------------------------------------------------------
-- Pricing + cycle math
-- ----------------------------------------------------------------------------

create or replace function public._residential_price_per_unit(_residential_id uuid)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce((select price_per_unit_override from public.residentials where id = _residential_id), 3.50);
$$;

-- Next cycle date strictly after today (the end of a manual-reactivation grace window).
create or replace function public._next_billing_date(_anchor date)
returns date
language plpgsql
immutable
as $$
declare
  n integer := 0;
  d date := _anchor;
begin
  while d <= current_date loop
    n := n + 1;
    d := (_anchor + make_interval(months => n))::date;
  end loop;
  return d;
end;
$$;

-- ----------------------------------------------------------------------------
-- Nightly job: generate due invoices, then suspend the ones 10 days overdue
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
           round(greatest(price_per_unit * units_count, 140), 2)
    from priced
    on conflict (residential_id, due_date) do nothing
    returning 1
  )
  select count(*) into v_count from ins;
  return v_count;
end;
$$;

create or replace function public._suspend_overdue_residentials()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with suspended as (
    update public.residentials r
    set is_active = false,
        auto_suspended_at = now(),
        suspension_grace_until = null
    where r.is_active
      and (r.suspension_grace_until is null or r.suspension_grace_until <= current_date)
      and exists (
        select 1 from public.residential_invoices i
        where i.residential_id = r.id
          and i.status = 'pending'
          and i.due_date + 10 <= current_date
      )
    returning 1
  )
  select count(*) into v_count from suspended;
  return v_count;
end;
$$;

create or replace function public.run_residential_billing()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._generate_residential_invoices();
  perform public._suspend_overdue_residentials();
end;
$$;

-- Same job, callable from the admin page so it is fresh even if cron is late.
create or replace function public.refresh_residential_billing()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can run billing';
  end if;
  perform public.run_residential_billing();
end;
$$;

revoke all on function public._generate_residential_invoices() from public, anon, authenticated;
revoke all on function public._suspend_overdue_residentials() from public, anon, authenticated;
revoke all on function public.run_residential_billing() from public, anon, authenticated;
revoke all on function public.refresh_residential_billing() from public, anon;
grant execute on function public.refresh_residential_billing() to authenticated;

create extension if not exists pg_cron;

select cron.schedule(
  'residential-billing',
  '20 0 * * *',
  $$select public.run_residential_billing();$$
);

-- ----------------------------------------------------------------------------
-- Admin actions
-- ----------------------------------------------------------------------------

-- Reactivates a residential when no invoice blocks it any more.
create or replace function public._reactivate_if_unblocked(_residential_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.residentials
    where id = _residential_id and not is_active and auto_suspended_at is not null
  ) and not exists (
    select 1 from public.residential_invoices
    where residential_id = _residential_id and status = 'pending' and due_date + 10 <= current_date
  ) then
    update public.residentials
    set is_active = true, auto_suspended_at = null, suspension_grace_until = null
    where id = _residential_id;
  end if;
end;
$$;

create or replace function public.mark_residential_invoice_paid(
  _invoice_id uuid,
  _paid_on date,
  _method text,
  _reference text default null,
  _notes text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_residential uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can record payments';
  end if;

  update public.residential_invoices
  set status = 'paid',
      paid_at = coalesce(_paid_on, current_date),
      method = _method,
      reference = nullif(btrim(coalesce(_reference, '')), ''),
      notes = coalesce(nullif(btrim(coalesce(_notes, '')), ''), notes),
      paid_by = auth.uid()
  where id = _invoice_id and status = 'pending'
  returning residential_id into v_residential;

  if v_residential is null then
    raise exception 'Invoice not found or not pending';
  end if;

  perform public._reactivate_if_unblocked(v_residential);
end;
$$;

-- Undo a payment or a void: back to pending.
create or replace function public.reopen_residential_invoice(_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can reopen invoices';
  end if;
  update public.residential_invoices
  set status = 'pending', paid_at = null, method = null, reference = null, paid_by = null
  where id = _invoice_id and status in ('paid', 'void');
end;
$$;

create or replace function public.void_residential_invoice(_invoice_id uuid, _notes text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_residential uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can void invoices';
  end if;
  update public.residential_invoices
  set status = 'void',
      notes = coalesce(nullif(btrim(coalesce(_notes, '')), ''), notes),
      paid_by = auth.uid()
  where id = _invoice_id and status = 'pending'
  returning residential_id into v_residential;

  if v_residential is null then
    raise exception 'Invoice not found or not pending';
  end if;
  perform public._reactivate_if_unblocked(v_residential);
end;
$$;

-- Manual reactivation: active again until the next billing cycle date.
create or replace function public.reactivate_residential(_residential_id uuid)
returns date
language plpgsql
security definer
set search_path = public
as $$
declare
  v_anchor date;
  v_until date;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can reactivate residentials';
  end if;

  select trial_ends_at into v_anchor from public.residentials where id = _residential_id;
  if v_anchor is null then
    raise exception 'Residential not found';
  end if;

  v_until := public._next_billing_date(v_anchor);
  update public.residentials
  set is_active = true, auto_suspended_at = null, suspension_grace_until = v_until
  where id = _residential_id;
  return v_until;
end;
$$;

revoke all on function public._reactivate_if_unblocked(uuid) from public, anon, authenticated;
revoke all on function public.mark_residential_invoice_paid(uuid, date, text, text, text) from public, anon;
revoke all on function public.reopen_residential_invoice(uuid) from public, anon;
revoke all on function public.void_residential_invoice(uuid, text) from public, anon;
revoke all on function public.reactivate_residential(uuid) from public, anon;
grant execute on function public.mark_residential_invoice_paid(uuid, date, text, text, text) to authenticated;
grant execute on function public.reopen_residential_invoice(uuid) to authenticated;
grant execute on function public.void_residential_invoice(uuid, text) to authenticated;
grant execute on function public.reactivate_residential(uuid) to authenticated;
