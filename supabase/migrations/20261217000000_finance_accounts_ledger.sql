-- gates-admin: finance, phase 1 — accounts + ledger + billing mirror.
--
-- One ledger table (fin_transactions) behind several screens:
--   fin_settings      per-residential finance config (currency, default account).
--                     A row exists only once an admin activates finance
--                     (fin_initialize); without it billing behaves as before.
--   fin_categories    income / expense categories, seeded per residential.
--   fin_accounts      bank / cash / petty cash / reserve accounts. The balance
--                     is never stored: v_fin_account_balances derives it.
--   fin_transactions  every money movement. Rows are never deleted or edited
--                     by clients: writes go through the RPCs below or the
--                     charge_payments mirror trigger, and "removing" a row
--                     means voiding it (status = 'voided').
--
-- Billing mirror: a charge_payments row becomes an income row in the account
-- it was paid into (charge_payments.account_id, else the residential's
-- default income account). Payments dated before the account's opening_date
-- are not mirrored: each account starts from an opening balance.
--
-- Money: numeric(12,2), always positive; `direction` carries the sign.
-- Currency is per account (USD today, others later); transfers and reports
-- never mix currencies.

-- ----------------------------------------------------------------------------
-- Settings
-- ----------------------------------------------------------------------------

create table if not exists public.fin_settings (
  residential_id uuid primary key references public.residentials(id) on delete cascade,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  default_income_account_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Categories
-- ----------------------------------------------------------------------------

create table if not exists public.fin_categories (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  name text not null,
  -- Seeded categories carry a stable key so the UI can translate them.
  system_key text,
  parent_id uuid references public.fin_categories(id) on delete set null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (residential_id, kind, name)
);

create unique index if not exists fin_categories_system_key_uniq
  on public.fin_categories (residential_id, system_key) where system_key is not null;
create index if not exists idx_fin_categories_residential on public.fin_categories (residential_id);

-- ----------------------------------------------------------------------------
-- Accounts
-- ----------------------------------------------------------------------------

create table if not exists public.fin_accounts (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  name text not null,
  type text not null check (type in ('bank', 'cash', 'petty_cash', 'reserve', 'other')),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  bank_name text,
  -- Alias or last digits only; never the full account number.
  account_ref text,
  opening_balance numeric(12,2) not null default 0,
  -- The opening balance is valid from this date; earlier movements don't count.
  opening_date date not null default current_date,
  -- Petty cash only. The custodian must be a member of the residential.
  float_amount numeric(12,2) check (float_amount is null or float_amount >= 0),
  custodian_user_id uuid references public.profiles(user_id) on delete set null,
  max_expense numeric(12,2) check (max_expense is null or max_expense > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_accounts_petty_cash_only check (
    type = 'petty_cash'
    or (float_amount is null and custodian_user_id is null and max_expense is null)
  ),
  unique (residential_id, name)
);

create index if not exists idx_fin_accounts_residential on public.fin_accounts (residential_id);

alter table public.fin_settings
  drop constraint if exists fin_settings_default_account_fkey;
alter table public.fin_settings
  add constraint fin_settings_default_account_fkey
  foreign key (default_income_account_id) references public.fin_accounts(id) on delete set null;

-- ----------------------------------------------------------------------------
-- Ledger
-- ----------------------------------------------------------------------------

create table if not exists public.fin_transactions (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  account_id uuid not null references public.fin_accounts(id),
  direction text not null check (direction in ('in', 'out')),
  kind text not null check (kind in ('income', 'expense', 'transfer', 'adjustment')),
  amount numeric(12,2) not null check (amount > 0),
  occurred_on date not null,
  category_id uuid references public.fin_categories(id),
  description text not null default '',
  reference text,
  payment_method text check (payment_method in ('cash', 'transfer', 'check', 'card', 'other')),
  -- A transfer is two rows (out + in) sharing one group id.
  transfer_group_id uuid,
  is_replenishment boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'charge_payment', 'cash_count')),
  source_id uuid,
  status text not null default 'posted' check (status in ('posted', 'voided')),
  voided_at timestamptz,
  voided_by uuid references public.profiles(user_id) on delete set null,
  void_reason text,
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_transactions_transfer_check check (
    kind <> 'transfer' or (transfer_group_id is not null and category_id is null)
  ),
  constraint fin_transactions_kind_direction_check check (
    (kind = 'income' and direction = 'in')
    or (kind = 'expense' and direction = 'out')
    or kind in ('transfer', 'adjustment')
  ),
  constraint fin_transactions_void_check check (
    (status = 'voided') = (voided_at is not null)
  ),
  -- One ledger row per source record (a payment is mirrored once).
  unique (source, source_id)
);

