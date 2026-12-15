-- Deactivating a residential now has a reason and really restricts access.
--
--   discontinued  "no continuará": nobody of the residential gets in (owner, admins, security, residents).
--   non_payment   "falta de pago": residents and security are blocked in the app; owner and admins can still
--                 sign in to the admin, where they only see a lock screen with the amount due and how to pay.
--
-- Enforcement lives in the RLS helper functions, so it is immediate (open sessions included) and covers every
-- table. Platform admins are never affected. Lock-screen data comes from two SECURITY DEFINER functions:
--   my_residential_access()       status/reason of every residential the caller belongs to
--   get_suspension_info(id)       contact + (owner/admin only) payment accounts and pending invoices of their country

-- ---------------------------------------------------------------------------
-- Reason column
-- ---------------------------------------------------------------------------
alter table public.residentials
  add column if not exists deactivation_reason text;

update public.residentials
set deactivation_reason = case when auto_suspended_at is not null then 'non_payment' else 'discontinued' end
where not is_active and deactivation_reason is null;

alter table public.residentials
  drop constraint if exists residentials_deactivation_reason_check;
alter table public.residentials
  add constraint residentials_deactivation_reason_check check (
    (is_active and deactivation_reason is null)
    or (not is_active and deactivation_reason in ('discontinued', 'non_payment'))
  );

-- Keeps the reason in step with is_active even for writers that only flip is_active.
create or replace function public.normalize_residential_deactivation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.is_active then
    new.deactivation_reason := null;
  elsif new.deactivation_reason is null then
    new.deactivation_reason := coalesce(case when tg_op = 'UPDATE' then old.deactivation_reason end, 'non_payment');
  end if;
  return new;
end;
$$;

drop trigger if exists residentials_normalize_deactivation on public.residentials;
create trigger residentials_normalize_deactivation
before insert or update on public.residentials
for each row execute function public.normalize_residential_deactivation();

-- Owners can UPDATE their own row, so activation state is admin-only too.
create or replace function public.guard_residential_negotiated_price()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.price_per_unit_override is not null or new.price_note is not null or new.unit_limit is not null then
      raise exception 'Only platform admins can set the negotiated price or unit limit';
    end if;
  elsif new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note
     or new.unit_limit is distinct from old.unit_limit
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.billing_from is distinct from old.billing_from
     or new.country_code is distinct from old.country_code
     or new.is_active is distinct from old.is_active
     or new.deactivation_reason is distinct from old.deactivation_reason
     or new.auto_suspended_at is distinct from old.auto_suspended_at
     or new.suspension_grace_until is distinct from old.suspension_grace_until then
    raise exception 'Only platform admins can change the price, unit limit, trial, country or activation';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access rules: every residential role needs the residential to be active
-- ---------------------------------------------------------------------------
create or replace function public._residential_is_active(_residential_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_active from public.residentials where id = _residential_id), false);
$$;
revoke all on function public._residential_is_active(uuid) from public, anon;
grant execute on function public._residential_is_active(uuid) to authenticated;

