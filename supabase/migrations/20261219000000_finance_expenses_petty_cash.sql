-- gates-admin: finance phase 2 — expenses, suppliers, petty cash, receipts.
--
--   * fin_payees           suppliers/beneficiaries of each residential (separate from the
--                          visitors' `providers` catalog)
--   * fin_transactions.payee_id
--   * fin_attachments      receipts for a movement (private bucket `finance-receipts`)
--   * fin_cash_counts      petty-cash counts (arqueos), optionally adjusting the difference
--   * fin_record_expense / fin_record_cash_count / fin_expense_list / fin_list_members
--   * category rules       seeded categories can be deactivated but not renamed
--
-- Same principles as phase 1: nothing is deleted, every write goes through a
-- SECURITY DEFINER function with its own checks, admin-only access.

-- ----------------------------------------------------------------------------
-- Suppliers / beneficiaries
-- ----------------------------------------------------------------------------

create table if not exists public.fin_payees (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'supplier' check (kind in ('supplier', 'employee', 'utility', 'contractor', 'other')),
  tax_id text,
  phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (residential_id, name)
);
create index if not exists idx_fin_payees_residential on public.fin_payees (residential_id);

alter table public.fin_transactions
  add column if not exists payee_id uuid references public.fin_payees(id) on delete set null;
create index if not exists idx_fin_transactions_payee on public.fin_transactions (payee_id) where payee_id is not null;

-- ----------------------------------------------------------------------------
-- Receipts
-- ----------------------------------------------------------------------------

create table if not exists public.fin_attachments (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  transaction_id uuid not null references public.fin_transactions(id),
  -- Bucket `finance-receipts`, path "{residential_id}/{transaction_id}/{file}".
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes integer check (size_bytes is null or size_bytes >= 0),
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_fin_attachments_transaction on public.fin_attachments (transaction_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'finance-receipts',
  'finance-receipts',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- Cash counts
-- ----------------------------------------------------------------------------

create table if not exists public.fin_cash_counts (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  account_id uuid not null references public.fin_accounts(id),
  counted_on date not null,
  expected_amount numeric(12,2) not null,
  counted_amount numeric(12,2) not null check (counted_amount >= 0),
  difference numeric(12,2) generated always as (counted_amount - expected_amount) stored,
  notes text,
  adjustment_tx_id uuid references public.fin_transactions(id),
  counted_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_fin_cash_counts_account on public.fin_cash_counts (account_id, counted_on desc);

-- ----------------------------------------------------------------------------
-- Category rules: a seeded category keeps its name and key (the UI translates
-- it from the key); a category with movements keeps its kind.
-- ----------------------------------------------------------------------------

create or replace function public.fin_validate_category()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.residential_id <> old.residential_id then
      raise exception 'category cannot change residential';
    end if;
    if old.system_key is not null
       and (new.name is distinct from old.name or new.system_key is distinct from old.system_key
            or new.kind is distinct from old.kind) then
      raise exception 'system categories cannot be renamed';
    end if;
    if new.kind is distinct from old.kind
       and exists (select 1 from public.fin_transactions where category_id = new.id) then
      raise exception 'category kind cannot change once it has movements';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fin_categories_validate on public.fin_categories;
create trigger fin_categories_validate
before insert or update on public.fin_categories
for each row execute function public.fin_validate_category();

-- ----------------------------------------------------------------------------
-- Record an expense
-- ----------------------------------------------------------------------------

create or replace function public.fin_record_expense(
  _account_id uuid,
  _amount numeric,
  _date date,
  _category_id uuid,
  _payee_id uuid default null,
  _description text default null,
  _reference text default null,
  _payment_method text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
  c public.fin_categories%rowtype;
  p public.fin_payees%rowtype;
  v_id uuid;
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found then
    raise exception 'account not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(a.residential_id)) then
    raise exception 'not authorized';
  end if;
  if _amount is null or _amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if _date is null then
    raise exception 'date is required';
  end if;
  if _payment_method is not null and _payment_method not in ('cash', 'transfer', 'check', 'card', 'other') then
    raise exception 'invalid payment method';
  end if;

  select * into c from public.fin_categories where id = _category_id;
  if not found or c.residential_id <> a.residential_id or c.kind <> 'expense' then
    raise exception 'invalid expense category';
  end if;
  if not c.is_active then
    raise exception 'category is inactive';
  end if;

  if _payee_id is not null then
    select * into p from public.fin_payees where id = _payee_id;
    if not found or p.residential_id <> a.residential_id then
      raise exception 'invalid supplier';
    end if;
    if not p.is_active then
      raise exception 'supplier is inactive';
    end if;
  end if;

  if a.type = 'petty_cash' and a.max_expense is not null and _amount > a.max_expense then
    raise exception 'amount exceeds the petty cash limit per expense (%)', a.max_expense;
  end if;

  -- Same funds rule as transfers: never spend money the account doesn't have.
  perform pg_advisory_xact_lock(hashtext(a.id::text));
  if public._fin_min_balance(a.id, _date, -_amount) < 0 then
    raise exception 'insufficient funds in the source account';
  end if;

  insert into public.fin_transactions (
    residential_id, account_id, direction, kind, amount, occurred_on,
    category_id, payee_id, description, reference, payment_method, created_by
  ) values (
    a.residential_id, a.id, 'out', 'expense', _amount, _date,
    c.id, p.id, coalesce(trim(_description), ''), nullif(trim(coalesce(_reference, '')), ''),
    _payment_method, auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Cash count (arqueo)
-- ----------------------------------------------------------------------------

create or replace function public.fin_record_cash_count(
  _account_id uuid,
  _counted_amount numeric,
  _counted_on date,
  _notes text default null,
  _adjust boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
  v_expected numeric;
  v_diff numeric;
  v_count uuid := gen_random_uuid();
  v_tx uuid;
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found then
    raise exception 'account not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(a.residential_id)) then
    raise exception 'not authorized';
  end if;
  if a.type not in ('petty_cash', 'cash') then
    raise exception 'cash counts are only for cash accounts';
  end if;
  if _counted_amount is null or _counted_amount < 0 then
    raise exception 'counted amount must be zero or more';
  end if;
  if _counted_on is null or _counted_on < a.opening_date then
    raise exception 'invalid count date';
  end if;

  perform pg_advisory_xact_lock(hashtext(a.id::text));

  select a.opening_balance + coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end), 0)
    into v_expected
  from public.fin_transactions t
  where t.account_id = a.id and t.status = 'posted'
    and t.occurred_on >= a.opening_date and t.occurred_on <= _counted_on;

  v_diff := _counted_amount - v_expected;

  insert into public.fin_cash_counts (id, residential_id, account_id, counted_on, expected_amount, counted_amount, notes, counted_by)
  values (v_count, a.residential_id, a.id, _counted_on, v_expected, _counted_amount, nullif(trim(coalesce(_notes, '')), ''), auth.uid());

  if _adjust and v_diff <> 0 then
    insert into public.fin_transactions (
      residential_id, account_id, direction, kind, amount, occurred_on,
      description, source, source_id, created_by
    ) values (
      a.residential_id, a.id, case when v_diff > 0 then 'in' else 'out' end, 'adjustment', abs(v_diff), _counted_on,
      '', 'cash_count', v_count, auth.uid()
    )
    returning id into v_tx;
    update public.fin_cash_counts set adjustment_tx_id = v_tx where id = v_count;
  end if;

  return jsonb_build_object(
    'id', v_count,
    'expected_amount', v_expected,
    'counted_amount', _counted_amount,
    'difference', v_diff,
    'adjustment_tx_id', v_tx
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Expense list (all accounts) with names, receipts count and totals
-- ----------------------------------------------------------------------------

create or replace function public.fin_expense_list(
  _residential_id uuid,
  _from date,
  _to date,
  _account_id uuid default null,
  _category_id uuid default null,
  _payee_id uuid default null,
  _limit integer default 500
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
  v_totals jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.occurred_on desc, r.created_at desc, r.id desc), '[]'::jsonb)
    into v_rows
  from (
    select
      t.id, t.occurred_on, t.created_at, t.amount, t.description, t.reference, t.payment_method,
      t.status, t.void_reason, t.voided_at,
      public._fin_person_name(t.created_by) as created_by_name,
      public._fin_person_name(t.voided_by) as voided_by_name,
      t.account_id, a.name as account_name, a.type as account_type, a.currency,
      t.category_id, t.payee_id, py.name as payee_name,
      (select count(*) from public.fin_attachments fa where fa.transaction_id = t.id)::int as attachment_count
    from public.fin_transactions t
    join public.fin_accounts a on a.id = t.account_id
    left join public.fin_payees py on py.id = t.payee_id
    where t.residential_id = _residential_id
      and t.kind = 'expense'
      and t.occurred_on between _from and _to
      and (_account_id is null or t.account_id = _account_id)
      and (_category_id is null or t.category_id = _category_id)
      and (_payee_id is null or t.payee_id = _payee_id)
    order by t.occurred_on desc, t.created_at desc, t.id desc
    limit greatest(1, least(coalesce(_limit, 500), 2000))
  ) r;

  select coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'total', q.total, 'count', q.cnt)), '[]'::jsonb)
    into v_totals
  from (
    select a.currency, sum(t.amount) as total, count(*) as cnt
    from public.fin_transactions t
    join public.fin_accounts a on a.id = t.account_id
    where t.residential_id = _residential_id
      and t.kind = 'expense' and t.status = 'posted'
      and t.occurred_on between _from and _to
      and (_account_id is null or t.account_id = _account_id)
      and (_category_id is null or t.category_id = _category_id)
      and (_payee_id is null or t.payee_id = _payee_id)
    group by a.currency
  ) q;

  return jsonb_build_object('rows', v_rows, 'totals', v_totals);
end;
$$;

-- Members of the residential (for choosing a petty-cash custodian).
create or replace function public.fin_list_members(_residential_id uuid)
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
             'user_id', ru.user_id,
             'name', coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email),
             'email', p.email,
             'role', ru.role)
           order by coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email))
    from public.residential_users ru
    join public.profiles p on p.user_id = ru.user_id
    where ru.residential_id = _residential_id and ru.is_active
  ), '[]'::jsonb);
