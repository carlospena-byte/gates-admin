-- Merge overlapping permissive RLS policies (Supabase advisor: multiple_permissive_policies).
-- Permissive policies are OR'd by Postgres, so replacing
--   owner admin manage (ALL) + platform admin all (ALL) [+ one SELECT policy]
-- by one policy per action with the predicates OR'd grants exactly the same rows.
-- Only tables of that exact shape are touched; incidents, visitors, access_logs,
-- amenity_bookings, profiles, residential_users, ... are intentionally left as is.

-- addon_items
drop policy "addon_items: members view" on public.addon_items;
drop policy "addon_items: owner admin manage" on public.addon_items;
drop policy "addon_items: platform admin all" on public.addon_items;
create policy "addon_items: select" on public.addon_items
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "addon_items: insert" on public.addon_items
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "addon_items: update" on public.addon_items
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "addon_items: delete" on public.addon_items
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- addon_types
drop policy "addon_types: members view" on public.addon_types;
drop policy "addon_types: owner admin manage" on public.addon_types;
drop policy "addon_types: platform admin all" on public.addon_types;
create policy "addon_types: select" on public.addon_types
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "addon_types: insert" on public.addon_types
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "addon_types: update" on public.addon_types
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "addon_types: delete" on public.addon_types
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- addons
drop policy "addons: members view" on public.addons;
drop policy "addons: owner admin manage" on public.addons;
drop policy "addons: platform admin all" on public.addons;
create policy "addons: select" on public.addons
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "addons: insert" on public.addons
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "addons: update" on public.addons
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "addons: delete" on public.addons
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- amenities
drop policy "amenities: owner admin manage" on public.amenities;
drop policy "amenities: platform admin all" on public.amenities;
drop policy "amenities: security member view" on public.amenities;
create policy "amenities: select" on public.amenities
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "amenities: insert" on public.amenities
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "amenities: update" on public.amenities
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "amenities: delete" on public.amenities
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- amenity_blackouts
drop policy "amenity_blackouts: member select" on public.amenity_blackouts;
drop policy "amenity_blackouts: owner admin manage" on public.amenity_blackouts;
drop policy "amenity_blackouts: platform admin all" on public.amenity_blackouts;
create policy "amenity_blackouts: select" on public.amenity_blackouts
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "amenity_blackouts: insert" on public.amenity_blackouts
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "amenity_blackouts: update" on public.amenity_blackouts
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "amenity_blackouts: delete" on public.amenity_blackouts
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- amenity_booking_limits
drop policy "amenity_booking_limits: member select" on public.amenity_booking_limits;
drop policy "amenity_booking_limits: owner admin manage" on public.amenity_booking_limits;
drop policy "amenity_booking_limits: platform admin all" on public.amenity_booking_limits;
create policy "amenity_booking_limits: select" on public.amenity_booking_limits
  for select to authenticated
  using (((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_booking_limits.amenity_id) AND is_residential_admin(a.residential_id)))))) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_booking_limits.amenity_id) AND is_residential_member(a.residential_id))))));
create policy "amenity_booking_limits: insert" on public.amenity_booking_limits
  for insert to authenticated
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_booking_limits.amenity_id) AND is_residential_admin(a.residential_id))))));
create policy "amenity_booking_limits: update" on public.amenity_booking_limits
  for update to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_booking_limits.amenity_id) AND is_residential_admin(a.residential_id))))))
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_booking_limits.amenity_id) AND is_residential_admin(a.residential_id))))));
create policy "amenity_booking_limits: delete" on public.amenity_booking_limits
  for delete to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_booking_limits.amenity_id) AND is_residential_admin(a.residential_id))))));

-- amenity_images
drop policy "amenity_images: member select" on public.amenity_images;
drop policy "amenity_images: owner admin manage" on public.amenity_images;
drop policy "amenity_images: platform admin all" on public.amenity_images;
create policy "amenity_images: select" on public.amenity_images
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "amenity_images: insert" on public.amenity_images
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "amenity_images: update" on public.amenity_images
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "amenity_images: delete" on public.amenity_images
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- amenity_services
drop policy "amenity_services: member select" on public.amenity_services;
drop policy "amenity_services: owner admin manage" on public.amenity_services;
drop policy "amenity_services: platform admin all" on public.amenity_services;
create policy "amenity_services: select" on public.amenity_services
  for select to authenticated
  using (((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_services.amenity_id) AND is_residential_admin(a.residential_id)))))) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_services.amenity_id) AND is_residential_member(a.residential_id))))));
