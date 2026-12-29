-- DEV TEST (not a migration): bids and other costs. Who can write and read them.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/bids.sql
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
  hana uuid := '6b1d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '6b1d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '6b1d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '6b1d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; t uuid; line uuid; seen timestamptz; line_seen timestamptz;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  save text := 'select public.save_bid(%L, %L, ''In'', ''Out'', ''Private'', %L)';
  add text := 'select public.save_other_cost(%L, %L, %L)';
  edit text := 'select public.save_other_cost(%L, %L, %L, %L, %L)';
  del text := 'select public.delete_other_cost(%L, %L)';
  bid text := 'select coalesce(string_agg(coalesce(margin_percent::text, ''-'') || ''|'' || inclusions, '',''), ''none'') from public.bids where tender_id = %L';
  lines text := 'select coalesce(string_agg(description || '':'' || amount, '','' order by description), ''none'') from public.bid_other_costs where tender_id = %L';
begin
  perform pg_temp.signup(hana, 'hana@bids.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@bids.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@bids.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@bids.test', p_company_name => 'Bid Builder A');
  perform public.make_head_contractor('ben@bids.test', p_company_name => 'Bid Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@bids.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@bids.test', jsonb_build_object('invite_token', tok));
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Bid Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;

  -- 1. Only on a published tender
  perform pg_temp.rec(1, 'not on a draft', 'A bid can only be prepared%', pg_temp.try(format(add, t, 'Site', 100)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  -- 2. Cost lines
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'member adds a line', 'OK', pg_temp.try(format(add, t, ' Scaffolding ', 25000.50)));
  perform pg_temp.rec(2, 'trimmed and exact', 'Scaffolding:25000.50', pg_temp.val(format(lines, t)));
  perform pg_temp.rec(2, 'blank description', '%violates check constraint%', pg_temp.try(format(add, t, '  ', 1)));
  perform pg_temp.rec(2, 'amount above zero', '%violates check constraint%', pg_temp.try(format(add, t, 'x', 0)));
  select id, updated_at into line, line_seen from public.bid_other_costs where tender_id = t;
  perform pg_temp.rec(2, 'edit', 'OK', pg_temp.try(format(edit, t, 'Scaffold', 26000, line, line_seen)));
  perform pg_temp.rec(2, 'stale edit', 'Someone in your company%', pg_temp.try(format(edit, t, 'Old', 1, line, line_seen)));
  perform pg_temp.rec(2, 'no direct writes', 'permission denied%', pg_temp.try('update public.bid_other_costs set amount = 1'));

  -- 3. Margin and text. A line already made the bid row, which must not make this stale.
  perform pg_temp.rec(3, 'first save after adding a line', 'OK', pg_temp.try(format(save, t, 10, null)));
  perform pg_temp.rec(3, 'saved', '10.00|In', pg_temp.val(format(bid, t)));
  select saved_at into seen from public.bids where tender_id = t;
  perform pg_temp.rec(3, 'stale save', 'Someone in your company%', pg_temp.try(format(save, t, 12, null)));
  perform pg_temp.rec(3, 'margin can be emptied', 'OK', pg_temp.try(format(save, t, null, seen)));
  select saved_at into seen from public.bids where tender_id = t;
  perform pg_temp.rec(3, 'margin over 100', '%violates check constraint%', pg_temp.try(format(save, t, 101, seen)));
  perform pg_temp.rec(3, 'negative margin', '%violates check constraint%', pg_temp.try(format(save, t, -1, seen)));

  -- 4. Private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees nothing', 'none|none', pg_temp.val(format(bid, t)) || '|' || pg_temp.val(format(lines, t)));
  perform pg_temp.rec(4, 'or writes', 'Only a head contractor%', pg_temp.try(format(add, t, 'x', 1)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'another builder sees nothing', 'none|none', pg_temp.val(format(bid, t)) || '|' || pg_temp.val(format(lines, t)));
  perform pg_temp.rec(4, 'cannot save', 'Tender not found%', pg_temp.try(format(save, t, 1, null)));
  perform pg_temp.rec(4, 'cannot delete', 'Tender not found%', pg_temp.try(format(del, t, line)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(4, 'nor can a visitor', 'permission denied%', pg_temp.try(format(add, t, 'x', 1)));

  -- 5. Closed and cancelled
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'delete after closing', 'OK', pg_temp.try(format(del, t, line)));
  perform pg_temp.rec(5, 'gone', 'none', pg_temp.val(format(lines, t)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'not on a cancelled tender', 'A bid can only be prepared%', pg_temp.try(format(add, t, 'x', 1)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
