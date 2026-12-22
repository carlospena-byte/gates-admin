-- The first resident added to a unit becomes its owner by default (the admin
-- can transfer it later with set_unit_owner()).

create or replace function public.unit_residents_owner_guard()
returns trigger
language plpgsql
as $$
begin
  if not new.is_active
     or (tg_op = 'UPDATE' and new.unit_id is distinct from old.unit_id) then
    new.is_owner := false;
  end if;

  if tg_op = 'INSERT' and new.is_active and not new.is_owner
     and not exists (
       select 1 from public.unit_residents
       where unit_id = new.unit_id and is_owner
     ) then
    new.is_owner := true;
  end if;

  return new;
end;
$$;

-- Units that already have residents but no owner: the earliest active
-- resident becomes the owner.
update public.unit_residents ur
set is_owner = true
where ur.id in (
  select distinct on (r.unit_id) r.id
  from public.unit_residents r
  where r.is_active
    and not exists (
      select 1 from public.unit_residents o
      where o.unit_id = r.unit_id and o.is_owner
    )
  order by r.unit_id, r.created_at, r.id
);