create policy "amenity_services: insert" on public.amenity_services
  for insert to authenticated
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_services.amenity_id) AND is_residential_admin(a.residential_id))))));
create policy "amenity_services: update" on public.amenity_services
  for update to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_services.amenity_id) AND is_residential_admin(a.residential_id))))))
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_services.amenity_id) AND is_residential_admin(a.residential_id))))));
create policy "amenity_services: delete" on public.amenity_services
  for delete to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM amenities a   WHERE ((a.id = amenity_services.amenity_id) AND is_residential_admin(a.residential_id))))));

-- announcements
drop policy "announcements: members view published" on public.announcements;
drop policy "announcements: owner admin manage" on public.announcements;
drop policy "announcements: platform admin all" on public.announcements;
create policy "announcements: select" on public.announcements
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (((status = 'published'::text) AND ((publish_at IS NULL) OR (publish_at <= now())) AND (audience = 'everyone'::text) AND is_residential_member(residential_id))));
create policy "announcements: insert" on public.announcements
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "announcements: update" on public.announcements
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "announcements: delete" on public.announcements
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- bulletin_attachments
drop policy "bulletin_attachments: members view published" on public.bulletin_attachments;
drop policy "bulletin_attachments: owner admin manage" on public.bulletin_attachments;
drop policy "bulletin_attachments: platform admin all" on public.bulletin_attachments;
create policy "bulletin_attachments: select" on public.bulletin_attachments
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_residential_member(residential_id) AND (EXISTS ( SELECT 1    FROM bulletins b   WHERE ((b.id = bulletin_attachments.bulletin_id) AND (b.status = 'published'::text)))))));
create policy "bulletin_attachments: insert" on public.bulletin_attachments
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "bulletin_attachments: update" on public.bulletin_attachments
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "bulletin_attachments: delete" on public.bulletin_attachments
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- bulletins
drop policy "bulletins: members view published" on public.bulletins;
drop policy "bulletins: owner admin manage" on public.bulletins;
drop policy "bulletins: platform admin all" on public.bulletins;
create policy "bulletins: select" on public.bulletins
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (((status = 'published'::text) AND is_residential_member(residential_id))));
create policy "bulletins: insert" on public.bulletins
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "bulletins: update" on public.bulletins
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "bulletins: delete" on public.bulletins
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- charge_assignments
drop policy "charge_assignments: members view" on public.charge_assignments;
drop policy "charge_assignments: owner admin manage" on public.charge_assignments;
drop policy "charge_assignments: platform admin all" on public.charge_assignments;
create policy "charge_assignments: select" on public.charge_assignments
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "charge_assignments: insert" on public.charge_assignments
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charge_assignments: update" on public.charge_assignments
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charge_assignments: delete" on public.charge_assignments
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- charge_installments
drop policy "charge_installments: owner admin manage" on public.charge_installments;
drop policy "charge_installments: platform admin all" on public.charge_installments;
drop policy "charge_installments: unit members view" on public.charge_installments;
create policy "charge_installments: select" on public.charge_installments
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_unit_member(unit_id)));
create policy "charge_installments: insert" on public.charge_installments
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charge_installments: update" on public.charge_installments
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charge_installments: delete" on public.charge_installments
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- charge_payments
drop policy "charge_payments: owner admin manage" on public.charge_payments;
drop policy "charge_payments: platform admin all" on public.charge_payments;
drop policy "charge_payments: unit members view" on public.charge_payments;
create policy "charge_payments: select" on public.charge_payments
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((EXISTS ( SELECT 1    FROM charge_installments i   WHERE ((i.id = charge_payments.installment_id) AND is_unit_member(i.unit_id))))));
create policy "charge_payments: insert" on public.charge_payments
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charge_payments: update" on public.charge_payments
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charge_payments: delete" on public.charge_payments
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- charges
drop policy "charges: members view" on public.charges;
drop policy "charges: owner admin manage" on public.charges;
drop policy "charges: platform admin all" on public.charges;
create policy "charges: select" on public.charges
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "charges: insert" on public.charges
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charges: update" on public.charges
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "charges: delete" on public.charges
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- incident_type_roles
drop policy "incident_type_roles: members view" on public.incident_type_roles;
drop policy "incident_type_roles: owner admin manage" on public.incident_type_roles;
drop policy "incident_type_roles: platform admin all" on public.incident_type_roles;
create policy "incident_type_roles: select" on public.incident_type_roles
  for select to authenticated
  using (((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM incident_types it   WHERE ((it.id = incident_type_roles.incident_type_id) AND is_residential_admin(it.residential_id)))))) OR ((EXISTS ( SELECT 1    FROM incident_types it   WHERE ((it.id = incident_type_roles.incident_type_id) AND is_residential_member(it.residential_id))))));
