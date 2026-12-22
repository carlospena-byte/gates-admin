-- Deactivate / reactivate a resident without losing their data.
--
-- Deactivating does what removing does (revoke pending invitations, delete
-- the unit_members row, end their auth sessions so the mobile app signs out)
-- but keeps the unit_residents row with is_active = false. Reactivating
-- flips the flag back and, if the person already has an account, restores
-- their unit_members row — no new invitation needed.
--
-- unit_resident_status() gains an 'inactive' value so the admin UI can show it.

create or replace function public.unit_resident_status(_unit_id uuid, _email text, _unit_resident_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _is_member boolean;
  _resident_active boolean;
  _latest_status text;
  _latest_expires timestamptz;
begin
  select is_active into _resident_active
  from public.unit_residents where id = _unit_resident_id;

  if _resident_active is false then
    return 'inactive';
  end if;

  select exists (
    select 1
    from public.profiles p
    join public.unit_members um on um.user_id = p.user_id
    where p.email = _email and um.unit_id = _unit_id
  ) into _is_member;

  if _is_member then
    return 'active';
  end if;

  select ui.status, ui.expires_at into _latest_status, _latest_expires
  from public.unit_invitations ui
  where ui.unit_resident_id = _unit_resident_id
  order by ui.created_at desc
  limit 1;

  if _latest_status = 'pending' and _latest_expires >= now() then
    return 'invited';
  elsif _latest_status is not null then
    return 'expired';
  else
    return 'not_invited';
  end if;
end;
$$;

alter function public.unit_resident_status(uuid, text, uuid) owner to postgres;
grant execute on function public.unit_resident_status(uuid, text, uuid) to authenticated;
grant execute on function public.unit_resident_status(uuid, text, uuid) to service_role;

-- Remembers whether the resident had real access when they were deactivated,
-- so reactivating restores it only for them (never grants access to someone
-- who was merely invited).
alter table public.unit_residents
  add column if not exists had_access_when_deactivated boolean not null default false;

-- Returns whether real access changed: revoked (deactivate) or restored
-- (reactivate).
create or replace function public.set_unit_resident_active(_id uuid, _active boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  _resident public.unit_residents;
  _user_id uuid;
  _had_membership boolean := false;
begin
  select * into _resident from public.unit_residents where id = _id;
  if _resident is null then
    raise exception 'Resident not found';
  end if;

  if not is_residential_admin(_resident.residential_id) then
    raise exception 'Not authorized to update this resident';
  end if;

  select user_id into _user_id
  from public.profiles
  where email = _resident.email;

  if _active then
    update public.unit_residents
    set is_active = true, had_access_when_deactivated = false
    where id = _id;

    if _user_id is not null and _resident.had_access_when_deactivated then
      insert into public.unit_members (unit_id, residential_id, user_id)
      values (_resident.unit_id, _resident.residential_id, _user_id)
      on conflict (unit_id, user_id) do nothing;
      return true;
    end if;
    return false;
  end if;

  update public.unit_invitations
  set status = 'revoked'
  where unit_resident_id = _id
    and status = 'pending';

  if _user_id is not null then
    delete from public.unit_members
    where unit_id = _resident.unit_id and user_id = _user_id
    returning true into _had_membership;

    if _had_membership then
      delete from auth.sessions where user_id = _user_id;
    end if;
  end if;

  update public.unit_residents
  set is_active = false, had_access_when_deactivated = coalesce(_had_membership, false)
  where id = _id;

  return coalesce(_had_membership, false);
end;
$$;

alter function public.set_unit_resident_active(uuid, boolean) owner to postgres;
grant execute on function public.set_unit_resident_active(uuid, boolean) to authenticated;
