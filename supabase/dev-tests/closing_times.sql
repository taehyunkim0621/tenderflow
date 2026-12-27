-- DEV TEST (not a migration): tracking can only change while the package is open.
--
-- Signs in as a subcontractor and writes to package_trackings DIRECTLY, the way someone
-- calling Supabase's API without the app would. Each way of being closed is tried:
-- quote due time passed, tender closing time passed, tender status not OPEN.
--
-- Run against the LOCAL stack only:
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/closing_times.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.
-- Needs the seeded catalogue (tender 1 and its packages 1 to 4, open).

begin;

-- The seed catalogue has fixed dates that eventually pass. Give the tenders used here future
-- dates, so this test gives the same answer on any day. (Undone by the rollback.)
update public.tenders
set status = 'OPEN', opens_at = now() - interval '1 day',
    closes_at = greatest(closes_at, now() + interval '30 days')
where id in ('30000000-0000-4000-8000-000000000001');
update public.trade_packages
set quote_due_at = now() + interval '20 days'
where tender_id in ('30000000-0000-4000-8000-000000000001');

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
  a uuid := 'cccccccc-0000-4000-8000-00000000000c';
  org_a uuid;
  t1 uuid := '30000000-0000-4000-8000-000000000001';
  p1 uuid := '40000000-0000-4000-8000-000000000001'; -- tracked, will be edited
  p2 uuid := '40000000-0000-4000-8000-000000000002'; -- tracked, will be deleted
  p3 uuid := '40000000-0000-4000-8000-000000000003'; -- not tracked yet
  ins text; upd text; del text; how text;
  r_ins text; r_upd text; r_del text;
  n int := 1;
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', 'c@test.local', '{"company_name":"Test Org C"}', now(), now());
  select organisation_id into org_a from public.users where id = a;

  ins := format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L,%L,''INTERESTED'')', org_a, p3);
  upd := format('with x as (update public.package_trackings set status=''QUOTING'' where organisation_id=%L and trade_package_id=%L returning 1) select count(*)::text from x', org_a, p1);
  del := format('with x as (delete from public.package_trackings where organisation_id=%L and trade_package_id=%L returning 1) select count(*)::text from x', org_a, p2);

  insert into public.package_trackings (organisation_id, trade_package_id, status) values
    (org_a, p1, 'INTERESTED'), (org_a, p2, 'INTERESTED');

  -- 1 to 3: each way of being closed refuses all three writes
  foreach how in array array['quote due passed', 'tender closing passed', 'tender status CLOSED'] loop
    begin
      if how = 'quote due passed' then
        update public.trade_packages set quote_due_at = now() - interval '1 minute' where tender_id = t1;
      elsif how = 'tender closing passed' then
        -- packages first: a tender may not close before one of its packages is due
        update public.trade_packages set quote_due_at = now() - interval '1 minute' where tender_id = t1;
        update public.tenders set closes_at = now() - interval '1 minute' where id = t1;
      else
        update public.tenders set status = 'CLOSED' where id = t1;
      end if;

      perform pg_temp.as_user(a);
      r_ins := pg_temp.try(ins);
      r_upd := pg_temp.val(upd);
      r_del := pg_temp.val(del);
      -- Undo this scenario (dates, status, role and any writes). Variables keep their values.
      raise exception 'undo';
    exception when raise_exception then
      null;
    end;
    perform pg_temp.rec(n, how || ': insert is refused', '%row-level security%', r_ins);
    perform pg_temp.rec(n, how || ': update changes 0 rows', '0', r_upd);
    perform pg_temp.rec(n, how || ': delete changes 0 rows', '0', r_del);
    n := n + 1;
  end loop;

  -- 4: while open, all three still work
  perform pg_temp.as_user(a);
  perform pg_temp.rec(4, 'open: insert works', 'OK', pg_temp.try(ins));
  perform pg_temp.rec(4, 'open: update changes 1 row', '1', pg_temp.val(upd));
  perform pg_temp.rec(4, 'open: delete changes 1 row', '1', pg_temp.val(del));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
