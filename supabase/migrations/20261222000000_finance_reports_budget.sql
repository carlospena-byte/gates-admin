-- gates-admin: finance phase 3 — reports, budget and the home overview.
--
--   * fin_budget_lines          monthly budget per category (writes via RPC)
--   * fin_set_budget()          save / clear a category's budget for a month,
--                               optionally for every month of that year
--   * fin_cash_flow()           income / expense / net per month + per account
--   * fin_income_statement()    income and expense by category + result
--   * fin_budget_vs_actual()    budget vs real per category and month of a year
--   * fin_petty_cash_summary()  fund, spending by category, top-ups, counts
--   * fin_overview()            total balance + this month's result (home cards)
--
-- All reports read posted movements only, from each account's opening date,
-- and skip transfers (internal moves are neither income nor expense). Cash
-- count adjustments are reported on their own line so the result still
-- explains the change in cash. Every function is admin-only, like the rest of
-- finance, and returns jsonb so PostgREST row limits never truncate a report.

-- ----------------------------------------------------------------------------
-- Budget
-- ----------------------------------------------------------------------------

create table if not exists public.fin_budget_lines (
  residential_id uuid not null references public.residentials(id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  category_id uuid not null references public.fin_categories(id) on delete cascade,
  amount numeric(12,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (residential_id, period, category_id)
);

create index if not exists idx_fin_budget_lines_category on public.fin_budget_lines (category_id);

drop trigger if exists update_fin_budget_lines_updated_at on public.fin_budget_lines;
create trigger update_fin_budget_lines_updated_at
before update on public.fin_budget_lines
for each row execute function public.update_updated_at_column();

alter table public.fin_budget_lines enable row level security;
grant select on public.fin_budget_lines to authenticated;

drop policy if exists "fin_budget_lines: select" on public.fin_budget_lines;
create policy "fin_budget_lines: select" on public.fin_budget_lines
  for select to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id));

-- Sets (or clears, when _amount is null) the budget of a category for a month.
-- _apply_to_year writes the same amount to all twelve months of that year.
create or replace function public.fin_set_budget(
  _residential_id uuid,
  _category_id uuid,
  _period date,
  _amount numeric,
  _apply_to_year boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', _period)::date;
  v_from date;
  v_to date;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if not exists (
    select 1 from public.fin_categories c where c.id = _category_id and c.residential_id = _residential_id
  ) then
    raise exception 'invalid category';
  end if;
  if _amount is not null and _amount < 0 then
    raise exception 'amount must not be negative';
  end if;

  if _apply_to_year then
    v_from := date_trunc('year', v_month)::date;
    v_to := (v_from + interval '11 months')::date;
  else
    v_from := v_month;
    v_to := v_month;
  end if;

  if _amount is null then
    delete from public.fin_budget_lines
    where residential_id = _residential_id and category_id = _category_id
      and period between v_from and v_to;
  else
    insert into public.fin_budget_lines (residential_id, period, category_id, amount)
    select _residential_id, gs::date, _category_id, round(_amount, 2)
    from generate_series(v_from, v_to, interval '1 month') gs
    on conflict (residential_id, period, category_id) do update set amount = excluded.amount;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Cash flow
-- ----------------------------------------------------------------------------

create or replace function public.fin_cash_flow(_residential_id uuid, _from date, _to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_months jsonb;
  v_accounts jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  with tx as (
    select t.occurred_on, t.kind, t.direction, t.amount, a.currency
    from public.fin_transactions t
    join public.fin_accounts a on a.id = t.account_id
    where t.residential_id = _residential_id and t.status = 'posted'
      and t.occurred_on >= a.opening_date and t.occurred_on between _from and _to
  ),
  months as (
    select gs::date as period, c.currency
    from generate_series(date_trunc('month', _from)::date, date_trunc('month', _to)::date, interval '1 month') gs
    cross join (select distinct currency from public.fin_accounts where residential_id = _residential_id) c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'period', g.period, 'currency', g.currency,
    'income', g.income, 'expense', g.expense, 'adjustments', g.adjustments
  ) order by g.period, g.currency), '[]'::jsonb)
  into v_months
  from (
    select
      m.period, m.currency,
      coalesce(sum(t.amount) filter (where t.kind = 'income'), 0) as income,
      coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0) as expense,
      coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end) filter (where t.kind = 'adjustment'), 0) as adjustments
    from months m
    left join tx t on t.currency = m.currency and date_trunc('month', t.occurred_on)::date = m.period
    group by m.period, m.currency
  ) g;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.currency, r.name), '[]'::jsonb)
  into v_accounts
  from (
    select
      a.id, a.name, a.type, a.currency, a.is_active,
      a.opening_balance + coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end)
        filter (where t.occurred_on >= a.opening_date and t.occurred_on < _from), 0) as opening,
      coalesce(sum(t.amount) filter (where t.kind = 'income' and t.occurred_on >= greatest(_from, a.opening_date) and t.occurred_on <= _to), 0) as income,
      coalesce(sum(t.amount) filter (where t.kind = 'expense' and t.occurred_on >= greatest(_from, a.opening_date) and t.occurred_on <= _to), 0) as expense,
      coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end)
        filter (where t.kind = 'adjustment' and t.occurred_on >= greatest(_from, a.opening_date) and t.occurred_on <= _to), 0) as adjustments,
      coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end)
        filter (where t.kind = 'transfer' and t.occurred_on >= greatest(_from, a.opening_date) and t.occurred_on <= _to), 0) as transfers,
      a.opening_balance + coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end)
        filter (where t.occurred_on >= a.opening_date and t.occurred_on <= _to), 0) as closing
    from public.fin_accounts a
    left join public.fin_transactions t on t.account_id = a.id and t.status = 'posted'
    where a.residential_id = _residential_id
    group by a.id
  ) r;

  return jsonb_build_object('months', v_months, 'accounts', v_accounts);
