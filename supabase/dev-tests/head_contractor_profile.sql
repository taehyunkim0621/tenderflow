-- DEV TEST (not a migration): company profile and key people. Who can write and read them.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/head_contractor_profile.sql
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
  hana uuid := '6c1d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '6c1d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '6c1d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '6c1d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; person uuid; seen timestamptz; person_seen timestamptz;
  save text := 'select public.save_company_profile(%L, %L, %L, %L, %L, ''Jo Citizen'', ''Jo Citizen'', %L)';
  add text := 'select public.save_key_person(%L, %L)';
  edit text := 'select public.save_key_person(%L, %L, ''CM'', ''10 years'', %L, %L)';
  del text := 'select public.delete_key_person(%L)';
  prof text := 'select coalesce(string_agg(coalesce(abn, ''-'') || ''|'' || coalesce(address, ''-''), '',''), ''none'') from public.company_profiles';
  people text := 'select coalesce(string_agg(name || '':'' || position, '','' order by name), ''none'') from public.key_people';
begin
  perform pg_temp.signup(hana, 'hana@profile.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@profile.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@profile.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@profile.test', p_company_name => 'Profile Builder A');
  perform public.make_head_contractor('ben@profile.test', p_company_name => 'Profile Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@profile.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@profile.test', jsonb_build_object('invite_token', tok));

  -- 1. The profile
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'first save', 'OK', pg_temp.try(format(save, '89 000 000 019', '000 000 019', ' 1 Sample St ', '03 9000 0000', 'office@profile.test', null)));
  perform pg_temp.rec(1, 'digits only, trimmed', '89000000019|1 Sample St', pg_temp.val(prof));
  perform pg_temp.rec(1, 'a second first save is stale', 'Someone in your company%', pg_temp.try(format(save, '', '', '', '', '', null)));
  select updated_at into seen from public.company_profiles;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'short ABN', '%violates check constraint%', pg_temp.try(format(save, '123', '', '', '', '', seen)));
  perform pg_temp.rec(1, 'ABN with a wrong digit', '%abn_check_digits%', pg_temp.try(format(save, '89000000018', '', '', '', '', seen)));
  perform pg_temp.rec(1, 'ACN with a wrong digit', '%acn_check_digits%', pg_temp.try(format(save, '', '000000018', '', '', '', seen)));
  perform pg_temp.rec(1, 'bad ACN', '%violates check constraint%', pg_temp.try(format(save, '', '12345678A', '', '', '', seen)));
  perform pg_temp.rec(1, 'bad email', '%violates check constraint%', pg_temp.try(format(save, '', '', '', '', 'nope', seen)));
  perform pg_temp.rec(1, 'member can empty fields', 'OK', pg_temp.try(format(save, '', '', '', '', '', seen)));
  perform pg_temp.rec(1, 'empty is null, still one row', '-|-', pg_temp.val(prof));
  perform pg_temp.rec(1, 'no direct writes', 'permission denied%', pg_temp.try('update public.company_profiles set abn = null'));

  -- 2. Key people
  perform pg_temp.rec(2, 'member adds', 'OK', pg_temp.try(format(add, ' Priya Nair ', 'Site manager')));
  perform pg_temp.rec(2, 'trimmed', 'Priya Nair:Site manager', pg_temp.val(people));
  perform pg_temp.rec(2, 'name needed', '%violates check constraint%', pg_temp.try(format(add, ' ', 'x')));
  perform pg_temp.rec(2, 'position needed', '%violates check constraint%', pg_temp.try(format(add, 'x', '')));
  select id, updated_at into person, person_seen from public.key_people;
  perform pg_temp.rec(2, 'edit', 'OK', pg_temp.try(format(edit, 'Priya Nair', 'Project manager', person, person_seen)));
  perform pg_temp.rec(2, 'stale edit', 'Someone in your company%', pg_temp.try(format(edit, 'Old', 'x', person, person_seen)));

  -- 3. Private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(3, 'subcontractor sees nothing', 'none|none', pg_temp.val(prof) || '|' || pg_temp.val(people));
  perform pg_temp.rec(3, 'or writes', 'Only a head contractor%', pg_temp.try(format(add, 'x', 'y')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(3, 'another builder sees nothing', 'none|none', pg_temp.val(prof) || '|' || pg_temp.val(people));
  perform pg_temp.rec(3, 'cannot edit their person', 'Person not found%', pg_temp.try(format(edit, 'x', 'y', person, person_seen)));
  perform pg_temp.rec(3, 'cannot delete them', 'Person not found%', pg_temp.try(format(del, person)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(3, 'nor can a visitor', 'permission denied%', pg_temp.try(format(add, 'x', 'y')));

  -- 4. Removing
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(4, 'member removes', 'OK', pg_temp.try(format(del, person)));
  perform pg_temp.rec(4, 'gone', 'none', pg_temp.val(people));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
