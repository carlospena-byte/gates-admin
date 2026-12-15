-- gates-admin: linking a resident who already has an app account to another
-- unit, without a code.
--
-- The admin already tries this (inviteOrLinkResident: find_profile_id_by_email
-- -> unit_members), and only falls back to an emailed code when no account is
-- found. In production that lookup missed an existing account because the
-- admin typed the email in capitals (cepa1988@LIVE.COM): the lookup compared
-- text exactly, so the resident got a code they had no screen to redeem.
--
-- 1. unit_residents.email is stored lower-cased and trimmed, like
--    unit_invitations.email already was, so every `email = email` comparison
--    (profile fill on accept, status, removal) agrees. Existing rows are
--    normalised.
-- 2. find_profile_id_by_email matches case-insensitively.
-- 3. When an admin links an existing account to a unit, the resident gets an
--    inbox entry and a push ("te agregaron a <unidad>") carrying the unit id,
--    so tapping it opens the app on that unit. Links the resident makes
--    themselves (accept_unit_invitation) don't notify.

update public.unit_residents
set email = lower(trim(email))
where email <> lower(trim(email));

create or replace function public.normalize_unit_resident_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(trim(new.email));
  return new;
end;
$$;

drop trigger if exists normalize_unit_resident_email on public.unit_residents;
create trigger normalize_unit_resident_email
  before insert or update of email on public.unit_residents
  for each row execute function public.normalize_unit_resident_email();

create or replace function public.find_profile_id_by_email(_email text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id
  from public.profiles p
  where lower(p.email) = lower(trim(_email))
    and (
      is_platform_admin()
      or exists (
        select 1 from public.residential_users ru
        where ru.user_id = auth.uid()
          and ru.role in ('owner', 'admin')
      )
    )
  limit 1;
$$;

create extension if not exists pg_net;

create or replace function public.notify_unit_member_added()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit text;
  v_residential text;
  v_title text := 'Nueva unidad vinculada';
  v_body text;
  v_data jsonb;
  base_url text;
  service_key text;
begin
  -- Only links made by someone else (an admin). A resident redeeming their
  -- own invitation is already looking at the app.
  if auth.uid() is null or auth.uid() = new.user_id then
    return new;
  end if;

  select u.name, r.name into v_unit, v_residential
  from public.units u
  join public.residentials r on r.id = u.residential_id
  where u.id = new.unit_id;

  v_body := format(
    'Te agregaron a %s en %s. Ya puedes cambiar de unidad desde tu perfil.',
    coalesce(v_unit, 'una unidad'),
    coalesce(v_residential, 'tu residencial')
  );
  v_data := jsonb_build_object(
    'type', 'deeplink',
    'route', '/profile',
    'unit_id', new.unit_id,
    'residential_id', new.residential_id
  );

  insert into public.user_notifications (user_id, residential_id, type, title, body, data)
  values (new.user_id, new.residential_id, 'deeplink', v_title, v_body, v_data);

  -- Best effort: the link itself must never fail because of the push.
  begin
    select decrypted_secret into base_url
      from vault.decrypted_secrets where name = 'project_url';
    select decrypted_secret into service_key
      from vault.decrypted_secrets where name = 'service_role_key';

    if base_url is null or service_key is null then
      raise warning 'unit added push skipped: vault secrets project_url/service_role_key are not set';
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
    raise warning 'unit added push failed: %', sqlerrm;
  end;

  return new;
end;
$$;

alter function public.notify_unit_member_added() owner to postgres;
revoke execute on function public.notify_unit_member_added() from public, anon, authenticated;

drop trigger if exists notify_unit_member_added on public.unit_members;
create trigger notify_unit_member_added
  after insert on public.unit_members
  for each row execute function public.notify_unit_member_added();
