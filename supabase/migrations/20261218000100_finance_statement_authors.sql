-- gates-admin: finance — statement rows say who registered and who voided each movement.

create or replace function public._fin_person_name(_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email)
  from public.profiles p
  where p.user_id = _user_id;
$$;

revoke all on function public._fin_person_name(uuid) from public, anon, authenticated;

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
