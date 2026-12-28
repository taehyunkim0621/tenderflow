-- Quote review by head contractors (feature 7). Everything is rolled back.
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/quote_review.sql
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
  hana uuid := '7a7a0000-0000-4000-8000-000000000001';  -- head contractor
  oz   uuid := '7a7a0000-0000-4000-8000-000000000002';  -- another head contractor
  ann  uuid := '7a7a0000-0000-4000-8000-000000000003';  -- subcontractors
  bo   uuid := '7a7a0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  t uuid; k uuid; ann_org uuid; bo_org uuid; q1 uuid; q2 uuid;
  -- company:status:amount, newest first
  rows text := 'select coalesce(string_agg(company_name || '':'' || status || '':'' || coalesce(amount::text, ''-''), '','' order by company_name, submitted_at desc), ''none'') from public.list_package_quotes(%L)';
  save text := 'select public.save_quote(%L, %s, ''secret note'', %L, %s)';
begin
  perform pg_temp.signup(hana, 'hana@test.local', '{"company_name":"Hana Builds"}');
  perform pg_temp.signup(oz, 'oz@test.local', '{"company_name":"Oz Builds"}');
  perform pg_temp.signup(ann, 'ann@test.local', '{"company_name":"Ann Concrete"}');
  perform pg_temp.signup(bo, 'bo@test.local', '{"company_name":"Bo Slabs"}');
  perform public.make_head_contractor('hana@test.local', p_company_name => 'Builder Hana');
  perform public.make_head_contractor('oz@test.local', p_company_name => 'Builder Oz');
  select organisation_id into ann_org from public.users where id = ann;
  select organisation_id into bo_org from public.users where id = bo;

  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Quote Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  select id into k from public.trade_packages where tender_id = t;
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;

  -- Ann submits twice and keeps a draft; Bo only has a draft.
  perform pg_temp.as_user(ann);
  perform pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', ann_org, k));
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id = %L and trade_package_id = %L', ann_org, k));
  perform pg_temp.rec(1, 'first quote', 'OK', pg_temp.try(format(save, k, '40000', true, 'null')));
  perform pg_temp.as_admin();
  update public.quotes set submitted_at = now() - interval '1 day' where organisation_id = ann_org;
  select id into q1 from public.quotes where organisation_id = ann_org;
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(1, 'revised quote', 'OK', pg_temp.try(format(save, k, '45000', true, 'null')));
  select id into q2 from public.quotes where organisation_id = ann_org and amount = 45000;
  perform pg_temp.try(format(save, k, '50000', false, 'null'));
  perform pg_temp.as_user(bo);
  perform pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', bo_org, k));
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id = %L and trade_package_id = %L', bo_org, k));
  perform pg_temp.try(format(save, k, '1', false, 'null'));

  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'submitted only, never drafts', 'Ann Concrete:SUBMITTED:45000.00,Ann Concrete:SUBMITTED:40000.00', pg_temp.val(format(rows, t)));
  perform pg_temp.rec(1, 'no direct access to quotes or notes', '0', pg_temp.val('select count(*) from public.quotes'));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(1, 'a subcontractor cannot list quotes', 'ERR: Only a head contractor%', pg_temp.val(format(rows, t)));
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(1, 'another builder gets nothing', 'none', pg_temp.val(format(rows, t)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(1, 'a visitor cannot call it', '%permission denied%', pg_temp.val(format(rows, t)));

  -- Withdrawing the revision
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(2, 'withdraw the revision', 'OK', pg_temp.try(format('select public.withdraw_quote(%L)', q2)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(2, 'shown as withdrawn, earlier one still submitted', 'Ann Concrete:WITHDRAWN:45000.00,Ann Concrete:SUBMITTED:40000.00', pg_temp.val(format(rows, t)));
  perform pg_temp.rec(2, 'the withdrawal time is recorded', '1', pg_temp.val(format('select count(*) from public.list_package_quotes(%L) where withdrawn_at is not null', t)));

  perform pg_temp.as_admin();
  update public.tenders set status = 'CANCELLED' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'still readable after cancel', 'Ann Concrete:%', pg_temp.val(format(rows, t)));
  perform pg_temp.as_admin();
end $$;

-- 4. Attachments
do $$
declare
  hana uuid := '7a7a0000-0000-4000-8000-000000000001';
  ann  uuid := '7a7a0000-0000-4000-8000-000000000003';
  bo   uuid := '7a7a0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  t uuid; k uuid; ann_org uuid; q uuid; u uuid; path text; got text; att uuid;
  start text := 'select upload_id || ''|'' || storage_path from public.start_quote_upload(%L, %L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''quote-attachments'', %L, ''{"mimetype":"application/pdf","size":9,"eTag":"e1"}'')';
  finish text := 'select public.finish_quote_upload(%L)';
  files text := 'select count(*) from public.quote_attachments';
  objs text := 'select count(*) from storage.objects where bucket_id = ''quote-attachments''';
begin
  select organisation_id into ann_org from public.users where id = ann;
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''File Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  select id into k from public.trade_packages where tender_id = t;
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  perform pg_temp.as_user(ann);
  perform pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', ann_org, k));
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id = %L and trade_package_id = %L', ann_org, k));
  perform pg_temp.try(format('select public.save_quote(%L, 100, null, false, null)', k));
  select id into q from public.quotes where trade_package_id = k;

  perform pg_temp.as_user(bo);
  perform pg_temp.rec(4, 'another company cannot attach', 'ERR: Quote not found.', pg_temp.val(format(start, q, 'a.pdf')));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(4, 'a program is refused', 'ERR: That file type%', pg_temp.val(format(start, q, 'a.exe')));
  got := pg_temp.val(format(start, q, 'quote.pdf'));
  u := split_part(got, '|', 1); path := split_part(got, '|', 2);
  perform pg_temp.rec(4, 'uploads to the started path', 'OK', pg_temp.try(format(put, path)));
  perform pg_temp.rec(4, 'not to any other path', '%row-level security%', pg_temp.try(format(put, path || 'x')));
  perform pg_temp.rec(4, 'unchecked file is refused', 'The file has not passed%', pg_temp.try(format(finish, u)));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(bo);
  perform pg_temp.rec(4, 'another company cannot finish it', 'Quote not found.', pg_temp.try(format(finish, u)));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(4, 'checked file is recorded', 'OK', pg_temp.try(format(finish, u)));
  perform pg_temp.rec(4, 'owner sees it and the file', '1|1', pg_temp.val(files) || '|' || pg_temp.val(objs));
  perform pg_temp.rec(4, 'no direct insert', '%permission denied%', pg_temp.try(format('insert into public.quote_attachments (quote_id, file_name, content_type, size_bytes, storage_path) values (%L, ''a.pdf'', ''application/pdf'', 1, ''x'')', q)));
  perform pg_temp.as_user(bo);
  perform pg_temp.rec(4, 'another company sees neither', '0|0', pg_temp.val(files) || '|' || pg_temp.val(objs));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(4, 'the builder sees neither yet', '0|0', pg_temp.val(files) || '|' || pg_temp.val(objs));
  perform pg_temp.as_admin();
  select id into att from public.quote_attachments where quote_id = q;
  perform set_config('request.jwt.claims', '', true);   -- no user: the file gate lets admin rows in
  -- four more, to reach the limit
  insert into public.quote_attachments (quote_id, file_name, content_type, size_bytes, storage_path)
    select q, 'x.pdf', 'application/pdf', 1, 'limit/' || n from generate_series(1, 4) n;
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(4, 'at most five', 'ERR: A quote can have at most 5 files.', pg_temp.val(format(start, q, 'six.pdf')));
  perform pg_temp.rec(4, 'owner removes one', path, pg_temp.val(format('select public.remove_quote_attachment(%L)', att)));
  perform pg_temp.try(format('select public.save_quote(%L, 100, null, true, (select updated_at from public.quotes where id = %L))', k, q));
  perform pg_temp.rec(4, 'submitted with its files', 'SUBMITTED|4', pg_temp.val(format('select status || ''|'' || (select count(*) from public.quote_attachments a where a.quote_id = q.id) from public.quotes q where id = %L', q)));
  perform pg_temp.as_admin();
  select id into att from public.quote_attachments where quote_id = q limit 1;
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(4, 'nothing added after submitting', 'ERR: Files can only be changed%', pg_temp.val(format(start, q, 'late.pdf')));
  perform pg_temp.rec(4, 'nothing removed after submitting', 'Files can only be changed%', pg_temp.try(format('select public.remove_quote_attachment(%L)', att)));
  perform pg_temp.as_admin();
end $$;

-- 5. The head contractor reads files; a quote needs an amount or a file
do $$
declare
  hana uuid := '7a7a0000-0000-4000-8000-000000000001';
  oz   uuid := '7a7a0000-0000-4000-8000-000000000002';
  ann  uuid := '7a7a0000-0000-4000-8000-000000000003';
  bo   uuid := '7a7a0000-0000-4000-8000-000000000004';
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  t uuid; k uuid; bo_org uuid; q uuid; got text; u uuid; path text; att uuid;
  submit text := 'select public.save_quote(%L, null, null, true, (select updated_at from public.quotes where trade_package_id = %L and status = ''DRAFT''))';
  may text := 'select count(*) || ''|'' || (select count(*) from storage.objects where name = %L) from public.quote_file(%L)';
begin
  select organisation_id into bo_org from public.users where id = bo;
  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Read Yard'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''Slab'', ''CONCRETE'', '''', %L)', t, d0 + interval '10 days'));
  select id into k from public.trade_packages where tender_id = t;
  perform pg_temp.as_admin();
  update public.tenders set status = 'OPEN' where id = t;
  perform pg_temp.as_user(bo);
  perform pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', bo_org, k));
  perform pg_temp.try(format('update public.package_trackings set status = ''QUOTING'' where organisation_id = %L and trade_package_id = %L', bo_org, k));

  perform pg_temp.rec(5, 'empty quote cannot be submitted', 'Enter an amount%', pg_temp.try(format(submit, k, k)));
  perform pg_temp.rec(5, 'and nothing was saved', '0', pg_temp.val(format('select count(*) from public.quotes where trade_package_id = %L', k)));
  perform pg_temp.try(format('select public.save_quote(%L, null, null, false, null)', k));
  select id into q from public.quotes where trade_package_id = k;
  got := pg_temp.val(format('select upload_id || ''|'' || storage_path from public.start_quote_upload(%L, ''q.pdf'')', q));
  u := split_part(got, '|', 1); path := split_part(got, '|', 2);
  perform pg_temp.try(format('insert into storage.objects (bucket_id, name, metadata) values (''quote-attachments'', %L, ''{"mimetype":"application/pdf","size":9,"eTag":"e1"}'')', path));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(bo);
  perform pg_temp.try(format('select public.finish_quote_upload(%L)', u));
  select id into att from public.quote_attachments where quote_id = q;
  perform pg_temp.rec(5, 'owner reads the draft file', '1|1', pg_temp.val(format(may, path, att)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'builder cannot read a draft file', '0|0', pg_temp.val(format(may, path, att)));
  perform pg_temp.as_user(bo);
  perform pg_temp.rec(5, 'a file alone is enough', 'OK', pg_temp.try(format(submit, k, k)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'builder reads it once submitted', '1|1', pg_temp.val(format(may, path, att)));
  perform pg_temp.rec(5, 'and it is listed', 'q.pdf', pg_temp.val(format('select attachments -> 0 ->> ''fileName'' from public.list_package_quotes(%L)', t)));
  perform pg_temp.as_user(oz);
  perform pg_temp.rec(5, 'another builder cannot', '0|0', pg_temp.val(format(may, path, att)));
  perform pg_temp.as_user(ann);
  perform pg_temp.rec(5, 'another subcontractor cannot', '0|0', pg_temp.val(format(may, path, att)));
  perform pg_temp.as_anon();
  perform pg_temp.rec(5, 'a visitor cannot', '%permission denied%', pg_temp.val(format('select count(*) from public.quote_file(%L)', att)));
  perform pg_temp.as_user(bo);
  perform pg_temp.try(format('select public.withdraw_quote(%L)', q));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'still readable after withdrawal', '1|1', pg_temp.val(format(may, path, att)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
