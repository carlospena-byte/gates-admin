-- Finance roles (treasurer, board) and expense approvals.
--
-- treasurer: operates Finance like an admin, nothing else.
-- board:     reads Finance and approves or rejects expenses over the limit.
-- When fin_settings.approval_threshold is set, an expense (or bill payment)
-- above it recorded by anyone but the owner waits for approval: no money
-- moves until then.

alter table public.residential_users drop constraint if exists residential_users_role_check;
alter table public.residential_users add constraint residential_users_role_check
  check (role = any (array['owner', 'admin', 'security', 'member', 'treasurer', 'board']));

create or replace function public.is_finance_manager(_residential_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_residential_admin(_residential_id) or (
    public._residential_is_active(_residential_id) and exists (
      select 1 from public.residential_users ru
      where ru.residential_id = _residential_id and ru.user_id = auth.uid()
        and ru.role = 'treasurer' and ru.is_active
    )
  );
$$;

create or replace function public.is_finance_viewer(_residential_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_finance_manager(_residential_id) or (
    public._residential_is_active(_residential_id) and exists (
      select 1 from public.residential_users ru
      where ru.residential_id = _residential_id and ru.user_id = auth.uid()
        and ru.role = 'board' and ru.is_active
    )
  );
$$;

grant execute on function public.is_finance_manager(uuid) to authenticated;
grant execute on function public.is_finance_viewer(uuid) to authenticated;

-- Point every finance function at the new helpers: stable ones only read, so
-- the board may call them; the rest need a finance manager.
do $$
declare r record;
begin
  for r in
    select p.oid, p.provolatile from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'fin\_%'
      and p.prosrc ~ 'is_residential_admin'
  loop
    execute replace(
      pg_get_functiondef(r.oid), 'is_residential_admin(',
      case when r.provolatile = 's' then 'is_finance_viewer(' else 'is_finance_manager(' end
    );
  end loop;
end $$;

-- Same for the row policies (and the receipts bucket).
do $$
declare r record; v_fn text;
begin
  for r in
    select schemaname, tablename, policyname, cmd, qual, with_check from pg_policies
    where (coalesce(qual, '') || coalesce(with_check, '')) ~ 'is_residential_admin'
      and ((schemaname = 'public' and tablename like 'fin\_%')
        or (schemaname = 'storage' and policyname like 'finance\_receipts%'))
  loop
    v_fn := case when r.cmd = 'SELECT' then 'is_finance_viewer(' else 'is_finance_manager(' end;
    execute format(
      'alter policy %I on %I.%I %s %s',
      r.policyname, r.schemaname, r.tablename,
      case when r.qual is null then '' else 'using (' || replace(r.qual, 'is_residential_admin(', v_fn) || ')' end,
      case when r.with_check is null then '' else 'with check (' || replace(r.with_check, 'is_residential_admin(', v_fn) || ')' end
    );
  end loop;
end $$;

-- Only the owner appoints or edits treasurers and board members (otherwise an
-- admin could create an approver for their own expenses). The row policy for
-- admins already excludes these roles; this covers the management RPCs.
create or replace function public.assert_can_manage_member(_residential_id uuid, _user_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare _role text;
begin
  if not is_residential_admin(_residential_id) then
    raise exception 'Not authorized to manage this member';
  end if;
  select ru.role into _role from public.residential_users ru
  where ru.residential_id = _residential_id and ru.user_id = _user_id;
  if _role is null then
    raise exception 'User is not a member of this residential';
  end if;
  if _role in ('admin', 'owner', 'treasurer', 'board') and not is_residential_owner(_residential_id) then
    raise exception 'Only the owner can manage admins';
  end if;
  return _role;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approval limit
-- ---------------------------------------------------------------------------
alter table public.fin_settings
  add column if not exists approval_threshold numeric(12,2)
  check (approval_threshold is null or approval_threshold >= 0);

create or replace function public.fin_guard_threshold()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.approval_threshold is distinct from old.approval_threshold
     and not (public.is_platform_admin() or public.is_residential_owner(new.residential_id)) then
    raise exception 'only the owner can change the approval limit';
  end if;
  return new;
end;
$$;
drop trigger if exists fin_guard_threshold on public.fin_settings;
create trigger fin_guard_threshold before update on public.fin_settings
  for each row execute function public.fin_guard_threshold();

create table if not exists public.fin_approvals (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  account_id uuid not null references public.fin_accounts(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  occurred_on date not null,
  category_id uuid references public.fin_categories(id) on delete set null,
  payee_id uuid references public.fin_payees(id) on delete set null,
  bill_id uuid references public.fin_bills(id) on delete cascade,
  description text not null default '',
  reference text,
  payment_method text,
  requested_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(user_id) on delete set null,
  decided_at timestamptz,
  decision_reason text,
  transaction_id uuid references public.fin_transactions(id) on delete set null
);
create index if not exists idx_fin_approvals_residential on public.fin_approvals (residential_id, status, created_at desc);
create unique index if not exists idx_fin_approvals_pending_bill on public.fin_approvals (bill_id)
  where status = 'pending' and bill_id is not null;

alter table public.fin_approvals enable row level security;
drop policy if exists "fin_approvals: select" on public.fin_approvals;
create policy "fin_approvals: select" on public.fin_approvals for select to authenticated
  using (public.is_platform_admin() or public.is_finance_viewer(residential_id));
revoke all on public.fin_approvals from anon, authenticated;
grant select on public.fin_approvals to authenticated;

drop trigger if exists audit_fin_approvals on public.fin_approvals;
create trigger audit_fin_approvals after insert or update or delete on public.fin_approvals
  for each row execute function public.log_audit_event();

-- ---------------------------------------------------------------------------
-- Recording an expense: over the limit it becomes a request (returns null).
-- ---------------------------------------------------------------------------
create or replace function public.fin_record_expense(
  _account_id uuid, _amount numeric, _date date, _category_id uuid,
  _payee_id uuid default null, _description text default null,
  _reference text default null, _payment_method text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  a public.fin_accounts%rowtype;
  c public.fin_categories%rowtype;
  p public.fin_payees%rowtype;
  v_id uuid;
  v_limit numeric;
  -- Set only by fin_decide_approval while it posts an approved request.
  v_approved boolean := coalesce(current_setting('app.fin_approved', true), '') = '1';
begin
  select * into a from public.fin_accounts where id = _account_id;
  if not found then
    raise exception 'account not found';
  end if;
  if not (v_approved or public.is_platform_admin() or public.is_finance_manager(a.residential_id)) then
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

  select approval_threshold into v_limit from public.fin_settings where residential_id = a.residential_id;
  if not v_approved and v_limit is not null and _amount > v_limit
     and not (public.is_platform_admin() or public.is_residential_owner(a.residential_id)) then
    -- Fail now rather than at approval time if the month is already closed.
    if exists (select 1 from public.fin_periods f
               where f.residential_id = a.residential_id and f.period = date_trunc('month', _date)::date) then
      raise exception 'the period % is closed; reopen it to change it', to_char(_date, 'YYYY-MM');
    end if;
    insert into public.fin_approvals (
      residential_id, account_id, amount, occurred_on, category_id, payee_id, bill_id,
      description, reference, payment_method, requested_by
    ) values (
      a.residential_id, a.id, _amount, _date, c.id, p.id,
      nullif(current_setting('app.fin_bill_id', true), '')::uuid,
      coalesce(trim(_description), ''), nullif(trim(coalesce(_reference, '')), ''), _payment_method, auth.uid()
    );
    return null;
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

create or replace function public.fin_pay_bill(
  _bill_id uuid, _account_id uuid, _paid_on date,
  _payment_method text default null, _reference text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  b public.fin_bills%rowtype;
  a public.fin_accounts%rowtype;
  v_tx uuid;
  v_approved boolean := coalesce(current_setting('app.fin_approved', true), '') = '1';
begin
  select * into b from public.fin_bills where id = _bill_id for update;
  if not found then
    raise exception 'bill not found';
  end if;
  if not (v_approved or public.is_platform_admin() or public.is_finance_manager(b.residential_id)) then
    raise exception 'not authorized';
  end if;
  if b.status <> 'open' then
    raise exception 'bill is not open';
  end if;
  if not v_approved and exists (select 1 from public.fin_approvals where bill_id = b.id and status = 'pending') then
    raise exception 'bill is already awaiting approval';
  end if;

  select * into a from public.fin_accounts where id = _account_id;
  if not found or a.residential_id <> b.residential_id then
    raise exception 'account not found';
  end if;
  if a.currency <> b.currency then
    raise exception 'account currency does not match the bill';
  end if;

  perform set_config('app.fin_bill_id', b.id::text, true);
  v_tx := public.fin_record_expense(
    _account_id, b.amount, _paid_on, b.category_id, b.payee_id,
    nullif(trim(b.description), ''), coalesce(nullif(trim(_reference), ''), b.reference), _payment_method
  );
  perform set_config('app.fin_bill_id', '', true);
  if v_tx is null then
    return null; -- waiting for approval; the bill stays open
  end if;

  perform set_config('app.fin_bill_rpc', '1', true);
  update public.fin_bills
  set status = 'paid', paid_on = _paid_on, paid_transaction_id = v_tx
  where id = b.id;
  perform set_config('app.fin_bill_rpc', '', true);
  return v_tx;
end;
$$;

-- A voided bill drops its pending request.
create or replace function public.fin_cancel_bill_approvals()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'voided' and old.status <> 'voided' then
    update public.fin_approvals set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
    where bill_id = new.id and status = 'pending';
  end if;
  return new;
end;
$$;
drop trigger if exists fin_cancel_bill_approvals on public.fin_bills;
create trigger fin_cancel_bill_approvals after update on public.fin_bills
  for each row execute function public.fin_cancel_bill_approvals();

create or replace function public.fin_decide_approval(_approval_id uuid, _approve boolean, _reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.fin_approvals%rowtype;
  v_tx uuid;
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

  if not _approve then
    if nullif(trim(coalesce(_reason, '')), '') is null then
      raise exception 'a reason is required';
    end if;
    update public.fin_approvals
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = trim(_reason)
    where id = r.id;
    return;
  end if;

  -- Approve what was asked for, not a bill edited afterwards.
  if r.bill_id is not null and exists (
    select 1 from public.fin_bills b where b.id = r.bill_id and b.amount <> r.amount
  ) then
    raise exception 'the bill changed; cancel the request and pay it again';
  end if;

  perform set_config('app.fin_approved', '1', true);
  if r.bill_id is not null then
    v_tx := public.fin_pay_bill(r.bill_id, r.account_id, r.occurred_on, r.payment_method, r.reference);
  else
    v_tx := public.fin_record_expense(
      r.account_id, r.amount, r.occurred_on, r.category_id, r.payee_id,
      r.description, r.reference, r.payment_method
    );
  end if;
  perform set_config('app.fin_approved', '', true);

  -- The expense belongs to whoever registered it; the approver is on the request.
  update public.fin_transactions set created_by = r.requested_by where id = v_tx;
  update public.fin_approvals
  set status = 'approved', decided_by = auth.uid(), decided_at = now(),
      decision_reason = nullif(trim(coalesce(_reason, '')), ''), transaction_id = v_tx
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
  if r.status <> 'pending' then
    raise exception 'request is not pending';
  end if;
  update public.fin_approvals set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
  where id = r.id;
end;
$$;

-- Pending requests plus the latest decided ones, with names.
create or replace function public.fin_approvals_list(_residential_id uuid, _limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (public.is_platform_admin() or public.is_finance_viewer(_residential_id)) then
    raise exception 'not authorized';
  end if;
  select jsonb_build_object(
    'threshold', (select approval_threshold from public.fin_settings where residential_id = _residential_id),
    'rows', coalesce(jsonb_agg(to_jsonb(x) order by (x.status = 'pending') desc, x.created_at desc), '[]'::jsonb)
  ) into v
  from (
    select q.id, q.status, q.amount, q.occurred_on, q.description, q.reference, q.bill_id,
           q.created_at, q.decided_at, q.decision_reason, q.requested_by,
           a.name as account_name, c.name as category_name, c.system_key as category_key,
           p.name as payee_name,
           public._fin_person_name(q.requested_by) as requested_by_name,
           public._fin_person_name(q.decided_by) as decided_by_name
    from (
      select * from public.fin_approvals where residential_id = _residential_id and status = 'pending'
      union all
      (select * from public.fin_approvals where residential_id = _residential_id and status <> 'pending'
       order by created_at desc limit greatest(_limit, 0))
    ) q
    join public.fin_accounts a on a.id = q.account_id
    left join public.fin_categories c on c.id = q.category_id
    left join public.fin_payees p on p.id = q.payee_id
  ) x;
  return v;
end;
$$;

revoke all on function public.fin_decide_approval(uuid, boolean, text) from public, anon;
revoke all on function public.fin_cancel_approval(uuid) from public, anon;
revoke all on function public.fin_approvals_list(uuid, int) from public, anon;
grant execute on function public.fin_decide_approval(uuid, boolean, text) to authenticated;
grant execute on function public.fin_cancel_approval(uuid) to authenticated;
grant execute on function public.fin_approvals_list(uuid, int) to authenticated;
