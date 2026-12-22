-- Finance Phase 5c: recurring expenses.
--
-- A template ("payroll, $850, day 5 of every month") that produces a PENDING
-- bill (Phase 5b) each month. Nothing is paid automatically: the admin
-- generates the month's bills with one click, adjusts any amount that varies
-- (utilities), and pays each one. Generating twice never duplicates: a bill
-- is unique per (template, month).

create table if not exists public.fin_recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  payee_id uuid not null references public.fin_payees(id) on delete restrict,
  category_id uuid not null references public.fin_categories(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  description text not null default '',
  day_of_month smallint not null check (day_of_month between 1 and 31),
  start_on date not null,
  end_on date,
  is_active boolean not null default true,
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_recurring_end_after_start check (end_on is null or end_on >= start_on)
);

create index if not exists idx_fin_recurring_residential on public.fin_recurring_expenses (residential_id, is_active);

alter table public.fin_bills
  add column if not exists recurring_id uuid references public.fin_recurring_expenses(id) on delete set null,
  add column if not exists period date;

alter table public.fin_bills drop constraint if exists fin_bills_recurring_period;
alter table public.fin_bills
  add constraint fin_bills_recurring_period check ((recurring_id is null) or period is not null);

-- One bill per template and month (a template deleted later keeps its bills, unlinked).
create unique index if not exists uq_fin_bills_recurring_period
  on public.fin_bills (recurring_id, period) where recurring_id is not null;

alter table public.fin_recurring_expenses enable row level security;

drop policy if exists "fin_recurring: select" on public.fin_recurring_expenses;
create policy "fin_recurring: select" on public.fin_recurring_expenses
  for select to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id));
drop policy if exists "fin_recurring: insert" on public.fin_recurring_expenses;
create policy "fin_recurring: insert" on public.fin_recurring_expenses
  for insert to authenticated
  with check (public.is_platform_admin() or public.is_residential_admin(residential_id));
drop policy if exists "fin_recurring: update" on public.fin_recurring_expenses;
create policy "fin_recurring: update" on public.fin_recurring_expenses
  for update to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id))
  with check (public.is_platform_admin() or public.is_residential_admin(residential_id));
drop policy if exists "fin_recurring: delete" on public.fin_recurring_expenses;
create policy "fin_recurring: delete" on public.fin_recurring_expenses
  for delete to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id));

grant select, insert, update, delete on public.fin_recurring_expenses to authenticated;

create or replace function public.fin_validate_recurring()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.fin_payees%rowtype;
  c public.fin_categories%rowtype;
begin
  if tg_op = 'UPDATE' and new.residential_id <> old.residential_id then
    raise exception 'a template cannot change residential';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;

  if tg_op = 'INSERT' or new.payee_id is distinct from old.payee_id then
    select * into p from public.fin_payees where id = new.payee_id;
    if not found or p.residential_id <> new.residential_id then
      raise exception 'invalid supplier';
    end if;
    if not p.is_active then
      raise exception 'supplier is inactive';
    end if;
  end if;
  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id then
    select * into c from public.fin_categories where id = new.category_id;
    if not found or c.residential_id <> new.residential_id or c.kind <> 'expense' then
      raise exception 'invalid expense category';
    end if;
    if not c.is_active then
      raise exception 'category is inactive';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fin_validate_recurring on public.fin_recurring_expenses;
create trigger fin_validate_recurring
  before insert or update on public.fin_recurring_expenses
  for each row execute function public.fin_validate_recurring();

drop trigger if exists update_fin_recurring_updated_at on public.fin_recurring_expenses;
create trigger update_fin_recurring_updated_at
  before update on public.fin_recurring_expenses
  for each row execute function public.update_updated_at_column();

drop trigger if exists audit_fin_recurring on public.fin_recurring_expenses;
create trigger audit_fin_recurring
  after insert or update or delete on public.fin_recurring_expenses
  for each row execute function public.log_audit_event();