create index if not exists idx_fin_transactions_residential_date
  on public.fin_transactions (residential_id, occurred_on desc);
create index if not exists idx_fin_transactions_account_date
  on public.fin_transactions (account_id, occurred_on);
create index if not exists idx_fin_transactions_category_date
  on public.fin_transactions (residential_id, category_id, occurred_on);
create index if not exists idx_fin_transactions_transfer_group
  on public.fin_transactions (transfer_group_id) where transfer_group_id is not null;

-- ----------------------------------------------------------------------------
-- Billing hooks
-- ----------------------------------------------------------------------------

alter table public.charge_payments
  add column if not exists account_id uuid references public.fin_accounts(id) on delete set null;
create index if not exists idx_charge_payments_account_id on public.charge_payments (account_id)
  where account_id is not null;

alter table public.charges
  add column if not exists fin_category_id uuid references public.fin_categories(id) on delete set null;

-- ----------------------------------------------------------------------------
-- Balances (read model)
-- ----------------------------------------------------------------------------

create or replace view public.v_fin_account_balances
with (security_invoker = true)
as
select
  a.*,
  a.opening_balance + coalesce(sum(
    case when t.direction = 'in' then t.amount else -t.amount end
  ) filter (where t.status = 'posted' and t.occurred_on >= a.opening_date), 0) as balance,
  count(t.id) filter (where t.status = 'posted' and t.occurred_on >= a.opening_date) as movement_count
from public.fin_accounts a
left join public.fin_transactions t on t.account_id = a.id
group by a.id;

grant select on public.v_fin_account_balances to authenticated;

-- ----------------------------------------------------------------------------
-- Validation triggers
-- ----------------------------------------------------------------------------

-- Ledger rows must sit on an account of the same residential, dated on or
-- after its opening date. Voiding an existing row is always allowed.
create or replace function public.fin_validate_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
begin
  select * into a from public.fin_accounts where id = new.account_id;
  if not found or a.residential_id <> new.residential_id then
    raise exception 'account does not belong to this residential';
  end if;

  if tg_op = 'INSERT' then
    if new.occurred_on < a.opening_date then
      raise exception 'movement date is before the account opening date (%)', a.opening_date;
    end if;
    if not a.is_active then
      raise exception 'account is inactive';
    end if;
  else
    -- Only voiding is allowed after the fact; the money fields are frozen.
    -- A void may also release the (source, source_id) slot so a changed
    -- payment can be mirrored again as a fresh row.
    if new.account_id is distinct from old.account_id
       or new.amount is distinct from old.amount
       or new.direction is distinct from old.direction
       or new.kind is distinct from old.kind
       or new.transfer_group_id is distinct from old.transfer_group_id then
      raise exception 'ledger rows cannot be edited; void and re-enter';
    end if;
    if (new.source is distinct from old.source or new.source_id is distinct from old.source_id)
       and not (old.status = 'posted' and new.status = 'voided') then
      raise exception 'ledger rows cannot be edited; void and re-enter';
    end if;
    if old.status = 'voided' and new.status = 'posted' then
      raise exception 'a voided movement cannot be reopened';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fin_transactions_validate on public.fin_transactions;
create trigger fin_transactions_validate
before insert or update on public.fin_transactions
for each row execute function public.fin_validate_transaction();

-- Accounts: currency is locked once there are movements; the opening date
-- can't move past existing movements; the custodian must be a member.
create or replace function public.fin_validate_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.residential_id <> old.residential_id then
      raise exception 'account cannot change residential';
    end if;
    if new.currency is distinct from old.currency
       and exists (select 1 from public.fin_transactions where account_id = new.id) then
      raise exception 'currency cannot change once the account has movements';
    end if;
    if new.opening_date > old.opening_date
       and exists (
         select 1 from public.fin_transactions
         where account_id = new.id and occurred_on < new.opening_date
       ) then
      raise exception 'opening date is after existing movements';
    end if;
  end if;

  if new.custodian_user_id is not null and not exists (
    select 1 from public.residential_users ru
    where ru.residential_id = new.residential_id and ru.user_id = new.custodian_user_id
  ) then
    raise exception 'custodian must be a member of the residential';
  end if;

  return new;
