-- gates-admin: tell the admins when a resident cancels their own incident.
--
-- A resident can withdraw an incident while it is still 'new' (see
-- 20261107000000). The row just flips to 'cancelled', so it silently drops out
-- of the "new" counter and an admin who already saw it, assigned it or sent
-- someone has no way to know they should stop.
--
-- Same mechanism as 'booking_cancelled_paid': a persistent admin_alerts row
-- (bell + Notifications inbox) plus a push to admins using the mobile app.
-- Only resident-initiated cancellations alert; an admin cancelling from the
-- panel already knows.

alter table public.admin_alerts
  add column if not exists incident_id uuid references public.incidents(id) on delete cascade;

create index if not exists idx_admin_alerts_incident on public.admin_alerts (incident_id);

create or replace function public.notify_admins_incident_cancelled()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resident text;
  v_unit_name text;
  v_assignee text;
  v_summary text;
begin
  -- Resident-initiated only (admins/service role cancelling know already).
  if auth.uid() is null
     or auth.uid() is distinct from new.reported_by
     or is_platform_admin()
     or is_residential_admin(new.residential_id) then
    return null;
  end if;

  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email, 'Residente')
    into v_resident
  from public.profiles p where p.user_id = new.reported_by;

  select u.name into v_unit_name from public.units u where u.id = new.unit_id;

  if new.assigned_to is not null then
    select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email)
      into v_assignee
    from public.profiles p where p.user_id = new.assigned_to;
  end if;

  v_summary := format(
    '%s (%s) canceló su incidencia "%s".%s Si ya estaba atendiéndose, hay que detenerla.',
    coalesce(v_resident, 'Residente'),
    coalesce(v_unit_name, 'sin unidad'),
    new.title,
    case when new.assigned_to is not null
      then ' Estaba asignada a ' || coalesce(v_assignee, 'alguien') || '.'
      else ''
    end
  );

  insert into public.admin_alerts (residential_id, kind, title, body, details, incident_id)
  values (
    new.residential_id,
    'incident_cancelled',
    'Incidencia cancelada por el residente',
    v_summary,
    jsonb_build_object(
      'resident', v_resident,
      'unit', v_unit_name,
      'incident', new.title,
      'assignee', v_assignee
    ),
    new.id
  );

  -- Also push admins who use the mobile app.
  insert into public.push_notifications (
    residential_id, title, body, destination, audience, status, scheduled_at
  )
  values (
    new.residential_id, 'Incidencia cancelada', left(v_summary, 500),
    'home', 'admins', 'scheduled', now()
  );

  return null;
end;
$$;

revoke all on function public.notify_admins_incident_cancelled() from public, anon, authenticated;

drop trigger if exists notify_admins_incident_cancelled on public.incidents;
create trigger notify_admins_incident_cancelled
  after update of status on public.incidents
  for each row
  when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function public.notify_admins_incident_cancelled();
