-- gates-admin: finance — change history of an account (who changed what, when).
--
-- Built from the generic audit trail (audit_logs). Two sources feed it:
--   * fin_accounts rows: creation and edits of name, type, bank, alias,
--     opening balance/date and active flag;
--   * fin_settings rows: when the account became (or stopped being) the one
--     Billing payments land in.
-- Edits that only touch updated_at are dropped. Admin-only, like the rest.

create or replace function public.fin_account_history(_account_id uuid)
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
  if not found then
    raise exception 'account not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(a.residential_id)) then
    raise exception 'not authorized';
  end if;

  return coalesce((
    select jsonb_agg(ev.j order by ev.at desc)
    from (
      select
        l.created_at as at,
        jsonb_build_object(
          'id', l.id,
          'at', l.created_at,
          'action', case when l.action = 'INSERT' then 'created' else 'updated' end,
          'actor_id', l.actor_user_id,
          'actor_name', coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email),
          'changes', case
            when l.table_name = 'fin_settings' then jsonb_build_array(jsonb_build_object(
              'field', 'is_billing',
              'old', (l.old_data->>'default_income_account_id') = _account_id::text,
              'new', (l.new_data->>'default_income_account_id') = _account_id::text))
            else coalesce((
              select jsonb_agg(jsonb_build_object('field', f, 'old', l.old_data->>f, 'new', l.new_data->>f) order by ord)
              from unnest(array['name','type','bank_name','account_ref','opening_balance','opening_date','is_active'])
                   with ordinality as u(f, ord)
              where l.action = 'UPDATE' and (l.old_data->>f) is distinct from (l.new_data->>f)
            ), '[]'::jsonb)
          end
        ) as j
      from public.audit_logs l
      left join public.profiles p on p.user_id = l.actor_user_id
      where (l.table_name = 'fin_accounts' and l.record_id = _account_id)
         or (l.table_name = 'fin_settings'
             and l.residential_id = a.residential_id
             and l.action = 'UPDATE'
             and (l.old_data->>'default_income_account_id') is distinct from (l.new_data->>'default_income_account_id')
             and _account_id::text in (coalesce(l.old_data->>'default_income_account_id', ''),
                                       coalesce(l.new_data->>'default_income_account_id', '')))
    ) ev
    where ev.j->>'action' = 'created' or jsonb_array_length(ev.j->'changes') > 0
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.fin_account_history(uuid) from public, anon;
grant execute on function public.fin_account_history(uuid) to authenticated;
