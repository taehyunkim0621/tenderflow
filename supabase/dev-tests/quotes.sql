-- DEV TEST (not a migration): checks the quote rules in the database itself.
--
-- Covers submit_quote / withdraw_quote, who may change what (row level security and
-- column grants), the tracking <-> quote rule ("QUOTED means a submitted quote exists"),
-- the quote due time, and the table's constraints. 14 groups, about 40 checks.
--
-- Run against the LOCAL stack only (it creates two fake users):
--   export DOCKER_HOST=unix:///run/user/1000/podman/podman.sock   # if using Podman
--   npx supabase start
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/quotes.sql
--   (with Docker, use `docker exec` instead of `podman exec`)
--
-- Output is one row per check with pass = t or f. Any `f` row says what was expected
-- and what happened. Everything runs in one transaction that ROLLS BACK at the end,
-- so the database is left exactly as it was.
--
-- It needs the seeded catalogue (migration 2: tenders 1 and 4, packages 1 to 4 and 11), and it
-- moves one package's quote_due_at into the past inside the transaction (undone by the rollback).
--
-- Not covered here: the app code (Server Actions, forms) and a real login through the
-- auth service. The tests pretend to be a user by setting what auth.uid() reads.

begin;

-- The seed catalogue has fixed dates that eventually pass. Give the tenders used here future
-- dates, so this test gives the same answer on any day. (Undone by the rollback.)
update public.tenders
set status = 'OPEN', opens_at = now() - interval '1 day',
    closes_at = greatest(closes_at, now() + interval '30 days')
where id in ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000004');
update public.trade_packages
set quote_due_at = now() + interval '20 days'
where tender_id in ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000004');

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
  a uuid := 'aaaaaaaa-0000-4000-8000-00000000000a';
  b uuid := 'bbbbbbbb-0000-4000-8000-00000000000b';
  org_a uuid; org_b uuid;
  p1 uuid := '40000000-0000-4000-8000-000000000001';
  p2 uuid := '40000000-0000-4000-8000-000000000002';
  p3 uuid := '40000000-0000-4000-8000-000000000003';
  p4 uuid := '40000000-0000-4000-8000-000000000004';
  p11 uuid := '40000000-0000-4000-8000-000000000011';
  q1 uuid; q2 uuid; q3 uuid; q4 uuid; q5 uuid; q6 uuid; q7 uuid;
  sub1 timestamptz;
  s text;
