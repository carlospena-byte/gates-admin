-- Fix Supabase linter: security_definer_view on public.location_hierarchy.
--
-- Views run with their owner's privileges by default, which bypasses the RLS
-- on public.locations. security_invoker makes the view enforce the querying
-- user's permissions and RLS policies instead.

alter view public.location_hierarchy set (security_invoker = true);