end;
$$;

-- ----------------------------------------------------------------------------
-- Void: count adjustments are part of the count and can't be voided alone
-- ----------------------------------------------------------------------------

create or replace function public.fin_void_transaction(_transaction_id uuid, _reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.fin_transactions%rowtype;
  leg record;
begin
  select * into t from public.fin_transactions where id = _transaction_id;
  if not found then
    raise exception 'movement not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(t.residential_id)) then
    raise exception 'not authorized';
  end if;
  if t.source = 'charge_payment' then
    raise exception 'this movement comes from a payment; edit it from Billing';
  end if;
  if t.source = 'cash_count' then
    raise exception 'a cash count adjustment cannot be voided';
  end if;
  if t.status = 'voided' then
    return;
  end if;
  if nullif(trim(coalesce(_reason, '')), '') is null then
    raise exception 'a reason is required';
  end if;

  -- Only legs that brought money in can overdraw by disappearing.
  for leg in
    select distinct account_id
    from public.fin_transactions
    where status = 'posted' and direction = 'in'
      and (id = t.id or (t.transfer_group_id is not null and transfer_group_id = t.transfer_group_id))
  loop
    perform pg_advisory_xact_lock(hashtext(leg.account_id::text));
    if public._fin_min_balance(leg.account_id, null, null, t.id, t.transfer_group_id) < 0 then
      raise exception 'voiding would leave an account with a negative balance';
    end if;
  end loop;

  update public.fin_transactions
  set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = trim(_reason)
  where status = 'posted'
    and (id = t.id or (t.transfer_group_id is not null and transfer_group_id = t.transfer_group_id));
end;
$$;

-- ----------------------------------------------------------------------------
-- Statement rows now carry supplier and receipts count
-- ----------------------------------------------------------------------------

create or replace function public.fin_account_statement(_account_id uuid, _from date, _to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
  v_open numeric;
  v_in numeric;
  v_out numeric;
  v_rows jsonb;
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found or not (public.is_platform_admin() or public.is_residential_admin(a.residential_id)) then
    raise exception 'not authorized';
  end if;

  select a.opening_balance + coalesce(sum(case when direction = 'in' then amount else -amount end), 0)
    into v_open
  from public.fin_transactions
  where account_id = a.id and status = 'posted'
    and occurred_on >= a.opening_date and occurred_on < _from;

  select coalesce(sum(amount) filter (where direction = 'in'), 0),
         coalesce(sum(amount) filter (where direction = 'out'), 0)
    into v_in, v_out
  from public.fin_transactions
  where account_id = a.id and status = 'posted'
    and occurred_on >= greatest(_from, a.opening_date) and occurred_on <= _to;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.occurred_on desc, r.created_at desc, r.id desc), '[]'::jsonb)
    into v_rows
  from (
    select
      t.id, t.occurred_on, t.created_at, t.kind, t.direction, t.amount, t.description,
      t.reference, t.payment_method, t.category_id, t.source, t.source_id,
      t.transfer_group_id, t.is_replenishment, t.status, t.void_reason, t.voided_at,
      public._fin_person_name(t.created_by) as created_by_name,
      public._fin_person_name(t.voided_by) as voided_by_name,
      (select py.name from public.fin_payees py where py.id = t.payee_id) as payee_name,
      (select count(*) from public.fin_attachments fa where fa.transaction_id = t.id)::int as attachment_count,
      v_open + sum(case when t.status = 'posted'
                        then (case when t.direction = 'in' then t.amount else -t.amount end)
                        else 0 end)
          over (order by t.occurred_on, t.created_at, t.id) as running_balance,
      (select oa.name from public.fin_transactions o
         join public.fin_accounts oa on oa.id = o.account_id
        where t.transfer_group_id is not null
          and o.transfer_group_id = t.transfer_group_id and o.id <> t.id
        limit 1) as counterpart_account
    from public.fin_transactions t
    where t.account_id = a.id
      and t.occurred_on >= greatest(_from, a.opening_date) and t.occurred_on <= _to
  ) r;

  return jsonb_build_object(
    'opening_balance', v_open,
    'total_in', v_in,
    'total_out', v_out,
    'closing_balance', v_open + v_in - v_out,
    'rows', v_rows
  );
