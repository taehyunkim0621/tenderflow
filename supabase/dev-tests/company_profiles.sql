-- DEV TEST (not a migration): subcontractor company profiles.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/company_profiles.sql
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
  ann  uuid := '9e9e0000-0000-4000-8000-000000000001';  -- admin, subcontractor
  meg  uuid := '9e9e0000-0000-4000-8000-000000000002';  -- member, same company
  oz   uuid := '9e9e0000-0000-4000-8000-000000000003';  -- admin, another subcontractor
  hana uuid := '9e9e0000-0000-4000-8000-000000000004';  -- head contractor
  tok text; seen timestamptz;
  save text := 'select public.save_subcontractor_profile(%L::public.trade[], %L::public.australian_state[], ''We pour'', %L, ''0400 000 000'', %L, %L)';
  mine text := 'select array_to_string(trades, '','') || ''|'' || array_to_string(states, '','') || ''|'' || listed from public.subcontractor_profiles';
  total text := 'select count(*) from public.subcontractor_profiles';
  -- Only these two test companies, whatever else the local database holds.
  found text := 'select coalesce(string_agg(name, '','' order by name), ''none'') from public.search_subcontractors(%s) where name in (''Ann Concrete'', ''Oz Roofing'')';
begin
  perform pg_temp.signup(ann, 'ann@test.local', '{"company_name":"Ann Concrete"}');
  perform pg_temp.signup(oz, 'oz@test.local', '{"company_name":"Oz Roofing"}');
  perform pg_temp.signup(hana, 'hana@test.local', '{"company_name":"x"}');
  perform public.make_head_contractor('hana@test.local', p_company_name => 'Builder A');
  perform pg_temp.as_user(ann);
  tok := pg_temp.val('select public.create_organisation_invitation(''meg@test.local'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(meg, 'meg@test.local', jsonb_build_object('invite_token', tok));

  perform pg_temp.as_user(ann);
  perform pg_temp.rec(1, 'listing needs a trade', 'Choose at least one trade%', pg_temp.try(format(save, '{}', '{VIC}', 'a@test.local', true, null)));
  perform pg_temp.rec(1, 'listing needs a state', 'Choose at least one trade%', pg_temp.try(format(save, '{CONCRETE}', '{}', 'a@test.local', true, null)));
  perform pg_temp.rec(1, 'bad email is refused', '%violates check constraint%', pg_temp.try(format(save, '{}', '{}', 'nope', false, null)));
  perform pg_temp.rec(1, 'an empty profile can be saved unlisted', 'OK', pg_temp.try(format(save, '{}', '{}', '', false, null)));
  select updated_at into seen from public.subcontractor_profiles;
  perform pg_temp.rec(1, 'admin lists the company, repeats dropped', 'OK', pg_temp.try(format(save, '{CONCRETE,CONCRETE}', '{VIC}', 'a@test.local', true, seen)));
  perform pg_temp.rec(1, 'saved', 'CONCRETE|VIC|true', pg_temp.val(mine));
  perform pg_temp.rec(1, 'stale save', 'Someone in your company%', pg_temp.try(format(save, '{ROOFING}', '{NSW}', '', false, seen - interval '1 second')));
  perform pg_temp.rec(1, 'save that saw no profile', 'Someone in your company%', pg_temp.try(format(save, '{ROOFING}', '{NSW}', '', false, null)));
  perform pg_temp.rec(1, 'no direct writes', '%permission denied%', pg_temp.try('update public.subcontractor_profiles set listed = false'));

  perform pg_temp.as_user(meg);
  perform pg_temp.rec(2, 'member reads it', '1', pg_temp.val(total));
  perform pg_temp.rec(2, 'member cannot save', 'Only an admin%', pg_temp.try(format(save, '{ROOFING}', '{NSW}', '', false, seen)));
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(2, 'another subcontractor cannot read it', '0', pg_temp.val(total));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(2, 'head contractor cannot read the table', '0', pg_temp.val(total));
  perform pg_temp.rec(2, 'head contractor cannot save one', 'Only a subcontractor%', pg_temp.try(format(save, '{CONCRETE}', '{VIC}', '', true, null)));
  -- 3. The directory. ann is listed as CONCRETE in VIC; oz saves an unlisted profile.
  perform pg_temp.as_user(oz);
  perform pg_temp.try(format(save, '{CONCRETE}', '{VIC}', '', false, null));
  perform pg_temp.rec(3, 'a subcontractor cannot search', 'Only a head contractor%', pg_temp.try('select * from public.search_subcontractors()'));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'listed only, with trade and state', 'Ann Concrete', pg_temp.val(format(found, 'p_trade => ''CONCRETE'', p_state => ''VIC''')));
  perform pg_temp.rec(3, 'other trade', 'none', pg_temp.val(format(found, 'p_trade => ''ROOFING''')));
  perform pg_temp.rec(3, 'other state', 'none', pg_temp.val(format(found, 'p_state => ''NSW''')));
  perform pg_temp.rec(3, 'part of the name, any case', 'Ann Concrete', pg_temp.val(format(found, 'p_name => ''n conc''')));
  perform pg_temp.rec(3, 'a typed % is just a character', 'none', pg_temp.val(format(found, 'p_name => ''%''')));
  perform pg_temp.rec(3, 'page past the end', 'none', pg_temp.val(format(found, 'p_name => ''Ann Concrete'', p_page => 2')));

  perform pg_temp.as_anon();
  perform pg_temp.rec(3, 'visitor cannot search', '%permission denied%', pg_temp.try('select * from public.search_subcontractors()'));
  perform pg_temp.rec(2, 'visitor cannot read', '%permission denied%', pg_temp.val(total));
  perform pg_temp.rec(2, 'visitor cannot save', '%permission denied%', pg_temp.try(format(save, '{}', '{}', '', false, null)));
  perform pg_temp.as_admin();
