-- DEV TEST (not a migration): the choices saved for a proposal, and who can see them.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/proposals.sql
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
  hana uuid := '6f1d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '6f1d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '6f1d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '6f1d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; t uuid; person uuid; project uuid; doc uuid; theirs uuid; org uuid; seen timestamptz;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  -- tender, client, sections, validity, people, projects, documents, seen
  save text := 'select public.save_proposal(%L, %L, ''Kim'', ''1 St'', %L, null, %L, false, ''Dear'', ''Plan'', ''Notes'', %L, %L, %L, %L)';
  got text := 'select coalesce((select client_name || ''|'' || array_to_string(sections, '','') || ''|'' || validity_days from public.proposals), ''none'') || ''|'' || (select count(*) from public.proposal_people) || (select count(*) from public.proposal_projects) || (select count(*) from public.proposal_documents)';
  del text := 'select public.delete_company_document(%L)';
begin
  perform pg_temp.signup(hana, 'hana@sub.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@sub.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@sub.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@sub.test', p_company_name => 'Sub Builder A');
  perform public.make_head_contractor('ben@sub.test', p_company_name => 'Sub Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@sub.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@sub.test', jsonb_build_object('invite_token', tok));
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Sub Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try('select public.save_key_person(''Priya'', ''PM'')');
  perform pg_temp.try('select public.save_past_project(''Library'')');
  perform pg_temp.as_admin();
  select organisation_id into org from public.users where id = hana;
  select id into person from public.key_people where organisation_id = org;
  select id into project from public.past_projects where organisation_id = org;
  perform set_config('request.jwt.claims', '', true);  -- sample rows: no user, so no file check
  insert into public.company_documents (organisation_id, document_type, name, storage_path, file_name, content_type, size_bytes)
  values (org, 'PUBLIC_LIABILITY', 'PL', org || '/pl', 'pl.pdf', 'application/pdf', 1) returning id into doc;
  insert into public.company_documents (organisation_id, document_type, name, storage_path, file_name, content_type, size_bytes)
  select organisation_id, 'OTHER', 'Theirs', 'b/x', 'x.pdf', 'application/pdf', 1 from public.users where id = ben returning id into theirs;

  -- 1. Only a published tender
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'not on a draft', 'A bid can only be prepared%', pg_temp.try(format(save, t, 'C', '{PRICE}', 90, '{}', '{}', '{}', null)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  -- 2. Saving
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'member saves with ticks', 'OK', pg_temp.try(format(save, t, ' School ', '{TEAM,PRICE}', 60, array[person, person], array[project], array[doc], null)));
  perform pg_temp.rec(2, 'order kept, trimmed, no double ticks', 'School|TEAM,PRICE|60|111', pg_temp.val(got));
  perform pg_temp.rec(2, 'classic unless chosen', 'CLASSIC', pg_temp.val('select template from public.proposals'));
  select updated_at into seen from public.proposals;
  perform pg_temp.rec(2, 'picks another design', 'OK', pg_temp.try(format('select public.save_proposal(%L, ''School'', '''', '''', ''{TEAM,PRICE}'', null, 60, false, '''', '''', '''', %L, %L, %L, %L, ''FORMAL'')', t, array[person], array[project], array[doc], seen)));
  perform pg_temp.rec(2, 'and it is stored', 'FORMAL', pg_temp.val('select template from public.proposals'));
  select updated_at into seen from public.proposals;
  perform pg_temp.rec(2, 'an unknown design is refused', '%proposals_template_check%', pg_temp.try(format('select public.save_proposal(%L, ''School'', '''', '''', ''{PRICE}'', null, 60, false, '''', '''', '''', ''{}'', ''{}'', ''{}'', %L, ''FANCY'')', t, seen)));
  perform pg_temp.rec(2, 'stale save', 'Someone in your company%', pg_temp.try(format(save, t, 'Old', '{PRICE}', 90, '{}', '{}', '{}', null)));
  perform pg_temp.rec(2, 'unknown section', '%check constraint%', pg_temp.try(format(save, t, 'x', '{NOPE}', 90, '{}', '{}', '{}', seen)));
  perform pg_temp.rec(2, 'section twice', 'A section is listed twice%', pg_temp.try(format(save, t, 'x', '{PRICE,PRICE}', 90, '{}', '{}', '{}', seen)));
  perform pg_temp.rec(2, 'validity too long', '%check constraint%', pg_temp.try(format(save, t, 'x', '{PRICE}', 400, '{}', '{}', '{}', seen)));
  perform pg_temp.rec(2, 'another company''s document', 'Something you ticked%', pg_temp.try(format(save, t, 'x', '{PRICE}', 90, '{}', '{}', array[theirs], seen)));
  perform pg_temp.rec(2, 'a failed save changes nothing', 'School|TEAM,PRICE|60|111', pg_temp.val(got));
  perform pg_temp.rec(2, 'no direct writes', 'permission denied%', pg_temp.try('update public.proposals set client_name = ''x'''));
  perform pg_temp.rec(2, 'no direct ticks', 'permission denied%', pg_temp.try(format('insert into public.proposal_people values (%L, %L, %L)', t, org, person)));

  -- 3. Private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(3, 'subcontractor sees nothing', 'none|000', pg_temp.val(got));
  perform pg_temp.rec(3, 'cannot save', 'Only a head contractor%', pg_temp.try(format(save, t, 'x', '{PRICE}', 90, '{}', '{}', '{}', null)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(3, 'another builder sees nothing', 'none|000', pg_temp.val(got));
  perform pg_temp.rec(3, 'cannot save theirs', 'Tender not found%', pg_temp.try(format(save, t, 'x', '{PRICE}', 90, '{}', '{}', '{}', null)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(3, 'nor can a visitor', 'permission denied%', pg_temp.try(format(save, t, 'x', '{PRICE}', 90, '{}', '{}', '{}', null)));

  -- 4. Deleting things that are ticked
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(4, 'a ticked document stays', 'This document is in the proposal for Sub Hall%', pg_temp.try(format(del, doc)));
  perform pg_temp.rec(4, 'remove a ticked person', 'OK', pg_temp.try(format('select public.delete_key_person(%L)', person)));
  perform pg_temp.rec(4, 'remove a ticked project', 'OK', pg_temp.try(format('select public.delete_past_project(%L)', project)));
  perform pg_temp.rec(4, 'their ticks went too', 'School|TEAM,PRICE|60|001', pg_temp.val(got));
  perform pg_temp.rec(4, 'untick the document', 'OK', pg_temp.try(format(save, t, 'School', '{PRICE}', 90, '{}', '{}', '{}', seen)));
  perform pg_temp.rec(4, 'then remove it', 'OK', pg_temp.try(format(del, doc)));

  -- 5. A cancelled tender does not hold a document
  perform pg_temp.as_admin();
  perform set_config('request.jwt.claims', '', true);  -- sample rows: no user, so no file check
  insert into public.company_documents (organisation_id, document_type, name, storage_path, file_name, content_type, size_bytes)
  values (org, 'OTHER', 'Plan', org || '/plan', 'p.pdf', 'application/pdf', 1) returning id into doc;
  select updated_at into seen from public.proposals;
  perform pg_temp.as_user(mo);
  perform pg_temp.try(format(save, t, 'School', '{PRICE}', 90, '{}', '{}', array[doc], seen));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'cannot save any more', 'A bid can only be prepared%', pg_temp.try(format(save, t, 'x', '{PRICE}', 90, '{}', '{}', '{}', null)));
  perform pg_temp.rec(5, 'but the document can go', 'OK', pg_temp.try(format(del, doc)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
