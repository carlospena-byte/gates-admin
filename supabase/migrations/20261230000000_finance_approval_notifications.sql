-- Approvals: live updates on screen and notifications (bell inbox + push).

alter table public.fin_approvals add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'fin_approvals'
  ) then
    alter publication supabase_realtime add table public.fin_approvals;
  end if;
end $$;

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
  -- Touch the request so open screens hear about partial votes too.
  update public.fin_approvals set updated_at = now() where id = r.id;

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

-- A new request tells whoever can approve it; the decision tells who asked.
create or replace function public.notify_fin_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_body text;
  v_data jsonb;
  v_users uuid[];
  v_user uuid;
  base_url text;
  service_key text;
begin
  v_body := format('%s · $%s',
    coalesce(nullif(new.description, ''), 'Gasto'), to_char(new.amount, 'FM999,999,990.00'));

  if tg_op = 'INSERT' then
    v_title := 'Gasto por aprobar';
    select array_agg(x.user_id) into v_users
    from (
      select user_id from public.residential_users
      where residential_id = new.residential_id and is_active and role in ('board', 'owner')
      union
      select owner_user_id from public.residentials where id = new.residential_id
    ) x
    join public.profiles p on p.user_id = x.user_id
    where x.user_id is distinct from new.requested_by;
  elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
    v_title := case new.status when 'approved' then 'Gasto aprobado' else 'Gasto rechazado' end;
    if new.decision_reason is not null then
      v_body := v_body || ' · "' || new.decision_reason || '"';
    end if;
    select array_agg(user_id) into v_users from public.profiles
    where user_id = new.requested_by and user_id is distinct from auth.uid();
  else
    return new;
  end if;

  if v_users is null then
    return new;
  end if;

  v_data := jsonb_build_object(
    'type', 'finance_approval', 'approval_id', new.id, 'residential_id', new.residential_id);

  insert into public.user_notifications (user_id, residential_id, type, title, body, data)
  select u, new.residential_id, 'finance_approval', v_title, v_body, v_data from unnest(v_users) u;

  -- Push is best effort: it must never block the request or the decision.
  begin
    select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url';
    select decrypted_secret into service_key from vault.decrypted_secrets where name = 'service_role_key';
    if base_url is null or service_key is null then
      raise warning 'approval push skipped: vault secrets project_url/service_role_key are not set';
    else
      foreach v_user in array v_users loop
        perform net.http_post(
          url := base_url || '/functions/v1/send-user-push',
          headers := jsonb_build_object(
            'Content-Type', 'application/json', 'Authorization', 'Bearer ' || service_key),
          body := jsonb_build_object('userId', v_user, 'title', v_title, 'body', v_body, 'data', v_data)
        );
      end loop;
    end if;
  exception when others then
    raise warning 'approval push failed: %', sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists notify_fin_approval on public.fin_approvals;
create trigger notify_fin_approval after insert or update of status on public.fin_approvals
for each row execute function public.notify_fin_approval();