end $$;

-- 4. Inviting
do $$
declare
  ann  uuid := '9e9e0000-0000-4000-8000-000000000001';   -- the same people as above
  oz   uuid := '9e9e0000-0000-4000-8000-000000000003';
  hana uuid := '9e9e0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  t uuid; k uuid; ann_org uuid; oz_org uuid;
  invite text := 'select public.invite_to_package(%L, %L, %L::uuid[])';
  cancel text := 'select public.cancel_invitation(%L, %L, %L)';
  state text := 'select count(*) || ''|'' || count(cancelled_at) from public.list_package_invitations(%L)';
  seen text := 'select count(*) from public.package_invitations where trade_package_id = %L';
  list text := 'select coalesce(string_agg(company_name, '',''), ''none'') from public.list_package_invitations(%L)';
begin
  select organisation_id into ann_org from public.users where id = ann;
  select organisation_id into oz_org from public.users where id = oz;
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Invite Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  select id into k from public.trade_packages where tender_id = t;
  perform pg_temp.rec(4, 'not on a draft', 'Invitations can only be sent%', pg_temp.try(format(invite, t, k, array[ann_org])));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'an unlisted company', 'One of those companies%', pg_temp.try(format(invite, t, k, array[oz_org])));
  perform pg_temp.rec(4, 'nobody ticked', 'Choose between%', pg_temp.try(format(invite, t, k, '{}')));
  perform pg_temp.rec(4, 'invites once', '1', pg_temp.val(format(invite, t, k, array[ann_org, ann_org])));
  perform pg_temp.rec(4, 'no duplicate', '0', pg_temp.val(format(invite, t, k, array[ann_org])));
  perform pg_temp.as_admin();
  perform pg_temp.rec(4, 'sender recorded', hana::text, pg_temp.val(format('select invited_by_user_id::text from public.package_invitations where trade_package_id = %L', k)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'listed for the builder', 'Ann Concrete', pg_temp.val(format(list, t)));
  perform pg_temp.rec(4, 'no direct read for the builder', '0', pg_temp.val('select count(*) from public.package_invitations'));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(4, 'the company sees it', '1', pg_temp.val(format('select count(*) from public.package_invitations where trade_package_id = %L', k)));
  perform pg_temp.rec(4, 'and may decline', 'OK', pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''NOT_QUOTING'')', ann_org, k)));
  perform pg_temp.rec(4, 'a subcontractor cannot invite', 'Only a head contractor%', pg_temp.try(format(invite, t, k, array[ann_org])));
  perform pg_temp.rec(4, 'or list invitations', 'Only a head contractor%', pg_temp.try(format(list, t)));
  perform pg_temp.as_admin();
  perform public.make_head_contractor('oz@test.local', p_company_name => 'Builder Oz');
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(4, 'another builder is refused', 'false', pg_temp.val(format('select (%L = ''OK'')::text', pg_temp.try(format(invite, t, k, array[ann_org])))));
  perform pg_temp.rec(4, 'another builder sees none', 'none', pg_temp.val(format(list, t)));
  -- 5. Cancelling
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(5, 'a subcontractor cannot cancel', 'Only a head contractor%', pg_temp.try(format(cancel, t, k, ann_org)));
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(5, 'another builder cannot cancel', 'false', pg_temp.val(format('select (%L = ''OK'')::text', pg_temp.try(format(cancel, t, k, ann_org)))));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'builder cancels', 'OK', pg_temp.try(format(cancel, t, k, ann_org)));
  perform pg_temp.rec(5, 'not twice', 'That invitation was already%', pg_temp.try(format(cancel, t, k, ann_org)));
  perform pg_temp.rec(5, 'kept as a record', '1|1', pg_temp.val(format(state, t)));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(5, 'the company no longer sees it', '0', pg_temp.val(format(seen, k)));
  perform pg_temp.rec(5, 'its own response is kept', 'NOT_QUOTING', pg_temp.val(format('select status::text from public.package_trackings where trade_package_id = %L', k)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'invite again', '1', pg_temp.val(format(invite, t, k, array[ann_org])));
  perform pg_temp.rec(5, 'one row, standing', '1|0', pg_temp.val(format(state, t)));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(5, 'the company sees it again', '1', pg_temp.val(format(seen, k)));

  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = now() - interval '1 minute' where id = k;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'not after the due time', 'This package is no longer%', pg_temp.try(format(invite, t, k, array[ann_org])));
  perform pg_temp.as_admin();
