-- When a deactivated residential becomes active again (admin toggle, new
-- billing date, grace period or an automatic reactivation after payment), tell
-- everyone who belongs to it: an inbox row plus a push through send-user-push.
create extension if not exists pg_net;

create or replace function public.notify_residential_reactivated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title constant text := 'Servicio reactivado';
  v_body constant text := 'Tu residencial ya está activa de nuevo. Ya puedes usar la app.';
  v_data jsonb;
  v_user uuid;
  base_url text;
  service_key text;
begin
  if not (old.is_active is false and new.is_active is true) then
    return new;
  end if;

  v_data := jsonb_build_object('type', 'residential_reactivated', 'residential_id', new.id);

  begin
    select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url';
    select decrypted_secret into service_key from vault.decrypted_secrets where name = 'service_role_key';
  exception when others then
    base_url := null;
  end;

  for v_user in
    select user_id from public.unit_members um
      join public.units u on u.id = um.unit_id where u.residential_id = new.id
    union
    select user_id from public.residential_users where residential_id = new.id and is_active
  loop
    -- Inbox row and push are best effort: they must never block the reactivation.
    begin
      insert into public.user_notifications (user_id, residential_id, type, title, body, data)
      values (v_user, new.id, 'residential_reactivated', v_title, v_body, v_data);

      if base_url is null or service_key is null then
        raise warning 'reactivation push skipped: vault secrets project_url/service_role_key are not set';
      else
        perform net.http_post(
          url := base_url || '/functions/v1/send-user-push',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || service_key
          ),
          body := jsonb_build_object('userId', v_user, 'title', v_title, 'body', v_body, 'data', v_data)
        );
      end if;
    exception when others then
      raise warning 'reactivation notification failed for %: %', v_user, sqlerrm;
    end;
  end loop;

  return new;
end;
$$;

alter function public.notify_residential_reactivated() owner to postgres;
revoke all on function public.notify_residential_reactivated() from public, anon, authenticated;

drop trigger if exists notify_residential_reactivated on public.residentials;
create trigger notify_residential_reactivated
after update of is_active on public.residentials
for each row execute function public.notify_residential_reactivated();
