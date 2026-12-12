-- 20261212000200 revoked EXECUTE on unit_resident_status as "unused", but the
-- view unit_residents_with_status calls it (security_invoker view, so the
-- caller needs EXECUTE). Restore it for signed-in users and service_role.
revoke execute on function public.unit_resident_status(uuid, text, uuid) from public, anon;
grant execute on function public.unit_resident_status(uuid, text, uuid) to authenticated, service_role;
