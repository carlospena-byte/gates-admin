-- Finance · expense list, paginated on the server.
--
--   * fin_expense_list now takes _search / _limit / _offset and returns one page
--     of rows plus total_rows for the pager.
--   * Totals, the per-day series (chart) and the per-category split are computed
--     for the whole filtered period, ignoring the search box and the page, so
--     the summary does not change while you browse or type.
--   * Search is accent- and case-insensitive over description, reference,
--     supplier, account, author and amount; the client also passes the ids of
--     the categories whose (translated) name matches.

create or replace function public._fin_norm(_value text)
returns text
language sql
immutable
as $$
  select translate(lower(coalesce(_value, '')), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc');
$$;

revoke all on function public._fin_norm(text) from public, anon;
grant execute on function public._fin_norm(text) to authenticated;

drop function if exists public.fin_expense_list(uuid, date, date, uuid, uuid, uuid, integer);

create or replace function public.fin_expense_list(
  _residential_id uuid,
  _from date,
  _to date,
  _account_id uuid default null,
  _category_id uuid default null,
  _payee_id uuid default null,
  _search text default null,
  _search_category_ids uuid[] default null,
  _limit integer default 25,
  _offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_term text := nullif(btrim(public._fin_norm(_search)), '');
  v_rows jsonb;
  v_total_rows integer;
  v_totals jsonb;
  v_by_day jsonb;
  v_by_category jsonb;
begin
  if not (public.is_platform_admin() or public.is_residential_admin(_residential_id)) then
    raise exception 'not authorized';
  end if;

  -- Rows of the filtered period (before search), with display names.
  with base as (
    select
      t.id, t.occurred_on, t.created_at, t.amount, t.description, t.reference, t.payment_method,
      t.status, t.void_reason, t.voided_at, t.created_by, t.voided_by,
      t.account_id, a.name as account_name, a.type as account_type, a.currency,
      t.category_id, t.payee_id, py.name as payee_name
    from public.fin_transactions t
    join public.fin_accounts a on a.id = t.account_id
    left join public.fin_payees py on py.id = t.payee_id
    where t.residential_id = _residential_id
      and t.kind = 'expense'
      and t.occurred_on between _from and _to
      and (_account_id is null or t.account_id = _account_id)
      and (_category_id is null or t.category_id = _category_id)
      and (_payee_id is null or t.payee_id = _payee_id)
  ),
  searched as (
    select b.*, public._fin_person_name(b.created_by) as created_by_name
    from base b
    where v_term is null
       or public._fin_norm(concat_ws(' ', b.description, b.reference, b.payee_name, b.account_name,
                                     to_char(b.amount, 'FM999999990.00'), b.occurred_on::text,
                                     public._fin_person_name(b.created_by))) like '%' || v_term || '%'
       or (_search_category_ids is not null and b.category_id = any(_search_category_ids))
  )
  select
    (select count(*)::int from searched),
    coalesce((
      select jsonb_agg(to_jsonb(p) order by p.occurred_on desc, p.created_at desc, p.id desc)
      from (
        select
          s.id, s.occurred_on, s.created_at, s.amount, s.description, s.reference, s.payment_method,
          s.status, s.void_reason, s.voided_at,
          s.created_by_name,
          public._fin_person_name(s.voided_by) as voided_by_name,
          s.account_id, s.account_name, s.account_type, s.currency,
          s.category_id, s.payee_id, s.payee_name,
          (select count(*) from public.fin_attachments fa where fa.transaction_id = s.id)::int as attachment_count
        from searched s
        order by s.occurred_on desc, s.created_at desc, s.id desc
        limit greatest(1, least(coalesce(_limit, 25), 2000))
        offset greatest(0, coalesce(_offset, 0))
      ) p
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('currency', q.currency, 'total', q.total, 'count', q.cnt))
      from (select b.currency, sum(b.amount) as total, count(*) as cnt from base b where b.status = 'posted' group by b.currency) q
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('date', q.occurred_on, 'currency', q.currency, 'total', q.total) order by q.occurred_on)
      from (select b.occurred_on, b.currency, sum(b.amount) as total from base b where b.status = 'posted' group by b.occurred_on, b.currency) q
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('category_id', q.category_id, 'currency', q.currency, 'total', q.total))
      from (select b.category_id, b.currency, sum(b.amount) as total from base b where b.status = 'posted' group by b.category_id, b.currency) q
    ), '[]'::jsonb)
  into v_total_rows, v_rows, v_totals, v_by_day, v_by_category;

  return jsonb_build_object(
    'rows', v_rows,
    'total_rows', v_total_rows,
    'totals', v_totals,
    'by_day', v_by_day,
    'by_category', v_by_category
  );
end;
$$;

revoke all on function public.fin_expense_list(uuid, date, date, uuid, uuid, uuid, text, uuid[], integer, integer) from public, anon;
grant execute on function public.fin_expense_list(uuid, date, date, uuid, uuid, uuid, text, uuid[], integer, integer) to authenticated;