create or replace function public.is_residential_owner(_residential_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  return public._residential_is_active(_residential_id) and (
    exists (select 1 from public.residentials r where r.id = _residential_id and r.owner_user_id = auth.uid())
    or exists (
      select 1 from public.residential_users ru
      where ru.residential_id = _residential_id and ru.user_id = auth.uid() and ru.role = 'owner' and ru.is_active
    )
  );
end;
$$;

create or replace function public.is_residential_admin(_residential_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  return public._residential_is_active(_residential_id) and (
    is_residential_owner(_residential_id)
    or exists (
      select 1 from public.residential_users ru
      where ru.residential_id = _residential_id and ru.user_id = auth.uid()
        and ru.role in ('admin', 'owner') and ru.is_active
    )
  );
end;
$$;

create or replace function public.is_residential_member(_residential_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  return public._residential_is_active(_residential_id) and (
    is_residential_owner(_residential_id)
    or exists (
      select 1 from public.residential_users ru
      where ru.residential_id = _residential_id and ru.user_id = auth.uid() and ru.is_active
    )
    or exists (
      select 1 from public.unit_members um
      where um.residential_id = _residential_id and um.user_id = auth.uid()
    )
  );
end;
$$;

create or replace function public.is_residential_security(_residential_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  return public._residential_is_active(_residential_id) and exists (
    select 1 from public.residential_users ru
    where ru.residential_id = _residential_id and ru.user_id = auth.uid() and ru.role = 'security' and ru.is_active
  );
end;
$$;

-- Policies that check membership tables directly instead of going through the helpers.
alter policy "access_logs: unit members select" on public.access_logs
  using (exists (
    select 1 from public.visitors v
    join public.unit_members um on um.unit_id = v.unit_id
    where v.id = access_logs.visitor_id
      and um.user_id = (select auth.uid())
      and public._residential_is_active(v.residential_id)
  ));

alter policy "incidents: type role select" on public.incidents
  using (public._residential_is_active(incidents.residential_id) and exists (
    select 1 from public.incident_type_roles itr
    join public.residential_users ru
      on ru.residential_id = incidents.residential_id and ru.user_id = (select auth.uid())
    where itr.incident_type_id = incidents.incident_type_id and itr.role = ru.role
  ));

alter policy "incidents: type role update" on public.incidents
  using (public._residential_is_active(incidents.residential_id) and exists (
    select 1 from public.incident_type_roles itr
    join public.residential_users ru
      on ru.residential_id = incidents.residential_id and ru.user_id = (select auth.uid())
    where itr.incident_type_id = incidents.incident_type_id and itr.role = ru.role
  ))
  with check (public._residential_is_active(incidents.residential_id) and exists (
    select 1 from public.incident_type_roles itr
    join public.residential_users ru
      on ru.residential_id = incidents.residential_id and ru.user_id = (select auth.uid())
    where itr.incident_type_id = incidents.incident_type_id and itr.role = ru.role
  ));

alter policy "profiles: residential members view" on public.profiles
  using (exists (
    select 1 from public.residential_users ru1
    where ru1.user_id = profiles.user_id
      and public._residential_is_active(ru1.residential_id)
      and exists (
        select 1 from public.residential_users ru2
        where ru2.user_id = (select auth.uid()) and ru2.residential_id = ru1.residential_id
      )
  ));

-- No recurring charges for inactive residentials.
create or replace function public._generate_installments(
  _period date, _residential_id uuid, _charge_id uuid, _only_due_today boolean,
  _waive_late_fee boolean default false, _batch uuid default null)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_period date := date_trunc('month', _period)::date;
  v_count integer := 0;
  v_added integer;
  c record;
begin
  for c in
    select * from public.charges ch
    where ch.is_active
      and public._residential_is_active(ch.residential_id)
      and (_residential_id is null or ch.residential_id = _residential_id)
      and (_charge_id is null or ch.id = _charge_id)
      and (not _only_due_today or ch.generation_day = extract(day from current_date)::int)
      and v_period >= date_trunc('month', ch.starts_on)::date
      and (ch.ends_on is null or v_period <= ch.ends_on)
  loop
    insert into public.charge_installments (
      residential_id, charge_id, unit_id, period, base_amount, due_date,
      late_fee_type, late_fee_value, import_batch_id
    )
    select c.residential_id, c.id, r.unit_id, v_period, r.amount,
           v_period + (c.due_day - 1),
           case when _waive_late_fee then 'none' else c.late_fee_type end,
           case when _waive_late_fee then 0 else c.late_fee_value end,
           _batch
    from public.resolve_charge_units(c.id) r
    on conflict (charge_id, unit_id, period) do nothing;

    get diagnostics v_added = row_count;
    v_count := v_count + v_added;
  end loop;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Billing hooks: automatic suspension is "non_payment"; only that kind reactivates on payment
-- ---------------------------------------------------------------------------
create or replace function public._suspend_overdue_residentials()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with suspended as (
    update public.residentials r
    set is_active = false,
        deactivation_reason = 'non_payment',
        auto_suspended_at = now(),
        suspension_grace_until = null
    where r.is_active
      and (r.suspension_grace_until is null or r.suspension_grace_until <= current_date)
      and exists (
        select 1 from public.residential_invoices i
        where i.residential_id = r.id
          and i.status = 'pending'
          and i.due_date + 10 <= current_date
      )
    returning 1
  )
  select count(*) into v_count from suspended;
  return v_count;
end;
$$;

create or replace function public._reactivate_if_unblocked(_residential_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.residentials
    where id = _residential_id and not is_active and deactivation_reason = 'non_payment' and auto_suspended_at is not null
  ) and not exists (
    select 1 from public.residential_invoices
    where residential_id = _residential_id and status = 'pending' and due_date + 10 <= current_date
  ) then
    update public.residentials
    set is_active = true, auto_suspended_at = null, suspension_grace_until = null
    where id = _residential_id;
  end if;
end;
$$;

-- Manual deactivation with a reason (a non_payment one is lifted by paying, like an automatic one).
create or replace function public.deactivate_residential(_residential_id uuid, _reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can deactivate residentials';
  end if;
  if _reason not in ('discontinued', 'non_payment') then
    raise exception 'Invalid deactivation reason';
  end if;
  update public.residentials
  set is_active = false,
      deactivation_reason = _reason,
      auto_suspended_at = case when _reason = 'non_payment' then now() else null end,
      suspension_grace_until = null
  where id = _residential_id;
  if not found then
    raise exception 'Residential not found';
  end if;
end;
$$;

-- Reactivation of a residential that stopped: a new first charge date restarts the monthly cycle there.
-- Old unpaid invoices stay; the grace window keeps the nightly job from suspending it again before that date.
create or replace function public.reactivate_residential_with_billing(_residential_id uuid, _first_charge date)
returns date
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can reactivate residentials';
  end if;
  if _first_charge is null or _first_charge < current_date then
    raise exception 'First charge date must be today or later';
  end if;
  update public.residentials
  set is_active = true,
      trial_ends_at = _first_charge,
      billing_from = _first_charge,
      auto_suspended_at = null,
      suspension_grace_until = _first_charge
  where id = _residential_id;
  if not found then
    raise exception 'Residential not found';
  end if;
  return _first_charge;
end;
$$;

revoke all on function public.deactivate_residential(uuid, text) from public, anon;
revoke all on function public.reactivate_residential_with_billing(uuid, date) from public, anon;
grant execute on function public.deactivate_residential(uuid, text) to authenticated;
grant execute on function public.reactivate_residential_with_billing(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Lock-screen data
-- ---------------------------------------------------------------------------
create or replace function public.my_residential_access()
returns table (
  residential_id uuid,
  residential_name text,
  role text,
  is_active boolean,
  deactivation_reason text,
  country_code text
)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (r.id, m.role)
         r.id, r.name, m.role, r.is_active, r.deactivation_reason, r.country_code
  from public.residentials r
  join (
    select id as residential_id, 'owner'::text as role from public.residentials where owner_user_id = auth.uid()
    union all
    select ru.residential_id, ru.role from public.residential_users ru where ru.user_id = auth.uid() and ru.is_active
    union all
    select um.residential_id, 'member'::text from public.unit_members um where um.user_id = auth.uid()
  ) m on m.residential_id = r.id;
$$;

create or replace function public.get_suspension_info(_residential_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.residentials%rowtype;
  v_is_admin boolean;
  v_is_member boolean;
  v_contact jsonb;
  v_accounts jsonb := '[]'::jsonb;
  v_invoices jsonb := '[]'::jsonb;
begin
  select * into r from public.residentials where id = _residential_id;
  if not found then
    return null;
  end if;

  v_is_admin := r.owner_user_id = auth.uid() or exists (
    select 1 from public.residential_users ru
    where ru.residential_id = r.id and ru.user_id = auth.uid() and ru.role in ('owner', 'admin') and ru.is_active);
  v_is_member := v_is_admin or exists (
    select 1 from public.residential_users ru where ru.residential_id = r.id and ru.user_id = auth.uid() and ru.is_active)
    or exists (select 1 from public.unit_members um where um.residential_id = r.id and um.user_id = auth.uid());

  if not (public.is_platform_admin() or v_is_member) then
    return null;
  end if;

  select to_jsonb(c) - 'updated_at' into v_contact from public.platform_contacts c where c.country_code = r.country_code;

  if r.deactivation_reason = 'non_payment' and (v_is_admin or public.is_platform_admin()) then
    select coalesce(jsonb_agg(to_jsonb(a) - 'created_at' - 'updated_at' order by a.sort_order, a.created_at), '[]'::jsonb)
      into v_accounts
    from public.platform_payment_accounts a
    where a.country_code = r.country_code and a.is_active;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', i.id, 'period_start', i.period_start, 'period_end', i.period_end,
             'due_date', i.due_date, 'amount', i.amount) order by i.due_date), '[]'::jsonb)
      into v_invoices
    from public.residential_invoices i
    where i.residential_id = r.id and i.status = 'pending';
  end if;

  return jsonb_build_object(
    'residential_id', r.id,
    'residential_name', r.name,
    'is_active', r.is_active,
    'reason', r.deactivation_reason,
    'country_code', r.country_code,
    'is_admin', v_is_admin,
    'contact', v_contact,
    'accounts', v_accounts,
    'invoices', v_invoices
  );
end;
$$;

revoke all on function public.my_residential_access() from public, anon;
revoke all on function public.get_suspension_info(uuid) from public, anon;
grant execute on function public.my_residential_access() to authenticated;
grant execute on function public.get_suspension_info(uuid) to authenticated;
