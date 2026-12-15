-- Walk-ins registered at the gate get their own visit type instead of being
-- stored as "frequent" (which made them show up as a standing access).
alter table public.visitors drop constraint if exists visitors_visit_type_check;
alter table public.visitors
  add constraint visitors_visit_type_check
  check (visit_type in ('frequent', 'delivery', 'fastlane', 'gate'));

-- Walk-ins already created as frequent (no recurrence = not a standing access)
-- by the gate flow carry the "Sin reporte previo" note.
update public.visitors
set visit_type = 'gate', visitor_role = null
where visit_type = 'frequent'
  and recurrence is null
  and notes like 'Sin reporte previo%';
