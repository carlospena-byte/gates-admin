-- A unit's owner: one resident per unit, the only person who will have voice
-- and vote when the voting section exists. Replaces the legacy, never-edited
-- units.owner_user_id (left in place, unused).
--
--  * unit_residents.is_owner, at most one true per unit (partial unique index)
--  * set_unit_owner() marks/unmarks a resident; marking a new one transfers
--    the role from the previous owner
--  * the role is dropped automatically when the resident is deactivated or
--    moved to another unit (never silently kept by someone who lost access)
--  * unit_residents_with_status exposes is_owner

alter table public.unit_residents
  add column if not exists is_owner boolean not null default false;

create unique index if not exists unit_residents_one_owner_per_unit
  on public.unit_residents (unit_id) where is_owner;

-- Carry over legacy owners that are already residents of their unit.
update public.unit_residents ur
set is_owner = true
where ur.id in (
  select distinct on (r.unit_id) r.id
  from public.unit_residents r
  join public.units u on u.id = r.unit_id
  join public.profiles p on p.user_id = u.owner_user_id
  where lower(r.email) = lower(p.email) and r.is_active
  order by r.unit_id, r.created_at
);

create or replace function public.unit_residents_owner_guard()
returns trigger
language plpgsql
as $$
begin
  if not new.is_active
     or (tg_op = 'UPDATE' and new.unit_id is distinct from old.unit_id) then
    new.is_owner := false;
  end if;
  return new;
end;
$$;

drop trigger if exists unit_residents_owner_guard on public.unit_residents;
create trigger unit_residents_owner_guard
  before insert or update on public.unit_residents
  for each row execute function public.unit_residents_owner_guard();

create or replace function public.set_unit_owner(_id uuid, _is_owner boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _resident public.unit_residents;
begin
  select * into _resident from public.unit_residents where id = _id;
  if _resident is null then
    raise exception 'Resident not found';
  end if;

  if not is_residential_admin(_resident.residential_id) then
    raise exception 'Not authorized to update this resident';
  end if;

  if _is_owner then
    if not _resident.is_active then
      raise exception 'An inactive resident cannot be the unit owner';
    end if;
    update public.unit_residents
    set is_owner = false
    where unit_id = _resident.unit_id and is_owner and id <> _id;
  end if;

  update public.unit_residents set is_owner = _is_owner where id = _id;
end;
$$;

alter function public.set_unit_owner(uuid, boolean) owner to postgres;
grant execute on function public.set_unit_owner(uuid, boolean) to authenticated;

-- ur.* is expanded when a view is created, so the new column needs a rebuild.
drop view if exists public.unit_residents_with_status;
create view public.unit_residents_with_status
with (security_invoker = true)
as
select
  ur.id,
  ur.unit_id,
  ur.residential_id,
  ur.email,
  ur.phone,
  ur.is_active,
  ur.is_owner,
  ur.created_at,
  ur.updated_at,
  ur.first_name,
  ur.last_name,
  ur.full_name,
  jsonb_build_object('name', u.name) as units,
  public.unit_resident_status(ur.unit_id, ur.email, ur.id) as status
from public.unit_residents ur
left join public.units u on u.id = ur.unit_id;

grant select on public.unit_residents_with_status to authenticated;
grant select on public.unit_residents_with_status to service_role;