end;
$$;

drop trigger if exists fin_accounts_validate on public.fin_accounts;
create trigger fin_accounts_validate
before insert or update on public.fin_accounts
for each row execute function public.fin_validate_account();

-- Settings: the default income account must belong to the residential and
-- share its currency; the currency is locked once there are movements.
create or replace function public.fin_validate_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.fin_accounts%rowtype;
begin
  if tg_op = 'UPDATE' and new.currency is distinct from old.currency
     and exists (select 1 from public.fin_accounts where residential_id = new.residential_id) then
    raise exception 'currency cannot change once accounts exist';
  end if;

  if new.default_income_account_id is not null then
    select * into a from public.fin_accounts where id = new.default_income_account_id;
    if not found or a.residential_id <> new.residential_id then
      raise exception 'default account does not belong to this residential';
    end if;
    if a.currency <> new.currency then
      raise exception 'default account currency (%) differs from the residential currency (%)', a.currency, new.currency;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fin_settings_validate on public.fin_settings;
create trigger fin_settings_validate
before insert or update on public.fin_settings
for each row execute function public.fin_validate_settings();

-- ----------------------------------------------------------------------------
-- Billing mirror: charge_payments -> income rows
-- ----------------------------------------------------------------------------

create or replace function public.fin_sync_charge_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.fin_settings%rowtype;
  v_acc public.fin_accounts%rowtype;
  v_inst public.charge_installments%rowtype;
  v_charge_name text;
  v_unit_name text;
  v_category uuid;
  v_desc text;
  v_target uuid;
