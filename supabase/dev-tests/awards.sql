-- DEV TEST (not a migration): tender results and awards.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/awards.sql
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
  hana uuid := '8d8d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '8d8d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '8d8d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '8d8d0000-0000-4000-8000-000000000004';  -- subcontractor
  ivy  uuid := '8d8d0000-0000-4000-8000-000000000005';  -- subcontractor
  tok text; t uuid; p1 uuid; p2 uuid; sam_q uuid; ivy_q uuid; sam_q2 uuid; files_q uuid; a1 uuid; a2 uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  res_ text := 'select public.set_tender_result(%L, %L, %L)';
  give text := 'select public.award_package(%L, %L, %L, %L)';
  take text := 'select public.withdraw_award(%L)';
  answer text := 'select public.respond_to_award(%L, %L)';
  -- What the signed-in subcontractor is told, for one package.
  told text := 'select coalesce((select outcome from public.list_my_results() where trade_package_id = %L), ''nothing'')';
  extend text := 'select public.extend_tender(%1$L, %2$L, ''{}'', (select updated_at from public.tenders where id = %1$L), array(select updated_at from public.trade_packages where tender_id = %1$L))';
  cancel text := 'select public.cancel_tender(%1$L, (select updated_at from public.tenders where id = %1$L))';
  org text := 'select organisation_id from public.users where id = %L';
  -- The signed-in person's award notifications for one package, sorted by kind.
  heard text := 'select coalesce(string_agg(kind::text, '','' order by kind), ''none'') from public.notifications where trade_package_id = %L';
  tell text := 'select public.notify_tender_unsuccessful(%L)';
  note_id uuid;
