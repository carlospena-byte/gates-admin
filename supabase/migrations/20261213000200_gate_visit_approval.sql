-- Walk-in visits at the gate: the guard registers someone the resident did not
-- report, the resident gets a push and approves or denies it from the app.
--
--   awaiting_approval --(resident approves)--> active   (guard lets them in)
--   awaiting_approval --(resident denies)----> rejected
--
-- 'active' is already something the guard can check in (accessLogService
-- claims pending_registration / scheduled / active), so approval needs no
-- extra step on the guard side beyond the usual check-in.

alter table public.visitors drop constraint if exists visitors_status_check;
alter table public.visitors
  add constraint visitors_status_check
  check (status in ('pending_registration', 'awaiting_approval', 'scheduled', 'active', 'inside', 'completed', 'cancelled', 'rejected'));

-- Resident's answer. Security definer + explicit unit-membership check so the
-- only transition a resident can force is awaiting_approval -> active/rejected
-- on a visit of their own unit.
create or replace function public.respond_to_gate_visit(_visitor_id uuid, _approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _updated int;
begin
  update public.visitors v
  set status = case when _approve then 'active' else 'rejected' end
  where v.id = _visitor_id
    and v.status = 'awaiting_approval'
    and v.unit_id in (select unit_id from public.unit_members where user_id = auth.uid());
  get diagnostics _updated = row_count;
  if _updated = 0 then
    raise exception 'This visit is no longer waiting for your answer' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.respond_to_gate_visit(uuid, boolean) from public, anon;
grant execute on function public.respond_to_gate_visit(uuid, boolean) to authenticated;

-- Unanswered requests end as cancelled at the local midnight, like no-shows.
create or replace function public.expire_stale_visits_and_bookings()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.visitors
  set status = 'cancelled'
  where status in ('pending_registration', 'awaiting_approval', 'scheduled', 'active')
    and valid_until < now();

  update public.amenity_bookings
  set status = 'expired'
  where status = 'pending'
    and end_time < now();
end;
$$;

alter function public.expire_stale_visits_and_bookings() owner to postgres;
