-- Supabase advisor fixes (security + performance).
-- 1) Pin search_path on public trigger/helper functions.
-- 2) Wrap auth.<fn>() / current_setting() in (select ...) inside RLS policies so
--    Postgres evaluates them once per statement instead of once per row.
-- Behaviour is unchanged; no policy is added, removed or re-targeted.

alter function public.update_updated_at_column() set search_path = public;
alter function public.sync_platform_plan_anchor_pricing() set search_path = public;
alter function public.cascade_platform_plan_anchor_pricing() set search_path = public;
alter function public.check_amenity_booking_not_blacked_out() set search_path = public;
alter function public.guard_deletion_schedule() set search_path = public;
alter function public.set_bulletin_published_at() set search_path = public;
alter function public.charge_late_fee(numeric,text,numeric,text,date,date) set search_path = public;
alter function public.amenities_single_featured() set search_path = public;

alter policy "access_logs: unit members select" on public.access_logs
  using ((EXISTS ( SELECT 1
   FROM (visitors v
     JOIN unit_members um ON ((um.unit_id = v.unit_id)))
  WHERE ((v.id = access_logs.visitor_id) AND (um.user_id = (select auth.uid()))))));
alter policy "amenity_bookings: delete own or admin" on public.amenity_bookings
  using (((user_id = (select auth.uid())) OR is_platform_admin() OR is_residential_admin(residential_id)));
alter policy "amenity_bookings: insert self" on public.amenity_bookings
  with check (((user_id = (select auth.uid())) AND is_residential_member(residential_id) AND (NOT is_residential_security(residential_id))));
alter policy "amenity_bookings: select own or residential admin" on public.amenity_bookings
  using (((user_id = (select auth.uid())) OR is_platform_admin() OR is_residential_admin(residential_id)));
alter policy "amenity_bookings: update own or admin" on public.amenity_bookings
  using (((user_id = (select auth.uid())) OR is_platform_admin() OR is_residential_admin(residential_id)))
  with check (((user_id = (select auth.uid())) OR is_platform_admin() OR is_residential_admin(residential_id)));
alter policy "announcement_reads: self manage" on public.announcement_reads
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "device_tokens: own manage" on public.device_tokens
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "incident_attachments: members select" on public.incident_attachments
  using ((is_residential_member(residential_id) AND (EXISTS ( SELECT 1
   FROM incidents i
  WHERE ((i.id = incident_attachments.incident_id) AND (i.reported_by = (select auth.uid())))))));
alter policy "incident_attachments: reporter delete while new" on public.incident_attachments
  using ((EXISTS ( SELECT 1
   FROM incidents i
  WHERE ((i.id = incident_attachments.incident_id) AND (i.reported_by = (select auth.uid())) AND (i.status = 'new'::text)))));
alter policy "incident_attachments: security select" on public.incident_attachments
  using ((is_residential_security(residential_id) AND (EXISTS ( SELECT 1
   FROM incidents i
  WHERE ((i.id = incident_attachments.incident_id) AND (i.reported_by = (select auth.uid())))))));
alter policy "incidents: members select" on public.incidents
  using ((is_residential_member(residential_id) AND (reported_by = (select auth.uid()))));
alter policy "incidents: members update own new" on public.incidents
  using ((is_residential_member(residential_id) AND (reported_by = (select auth.uid())) AND (status = 'new'::text)))
  with check ((is_residential_member(residential_id) AND (reported_by = (select auth.uid())) AND (status = ANY (ARRAY['new'::text, 'cancelled'::text]))));
alter policy "incidents: security select" on public.incidents
  using ((is_residential_security(residential_id) AND (reported_by = (select auth.uid()))));
alter policy "incidents: security update" on public.incidents
  using ((is_residential_security(residential_id) AND (reported_by = (select auth.uid()))))
  with check ((is_residential_security(residential_id) AND (reported_by = (select auth.uid()))));
alter policy "incidents: type role select" on public.incidents
  using ((EXISTS ( SELECT 1
   FROM (incident_type_roles itr
     JOIN residential_users ru ON (((ru.residential_id = incidents.residential_id) AND (ru.user_id = (select auth.uid())))))
  WHERE ((itr.incident_type_id = incidents.incident_type_id) AND (itr.role = ru.role)))));
alter policy "incidents: type role update" on public.incidents
  using ((EXISTS ( SELECT 1
   FROM (incident_type_roles itr
     JOIN residential_users ru ON (((ru.residential_id = incidents.residential_id) AND (ru.user_id = (select auth.uid())))))
  WHERE ((itr.incident_type_id = incidents.incident_type_id) AND (itr.role = ru.role)))))
  with check ((EXISTS ( SELECT 1
   FROM (incident_type_roles itr
     JOIN residential_users ru ON (((ru.residential_id = incidents.residential_id) AND (ru.user_id = (select auth.uid())))))
  WHERE ((itr.incident_type_id = incidents.incident_type_id) AND (itr.role = ru.role)))));
alter policy "platform_admins: select self" on public.platform_admins
  using ((user_id = (select auth.uid())));
alter policy "profiles: residential members view" on public.profiles
  using ((EXISTS ( SELECT 1
   FROM residential_users ru1
  WHERE ((ru1.user_id = profiles.user_id) AND (EXISTS ( SELECT 1
           FROM residential_users ru2
          WHERE ((ru2.user_id = (select auth.uid())) AND (ru2.residential_id = ru1.residential_id))))))));
alter policy "profiles: select self" on public.profiles
  using ((user_id = (select auth.uid())));
alter policy "profiles: update self" on public.profiles
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "profiles: upsert self" on public.profiles
  with check ((user_id = (select auth.uid())));
alter policy "residential_users: self view" on public.residential_users
  using ((user_id = (select auth.uid())));
alter policy "residentials: insert owner" on public.residentials
  with check ((owner_user_id = (select auth.uid())));
alter policy "residentials: select platform or member" on public.residentials
  using (((owner_user_id = (select auth.uid())) OR is_platform_admin() OR is_residential_member(id)));
alter policy "user_notifications: own mark read" on public.user_notifications
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "user_notifications: own read" on public.user_notifications
  using ((user_id = (select auth.uid())));
alter policy "visitors: members manage own unit" on public.visitors
  with check ((is_residential_member(residential_id) AND (unit_id IN ( SELECT unit_members.unit_id
   FROM unit_members
  WHERE (unit_members.user_id = (select auth.uid()))))));
alter policy "visitors: members update own unit" on public.visitors
  using ((is_residential_member(residential_id) AND (unit_id IN ( SELECT unit_members.unit_id
   FROM unit_members
  WHERE (unit_members.user_id = (select auth.uid()))))))
  with check ((is_residential_member(residential_id) AND (unit_id IN ( SELECT unit_members.unit_id
   FROM unit_members
  WHERE (unit_members.user_id = (select auth.uid()))))));
