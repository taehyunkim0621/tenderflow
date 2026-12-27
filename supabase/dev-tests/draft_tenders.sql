-- DEV TEST (not a migration): draft tenders (who can read and write them).
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/draft_tenders.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.

begin;

-- ---- test plumbing (temporary: gone at the end of the session) ---------------------------
create temp table res (n int, test text, expected text, actual text, pass boolean);
grant all on res to public;

-- Run a statement; return 'OK' or the error message it raised.
create function pg_temp.try(q text) returns text language plpgsql as $$
begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;

-- Run a query that returns one value; return it as text.
create function pg_temp.val(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return r; end $$;

-- Record a result. "expected" is an ILIKE pattern, so 'Quote not found%' matches the start.
create function pg_temp.rec(n int, t text, expected text, actual text) returns void language sql as $$
  insert into res values (n, t, expected, actual, actual ilike expected) $$;

-- Pretend to be a signed-in user / anonymous visitor / the database owner.
create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$
begin execute 'reset role'; end $$;

-- Unlike the plain helper above, this one reports a refused query instead of stopping.
create or replace function pg_temp.val(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return r; exception when others then return 'ERR: ' || sqlerrm; end $$;

-- A signup as the auth service would do it: a new row in auth.users with the form's metadata.
create function pg_temp.signup(id uuid, email text, meta jsonb) returns text language plpgsql as $$
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (id, 'authenticated', 'authenticated', email, meta, now(), now());
  return 'OK';
exception when others then return sqlerrm;
end $$;

-- ---- the tests -----------------------------------------------------------------------------
do $$
declare
  hana uuid := '5b5b0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '5b5b0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '5b5b0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '5b5b0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; t uuid; proj uuid; pkg uuid;
  d0 timestamp := date_trunc('minute', (now() + interval '1 day') at time zone 'Australia/Melbourne');
  make text := 'select public.create_tender(%L, %L, 5000000, p_name => %L, p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')';
  attach text := 'select public.create_tender(%L, %L, p_project_id => %L)';
  pack text := 'select public.save_package(%L, %L, %L, ''CONCRETE'', ''scope'', %L)';
  change text := 'select public.update_draft_tender(%1$L, %2$L, %3$L, 1, (select updated_at from public.tenders where id = %1$L))';
  seen timestamptz;
  rename text := 'select public.update_project(%1$L, ''Renamed'', null, ''Carlton'', ''VIC'', ''CIVIL'', null, null, (select updated_at from public.projects where id = %1$L))';
  own_rows text := 'select (select count(*) from public.tenders where id = %1$L) || ''|'' || (select count(*) from public.projects where id = %2$L) || ''|'' || (select count(*) from public.trade_packages where tender_id = %1$L) || ''|'' || (select count(*) from public.tender_private_details where tender_id = %1$L)';
begin
  perform pg_temp.signup(hana, 'hana@test.local', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@test.local', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@test.local', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@test.local', p_company_name => 'Builder A');
  perform public.make_head_contractor('ben@test.local', p_company_name => 'Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@test.local'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@test.local', jsonb_build_object('invite_token', tok));

  -- 1. A member creates a project and tender
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'closing before opening is refused', 'The tender must close%', pg_temp.try(format(make, d0, d0 - interval '1 hour', 'P')));
  perform pg_temp.rec(1, 'a past closing time is refused', 'The closing time must be in the future%', pg_temp.try(format(make, d0 - interval '20 days', d0 - interval '10 days', 'P')));
  perform pg_temp.rec(1, 'a blank project name is refused', '%violates check constraint%', pg_temp.try(format(make, d0, d0 + interval '10 days', '  ')));
  t := pg_temp.val(format(make, d0, d0 + interval '30 days', 'Draft Bridge'))::uuid;
  select project_id into proj from public.tenders where id = t;
  perform pg_temp.rec(1, 'member creates a draft', 'DRAFT', pg_temp.val(format('select status::text from public.tenders where id = %L', t)));
  perform pg_temp.rec(1, 'creator and budget are recorded', mo::text || '|5000000', pg_temp.val(format('select created_by_user_id::text || ''|'' || estimated_budget from public.tender_private_details where tender_id = %L', t)));
  perform pg_temp.rec(1, 'times are Melbourne clock time', d0::text, pg_temp.val(format('select (opens_at at time zone ''Australia/Melbourne'')::text from public.tenders where id = %L', t)));
  perform pg_temp.rec(1, 'member adds a package', 'OK', pg_temp.try(format(pack, t, null, 'Slab', d0 + interval '10 days')));
  select id into pkg from public.trade_packages where tender_id = t;
  perform pg_temp.rec(1, 'package due after closing', 'A package cannot be due%', pg_temp.try(format(pack, t, null, 'Late', d0 + interval '31 days')));
  perform pg_temp.rec(1, 'package due before opening', 'Quotes must be due after%', pg_temp.try(format(pack, t, null, 'Early', d0 - interval '1 day')));
  perform pg_temp.rec(1, 'closing moved before a package is due', 'A tender cannot close%', pg_temp.try(format(change, t, d0, d0 + interval '5 days')));
  perform pg_temp.rec(1, 'opening moved after a package is due', 'A package is due before%', pg_temp.try(format(change, t, d0 + interval '11 days', d0 + interval '30 days')));
  perform pg_temp.rec(1, 'one tender per company per project', 'Your company already has a tender%', pg_temp.try(format(attach, d0, d0 + interval '30 days', proj)));
  perform pg_temp.rec(1, 'member cannot delete a draft', 'Only an admin%', pg_temp.try(format('select public.delete_draft_tender(%L)', t)));

  -- 2. A colleague shares it; others see nothing and can change nothing
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(2, 'colleague sees it all', '1|1|1|1', pg_temp.val(format(own_rows, t, proj)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(2, 'another builder sees nothing', '0|0|0|0', pg_temp.val(format(own_rows, t, proj)));
  perform pg_temp.rec(2, 'another builder cannot edit', 'Tender not found%', pg_temp.try(format(change, t, d0, d0 + interval '30 days')));
  perform pg_temp.rec(2, 'another builder cannot add a package', 'Tender not found%', pg_temp.try(format(pack, t, null, 'x', d0 + interval '10 days')));
  perform pg_temp.rec(2, 'another builder cannot delete', 'Tender not found%', pg_temp.try(format('select public.delete_draft_tender(%L)', t)));
  perform pg_temp.rec(2, 'cannot attach to a private project', 'Project not found%', pg_temp.try(format(attach, d0, d0 + interval '30 days', proj)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(2, 'subcontractor sees nothing', '0|0|0|0', pg_temp.val(format(own_rows, t, proj)));
  perform pg_temp.rec(2, 'subcontractor cannot create', 'Only a head contractor%', pg_temp.try(format(make, d0, d0 + interval '30 days', 'Q')));
  perform pg_temp.as_anon();
  perform pg_temp.rec(2, 'visitor cannot create', 'permission denied%', pg_temp.try(format(make, d0, d0 + interval '30 days', 'Q')));

  -- 3. No direct writes, so status cannot be changed
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'cannot publish directly', 'permission denied%', pg_temp.try(format('update public.tenders set status = ''OPEN'' where id = %L', t)));
  perform pg_temp.rec(3, 'cannot edit a project directly', 'permission denied%', pg_temp.try(format('update public.projects set name = ''x'' where id = %L', proj)));
  perform pg_temp.rec(3, 'cannot write private details directly', 'permission denied%', pg_temp.try('update public.tender_private_details set estimated_budget = 1'));

  -- 4. Publishing (as the owner; the app cannot yet) locks things
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'published: budget still private', '1|1|1|0', pg_temp.val(format(own_rows, t, proj)));
  perform pg_temp.rec(4, 'another builder can now attach', 'OK', pg_temp.try(format(attach, d0, d0 + interval '30 days', proj)));
  perform pg_temp.rec(4, 'but cannot edit the project', 'Only the company that created%', pg_temp.try(format(rename, proj)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'the creator cannot either, once published', 'This project has a published tender%', pg_temp.try(format(rename, proj)));
  perform pg_temp.rec(4, 'a published package cannot be saved like a draft', 'This tender is published%', pg_temp.try(format(pack, t, pkg, 'x', d0 + interval '10 days')));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'still locked after cancelling', 'This project has a published tender%', pg_temp.try(format(rename, proj)));

  -- 6. A save that did not see the latest version is refused
  t := pg_temp.val(format(make, d0, d0 + interval '30 days', 'Versions'))::uuid;
  select project_id into proj from public.tenders where id = t;
  perform pg_temp.try(format(pack, t, null, 'Slab', d0 + interval '10 days'));
  select id, updated_at into pkg, seen from public.trade_packages where tender_id = t;
  perform pg_temp.rec(6, 'stale tender save', 'Someone in your company%', pg_temp.try(format('select public.update_draft_tender(%L, %L, %L, 9, %L)', t, d0, d0 + interval '30 days', seen - interval '1 second')));
  perform pg_temp.rec(6, 'stale project save', 'Someone in your company%', pg_temp.try(format('select public.update_project(%L, ''Stale'', null, ''s'', ''VIC'', ''CIVIL'', null, null, %L)', proj, seen - interval '1 second')));
  perform pg_temp.rec(6, 'stale package save', 'Someone in your company%', pg_temp.try(format('select public.save_package(%L, %L, ''Stale'', ''CONCRETE'', null, %L, %L)', t, pkg, d0 + interval '10 days', seen - interval '1 second')));
  perform pg_temp.rec(6, 'package save with no version', 'Someone in your company%', pg_temp.try(format(pack, t, pkg, 'Stale', d0 + interval '10 days')));
  perform pg_temp.rec(6, 'nothing changed', '5000000|Versions|Slab', pg_temp.val(format('select (select estimated_budget from public.tender_private_details where tender_id = %1$L) || ''|'' || (select name from public.projects where id = %2$L) || ''|'' || (select name from public.trade_packages where id = %3$L)', t, proj, pkg)));
  perform pg_temp.rec(6, 'current package save works', 'OK', pg_temp.try(format('select public.save_package(%L, %L, ''Slab 2'', ''CONCRETE'', null, %L, %L)', t, pkg, d0 + interval '10 days', seen)));

  -- 5. Deleting a draft removes its parts
  t := pg_temp.val(format(make, d0, d0 + interval '30 days', 'Short lived'))::uuid;
  select project_id into proj from public.tenders where id = t;
  perform pg_temp.try(format(pack, t, null, 'Slab', d0 + interval '10 days'));
  perform pg_temp.rec(5, 'creator edits an unpublished project', 'OK', pg_temp.try(format(rename, proj)));
  perform pg_temp.rec(5, 'admin deletes the draft', 'OK', pg_temp.try(format('select public.delete_draft_tender(%L)', t)));
  perform pg_temp.rec(5, 'tender, packages and details are gone', '0|1|0|0', pg_temp.val(format(own_rows, t, proj)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
