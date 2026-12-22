-- Finance Phase 5b: accounts payable.
--
-- A supplier's invoice is registered when it arrives and paid later. The expense
-- only enters the ledger when it is PAID (cash basis, like everything else in
-- finance), so open bills never touch balances, reports or budgets: they are a
-- list of what is owed, with due dates.
--
-- Paying goes through fin_record_expense, so it enforces the same rules as any
-- expense (funds available, petty cash limit, active category and supplier).
-- Voiding that payment from Expenses puts the bill back to "open".

create table if not exists public.fin_bills (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  payee_id uuid not null references public.fin_payees(id) on delete restrict,
  category_id uuid not null references public.fin_categories(id) on delete restrict,
  currency text not null,
  amount numeric(12,2) not null check (amount > 0),
  issued_on date not null,
  due_on date not null,
  reference text,
  description text not null default '',
  notes text,
  status text not null default 'open' check (status in ('open', 'paid', 'voided')),
  paid_on date,
  paid_transaction_id uuid unique references public.fin_transactions(id),
  voided_at timestamptz,
  voided_by uuid references public.profiles(user_id) on delete set null,
  void_reason text,
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_bills_due_after_issue check (due_on >= issued_on),
  constraint fin_bills_paid_fields check ((status = 'paid') = (paid_transaction_id is not null and paid_on is not null)),
  constraint fin_bills_void_fields check ((status = 'voided') = (voided_at is not null))
);

create index if not exists idx_fin_bills_residential_status_due on public.fin_bills (residential_id, status, due_on);
create index if not exists idx_fin_bills_payee on public.fin_bills (payee_id);

alter table public.fin_bills enable row level security;

drop policy if exists "fin_bills: select" on public.fin_bills;
create policy "fin_bills: select" on public.fin_bills
  for select to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id));

drop policy if exists "fin_bills: insert" on public.fin_bills;
create policy "fin_bills: insert" on public.fin_bills
  for insert to authenticated
  with check (public.is_platform_admin() or public.is_residential_admin(residential_id));

drop policy if exists "fin_bills: update" on public.fin_bills;
create policy "fin_bills: update" on public.fin_bills
  for update to authenticated
  using (public.is_platform_admin() or public.is_residential_admin(residential_id))
  with check (public.is_platform_admin() or public.is_residential_admin(residential_id));

grant select, insert, update on public.fin_bills to authenticated;

-- Rules that must hold whoever writes: a bill is born open, takes the
-- residential's currency, references a live supplier and expense category of
-- the same residential, and only the RPCs below may change its status.
create or replace function public.fin_validate_bill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_currency text;
  p public.fin_payees%rowtype;
  c public.fin_categories%rowtype;
  v_rpc boolean := coalesce(current_setting('app.fin_bill_rpc', true), '') = '1';
begin
  if tg_op = 'INSERT' then
    select currency into v_currency from public.fin_settings where residential_id = new.residential_id;
    if v_currency is null then
      raise exception 'finance is not active for this residential';
    end if;
    new.currency := v_currency;
    new.created_by := coalesce(new.created_by, auth.uid());
    if new.status <> 'open' or new.paid_on is not null or new.paid_transaction_id is not null then
      raise exception 'a bill is created open';
    end if;
  else
    if new.residential_id <> old.residential_id then
      raise exception 'a bill cannot change residential';
    end if;
    if not v_rpc then
      if new.status is distinct from old.status
         or new.paid_on is distinct from old.paid_on
         or new.paid_transaction_id is distinct from old.paid_transaction_id
         or new.voided_at is distinct from old.voided_at
         or new.void_reason is distinct from old.void_reason then
        raise exception 'bill status can only change by paying or voiding it';
      end if;
      if old.status <> 'open' then
        raise exception 'only open bills can be edited';
      end if;
      if new.currency is distinct from old.currency then
        raise exception 'currency of a bill cannot change';
      end if;
    end if;
  end if;

  if not v_rpc and (tg_op = 'INSERT' or new.payee_id is distinct from old.payee_id) then
    select * into p from public.fin_payees where id = new.payee_id;
    if not found or p.residential_id <> new.residential_id then
      raise exception 'invalid supplier';
    end if;
    if not p.is_active then
      raise exception 'supplier is inactive';
    end if;
  end if;

  if not v_rpc and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id) then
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

drop trigger if exists fin_validate_bill on public.fin_bills;
create trigger fin_validate_bill
  before insert or update on public.fin_bills
  for each row execute function public.fin_validate_bill();

drop trigger if exists update_fin_bills_updated_at on public.fin_bills;
create trigger update_fin_bills_updated_at
  before update on public.fin_bills
  for each row execute function public.update_updated_at_column();

drop trigger if exists audit_fin_bills on public.fin_bills;
create trigger audit_fin_bills
  after insert or update or delete on public.fin_bills
  for each row execute function public.log_audit_event();

