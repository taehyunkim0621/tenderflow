-- DEV TEST (not a migration): files for a proposal, and who can reach them.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/proposal_files.sql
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
-- Lets this test delete storage rows with SQL, to check who the delete rules allow.
set local storage.allow_delete_query = 'true';

do $$
declare
  hana uuid := '701d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '701d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '701d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '701d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; got text; t uuid; line uuid; upload uuid; path text; next_path text;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  add text := 'select public.add_proposal_file(%L, %L)';
  start text := 'select upload_id || ''|'' || storage_path from public.start_proposal_upload(%L, %L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''proposal-files'', %L, ''{"mimetype":"application/pdf","size":900,"eTag":"e1"}'')';
  finish text := 'select public.finish_proposal_upload(%L)::text';
  del text := 'select public.delete_proposal_file(%L)::text';
  gone text := 'with d as (delete from storage.objects where bucket_id = ''proposal-files'' and name = %L returning 1) select count(*) from d';
  state text := 'select coalesce((select string_agg(title || '':'' || coalesce(file_name, ''missing''), '','' order by position) from public.proposal_files), ''none'') || ''|'' || (select count(*) from storage.objects where bucket_id = ''proposal-files'')';
begin
  perform pg_temp.signup(hana, 'hana@pfile.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@pfile.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@pfile.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@pfile.test', p_company_name => 'File Builder A');
  perform public.make_head_contractor('ben@pfile.test', p_company_name => 'File Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@pfile.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@pfile.test', jsonb_build_object('invite_token', tok));
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''File Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;

  -- 1. Lines
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'not on a draft', 'A bid can only be prepared%', pg_temp.try(format(add, t, 'Program')));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'add before the proposal is saved', 'OK', pg_temp.try(format(add, t, ' Program ')));
  perform pg_temp.rec(1, 'title required', '%check constraint%', pg_temp.try(format(add, t, '  ')));
  perform pg_temp.rec(1, 'starts missing', 'Program:missing|0', pg_temp.val(state));
  select id into line from public.proposal_files;
  perform pg_temp.rec(1, 'no direct writes', 'permission denied%', pg_temp.try('update public.proposal_files set title = ''x'''));

  -- Order
  perform pg_temp.try(format(add, t, 'Form'));
  perform pg_temp.rec(1, 'move to the top', 'OK', pg_temp.try(format('select public.move_proposal_file((select id from public.proposal_files where title = ''Form''), true)')));
  perform pg_temp.rec(1, 'order changed', 'Form:missing,Program:missing|0', pg_temp.val(state));
  perform pg_temp.rec(1, 'nothing above the top', 'OK', pg_temp.try('select public.move_proposal_file((select id from public.proposal_files where title = ''Form''), true)'));
  perform pg_temp.rec(1, 'and back down', 'OK', pg_temp.try('select public.move_proposal_file((select id from public.proposal_files where title = ''Form''), false)'));
  perform pg_temp.rec(1, 'original order', 'Program:missing,Form:missing|0', pg_temp.val(state));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(1, 'another builder cannot move it', 'File not found%', pg_temp.try(format('select public.move_proposal_file(%L, true)', line)));
  perform pg_temp.as_user(mo);
  perform pg_temp.try('select public.delete_proposal_file((select id from public.proposal_files where title = ''Form''))');

  -- 2. Attaching a file
  perform pg_temp.rec(2, 'wrong type', 'ERR: That file type%', pg_temp.val(format(start, line, 'a.exe')));
  perform pg_temp.rec(2, 'no unstarted files', '%row-level security%', pg_temp.try(format(put, 'somewhere/else')));
  got := pg_temp.val(format(start, line, 'program.pdf'));
  upload := split_part(got, '|', 1)::uuid; path := split_part(got, '|', 2);
  perform pg_temp.rec(2, 'file not sent yet', 'ERR: The file did not arrive%', pg_temp.val(format(finish, upload)));
  perform pg_temp.rec(2, 'send the file', 'OK', pg_temp.try(format(put, path)));
  perform pg_temp.rec(2, 'not before the server checks it', 'ERR: The file has not passed%', pg_temp.val(format(finish, upload)));
  perform pg_temp.rec(2, 'still missing', 'Program:missing|1', pg_temp.val('select title || '':'' || coalesce(file_name, ''missing'') from public.proposal_files') || '|1');
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'finish', '{}', pg_temp.val(format(finish, upload)));
  perform pg_temp.rec(2, 'attached', 'Program:program.pdf|1', pg_temp.val(state));

  -- 3. Replacing keeps the old one until the new one passes
  got := pg_temp.val(format(start, line, 'program-v2.pdf'));
  upload := split_part(got, '|', 1)::uuid; next_path := split_part(got, '|', 2);
  perform pg_temp.try(format(put, next_path));
  perform pg_temp.val(format(finish, upload));
  perform pg_temp.rec(3, 'unchecked: old one stays, new one unreadable', 'Program:program.pdf|1', pg_temp.val(state));
  perform pg_temp.as_admin();
  perform public.record_checked_file(next_path, 'e1');
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'replace returns the old file', '{' || path || '}', pg_temp.val(format(finish, upload)));
  perform pg_temp.rec(3, 'old file can be removed', '1', pg_temp.val(format(gone, path)));
  perform pg_temp.rec(3, 'current file cannot', '0', pg_temp.val(format(gone, next_path)));

  -- 4. Private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees nothing', 'none|0', pg_temp.val(state));
  perform pg_temp.rec(4, 'cannot add', 'Only a head contractor%', pg_temp.try(format(add, t, 'x')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'another builder sees nothing', 'none|0', pg_temp.val(state));
  perform pg_temp.rec(4, 'cannot add to their tender', 'Tender not found%', pg_temp.try(format(add, t, 'x')));
  perform pg_temp.rec(4, 'cannot upload to their line', 'ERR: File not found%', pg_temp.val(format(start, line, 'x.pdf')));
  perform pg_temp.rec(4, 'cannot remove it', 'ERR: File not found%', pg_temp.val(format(del, line)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(4, 'nor can a visitor', 'permission denied%', pg_temp.try(format(add, t, 'x')));

  -- 5. Cancelled tender, then removing
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'no changes once cancelled', 'ERR: A bid can only be prepared%', pg_temp.val(format(del, line)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'remove when closed', '{' || next_path || '}', pg_temp.val(format(del, line)));
  perform pg_temp.rec(5, 'then its file', '1', pg_temp.val(format(gone, next_path)));
  perform pg_temp.rec(5, 'all gone', 'none|0', pg_temp.val(state));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
