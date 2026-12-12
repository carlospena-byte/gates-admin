-- gates-admin: historical billing (onboarding residentials that already exist)
--
-- Three pieces:
--   1. import_charge_installments()   bulk-load past installments (and,
--      optionally, the payments already made against them) from a file, one
--      row per unit + charge + month, each with its own amount / due date.
--   2. generate_charge_installments_range()   generate every missing month
--      between two periods using the charges' current rules.
--   3. revert_billing_batch()   undo either of the above by batch id.
--
-- Both loaders can waive the late fee: the policy is frozen on each
-- installment at creation (late_fee_type = 'none'), so old debt does not
-- balloon the moment it is loaded (a 'monthly' late fee on a 2-year-old
-- installment would otherwise charge 24 fees at once).
--
-- Notifications: notify_new_installment already skips paid and past-due
-- installments, so loading history never floods residents.

alter table public.charge_installments
  add column if not exists import_batch_id uuid;

create index if not exists idx_charge_installments_import_batch
  on public.charge_installments (import_batch_id) where import_batch_id is not null;

-- ----------------------------------------------------------------------------
-- Generation: optional late-fee waiver + batch tag
-- ----------------------------------------------------------------------------

drop function if exists public._generate_installments(date, uuid, uuid, boolean);

create or replace function public._generate_installments(
  _period date,
  _residential_id uuid,
  _charge_id uuid,
  _only_due_today boolean,
  _waive_late_fee boolean default false,
  _batch uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period date := date_trunc('month', _period)::date;
  v_count integer := 0;
  v_added integer;
  c record;
begin
  for c in
    select * from public.charges ch
    where ch.is_active
      and (_residential_id is null or ch.residential_id = _residential_id)
      and (_charge_id is null or ch.id = _charge_id)
      and (not _only_due_today or ch.generation_day = extract(day from current_date)::int)
      and v_period >= date_trunc('month', ch.starts_on)::date
      and (ch.ends_on is null or v_period <= ch.ends_on)
  loop
    insert into public.charge_installments (
      residential_id, charge_id, unit_id, period, base_amount, due_date,
      late_fee_type, late_fee_value, import_batch_id
    )
    select c.residential_id, c.id, r.unit_id, v_period, r.amount,
           v_period + (c.due_day - 1),
           case when _waive_late_fee then 'none' else c.late_fee_type end,
           case when _waive_late_fee then 0 else c.late_fee_value end,
           _batch
    from public.resolve_charge_units(c.id) r
    on conflict (charge_id, unit_id, period) do nothing;

    get diagnostics v_added = row_count;
    v_count := v_count + v_added;
  end loop;

  return v_count;
end;
$$;

revoke all on function public._generate_installments(date, uuid, uuid, boolean, boolean, uuid)
  from public, anon, authenticated;

-- Admin: generate every missing month in [_from, _to]. Only charges whose
-- starts_on / ends_on cover a month produce installments for it, so move a
-- charge's start date back first when it should bill from earlier.
-- Returns { batch_id, count, months }.
create or replace function public.generate_charge_installments_range(
  _residential_id uuid,
  _from date,
  _to date,
  _charge_id uuid default null,
  _waive_late_fee boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c_max_months constant int := 120;
  v_from date := date_trunc('month', _from)::date;
  v_to date := date_trunc('month', _to)::date;
  v_batch uuid := gen_random_uuid();
  v_period date;
  v_count integer := 0;
  v_months integer := 0;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if v_to < v_from then
    raise exception 'invalid range';
  end if;
  if v_to > date_trunc('month', current_date)::date then
    raise exception 'range cannot include future months';
  end if;
  if (extract(year from age(v_to, v_from)) * 12 + extract(month from age(v_to, v_from)))::int + 1 > c_max_months then
    raise exception 'range too long (max % months)', c_max_months;
  end if;

  v_period := v_from;
  while v_period <= v_to loop
    v_count := v_count
      + public._generate_installments(v_period, _residential_id, _charge_id, false, _waive_late_fee, v_batch);
    v_months := v_months + 1;
    v_period := (v_period + interval '1 month')::date;
  end loop;

  return jsonb_build_object('batch_id', v_batch, 'count', v_count, 'months', v_months);
end;
$$;

revoke all on function public.generate_charge_installments_range(uuid, date, date, uuid, boolean) from public;
grant execute on function public.generate_charge_installments_range(uuid, date, date, uuid, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- Bulk import of past installments (+ payments already made)
-- ----------------------------------------------------------------------------

-- _rows: [{ row, unit, charge, period ('YYYY-MM'), amount?, due_date?,
--           paid_amount?, paid_on?, method?, notes? }]
--   amount     blank -> what the charge's rules give that unit today.
--   due_date   blank -> the charge's due day in that month.
--   paid_amount > 0 also records a payment (paid_on blank -> the due date,
--              never later than today); the installment status follows.
-- Invalid rows never abort the batch. Returns
--   { batch_id, results: [{ row, ok, error?, installment_id?, amount? }], installment_ids: [uuid] }.
create or replace function public.import_charge_installments(
  _residential_id uuid,
  _rows jsonb,
  _dry_run boolean default true,
  _waive_late_fee boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c_max_rows constant int := 500;
  v_batch uuid := gen_random_uuid();
  v_item jsonb;
  v_results jsonb := '[]'::jsonb;
  v_ids jsonb := '[]'::jsonb;
  v_seen jsonb := '{}'::jsonb;
  v_row int;
  v_error text;
  v_unit_id uuid;
  v_unit_count int;
  v_charge public.charges%rowtype;
  v_charge_count int;
  v_period date;
  v_amount numeric;
  v_due date;
  v_paid numeric;
  v_paid_on date;
  v_method text;
  v_key text;
  v_inst_id uuid;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;
  if jsonb_typeof(_rows) <> 'array' then
    raise exception 'rows must be an array';
  end if;
  if jsonb_array_length(_rows) > c_max_rows then
    raise exception 'too many rows (max %)', c_max_rows;
  end if;

  for v_item in select * from jsonb_array_elements(_rows) loop
    v_error := null;
    v_inst_id := null;
    v_unit_id := null;
    v_amount := null;
    v_row := coalesce((v_item->>'row')::int, 0);

    begin
      -- 1. Resolve unit and charge by name.
      select count(*), min(id::text)::uuid into v_unit_count, v_unit_id
        from public.units
       where residential_id = _residential_id
         and lower(btrim(name)) = lower(btrim(coalesce(v_item->>'unit', '')));
      select count(*) into v_charge_count
        from public.charges
       where residential_id = _residential_id
         and lower(btrim(name)) = lower(btrim(coalesce(v_item->>'charge', '')));

      if v_unit_count = 0 then
        v_error := 'unit_not_found';
      elsif v_unit_count > 1 then
        v_error := 'unit_ambiguous';
      elsif v_charge_count = 0 then
        v_error := 'charge_not_found';
      elsif v_charge_count > 1 then
        v_error := 'charge_ambiguous';
      end if;

      -- 2. Period, amount, due date, payment.
      if v_error is null then
        select * into v_charge from public.charges
         where residential_id = _residential_id
           and lower(btrim(name)) = lower(btrim(v_item->>'charge'));

        v_period := ((v_item->>'period') || '-01')::date;
        if v_period is null then
          raise exception 'period required';
        elsif v_period > date_trunc('month', current_date)::date then
          v_error := 'future_period';
        end if;
      end if;

      if v_error is null then
        v_amount := nullif(v_item->>'amount', '')::numeric;
        if v_amount is null then
          select r.amount into v_amount from public.resolve_charge_units(v_charge.id) r
           where r.unit_id = v_unit_id;
          v_amount := coalesce(v_amount, v_charge.amount);
        end if;
        v_due := coalesce(nullif(v_item->>'due_date', '')::date, v_period + (v_charge.due_day - 1));
        v_paid := coalesce(nullif(v_item->>'paid_amount', '')::numeric, 0);
        v_paid_on := coalesce(nullif(v_item->>'paid_on', '')::date, least(v_due, current_date));
        v_method := nullif(v_item->>'method', '');
        v_key := concat_ws('|', v_unit_id, v_charge.id, v_period);

        if v_amount <= 0 or v_paid < 0 then
          v_error := 'invalid_amount';
        elsif v_paid > v_amount then
          v_error := 'exceeds_amount';
        elsif v_paid_on > current_date then
          v_error := 'invalid_value';
        elsif v_method is not null and v_method not in ('cash', 'transfer', 'check', 'other') then
          v_error := 'invalid_method';
        elsif v_seen ? v_key or exists (
          select 1 from public.charge_installments i
           where i.charge_id = v_charge.id and i.unit_id = v_unit_id and i.period = v_period
        ) then
          v_error := 'duplicate';
        end if;
      end if;

      -- 3. Record (real run only).
      if v_error is null and not _dry_run then
        insert into public.charge_installments (
          residential_id, charge_id, unit_id, period, base_amount, due_date,
          late_fee_type, late_fee_value, notes, import_batch_id
        ) values (
          _residential_id, v_charge.id, v_unit_id, v_period, v_amount, v_due,
          case when _waive_late_fee then 'none' else v_charge.late_fee_type end,
          case when _waive_late_fee then 0 else v_charge.late_fee_value end,
          nullif(btrim(coalesce(v_item->>'notes', '')), ''), v_batch
        ) returning id into v_inst_id;

        if v_paid > 0 then
          insert into public.charge_payments
            (residential_id, installment_id, amount, paid_on, method, notes, created_by, import_batch_id)
          values
            (_residential_id, v_inst_id, v_paid, v_paid_on, v_method, null, auth.uid(), v_batch);
        end if;
        v_ids := v_ids || to_jsonb(v_inst_id);
      end if;
    exception when others then
      -- A malformed number/date in one row must not sink the batch.
      v_error := 'invalid_value';
      v_inst_id := null;
    end;

    if v_error is not null then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'row', v_row, 'ok', false, 'error', v_error));
      continue;
    end if;

    v_seen := v_seen || jsonb_build_object(v_key, true);
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'row', v_row, 'ok', true, 'installment_id', v_inst_id, 'amount', v_amount));
  end loop;

  return jsonb_build_object('batch_id', v_batch, 'results', v_results, 'installment_ids', v_ids);
end;
$$;

revoke all on function public.import_charge_installments(uuid, jsonb, boolean, boolean) from public;
grant execute on function public.import_charge_installments(uuid, jsonb, boolean, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- Undo a batch (installments created by an import or a range generation).
-- Payments recorded in the same import go with them. Payments added later by
-- hand against those installments are lost too, so the UI only offers this
-- right after the import. Returns the number of installments removed.
-- ----------------------------------------------------------------------------

create or replace function public.revert_billing_batch(_residential_id uuid, _batch uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  delete from public.charge_installments
   where residential_id = _residential_id and import_batch_id = _batch;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.revert_billing_batch(uuid, uuid) from public;
grant execute on function public.revert_billing_batch(uuid, uuid) to authenticated;
