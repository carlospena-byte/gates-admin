-- gates-admin: featured amenity
-- The resident app's amenity picker shows one amenity as a large "hero" card
-- and the rest as compact cards. Admins choose which one with `is_featured`.
--
-- Rules:
--   * At most one featured amenity per residential. Turning it on for an
--     amenity automatically turns it off for the others (trigger below), so
--     the admin never hits a constraint error when switching the highlight.
--   * Optional: with no featured amenity the app simply renders every
--     amenity as a compact card.

alter table public.amenities
  add column if not exists is_featured boolean not null default false;

-- Safety net: the trigger keeps this true, the index guarantees it.
create unique index if not exists amenities_one_featured_per_residential
  on public.amenities (residential_id)
  where is_featured;

create or replace function public.amenities_single_featured()
returns trigger
language plpgsql
as $$
begin
  if new.is_featured then
    update public.amenities
       set is_featured = false
     where residential_id = new.residential_id
       and id <> new.id
       and is_featured;
  end if;
  return new;
end;
$$;

drop trigger if exists amenities_single_featured on public.amenities;
create trigger amenities_single_featured
  before insert or update of is_featured on public.amenities
  for each row
  when (new.is_featured)
  execute function public.amenities_single_featured();
