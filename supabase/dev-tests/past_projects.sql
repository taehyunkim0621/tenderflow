-- DEV TEST (not a migration): past projects, brand colour and logo.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/past_projects.sql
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
  hana uuid := '6e1d0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '6e1d0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '6e1d0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '6e1d0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; got text; upload uuid; path text; next_path text; project uuid; seen timestamptz; profile_seen timestamptz;
  add text := 'select public.save_past_project(%L, p_value => %L, p_year_completed => %L)';
  edit text := 'select public.save_past_project(%L, ''A school'', ''Coburg'', 410000, 2024, '''', %L, %L)';
  del text := 'select public.delete_past_project(%L)';
  colour text := 'select public.save_brand_colour(%L)';
  start text := 'select upload_id || ''|'' || storage_path from public.start_logo_upload(%L)';
  put text := 'insert into storage.objects (bucket_id, name, metadata) values (''company-logos'', %L, ''{"mimetype":"image/png","size":900,"eTag":"e1"}'')';
  finish text := 'select public.finish_logo_upload(%L)::text';
  gone text := 'with d as (delete from storage.objects where bucket_id = ''company-logos'' and name = %L returning 1) select count(*) from d';
  seen_all text := 'select (select count(*) from public.past_projects) || ''|'' || (select count(*) from public.company_logos) || ''|'' || (select count(*) from storage.objects where bucket_id = ''company-logos'')';
begin
  perform pg_temp.signup(hana, 'hana@past.test', '{"company_name":"x"}');
  perform pg_temp.signup(ben, 'ben@past.test', '{"company_name":"y"}');
  perform pg_temp.signup(sam, 'sam@past.test', '{"company_name":"Sam Sparks"}');
  perform public.make_head_contractor('hana@past.test', p_company_name => 'Past Builder A');
  perform public.make_head_contractor('ben@past.test', p_company_name => 'Past Builder B');
  perform pg_temp.as_user(hana);
  tok := pg_temp.val('select public.create_organisation_invitation(''mo@past.test'')');
  perform pg_temp.as_admin();
  perform pg_temp.signup(mo, 'mo@past.test', jsonb_build_object('invite_token', tok));

  -- 1. Past projects
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'add with only a name', 'OK', pg_temp.try(format(add, ' Library ', null, null)));
  perform pg_temp.rec(1, 'name required', '%check constraint%', pg_temp.try(format(add, '  ', null, null)));
  perform pg_temp.rec(1, 'no negative value', '%check constraint%', pg_temp.try(format(add, 'x', -1, null)));
  perform pg_temp.rec(1, 'no future year', '%future year%', pg_temp.try(format(add, 'x', null, 2099)));
  perform pg_temp.rec(1, 'no ancient year', '%check constraint%', pg_temp.try(format(add, 'x', null, 1800)));
  select id, updated_at into project, seen from public.past_projects;
  perform pg_temp.rec(1, 'edit', 'OK', pg_temp.try(format(edit, 'Classrooms', project, seen)));
  perform pg_temp.rec(1, 'saved, trimmed, empty is null', 'Classrooms|410000.00|2024|true', pg_temp.val('select name || ''|'' || value || ''|'' || year_completed || ''|'' || (description is null)::text from public.past_projects'));
  perform pg_temp.rec(1, 'stale edit', 'Someone in your company%', pg_temp.try(format(edit, 'Old', project, seen)));
  perform pg_temp.rec(1, 'no direct writes', 'permission denied%', pg_temp.try('update public.past_projects set name = ''x'''));

  -- 2. Brand colour
  perform pg_temp.rec(2, 'save before there is a profile', 'OK', pg_temp.try(format(colour, ' #1B3A5C ')));
  perform pg_temp.rec(2, 'stored lower case', '#1b3a5c', pg_temp.val('select brand_colour from public.company_profiles'));
  select updated_at into profile_seen from public.company_profiles;
  perform pg_temp.rec(2, 'not a colour', '%check constraint%', pg_temp.try(format(colour, 'red')));
  perform pg_temp.rec(2, 'clear it', 'OK', pg_temp.try(format(colour, '')));
  perform pg_temp.rec(2, 'profile not marked as changed', 'true', pg_temp.val(format('select (brand_colour is null and updated_at = %L)::text from public.company_profiles', profile_seen)));
  perform pg_temp.try(format(colour, '#123456'));
  perform pg_temp.rec(2, 'profile save keeps the colour', '#123456', pg_temp.val(format('select public.save_company_profile('''', '''', ''1 St'', '''', '''', '''', '''', %L); select brand_colour from public.company_profiles', profile_seen)) );

  -- 3. Logo
  perform pg_temp.rec(3, 'no svg', 'ERR: A logo must be%', pg_temp.val(format(start, 'logo.svg')));
  perform pg_temp.rec(3, 'no pdf', 'ERR: A logo must be%', pg_temp.val(format(start, 'logo.pdf')));
  perform pg_temp.rec(3, 'no extension', 'ERR: A logo must be%', pg_temp.val(format(start, 'logo')));
  perform pg_temp.rec(3, 'no unstarted files', '%row-level security%', pg_temp.try(format(put, 'somewhere/else')));
  got := pg_temp.val(format(start, 'logo.png'));
  upload := split_part(got, '|', 1)::uuid; path := split_part(got, '|', 2);
  perform pg_temp.rec(3, 'send the file', 'OK', pg_temp.try(format(put, path)));
  perform pg_temp.rec(3, 'not before the server checks it', 'ERR: The file has not passed%', pg_temp.val(format(finish, upload)));
  perform pg_temp.as_admin();
  perform public.record_checked_file(path, 'e1');
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'finish', '{}', pg_temp.val(format(finish, upload)));
  got := pg_temp.val(format(start, 'new.png'));
  upload := split_part(got, '|', 1)::uuid; next_path := split_part(got, '|', 2);
  perform pg_temp.try(format(put, next_path));
  perform pg_temp.as_admin();
  perform public.record_checked_file(next_path, 'e1');
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(3, 'replacing returns the old file', '{' || path || '}', pg_temp.val(format(finish, upload)));
  perform pg_temp.rec(3, 'old file can be removed', '1', pg_temp.val(format(gone, path)));
  perform pg_temp.rec(3, 'current file cannot', '0', pg_temp.val(format(gone, next_path)));

  -- 4. Private
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees nothing', '0|0|0', pg_temp.val(seen_all));
  perform pg_temp.rec(4, 'cannot add', 'Only a head contractor%', pg_temp.try(format(add, 'x', null, null)));
  perform pg_temp.rec(4, 'cannot set a colour', 'Only a head contractor%', pg_temp.try(format(colour, '#000000')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(4, 'another builder sees nothing', '0|0|0', pg_temp.val(seen_all));
  perform pg_temp.rec(4, 'cannot edit theirs', 'Project not found%', pg_temp.try(format(edit, 'x', project, seen)));
  perform pg_temp.rec(4, 'cannot remove theirs', 'Project not found%', pg_temp.try(format(del, project)));
  perform pg_temp.rec(4, 'no logo of their own to remove', 'There is no logo%', pg_temp.try('select public.delete_company_logo()'));
  perform pg_temp.as_anon();
  perform pg_temp.rec(4, 'nor can a visitor', 'permission denied%', pg_temp.try(format(del, project)));

  -- 5. Removing
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(5, 'remove the project', 'OK', pg_temp.try(format(del, project)));
  perform pg_temp.rec(5, 'remove the logo', 'OK', pg_temp.try('select public.delete_company_logo()'));
  perform pg_temp.rec(5, 'then its file', '1', pg_temp.val(format(gone, next_path)));
  perform pg_temp.rec(5, 'all gone', '0|0|0', pg_temp.val(seen_all));
  perform pg_temp.as_admin();
end $$;

select n, test, expected, actual, pass from res order by n;
select count(*) filter (where pass is not true) as failures, count(*) as total from res;
rollback;