begin
  perform pg_temp.signup(hana, 'hana@award.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@award.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@award.test', '{"company_name":"Sam Sparks"}');
  perform pg_temp.signup(ivy, 'ivy@award.test', '{"company_name":"Ivy Electric"}');
  perform public.make_head_contractor('hana@award.test', p_company_name => 'Award Builder A');
  perform public.make_head_contractor('ben@award.test', p_company_name => 'Award Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@award.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@award.test', jsonb_build_object('invite_token', tok));

  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Award Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Power'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Lights'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Power';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Lights';
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  select pg_temp.val(format(org, who))::uuid, pkg, 'QUOTED'
  from unnest(array[sam, ivy]) as who, unnest(array[p1, p2]) as pkg;
  -- Both quote both packages. Ivy's second quote is files only.
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (pg_temp.val(format(org, sam))::uuid, p1, 100, 'SUBMITTED', now() - interval '3 hours') returning id into sam_q;
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (pg_temp.val(format(org, ivy))::uuid, p1, 130, 'SUBMITTED', now() - interval '3 hours') returning id into ivy_q;
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (pg_temp.val(format(org, sam))::uuid, p2, 50, 'SUBMITTED', now() - interval '1 hour') returning id into sam_q2;
  insert into public.quotes (organisation_id, trade_package_id, status, submitted_at)
  values (pg_temp.val(format(org, ivy))::uuid, p2, 'SUBMITTED', now() - interval '3 hours') returning id into files_q;
  -- An addendum for Power only, after both Power quotes. Ivy has since confirmed theirs.
  insert into public.addenda (tender_id, number, title, description, issued_at)
  values (t, 1, 'New switchboard', 'Changed', now() - interval '2 hours');
  insert into public.addendum_packages (tender_id, addendum_id, trade_package_id)
  select t, a.id, p1 from public.addenda a where a.tender_id = t;
  update public.quotes set confirmed_at = now() - interval '1 hour' where id = ivy_q;

  -- 1. Recording the result
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'not while open', 'An outcome can only%', pg_temp.try(format(res_, t, 'WON', null)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'not a member', 'Only an admin%', pg_temp.try(format(res_, t, 'WON', null)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(1, 'not another builder', 'Tender not found%', pg_temp.try(format(res_, t, 'WON', null)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'not a subcontractor', 'Only%', pg_temp.try(format(res_, t, 'WON', null)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'no award before a result', 'Record a successful outcome%', pg_temp.try(format(give, p1, sam_q, null, null)));
  perform pg_temp.rec(1, 'record lost', 'OK', pg_temp.try(format(res_, t, 'LOST', null)));
  perform pg_temp.rec(1, 'no award when lost', 'Record a successful outcome%', pg_temp.try(format(give, p1, sam_q, null, null)));
  perform pg_temp.rec(1, 'stale page', 'Someone in your company%', pg_temp.try(format(res_, t, 'WON', null)));
  perform pg_temp.rec(1, 'cannot extend', 'This tender has a recorded outcome%', pg_temp.try(format(extend, t, d0 + interval '60 days')));
  perform pg_temp.rec(1, 'cannot cancel', 'This tender has a recorded outcome%', pg_temp.try(format(cancel, t)));
  perform pg_temp.rec(1, 'remove it', 'OK', pg_temp.try(format(res_, t, null, 'LOST')));
  perform pg_temp.rec(1, 'record lost again', 'OK', pg_temp.try(format(res_, t, 'LOST', null)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'recording tells nobody', 'nothing', pg_temp.val(format(told, p1)));
  perform pg_temp.as_admin();
  update public.tender_results set notified_at = now() where tender_id = t;
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'lost, once told', 'TENDER_LOST', pg_temp.val(format(told, p1)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'fixed once told', 'Companies have already%', pg_temp.try(format(res_, t, 'WON', 'LOST')));
  perform pg_temp.as_admin();
  update public.tender_results set notified_at = null where tender_id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'change to won', 'OK', pg_temp.try(format(res_, t, 'WON', 'LOST')));

  -- 2. A quote older than an addendum waits for acceptance
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'member cannot award', 'Only an admin%', pg_temp.try(format(give, p1, sam_q, null, null)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(2, 'not another package''s quote', 'Quote not found%', pg_temp.try(format(give, p1, sam_q2, null, null)));
  a1 := pg_temp.val(format(give, p1, sam_q, 999, ' best '))::uuid;
  perform pg_temp.rec(2, 'waits, at the quote''s amount', 'AWAITING_ACCEPTANCE|100.00|best', pg_temp.val(format('select status || ''|'' || amount || ''|'' || private_reason from public.awards where id = %L', a1)));
  perform pg_temp.rec(2, 'one live award', 'This package has already%', pg_temp.try(format(give, p1, ivy_q, null, null)));
  perform pg_temp.rec(2, 'result now fixed', 'Companies have already%', pg_temp.try(format(res_, t, null, 'WON')));
  perform pg_temp.rec(2, 'no direct writes', 'permission denied%', pg_temp.try('delete from public.awards'));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(2, 'asked to accept', 'AWAITING_ACCEPTANCE', pg_temp.val(format(told, p1)));
  perform pg_temp.rec(2, 'cannot read the table', '0', pg_temp.val('select count(*) from public.awards'));
  perform pg_temp.rec(2, 'nor the result', '0', pg_temp.val('select count(*) from public.tender_results'));
  perform pg_temp.rec(2, 'cannot withdraw the quote', 'This package is no longer open%', pg_temp.try(format('select public.withdraw_quote(%L)', sam_q)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(2, 'others hear nothing yet', 'nothing', pg_temp.val(format(told, p1)));
  perform pg_temp.rec(2, 'cannot answer for them', 'Award not found%', pg_temp.try(format(answer, a1, true)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(2, 'decline', 'OK', pg_temp.try(format(answer, a1, false)));
  perform pg_temp.rec(2, 'declined', 'DECLINED', pg_temp.val(format(told, p1)));
  perform pg_temp.rec(2, 'only once', 'This award is no longer waiting%', pg_temp.try(format(answer, a1, true)));

  -- 3. A confirmed quote is awarded at once, and can be withdrawn
  perform pg_temp.as_user(hana);
  a2 := pg_temp.val(format(give, p1, ivy_q, null, null))::uuid;
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(3, 'awarded at once', 'AWARDED', pg_temp.val(format(told, p1)));
  perform pg_temp.rec(3, 'cannot decline it now', 'This award is no longer waiting%', pg_temp.try(format(answer, a2, false)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(3, 'decliner still sees declined', 'DECLINED', pg_temp.val(format(told, p1)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'member cannot withdraw', 'Only an admin%', pg_temp.try(format(take, a2)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(3, 'nor another builder', 'Tender not found%', pg_temp.try(format(take, a2)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'withdraw', 'OK', pg_temp.try(format(take, a2)));
  perform pg_temp.rec(3, 'only once', 'That award is no longer current%', pg_temp.try(format(take, a2)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(3, 'told it was withdrawn', 'AWARD_WITHDRAWN', pg_temp.val(format(told, p1)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'award again', 'OK', pg_temp.try(format(give, p1, ivy_q, null, null)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(3, 'the live one wins over history', 'AWARDED', pg_temp.val(format(told, p1)));

  -- 4. Files-only quote, and "Not selected"
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'needs a price', 'This quote has no amount%', pg_temp.try(format(give, p2, files_q, null, null)));
  perform pg_temp.rec(4, 'above zero', 'This quote has no amount%', pg_temp.try(format(give, p2, files_q, 0, null)));
  perform pg_temp.rec(4, 'with a price', 'OK', pg_temp.try(format(give, p2, files_q, 75, null)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'not selected', 'NOT_SELECTED', pg_temp.val(format(told, p2)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(4, 'visitors get nothing', 'ERR: permission denied%', pg_temp.val('select count(*) from public.list_my_results()'));

  -- 5. Notifications of awards. So far on Power: Sam was asked and declined; Ivy was
  --    awarded, withdrawn and awarded again.
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(5, 'asked to accept; not also "not selected"', 'PLEASE_ACCEPT', pg_temp.val(format(heard, p1)));
  perform pg_temp.rec(5, 'the other package', 'NOT_SELECTED', pg_temp.val(format(heard, p2)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(5, 'awarded, withdrawn, awarded', 'AWARDED,AWARDED,AWARD_WITHDRAWN', pg_temp.val(format(heard, p1)));

  perform pg_temp.as_admin();
  delete from public.awards where trade_package_id = p1;
  delete from public.notifications where trade_package_id = p1;
  perform pg_temp.as_user(hana);
  a1 := pg_temp.val(format(give, p1, sam_q, null, null))::uuid;
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(5, 'others hear nothing while undecided', 'none', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format(answer, a1, true));
  perform pg_temp.rec(5, 'no message about their own answer', 'PLEASE_ACCEPT', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(5, 'others told once accepted', 'NOT_SELECTED', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_admin();
  delete from public.awards where trade_package_id = p1;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'award again', 'OK', pg_temp.try(format(give, p1, sam_q, null, null)));
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format(answer, (select id from public.list_my_results() r, lateral (select r.award_id as id) x where r.trade_package_id = p1), true));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(5, '"not selected" only once', 'NOT_SELECTED', pg_temp.val(format(heard, p1)));

  -- 6. Notify subcontractors of an unsuccessful tender
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(6, 'not when successful', 'Subcontractors have already been notified, or%', pg_temp.try(format(tell, t)));
  perform pg_temp.as_admin();
  delete from public.awards where trade_package_id in (p1, p2);
  delete from public.notifications where tender_id = t;
  update public.tender_results set result = 'LOST' where tender_id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(6, 'not a member', 'Only an admin%', pg_temp.try(format(tell, t)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(6, 'not another builder', 'Tender not found%', pg_temp.try(format(tell, t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(6, 'not a subcontractor', 'Only%', pg_temp.try(format(tell, t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(6, 'notify', 'OK', pg_temp.try(format(tell, t)));
  perform pg_temp.rec(6, 'only once', 'Subcontractors have already%', pg_temp.try(format(tell, t)));
  perform pg_temp.rec(6, 'then fixed', 'Companies have already%', pg_temp.try(format(res_, t, null, 'LOST')));
  perform pg_temp.as_user(sam);
  -- Two packages quoted, one message.
  perform pg_temp.rec(6, 'one each', '1', pg_temp.val('select count(*) from public.notifications where kind = ''TENDER_LOST'''));
  select id into note_id from public.notifications where kind = 'TENDER_LOST';
  perform pg_temp.rec(6, 'opens the tender', t::text, pg_temp.val(format('select public.open_notification(%L)', note_id)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(6, 'cannot open another''s', 'ERR: Notification not found%', pg_temp.val(format('select public.open_notification(%L)', note_id)));
  perform pg_temp.as_admin();

  -- 7. Head contractor's admins hear the answer
  perform pg_temp.as_admin();
  delete from public.awards where trade_package_id in (p1, p2);
  update public.tender_results set result = 'WON', notified_at = null where tender_id = t;
  delete from public.notifications where tender_id = t;
  update public.users set role = 'ADMIN' where id = mo;  -- two admins, for "every admin"
  perform pg_temp.as_user(hana);
  a1 := pg_temp.val(format(give, p1, sam_q, null, null))::uuid;
  perform pg_temp.rec(7, 'nothing while waiting', 'none', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format(answer, a1, false));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(7, 'told of a decline', 'AWARD_DECLINED', pg_temp.val(format(heard, p1)));
  select id into note_id from public.notifications where award_id = a1;
  perform pg_temp.rec(7, 'names the company', 'Sam Sparks', pg_temp.val(format('select company_name from public.list_my_answer_companies() where notification_id = %L', note_id)));
  perform pg_temp.rec(7, 'opens the tender', t::text, pg_temp.val(format('select public.open_notification(%L)', note_id)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(7, 'the other admin too', 'AWARD_DECLINED', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(7, 'not another builder', '0', pg_temp.val('select count(*) from public.list_my_answer_companies()'));
  perform pg_temp.as_anon();
  perform pg_temp.rec(7, 'visitors get nothing', 'ERR: permission denied%', pg_temp.val('select count(*) from public.list_my_answer_companies()'));

  perform pg_temp.as_admin();
  update public.users set role = 'MEMBER' where id = mo;
  delete from public.awards where trade_package_id = p1;  -- takes its notifications with it
  perform pg_temp.as_user(hana);
  a2 := pg_temp.val(format(give, p2, sam_q2, null, null))::uuid;
  perform pg_temp.rec(7, 'awarded at once: nothing to answer', 'none', pg_temp.val(format(heard, p2)));
  a1 := pg_temp.val(format(give, p1, sam_q, null, null))::uuid;
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format(answer, a1, true));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(7, 'told of an acceptance', 'AWARD_ACCEPTED', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(7, 'members are not told', 'none', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_admin();
  delete from public.awards where trade_package_id = p1;
  perform pg_temp.as_user(hana);
  a1 := pg_temp.val(format(give, p1, sam_q, null, null))::uuid;
  perform pg_temp.try(format(take, a1));
  perform pg_temp.rec(7, 'withdrawing says nothing to us', 'none', pg_temp.val(format(heard, p1)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
