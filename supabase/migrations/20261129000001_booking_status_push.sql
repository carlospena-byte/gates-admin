-- gates-admin: push notification when a booking is confirmed or cancelled.
--
-- notify_booking_status (20261120000002) only wrote the in-app inbox row, so
-- an admin approving a booking never reached the resident's lock screen. This
-- keeps the same inbox row and text and, like notify_incident_update, also
-- delivers it as a push through the send-user-push edge function
-- (it is a generic "push this title/body/data to one user" function: userId,
-- title, body, data), authenticated with the Vault secrets `project_url` and
-- `service_role_key`. The push is best effort: if the secrets are missing or
-- the call fails, the inbox row is still written and the status change goes
-- through.
-- The app already routes a `booking` push to the booking
-- (lib/core/notifications/push_navigation.dart).

create extension if not exists pg_net;

create or replace function public.notify_booking_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amenity text;
  v_amount numeric;
  v_due date;
  v_title text;
  v_body text;
  v_data jsonb;
  base_url text;
  service_key text;
begin
  if new.status is not distinct from old.status
     or new.status not in ('confirmed', 'cancelled')
     or auth.uid() is not distinct from new.user_id then
    return new;
  end if;

  select name into v_amenity from public.amenities where id = new.amenity_id;

  if new.status = 'confirmed' then
    v_title := 'Reserva confirmada';
    v_body := format('Tu reserva de %s fue confirmada.', coalesce(v_amenity, 'la amenidad'));

    select base_amount, due_date into v_amount, v_due
    from public.charge_installments
    where booking_id = new.id and status in ('pending', 'partial');

    if v_amount is not null then
      v_body := v_body || format(
        ' Cobro: $%s, vence el %s.',
        to_char(v_amount, 'FM999,999,990.00'),
        to_char(v_due, 'DD/MM/YYYY')
      );
    end if;
  else
    v_title := 'Reserva cancelada';
    v_body := format('Tu reserva de %s fue cancelada.', coalesce(v_amenity, 'la amenidad'));
  end if;

  v_data := jsonb_build_object(
    'type', 'booking',
    'booking_id', new.id,
    'residential_id', new.residential_id
  );

  insert into public.user_notifications (user_id, residential_id, type, title, body, data)
  values (new.user_id, new.residential_id, 'booking', v_title, v_body, v_data);

  -- Push is best effort: it must never block or fail the status change.
  begin
    select decrypted_secret into base_url
      from vault.decrypted_secrets where name = 'project_url';
    select decrypted_secret into service_key
      from vault.decrypted_secrets where name = 'service_role_key';

    if base_url is null or service_key is null then
      raise warning 'booking push skipped: vault secrets project_url/service_role_key are not set';
    else
      perform net.http_post(
        url := base_url || '/functions/v1/send-user-push',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || service_key
        ),
        body := jsonb_build_object(
          'userId', new.user_id,
          'title', v_title,
          'body', v_body,
          'data', v_data
        )
      );
    end if;
  exception when others then
    raise warning 'booking push failed: %', sqlerrm;
  end;

  return new;
end;
$$;

alter function public.notify_booking_status() owner to postgres;
