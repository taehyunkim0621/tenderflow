-- DEV TEST (not a migration): a head contractor's records on subcontractors.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/company_records.sql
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
  hana uuid := '6b6b0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '6b6b0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '6b6b0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '6b6b0000-0000-4000-8000-000000000004';  -- quoted, then awarded
  ivy  uuid := '6b6b0000-0000-4000-8000-000000000005';  -- invited only
  nia  uuid := '6b6b0000-0000-4000-8000-000000000006';  -- no dealings, not listed
  lee  uuid := '6b6b0000-0000-4000-8000-000000000007';  -- no dealings, listed
  tok text; t uuid; d uuid; p1 uuid; p2 uuid; q uuid; q2 uuid; aw uuid; aw2 uuid; note uuid;
  s uuid; i uuid; n uuid; l uuid;  -- their companies
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  mine text := 'select coalesce(string_agg(name || '':'' || packages || '':'' || awards || '':'' || coalesce(rating::text, ''-''), '','' order by name), ''none'') from public.list_my_subcontractors()';
  rate text := 'select public.set_award_review(%L, %L, null, %L)';
  again text := 'select public.set_award_review(%1$L, %2$L, %3$L, (select set_at from public.award_ratings where award_id = %1$L))';
  words text := 'select coalesce(string_agg(package_name || '':'' || rating || '':'' || coalesce(review, ''-'') || '':'' || reviewed_by, '','' order by package_name), ''none'') from public.list_company_history(%L) where rating is not null';
  score text := 'select coalesce(rating::text, ''-'') || ''|'' || rated from public.get_company_record(%L)';
  add text := 'select public.add_company_note(%L, %L)';
  del text := 'select public.delete_company_note(%L)';
  rec_ text := 'select coalesce(email, ''-'') || ''|'' || coalesce(rating::text, ''-'') || ''|'' || rated from public.get_company_record(%L)';
  hist text := 'select coalesce(string_agg(package_name || '':'' || invited || '':'' || coalesce(status::text, ''-'') || '':'' || coalesce(amount::text, ''-'') || '':'' || coalesce(result, ''-''), '','' order by package_name), ''none'') from public.list_company_history(%L)';
  org text := 'select organisation_id from public.users where id = %L';