create policy "incident_type_roles: insert" on public.incident_type_roles
  for insert to authenticated
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM incident_types it   WHERE ((it.id = incident_type_roles.incident_type_id) AND is_residential_admin(it.residential_id))))));
create policy "incident_type_roles: update" on public.incident_type_roles
  for update to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM incident_types it   WHERE ((it.id = incident_type_roles.incident_type_id) AND is_residential_admin(it.residential_id))))))
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM incident_types it   WHERE ((it.id = incident_type_roles.incident_type_id) AND is_residential_admin(it.residential_id))))));
create policy "incident_type_roles: delete" on public.incident_type_roles
  for delete to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM incident_types it   WHERE ((it.id = incident_type_roles.incident_type_id) AND is_residential_admin(it.residential_id))))));

-- incident_types
drop policy "incident_types: members view" on public.incident_types;
drop policy "incident_types: owner admin manage" on public.incident_types;
drop policy "incident_types: platform admin all" on public.incident_types;
create policy "incident_types: select" on public.incident_types
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "incident_types: insert" on public.incident_types
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "incident_types: update" on public.incident_types
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "incident_types: delete" on public.incident_types
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- location_types
drop policy "location_types: members view" on public.location_types;
drop policy "location_types: owner admin manage" on public.location_types;
drop policy "location_types: platform admin all" on public.location_types;
create policy "location_types: select" on public.location_types
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "location_types: insert" on public.location_types
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "location_types: update" on public.location_types
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "location_types: delete" on public.location_types
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- locations
drop policy "locations: members view" on public.locations;
drop policy "locations: owner admin manage" on public.locations;
drop policy "locations: platform admin all" on public.locations;
create policy "locations: select" on public.locations
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "locations: insert" on public.locations
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "locations: update" on public.locations
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "locations: delete" on public.locations
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- providers
drop policy "providers: member select" on public.providers;
drop policy "providers: owner admin manage" on public.providers;
drop policy "providers: platform admin all" on public.providers;
create policy "providers: select" on public.providers
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (((residential_id IS NULL) OR is_residential_member(residential_id))));
create policy "providers: insert" on public.providers
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "providers: update" on public.providers
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "providers: delete" on public.providers
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- push_notifications
drop policy "push_notifications: owner admin manage" on public.push_notifications;
drop policy "push_notifications: platform admin all" on public.push_notifications;
create policy "push_notifications: admin manage" on public.push_notifications
  for all to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- residential_billing_settings
drop policy "residential_billing_settings: owner admin manage" on public.residential_billing_settings;
drop policy "residential_billing_settings: platform admin all" on public.residential_billing_settings;
create policy "residential_billing_settings: admin manage" on public.residential_billing_settings
  for all to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- services
drop policy "services: member select" on public.services;
drop policy "services: owner admin manage" on public.services;
drop policy "services: platform admin all" on public.services;
create policy "services: select" on public.services
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (((residential_id IS NULL) OR is_residential_member(residential_id))));
create policy "services: insert" on public.services
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "services: update" on public.services
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "services: delete" on public.services
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- unit_addons
drop policy "unit_addons: members view" on public.unit_addons;
drop policy "unit_addons: owner admin manage" on public.unit_addons;
drop policy "unit_addons: platform admin all" on public.unit_addons;
create policy "unit_addons: select" on public.unit_addons
  for select to authenticated
  using (((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM units u   WHERE ((u.id = unit_addons.unit_id) AND is_residential_admin(u.residential_id)))))) OR ((EXISTS ( SELECT 1    FROM units u   WHERE ((u.id = unit_addons.unit_id) AND is_residential_member(u.residential_id))))));
