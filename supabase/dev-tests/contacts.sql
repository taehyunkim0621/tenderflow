-- DEV TEST (not a migration): contact rules in the database.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/contacts.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.
-- Needs the seeded catalogue (tender 1 is Apex; organisation 2 is another head contractor).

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

-- ---- the tests -----------------------------------------------------------------------------
do $$
declare
  a uuid := 'dddddddd-0000-4000-8000-00000000000d';
  org_sub uuid;
  apex uuid := '10000000-0000-4000-8000-000000000001';
  birch uuid := '10000000-0000-4000-8000-000000000002';
  t1 uuid := '30000000-0000-4000-8000-000000000001';
  p1 uuid := '40000000-0000-4000-8000-000000000001';
  c_apex uuid; c_birch uuid;
  add text := 'insert into public.contacts (organisation_id, name, email, phone) values (%L, %L, %L, %L)';
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', 'd@test.local', '{"company_name":"Test Org D"}', now(), now());
  select organisation_id into org_sub from public.users where id = a;

  -- Start with no contacts on tender 1 and its packages, whatever the seed added.
  update public.trade_packages set contact_id = null where tender_id = t1;
  update public.tenders set contact_id = null where id = t1;
  insert into public.contacts (organisation_id, name, email) values (apex, 'A', 'a@test.local') returning id into c_apex;
  insert into public.contacts (organisation_id, name, email) values (birch, 'B', 'b@test.local') returning id into c_birch;

  perform pg_temp.rec(1, 'tender accepts its own head contractor''s contact', 'OK', pg_temp.try(format('update public.tenders set contact_id=%L where id=%L', c_apex, t1)));
  perform pg_temp.rec(1, 'tender refuses another company''s contact', '%tenders_contact_works_for_head_contractor%', pg_temp.try(format('update public.tenders set contact_id=%L where id=%L', c_birch, t1)));
  perform pg_temp.rec(1, 'package accepts its head contractor''s contact', 'OK', pg_temp.try(format('update public.trade_packages set contact_id=%L where id=%L', c_apex, p1)));
  perform pg_temp.rec(1, 'package refuses another company''s contact', 'The package contact must work%', pg_temp.try(format('update public.trade_packages set contact_id=%L where id=%L', c_birch, p1)));
  update public.tenders set contact_id = null where id = t1;
  perform pg_temp.rec(1, 'tender cannot change company under a package contact', 'A package contact works%', pg_temp.try(format('update public.tenders set head_contractor_id=%L where id=%L', birch, t1)));
  perform pg_temp.rec(2, 'a subcontractor cannot have contacts', 'Contacts must belong%', pg_temp.try(format(add, org_sub, 'x', 'x@test.local', null)));
  perform pg_temp.rec(2, 'a contact cannot change company', 'A contact cannot move%', pg_temp.try(format('update public.contacts set organisation_id=%L where id=%L', birch, c_apex)));
  perform pg_temp.rec(2, 'email that could add mailto options', '%violates check constraint%', pg_temp.try(format(add, apex, 'x', 'x@test.local?bcc=y@test.local', null)));
  perform pg_temp.rec(2, 'phone with letters', '%violates check constraint%', pg_temp.try(format(add, apex, 'x', 'x@test.local', 'call me')));

  perform pg_temp.as_user(a);
  perform pg_temp.rec(3, 'signed-in user reads a contact', '1', pg_temp.val(format('select count(*)::text from public.contacts where id=%L', c_apex)));
  perform pg_temp.rec(3, 'signed-in user cannot add', 'permission denied%', pg_temp.try(format(add, apex, 'x', 'x@test.local', null)));
  perform pg_temp.rec(3, 'signed-in user cannot edit', 'permission denied%', pg_temp.try('update public.contacts set name=''x'''));
  perform pg_temp.rec(3, 'signed-in user cannot delete', 'permission denied%', pg_temp.try('delete from public.contacts'));
  perform pg_temp.as_anon();
  perform pg_temp.rec(3, 'anonymous cannot read', 'permission denied%', pg_temp.try('select * from public.contacts'));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
