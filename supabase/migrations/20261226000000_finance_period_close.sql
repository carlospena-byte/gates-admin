-- Finance Phase 5d: monthly close.
--
-- Closing a month freezes it: no movement dated in that month can be
-- created, voided or changed by anyone, through any path (expenses,
-- transfers, cash counts, bill payments, even the billing mirror). Reopening
-- is possible but needs a reason, and every close and reopen is kept in an
-- event log that cannot be edited.
--
-- Only months that have already ended (by the residential's own calendar)
-- can be closed.

create table if not exists public.fin_periods (
  residential_id uuid not null references public.residentials(id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  closed_at timestamptz not null default now(),
  closed_by uuid references public.profiles(user_id) on delete set null,
  primary key (residential_id, period)
);

create table if not exists public.fin_period_events (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  period date not null,
  action text not null check (action in ('closed', 'reopened')),
  reason text,
  user_id uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_fin_period_events_residential on public.fin_period_events (residential_id, created_at desc);

alter table public.fin_periods enable row level security;
alter table public.fin_period_events enable row level security;

-- Read-only from the client: closing and reopening go through the RPCs.
drop policy if exists "fin_periods: select" on public.fin_periods;
create policy "fin_periods: select" on public.fin_periods
  for select to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id));
drop policy if exists "fin_period_events: select" on public.fin_period_events;
create policy "fin_period_events: select" on public.fin_period_events
  for select to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id));

grant select on public.fin_periods, public.fin_period_events to authenticated;

drop trigger if exists audit_fin_periods on public.fin_periods;
create trigger audit_fin_periods
  after insert or update or delete on public.fin_periods
  for each row execute function public.log_audit_event();

-- The guard: no movement in a closed month, whoever writes it.
create or replace function public.fin_guard_closed_period()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date;
begin
  v_month := date_trunc('month', new.occurred_on)::date;
  if exists (select 1 from public.fin_periods where residential_id = new.residential_id and period = v_month) then
    raise exception 'the period % is closed; reopen it to change it', to_char(v_month, 'YYYY-MM');
  end if;
  if tg_op = 'UPDATE' and old.occurred_on is distinct from new.occurred_on then
    v_month := date_trunc('month', old.occurred_on)::date;
    if exists (select 1 from public.fin_periods where residential_id = old.residential_id and period = v_month) then
      raise exception 'the period % is closed; reopen it to change it', to_char(v_month, 'YYYY-MM');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fin_guard_closed_period on public.fin_transactions;
create trigger fin_guard_closed_period
  before insert or update on public.fin_transactions
  for each row execute function public.fin_guard_closed_period();

create or replace function public.fin_close_period(_residential_id uuid, _period date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', _period)::date;
  v_this date;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.fin_settings where residential_id = _residential_id) then
    raise exception 'finance is not active for this residential';
  end if;
  v_this := date_trunc('month', (now() at time zone public.residential_timezone(_residential_id)))::date;
  if v_month >= v_this then
    raise exception 'only months that have ended can be closed';
  end if;
  if exists (select 1 from public.fin_periods where residential_id = _residential_id and period = v_month) then
    raise exception 'the period is already closed';
  end if;

  insert into public.fin_periods (residential_id, period, closed_by) values (_residential_id, v_month, auth.uid());
  insert into public.fin_period_events (residential_id, period, action, user_id)
  values (_residential_id, v_month, 'closed', auth.uid());
end;
$$;

create or replace function public.fin_reopen_period(_residential_id uuid, _period date, _reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', _period)::date;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if nullif(trim(coalesce(_reason, '')), '') is null then
    raise exception 'a reason is required';
  end if;
  delete from public.fin_periods where residential_id = _residential_id and period = v_month;
  if not found then
    raise exception 'the period is not closed';
  end if;
  insert into public.fin_period_events (residential_id, period, action, reason, user_id)
  values (_residential_id, v_month, 'reopened', trim(_reason), auth.uid());
end;
$$;

-- The months to review, newest first: from the first movement up to the last
-- month that has ended, with what each one moved and whether it is closed.
create or replace function public.fin_periods_overview(_residential_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_this date;
  v_first date;
  v_currency text;
  v jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  select currency into v_currency from public.fin_settings where residential_id = _residential_id;
  if v_currency is null then
    return jsonb_build_object('active', false);
  end if;
  v_this := date_trunc('month', (now() at time zone public.residential_timezone(_residential_id)))::date;
  select least(
    coalesce(date_trunc('month', min(occurred_on))::date, v_this),
    coalesce((select min(period) from public.fin_periods where residential_id = _residential_id), v_this)
  ) into v_first
  from public.fin_transactions where residential_id = _residential_id and status = 'posted';
  -- At most three years back keeps the list readable.
  v_first := greatest(v_first, (v_this - interval '36 months')::date);

  select jsonb_build_object(
    'active', true,
    'currency', v_currency,
    'current_month', v_this,
    'months', coalesce(jsonb_agg(m order by m.period desc), '[]'::jsonb)
  ) into v
  from (
    select
      g.period::date as period,
      (p.period is not null) as closed,
      p.closed_at,
      public._fin_person_name(p.closed_by) as closed_by,
      coalesce(sum(t.amount) filter (where t.kind = 'income'), 0) as income,
      coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0) as expense,
      count(t.id) as movements,
      (select count(*) from public.fin_bills b
        where b.residential_id = _residential_id and b.status = 'open'
          and b.due_on >= g.period::date and b.due_on < (g.period::date + interval '1 month')) as open_bills
    from generate_series(v_first, v_this - interval '1 month', interval '1 month') as g(period)
    left join public.fin_periods p on p.residential_id = _residential_id and p.period = g.period::date
    left join public.fin_transactions t
      on t.residential_id = _residential_id and t.status = 'posted'
     and t.occurred_on >= g.period::date and t.occurred_on < (g.period::date + interval '1 month')
    group by g.period, p.period, p.closed_at, p.closed_by
  ) m;
  return v;
end;
$$;

create or replace function public.fin_period_events_list(_residential_id uuid, _limit int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'period', e.period, 'action', e.action, 'reason', e.reason,
      'user_name', public._fin_person_name(e.user_id), 'created_at', e.created_at
    ) order by e.created_at desc)
    from (
      select * from public.fin_period_events
      where residential_id = _residential_id
      order by created_at desc
      limit greatest(1, least(coalesce(_limit, 50), 200))
    ) e
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.fin_close_period(uuid, date) from public, anon;
revoke all on function public.fin_reopen_period(uuid, date, text) from public, anon;
revoke all on function public.fin_periods_overview(uuid) from public, anon;
revoke all on function public.fin_period_events_list(uuid, int) from public, anon;
grant execute on function public.fin_close_period(uuid, date) to authenticated;
grant execute on function public.fin_reopen_period(uuid, date, text) to authenticated;
grant execute on function public.fin_periods_overview(uuid) to authenticated;
grant execute on function public.fin_period_events_list(uuid, int) to authenticated;