end;
$$;

-- ----------------------------------------------------------------------------
-- Income statement
-- ----------------------------------------------------------------------------

create or replace function public.fin_income_statement(_residential_id uuid, _from date, _to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  with src as (
    select t.kind, t.direction, t.amount, t.category_id, a.currency
    from public.fin_transactions t
    join public.fin_accounts a on a.id = t.account_id
    where t.residential_id = _residential_id and t.status = 'posted'
      and t.kind in ('income', 'expense', 'adjustment')
      and t.occurred_on >= a.opening_date and t.occurred_on between _from and _to
  ),
  lines as (
    select kind, category_id, currency, sum(amount) as total, count(*) as cnt
    from src where kind in ('income', 'expense')
    group by kind, category_id, currency
  ),
  totals as (
    select currency,
      coalesce(sum(amount) filter (where kind = 'income'), 0) as income,
      coalesce(sum(amount) filter (where kind = 'expense'), 0) as expense,
      coalesce(sum(case when direction = 'in' then amount else -amount end) filter (where kind = 'adjustment'), 0) as adjustments
    from src group by currency
  )
  select jsonb_build_object(
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', l.kind, 'category_id', l.category_id, 'currency', l.currency, 'total', l.total, 'count', l.cnt
      ) order by l.kind, l.total desc) from lines l
    ), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'currency', t.currency, 'income', t.income, 'expense', t.expense, 'adjustments', t.adjustments,
        'result', t.income - t.expense + t.adjustments
      ) order by t.currency) from totals t
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- ----------------------------------------------------------------------------
-- Budget vs actual
-- ----------------------------------------------------------------------------

create or replace function public.fin_budget_vs_actual(_residential_id uuid, _year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_currency text;
  v_first date := make_date(_year, 1, 1);
  v_last date := make_date(_year, 12, 31);
  v_rows jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  select s.currency into v_currency from public.fin_settings s where s.residential_id = _residential_id;
  if v_currency is null then
    return jsonb_build_object('currency', null, 'rows', '[]'::jsonb);
  end if;

  with budget as (
    select b.category_id, extract(month from b.period)::int as m, b.amount
    from public.fin_budget_lines b
    where b.residential_id = _residential_id and b.period between v_first and v_last
  ),
  actual as (
    select t.category_id, extract(month from t.occurred_on)::int as m, sum(t.amount) as amount
    from public.fin_transactions t
    join public.fin_accounts a on a.id = t.account_id
    where t.residential_id = _residential_id and t.status = 'posted'
      and t.kind in ('income', 'expense') and t.category_id is not null
      and a.currency = v_currency
      and t.occurred_on >= a.opening_date and t.occurred_on between v_first and v_last
    group by t.category_id, extract(month from t.occurred_on)
  ),
  cats as (
    select category_id from budget union select category_id from actual
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'category_id', c.id,
    'kind', c.kind,
    'months', (
      select jsonb_agg(jsonb_build_object(
        'month', g,
        'budget', coalesce((select sum(b.amount) from budget b where b.category_id = c.id and b.m = g), 0),
        'actual', coalesce((select sum(x.amount) from actual x where x.category_id = c.id and x.m = g), 0)
      ) order by g)
      from generate_series(1, 12) g
    )
  ) order by c.kind desc, c.sort_order, c.name), '[]'::jsonb)
  into v_rows
  from cats
  join public.fin_categories c on c.id = cats.category_id;

  return jsonb_build_object('currency', v_currency, 'rows', v_rows);
end;
$$;

-- ----------------------------------------------------------------------------
-- Petty cash summary
-- ----------------------------------------------------------------------------

