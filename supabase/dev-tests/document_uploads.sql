-- DEV TEST (not a migration): head contractor document uploads.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/document_uploads.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.
-- A "file arriving" is imitated by adding the row Storage would add.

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

set local storage.allow_delete_query = 'true';

-- A stand-in for our server's file check (lib/files/check.ts): pass every stored file.
-- Section 20 switches it off to test the database's own gate. Rolled back with everything else.
create function pg_temp.pass_file() returns trigger language plpgsql security definer as $$
begin
  if new.bucket_id = 'tender-documents' then
    perform public.record_checked_file(new.name, new.metadata ->> 'eTag');
  end if;
  return new;
end $$;
create trigger test_pass_file after insert on storage.objects
  for each row execute function pg_temp.pass_file();

-- ---- the tests -----------------------------------------------------------------------------
do $$
declare
  hana uuid := '8d8d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '8d8d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '8d8d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '8d8d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; rev uuid; t uuid; p1 uuid; p2 uuid; doc uuid; up uuid; path text; other text; seen timestamptz;
  d0 timestamp := date_trunc('minute', (now() + interval '1 day') at time zone 'Australia/Melbourne');
  start text := 'select upload_id || ''|'' || storage_path from public.start_document_upload(%L, ''Site plan'', ''DRAWING'', ''A'', ''plan.pdf'')';
  finish text := 'select public.finish_document_upload(%L, %L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''tender-documents'', %L, ''{"mimetype":"application/pdf","size":1234,"eTag":"e1"}'')';
  docs text := 'select (select count(*) from public.documents where tender_id = %1$L) || ''|'' || (select count(*) from public.document_revisions r join public.documents d on d.id = r.document_id where d.tender_id = %1$L) || ''|'' || (select count(*) from storage.objects where bucket_id = ''tender-documents'' and name like %1$L || ''/%%'')';
  again text := 'select upload_id || ''|'' || storage_path from public.start_revision_upload(%L, %L, %L, ''plan.pdf'')';
  remove text := 'select public.delete_document(%L, %L)';
  -- How many files a DELETE by this user reaches (rolled back with everything else).
  gone text := 'with d as (delete from storage.objects where bucket_id = ''tender-documents'' and name = %L returning 1) select count(*) from d';
  assign text := 'select public.edit_document(%L, %L, %L, ''DRAWING'', null, %L::uuid[], %L)';
  names text := 'select string_agg(p.name, '','' order by p.name) from public.document_packages dp join public.trade_packages p on p.id = dp.trade_package_id where dp.document_id = %L';
  pull text := 'select public.withdraw_document(%L, %L, %L)';
