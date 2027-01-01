-- DEV TEST (not a migration): claiming notification emails. Run like awards.sql; it ROLLS BACK.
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
  hana uuid := '9e9e0000-0000-4000-8000-000000000001';  -- admin, builder
  sam  uuid := '9e9e0000-0000-4000-8000-000000000002';  -- subcontractor
  t uuid; p1 uuid; q1 uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  claim text := 'select coalesce(string_agg(concat_ws(''|'', email, kind, project_name, head_contractor_name, package_name, company_name), '';''), ''none'') from public.claim_notification_emails()';
begin
  -- Anything already waiting in this database is not part of the test (rolled back anyway).
  update public.notifications set email_claimed_at = now() where email_claimed_at is null;
  perform pg_temp.signup(hana, 'hana@mail.test', '{"company_name":"x"}');
  perform pg_temp.signup(sam, 'sam@mail.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@mail.test', p_company_name => 'Mail Builder');
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Mail Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Power'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.as_admin();
  select id into p1 from public.trade_packages where tender_id = t;
  update public.tenders set status = 'OPEN' where id = t;
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  select organisation_id, p1, 'QUOTED' from public.users where id = sam;
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  select organisation_id, p1, 100, 'SUBMITTED', now() from public.users where id = sam returning id into q1;

  -- An offer the company must answer. The trigger creates its notification.
  insert into public.awards (trade_package_id, quote_id, amount, status, awarded_by_user_id)
  values (p1, q1, 100, 'AWAITING_ACCEPTANCE', hana);

  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'a signed-in user cannot claim', '%permission denied%', pg_temp.val(claim));
  perform pg_temp.as_anon();
  perform pg_temp.rec(2, 'a visitor cannot claim', '%permission denied%', pg_temp.val(claim));
  perform pg_temp.as_admin();

  execute 'set local role service_role';
  perform pg_temp.rec(3, 'the server gets the offer', 'sam@mail.test|PLEASE_ACCEPT|Mail Hall|Mail Builder|Power', pg_temp.val(claim));
  perform pg_temp.rec(4, 'and only once', 'none', pg_temp.val(claim));
  perform pg_temp.as_admin();

  update public.awards set status = 'DECLINED', responded_at = now(), responded_by_user_id = sam where quote_id = q1;
  execute 'set local role service_role';
  perform pg_temp.rec(5, 'the answer names the company', 'hana@mail.test|AWARD_DECLINED|Mail Hall|Mail Builder|Power|Sam Sparks', pg_temp.val(claim));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
