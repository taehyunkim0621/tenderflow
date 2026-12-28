-- Quote review by head contractors (feature 7). Everything is rolled back.
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/quote_review.sql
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
  hana uuid := '7a7a0000-0000-4000-8000-000000000001';  -- head contractor
  oz   uuid := '7a7a0000-0000-4000-8000-000000000002';  -- another head contractor
  ann  uuid := '7a7a0000-0000-4000-8000-000000000003';  -- subcontractors
  bo   uuid := '7a7a0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  t uuid; k uuid; ann_org uuid; bo_org uuid; q1 uuid; q2 uuid;
  -- company:status:amount, newest first
  rows text := 'select coalesce(string_agg(company_name || '':'' || status || '':'' || coalesce(amount::text, ''-''), '','' order by company_name, submitted_at desc), ''none'') from public.list_package_quotes(%L)';
  save text := 'select public.save_quote(%L, %s, ''secret note'', %L, %s)';
begin
  perform pg_temp.signup(hana, 'hana@test.local', '{"company_name":"Hana Builds"}');
  perform pg_temp.signup(oz, 'oz@test.local', '{"company_name":"Oz Builds"}');
  perform pg_temp.signup(ann, 'ann@test.local', '{"company_name":"Ann Concrete"}');
  perform pg_temp.signup(bo, 'bo@test.local', '{"company_name":"Bo Slabs"}');
  perform public.make_head_contractor('hana@test.local', p_company_name => 'Builder Hana');
  perform public.make_head_contractor('oz@test.local', p_company_name => 'Builder Oz');
  select organisation_id into ann_org from public.users where id = ann;
  select organisation_id into bo_org from public.users where id = bo;

  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Quote Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  select id into k from public.trade_packages where tender_id = t;
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  -- Ann submits twice and keeps a draft; Bo only has a draft.
  perform pg_temp.as_user(ann);
  perform pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', ann_org, k));
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id = %L and trade_package_id = %L', ann_org, k));
  perform pg_temp.rec(1, 'first quote', 'OK', pg_temp.try(format(save, k, '40000', true, 'null')));
  perform pg_temp.as_admin();
  update public.quotes set submitted_at = now() - interval '1 day' where organisation_id = ann_org;
  select id into q1 from public.quotes where organisation_id = ann_org;
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(1, 'revised quote', 'OK', pg_temp.try(format(save, k, '45000', true, 'null')));
  select id into q2 from public.quotes where organisation_id = ann_org and amount = 45000;
  perform pg_temp.try(format(save, k, '50000', false, 'null'));
  perform pg_temp.as_user(bo);
  perform pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', bo_org, k));
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id = %L and trade_package_id = %L', bo_org, k));
  perform pg_temp.try(format(save, k, '1', false, 'null'));

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'submitted only, never drafts', 'Ann Concrete:SUBMITTED:45000.00,Ann Concrete:SUBMITTED:40000.00', pg_temp.val(format(rows, t)));
  perform pg_temp.rec(1, 'no direct access to quotes or notes', '0', pg_temp.val('select count(*) from public.quotes'));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(1, 'a subcontractor cannot list quotes', 'ERR: Only a head contractor%', pg_temp.val(format(rows, t)));
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(1, 'another builder gets nothing', 'none', pg_temp.val(format(rows, t)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(1, 'a visitor cannot call it', '%permission denied%', pg_temp.val(format(rows, t)));

  -- Withdrawing the revision
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(2, 'withdraw the revision', 'OK', pg_temp.try(format('select public.withdraw_quote(%L)', q2)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(2, 'shown as withdrawn, earlier one still submitted', 'Ann Concrete:WITHDRAWN:45000.00,Ann Concrete:SUBMITTED:40000.00', pg_temp.val(format(rows, t)));
  perform pg_temp.rec(2, 'the withdrawal time is recorded', '1', pg_temp.val(format('select count(*) from public.list_package_quotes(%L) where withdrawn_at is not null', t)));

  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'still readable after cancel', 'Ann Concrete:%', pg_temp.val(format(rows, t)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
