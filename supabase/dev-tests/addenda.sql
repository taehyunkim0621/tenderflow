-- DEV TEST (not a migration): addenda. Drafting, issuing, numbering and who can read them.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/addenda.sql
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
  hana uuid := '7add0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '7add0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '7add0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '7add0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; t uuid; draft_t uuid; a uuid; b uuid; p1 uuid; p2 uuid; foreign_pkg uuid; seen timestamptz;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  make text := 'select public.create_tender(%L, %L, 5000000, p_name => %L, p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')';
  pack text := 'select public.save_package(%L, null, %L, ''CONCRETE'', ''scope'', %L)';
  save text := 'select public.save_addendum(%L, %L, ''What changed'', %L::uuid[])';
  edit text := 'select public.save_addendum(%L, %L, ''What changed'', ''{}'', %L, %L)';
  issue text := 'select public.issue_addendum(%1$L, %2$L, (select updated_at from public.addenda where id = %2$L))';
  drop_it text := 'select public.discard_addendum(%L, %L)';
  seen_count text := 'select count(*) from public.addenda where tender_id = %L';
  seen_links text := 'select count(*) from public.addendum_packages where tender_id = %L';
begin
  perform pg_temp.signup(hana, 'hana@addenda.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@addenda.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@addenda.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@addenda.test', p_company_name => 'Addenda Builder A');
  perform public.make_head_contractor('ben@addenda.test', p_company_name => 'Addenda Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@addenda.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@addenda.test', jsonb_build_object('invite_token', tok));

  -- An open tender with two packages, and a second tender that stays a draft.
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format(make, d0, d0 + interval '30 days', 'Addenda Hall'))::uuid;
  draft_t := pg_temp.val(format(make, d0, d0 + interval '30 days', 'Addenda Shed'))::uuid;
  perform pg_temp.try(format(pack, t, 'Slab', d0 + interval '10 days'));
  perform pg_temp.try(format(pack, t, 'Footings', d0 + interval '10 days'));
  perform pg_temp.try(format(pack, draft_t, 'Other', d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Slab';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Footings';
  select id into foreign_pkg from public.trade_packages where tender_id = draft_t;
  perform pg_temp.try(format('select public.set_tender_contact(%1$L, (select updated_at from public.tenders where id = %1$L), null, ''Pat'', ''pat@addenda.test'')', t));
  perform pg_temp.rec(1, 'publish the tender', 'OK', pg_temp.try(format('select public.publish_tender(%1$L, (select updated_at from public.tenders where id = %1$L), (select p.updated_at from public.projects p join public.tenders x on x.project_id = p.id where x.id = %1$L), array(select updated_at from public.trade_packages where tender_id = %1$L))', t)));

  -- 2. Drafting
  perform pg_temp.rec(2, 'not on a draft tender', 'Addenda are only for published%', pg_temp.try(format(save, draft_t, 'x', '{}')));
  perform pg_temp.rec(2, 'package of another tender', 'Trade package not found%', pg_temp.try(format(save, t, 'x', array[foreign_pkg])));
  perform pg_temp.rec(2, 'blank title', '%violates check constraint%', pg_temp.try(format(save, t, '  ', '{}')));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(2, 'subcontractor cannot draft', 'Only a head contractor%', pg_temp.try(format(save, t, 'x', '{}')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(2, 'another builder cannot draft', 'Tender not found%', pg_temp.try(format(save, t, 'x', '{}')));
  perform pg_temp.as_user(mo);
  a := pg_temp.val(format(save, t, 'Revised slab', array[p1]))::uuid;
  perform pg_temp.rec(2, 'member saves a draft', '1|1', pg_temp.val(format(seen_count, t)) || '|' || pg_temp.val(format(seen_links, t)));
  perform pg_temp.rec(2, 'only one draft', 'This tender already has a draft%', pg_temp.try(format(save, t, 'Second', '{}')));
  perform pg_temp.rec(2, 'stale edit', 'Someone in your company%', pg_temp.try(format(edit, t, 'x', a, now() - interval '1 day')));
  perform pg_temp.rec(2, 'member cannot issue', 'Only an admin%', pg_temp.try(format(issue, t, a)));
  perform pg_temp.rec(2, 'no direct writes', 'permission denied%', pg_temp.try(format('update public.addenda set number = 9, issued_at = now() where id = %L', a)));

  -- 3. A draft is private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(3, 'subcontractor cannot see it', '0|0', pg_temp.val(format(seen_count, t)) || '|' || pg_temp.val(format(seen_links, t)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(3, 'another builder cannot see it', '0|0', pg_temp.val(format(seen_count, t)) || '|' || pg_temp.val(format(seen_links, t)));
  perform pg_temp.rec(3, 'or discard it', 'Tender not found%', pg_temp.try(format(drop_it, t, a)));
  perform pg_temp.rec(3, 'or issue it', 'Tender not found%', pg_temp.try(format(issue, t, a)));

  -- 4. Issuing and numbering
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'stale issue', 'Someone in your company%', pg_temp.try(format('select public.issue_addendum(%L, %L, %L)', t, a, now() - interval '1 day')));
  perform pg_temp.rec(4, 'first is number 1', '1', pg_temp.val(format(issue, t, a)));
  perform pg_temp.rec(4, 'cannot issue twice', 'This addendum has already%', pg_temp.try(format(issue, t, a)));
  select updated_at into seen from public.addenda where id = a;
  perform pg_temp.rec(4, 'cannot edit once issued', 'An issued addendum%', pg_temp.try(format(edit, t, 'x', a, seen)));
  perform pg_temp.rec(4, 'cannot discard once issued', 'Draft addendum not found%', pg_temp.try(format(drop_it, t, a)));
  b := pg_temp.val(format(save, t, 'Discard me', '{}'))::uuid;
  perform pg_temp.rec(4, 'a draft can be discarded', 'OK', pg_temp.try(format(drop_it, t, b)));
  b := pg_temp.val(format(save, t, 'Whole tender', '{}'))::uuid;
  perform pg_temp.rec(4, 'no gap in numbers', '2', pg_temp.val(format(issue, t, b)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor reads issued ones', '2|1', pg_temp.val(format(seen_count, t)) || '|' || pg_temp.val(format(seen_links, t)));

  -- 5. A package whose quotes have closed
  perform pg_temp.as_admin();
  update public.tenders set opens_at = now() - interval '3 hours' where id = t;
  update public.trade_packages set quote_due_at = now() - interval '2 hours' where id = p2;
  perform pg_temp.as_user(hana);
  a := pg_temp.val(format(save, t, 'Late', array[p2]))::uuid;
  perform pg_temp.rec(5, 'cannot issue for a closed package', 'Quotes have closed%', pg_temp.try(format(issue, t, a)));
  perform pg_temp.try(format(drop_it, t, a));
  a := pg_temp.val(format(save, t, 'Everyone', '{}'))::uuid;
  perform pg_temp.rec(5, 'whole tender is still allowed', '3', pg_temp.val(format(issue, t, a)));

  -- 6. A closed tender: nothing issued, but a leftover draft can be removed
  a := pg_temp.val(format(save, t, 'Left behind', '{}'))::uuid;
  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = now() - interval '2 hours' where tender_id = t;
  update public.tenders set closes_at = now() - interval '1 hour' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(6, 'cannot issue after closing', 'This tender is closed%', pg_temp.try(format(issue, t, a)));
  perform pg_temp.rec(6, 'can discard after closing', 'OK', pg_temp.try(format(drop_it, t, a)));
  perform pg_temp.as_admin();
end $$;

-- 7. Who is notified
do $$
declare
  hana uuid := '7add0000-0000-4000-8000-000000000001';  -- the same people as above
  sam  uuid := '7add0000-0000-4000-8000-000000000004';  -- follows Slab
  ivy  uuid := '7add0000-0000-4000-8000-000000000005';  -- invited to Footings
  ned  uuid := '7add0000-0000-4000-8000-000000000006';  -- invited to Slab, not quoting it
  cal  uuid := '7add0000-0000-4000-8000-000000000007';  -- invitation to Slab cancelled
  t uuid; p1 uuid; p2 uuid; a uuid; n uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  who text := 'select coalesce(string_agg(split_part(u.email, ''@'', 1), '','' order by u.email), ''nobody'') from public.notifications x join auth.users u on u.id = x.user_id where x.addendum_id = %L';
  issue text := 'select public.issue_addendum(%1$L, %2$L, (select updated_at from public.addenda where id = %2$L))';
  org text := 'select organisation_id from public.users where id = %L';
begin
  perform pg_temp.signup(ivy, 'ivy@addenda.test', '{"company_name":"Ivy"}');
  perform pg_temp.signup(ned, 'ned@addenda.test', '{"company_name":"Ned"}');
  perform pg_temp.signup(cal, 'cal@addenda.test', '{"company_name":"Cal"}');
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Notify Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Footings'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  select id into p1 from public.trade_packages where tender_id = t and name = 'Slab';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Footings';
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  values (pg_temp.val(format(org, sam))::uuid, p1, 'INTERESTED'),
         (pg_temp.val(format(org, ned))::uuid, p1, 'NOT_QUOTING');
  insert into public.package_invitations (organisation_id, trade_package_id, cancelled_at)
  values (pg_temp.val(format(org, ivy))::uuid, p2, null),
         (pg_temp.val(format(org, ned))::uuid, p1, null),
         (pg_temp.val(format(org, cal))::uuid, p1, now());

  perform pg_temp.as_user(hana);
  a := pg_temp.val(format('select public.save_addendum(%L, ''Slab'', ''x'', %L)', t, array[p1]))::uuid;
  perform pg_temp.as_admin();
  perform pg_temp.rec(7, 'a draft notifies nobody', 'nobody', pg_temp.val(format(who, a)));
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format(issue, t, a));
  perform pg_temp.as_admin();
  perform pg_temp.rec(7, 'only followers of the package', 'sam', pg_temp.val(format(who, a)));
  select id into n from public.notifications where addendum_id = a;

  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(7, 'others cannot read it', '0', pg_temp.val(format('select count(*) from public.notifications where id = %L', n)));
  perform pg_temp.rec(7, 'or open it', 'Notification not found%', pg_temp.try(format('select public.open_notification(%L)', n)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(7, 'no direct writes', 'permission denied%', pg_temp.try('update public.notifications set read_at = now()'));
  perform pg_temp.rec(7, 'opening gives the tender', t::text, pg_temp.val(format('select public.open_notification(%L)', n)));
  perform pg_temp.rec(7, 'and marks it read', '0', pg_temp.val('select count(*) from public.notifications where read_at is null'));

  perform pg_temp.as_user(hana);
  a := pg_temp.val(format('select public.save_addendum(%L, ''All'', ''x'')', t))::uuid;
  perform pg_temp.try(format(issue, t, a));
  perform pg_temp.as_admin();
  perform pg_temp.rec(7, 'whole tender: invited and following', 'ivy,sam', pg_temp.val(format(who, a)));
end $$;

-- 8. "My price still stands"
do $$
declare
  hana uuid := '7add0000-0000-4000-8000-000000000001';  -- the same people as above
  sam  uuid := '7add0000-0000-4000-8000-000000000004';
  ivy  uuid := '7add0000-0000-4000-8000-000000000005';
  t uuid; p uuid; a uuid; q uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  confirm text := 'select public.confirm_quote(%L, %L::uuid[])';
  confirmed text := 'select case when confirmed_at is null then ''no'' else ''yes'' end from public.quotes where id = %L';
begin
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Confirm Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  select id into p from public.trade_packages where tender_id = t;
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  values ((select organisation_id from public.users where id = sam), p, 'QUOTING');
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format('select public.save_quote(%L, 100, '''', true, null)', p));
  select id into q from public.quotes where trade_package_id = p;
  perform pg_temp.rec(8, 'no addendum yet: nothing blocks it', 'OK', pg_temp.try(format(confirm, q, '{}')));

  perform pg_temp.as_admin();
  update public.quotes set submitted_at = now() - interval '1 hour', confirmed_at = null where id = q;
  perform pg_temp.as_user(hana);
  a := pg_temp.val(format('select public.save_addendum(%L, ''Change'', ''x'')', t))::uuid;
  perform pg_temp.try(format('select public.issue_addendum(%1$L, %2$L, (select updated_at from public.addenda where id = %2$L))', t, a));

  perform pg_temp.as_user(sam);
  perform pg_temp.rec(8, 'cannot set it directly', 'permission denied%', pg_temp.try(format('update public.quotes set confirmed_at = now() where id = %L', q)));
  perform pg_temp.rec(8, 'an addendum not seen', 'Another addendum has been issued%', pg_temp.try(format(confirm, q, '{}')));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(8, 'another company cannot', 'Quote not found%', pg_temp.try(format(confirm, q, array[a])));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(8, 'confirms after reading it', 'OK', pg_temp.try(format(confirm, q, array[a])));
  perform pg_temp.rec(8, 'recorded', 'yes', pg_temp.val(format(confirmed, q)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(8, 'head contractor is told', 'yes', pg_temp.val(format('select case when confirmed_at is null then ''no'' else ''yes'' end from public.list_package_quotes(%L)', t)));
  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = now() - interval '1 minute' where id = p;
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(8, 'not after quotes close', 'This package is no longer open%', pg_temp.try(format(confirm, q, array[a])));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
