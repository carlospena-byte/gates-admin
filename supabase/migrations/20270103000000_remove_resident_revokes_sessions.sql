-- Removing a resident from a unit must also sign them out of the mobile app.
-- remove_unit_resident() already deleted their unit_members row; now it also
-- deletes their auth sessions (refresh tokens cascade), so the app can no
-- longer refresh and drops them to the login screen. A new sign-in is still
-- possible if they belong to another unit.

create or replace function public.remove_unit_resident(_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  _resident public.unit_residents;
  _member_user_id uuid;
  _revoked_access boolean := false;
begin
  select * into _resident from public.unit_residents where id = _id;
  if _resident is null then
    raise exception 'Resident not found';
  end if;

  if not is_residential_admin(_resident.residential_id) then
    raise exception 'Not authorized to remove this resident';
  end if;

  update public.unit_invitations
  set status = 'revoked'
  where unit_resident_id = _id
    and status = 'pending';

  select p.user_id into _member_user_id
  from public.profiles p
  join public.unit_members um on um.user_id = p.user_id
  where p.email = _resident.email
    and um.unit_id = _resident.unit_id;

  if _member_user_id is not null then
    delete from public.unit_members
    where unit_id = _resident.unit_id and user_id = _member_user_id;

    delete from auth.sessions where user_id = _member_user_id;

    _revoked_access := true;
  end if;

  delete from public.unit_residents where id = _id;

  return _revoked_access;
end;
$$;

alter function public.remove_unit_resident(uuid) owner to postgres;
grant execute on function public.remove_unit_resident(uuid) to authenticated;