begin
  perform pg_temp.signup(hana, 'hana@test.local', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@test.local', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@test.local', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@test.local', p_company_name => 'Builder A');
  perform public.make_head_contractor('ben@test.local', p_company_name => 'Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@test.local'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@test.local', jsonb_build_object('invite_token', tok));

  perform pg_temp.as_user(mo);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Doc Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  select updated_at into seen from public.tenders where id = t;

  -- 1. A file can only go where an upload was started
  perform pg_temp.rec(1, 'no upload started: refused', '%row-level security%', pg_temp.try(format(put, t || '/made-up')));
  other := pg_temp.val(format(start, t));
  up := split_part(other, '|', 1)::uuid; path := split_part(other, '|', 2);
  perform pg_temp.rec(1, 'member starts; path is in the tender folder', t::text || '/%', path);
  perform pg_temp.rec(1, 'finishing before the file arrives', 'The file did not arrive%', pg_temp.try(format(finish, t, up)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(1, 'another builder cannot use the path', '%row-level security%', pg_temp.try(format(put, path)));
  perform pg_temp.rec(1, 'another builder cannot start', 'Tender not found%', pg_temp.try(format(start, t)));
  perform pg_temp.rec(1, 'another builder cannot finish', 'Tender not found%', pg_temp.try(format(finish, t, up)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(1, 'subcontractor cannot use the path', '%row-level security%', pg_temp.try(format(put, path)));
  perform pg_temp.rec(1, 'subcontractor cannot start', 'Only a head contractor%', pg_temp.try(format(start, t)));

  -- 2. The upload itself
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(2, 'company puts the file', 'OK', pg_temp.try(format(put, path)));
  perform pg_temp.rec(2, 'and records it', 'OK', pg_temp.try(format(finish, t, up)));
  perform pg_temp.rec(2, 'document, revision and file', '1|1|1', pg_temp.val(format(docs, t)));
  perform pg_temp.rec(2, 'size and type come from storage', '1234|application/pdf', pg_temp.val(format('select size_bytes || ''|'' || content_type from public.document_revisions where storage_path = %L', path)));
  perform pg_temp.rec(2, 'only once', 'Upload not found%', pg_temp.try(format(finish, t, up)));

  -- 3. Private while a draft
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(3, 'another builder sees nothing', '0|0|0', pg_temp.val(format(docs, t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(3, 'subcontractor sees nothing', '0|0|0', pg_temp.val(format(docs, t)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(3, 'visitor cannot start', '%permission denied%', pg_temp.try(format(start, t)));

  -- 5. Revisions
  perform pg_temp.as_user(mo);
  select id into doc from public.documents where tender_id = t;
  perform pg_temp.rec(5, 'same revision name refused', '%already has a revision%', pg_temp.try(format(again, t, doc, 'A')));
  other := pg_temp.val(format(again, t, doc, 'B'));
  up := split_part(other, '|', 1)::uuid;
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.rec(5, 'member adds revision B', 'OK', pg_temp.try(format(finish, t, up)));
  perform pg_temp.rec(5, 'B is number 2; A is kept', '1:A,2:B', pg_temp.val(format('select string_agg(sequence || '':'' || label, '','' order by sequence) from public.document_revisions where document_id = %L', doc)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(5, 'another builder cannot revise', 'Tender not found%', pg_temp.try(format(again, t, doc, 'C')));
  perform pg_temp.rec(5, 'another builder cannot delete it', 'Tender not found%', pg_temp.try(format(remove, t, doc)));
  perform pg_temp.rec(5, 'another builder cannot remove the file', '0', pg_temp.val(format(gone, path)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(5, 'a file still in use cannot be removed', '0', pg_temp.val(format(gone, path)));

  -- 6. Deleting from a draft
  perform pg_temp.rec(6, 'member deletes the document', 'OK', pg_temp.try(format(remove, t, doc)));
  perform pg_temp.rec(6, 'records gone, both files still stored', '0|0|2', pg_temp.val(format(docs, t)));
  perform pg_temp.rec(6, 'and listed for removal', '2', pg_temp.val(format('select count(*) from public.document_file_removals where storage_path like %L', t || '/%')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(6, 'another builder cannot remove them', '0', pg_temp.val(format(gone, path)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(6, 'the company can', '1', pg_temp.val(format(gone, path)));

  -- 7. Deleting a draft tender takes its documents
  other := pg_temp.val(format(start, t));
  up := split_part(other, '|', 1)::uuid; path := split_part(other, '|', 2);
  perform pg_temp.try(format(put, path));
  perform pg_temp.try(format(finish, t, up));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(7, 'admin deletes a tender with a document', path, pg_temp.val(format('select array_to_string(public.delete_draft_tender(%L), '','')', t)));
  perform pg_temp.rec(7, 'its file can be removed', '1', pg_temp.val(format(gone, path)));
  perform pg_temp.as_user(mo);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Doc Yard 2'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  other := pg_temp.val(format(start, t));
  up := split_part(other, '|', 1)::uuid; path := split_part(other, '|', 2);
  perform pg_temp.try(format(put, path));
  perform pg_temp.try(format(finish, t, up));

  -- 8. Packages
  perform pg_temp.as_user(mo);
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Roof'', ''ROOFING'', '''', %L)', t, d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Slab';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Roof';
  other := pg_temp.val(format('select upload_id || ''|'' || storage_path from public.start_document_upload(%L, ''Slab plan'', ''DRAWING'', ''A'', ''s.pdf'', p_package_ids => %L)', t, array[p1]));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  select id, updated_at into doc, seen from public.documents where tender_id = t and title = 'Slab plan';
  perform pg_temp.rec(8, 'assigned at upload', 'Slab', pg_temp.val(format(names, doc)));
  perform pg_temp.rec(8, 'two packages at once', 'OK', pg_temp.try(format(assign, t, doc, 'Slab and roof', array[p1, p2], seen)));
  perform pg_temp.rec(8, 'both assigned', 'Roof,Slab', pg_temp.val(format(names, doc)));
  perform pg_temp.rec(8, 'stale edit', 'Someone in your company%', pg_temp.try(format(assign, t, doc, 'x', array[p1], seen - interval '1 second')));
  perform pg_temp.rec(8, 'unknown package', 'Trade package not found%', pg_temp.try(format(assign, t, doc, 'x', array[gen_random_uuid()], seen)));
  perform pg_temp.rec(8, 'unknown package at upload', 'Trade package not found%', pg_temp.try(format('select public.start_document_upload(%L, ''x'', ''DRAWING'', ''A'', ''x.pdf'', p_package_ids => %L)', t, array[gen_random_uuid()])));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(8, 'another builder cannot edit', 'Tender not found%', pg_temp.try(format(assign, t, doc, 'x', array[p1], seen)));
  perform pg_temp.rec(8, 'another builder sees no assignments', '0', pg_temp.val(format('select count(*) from public.document_packages where document_id = %L', doc)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(8, 'removing a package keeps the document', 'OK', pg_temp.try(format('select public.delete_package(%L, %L)', t, p2)));
  perform pg_temp.rec(8, 'only unassigned', 'Slab', pg_temp.val(format(names, doc)));
  perform pg_temp.rec(8, 'document can be deleted with assignments', 'OK', pg_temp.try(format(remove, t, doc)));

  -- 4. Published: visible to subcontractors; files can be added but not deleted
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees the document', '1|1|1', pg_temp.val(format(docs, t)));
  perform pg_temp.as_user(mo);
  select id into doc from public.documents where tender_id = t;
  perform pg_temp.rec(4, 'no delete once published', 'Only a draft%', pg_temp.try(format(remove, t, doc)));
  perform pg_temp.rec(4, 'member cannot withdraw', 'Only an admin%', pg_temp.try(format(pull, t, doc, null)));
  perform pg_temp.try(format('select public.save_addendum(%L, ''Change'', ''What changed'')', t));
  other := pg_temp.val(format(again, t, doc, 'B'));
  path := split_part(other, '|', 2);
  perform pg_temp.try(format(put, path));
  perform pg_temp.rec(4, 'member adds revision B while open', 'OK', pg_temp.try(format(finish, t, split_part(other, '|', 1))));
  other := pg_temp.val(format(start, t));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.rec(4, 'and a new document', 'OK', pg_temp.try(format(finish, t, split_part(other, '|', 1))));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'nothing shows before issue', '1|1|1', pg_temp.val(format(docs, t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format('select public.issue_addendum(%1$L, id, updated_at) from public.addenda where tender_id = %1$L and issued_at is null', t));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees both at once', '2|3|3', pg_temp.val(format(docs, t)));
  perform pg_temp.rec(4, 'subcontractor cannot withdraw', 'Only a head contractor%', pg_temp.try(format(pull, t, doc, null)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'another builder cannot withdraw', 'Tender not found%', pg_temp.try(format(pull, t, doc, null)));
  perform pg_temp.rec(4, 'another builder cannot upload', 'Tender not found%', pg_temp.try(format(start, t)));

  -- 9. Withdraw one revision, then the whole document
  perform pg_temp.as_user(hana);
  select id into rev from public.document_revisions where document_id = doc and label = 'B';
  perform pg_temp.rec(9, 'admin withdraws revision B', 'OK', pg_temp.try(format(pull, t, doc, rev)));
  perform pg_temp.rec(9, 'not twice', 'There is nothing left%', pg_temp.try(format(pull, t, doc, rev)));
  perform pg_temp.rec(9, 'company still sees it', '2|3|4', pg_temp.val(format(docs, t))); -- the 4th: deleted in step 8, awaiting removal
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(9, 'subcontractor loses the revision and its file', '2|2|2', pg_temp.val(format(docs, t)));
  perform pg_temp.rec(9, 'that file in particular', '0', pg_temp.val(format('select count(*) from storage.objects where name = %L', path)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(9, 'withdraw the whole document', 'OK', pg_temp.try(format(pull, t, doc, null)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(9, 'subcontractor no longer sees it at all', '1|1|1', pg_temp.val(format(docs, t)));
  perform pg_temp.as_user(mo);
  perform pg_temp.try(format('select public.save_addendum(%L, ''Change'', ''What changed'')', t));
  perform pg_temp.rec(9, 'no revision of a withdrawn document', 'This document was withdrawn%', pg_temp.try(format(again, t, doc, 'C')));
  perform pg_temp.rec(9, 'no edit of a withdrawn document', 'A withdrawn document%', pg_temp.try(format(assign, t, doc, 'x', '{}', now())));

  -- 10. Closed: withdraw only. Cancelled: nothing.
  other := pg_temp.val(format(start, t)); -- started while open, finished too late
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(10, 'closed: the started path takes no file', '%row-level security%', pg_temp.try(format(put, split_part(other, '|', 2))));
  perform pg_temp.rec(10, 'closed: cannot finish', 'This tender is closed%', pg_temp.try(format(finish, t, split_part(other, '|', 1))));
  perform pg_temp.rec(10, 'closed: no upload', 'This tender is closed%', pg_temp.try(format(start, t)));
  select id into doc from public.documents where tender_id = t and withdrawn_at is null;
  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(10, 'cancelled: no withdraw', 'Documents can only be withdrawn%', pg_temp.try(format(pull, t, doc, null)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'CLOSED' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(10, 'closed: can withdraw', 'OK', pg_temp.try(format(pull, t, doc, null)));
  perform pg_temp.as_admin();
end $$;

-- 11. "Documents changed" marks only the affected packages
do $$
declare
  mo uuid := '8d8d0000-0000-4000-8000-000000000002';   -- the same people as above
  hana uuid := '8d8d0000-0000-4000-8000-000000000001';
  d0 timestamp := date_trunc('minute', (now() + interval '1 day') at time zone 'Australia/Melbourne');
  t uuid; p1 uuid; p2 uuid; doc uuid; other text;
  marked text := 'select coalesce(string_agg(name, '','' order by name), ''none'') from public.trade_packages where tender_id = %L and documents_changed_at is not null';
  clear text := 'update public.trade_packages set documents_changed_at = null where tender_id = %L';
  start text := 'select upload_id || ''|'' || storage_path from public.start_document_upload(%L, ''Plan'', ''DRAWING'', ''A'', ''p.pdf'', p_package_ids => %L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''tender-documents'', %L, ''{"mimetype":"application/pdf","size":1,"eTag":"e1"}'')';
  finish text := 'select public.finish_document_upload(%L, %L)';
  assign text := 'select public.edit_document(%L, %L, %L, ''DRAWING'', null, %L::uuid[], (select updated_at from public.documents where id = %L))';
begin
  perform pg_temp.as_user(mo);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Notice Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Roof'', ''ROOFING'', '''', %L)', t, d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Slab';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Roof';
  other := pg_temp.val(format(start, t, array[p1]));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  select id into doc from public.documents where tender_id = t;
  perform pg_temp.rec(11, 'nothing is marked on a draft', 'none', pg_temp.val(format(marked, t)));
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  perform pg_temp.as_user(mo);
  perform pg_temp.try(format(assign, t, doc, 'Renamed', array[p1], doc));
  perform pg_temp.rec(11, 'renaming marks nothing', 'none', pg_temp.val(format(marked, t)));
  perform pg_temp.try(format(assign, t, doc, 'Renamed', array[p2], doc));
  perform pg_temp.rec(11, 'moving marks both packages', 'Roof,Slab', pg_temp.val(format(marked, t)));
  perform pg_temp.as_admin();
  execute format(clear, t);
  perform pg_temp.as_user(mo);
  perform pg_temp.try(format('select public.save_addendum(%L, ''Change'', ''What changed'')', t));
  other := pg_temp.val(format(start, t, array[p1]));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  perform pg_temp.rec(11, 'an unissued file marks nothing', 'none', pg_temp.val(format(marked, t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format('select public.issue_addendum(%1$L, id, updated_at) from public.addenda where tender_id = %1$L and issued_at is null', t));
  perform pg_temp.rec(11, 'a new document marks its package', 'Slab', pg_temp.val(format(marked, t)));
  perform pg_temp.as_admin();
  execute format(clear, t);
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format('select public.withdraw_document(%L, %L)', t, doc));
  perform pg_temp.rec(11, 'withdrawing marks its package', 'Roof', pg_temp.val(format(marked, t)));
  perform pg_temp.as_admin();
  execute format(clear, t);
  perform pg_temp.as_user(mo);
  perform pg_temp.try(format('select public.save_addendum(%L, ''Change'', ''What changed'')', t));
  other := pg_temp.val(format(start, t, '{}'));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  perform pg_temp.as_user(hana);
  perform pg_temp.try(format('select public.issue_addendum(%1$L, id, updated_at) from public.addenda where tender_id = %1$L and issued_at is null', t));
  perform pg_temp.rec(11, 'a whole-tender document marks all', 'Roof,Slab', pg_temp.val(format(marked, t)));
  perform pg_temp.as_admin();
end $$;

-- 12. Files waiting in a draft addendum
do $$
declare
  hana uuid := '8d8d0000-0000-4000-8000-000000000001';  -- the same people as above
  mo   uuid := '8d8d0000-0000-4000-8000-000000000002';
  ben  uuid := '8d8d0000-0000-4000-8000-000000000003';
  sam  uuid := '8d8d0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() + interval '1 day') at time zone 'Australia/Melbourne');
  t uuid; p1 uuid; p2 uuid; doc uuid; roof_rev uuid; add uuid; other text; roof_path text;
  start text := 'select upload_id || ''|'' || storage_path from public.start_document_upload(%L, %L, ''DRAWING'', ''A'', ''p.pdf'', p_package_ids => %L)';
  again text := 'select upload_id || ''|'' || storage_path from public.start_revision_upload(%L, %L, %L, ''p.pdf'')';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''tender-documents'', %L, ''{"mimetype":"application/pdf","size":1,"eTag":"e1"}'')';
  finish text := 'select public.finish_document_upload(%L, %L)';
  docs text := 'select (select count(*) from public.documents where tender_id = %1$L) || ''|'' || (select count(*) from public.document_revisions r join public.documents d on d.id = r.document_id where d.tender_id = %1$L) || ''|'' || (select count(*) from storage.objects where bucket_id = ''tender-documents'' and name like %1$L || ''/%%'')';
  issue text := 'select public.issue_addendum(%1$L, %2$L, (select updated_at from public.addenda where id = %2$L))';
  drop_file text := 'select array_to_string(public.remove_addendum_file(%L, %L), '','')';
  marked text := 'select coalesce(string_agg(name, '','' order by name), ''none'') from public.trade_packages where tender_id = %L and documents_changed_at is not null';
begin
  perform pg_temp.as_user(mo);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Addendum Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  perform pg_temp.try(format('select public.save_package(%L, null, ''Roof'', ''ROOFING'', '''', %L)', t, d0 + interval '10 days'));
  select id into p1 from public.trade_packages where tender_id = t and name = 'Slab';
  select id into p2 from public.trade_packages where tender_id = t and name = 'Roof';
  other := pg_temp.val(format(start, t, 'Slab plan', array[p1]));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  select id into doc from public.documents where tender_id = t;
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  perform pg_temp.as_user(mo);
  perform pg_temp.rec(12, 'no draft addendum: no upload', 'ERR: This tender is published%', pg_temp.val(format(again, t, doc, 'B')));
  add := pg_temp.val(format('select public.save_addendum(%L, ''Slab change'', ''Thicker'', %L)', t, array[p1]))::uuid;
  other := pg_temp.val(format(again, t, doc, 'B'));
  perform pg_temp.try(format(put, split_part(other, '|', 2)));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  other := pg_temp.val(format(start, t, 'Roof plan', array[p2]));
  roof_path := split_part(other, '|', 2);
  perform pg_temp.try(format(put, roof_path));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  select r.id into roof_rev from public.document_revisions r where r.storage_path = roof_path;
  perform pg_temp.rec(12, 'company sees the waiting files', '2|3|3', pg_temp.val(format(docs, t)));
  perform pg_temp.rec(12, 'one waiting file per document', 'ERR: This document already has a file waiting%', pg_temp.val(format(again, t, doc, 'C')));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(12, 'subcontractor sees neither', '1|1|1', pg_temp.val(format(docs, t)));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(12, 'another builder sees neither', '1|1|1', pg_temp.val(format(docs, t)));
  perform pg_temp.rec(12, 'or removes one', 'ERR: Tender not found%', pg_temp.val(format(drop_file, t, roof_rev)));

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(12, 'no whole withdraw while one waits', 'A new revision is waiting%', pg_temp.try(format('select public.withdraw_document(%L, %L)', t, doc)));
  perform pg_temp.rec(12, 'a file outside the addendum''s packages', '"Roof plan" applies to more packages%', pg_temp.try(format(issue, t, add)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(12, 'member removes it', roof_path, pg_temp.val(format(drop_file, t, roof_rev)));
  perform pg_temp.rec(12, 'its new document goes too', '1|2|3', pg_temp.val(format(docs, t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(12, 'nothing marked yet', 'none', pg_temp.val(format(marked, t)));
  perform pg_temp.rec(12, 'now it issues', '1', pg_temp.val(format(issue, t, add)));
  perform pg_temp.rec(12, 'and marks the package', 'Slab', pg_temp.val(format(marked, t)));
  perform pg_temp.rec(12, 'an issued file cannot be removed', 'ERR: That file is not in the draft%', pg_temp.val(format(drop_file, t, (select id from public.document_revisions where document_id = doc and label = 'B'))));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(12, 'subcontractor now sees revision B', '1|2|2', pg_temp.val(format(docs, t)));

  perform pg_temp.as_user(mo);
  add := pg_temp.val(format('select public.save_addendum(%L, ''Again'', ''More'')', t))::uuid;
  other := pg_temp.val(format(start, t, 'Extra', '{}'));
  roof_path := split_part(other, '|', 2);
  perform pg_temp.try(format(put, roof_path));
  perform pg_temp.try(format(finish, t, split_part(other, '|', 1)));
  perform pg_temp.rec(12, 'discarding returns its files', roof_path, pg_temp.val(format('select array_to_string(public.discard_addendum(%L, %L), '','')', t, add)));
  perform pg_temp.rec(12, 'and removes its records', '1|2', pg_temp.val(format('select (select count(*) from public.documents where tender_id = %1$L) || ''|'' || (select count(*) from public.document_revisions where document_id = %2$L)', t, doc)));
  perform pg_temp.as_admin();
end $$;

-- 20. The file check gate
drop trigger test_pass_file on storage.objects;
do $$
declare
  hana uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  t uuid; u record;
  start text := 'select upload_id || ''|'' || storage_path from public.start_document_upload(%L, ''Plan'', ''DRAWING'', ''A'', %L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''tender-documents'', %L, jsonb_build_object(''mimetype'', %L::text, ''size'', 1, ''eTag'', ''e1''))';
  finish text := 'select public.finish_document_upload(%L, %L)';
  got text; uid text; path text;
begin
  select id into hana from auth.users where email = 'hana@test.local';
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Gate'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.rec(20, 'a program name is refused', '%document_uploads_accepted_type%', pg_temp.val(format(start, t, 'run.exe')));
  perform pg_temp.rec(20, 'a script name is refused', '%document_uploads_accepted_type%', pg_temp.val(format(start, t, 'run.sh')));
  perform pg_temp.rec(20, 'no ending is refused', '%document_uploads_accepted_type%', pg_temp.val(format(start, t, 'plan')));

  got := pg_temp.val(format(start, t, 'plan.pdf'));
  uid := split_part(got, '|', 1); path := split_part(got, '|', 2);
  perform pg_temp.try(format(put, path, 'application/pdf'));
  perform pg_temp.rec(20, 'unchecked file is refused', 'The file has not passed%', pg_temp.try(format(finish, t, uid)));
  perform pg_temp.rec(20, 'a user cannot mark it checked', '%permission denied%', pg_temp.try(format('select public.record_checked_file(%L, ''e1'')', path)));
  perform pg_temp.rec(20, 'or write the table', '%permission denied%', pg_temp.try(format('insert into public.checked_files values (%L, ''e1'')', path)));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'another-version');
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(20, 'a swapped file is refused', 'The file has not passed%', pg_temp.try(format(finish, t, uid)));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(20, 'checked file is accepted', 'OK', pg_temp.try(format(finish, t, uid)));

  got := pg_temp.val(format(start, t, 'photo.png'));
  uid := split_part(got, '|', 1); path := split_part(got, '|', 2);
  perform pg_temp.try(format(put, path, 'application/pdf'));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(20, 'name and type must agree', 'That file type is not accepted%', pg_temp.try(format(finish, t, uid)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
