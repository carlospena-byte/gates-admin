-- Approval comes BEFORE the expense: you ask (no account, no money), the board
-- or the owner approves, and then the payment is registered against it.
-- Replaces the "record now, post on approval" behaviour of 20261227.

alter table public.fin_approvals alter column account_id drop not null;
alter table public.fin_approvals alter column occurred_on drop not null;
alter table public.fin_approvals drop constraint if exists fin_approvals_status_check;
alter table public.fin_approvals add constraint fin_approvals_status_check
  check (status in ('pending', 'approved', 'rejected', 'cancelled', 'paid'));

drop index if exists public.idx_fin_approvals_pending_bill;
create unique index if not exists idx_fin_approvals_open_bill on public.fin_approvals (bill_id)
  where status in ('pending', 'approved') and bill_id is not null;

drop function if exists public.fin_record_expense(uuid, numeric, date, uuid, uuid, text, text, text);
create or replace function public.fin_record_expense(
  _account_id uuid, _amount numeric, _date date, _category_id uuid,
  _payee_id uuid default null, _description text default null,
  _reference text default null, _payment_method text default null,
  _approval_id uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  a public.fin_accounts%rowtype;
  c public.fin_categories%rowtype;
  p public.fin_payees%rowtype;
  r public.fin_approvals%rowtype;
  v_id uuid;
  v_limit numeric;
  v_bill uuid := nullif(current_setting('app.fin_bill_id', true), '')::uuid;
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found then
    raise exception 'account not found';
  end if;
  if not (public.is_platform_admin() or public.is_finance_manager(a.residential_id)) then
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

  if _approval_id is not null then
    select * into r from public.fin_approvals where id = _approval_id for update;
    if not found or r.residential_id <> a.residential_id or r.status <> 'approved'
       or r.amount < _amount or r.bill_id is distinct from v_bill then
      raise exception 'the approval does not cover this expense';
    end if;
  else
    select approval_threshold into v_limit from public.fin_settings where residential_id = a.residential_id;
    if v_limit is not null and _amount > v_limit
       and not (public.is_platform_admin() or public.is_residential_owner(a.residential_id)) then
      raise exception 'this expense needs approval first';
    end if;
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

  if _approval_id is not null then
    update public.fin_approvals
    set status = 'paid', transaction_id = v_id, account_id = a.id, occurred_on = _date
    where id = r.id;
  end if;

  return v_id;
end;
$$;
revoke all on function public.fin_record_expense(uuid, numeric, date, uuid, uuid, text, text, text, uuid) from public, anon;
grant execute on function public.fin_record_expense(uuid, numeric, date, uuid, uuid, text, text, text, uuid) to authenticated;

create or replace function public.fin_pay_bill(
  _bill_id uuid, _account_id uuid, _paid_on date,
  _payment_method text default null, _reference text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  b public.fin_bills%rowtype;
  a public.fin_accounts%rowtype;
  v_tx uuid;
  v_approval uuid;
begin
  select * into b from public.fin_bills where id = _bill_id for update;
  if not found then
    raise exception 'bill not found';
  end if;
  if not (public.is_platform_admin() or public.is_finance_manager(b.residential_id)) then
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

  select id into v_approval from public.fin_approvals
  where bill_id = b.id and status = 'approved' and amount >= b.amount;

  perform set_config('app.fin_bill_id', b.id::text, true);
  v_tx := public.fin_record_expense(
    _account_id, b.amount, _paid_on, b.category_id, b.payee_id,
    nullif(trim(b.description), ''), coalesce(nullif(trim(_reference), ''), b.reference), _payment_method,
    v_approval
  );
  perform set_config('app.fin_bill_id', '', true);

  perform set_config('app.fin_bill_rpc', '1', true);
  update public.fin_bills
  set status = 'paid', paid_on = _paid_on, paid_transaction_id = v_tx
  where id = b.id;
  perform set_config('app.fin_bill_rpc', '', true);
  return v_tx;
end;
$$;

-- Ask for approval: a future expense, or an open bill (its own figures are used).
create or replace function public.fin_request_approval(
  _residential_id uuid, _amount numeric default null, _category_id uuid default null,
  _payee_id uuid default null, _description text default null, _bill_id uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  b public.fin_bills%rowtype;
  v_id uuid;
begin
  if not (public.is_platform_admin() or public.is_finance_manager(_residential_id)) then
    raise exception 'not authorized';
  end if;

  if _bill_id is not null then
    select * into b from public.fin_bills where id = _bill_id;
    if not found or b.residential_id <> _residential_id or b.status <> 'open' then
      raise exception 'bill is not open';
    end if;
    if exists (select 1 from public.fin_approvals where bill_id = b.id and status in ('pending', 'approved')) then
      raise exception 'bill is already awaiting approval';
    end if;
    _amount := b.amount;
    _category_id := b.category_id;
    _payee_id := b.payee_id;
    _description := coalesce(nullif(trim(b.description), ''), b.reference);
  end if;

  if _amount is null or _amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if not exists (select 1 from public.fin_categories c
                 where c.id = _category_id and c.residential_id = _residential_id and c.kind = 'expense') then
    raise exception 'invalid expense category';
  end if;
  if _payee_id is not null and not exists (
    select 1 from public.fin_payees p where p.id = _payee_id and p.residential_id = _residential_id) then
    raise exception 'invalid supplier';
  end if;
  if _bill_id is null and nullif(trim(coalesce(_description, '')), '') is null then
    raise exception 'a description is required';
  end if;

  insert into public.fin_approvals (residential_id, amount, category_id, payee_id, bill_id, description, requested_by)
  values (_residential_id, _amount, _category_id, _payee_id, _bill_id, coalesce(trim(_description), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Deciding never moves money.
create or replace function public.fin_decide_approval(_approval_id uuid, _approve boolean, _reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.fin_approvals%rowtype;
begin
  select * into r from public.fin_approvals where id = _approval_id for update;
  if not found then
    raise exception 'request not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_owner(r.residential_id)
          or (public.is_finance_viewer(r.residential_id) and not public.is_finance_manager(r.residential_id))) then
    raise exception 'not authorized';
  end if;
  if r.status <> 'pending' then
    raise exception 'request is not pending';
  end if;
  if r.requested_by = auth.uid() then
    raise exception 'you cannot approve your own request';
  end if;
  if not _approve and nullif(trim(coalesce(_reason, '')), '') is null then
    raise exception 'a reason is required';
  end if;
  update public.fin_approvals
  set status = case when _approve then 'approved' else 'rejected' end,
      decided_by = auth.uid(), decided_at = now(),
      decision_reason = nullif(trim(coalesce(_reason, '')), '')
  where id = r.id;
end;
$$;

create or replace function public.fin_cancel_approval(_approval_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.fin_approvals%rowtype;
begin
  select * into r from public.fin_approvals where id = _approval_id for update;
  if not found then
    raise exception 'request not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_owner(r.residential_id)
          or (r.requested_by = auth.uid() and public.is_finance_manager(r.residential_id))) then
    raise exception 'not authorized';
  end if;
  if r.status not in ('pending', 'approved') then
    raise exception 'request is not pending';
  end if;
  update public.fin_approvals set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
  where id = r.id;
end;
$$;

create or replace function public.fin_approvals_list(_residential_id uuid, _limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (public.is_platform_admin() or public.is_finance_viewer(_residential_id)) then
    raise exception 'not authorized';
  end if;
  select jsonb_build_object(
    'threshold', (select approval_threshold from public.fin_settings where residential_id = _residential_id),
    'rows', coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  ) into v
  from (
    select q.id, q.status, q.amount, q.occurred_on, q.description, q.reference, q.bill_id,
           q.category_id, q.payee_id,
           q.created_at, q.decided_at, q.decision_reason, q.requested_by,
           a.name as account_name, c.name as category_name, c.system_key as category_key,
           p.name as payee_name,
           public._fin_person_name(q.requested_by) as requested_by_name,
           public._fin_person_name(q.decided_by) as decided_by_name
    from (
      select * from public.fin_approvals
      where residential_id = _residential_id and status in ('pending', 'approved')
      union all
      (select * from public.fin_approvals
       where residential_id = _residential_id and status not in ('pending', 'approved')
       order by created_at desc limit greatest(_limit, 0))
    ) q
    left join public.fin_accounts a on a.id = q.account_id
    left join public.fin_categories c on c.id = q.category_id
    left join public.fin_payees p on p.id = q.payee_id
  ) x;
  return v;
end;
$$;

-- Voiding the payment gives the approval back.
create or replace function public.fin_reopen_approval_on_void()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'voided' and old.status <> 'voided' then
    update public.fin_approvals set status = 'approved', transaction_id = null
    where transaction_id = new.id and status = 'paid';
  end if;
  return new;
end;
$$;
drop trigger if exists fin_reopen_approval_on_void on public.fin_transactions;
create trigger fin_reopen_approval_on_void after update on public.fin_transactions
  for each row execute function public.fin_reopen_approval_on_void();

create or replace function public.fin_cancel_bill_approvals()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'voided' and old.status <> 'voided' then
    update public.fin_approvals set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
    where bill_id = new.id and status in ('pending', 'approved');
  end if;
  return new;
end;
$$;

revoke all on function public.fin_request_approval(uuid, numeric, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.fin_request_approval(uuid, numeric, uuid, uuid, text, uuid) to authenticated;