begin
  -- Setup as the database owner: two companies (the signup trigger creates their organisations)
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', 'a@test.local', '{"company_name":"Test Org A"}', now(), now()),
    (b, 'authenticated', 'authenticated', 'b@test.local', '{"company_name":"Test Org B"}', now(), now());
  select organisation_id into org_a from public.users where id = a;
  select organisation_id into org_b from public.users where id = b;

  -- Org A is Quoting p1, p3, p4 and only Interested in p2. Org B tracks nothing.
  insert into public.package_trackings (organisation_id, trade_package_id, status) values
    (org_a, p1, 'QUOTING'), (org_a, p2, 'INTERESTED'), (org_a, p3, 'QUOTING'), (org_a, p4, 'QUOTING');

  perform pg_temp.as_user(a);

  -- 1. First quote: draft, then submit -----------------------------------------------------
  s := pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount, notes) values (%L,%L,100000,''first'')', org_a, p1));
  perform pg_temp.rec(1, 'A creates a draft', 'OK', s);
  select id into q1 from public.quotes where organisation_id = org_a and trade_package_id = p1 and status = 'DRAFT';
  perform pg_temp.rec(1, 'submit_quote on the draft', 'OK', pg_temp.try(format('select public.submit_quote(%L)', q1)));
  perform pg_temp.rec(1, 'quote is SUBMITTED and has submitted_at', 'SUBMITTED|set',
    pg_temp.val(format('select status::text || ''|'' || case when submitted_at is not null then ''set'' else ''null'' end from public.quotes where id = %L', q1)));
  perform pg_temp.rec(1, 'tracking moved QUOTING -> QUOTED', 'QUOTED',
    pg_temp.val(format('select status::text from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p1)));
  select submitted_at into sub1 from public.quotes where id = q1;

  -- 2. Revised quote: tracking stays QUOTED -------------------------------------------------
  perform pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values (%L,%L,90000)', org_a, p1));
  select id into q2 from public.quotes where organisation_id = org_a and trade_package_id = p1 and status = 'DRAFT';
  perform pg_temp.rec(2, 'submit a second (revised) quote', 'OK', pg_temp.try(format('select public.submit_quote(%L)', q2)));
  perform pg_temp.rec(2, 'two SUBMITTED quotes now', '2',
    pg_temp.val(format('select count(*)::text from public.quotes where organisation_id=%L and trade_package_id=%L and status=''SUBMITTED''', org_a, p1)));
  perform pg_temp.rec(2, 'tracking still QUOTED', 'QUOTED',
    pg_temp.val(format('select status::text from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p1)));

  -- 3. Withdraw one of two ------------------------------------------------------------------
  perform pg_temp.rec(3, 'withdraw the first quote', 'OK', pg_temp.try(format('select public.withdraw_quote(%L)', q1)));
  perform pg_temp.rec(3, 'it is WITHDRAWN', 'WITHDRAWN', pg_temp.val(format('select status::text from public.quotes where id=%L', q1)));
  perform pg_temp.rec(3, 'its submitted_at is unchanged', 'true', pg_temp.val(format('select (submitted_at = %L::timestamptz)::text from public.quotes where id=%L', sub1, q1)));
  perform pg_temp.rec(3, 'tracking stays QUOTED (another quote is still submitted)', 'QUOTED',
    pg_temp.val(format('select status::text from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p1)));

  -- 4. Withdraw the last submitted quote ----------------------------------------------------
  perform pg_temp.rec(4, 'withdraw the last submitted quote', 'OK', pg_temp.try(format('select public.withdraw_quote(%L)', q2)));
  perform pg_temp.rec(4, 'tracking returns to QUOTING', 'QUOTING',
    pg_temp.val(format('select status::text from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p1)));

  -- 5. Another organisation cannot touch A's quote ------------------------------------------
  perform pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values (%L,%L,80000)', org_a, p1));
  select id into q3 from public.quotes where organisation_id = org_a and trade_package_id = p1 and status = 'DRAFT';
  perform pg_temp.try(format('select public.submit_quote(%L)', q3));   -- A submits it (tracking -> QUOTED)
  perform pg_temp.as_user(b);
  perform pg_temp.rec(5, 'B cannot submit A''s quote', 'Quote not found.%', pg_temp.try(format('select public.submit_quote(%L)', q3)));
  perform pg_temp.rec(5, 'B cannot withdraw A''s quote', 'Quote not found.%', pg_temp.try(format('select public.withdraw_quote(%L)', q3)));
  perform pg_temp.rec(5, 'B cannot even see A''s quotes', '0', pg_temp.val('select count(*)::text from public.quotes'));
  perform pg_temp.as_user(a);

  -- 6. Wrong stage: only Interested in p2 ------------------------------------------------------
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id=%L and trade_package_id=%L', org_a, p2));
  perform pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id) values (%L,%L)', org_a, p2));
  perform pg_temp.try(format('update public.package_trackings set status = ''INTERESTED'' where organisation_id=%L and trade_package_id=%L', org_a, p2));
  select id into q4 from public.quotes where organisation_id = org_a and trade_package_id = p2 and status = 'DRAFT';
  perform pg_temp.rec(6, 'cannot submit while only INTERESTED', 'Start quoting before submitting a quote.%', pg_temp.try(format('select public.submit_quote(%L)', q4)));

  -- 7. Past the package's quote due time ---------------------------------------------------------
  perform pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values (%L,%L,70000)', org_a, p3));
  select id into q5 from public.quotes where organisation_id = org_a and trade_package_id = p3 and status = 'DRAFT';
  perform pg_temp.try(format('select public.submit_quote(%L)', q5));   -- submitted while still open
  perform pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values (%L,%L,60000)', org_a, p3));
  select id into q6 from public.quotes where organisation_id = org_a and trade_package_id = p3 and status = 'DRAFT';
  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = now() - interval '1 hour' where id = p3;   -- the package is now overdue
  perform pg_temp.as_user(a);
  perform pg_temp.rec(7, 'submit after quote_due_at', 'This package is no longer open%', pg_temp.try(format('select public.submit_quote(%L)', q6)));
  perform pg_temp.rec(7, 'withdraw after quote_due_at', 'This package is no longer open%', pg_temp.try(format('select public.withdraw_quote(%L)', q5)));
  perform pg_temp.rec(7, 'editing a draft after quote_due_at changes 0 rows', '0',
    pg_temp.val(format('with u as (update public.quotes set amount = 1 where id = %L returning 1) select count(*)::text from u', q6)));
  perform pg_temp.rec(7, 'tracking unchanged by the refused calls', 'QUOTED',
    pg_temp.val(format('select status::text from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p3)));

  -- 8. Wrong quote state ---------------------------------------------------------------------------
  perform pg_temp.rec(8, 'cannot submit an already submitted quote', 'Only a draft quote can be submitted.%', pg_temp.try(format('select public.submit_quote(%L)', q3)));
  perform pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values (%L,%L,50000)', org_a, p1));
  select id into q7 from public.quotes where organisation_id = org_a and trade_package_id = p1 and status = 'DRAFT';
  perform pg_temp.rec(8, 'cannot withdraw a draft', 'Only a submitted quote can be withdrawn.%', pg_temp.try(format('select public.withdraw_quote(%L)', q7)));
  perform pg_temp.rec(8, 'cannot submit a withdrawn quote', 'Only a draft quote can be submitted.%', pg_temp.try(format('select public.submit_quote(%L)', q1)));

  -- 9. Going around the functions to set QUOTED ---------------------------------------------------
  perform pg_temp.rec(9, 'direct update to QUOTED is refused', 'A package cannot move%',
    pg_temp.try(format('update public.package_trackings set status = ''QUOTED'' where organisation_id=%L and trade_package_id=%L', org_a, p2)));
  perform pg_temp.rec(9, 'direct insert of a QUOTED row is refused', '%row-level security%',
    pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L,%L,''QUOTED'')', org_a, p11)));
  perform pg_temp.rec(9, 'direct update of a QUOTED row changes 0 rows', '0',
    pg_temp.val(format('with u as (update public.package_trackings set status = ''QUOTING'' where organisation_id=%L and trade_package_id=%L returning 1) select count(*)::text from u', org_a, p1)));
  perform pg_temp.rec(9, 'that QUOTED row is still QUOTED', 'QUOTED',
    pg_temp.val(format('select status::text from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p1)));

  -- 10. Going around the functions to set a quote's status ------------------------------------------
  perform pg_temp.rec(10, 'insert a quote as SUBMITTED is refused', 'permission denied%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, status, submitted_at) values (%L,%L,''SUBMITTED'',now())', org_a, p4)));
  perform pg_temp.rec(10, 'update a quote''s status is refused', 'permission denied%',
    pg_temp.try(format('update public.quotes set status = ''SUBMITTED'' where id = %L', q7)));
  perform pg_temp.rec(10, 'editing a SUBMITTED quote changes 0 rows', '0',
    pg_temp.val(format('with u as (update public.quotes set amount = 1 where id = %L returning 1) select count(*)::text from u', q3)));
  perform pg_temp.rec(10, 'deleting a SUBMITTED quote changes 0 rows', '0',
    pg_temp.val(format('with d as (delete from public.quotes where id = %L returning 1) select count(*)::text from d', q3)));

  -- 11. Only one draft per package ------------------------------------------------------------------
  perform pg_temp.rec(11, 'a second DRAFT for the same package', '%quotes_one_draft_per_org_and_package%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id) values (%L,%L)', org_a, p1)));

  -- 12. Data rules -----------------------------------------------------------------------------------
  perform pg_temp.rec(12, 'negative amount', '%quotes_amount_not_negative%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values (%L,%L,-5)', org_a, p4)));
  perform pg_temp.rec(12, 'notes over 2000 characters', '%quotes_notes_length%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, notes) values (%L,%L,repeat(''x'',2001))', org_a, p4)));
  perform pg_temp.as_admin();
  perform pg_temp.rec(12, 'a DRAFT that has a submitted_at', '%quotes_submitted_at_matches_status%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, status, submitted_at) values (%L,%L,''DRAFT'',now())', org_a, p4)));
  perform pg_temp.rec(12, 'a SUBMITTED quote with no submitted_at', '%quotes_submitted_at_matches_status%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, status) values (%L,%L,''SUBMITTED'')', org_a, p4)));
  perform pg_temp.rec(12, 'a quote for a package nobody tracks', '%quotes_need_a_tracking_row%',
    pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id) values (%L,%L)', org_b, p1)));
  perform pg_temp.as_user(a);

  -- 13. Quotes protect their tracking row --------------------------------------------------------------
  perform pg_temp.rec(13, 'delete a tracking row that has quotes', '%violates foreign key constraint%',
    pg_temp.try(format('delete from public.package_trackings where organisation_id=%L and trade_package_id=%L', org_a, p2)));

  -- 14. Not signed in ----------------------------------------------------------------------------------
  perform pg_temp.as_anon();
  perform pg_temp.rec(14, 'anonymous submit_quote', 'permission denied for function submit_quote%', pg_temp.try(format('select public.submit_quote(%L)', q7)));
  perform pg_temp.rec(14, 'anonymous withdraw_quote', 'permission denied for function withdraw_quote%', pg_temp.try(format('select public.withdraw_quote(%L)', q3)));
  perform pg_temp.rec(14, 'anonymous read of quotes', 'permission denied for table quotes%', pg_temp.try('select * from public.quotes'));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