end;
$$;


-- ----------------------------------------------------------------------------
-- updated_at, audit, RLS, grants
-- ----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['fin_payees'] loop
    execute format('drop trigger if exists update_%1$s_updated_at on public.%1$s', t);
    execute format('create trigger update_%1$s_updated_at before update on public.%1$s
                    for each row execute function public.update_updated_at_column()', t);
  end loop;
  foreach t in array array['fin_payees', 'fin_attachments', 'fin_cash_counts'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s
                    for each row execute function public.log_audit_event()', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format($p$create policy "%1$s: select" on public.%1$s for select to authenticated
      using (is_platform_admin() or is_residential_admin(residential_id))$p$, t);
  end loop;
end $$;

create policy "fin_payees: insert" on public.fin_payees for insert to authenticated
  with check (is_platform_admin() or is_residential_admin(residential_id));
create policy "fin_payees: update" on public.fin_payees for update to authenticated
  using (is_platform_admin() or is_residential_admin(residential_id))
  with check (is_platform_admin() or is_residential_admin(residential_id));

-- A receipt can only hang from a movement of the same residential.
create policy "fin_attachments: insert" on public.fin_attachments for insert to authenticated
  with check (
    (is_platform_admin() or is_residential_admin(residential_id))
    and exists (
      select 1 from public.fin_transactions t
      where t.id = transaction_id and t.residential_id = fin_attachments.residential_id
    )
  );

revoke all on public.fin_payees, public.fin_attachments, public.fin_cash_counts from anon, authenticated;
grant select, insert, update on public.fin_payees to authenticated;
grant select, insert on public.fin_attachments to authenticated;
grant select on public.fin_cash_counts to authenticated;

revoke all on function public.fin_validate_category() from public, anon, authenticated;
revoke all on function public.fin_record_expense(uuid, numeric, date, uuid, uuid, text, text, text) from public, anon;
revoke all on function public.fin_record_cash_count(uuid, numeric, date, text, boolean) from public, anon;
revoke all on function public.fin_expense_list(uuid, date, date, uuid, uuid, uuid, integer) from public, anon;
revoke all on function public.fin_list_members(uuid) from public, anon;
grant execute on function public.fin_record_expense(uuid, numeric, date, uuid, uuid, text, text, text) to authenticated;
grant execute on function public.fin_record_cash_count(uuid, numeric, date, text, boolean) to authenticated;
grant execute on function public.fin_expense_list(uuid, date, date, uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.fin_list_members(uuid) to authenticated;

-- Storage RLS for receipts: path "{residential_id}/{transaction_id}/{file}".
-- Admins read and upload; nobody deletes (a receipt is evidence).
drop policy if exists "finance_receipts storage: platform admin all" on storage.objects;
create policy "finance_receipts storage: platform admin all"
  on storage.objects for all to authenticated
  using (bucket_id = 'finance-receipts' and is_platform_admin())
  with check (bucket_id = 'finance-receipts' and is_platform_admin());

drop policy if exists "finance_receipts storage: admin select" on storage.objects;
create policy "finance_receipts storage: admin select"
  on storage.objects for select to authenticated
  using (bucket_id = 'finance-receipts' and is_residential_admin((storage.foldername(name))[1]::uuid));

drop policy if exists "finance_receipts storage: admin insert" on storage.objects;
create policy "finance_receipts storage: admin insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'finance-receipts' and is_residential_admin((storage.foldername(name))[1]::uuid));
-- Cash counts of an account, newest first, with who counted.
create or replace function public.fin_list_cash_counts(_account_id uuid, _limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found or not (public.is_platform_admin() or public.is_residential_admin(a.residential_id)) then
    raise exception 'not authorized';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.counted_on desc, r.created_at desc)
    from (
      select c.id, c.counted_on, c.expected_amount, c.counted_amount, c.difference, c.notes,
             c.adjustment_tx_id, c.created_at, public._fin_person_name(c.counted_by) as counted_by_name
      from public.fin_cash_counts c
      where c.account_id = _account_id
      order by c.counted_on desc, c.created_at desc
      limit greatest(1, least(coalesce(_limit, 50), 500))
    ) r
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.fin_list_cash_counts(uuid, integer) from public, anon;
grant execute on function public.fin_list_cash_counts(uuid, integer) to authenticated;
