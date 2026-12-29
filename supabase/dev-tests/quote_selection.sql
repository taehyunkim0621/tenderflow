-- DEV TEST (not a migration): quote selection. Who can select, what, and who can see it.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/quote_selection.sql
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
  hana uuid := '9e9e0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '9e9e0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '9e9e0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '9e9e0000-0000-4000-8000-000000000004';  -- subcontractor
  ivy  uuid := '9e9e0000-0000-4000-8000-000000000005';  -- subcontractor
  tok text; t uuid; p1 uuid; p2 uuid; old_q uuid; new_q uuid; ivy_q uuid; files_q uuid; draft_q uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  pick text := 'select public.select_quote(%L, %L, %L, %L, %L)';
  clear text := 'select public.clear_selection(%L, %L)';
  chosen text := 'select coalesce(string_agg(quote_id || ''|'' || coalesce(amount::text, ''-'') || ''|'' || coalesce(reason, ''-''), '',''), ''none'') from public.quote_selections where trade_package_id = %L';
  org text := 'select organisation_id from public.users where id = %L';
begin
  perform pg_temp.signup(hana, 'hana@select.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@select.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@select.test', '{"company_name":"Sam Sparks"}');
  perform pg_temp.signup(ivy, 'ivy@select.test', '{"company_name":"Ivy Electric"}');
  perform public.make_head_contractor('hana@select.test', p_company_name => 'Select Builder A');
  perform public.make_head_contractor('ben@select.test', p_company_name => 'Select Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@select.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@select.test', jsonb_build_object('invite_token', tok));

  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Select Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Power'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Lights'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Power';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Lights';
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  -- A quote needs its company to be tracking the package.
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  select pg_temp.val(format(org, who))::uuid, pkg, 'QUOTING'
  from unnest(array[sam, ivy]) as who, unnest(array[p1, p2]) as pkg;
  -- Sam: an old price, a newer one, and a draft. Ivy: one price, and a files-only quote.
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (pg_temp.val(format(org, sam))::uuid, p1, 100, 'SUBMITTED', now() - interval '2 hours') returning id into old_q;
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (pg_temp.val(format(org, sam))::uuid, p1, 120, 'SUBMITTED', now() - interval '1 hour') returning id into new_q;
  insert into public.quotes (organisation_id, trade_package_id, amount)
  values (pg_temp.val(format(org, sam))::uuid, p2, 50) returning id into draft_q;
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (pg_temp.val(format(org, ivy))::uuid, p1, 130, 'SUBMITTED', now()) returning id into ivy_q;
  insert into public.quotes (organisation_id, trade_package_id, status, submitted_at)
  values (pg_temp.val(format(org, ivy))::uuid, p2, 'SUBMITTED', now()) returning id into files_q;

  -- 1. What can be selected
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'not a replaced quote', 'That quote has been replaced%', pg_temp.try(format(pick, p1, old_q, null, null, null)));
  perform pg_temp.rec(1, 'not a draft', 'Quote not found%', pg_temp.try(format(pick, p2, draft_q, null, null, null)));
  perform pg_temp.rec(1, 'not another package''s quote', 'Quote not found%', pg_temp.try(format(pick, p2, new_q, null, null, null)));
  perform pg_temp.rec(1, 'member selects', 'OK', pg_temp.try(format(pick, p1, new_q, 999, ' cheapest ', null)));
  perform pg_temp.rec(1, 'the quote''s own amount stands', new_q || '|-|cheapest', pg_temp.val(format(chosen, p1)));
  perform pg_temp.rec(1, 'stale page', 'Someone in your company%', pg_temp.try(format(pick, p1, ivy_q, null, null, null)));
  perform pg_temp.rec(1, 'change the choice', 'OK', pg_temp.try(format(pick, p1, ivy_q, null, null, new_q)));
  perform pg_temp.rec(1, 'still one per package', ivy_q || '|-|-', pg_temp.val(format(chosen, p1)));
  perform pg_temp.rec(1, 'files-only needs a price', 'This quote has no amount%', pg_temp.try(format(pick, p2, files_q, null, null, null)));
  perform pg_temp.rec(1, 'price must be above zero', '%violates check constraint%', pg_temp.try(format(pick, p2, files_q, 0, null, null)));
  perform pg_temp.rec(1, 'with the typed price', 'OK', pg_temp.try(format(pick, p2, files_q, 75, null, null)));
  perform pg_temp.rec(1, 'stored', files_q || '|75.00|-', pg_temp.val(format(chosen, p2)));
  perform pg_temp.rec(1, 'no direct writes', 'permission denied%', pg_temp.try('delete from public.quote_selections'));

  -- 2. Private
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(2, 'the chosen company cannot see it', 'none', pg_temp.val(format(chosen, p1)));
  perform pg_temp.rec(2, 'or select', 'Only a head contractor%', pg_temp.try(format(pick, p1, ivy_q, null, null, null)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(2, 'another builder cannot see it', 'none', pg_temp.val(format(chosen, p1)));
  perform pg_temp.rec(2, 'or change it', 'Trade package not found%', pg_temp.try(format(pick, p1, new_q, null, null, ivy_q)));
  perform pg_temp.rec(2, 'or clear it', 'Trade package not found%', pg_temp.try(format(clear, p1, ivy_q)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(2, 'nor can a visitor', 'permission denied%', pg_temp.try(format(pick, p1, ivy_q, null, null, null)));

  -- 3. Closed and cancelled
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'clear after closing', 'OK', pg_temp.try(format(clear, p1, ivy_q)));
  perform pg_temp.rec(3, 'select after closing', 'OK', pg_temp.try(format(pick, p1, new_q, null, null, null)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'not on a cancelled tender', 'Quotes can only be selected%', pg_temp.try(format(clear, p1, new_q)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
