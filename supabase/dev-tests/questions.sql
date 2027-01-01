-- DEV TEST (not a migration): questions and answers. Run like awards.sql; it ROLLS BACK.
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
  hana uuid := '9b9b0000-0000-4000-8000-000000000001';  -- builder
  ben  uuid := '9b9b0000-0000-4000-8000-000000000002';  -- another builder
  sam  uuid := '9b9b0000-0000-4000-8000-000000000003';  -- asks
  ivy  uuid := '9b9b0000-0000-4000-8000-000000000004';  -- follows the package
  ned  uuid := '9b9b0000-0000-4000-8000-000000000005';  -- follows nothing
  t uuid; p1 uuid; q1 uuid; q2 uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  ask text := 'select public.ask_question(%L, %L, %L)';
  reply_ text := 'select public.answer_question(%L, %L, %L, %L)';
  seen text := 'select coalesce(string_agg(concat_ws(''/'', question, answer, company_name), ''; '' order by asked_at), ''none'') from public.list_tender_questions(%L)';
  told text := 'select coalesce(string_agg(split_part(a.email, ''@'', 1), '','' order by a.email), ''nobody'') from public.notifications n join auth.users a on a.id = n.user_id where n.kind = %L and n.tender_id = %L';
begin
  perform pg_temp.signup(hana, 'hana@qa.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@qa.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@qa.test', '{"company_name":"Sam Sparks"}');
  perform pg_temp.signup(ivy, 'ivy@qa.test', '{"company_name":"Ivy Electric"}');
  perform pg_temp.signup(ned, 'ned@qa.test', '{"company_name":"Ned Co"}');
  perform public.make_head_contractor('hana@qa.test', p_company_name => 'QA Builder');
  perform public.make_head_contractor('ben@qa.test', p_company_name => 'Other Builder');
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''QA Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Power'', ''ELECTRICAL'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.as_admin();
  select id into p1 from public.trade_packages where tender_id = t;

  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'nothing about a draft', 'Tender not found%', pg_temp.try(format(ask, t, p1, 'Early?')));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  insert into public.package_trackings (organisation_id, trade_package_id, status)
  select organisation_id, p1, 'INTERESTED' from public.users where id = ivy;

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(2, 'a builder cannot ask', 'Only a subcontractor%', pg_temp.try(format(ask, t, p1, 'Mine?')));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(3, 'ask', 'OK', pg_temp.try(format(ask, t, p1, 'Is Sam price ok?')));
  perform pg_temp.rec(4, 'the table itself is closed', '%permission denied%', pg_temp.val('select count(*) from public.tender_questions'));
  perform pg_temp.as_admin();
  select id into q1 from public.tender_questions where tender_id = t;
  perform pg_temp.rec(5, 'builder admin told', 'hana', pg_temp.val(format(told, 'QUESTION_ASKED', t)));

  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(6, 'unanswered is hidden from others', 'none', pg_temp.val(format(seen, t)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(7, 'another builder sees nothing', 'none', pg_temp.val(format(seen, t)));
  perform pg_temp.rec(8, 'and cannot answer', 'Question not found%', pg_temp.try(format(reply_, q1, 'x', 'ASKER', null)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(9, 'builder sees who asked', 'Is Sam price ok?/Sam Sparks', pg_temp.val(format(seen, t)));
  perform pg_temp.rec(10, 'must choose who sees it', 'Choose who%', pg_temp.try(format(reply_, q1, 'Yes', null, null)));
  perform pg_temp.rec(11, 'answer everyone, reworded', 'OK', pg_temp.try(format(reply_, q1, 'Yes', 'EVERYONE', 'Is the price ok?')));
  perform pg_temp.rec(12, 'only once', '%already been answered%', pg_temp.try(format(reply_, q1, 'No', 'ASKER', null)));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(13, 'others: reworded, no name', 'Is the price ok?/Yes', pg_temp.val(format(seen, t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(14, 'asker keeps the original', 'Is Sam price ok?/Yes', pg_temp.val(format(seen, t)));
  perform pg_temp.as_admin();
  perform pg_temp.rec(15, 'asker and follower told, not others', 'ivy,sam', pg_temp.val(format(told, 'QUESTION_ANSWERED', t)));

  delete from public.notifications where tender_id = t;
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format(ask, t, null, 'Private one'));
  perform pg_temp.as_admin();
  select id into q2 from public.tender_questions where tender_id = t and answer is null;
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format(reply_, q2, 'Just you', 'ASKER', 'ignored'));
  perform pg_temp.as_user(ivy);
  perform pg_temp.rec(16, 'private answers stay private', 'Is the price ok?/Yes', pg_temp.val(format(seen, t)));
  perform pg_temp.as_admin();
  perform pg_temp.rec(17, 'only the asker told', 'sam', pg_temp.val(format(told, 'QUESTION_ANSWERED', t)));

  perform pg_temp.as_user(sam);
  for i in 1..10 loop perform pg_temp.try(format(ask, t, null, 'q' || i)); end loop;
  perform pg_temp.rec(18, 'limit of 10 unanswered', '%10 unanswered%', pg_temp.try(format(ask, t, null, 'eleventh')));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(19, 'no asking once cancelled', '%while the tender is open%', pg_temp.try(format(ask, t, null, 'late')));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(20, 'no notes once cancelled', '%while the tender is open%', pg_temp.try(format('select public.add_question_note(%L, ''x'')', q1)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
