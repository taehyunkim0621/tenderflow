-- DEV TEST (not a migration): business rules that hold even when Supabase is called directly.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/rules.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.
-- Needs the seeded catalogue (tender 1 and its packages 1 to 4).
-- Also covers save_quote (the draft version check).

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

-- ---- the tests -----------------------------------------------------------------------------
do $$
declare
  a uuid := 'ffffffff-0000-4000-8000-00000000000f';
  org uuid;
  t1 uuid := '30000000-0000-4000-8000-000000000001';
  p1 uuid := '40000000-0000-4000-8000-000000000001';
  p2 uuid := '40000000-0000-4000-8000-000000000002';
  p3 uuid := '40000000-0000-4000-8000-000000000003';
  p4 uuid := '40000000-0000-4000-8000-000000000004';
  track text := 'insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, %L)';
  move  text := 'update public.package_trackings set status = %L where organisation_id = %L and trade_package_id = %L';
  del   text := 'with d as (delete from public.package_trackings where organisation_id = %L and trade_package_id = %L returning 1) select count(*)::text from d';
  draft text := 'insert into public.quotes (organisation_id, trade_package_id) values (%L, %L)';
  save  text;
  seen  timestamptz;
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', 'f@test.local', '{"company_name":"Test Org F"}', now(), now());
  select organisation_id into org from public.users where id = a;
  insert into public.package_invitations (organisation_id, trade_package_id) values (org, p2);

  -- 1. How a tracking row may START
  perform pg_temp.as_user(a);
  perform pg_temp.rec(1, 'cannot start at QUOTING', '%row-level security%', pg_temp.try(format(track, org, p1, 'QUOTING')));
  perform pg_temp.rec(1, 'cannot decline without an invitation', '%row-level security%', pg_temp.try(format(track, org, p1, 'NOT_QUOTING')));
  perform pg_temp.rec(1, 'can decline an invitation', 'OK', pg_temp.try(format(track, org, p2, 'NOT_QUOTING')));
  perform pg_temp.rec(1, 'can show interest', 'OK', pg_temp.try(format(track, org, p1, 'INTERESTED')));

  -- 2. How it may MOVE
  perform pg_temp.rec(2, 'a draft needs Quoting (Interested)', '%row-level security%', pg_temp.try(format(draft, org, p1)));
  perform pg_temp.rec(2, 'a draft needs Quoting (Not quoting)', '%row-level security%', pg_temp.try(format(draft, org, p2)));
  perform pg_temp.rec(2, 'Not quoting cannot jump to Quoting', 'A package cannot move%', pg_temp.try(format(move, 'QUOTING', org, p2)));
  perform pg_temp.rec(2, 'Not quoting -> Interested', 'OK', pg_temp.try(format(move, 'INTERESTED', org, p2)));
  perform pg_temp.rec(2, 'Interested -> Quoting', 'OK', pg_temp.try(format(move, 'QUOTING', org, p1)));
  perform pg_temp.rec(2, 'Quoting cannot jump to Not quoting', 'A package cannot move%', pg_temp.try(format(move, 'NOT_QUOTING', org, p1)));
  perform pg_temp.rec(2, 'a Quoting row cannot be deleted', '0', pg_temp.val(format(del, org, p1)));
  perform pg_temp.rec(2, 'a draft is allowed while Quoting', 'OK', pg_temp.try(format(draft, org, p1)));
  perform pg_temp.rec(2, 'Quoting -> Interested', 'OK', pg_temp.try(format(move, 'INTERESTED', org, p1)));
  perform pg_temp.rec(2, 'the kept draft cannot be edited while Interested', '0',
    pg_temp.val(format('with u as (update public.quotes set amount = 1 where trade_package_id = %L returning 1) select count(*)::text from u', p1)));

  -- 3. After closing, a draft cannot be discarded either
  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = now() - interval '1 minute' where id = p1;
  perform pg_temp.as_user(a);
  perform pg_temp.rec(3, 'cannot delete a draft after closing', '0',
    pg_temp.val(format('with d as (delete from public.quotes where trade_package_id = %L returning 1) select count(*)::text from d', p1)));

  -- 4. Before a tender opens
  perform pg_temp.as_admin();
  update public.tenders set opens_at = now() + interval '1 day' where id = t1;
  perform pg_temp.as_user(a);
  perform pg_temp.rec(4, 'no interest before the tender opens', '%row-level security%', pg_temp.try(format(track, org, p3, 'INTERESTED')));

  -- 5. Deadlines (as the owner: nobody else can write these yet)
  perform pg_temp.as_admin();
  perform pg_temp.rec(5, 'a package cannot be due after its tender closes', 'A package cannot be due%',
    pg_temp.try(format('update public.trade_packages set quote_due_at = now() + interval ''10 years'' where id = %L', p4)));
  perform pg_temp.rec(5, 'a tender cannot close before a package is due', 'A tender cannot close%',
    pg_temp.try(format('update public.tenders set closes_at = now() + interval ''2 days'' where id = %L', t1)));

  -- 6. save_quote: the version check, and all-or-nothing
  update public.trade_packages set quote_due_at = now() + interval '20 days' where id = p4;
  update public.tenders set opens_at = now() - interval '1 day' where id = t1;
  insert into public.package_trackings (organisation_id, trade_package_id, status) values (org, p4, 'QUOTING');
  perform pg_temp.as_user(a);
  save := 'select public.save_quote(%L, %s, null, %L, %L)';
  perform pg_temp.rec(6, 'first save creates the draft', 'OK', pg_temp.try(format(save, p4, 100, false, null)));
  select updated_at into seen from public.quotes where trade_package_id = p4;
  perform pg_temp.rec(6, 'a save that did not see the draft is refused', 'Someone in your company%', pg_temp.try(format(save, p4, 200, false, null)));
  perform pg_temp.rec(6, 'a save that saw an older version is refused', 'Someone in your company%', pg_temp.try(format(save, p4, 200, true, seen - interval '1 second')));
  perform pg_temp.rec(6, 'the refused saves changed nothing', '100.00|DRAFT', pg_temp.val(format('select amount::text || ''|'' || status::text from public.quotes where trade_package_id = %L', p4)));
  perform pg_temp.rec(6, 'save and submit', 'OK', pg_temp.try(format(save, p4, 300, true, seen)));
  perform pg_temp.rec(6, 'the submitted amount is the one sent', '300.00|SUBMITTED', pg_temp.val(format('select amount::text || ''|'' || status::text from public.quotes where trade_package_id = %L', p4)));
  perform pg_temp.rec(6, 'save refused when not Quoting', 'Start quoting%', pg_temp.try(format(save, p3, 1, false, null)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(6, 'anonymous cannot save', 'permission denied%', pg_temp.try(format(save, p4, 1, false, null)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
