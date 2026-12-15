-- Security guards can register visits at the gate (visitors the resident did
-- not report). Before, only owner/admin (and residents for their own unit)
-- could insert into visitors, so the guard's "Registrar" button was hidden.
-- Insert only: edit/cancel/delete stay with owner/admin; status flips were
-- already granted by "visitors: security update status".

drop policy if exists "visitors: security insert" on public.visitors;
create policy "visitors: security insert"
  on public.visitors for insert
  to authenticated
  with check (is_residential_security(residential_id));
