-- gates-admin: delete categories and suppliers (finance), safely.
--
-- fin_categories / fin_payees had no DELETE policy, so a client-side delete
-- silently removed nothing. And the foreign keys are the wrong tool for the
-- job: deleting a used supplier would SET NULL on fin_transactions.payee_id
-- (losing who was paid in the history), and a used category would fail with a
-- raw constraint error.
--
-- These RPCs only delete what nothing references. When something does, they
-- raise a clear error and the UI tells the admin to deactivate it instead.
-- Standard categories (system_key) keep to hide-only: reports group by that
-- key and finance re-seeds them by it.

create or replace function public.fin_delete_category(_category_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.fin_categories%rowtype;
begin
  select * into c from public.fin_categories where id = _category_id;
  if not found then
    raise exception 'category not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(c.residential_id)) then
    raise exception 'not authorized';
  end if;
  if c.system_key is not null then
    raise exception 'system categories cannot be deleted';
  end if;
  if exists (select 1 from public.fin_transactions t where t.category_id = c.id)
     or exists (select 1 from public.charges ch where ch.fin_category_id = c.id) then
    raise exception 'category is in use';
  end if;

  delete from public.fin_categories where id = c.id;
end;
$$;

create or replace function public.fin_delete_payee(_payee_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.fin_payees%rowtype;
begin
  select * into p from public.fin_payees where id = _payee_id;
  if not found then
    raise exception 'supplier not found';
  end if;
  if not (public.is_platform_admin() or public.is_residential_admin(p.residential_id)) then
    raise exception 'not authorized';
  end if;
  if exists (select 1 from public.fin_transactions t where t.payee_id = p.id) then
    raise exception 'supplier is in use';
  end if;

  delete from public.fin_payees where id = p.id;
end;
$$;

revoke all on function public.fin_delete_category(uuid) from public, anon;
revoke all on function public.fin_delete_payee(uuid) from public, anon;
grant execute on function public.fin_delete_category(uuid) to authenticated;
grant execute on function public.fin_delete_payee(uuid) to authenticated;
