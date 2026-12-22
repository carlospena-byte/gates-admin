-- Permanent deletion of a residential (platform admins only).
--
-- delete_residential() removes the residential and EVERYTHING that hangs from it
-- (units, residents, visits, incidents, amenities, billing, finance, invoices…),
-- and reports which user accounts become orphaned so the delete-residential Edge
-- Function can remove them from auth. A user is only reported when this
-- residential was their ONLY tie to the platform:
--   * not a platform admin,
--   * no residential_users / unit_members row in another residential,
--   * not the owner of another residential,
--   * not a guard of another residential.
-- Anyone who also belongs to another residential keeps their account and all of
-- their data there; only their membership in the deleted residential disappears.
--
-- The audit trigger is silenced for the duration (it would otherwise log every
-- cascaded row against a residential that is being deleted); one summary row is
-- written afterwards, detached from the residential, so the deletion stays traceable.

-- 1) Audit trigger: honour a transaction-local "skip" switch. Body is unchanged otherwise.
create or replace function public.log_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb := to_jsonb(coalesce(NEW, OLD));
  v_residential_id uuid := (to_jsonb(coalesce(NEW, OLD))->>'residential_id')::uuid;
  v_record_id uuid := coalesce(
    (v_row->>'id')::uuid,
    (v_row->>'user_id')::uuid
  );
begin
  if coalesce(current_setting('app.skip_audit', true), '') = 'on' then
    return coalesce(NEW, OLD);
  end if;

  if v_residential_id is null then
    if TG_TABLE_NAME = 'unit_addons' then
      select u.residential_id into v_residential_id
      from public.units u
      where u.id = (v_row->>'unit_id')::uuid;
    end if;
  end if;

  insert into public.audit_logs (residential_id, table_name, record_id, action, actor_user_id, old_data, new_data)
  values (
    v_residential_id,
    TG_TABLE_NAME,
    v_record_id,
    TG_OP,
    auth.uid(),
    case when TG_OP in ('UPDATE', 'DELETE') then to_jsonb(OLD) else null end,
    case when TG_OP in ('INSERT', 'UPDATE') then to_jsonb(NEW) else null end
  );

  return coalesce(NEW, OLD);
end;
$$;

alter function public.log_audit_event() owner to postgres;

-- 2) The deletion itself.
create or replace function public.delete_residential(_residential_id uuid, _confirm_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.residentials%rowtype;
  v_candidates uuid[];
  v_orphans uuid[];
  v_all_users int;
  v_units int;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can delete residentials';
  end if;

  select * into r from public.residentials where id = _residential_id for update;
  if not found then
    raise exception 'Residential not found';
  end if;

  if btrim(coalesce(_confirm_name, '')) <> btrim(r.name) then
    raise exception 'The confirmation name does not match';
  end if;

  select count(*) into v_units from public.units where residential_id = r.id;

  -- Everyone tied to this residential...
  select coalesce(array_agg(x.user_id), '{}') into v_candidates from (
    select user_id from public.residential_users where residential_id = r.id
    union
    select user_id from public.unit_members where residential_id = r.id
    union
    select r.owner_user_id where r.owner_user_id is not null
    union
    select user_id from public.profiles where guard_residential_id = r.id
  ) x;

  v_all_users := coalesce(array_length(v_candidates, 1), 0);

  -- ...minus anyone who also belongs somewhere else (or runs the platform).
  select coalesce(array_agg(c.user_id), '{}') into v_orphans
  from unnest(v_candidates) as c(user_id)
  where not exists (select 1 from public.platform_admins pa where pa.user_id = c.user_id)
    and not exists (select 1 from public.residential_users ru where ru.user_id = c.user_id and ru.residential_id <> r.id)
    and not exists (select 1 from public.unit_members um where um.user_id = c.user_id and um.residential_id <> r.id)
    and not exists (select 1 from public.residentials o where o.owner_user_id = c.user_id and o.id <> r.id)
    and not exists (
      select 1 from public.profiles p
      where p.user_id = c.user_id and p.guard_residential_id is not null and p.guard_residential_id <> r.id
    );

  perform set_config('app.skip_audit', 'on', true);

  -- Finance first, children before parents: several of its foreign keys have no
  -- cascade (or RESTRICT), so the order matters. Closed periods and the "ledger rows
  -- are never removed" rule only guard updates, not a whole-residential wipe.
  delete from public.fin_approval_votes
    where approval_id in (select id from public.fin_approvals where residential_id = r.id);
  delete from public.fin_approvals where residential_id = r.id;
  delete from public.fin_attachments where residential_id = r.id;
  delete from public.fin_cash_counts where residential_id = r.id;
  delete from public.fin_bills where residential_id = r.id;
  delete from public.fin_recurring_expenses where residential_id = r.id;
  delete from public.fin_budget_lines where residential_id = r.id;
  delete from public.fin_transactions where residential_id = r.id;
  delete from public.fin_payees where residential_id = r.id;
  delete from public.fin_categories where residential_id = r.id;
  delete from public.fin_accounts where residential_id = r.id;
  delete from public.fin_period_events where residential_id = r.id;
  delete from public.fin_periods where residential_id = r.id;
  delete from public.fin_settings where residential_id = r.id;

  -- Rows that point at the residential without cascading.
  delete from public.audit_logs where residential_id = r.id;
  delete from public.locations_backup where residential_id = r.id;
  update public.profiles set guard_residential_id = null where guard_residential_id = r.id;

  -- Everything else (units, members, residents, visits, incidents, amenities,
  -- bulletins, charges, invoices, price history, notifications…) cascades.
  delete from public.residentials where id = r.id;

  perform set_config('app.skip_audit', 'off', true);

  insert into public.audit_logs (residential_id, table_name, record_id, action, actor_user_id, old_data)
  values (
    null,
    'residentials',
    r.id,
    'DELETE',
    auth.uid(),
    jsonb_build_object(
      'name', r.name,
      'code', r.code,
      'units', v_units,
      'users_tied', v_all_users,
      'accounts_removed', coalesce(array_length(v_orphans, 1), 0)
    )
  );

  return jsonb_build_object(
    'name', r.name,
    'units', v_units,
    'orphanUserIds', to_jsonb(v_orphans),
    'keptUsers', v_all_users - coalesce(array_length(v_orphans, 1), 0)
  );
end;
$$;

revoke all on function public.delete_residential(uuid, text) from public, anon;
grant execute on function public.delete_residential(uuid, text) to authenticated;
