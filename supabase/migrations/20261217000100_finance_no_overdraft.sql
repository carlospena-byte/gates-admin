-- gates-admin: finance — never move money that isn't there.
--
-- A transfer out of an account is rejected unless the account's balance stays
-- at or above zero on the transfer date AND on every later date (a backdated
-- transfer must not leave a later day negative). Voiding a movement that
-- brought money in (the "in" leg of a transfer, a manual income) is checked
-- the same way, since it removes money the account may already have spent.
--
-- Not blocked on purpose: a payment deleted or changed in Billing voids its
-- mirrored income even if that leaves the account short. Billing can't be
-- made to fail because of finance, and the shortfall is real information.

-- Lowest running balance the account would reach, optionally adding one extra
-- movement and/or ignoring a movement or a whole transfer group. Same-day
-- movements are ordered by creation time, the extra one counting as newest.
create or replace function public._fin_min_balance(
  _account_id uuid,
  _extra_date date default null,
  _extra_delta numeric default null,
  _exclude_id uuid default null,
  _exclude_group uuid default null
)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  with a as (
    select opening_balance, opening_date from public.fin_accounts where id = _account_id
  ),
  moves as (
    select t.occurred_on, t.created_at, t.id,
           case when t.direction = 'in' then t.amount else -t.amount end as delta
    from public.fin_transactions t, a
    where t.account_id = _account_id
      and t.status = 'posted'
      and t.occurred_on >= a.opening_date
      and t.id is distinct from _exclude_id
      and (_exclude_group is null or t.transfer_group_id is distinct from _exclude_group)
    union all
    select _extra_date, now(), gen_random_uuid(), _extra_delta
    where _extra_delta is not null
  ),
  run as (
    select (select opening_balance from a)
           + sum(delta) over (order by occurred_on, created_at, id) as bal
    from moves
  )
  select coalesce(min(bal), (select opening_balance from a)) from run;
$$;

revoke all on function public._fin_min_balance(uuid, date, numeric, uuid, uuid) from public, anon, authenticated;

-- Transfer: same as before plus the funds check on the source account.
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

  -- Serialize concurrent moves out of the same account so two transfers can't
  -- each see enough money and together overdraw it.
  perform pg_advisory_xact_lock(hashtext(a_from.id::text));

  if public._fin_min_balance(a_from.id, _date, -_amount) < 0 then
    raise exception 'insufficient funds in the source account';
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

-- Void: same as before plus a check that removing incoming money doesn't
-- leave the account negative.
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