begin
  perform pg_temp.signup(hana, 'hana@rec.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@rec.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@rec.test', '{"company_name":"Sam Sparks"}');
  perform pg_temp.signup(ivy, 'ivy@rec.test', '{"company_name":"Ivy Electric"}');
  perform pg_temp.signup(nia, 'nia@rec.test', '{"company_name":"Nia Hidden"}');
  perform pg_temp.signup(lee, 'lee@rec.test', '{"company_name":"Lee Listed"}');
  perform public.make_head_contractor('hana@rec.test', p_company_name => 'Record Builder A');
  perform public.make_head_contractor('ben@rec.test', p_company_name => 'Record Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@rec.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@rec.test', jsonb_build_object('invite_token', tok));
  s := pg_temp.val(format(org, sam)); i := pg_temp.val(format(org, ivy));
  n := pg_temp.val(format(org, nia)); l := pg_temp.val(format(org, lee));
  insert into public.subcontractor_profiles (organisation_id, trades, states, email, listed)
  values (s, '{ELECTRICAL}', '{VIC}', 'sam@sparks.test', false),
         (n, '{ELECTRICAL}', '{VIC}', 'nia@hidden.test', false),
         (l, '{ELECTRICAL}', '{VIC}', 'lee@listed.test', true)
  on conflict (organisation_id) do update set
    trades = excluded.trades, states = excluded.states, email = excluded.email, listed = excluded.listed;

  -- A published tender with two packages, and a draft one that must never count.
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Record Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  d := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Draft Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Power'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Lights'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Hidden'', ''ELECTRICAL'', '''', %L)', d, d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Power';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Lights';
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  values (s, p1, 'QUOTED'), (s, p2, 'QUOTING');
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  select n, id, 'INTERESTED' from public.trade_packages where tender_id = d;
  insert into public.package_invitations (organisation_id, trade_package_id) values (i, p2);
  insert into public.quotes (organisation_id, trade_package_id, amount, status, submitted_at)
  values (s, p1, 100, 'SUBMITTED', now()) returning id into q;
  insert into public.quotes (organisation_id, trade_package_id, amount) values (s, p2, 999);

  -- 1. The list and the history
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'only companies dealt with', 'Ivy Electric:1:0:-,Sam Sparks:2:0:-', pg_temp.val(mine));
  perform pg_temp.rec(1, 'history, no draft price', 'Lights:false:QUOTING:-:-,Power:false:QUOTED:100.00:-', pg_temp.val(format(hist, s)));
  perform pg_temp.rec(1, 'invited, no response', 'Lights:true:-:-:-', pg_temp.val(format(hist, i)));
  perform pg_temp.rec(1, 'unlisted but dealt with: contact shown', 'sam@sparks.test|-|0', pg_temp.val(format(rec_, s)));
  perform pg_temp.rec(1, 'listed, no dealings: page', 'lee@listed.test|-|0', pg_temp.val(format(rec_, l)));
  perform pg_temp.rec(1, 'and empty history', 'none', pg_temp.val(format(hist, l)));
  perform pg_temp.rec(1, 'unlisted, no dealings (draft only)', 'ERR: Company not found%', pg_temp.val(format(rec_, n)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(1, 'another builder has no list', 'none', pg_temp.val(mine));
  perform pg_temp.rec(1, 'nor a page for them', 'ERR: Company not found%', pg_temp.val(format(rec_, s)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'not a subcontractor', 'ERR: Only a head contractor%', pg_temp.val(mine));

  -- 2. Each accepted award is rated; the company's score is the average
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  update public.quotes set status = 'SUBMITTED', submitted_at = now()
  where organisation_id = s and trade_package_id = p2 returning id into q2;
  insert into public.awards (trade_package_id, quote_id, amount, status)
  values (p1, q, 100, 'AWAITING_ACCEPTANCE') returning id into aw;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'not while waiting', 'Only an accepted award%', pg_temp.try(format(rate, aw, 4, null)));
  perform pg_temp.as_admin();
  update public.awards set status = 'AWARDED' where id = aw;
  insert into public.awards (trade_package_id, quote_id, amount, status)
  values (p2, q2, 999, 'AWARDED') returning id into aw2;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'out of range', 'Choose a rating%', pg_temp.try(format(rate, aw, 6, null)));
  perform pg_temp.rec(2, 'a member rates one', 'OK', pg_temp.try(format(rate, aw, 5, null)));
  perform pg_temp.rec(2, 'and the other', 'OK', pg_temp.try(format(rate, aw2, 2, null)));
  perform pg_temp.rec(2, 'average of two', '3.5|2', pg_temp.val(format(score, s)));
  perform pg_temp.rec(2, 'stale page', 'Someone in your company%', pg_temp.try(format(rate, aw, 1, '2000-01-01')));
  perform pg_temp.rec(2, 'change one, add words', 'OK', pg_temp.try(format(again, aw, 4, '  Finished early.  ')));
  perform pg_temp.rec(2, 'average follows', '3.0|2', pg_temp.val(format(score, s)));
  perform pg_temp.rec(2, 'in the list', 'Ivy Electric:1:0:-,Sam Sparks:2:2:3.0', pg_temp.val(mine));
  perform pg_temp.rec(2, 'on each history line', 'Lights:2,Power:4', pg_temp.val(format('select string_agg(package_name || '':'' || rating, '','' order by package_name) from public.list_company_history(%L)', s)));
  perform pg_temp.rec(2, 'the review on its line', 'Lights:2:-:mo@rec.test,Power:4:Finished early.:mo@rec.test', pg_temp.val(format(words, s)));
  perform pg_temp.rec(2, 'not too long', 'Keep the review%', pg_temp.try(format(again, aw, 4, repeat('x', 1001))));
  perform pg_temp.rec(2, 'no direct writes', 'permission denied%', pg_temp.try('update public.award_ratings set rating = 1'));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(2, 'another builder cannot rate', 'Award not found%', pg_temp.try(format(rate, aw, 1, null)));
  perform pg_temp.rec(2, 'or read', '0', pg_temp.val('select count(*) from public.award_ratings'));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(2, 'the company cannot read', '0', pg_temp.val('select count(*) from public.award_ratings'));
  perform pg_temp.as_admin();
  update public.awards set status = 'WITHDRAWN', withdrawn_at = now() where id = aw;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'withdrawn stops counting', '2.0|1', pg_temp.val(format(score, s)));
  perform pg_temp.rec(2, 'and cannot be rated', 'Only an accepted award%', pg_temp.try(format(again, aw, 1, '')));
  perform pg_temp.rec(2, 'delete one', 'OK', pg_temp.try(format(again, aw2, null, '')));
  perform pg_temp.rec(2, 'no score left', '-|0', pg_temp.val(format(score, s)));

  -- 3. Notes
  perform pg_temp.rec(3, 'on a company never awarded', 'OK', pg_temp.try(format(add, i, '  Never replied.  ')));
  perform pg_temp.rec(3, 'on a listed one', 'OK', pg_temp.try(format(add, l, 'Met at a site day.')));
  perform pg_temp.rec(3, 'not on a hidden one', 'Company not found%', pg_temp.try(format(add, n, 'x')));
  perform pg_temp.rec(3, 'not empty', 'Write a note%', pg_temp.try(format(add, i, '   ')));
  select id into note from public.company_notes where subcontractor_id = i;
  perform pg_temp.rec(3, 'trimmed, with author', 'Never replied.|mo@rec.test|true', pg_temp.val(format('select body || ''|'' || author || ''|'' || can_delete from public.list_company_notes(%L)', i)));
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format(add, i, 'From Hana'));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'member cannot delete another''s', 'Only the author%', pg_temp.try(format(del, (select id from public.company_notes where body = 'From Hana'))));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(3, 'another builder cannot read', '0', pg_temp.val('select count(*) from public.company_notes'));
  perform pg_temp.rec(3, 'or delete', 'Note not found%', pg_temp.try(format(del, note)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(3, 'the company cannot read them', '0', pg_temp.val('select count(*) from public.company_notes'));
  perform pg_temp.as_anon();
  perform pg_temp.rec(3, 'visitors get nothing', 'permission denied%', pg_temp.try('select * from public.company_notes'));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'admin deletes another''s', 'OK', pg_temp.try(format(del, note)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