begin
  -- Deleted payment: void its mirror (rows are never removed).
  if tg_op = 'DELETE' then
    update public.fin_transactions
    set status = 'voided', voided_at = now(), void_reason = 'charge_payment_deleted'
    where source = 'charge_payment' and source_id = old.id and status = 'posted';
    return null;
  end if;

  select * into v_settings from public.fin_settings where residential_id = new.residential_id;
  if not found then
    -- Finance not activated for this residential: billing is unaffected.
    return null;
  end if;

  v_target := coalesce(new.account_id, v_settings.default_income_account_id);
  if v_target is not null then
    select * into v_acc from public.fin_accounts where id = v_target;
  end if;

  if new.account_id is not null and (v_acc.id is null or v_acc.residential_id <> new.residential_id) then
    raise exception 'account does not belong to this residential';
  end if;

  -- Nothing to mirror (no account, inactive, other currency, or paid before
  -- the account's opening date): drop any earlier mirror of this payment.
  if v_acc.id is null or not v_acc.is_active or v_acc.currency <> v_settings.currency
     or new.paid_on < v_acc.opening_date then
    update public.fin_transactions
    set status = 'voided', voided_at = now(),
        void_reason = 'charge_payment_not_mirrored:' || new.id,
        source = 'manual', source_id = null
    where source = 'charge_payment' and source_id = new.id and status = 'posted';
    return null;
  end if;

  select * into v_inst from public.charge_installments where id = new.installment_id;
  select name into v_unit_name from public.units where id = v_inst.unit_id;
  if v_inst.charge_id is not null then
    select name, fin_category_id into v_charge_name, v_category
    from public.charges where id = v_inst.charge_id;
  else
    v_charge_name := v_inst.description;
  end if;
  if v_category is null then
    select id into v_category from public.fin_categories
    where residential_id = new.residential_id
      and system_key = case when v_inst.charge_id is null then 'amenities' else 'dues' end;
  end if;

  v_desc := concat_ws(' · ', v_charge_name, v_unit_name, to_char(v_inst.period, 'YYYY-MM'));

  -- Money fields are frozen on ledger rows, so a changed payment voids the
  -- old mirror and the (source, source_id) slot is released by renaming it.
  if tg_op = 'UPDATE' then
    update public.fin_transactions
    set status = 'voided', voided_at = now(), void_reason = 'charge_payment_changed:' || new.id,
        source = 'manual', source_id = null
    where source = 'charge_payment' and source_id = new.id
      and (account_id <> v_acc.id or amount <> new.amount or occurred_on <> new.paid_on)
      and status = 'posted';
  end if;

  insert into public.fin_transactions (
    residential_id, account_id, direction, kind, amount, occurred_on, category_id,
    description, reference, payment_method, source, source_id, created_by
  )
  values (
    new.residential_id, v_acc.id, 'in', 'income', new.amount, new.paid_on, v_category,
    v_desc, new.reference, new.method, 'charge_payment', new.id, new.created_by
  )
  on conflict (source, source_id) do update
    set category_id = excluded.category_id,
        description = excluded.description,
        reference = excluded.reference,
        payment_method = excluded.payment_method;

  return null;
end;
$$;

drop trigger if exists charge_payments_fin_mirror on public.charge_payments;
create trigger charge_payments_fin_mirror
after insert or update or delete on public.charge_payments
for each row execute function public.fin_sync_charge_payment();

-- ----------------------------------------------------------------------------
-- RPCs
-- ----------------------------------------------------------------------------

-- Seed the standard categories (idempotent).
create or replace function public._fin_seed_categories(_residential_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.fin_categories (residential_id, kind, name, system_key, sort_order)
  values
    (_residential_id, 'income',  'Cuotas de mantenimiento', 'dues',          10),
    (_residential_id, 'income',  'Reservas de amenidades',  'amenities',     20),
    (_residential_id, 'income',  'Cuotas extraordinarias',  'extraordinary', 30),
    (_residential_id, 'income',  'Multas y recargos',       'fines',         40),
    (_residential_id, 'income',  'Otros ingresos',          'other_income',  90),
    (_residential_id, 'expense', 'Planilla y salarios',     'payroll',       10),
    (_residential_id, 'expense', 'Seguridad',               'security',      20),
    (_residential_id, 'expense', 'Servicios públicos',      'utilities',     30),
    (_residential_id, 'expense', 'Mantenimiento y reparaciones', 'repairs',  40),
    (_residential_id, 'expense', 'Combustible',             'fuel',          50),
    (_residential_id, 'expense', 'Limpieza',                'cleaning',      60),
    (_residential_id, 'expense', 'Jardinería',              'gardening',     70),
    (_residential_id, 'expense', 'Suministros',             'supplies',      80),
    (_residential_id, 'expense', 'Seguros',                 'insurance',     85),
    (_residential_id, 'expense', 'Otros gastos',            'other_expense', 90)
  on conflict do nothing;
$$;

revoke all on function public._fin_seed_categories(uuid) from public, anon, authenticated;

-- Activate finance for a residential: settings row + seeded categories.
create or replace function public.fin_initialize(_residential_id uuid, _currency text default 'USD')
returns public.fin_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.fin_settings;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  insert into public.fin_settings (residential_id, currency)
  values (_residential_id, upper(coalesce(_currency, 'USD')))
  on conflict (residential_id) do nothing;

  perform public._fin_seed_categories(_residential_id);

  select * into v_row from public.fin_settings where residential_id = _residential_id;
  return v_row;
end;
$$;

-- Move money between two accounts of the same residential and currency.
-- Returns the transfer group id. `_is_replenishment` marks a petty cash top-up.
create or replace function public.fin_create_transfer(
  _from_account uuid,
  _to_account uuid,
  _amount numeric,
  _date date,
  _note text default null,
  _is_replenishment boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  a_from public.fin_accounts%rowtype;
  a_to public.fin_accounts%rowtype;
  v_group uuid := gen_random_uuid();
begin
  select * into a_from from public.fin_accounts where id = _from_account;
  select * into a_to from public.fin_accounts where id = _to_account;
  if a_from.id is null or a_to.id is null then
    raise exception 'account not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(a_from.residential_id)) then
    raise exception 'not authorized';
  end if;
  if a_from.residential_id <> a_to.residential_id then
    raise exception 'accounts belong to different residentials';
  end if;
  if a_from.id = a_to.id then
    raise exception 'source and destination must differ';
  end if;
  if a_from.currency <> a_to.currency then
    raise exception 'accounts have different currencies';
  end if;
  if _amount is null or _amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  insert into public.fin_transactions (
    residential_id, account_id, direction, kind, amount, occurred_on, description,
    transfer_group_id, is_replenishment, created_by
  ) values
    (a_from.residential_id, a_from.id, 'out', 'transfer', _amount, _date, coalesce(_note, ''), v_group, _is_replenishment, auth.uid()),
    (a_from.residential_id, a_to.id,   'in',  'transfer', _amount, _date, coalesce(_note, ''), v_group, _is_replenishment, auth.uid());

  return v_group;
end;
$$;

-- Void a movement. Transfers void both legs. Mirrored payments can't be
-- voided here: they follow the payment in Billing.
create or replace function public.fin_void_transaction(_transaction_id uuid, _reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.fin_transactions%rowtype;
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
  if t.status = 'voided' then
    return;
  end if;
  if nullif(trim(coalesce(_reason, '')), '') is null then
    raise exception 'a reason is required';
  end if;

  update public.fin_transactions
  set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = trim(_reason)
  where status = 'posted'
    and (id = t.id or (t.transfer_group_id is not null and transfer_group_id = t.transfer_group_id));
end;
$$;

-- Statement for one account over a date range, with running balance.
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
      t.transfer_group_id, t.is_replenishment, t.status, t.void_reason,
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
  foreach t in array array['fin_settings', 'fin_categories', 'fin_accounts', 'fin_transactions'] loop
    execute format('drop trigger if exists update_%1$s_updated_at on public.%1$s', t);
    execute format('create trigger update_%1$s_updated_at before update on public.%1$s
                    for each row execute function public.update_updated_at_column()', t);
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s
                    for each row execute function public.log_audit_event()', t);
    execute format('alter table public.%1$s enable row level security', t);
  end loop;
end $$;

-- Admin-only: these tables expose the community's money.
-- fin_settings: row created by fin_initialize; admins may update it.
create policy "fin_settings: select" on public.fin_settings for select to authenticated
  using (is_platform_admin() or is_residential_admin(residential_id));
create policy "fin_settings: update" on public.fin_settings for update to authenticated
  using (is_platform_admin() or is_residential_admin(residential_id))
  with check (is_platform_admin() or is_residential_admin(residential_id));

do $$
declare
  t text;
begin
  foreach t in array array['fin_categories', 'fin_accounts'] loop
    execute format($p$create policy "%1$s: select" on public.%1$s for select to authenticated
      using (is_platform_admin() or is_residential_admin(residential_id))$p$, t);
    execute format($p$create policy "%1$s: insert" on public.%1$s for insert to authenticated
      with check (is_platform_admin() or is_residential_admin(residential_id))$p$, t);
    execute format($p$create policy "%1$s: update" on public.%1$s for update to authenticated
      using (is_platform_admin() or is_residential_admin(residential_id))
      with check (is_platform_admin() or is_residential_admin(residential_id))$p$, t);
    -- No delete policy: accounts and categories are deactivated, not deleted.
  end loop;
end $$;

-- The ledger is read-only for clients; every write goes through a
-- SECURITY DEFINER function (RPCs above, billing mirror trigger).
create policy "fin_transactions: select" on public.fin_transactions for select to authenticated
  using (is_platform_admin() or is_residential_admin(residential_id));

-- Privileges: start from nothing (new tables otherwise carry TRUNCATE and
-- friends for API roles, and TRUNCATE ignores RLS) and grant only what each
-- table needs. The ledger gets SELECT only.
revoke all on public.fin_settings, public.fin_categories, public.fin_accounts, public.fin_transactions
  from anon, authenticated;
grant select on public.fin_transactions to authenticated;
grant select, update on public.fin_settings to authenticated;
grant select, insert, update on public.fin_categories, public.fin_accounts to authenticated;

revoke all on function public.fin_validate_transaction() from public, anon, authenticated;
revoke all on function public.fin_validate_account() from public, anon, authenticated;
revoke all on function public.fin_validate_settings() from public, anon, authenticated;
revoke all on function public.fin_sync_charge_payment() from public, anon, authenticated;

revoke all on function public.fin_initialize(uuid, text) from public, anon;
revoke all on function public.fin_create_transfer(uuid, uuid, numeric, date, text, boolean) from public, anon;
revoke all on function public.fin_void_transaction(uuid, text) from public, anon;
revoke all on function public.fin_account_statement(uuid, date, date) from public, anon;
grant execute on function public.fin_initialize(uuid, text) to authenticated;
grant execute on function public.fin_create_transfer(uuid, uuid, numeric, date, text, boolean) to authenticated;
grant execute on function public.fin_void_transaction(uuid, text) to authenticated;
grant execute on function public.fin_account_statement(uuid, date, date) to authenticated;
