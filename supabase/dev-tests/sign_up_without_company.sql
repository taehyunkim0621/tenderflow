-- DEV TEST (not a migration): accounts made without a company name. It ROLLS BACK.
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
  gail uuid := '9c9c0000-0000-4000-8000-000000000001';  -- as Google sends them: a name, no company
  companies text := 'select count(*) from public.users where id = %L';
begin
  perform pg_temp.signup(gail, 'gail@g.test', '{"full_name":"Gail"}');
  perform pg_temp.rec(1, 'account made, no company', '0', pg_temp.val(format(companies, gail)));
  perform pg_temp.as_user(gail);
  perform pg_temp.rec(2, 'then creates one', 'OK', pg_temp.try('select public.create_own_organisation(''Gail Co'')'));
  perform pg_temp.rec(3, 'only one', '%already belong%', pg_temp.try('select public.create_own_organisation(''Two'')'));
  perform pg_temp.as_admin();
  perform pg_temp.rec(4, 'an admin of a subcontractor', 'ADMIN SUBCONTRACTOR',
    (select u.role || ' ' || o.type from public.users u join public.organisations o on o.id = u.organisation_id where u.id = gail));
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
