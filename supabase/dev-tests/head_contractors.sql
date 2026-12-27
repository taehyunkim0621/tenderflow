-- DEV TEST (not a migration): head contractor approval, team and limits.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/head_contractors.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.

begin;

update public.tenders
set status = 'OPEN', opens_at = now() - interval '1 day',
    closes_at = greatest(closes_at, now() + interval '30 days')
where id = '30000000-0000-4000-8000-000000000001';
update public.trade_packages
set quote_due_at = now() + interval '20 days'
where tender_id = '30000000-0000-4000-8000-000000000001';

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
  hana uuid := '4a4a0000-0000-4000-8000-000000000001';  -- becomes a head contractor
  mo   uuid := '4a4a0000-0000-4000-8000-000000000002';  -- invited by Hana
  sam  uuid := '4a4a0000-0000-4000-8000-000000000003';  -- a subcontractor with activity
  ben  uuid := '4a4a0000-0000-4000-8000-000000000004';  -- admin of another builder
  p1 uuid := '40000000-0000-4000-8000-000000000001';
  t1 uuid := '30000000-0000-4000-8000-000000000001';
  empty_builder uuid := '4a4a0000-0000-4000-8000-0000000000bb';
  old_org uuid; org_h uuid; sam_org uuid; tok text;
  make text := 'select public.make_head_contractor(%L, p_company_name => %L)';
  join_existing text := 'select public.make_head_contractor(%L, p_existing_company => %L)';
begin
  perform pg_temp.signup(hana, 'hana@test.local', '{"company_name":"Hana Signup"}');
  perform pg_temp.signup(sam, 'sam@test.local', '{"company_name":"Sam Sparks"}');
  perform pg_temp.signup(ben, 'ben@test.local', '{"company_name":"Ben Signup"}');
  select organisation_id into old_org from public.users where id = hana;
  select organisation_id into sam_org from public.users where id = sam;
  insert into public.watchlist_items (organisation_id, tender_id) values (sam_org, t1);
  insert into public.organisations (id, name, type) values (empty_builder, 'Empty Builder', 'HEAD_CONTRACTOR');

  -- 1. Only the owner may run it
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'a user cannot approve themselves', 'permission denied%', pg_temp.try(format(make, 'hana@test.local', 'X')));
  perform pg_temp.as_anon();
  perform pg_temp.rec(1, 'a visitor cannot run it', 'permission denied%', pg_temp.try(format(make, 'hana@test.local', 'X')));
  perform pg_temp.as_admin();
  perform pg_temp.rec(1, 'the secret key role cannot run it', 'false', has_function_privilege('service_role', 'public.make_head_contractor(text,text,uuid)', 'execute')::text);

  -- 2. Refusals change nothing
  perform pg_temp.rec(2, 'unknown email', 'No TenderFlow account%', pg_temp.try(format(make, 'nobody@test.local', 'X')));
  perform pg_temp.rec(2, 'account with activity', 'That company already has subcontractor activity%', pg_temp.try(format(make, 'sam@test.local', 'X')));
  perform pg_temp.rec(2, 'neither name nor company', 'Give either%', pg_temp.try($q$select public.make_head_contractor('hana@test.local')$q$));
  perform pg_temp.rec(2, 'target is a subcontractor', 'That is not a head contractor%', pg_temp.try(format(join_existing, 'hana@test.local', sam_org)));
  perform pg_temp.rec(2, 'refused: Hana is unchanged', old_org::text, (select organisation_id::text from public.users where id = hana));

  -- 3. Success
  perform pg_temp.rec(3, 'approve with a new company', 'OK', pg_temp.try(format(make, ' HANA@test.local ', ' Hana Builders ')));
  select organisation_id into org_h from public.users where id = hana;
  perform pg_temp.rec(3, 'is ADMIN of a HEAD_CONTRACTOR', 'Hana Builders|HEAD_CONTRACTOR|ADMIN', (select o.name || '|' || o.type::text || '|' || u.role::text from public.users u join public.organisations o on o.id = u.organisation_id where u.id = hana));
  perform pg_temp.rec(3, 'the empty signup company is gone', '0', (select count(*)::text from public.organisations where id = old_org));
  perform pg_temp.rec(3, 'cannot be approved twice', 'That account already belongs%', pg_temp.try(format(make, 'hana@test.local', 'Again')));
  perform pg_temp.rec(3, 'attach to an existing builder', 'OK', pg_temp.try(format(join_existing, 'ben@test.local', empty_builder)));
  perform pg_temp.signup(mo, 'mo@test.local', '{"company_name":"Mo Signup"}');
  perform pg_temp.rec(3, 'not into a company that has users', 'That company already has users%', pg_temp.try(format(join_existing, 'mo@test.local', org_h)));
  delete from auth.users where id = mo;

  -- 4. Team
  perform pg_temp.as_user(hana);
  tok := pg_temp.val(format('select public.create_organisation_invitation(%L)', 'mo@test.local'));
  perform pg_temp.rec(4, 'head contractor admin can invite', '64', length(tok)::text);
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@test.local', jsonb_build_object('invite_token', tok));
  perform pg_temp.rec(4, 'the colleague joins as MEMBER', org_h::text || '|MEMBER', (select organisation_id::text || '|' || role::text from public.users where id = mo));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(4, 'member cannot invite', 'Only an admin%', pg_temp.try($q$select public.create_organisation_invitation('z@test.local')$q$));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'another builder sees only its own team', '1', pg_temp.val('select count(*)::text from public.list_team_members()'));
  perform pg_temp.rec(4, 'another builder cannot remove Mo', 'Only a member of your company%', pg_temp.try(format('select public.remove_team_member(%L)', mo)));

  -- 5. A head contractor cannot act as a subcontractor, even calling Supabase directly
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'cannot save a tender', 'organisation_id must be a SUBCONTRACTOR%', pg_temp.try(format('insert into public.watchlist_items (organisation_id, tender_id) values (%L, %L)', org_h, t1)));
  perform pg_temp.rec(5, 'cannot track a package', '%', pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', org_h, p1)));
  perform pg_temp.rec(5, 'no tracking row was made', '0', pg_temp.val('select count(*)::text from public.package_trackings'));
  perform pg_temp.rec(5, 'cannot create a quote', '%', pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id) values (%L, %L)', org_h, p1)));
  perform pg_temp.rec(5, 'no quote was made', '0', pg_temp.val('select count(*)::text from public.quotes'));
  perform pg_temp.rec(5, 'save_quote refuses', 'Start quoting%', pg_temp.try(format('select public.save_quote(%L, 1, null, false, null)', p1)));

  perform pg_temp.rec(5, 'admin removes Mo', 'OK', pg_temp.try(format('select public.remove_team_member(%L)', mo)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
