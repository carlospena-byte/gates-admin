#!/usr/bin/env bash
# Compares what every auth user can SELECT / UPDATE / DELETE / INSERT on every
# public table with RLS, before and after applying a migration, and reports any
# difference. Everything runs in one transaction that is rolled back, so the
# database is left untouched.
#
# Use it on a database where the migration is still PENDING (e.g. a restored
# copy of production at the previous migration), never on one that already has it:
#
#   scripts/check-rls-equivalence.sh supabase/migrations/20261212000100_*.sql
#   DB_CONTAINER=supabase_db_other scripts/check-rls-equivalence.sh path.sql
#
# Exit code 0 = identical, 1 = differences (listed), 2 = usage/SQL error.
# Limits: a table with no rows cannot reveal differences for SELECT/UPDATE/DELETE
# (the COVERAGE lines show how many probes returned 0), so run it on a database
# with real data.
# Notes: INSERT is probed with a copy of an existing row (RLS WITH CHECK runs
# before unique/FK checks); tables that error for every user (triggers) show up
# as identical "err:" rows, so read the summary at the end for coverage.
set -euo pipefail

MIGRATION="${1:-}"
CONTAINER="${DB_CONTAINER:-supabase_db_gates-admin}"
[[ -f "$MIGRATION" ]] || { echo "usage: $0 <migration.sql>" >&2; exit 2; }

run() { docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -At -F'|' "$@"; }

TABLES=$(run -c "select string_agg(quote_literal(c.relname), ',' order by c.relname)
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r' and c.relrowsecurity")

OUT=$(
{
cat <<SQL
begin;
create function zz_snap() returns table(uid uuid, tbl text, op text, res text) language plpgsql as \$f\$
declare u uuid; t text; col text; n bigint; tbls text[] := array[$TABLES];
begin
 for u in select id from auth.users order by id loop
  foreach t in array tbls loop
   uid:=u; tbl:=t;
   perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true);
   perform set_config('request.jwt.claim.sub', u::text, true);
   select attname into col from pg_attribute where attrelid=('public.'||t)::regclass and attnum>0 and not attisdropped and attgenerated='' order by attnum limit 1;
   drop table if exists pg_temp.zz_row;
   execute format('create temp table zz_row as select * from public.%I limit 1', t);
   grant select on pg_temp.zz_row to authenticated;
   op:='select'; res:='?'; set local role authenticated;
   begin execute format('select count(*) from public.%I', t) into n; res:=n::text; exception when others then res:='err:'||sqlstate; end;
   reset role; return next;
   op:='update'; res:='?'; set local role authenticated;
   begin execute format('update public.%I set %I = %I', t, col, col); get diagnostics n = row_count; res:=n::text; raise exception 'zz_rb';
   exception when others then if sqlerrm <> 'zz_rb' then res:='err:'||sqlstate; end if; end;
   reset role; return next;
   op:='delete'; res:='?'; set local role authenticated;
   begin execute format('delete from public.%I', t); get diagnostics n = row_count; res:=n::text; raise exception 'zz_rb';
   exception when others then if sqlerrm <> 'zz_rb' then res:='err:'||sqlstate; end if; end;
   reset role; return next;
   op:='insert'; res:='?'; set local role authenticated;
   begin execute format('insert into public.%I select * from pg_temp.zz_row', t); get diagnostics n = row_count; res:='ok:'||n; raise exception 'zz_rb';
   exception when others then if sqlerrm <> 'zz_rb' then res:=case when sqlstate='42501' then 'denied' else 'passed-rls:'||sqlstate end; end if; end;
   reset role; return next;
  end loop;
 end loop;
end \$f\$;
create temp table zz_before as select * from zz_snap();
SQL
cat "$MIGRATION"
cat <<'SQL'
create temp table zz_after as select * from zz_snap();
select 'CHECKS', count(*) from zz_before;
select 'DIFFERENCES', count(*) from zz_before b full join zz_after a using (uid,tbl,op) where b.res is distinct from a.res;
select 'DIFF', b.uid, tbl, op, b.res, a.res from zz_before b full join zz_after a using (uid,tbl,op) where b.res is distinct from a.res order by 3,4 limit 50;
select 'COVERAGE', op, res, count(*) from zz_before group by 2,3 order by 2,4 desc;
rollback;
SQL
} | run
) || { echo "$OUT" >&2; exit 2; }

echo "$OUT" | grep -E '^(CHECKS|DIFFERENCES|DIFF|COVERAGE)\|' || true
[[ "$(echo "$OUT" | grep '^DIFFERENCES|' | cut -d'|' -f2)" == "0" ]]