-- Pay a bill: records the expense in the chosen account and marks the bill paid,
-- atomically. Returns the id of the expense.
create or replace function public.fin_pay_bill(
  _bill_id uuid,
  _account_id uuid,
  _paid_on date,
  _payment_method text default null,
  _reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.fin_bills%rowtype;
  a public.fin_accounts%rowtype;
  v_tx uuid;
begin
  select * into b from public.fin_bills where id = _bill_id for update;
  if not found then
    raise exception 'bill not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(b.residential_id)) then
    raise exception 'not authorized';
  end if;
  if b.status <> 'open' then
    raise exception 'bill is not open';
  end if;

  select * into a from public.fin_accounts where id = _account_id;
  if not found or a.residential_id <> b.residential_id then
    raise exception 'account not found';
  end if;
  if a.currency <> b.currency then
    raise exception 'account currency does not match the bill';
  end if;

  v_tx := public.fin_record_expense(
    _account_id, b.amount, _paid_on, b.category_id, b.payee_id,
    nullif(trim(b.description), ''), coalesce(nullif(trim(_reference), ''), b.reference), _payment_method
  );

  perform set_config('app.fin_bill_rpc', '1', true);
  update public.fin_bills
  set status = 'paid', paid_on = _paid_on, paid_transaction_id = v_tx
  where id = b.id;
  perform set_config('app.fin_bill_rpc', '', true);
  return v_tx;
end;
$$;

-- Void an open bill (entered by mistake, disputed, cancelled by the supplier).
create or replace function public.fin_void_bill(_bill_id uuid, _reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.fin_bills%rowtype;
begin
  select * into b from public.fin_bills where id = _bill_id for update;
  if not found then
    raise exception 'bill not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(b.residential_id)) then
    raise exception 'not authorized';
  end if;
  if b.status = 'voided' then
    return;
  end if;
  if b.status = 'paid' then
    raise exception 'a paid bill cannot be voided; void its payment from Expenses';
  end if;
  if nullif(trim(coalesce(_reason, '')), '') is null then
    raise exception 'a reason is required';
  end if;

  perform set_config('app.fin_bill_rpc', '1', true);
  update public.fin_bills
  set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = trim(_reason)
  where id = b.id;
  perform set_config('app.fin_bill_rpc', '', true);
end;
$$;

-- If the expense that paid a bill is voided (from Expenses or the account
-- statement), the bill is owed again.
create or replace function public.fin_reopen_bill_on_void()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'posted' and new.status = 'voided' then
    perform set_config('app.fin_bill_rpc', '1', true);
    update public.fin_bills
    set status = 'open', paid_on = null, paid_transaction_id = null
    where paid_transaction_id = new.id;
    perform set_config('app.fin_bill_rpc', '', true);
  end if;
  return new;
end;
$$;

drop trigger if exists fin_reopen_bill_on_void on public.fin_transactions;
create trigger fin_reopen_bill_on_void
  after update of status on public.fin_transactions
  for each row execute function public.fin_reopen_bill_on_void();

-- What is owed: totals for the dashboard cards. "Today" is the residential's own.
create or replace function public.fin_bills_summary(_residential_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date;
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
  v_today := (now() at time zone public.residential_timezone(_residential_id))::date;

  select jsonb_build_object(
    'active', true,
    'currency', v_currency,
    'today', v_today,
    'open_count', count(*) filter (where status = 'open'),
    'open_total', coalesce(sum(amount) filter (where status = 'open'), 0),
    'overdue_count', count(*) filter (where status = 'open' and due_on < v_today),
    'overdue_total', coalesce(sum(amount) filter (where status = 'open' and due_on < v_today), 0),
    'due_week_count', count(*) filter (where status = 'open' and due_on between v_today and v_today + 7),
    'due_week_total', coalesce(sum(amount) filter (where status = 'open' and due_on between v_today and v_today + 7), 0)
  ) into v
  from public.fin_bills
  where residential_id = _residential_id;
  return v;
end;
$$;

-- A supplier or category with bills can no longer be deleted (the foreign keys
-- would fail with a raw error); tell the admin to deactivate it instead.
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
     or exists (select 1 from public.fin_bills b where b.payee_id = p.id) then
    raise exception 'supplier is in use';
  end if;

  delete from public.fin_payees where id = p.id;
end;
$$;

revoke all on function public.fin_pay_bill(uuid, uuid, date, text, text) from public, anon;
revoke all on function public.fin_void_bill(uuid, text) from public, anon;
revoke all on function public.fin_bills_summary(uuid) from public, anon;
revoke all on function public.fin_delete_category(uuid) from public, anon;
revoke all on function public.fin_delete_payee(uuid) from public, anon;
grant execute on function public.fin_pay_bill(uuid, uuid, date, text, text) to authenticated;
grant execute on function public.fin_void_bill(uuid, text) to authenticated;
grant execute on function public.fin_bills_summary(uuid) to authenticated;
grant execute on function public.fin_delete_category(uuid) to authenticated;
grant execute on function public.fin_delete_payee(uuid) to authenticated;
