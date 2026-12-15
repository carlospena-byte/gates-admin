-- Platform admins can issue a residential's next invoice ahead of the nightly job
-- (which only issues them 7 days before the due date), e.g. to record an advance payment.
create or replace function public.generate_residential_invoice_now(_residential_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.residentials%rowtype;
  v_due date;
  v_n integer;
  v_units integer;
  v_price numeric;
  v_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can issue invoices';
  end if;

  select * into r from public.residentials where id = _residential_id;
  if not found then
    raise exception 'Residential not found';
  end if;

  -- Same cycle rule as v_residential_upcoming: first cycle date not before today / billing_from, not yet invoiced.
  select d, n into v_due, v_n
  from (select (r.trial_ends_at + make_interval(months => g))::date as d, g as n
        from generate_series(0, 240) g) s
  where s.d >= greatest(current_date, coalesce(r.billing_from, r.trial_ends_at))
    and not exists (select 1 from public.residential_invoices i where i.residential_id = r.id and i.due_date = s.d)
  order by s.d
  limit 1;
  if v_due is null then
    raise exception 'No upcoming cycle to invoice';
  end if;

  v_units := coalesce(r.unit_limit,
    (select count(*)::int from public.units u where u.residential_id = r.id and u.is_active));
  v_price := public._residential_price_per_unit(r.id);

  insert into public.residential_invoices
    (residential_id, period_start, period_end, due_date, units_count, price_per_unit, amount)
  values (
    r.id, v_due, (r.trial_ends_at + make_interval(months => v_n + 1))::date - 1, v_due, v_units, v_price,
    round(case when r.price_per_unit_override is not null then v_price * v_units
               else greatest(v_price * v_units, 140) end, 2)
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.generate_residential_invoice_now(uuid) from public, anon;
grant execute on function public.generate_residential_invoice_now(uuid) to authenticated;
