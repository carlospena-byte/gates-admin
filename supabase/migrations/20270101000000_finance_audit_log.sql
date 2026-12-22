-- 5f: the finance activity log. audit_logs is only readable by owner/admin, so
-- finance roles (treasurer, board) read their module's history through here.

drop trigger if exists audit_fin_budget_lines on public.fin_budget_lines;
create trigger audit_fin_budget_lines after insert or update or delete on public.fin_budget_lines
for each row execute function public.log_audit_event();

create index if not exists idx_audit_logs_residential_created
  on public.audit_logs (residential_id, created_at desc, id desc);

create or replace function public.fin_audit_list(
  _residential_id uuid, _module text default null,
  _before timestamptz default null, _before_id uuid default null, _limit int default 50
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (public.is_platform_admin() or public.is_finance_viewer(_residential_id)) then
    raise exception 'not authorized';
  end if;

  select jsonb_build_object(
    -- ids referenced by the entries, resolved to names
    'names', coalesce((
      select jsonb_object_agg(x.id, x.name) from (
        select id, name from public.fin_accounts where residential_id = _residential_id
        union all select id, name from public.fin_categories where residential_id = _residential_id
        union all select id, name from public.fin_payees where residential_id = _residential_id
      ) x), '{}'::jsonb),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from (
        select l.id, l.table_name, l.action, l.created_at, l.old_data, l.new_data,
               public._fin_person_name(l.actor_user_id) as actor_name,
               e.reason as period_reason,
               case when m.id is null then null
                    else jsonb_build_object('approve', m.approve, 'comment', m.comment) end as vote
        from public.audit_logs l
        -- same transaction, same now(): this is how a reopen reason or a vote is found
        left join public.fin_period_events e
          on l.table_name = 'fin_periods' and e.residential_id = l.residential_id and e.created_at = l.created_at
        left join public.fin_approval_votes m
          on l.table_name = 'fin_approvals' and l.action = 'UPDATE'
             and m.approval_id = l.record_id and m.created_at = l.created_at
             -- the status change of the same vote is a separate row
             and l.old_data->>'status' = l.new_data->>'status'
        where l.residential_id = _residential_id
          and l.table_name like 'fin\_%'
          and (_module is null or l.table_name = any (case _module
                when 'movements' then array['fin_transactions', 'fin_attachments']
                when 'accounts' then array['fin_accounts', 'fin_cash_counts']
                when 'bills' then array['fin_bills', 'fin_recurring_expenses']
                when 'approvals' then array['fin_approvals']
                when 'catalog' then array['fin_payees', 'fin_categories']
                when 'settings' then array['fin_settings', 'fin_budget_lines']
                when 'periods' then array['fin_periods']
                else array[]::text[] end))
          and (_before is null or (l.created_at, l.id) < (_before, _before_id))
          -- noise: the second leg of a transfer, bookkeeping-only updates, seeded categories
          and not (l.table_name = 'fin_transactions' and l.action = 'INSERT'
                   and l.new_data->>'transfer_group_id' is not null and l.new_data->>'direction' = 'in')
          and not (l.action = 'UPDATE' and m.id is null
                   and (l.old_data - 'updated_at') = (l.new_data - 'updated_at'))
          and not (l.table_name = 'fin_categories' and l.action = 'INSERT' and l.actor_user_id is null)
          and not (l.table_name = 'fin_settings' and l.action = 'INSERT')
        order by l.created_at desc, l.id desc
        limit least(greatest(_limit, 1), 200)
      ) r), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.fin_audit_list(uuid, text, timestamptz, uuid, int) from public, anon;
grant execute on function public.fin_audit_list(uuid, text, timestamptz, uuid, int) to authenticated;
