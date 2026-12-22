-- The mobile app asks this before showing the approvals card: board or owner.
create or replace function public.fin_can_approve(_residential_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or public.is_residential_owner(_residential_id)
      or (public.is_finance_viewer(_residential_id) and not public.is_finance_manager(_residential_id));
$$;
revoke all on function public.fin_can_approve(uuid) from public, anon;
grant execute on function public.fin_can_approve(uuid) to authenticated;
