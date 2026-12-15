-- gates-admin: only platform admins can choose or change a residential's plan
--
-- "residentials: update owner" lets a residential's owner UPDATE their own row,
-- so an owner could switch plan_id to a cheaper plan. Extend the negotiated-price
-- guard (20261214000100) to cover plan_id too. Platform admins, the service role
-- (create-residential Edge Function) and the SQL editor (auth.uid() is null) are
-- unaffected.

create or replace function public.guard_residential_negotiated_price()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.price_per_unit_override is not null
       or new.price_note is not null
       or new.plan_id is not null then
      raise exception 'Only platform admins can set the plan or negotiated price';
    end if;
  elsif new.price_per_unit_override is distinct from old.price_per_unit_override
     or new.price_note is distinct from old.price_note
     or new.plan_id is distinct from old.plan_id then
    raise exception 'Only platform admins can change the plan or negotiated price';
  end if;
  return new;
end;
$$;
