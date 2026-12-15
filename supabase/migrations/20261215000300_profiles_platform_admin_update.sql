-- Platform admins edit a residential's owner (first/last name) from the admin sheet.
-- "profiles: platform admin all" only covers SELECT, so that UPDATE matched 0 rows
-- ("Cannot coerce the result to a single JSON object"). Allow platform admins to update profiles.
drop policy if exists "profiles: platform admin update" on public.profiles;
create policy "profiles: platform admin update"
  on public.profiles for update
  to authenticated
  using (is_platform_admin())
  with check (is_platform_admin());
