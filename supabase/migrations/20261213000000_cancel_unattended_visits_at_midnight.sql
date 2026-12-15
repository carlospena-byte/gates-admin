-- Visits a resident reported for a given day that never showed up must end
-- as 'cancelled' (not 'expired') right after the resident's local midnight.
--
-- Before: the nightly pg_cron job ran at 00:05 *UTC* — ~18:05 in Mexico
-- (UTC-6) — and flipped them to 'expired'. Two problems:
--   1. The status was 'expired'; the product wants 'cancelled'.
--   2. It fired hours before the resident's midnight, so for most of the
--      evening a no-show still read as "upcoming" (and only the ones whose
--      valid_until had already passed were touched, leaving the rest until
--      the next day's run).
--
-- valid_until for one-day visits is already the end of the resident's LOCAL
-- day (the client / create_fastlane_visit shift it by the caller's UTC
-- offset), so "valid_until < now()" is exactly "local midnight has passed".
-- Running the job every 5 minutes makes the flip happen within minutes of
-- local midnight for any timezone. Standing "frequent" accesses use
-- valid_until = 2099 and are never touched. Visits that already entered
-- ('inside') or finished are left alone; 'active' (code issued, never came
-- in) is included.
--
-- Amenity bookings keep their 'expired' behaviour.

create or replace function public.expire_stale_visits_and_bookings()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.visitors
  set status = 'cancelled'
  where status in ('pending_registration', 'scheduled', 'active')
    and valid_until < now();

  update public.amenity_bookings
  set status = 'expired'
  where status = 'pending'
    and end_time < now();
end;
$$;

alter function public.expire_stale_visits_and_bookings() owner to postgres;

-- One-off backfill of what the old job left as 'expired' for visits.
update public.visitors
set status = 'cancelled'
where status = 'expired';

-- Re-schedule: cron.schedule with an existing job name updates it.
select cron.schedule(
  'expire-stale-visits-and-bookings',
  '*/5 * * * *',
  $$select public.expire_stale_visits_and_bookings();$$
);