create policy "unit_addons: insert" on public.unit_addons
  for insert to authenticated
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM units u   WHERE ((u.id = unit_addons.unit_id) AND is_residential_admin(u.residential_id))))));
create policy "unit_addons: update" on public.unit_addons
  for update to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM units u   WHERE ((u.id = unit_addons.unit_id) AND is_residential_admin(u.residential_id))))))
  with check ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM units u   WHERE ((u.id = unit_addons.unit_id) AND is_residential_admin(u.residential_id))))));
create policy "unit_addons: delete" on public.unit_addons
  for delete to authenticated
  using ((is_platform_admin()) OR ((EXISTS ( SELECT 1    FROM units u   WHERE ((u.id = unit_addons.unit_id) AND is_residential_admin(u.residential_id))))));

-- unit_invitations
drop policy "unit_invitations: owner admin manage" on public.unit_invitations;
drop policy "unit_invitations: platform admin all" on public.unit_invitations;
create policy "unit_invitations: admin manage" on public.unit_invitations
  for all to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- unit_members
drop policy "unit_members: members view" on public.unit_members;
drop policy "unit_members: owner admin manage" on public.unit_members;
drop policy "unit_members: platform admin all" on public.unit_members;
create policy "unit_members: select" on public.unit_members
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "unit_members: insert" on public.unit_members
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_members: update" on public.unit_members
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_members: delete" on public.unit_members
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- unit_rental_payments
drop policy "unit_rental_payments: members view" on public.unit_rental_payments;
drop policy "unit_rental_payments: owner admin manage" on public.unit_rental_payments;
drop policy "unit_rental_payments: platform admin all" on public.unit_rental_payments;
create policy "unit_rental_payments: select" on public.unit_rental_payments
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "unit_rental_payments: insert" on public.unit_rental_payments
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_rental_payments: update" on public.unit_rental_payments
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_rental_payments: delete" on public.unit_rental_payments
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- unit_rentals
drop policy "unit_rentals: members view" on public.unit_rentals;
drop policy "unit_rentals: owner admin manage" on public.unit_rentals;
drop policy "unit_rentals: platform admin all" on public.unit_rentals;
create policy "unit_rentals: select" on public.unit_rentals
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "unit_rentals: insert" on public.unit_rentals
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_rentals: update" on public.unit_rentals
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_rentals: delete" on public.unit_rentals
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- unit_residents
drop policy "unit_residents: members view" on public.unit_residents;
drop policy "unit_residents: owner admin manage" on public.unit_residents;
drop policy "unit_residents: platform admin all" on public.unit_residents;
create policy "unit_residents: select" on public.unit_residents
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "unit_residents: insert" on public.unit_residents
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_residents: update" on public.unit_residents
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_residents: delete" on public.unit_residents
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- unit_types
drop policy "unit_types: members view" on public.unit_types;
drop policy "unit_types: owner admin manage" on public.unit_types;
drop policy "unit_types: platform admin all" on public.unit_types;
create policy "unit_types: select" on public.unit_types
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR (is_residential_member(residential_id)));
create policy "unit_types: insert" on public.unit_types
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_types: update" on public.unit_types
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "unit_types: delete" on public.unit_types
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));

-- units
drop policy "units: owner admin manage" on public.units;
drop policy "units: platform admin all" on public.units;
drop policy "units: security member view" on public.units;
create policy "units: select" on public.units
  for select to authenticated
  using (((is_platform_admin()) OR (is_residential_admin(residential_id))) OR ((is_platform_admin() OR is_residential_member(residential_id))));
create policy "units: insert" on public.units
  for insert to authenticated
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "units: update" on public.units
  for update to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)))
  with check ((is_platform_admin()) OR (is_residential_admin(residential_id)));
create policy "units: delete" on public.units
  for delete to authenticated
  using ((is_platform_admin()) OR (is_residential_admin(residential_id)));
