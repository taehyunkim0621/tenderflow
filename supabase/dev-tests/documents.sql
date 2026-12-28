-- DEV TEST (not a migration): checks the document rules in the database itself.
--
-- Covers who can read documents / revisions / files (drafts stay hidden), that nothing can be
-- written through the API, and the table constraints (revision numbering, package-in-same-tender,
-- file type, size, path). Run against the LOCAL stack only (it creates a fake user and fake rows):
--
--   export DOCKER_HOST=unix:///run/user/1000/podman/podman.sock   # if using Podman
--   npx supabase start        # storage must be running: do NOT pass -x storage-api
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/documents.sql
--   (with Docker, use `docker exec` instead of `podman exec`)
--
-- One row per check, pass = t or f. Everything is in one transaction that ROLLS BACK, so
-- the database is left exactly as it was. Needs the seeded catalogue (migration 2).
--
-- Not covered: the app (route handler, signed links) and real file downloads from Storage.

begin;

create temp table res (n int, test text, expected text, actual text, pass boolean);
grant all on res to public;

create function pg_temp.try(q text) returns text language plpgsql as $$
begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;

-- One value as text, or 'ERR: <message>' if the query itself fails.
create function pg_temp.val(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return r;
exception when others then return 'ERR: ' || sqlerrm; end $$;

create function pg_temp.rec(n int, t text, expected text, actual text) returns void language sql as $$
  insert into res values (n, t, expected, actual, actual ilike expected) $$;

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

do $$
declare
  a  uuid := 'aaaaaaaa-0000-4000-8000-00000000000a';
  t1 uuid := '30000000-0000-4000-8000-000000000001';   -- OPEN tender
  t7 uuid := '30000000-0000-4000-8000-000000000007';   -- DRAFT tender (must stay hidden)
  p1 uuid := '40000000-0000-4000-8000-000000000001';   -- a package of tender 1
  p11 uuid := '40000000-0000-4000-8000-000000000011';  -- a package of a DIFFERENT tender (4)
  p17 uuid := '40000000-0000-4000-8000-000000000017';  -- a package of the draft tender
  d1 uuid; d2 uuid; d3 uuid;
  rev text := 'insert into public.document_revisions (document_id, sequence, label, file_name, content_type, size_bytes, storage_path) values (%L, %s, %L, ''f.pdf'', %L, %s, %L)';
begin
  -- Setup as the database owner
  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (a, 'authenticated', 'authenticated', 'doc-a@test.local', '{"company_name":"Doc Test Org"}', now(), now());

  insert into public.documents (tender_id, title, document_number, category)
  values (t1, 'Architectural Drawing', 'A101', 'DRAWING') returning id into d1;           -- whole tender
  insert into public.documents (tender_id, title, category)
  values (t1, 'Electrical Specification', 'SPECIFICATION') returning id into d2;            -- one package
  insert into public.document_packages (tender_id, document_id, trade_package_id) values (t1, d2, p1);
  insert into public.documents (tender_id, title, category)
  values (t7, 'Draft Tender Drawing', 'DRAWING') returning id into d3;                     -- draft tender

  insert into public.document_revisions (document_id, sequence, label, file_name, content_type, size_bytes, storage_path) values
    (d1, 1, 'A', 'a101-A.pdf', 'application/pdf', 1000, 't1/d1/A.pdf'),
    (d1, 2, 'B', 'a101-B.pdf', 'application/pdf', 1100, 't1/d1/B.pdf'),
    (d1, 3, 'C', 'a101-C.pdf', 'application/pdf', 1200, 't1/d1/C.pdf'),
    (d2, 1, 'A', 'spec-A.pdf', 'application/pdf', 900,  't1/d2/A.pdf'),
    (d3, 1, 'A', 'draft-A.pdf', 'application/pdf', 800,  't7/d3/A.pdf');

  insert into storage.objects (bucket_id, name) values
    ('tender-documents', 't1/d1/C.pdf'), ('tender-documents', 't7/d3/A.pdf'), ('tender-documents', 'orphan.pdf');

  -- 1. Reading, as a signed-in user ----------------------------------------------------------
  perform pg_temp.as_user(a);
  perform pg_temp.rec(1, 'sees the 2 documents of the open tender', '2', pg_temp.val(format('select count(*)::text from public.documents where id in (%L, %L)', d1, d2)));  -- only this test's rows: the dev seed adds others
  perform pg_temp.rec(1, 'does NOT see a document of a draft tender', '0', pg_temp.val(format('select count(*)::text from public.documents where id = %L', d3)));
  perform pg_temp.rec(1, 'sees all 3 revisions of a document', '3', pg_temp.val(format('select count(*)::text from public.document_revisions where document_id = %L', d1)));
  perform pg_temp.rec(1, 'does NOT see revisions of a draft tender document', '0', pg_temp.val(format('select count(*)::text from public.document_revisions where document_id = %L', d3)));
  perform pg_temp.rec(1, 'the current revision (highest sequence) is C', 'C', pg_temp.val(format('select label from public.document_revisions where document_id = %L order by sequence desc limit 1', d1)));
  perform pg_temp.rec(1, 'a tender-wide document has no package', 'null', pg_temp.val(format('select coalesce(max(trade_package_id::text), ''null'') from public.document_packages where document_id = %L', d1)));

  -- 2. Files in the private bucket ------------------------------------------------------------
  perform pg_temp.rec(2, 'can reach a file a visible revision points at', '1', pg_temp.val($q$select count(*)::text from storage.objects where bucket_id='tender-documents' and name='t1/d1/C.pdf'$q$));
  perform pg_temp.rec(2, 'cannot reach a draft tender''s file', '0', pg_temp.val($q$select count(*)::text from storage.objects where bucket_id='tender-documents' and name='t7/d3/A.pdf'$q$));
  perform pg_temp.rec(2, 'cannot reach a file no revision mentions', '0', pg_temp.val($q$select count(*)::text from storage.objects where bucket_id='tender-documents' and name='orphan.pdf'$q$));
  perform pg_temp.as_admin();
  perform pg_temp.rec(2, 'the bucket is private', 'false', pg_temp.val($q$select public::text from storage.buckets where id='tender-documents'$q$));
  perform pg_temp.as_user(a);

  -- 3. Nothing can be written through the API ---------------------------------------------------
  perform pg_temp.rec(3, 'insert a document', 'permission denied%', pg_temp.try(format('insert into public.documents (tender_id, title, category) values (%L,''x'',''OTHER'')', t1)));
  perform pg_temp.rec(3, 'update a document', 'permission denied%', pg_temp.try(format('update public.documents set title=''x'' where id=%L', d1)));
  perform pg_temp.rec(3, 'delete a document', 'permission denied%', pg_temp.try(format('delete from public.documents where id=%L', d1)));
  perform pg_temp.rec(3, 'insert a revision', 'permission denied%', pg_temp.try(format(rev, d1, 9, 'Z', 'application/pdf', 10, 'x/z.pdf')));
  perform pg_temp.rec(3, 'update a revision', 'permission denied%', pg_temp.try(format('update public.document_revisions set label=''Z'' where document_id=%L', d1)));
  perform pg_temp.rec(3, 'delete a revision', 'permission denied%', pg_temp.try(format('delete from public.document_revisions where document_id=%L', d1)));
  perform pg_temp.rec(3, 'upload a file to the bucket', '%row-level security%', pg_temp.try($q$insert into storage.objects (bucket_id, name) values ('tender-documents','evil.pdf')$q$));
  -- (Supabase may refuse the delete with an error, or find no matching rows: either way the file must remain.)
  perform pg_temp.try($q$delete from storage.objects where bucket_id='tender-documents' and name='t1/d1/C.pdf'$q$);
  perform pg_temp.as_admin();
  perform pg_temp.rec(3, 'the file is still there after a delete attempt', '1', pg_temp.val($q$select count(*)::text from storage.objects where bucket_id='tender-documents' and name='t1/d1/C.pdf'$q$));

  -- 4. Signed out -------------------------------------------------------------------------------
  perform pg_temp.as_anon();
  perform pg_temp.rec(4, 'anonymous cannot read documents', 'ERR: permission denied%', pg_temp.val('select count(*)::text from public.documents'));
  perform pg_temp.rec(4, 'anonymous cannot read revisions', 'ERR: permission denied%', pg_temp.val('select count(*)::text from public.document_revisions'));
  perform pg_temp.rec(4, 'anonymous cannot reach any file', '0', pg_temp.val($q$select count(*)::text from storage.objects where bucket_id='tender-documents'$q$));
  perform pg_temp.as_admin();

  -- 5. Constraints (as the owner, who can write) -----------------------------------------------------
  perform pg_temp.rec(5, 'a second revision with the same sequence', '%revisions_one_per_sequence%', pg_temp.try(format(rev, d1, 3, 'D', 'application/pdf', 10, 'x/d.pdf')));
  perform pg_temp.rec(5, 'a second revision with the same label', '%revisions_one_per_label%', pg_temp.try(format(rev, d1, 4, 'C', 'application/pdf', 10, 'x/d.pdf')));
  perform pg_temp.rec(5, 'a new revision with a new sequence and label', 'OK', pg_temp.try(format(rev, d1, 4, 'D', 'application/pdf', 10, 't1/d1/D.pdf')));
  perform pg_temp.rec(5, 'sequence 0', '%violates check constraint%', pg_temp.try(format(rev, d2, 0, 'Z', 'application/pdf', 10, 'x/s0.pdf')));
  perform pg_temp.rec(5, 'a package from a different tender', '%violates foreign key constraint%', pg_temp.try(format('insert into public.document_packages (tender_id, document_id, trade_package_id) values (%L,%L,%L)', t1, d1, p11)));
  perform pg_temp.rec(5, 'an unknown category', 'invalid input value for enum%', pg_temp.try(format('insert into public.documents (tender_id, title, category) values (%L,''x'',''MEMO'')', t1)));
  perform pg_temp.rec(5, 'an empty title', '%violates check constraint%', pg_temp.try(format('insert into public.documents (tender_id, title, category) values (%L,''   '',''OTHER'')', t1)));
  perform pg_temp.rec(5, 'file type not on the list', '%violates check constraint%', pg_temp.try(format(rev, d2, 2, 'B', 'application/x-msdownload', 10, 'x/e.exe')));
  perform pg_temp.rec(5, 'size 0', '%violates check constraint%', pg_temp.try(format(rev, d2, 2, 'B', 'application/pdf', 0, 'x/z.pdf')));
  perform pg_temp.rec(5, 'size over 50 MB', '%violates check constraint%', pg_temp.try(format(rev, d2, 2, 'B', 'application/pdf', 52428801, 'x/big.pdf')));
  perform pg_temp.rec(5, 'path containing ..', '%violates check constraint%', pg_temp.try(format(rev, d2, 2, 'B', 'application/pdf', 10, 'x/../etc.pdf')));
  perform pg_temp.rec(5, 'path starting with /', '%violates check constraint%', pg_temp.try(format(rev, d2, 2, 'B', 'application/pdf', 10, '/abs.pdf')));
  perform pg_temp.rec(5, 'two revisions sharing one file path', '%storage_path%', pg_temp.try(format(rev, d2, 2, 'B', 'application/pdf', 10, 't1/d1/A.pdf')));
  perform pg_temp.rec(5, 'delete a document that has revisions', '%violates foreign key constraint%', pg_temp.try(format('delete from public.documents where id = %L', d1)));
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