-- Creates the pending bills of one month (this one or the next, by the
-- residential's own calendar). Idempotent. Templates whose supplier or
-- category was deactivated are skipped and counted, never failed.
create or replace function public.fin_generate_recurring(_residential_id uuid, _month date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date;
  v_month date;
  v_this date;
  v_last_day date;
  r record;
  v_due date;
  v_created int := 0;
  v_skipped int := 0;
  v_rows int;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.fin_settings where residential_id = _residential_id) then
    raise exception 'finance is not active for this residential';
  end if;
  if _month is null then
    raise exception 'month is required';
  end if;

  v_today := (now() at time zone public.residential_timezone(_residential_id))::date;
  v_this := date_trunc('month', v_today)::date;
  v_month := date_trunc('month', _month)::date;
  if v_month < v_this or v_month > (v_this + interval '1 month')::date then
    raise exception 'only this month or the next can be generated';
  end if;
  v_last_day := (v_month + interval '1 month - 1 day')::date;

  for r in
    select t.*, (p.is_active and c.is_active) as usable
    from public.fin_recurring_expenses t
    join public.fin_payees p on p.id = t.payee_id
    join public.fin_categories c on c.id = t.category_id
    where t.residential_id = _residential_id and t.is_active
    order by t.created_at
  loop
    v_due := least(v_month + (r.day_of_month - 1), v_last_day);
    if v_due < r.start_on or (r.end_on is not null and v_due > r.end_on) then
      continue;
    end if;
    if not r.usable then
      if not exists (select 1 from public.fin_bills b where b.recurring_id = r.id and b.period = v_month) then
        v_skipped := v_skipped + 1;
      end if;
      continue;
    end if;

    insert into public.fin_bills (residential_id, payee_id, category_id, amount, issued_on, due_on, description, recurring_id, period)
    values (r.residential_id, r.payee_id, r.category_id, r.amount, v_due, v_due, r.description, r.id, v_month)
    on conflict (recurring_id, period) where recurring_id is not null do nothing;
    get diagnostics v_rows = row_count;
    v_created := v_created + v_rows;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped);
end;
$$;

-- Suppliers and categories used by a template can't be deleted either.
create or replace function public.fin_delete_category(_category_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.fin_categories%rowtype;
begin
  select * into c from public.fin_categories where id = _category_id;
  if not found then
    raise exception 'category not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(c.residential_id)) then
    raise exception 'not authorized';
  end if;
  if c.system_key is not null then
    raise exception 'system categories cannot be deleted';
  end if;
  if exists (select 1 from public.fin_transactions t where t.category_id = c.id)
     or exists (select 1 from public.fin_bills b where b.category_id = c.id)
     or exists (select 1 from public.fin_recurring_expenses r where r.category_id = c.id)
     or exists (select 1 from public.charges ch where ch.fin_category_id = c.id) then
    raise exception 'category is in use';
  end if;

  delete from public.fin_categories where id = c.id;
end;
$$;

create or replace function public.fin_delete_payee(_payee_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.fin_payees%rowtype;
begin
  select * into p from public.fin_payees where id = _payee_id;
  if not found then
    raise exception 'supplier not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(p.residential_id)) then
    raise exception 'not authorized';
  end if;
  if exists (select 1 from public.fin_transactions t where t.payee_id = p.id)
     or exists (select 1 from public.fin_bills b where b.payee_id = p.id)
     or exists (select 1 from public.fin_recurring_expenses r where r.payee_id = p.id) then
    raise exception 'supplier is in use';
  end if;

  delete from public.fin_payees where id = p.id;
end;
$$;

revoke all on function public.fin_generate_recurring(uuid, date) from public, anon;
revoke all on function public.fin_delete_category(uuid) from public, anon;
revoke all on function public.fin_delete_payee(uuid) from public, anon;
grant execute on function public.fin_generate_recurring(uuid, date) to authenticated;
grant execute on function public.fin_delete_category(uuid) to authenticated;
grant execute on function public.fin_delete_payee(uuid) to authenticated;
