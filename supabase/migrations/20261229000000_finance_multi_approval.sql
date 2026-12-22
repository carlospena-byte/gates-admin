-- Several approvals per request (a residential setting), an optional comment on
-- each decision, and the petty cash cap asking for approval instead of blocking.

alter table public.fin_settings
  add column if not exists approvals_required int not null default 1
  check (approvals_required between 1 and 20);

create or replace function public.fin_guard_threshold()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.approval_threshold is distinct from old.approval_threshold
      or new.approvals_required is distinct from old.approvals_required)
     and not (public.is_platform_admin() or public.is_residential_owner(new.residential_id)) then
    raise exception 'only the owner can change the approval limit';
  end if;
  return new;
end;
$$;

create table if not exists public.fin_approval_votes (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.fin_approvals(id) on delete cascade,
  user_id uuid references public.profiles(user_id) on delete set null,
  approve boolean not null,
  comment text,
  created_at timestamptz not null default now(),
  unique (approval_id, user_id)
);
alter table public.fin_approval_votes enable row level security;
drop policy if exists "fin_approval_votes: select" on public.fin_approval_votes;
create policy "fin_approval_votes: select" on public.fin_approval_votes for select to authenticated
  using (exists (select 1 from public.fin_approvals q where q.id = approval_id
                 and (public.is_platform_admin() or public.is_finance_viewer(q.residential_id))));
revoke all on public.fin_approval_votes from anon, authenticated;
grant select on public.fin_approval_votes to authenticated;

-- Never ask for more approvals than there are people able to give them
-- (board and owner, other than who asked), or a request could never pass.
create or replace function public._fin_approvals_needed(_residential_id uuid, _requested_by uuid)
returns int language sql stable security definer set search_path = public as $$
  select greatest(1, least(
    coalesce((select approvals_required from public.fin_settings where residential_id = _residential_id), 1),
    (select count(*)::int from (
       select user_id from public.residential_users
       where residential_id = _residential_id and is_active and role in ('board', 'owner')
       union
       select owner_user_id from public.residentials where id = _residential_id and owner_user_id is not null
     ) x where x.user_id is distinct from _requested_by)
  ));
$$;
revoke all on function public._fin_approvals_needed(uuid, uuid) from public, anon, authenticated;

create or replace function public.fin_decide_approval(_approval_id uuid, _approve boolean, _reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.fin_approvals%rowtype;
  v_comment text := nullif(trim(coalesce(_reason, '')), '');
  v_yes int;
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
  if exists (select 1 from public.fin_approval_votes where approval_id = r.id and user_id = auth.uid()) then
    raise exception 'you already decided on this request';
  end if;

  insert into public.fin_approval_votes (approval_id, user_id, approve, comment)
  values (r.id, auth.uid(), _approve, v_comment);

  -- One rejection settles it; approval needs the required number.
  select count(*) into v_yes from public.fin_approval_votes where approval_id = r.id and approve;
  if not _approve or v_yes >= public._fin_approvals_needed(r.residential_id, r.requested_by) then
    update public.fin_approvals
    set status = case when _approve then 'approved' else 'rejected' end,
        decided_by = auth.uid(), decided_at = now(), decision_reason = v_comment
    where id = r.id;
  end if;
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
    'required', coalesce((select approvals_required from public.fin_settings where residential_id = _residential_id), 1),
    'rows', coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  ) into v
  from (
    select q.id, q.status, q.amount, q.occurred_on, q.description, q.reference, q.bill_id,
           q.category_id, q.payee_id,
           q.created_at, q.decided_at, q.decision_reason, q.requested_by,
           a.name as account_name, c.name as category_name, c.system_key as category_key,
           p.name as payee_name,
           public._fin_person_name(q.requested_by) as requested_by_name,
           public._fin_person_name(q.decided_by) as decided_by_name,
           public._fin_approvals_needed(_residential_id, q.requested_by) as needed,
           exists (select 1 from public.fin_approval_votes m
                   where m.approval_id = q.id and m.user_id = auth.uid()) as voted,
           coalesce((select jsonb_agg(jsonb_build_object(
                       'name', public._fin_person_name(m.user_id), 'approve', m.approve,
                       'comment', m.comment, 'at', m.created_at) order by m.created_at)
                     from public.fin_approval_votes m where m.approval_id = q.id), '[]'::jsonb) as votes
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

  if _approval_id is not null then
    select * into r from public.fin_approvals where id = _approval_id for update;
    if not found or r.residential_id <> a.residential_id or r.status <> 'approved'
       or r.amount < _amount or r.bill_id is distinct from v_bill then
      raise exception 'the approval does not cover this expense';
    end if;
  else
    -- The lower of the residential's approval limit and the petty cash cap
    -- (least() ignores whichever is not set).
    select approval_threshold into v_limit from public.fin_settings where residential_id = a.residential_id;
    if a.type = 'petty_cash' then
      v_limit := least(v_limit, a.max_expense);
    end if;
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