end $$;

-- 6. Who responded (feature 6)
do $$
declare
  ann  uuid := '9e9e0000-0000-4000-8000-000000000001';   -- the same people as above
  oz   uuid := '9e9e0000-0000-4000-8000-000000000003';   -- by now a head contractor too
  hana uuid := '9e9e0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  sue uuid := '9e9e0000-0000-4000-8000-000000000005';    -- never listed, never invited
  t uuid; k uuid; k2 uuid; ann_org uuid; sue_org uuid;
  track text := 'insert into public.package_trackings (organisation_id, trade_package_id, status, not_quoting_reason) values (%L, %L, %L, %L)';
  rows text := 'select coalesce(string_agg(p.name || '':'' || r.company_name || '':'' || coalesce(r.status::text, ''-'') || '':'' || r.invited || '':'' || coalesce(r.email, ''-''), '','' order by p.name, r.company_name), ''none'') from public.list_package_responses(%L) r join public.trade_packages p on p.id = r.trade_package_id';
begin
  perform pg_temp.as_admin();
  perform pg_temp.signup(sue, 'sue@test.local', '{"company_name":"Sue Steel"}');
  select organisation_id into ann_org from public.users where id = ann;
  select organisation_id into sue_org from public.users where id = sue;
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Reply Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''A'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''B'', ''ROOFING'', '''', %L)', t, d0 + interval '10 days'));
  select id into k from public.trade_packages where tender_id = t and name = 'A';
  select id into k2 from public.trade_packages where tender_id = t and name = 'B';
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format('select public.invite_to_package(%L, %L, %L::uuid[])', t, k, array[ann_org]));
  perform pg_temp.rec(6, 'invited, no response', 'A:Ann Concrete:-:true:a@test.local', pg_temp.val(format(rows, t)));

  perform pg_temp.as_user(sue);
  perform pg_temp.try(format(track, sue_org, k2, 'INTERESTED', null));
  perform pg_temp.as_user(ann);
  perform pg_temp.try(format(track, ann_org, k, 'NOT_QUOTING', 'TOO_BUSY'));
  perform pg_temp.rec(6, 'a subcontractor cannot list them', 'ERR: Only a head contractor%', pg_temp.val(format(rows, t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(6, 'each company once; unlisted has no contact', 'A:Ann Concrete:NOT_QUOTING:true:a@test.local,B:Sue Steel:INTERESTED:false:-', pg_temp.val(format(rows, t)));
  perform pg_temp.rec(6, 'the reason is shown', 'TOO_BUSY', pg_temp.val(format('select not_quoting_reason::text from public.list_package_responses(%L) where not_quoting_reason is not null', t)));
  perform pg_temp.rec(6, 'no direct access to tracking', '0', pg_temp.val('select count(*) from public.package_trackings'));
  perform pg_temp.try(format('select public.cancel_invitation(%L, %L, %L)', t, k, ann_org));
  perform pg_temp.rec(6, 'response stays after cancelling', 'A:Ann Concrete:NOT_QUOTING:false:%', pg_temp.val(format(rows, t)));
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(6, 'another builder gets nothing', 'none', pg_temp.val(format(rows, t)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(6, 'visitor cannot call it', '%permission denied%', pg_temp.val(format('select count(*) from public.list_package_responses(%L)', t)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
