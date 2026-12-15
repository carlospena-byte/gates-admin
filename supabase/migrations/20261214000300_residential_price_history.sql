-- gates-admin: price-change log + required reason
--
-- 1. A negotiated price (price_per_unit_override) must come with a reason.
-- 2. Every change to a residential's price or reason is logged with date and author,
--    including its initial value at creation. NULL override = list price.

alter table public.residentials
  drop constraint if exists residentials_price_note_required_check;
alter table public.residentials
  add constraint residentials_price_note_required_check
  check (price_per_unit_override is null or btrim(coalesce(price_note, '')) <> '');

create table if not exists public.residential_price_history (
  id uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials(id) on delete cascade,
  price_per_unit_override numeric,
  price_note text,
  changed_by uuid,
  created_at timestamptz not null default now(),
  constraint residential_price_history_changed_by_fkey
    foreign key (changed_by) references public.profiles(user_id) on delete set null
);

create index if not exists residential_price_history_residential_idx
  on public.residential_price_history (residential_id, created_at desc);

alter table public.residential_price_history enable row level security;

drop policy if exists "residential_price_history: platform admin select" on public.residential_price_history;
create policy "residential_price_history: platform admin select"
  on public.residential_price_history for select to authenticated
  using ((select public.is_platform_admin()));

grant select on public.residential_price_history to authenticated;

create or replace function public.log_residential_price_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     or new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note then
    insert into public.residential_price_history (residential_id, price_per_unit_override, price_note, changed_by)
    values (new.id, new.price_per_unit_override, new.price_note, auth.uid());
  end if;
  return new;
end;
$$;

revoke all on function public.log_residential_price_change() from public, anon, authenticated;

drop trigger if exists residentials_log_price_change on public.residentials;
create trigger residentials_log_price_change
after insert or update on public.residentials
for each row execute function public.log_residential_price_change();
