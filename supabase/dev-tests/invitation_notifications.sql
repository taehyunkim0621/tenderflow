-- DEV TEST (not a migration): invitation notifications. Run like awards.sql; it ROLLS BACK.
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
  hana uuid := '9f9f0000-0000-4000-8000-000000000001';  -- admin, builder
  sam  uuid := '9f9f0000-0000-4000-8000-000000000002';  -- admin, subcontractor
  mia  uuid := '9f9f0000-0000-4000-8000-000000000003';  -- member, same company as sam
  ivy  uuid := '9f9f0000-0000-4000-8000-000000000004';  -- another subcontractor
  t uuid; p1 uuid; sam_org uuid; tok text;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  claim text := 'select coalesce(string_agg(concat_ws(''|'', email, kind, project_name, head_contractor_name, package_name), '';'' order by email), ''none'') from public.claim_notification_emails()';
  invite text := 'select public.invite_to_package(%L, %L, array[%L]::uuid[])';
  cancel text := 'select public.cancel_invitation(%L, %L, %L)';
  both_ text := 'mia@inv.test|INVITED|Invite Hall|Invite Builder|Power;sam@inv.test|INVITED|Invite Hall|Invite Builder|Power';
begin
  update public.notifications set email_claimed_at = now() where email_claimed_at is null;
  perform pg_temp.signup(hana, 'hana@inv.test', '{"company_name":"x"}');
  perform pg_temp.signup(sam, 'sam@inv.test', '{"company_name":"Sam Sparks"}');
  perform pg_temp.signup(ivy, 'ivy@inv.test', '{"company_name":"Ivy Electric"}');
  perform pg_temp.as_user(sam);
  tok := pg_temp.val('select public.create_organisation_invitation(''mia@inv.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mia, 'mia@inv.test', jsonb_build_object('invite_token', tok));
  perform public.make_head_contractor('hana@inv.test', p_company_name => 'Invite Builder');
  select organisation_id into sam_org from public.users where id = sam;
  insert into public.subcontractor_profiles (organisation_id, trades, states, listed)
  values (sam_org, '{ELECTRICAL}', '{VIC}', true)
  on conflict (organisation_id) do update set trades = '{ELECTRICAL}', states = '{VIC}', listed = true;

  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Invite Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Power'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.as_admin();
  select id into p1 from public.trade_packages where tender_id = t;
  update public.tenders set status = 'OPEN' where id = t;

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'invite', '1', pg_temp.val(format(invite, t, p1, sam_org)));
  perform pg_temp.as_admin();
  perform pg_temp.rec(2, 'everyone in the company, nobody else', both_, pg_temp.val(claim));

  perform pg_temp.as_user(hana);
  perform pg_temp.try(format(invite, t, p1, sam_org));
  perform pg_temp.as_admin();
  perform pg_temp.rec(3, 'inviting again says nothing', 'none', pg_temp.val(claim));

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'cancel', 'OK', pg_temp.try(format(cancel, t, p1, sam_org)));
  perform pg_temp.as_admin();
  perform pg_temp.rec(5, 'cancelling says nothing', 'none', pg_temp.val(claim));

  perform pg_temp.as_user(hana);
  perform pg_temp.try(format(invite, t, p1, sam_org));
  perform pg_temp.as_admin();
  perform pg_temp.rec(6, 'inviting after a cancel tells them again', both_, pg_temp.val(claim));
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
