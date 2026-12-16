-- Residents and security of a suspended residential must not see Vecinoo's
-- platform contact/payment data. They get their own administration's contact
-- (owner + admins) instead; only owner/admin (and platform admins) keep the
-- Vecinoo contact, accounts and pending invoices.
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
  v_admins jsonb := '[]'::jsonb;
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

  if v_is_admin or public.is_platform_admin() then
    select to_jsonb(c) - 'updated_at' into v_contact from public.platform_contacts c where c.country_code = r.country_code;

    if r.deactivation_reason = 'non_payment' then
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
  else
    select coalesce(jsonb_agg(jsonb_build_object(
             'name', nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
             'email', p.email,
             'phone', p.phone) order by (ru.role = 'owner') desc, p.first_name), '[]'::jsonb)
      into v_admins
    from public.residential_users ru
    join public.profiles p on p.user_id = ru.user_id
    where ru.residential_id = r.id and ru.role in ('owner', 'admin') and ru.is_active;
  end if;

  return jsonb_build_object(
    'residential_id', r.id,
    'residential_name', r.name,
    'is_active', r.is_active,
    'reason', r.deactivation_reason,
    'country_code', r.country_code,
    'is_admin', v_is_admin,
    'contact', v_contact,
    'admin_contacts', v_admins,
    'accounts', v_accounts,
    'invoices', v_invoices
  );
end;
$$;

revoke all on function public.get_suspension_info(uuid) from public, anon;
grant execute on function public.get_suspension_info(uuid) to authenticated;
