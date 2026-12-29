-- DEV TEST (not a migration): company documents and their files. Upload, renew, remove, and who can see them.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/company_documents.sql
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
set local storage.allow_delete_query = 'true';

do $$
declare
  hana uuid := '6d1d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '6d1d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '6d1d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '6d1d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; got text; upload uuid; path text; other_path text; doc uuid; renewal uuid; seen timestamptz;
  start text := 'select upload_id || ''|'' || storage_path from public.start_company_upload(''PUBLIC_LIABILITY'', ''Public liability'', %L, p_sum_insured => 20000000, p_expiry_date => ''2027-06-30'', p_replaces_id => %L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''company-documents'', %L, ''{"mimetype":"application/pdf","size":1234,"eTag":"e1"}'')';
  finish text := 'select public.finish_company_upload(%L)';
  edit text := 'select public.edit_company_document(%L, %L, ''PL-204817'', ''Harbour Mutual'', '''', 5000000, null, %L)';
  del text := 'select public.delete_company_document(%L)';
  gone text := 'with d as (delete from storage.objects where bucket_id = ''company-documents'' and name = %L returning 1) select count(*) from d';
  docs text := 'select (select count(*) from public.company_documents) || ''|'' || (select count(*) from storage.objects where bucket_id = ''company-documents'')';
begin
  perform pg_temp.signup(hana, 'hana@cdocs.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@cdocs.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@cdocs.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@cdocs.test', p_company_name => 'Doc Builder A');
  perform public.make_head_contractor('ben@cdocs.test', p_company_name => 'Doc Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@cdocs.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@cdocs.test', jsonb_build_object('invite_token', tok));

  -- 1. Uploading, and the file check
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'wrong file type', 'That file type is not accepted%', pg_temp.try(format(start, 'virus.exe', null)));
  perform pg_temp.rec(1, 'no unstarted files', '%row-level security%', pg_temp.try(format(put, 'somewhere/else')));
  got := pg_temp.val(format(start, 'liability.pdf', null));
  upload := split_part(got, '|', 1)::uuid; path := split_part(got, '|', 2);
  perform pg_temp.rec(1, 'file not sent yet', 'The file did not arrive%', pg_temp.try(format(finish, upload)));
  perform pg_temp.rec(1, 'send the file', 'OK', pg_temp.try(format(put, path)));
  perform pg_temp.rec(1, 'not before the server checks it', 'The file has not passed%', pg_temp.try(format(finish, upload)));
  perform pg_temp.rec(1, 'a user cannot mark it checked', 'permission denied%', pg_temp.try(format('select public.record_checked_file(%L, ''e1'')', path)));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'finish', 'OK', pg_temp.try(format(finish, upload)));
  perform pg_temp.rec(1, 'one document and file', '1|1', pg_temp.val(docs));
  select id, updated_at into doc, seen from public.company_documents;

  -- 2. Correcting details
  perform pg_temp.rec(2, 'edit', 'OK', pg_temp.try(format(edit, doc, 'PL policy', seen)));
  perform pg_temp.rec(2, 'saved, empty is null', 'PL policy|5000000.00|true|true', pg_temp.val('select name || ''|'' || sum_insured || ''|'' || (name_insured is null) || ''|'' || (expiry_date is null) from public.company_documents')::text);
  perform pg_temp.rec(2, 'stale edit', 'Someone in your company%', pg_temp.try(format(edit, doc, 'Old', seen)));
  perform pg_temp.rec(2, 'no direct writes', 'permission denied%', pg_temp.try('update public.company_documents set name = ''x'''));

  -- 3. Renewing keeps the old one
  got := pg_temp.val(format(start, 'liability-2028.pdf', doc));
  upload := split_part(got, '|', 1)::uuid; other_path := split_part(got, '|', 2);
  perform pg_temp.try(format(put, other_path));
  perform pg_temp.as_admin();
  perform public.record_checked_file(other_path, 'e1');
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'renew', 'OK', pg_temp.try(format(finish, upload)));
  perform pg_temp.rec(3, 'both kept', '2|2', pg_temp.val(docs));
  select id into renewal from public.company_documents where replaces_id = doc;
  perform pg_temp.rec(3, 'not renewed twice', 'That document has already been renewed%', pg_temp.try(format(start, 'x.pdf', doc)));
  perform pg_temp.rec(3, 'old one stays while replaced', 'A newer version replaces%', pg_temp.try(format(del, doc)));

  -- 4. Private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees nothing', '0|0', pg_temp.val(docs));
  perform pg_temp.rec(4, 'or uploads', 'ERR: Only a head contractor%', pg_temp.val(format(start, 'x.pdf', null)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'another builder sees nothing', '0|0', pg_temp.val(docs));
  perform pg_temp.rec(4, 'cannot renew theirs', 'ERR: Document not found%', pg_temp.val(format(start, 'x.pdf', renewal)));
  perform pg_temp.rec(4, 'cannot remove it', 'Document not found%', pg_temp.try(format(del, renewal)));
  perform pg_temp.rec(4, 'or its file', '0', pg_temp.val(format(gone, other_path)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(4, 'nor can a visitor', 'permission denied%', pg_temp.try(format(del, renewal)));

  -- 5. Removing one added by mistake
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'a kept file cannot be deleted', '0', pg_temp.val(format(gone, other_path)));
  perform pg_temp.rec(5, 'remove the newer', 'OK', pg_temp.try(format(del, renewal)));
  perform pg_temp.rec(5, 'then its file', '1', pg_temp.val(format(gone, other_path)));
  perform pg_temp.rec(5, 'the old one is left', '1|1', pg_temp.val(docs));
  perform pg_temp.rec(5, 'and can be renewed again', 'OK', pg_temp.try(format(start, 'y.pdf', doc)));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
