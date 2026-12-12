-- Supabase advisors: anon_/authenticated_security_definer_function_executable.
--
-- Postgres grants EXECUTE on new functions to PUBLIC, so anyone holding the
-- public anon key could call every SECURITY DEFINER function through
-- /rest/v1/rpc. Most of them check the caller inside (auth.uid(), is_*_admin),
-- but not all, so this closes the surface at the grant level:
--
--   A) trigger / cron-only / unused functions: no API role needs EXECUTE
--      (triggers are checked at CREATE TRIGGER time, cron runs as postgres).
--   B) pre-login RPCs the apps call before signing in: left untouched.
--   C) every other SECURITY DEFINER function in public: signed-in users and
--      service_role only (no anon, no PUBLIC).
--
-- RLS helpers (is_platform_admin, is_residential_*, ...) fall under C: no
-- policy that applies to anon/public uses them (checked in pg_policies).

do $$
declare
  fn record;
  pre_login constant text[] := array[
    'check_email_login_status',  -- login screen: active / invited / unknown
    'get_app_status',            -- maintenance and forced-update gate
    'validate_unit_invitation'   -- invitation code screen (before account exists)
  ];
  internal_only constant text[] := array[
    'handle_auth_user_created', 'handle_auth_user_email_changed',
    'log_audit_event', 'notify_booking_status', 'notify_incident_update',
    'notify_new_installment', 'restrict_incident_reporter_update',
    'set_residential_code', 'sync_installment_payments',
    'sync_profile_to_unit_residents', 'rls_auto_enable',
    'expire_stale_visits_and_bookings',  -- pg_cron job, runs as postgres
    'unit_resident_status'               -- unused by any client
  ];
begin
  for fn in
    select p.oid::regprocedure as sig, p.proname as name
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    if fn.name = any (pre_login) then
      continue;
    elsif fn.name = any (internal_only) then
      execute format('revoke execute on function %s from public, anon, authenticated', fn.sig);
    else
      execute format('revoke execute on function %s from public, anon', fn.sig);
      execute format('grant execute on function %s to authenticated, service_role', fn.sig);
    end if;
  end loop;
end
$$;