create or replace function public.fin_petty_cash_summary(_account_id uuid, _from date, _to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
  v_balance numeric;
  v_spent numeric;
  v_topups numeric;
  v_by_category jsonb;
  v_counts jsonb;
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found or not (public.is_platform_admin() or public.is_residential_admin(a.residential_id)) then
    raise exception 'not authorized';
  end if;
  if a.type <> 'petty_cash' then
    raise exception 'not a petty cash account';
  end if;

  select b.balance into v_balance from public.v_fin_account_balances b where b.id = a.id;

  select coalesce(sum(t.amount), 0) into v_spent
  from public.fin_transactions t
  where t.account_id = a.id and t.status = 'posted' and t.kind = 'expense'
    and t.occurred_on >= a.opening_date and t.occurred_on between _from and _to;

  select coalesce(sum(t.amount), 0) into v_topups
  from public.fin_transactions t
  where t.account_id = a.id and t.status = 'posted' and t.is_replenishment and t.direction = 'in'
    and t.occurred_on >= a.opening_date and t.occurred_on between _from and _to;

  select coalesce(jsonb_agg(jsonb_build_object('category_id', q.category_id, 'total', q.total, 'count', q.cnt)
           order by q.total desc), '[]'::jsonb)
  into v_by_category
  from (
    select t.category_id, sum(t.amount) as total, count(*) as cnt
    from public.fin_transactions t
    where t.account_id = a.id and t.status = 'posted' and t.kind = 'expense'
      and t.occurred_on >= a.opening_date and t.occurred_on between _from and _to
    group by t.category_id
  ) q;

  select coalesce(jsonb_agg(jsonb_build_object(
    'counted_on', c.counted_on, 'expected', c.expected_amount,
    'counted', c.counted_amount, 'difference', c.difference
  ) order by c.counted_on desc, c.created_at desc), '[]'::jsonb)
  into v_counts
  from public.fin_cash_counts c
  where c.account_id = a.id and c.counted_on between _from and _to;

  return jsonb_build_object(
    'currency', a.currency,
    'float_amount', a.float_amount,
    'balance', v_balance,
    'spent', v_spent,
    'replenished', v_topups,
    'by_category', v_by_category,
    'cash_counts', v_counts
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Overview for the home screen: total balance and this month's result,
-- with "this month" taken in the residential's own timezone.
-- ----------------------------------------------------------------------------

create or replace function public.fin_overview(_residential_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone public.residential_timezone(_residential_id))::date;
  v_from date := date_trunc('month', (now() at time zone public.residential_timezone(_residential_id)))::date;
  v_rows jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.fin_settings s where s.residential_id = _residential_id) then
    return jsonb_build_object('active', false);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'currency', q.currency,
    'balance', q.balance,
    'month_income', q.month_income,
    'month_expense', q.month_expense
  ) order by q.currency), '[]'::jsonb)
  into v_rows
  from (
    select
      a.currency,
      sum(b.balance) filter (where a.is_active) as balance,
      coalesce((
        select sum(t.amount) from public.fin_transactions t
        join public.fin_accounts ta on ta.id = t.account_id
        where t.residential_id = _residential_id and t.status = 'posted' and t.kind = 'income'
          and ta.currency = a.currency and t.occurred_on >= ta.opening_date
          and t.occurred_on between v_from and v_today
      ), 0) as month_income,
      coalesce((
        select sum(t.amount) from public.fin_transactions t
        join public.fin_accounts ta on ta.id = t.account_id
        where t.residential_id = _residential_id and t.status = 'posted' and t.kind = 'expense'
          and ta.currency = a.currency and t.occurred_on >= ta.opening_date
          and t.occurred_on between v_from and v_today
      ), 0) as month_expense
    from public.fin_accounts a
    join public.v_fin_account_balances b on b.id = a.id
    where a.residential_id = _residential_id
    group by a.currency
  ) q;

  return jsonb_build_object('active', true, 'month_start', v_from, 'currencies', v_rows);
end;
$$;

-- ----------------------------------------------------------------------------
-- Grants
-- ----------------------------------------------------------------------------

revoke all on function public.fin_set_budget(uuid, uuid, date, numeric, boolean) from public, anon;
revoke all on function public.fin_cash_flow(uuid, date, date) from public, anon;
revoke all on function public.fin_income_statement(uuid, date, date) from public, anon;
revoke all on function public.fin_budget_vs_actual(uuid, integer) from public, anon;
revoke all on function public.fin_petty_cash_summary(uuid, date, date) from public, anon;
revoke all on function public.fin_overview(uuid) from public, anon;

grant execute on function public.fin_set_budget(uuid, uuid, date, numeric, boolean) to authenticated;
grant execute on function public.fin_cash_flow(uuid, date, date) to authenticated;
grant execute on function public.fin_income_statement(uuid, date, date) to authenticated;
grant execute on function public.fin_budget_vs_actual(uuid, integer) to authenticated;
grant execute on function public.fin_petty_cash_summary(uuid, date, date) to authenticated;
grant execute on function public.fin_overview(uuid) to authenticated;
