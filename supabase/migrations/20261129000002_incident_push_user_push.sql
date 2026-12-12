-- gates-admin: the incident push now goes through the generic send-user-push
-- edge function (renamed from send-incident-notification, which booking pushes
-- share). Only the endpoint changed; text, inbox row and best-effort behaviour
-- are identical to 20261124000000.
-- DEPLOY ORDER: deploy the send-user-push function BEFORE applying this
-- migration (and 20261129000001), then delete the old send-incident-notification
-- function. Applying it earlier makes the push 404 (the status change still
-- succeeds; only the push is lost).

create extension if not exists pg_net;

create or replace function public.notify_incident_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status_changed boolean;
  v_priority_changed boolean;
  v_status_text text;
  v_priority_text text;
  v_body text;
  v_title text := 'Actualización de tu reporte';
  v_data jsonb;
  base_url text;
  service_key text;
begin
  if new.reported_by is null or auth.uid() is not distinct from new.reported_by then
    return new;
  end if;

  -- Moving back to 'new' is not news for the reporter.
  v_status_changed := new.status is distinct from old.status and new.status <> 'new';
  v_priority_changed := new.priority is distinct from old.priority;
  if not v_status_changed and not v_priority_changed then
    return new;
  end if;

  v_status_text := case new.status
    when 'in_progress' then 'en proceso'
    when 'resolved' then 'resuelto'
    when 'cancelled' then 'cancelado'
    else 'cerrado'
  end;
  v_priority_text := case new.priority
    when 'low' then 'baja'
    when 'medium' then 'media'
    when 'high' then 'alta'
    else 'urgente'
  end;

  v_body := case
    when v_status_changed and v_priority_changed then
      format('"%s" ahora está %s con prioridad %s.', new.title, v_status_text, v_priority_text)
    when v_status_changed then
      format('"%s" ahora está %s.', new.title, v_status_text)
    else
      format('La prioridad de "%s" cambió a %s.', new.title, v_priority_text)
  end;

  v_data := jsonb_build_object(
    'type', 'incident',
    'incident_id', new.id,
    'residential_id', new.residential_id
  );

  insert into public.user_notifications (user_id, residential_id, type, title, body, data)
  values (new.reported_by, new.residential_id, 'incident', v_title, v_body, v_data);

  -- Push is best effort: it must never block or fail the incident update.
  begin
    select decrypted_secret into base_url
      from vault.decrypted_secrets where name = 'project_url';
    select decrypted_secret into service_key
      from vault.decrypted_secrets where name = 'service_role_key';

    if base_url is null or service_key is null then
      raise warning 'incident push skipped: vault secrets project_url/service_role_key are not set';
    else
      perform net.http_post(
        url := base_url || '/functions/v1/send-user-push',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || service_key
        ),
        body := jsonb_build_object(
          'userId', new.reported_by,
          'title', v_title,
          'body', v_body,
          'data', v_data
        )
      );
    end if;
  exception when others then
    raise warning 'incident push failed: %', sqlerrm;
  end;

  return new;
end;
$$;

alter function public.notify_incident_update() owner to postgres;
