#!/usr/bin/env bash
# DEV TEST: two colleagues changing quotes at the same moment.
#
# The .sql tests use ONE database connection, so they can never catch this. Here, two
# connections run at once: the first does its work and then waits 3 seconds before saving
# ("commit"); the second starts 1 second later, in the middle of that wait.
#
#   bash supabase/dev-tests/races.sh            (Podman)
#   DB_CLI=docker bash supabase/dev-tests/races.sh
#
# Run against the LOCAL stack only. Unlike the .sql tests it has to commit (the second
# connection must see the data), so it makes its own rows and deletes them at the end.
set -u

DB_CLI="${DB_CLI:-podman}"
db() { "$DB_CLI" exec -i supabase_db_tenderflow psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA "$@"; }

USER_ID='7ace0000-0000-4000-8000-000000000001'
HEAD='7ace0000-0000-4000-8000-000000000002'
PROJECT='7ace0000-0000-4000-8000-000000000003'
TENDER='7ace0000-0000-4000-8000-000000000004'
P1='7ace0000-0000-4000-8000-000000000011'
P2='7ace0000-0000-4000-8000-000000000012'
ORG=''

cleanup() {
  db <<SQL >/dev/null
delete from public.quotes where trade_package_id in ('$P1', '$P2');
delete from public.package_trackings where trade_package_id in ('$P1', '$P2');
delete from public.trade_packages where tender_id = '$TENDER';
delete from public.tenders where id = '$TENDER';
delete from public.projects where id = '$PROJECT';
create temp table gone as select organisation_id as id from public.users where id = '$USER_ID';
delete from auth.users where id = '$USER_ID';
delete from public.organisations where id in (select id from gone) or id = '$HEAD';
SQL
}
trap cleanup EXIT
cleanup # in case an earlier run was interrupted

db <<SQL >/dev/null || exit 1
insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('$USER_ID', 'authenticated', 'authenticated', 'race@test.local', '{"company_name":"Race Test Co"}', now(), now());
insert into public.organisations (id, name, type) values ('$HEAD', 'Race Test Builder', 'HEAD_CONTRACTOR');
insert into public.projects (id, name, suburb, state, category) values ('$PROJECT', 'Race Test', 'Carlton', 'VIC', 'CIVIL');
insert into public.tenders (id, project_id, head_contractor_id, status, opens_at, closes_at)
values ('$TENDER', '$PROJECT', '$HEAD', 'OPEN', now() - interval '1 day', now() + interval '30 days');
insert into public.trade_packages (id, tender_id, name, trade, quote_due_at)
values ('$P1', '$TENDER', 'One', 'CONCRETE', now() + interval '20 days'),
       ('$P2', '$TENDER', 'Two', 'ROOFING', now() + interval '20 days');
SQL
ORG=$(db -c "select organisation_id from public.users where id = '$USER_ID'")

add_quote() { # package, status, submitted_at
  db -c "insert into public.quotes (organisation_id, trade_package_id, status, submitted_at)
         values ('$ORG', '$1', '$2', $3) returning id"
}

call() { # function, quote id, seconds to wait before committing
  db >/dev/null <<SQL
begin;
set local request.jwt.claims = '{"sub":"$USER_ID","role":"authenticated"}';
set local role authenticated;
select public.$1('$2');
select pg_sleep($3);
commit;
SQL
}

failed=0
check() { # label, package, expected
  local got
  got=$(db -c "select t.status || ' with ' || (select count(*) from public.quotes q
                 where q.trade_package_id = '$2' and q.status = 'SUBMITTED') || ' submitted'
               from public.package_trackings t where t.trade_package_id = '$2'")
  if [ "$got" = "$3" ]; then echo "t | $1"; else echo "f | $1 | expected: $3  got: $got"; failed=1; fi
}

db -c "insert into public.package_trackings (organisation_id, trade_package_id, status)
       values ('$ORG', '$P1', 'QUOTED'), ('$ORG', '$P2', 'QUOTED')"

first=$(add_quote "$P1" SUBMITTED 'now()'); second=$(add_quote "$P1" SUBMITTED 'now()')
call withdraw_quote "$first" 3 & sleep 1; call withdraw_quote "$second" 0; wait
check 'two quotes withdrawn at once' "$P1" 'QUOTING with 0 submitted'

old=$(add_quote "$P2" SUBMITTED 'now()'); draft=$(add_quote "$P2" DRAFT null)
db -c "update public.quotes set amount = 1 where id = '$draft'" >/dev/null   # a quote needs an amount or a file
call submit_quote "$draft" 3 & sleep 1; call withdraw_quote "$old" 0; wait
check 'revision submitted while the old quote is withdrawn' "$P2" 'QUOTED with 1 submitted'

exit $failed
