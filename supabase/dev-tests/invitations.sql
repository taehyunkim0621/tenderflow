-- DEV TEST (not a migration): invite links and removing members.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/invitations.sql
--
-- Any `f` row is a failure. Everything runs in one transaction that ROLLS BACK.
-- Needs the seeded catalogue (package 1, open).

begin;

-- The seed catalogue has fixed dates that eventually pass. Give the tenders used here future
-- dates, so this test gives the same answer on any day. (Undone by the rollback.)
update public.tenders
set status = 'OPEN', opens_at = now() - interval '1 day',
    closes_at = greatest(closes_at, now() + interval '30 days')
where id in ('30000000-0000-4000-8000-000000000001');
update public.trade_packages
set quote_due_at = now() + interval '20 days'
where tender_id in ('30000000-0000-4000-8000-000000000001');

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
  alice uuid := 'a11ce000-0000-4000-8000-000000000001';
  bob   uuid := 'b0b00000-0000-4000-8000-000000000002';
  carol uuid := 'ca201000-0000-4000-8000-000000000003';  -- admin of another company
  x     uuid := 'eeeeeeee-0000-4000-8000-000000000004';
  p1 uuid := '40000000-0000-4000-8000-000000000001';
  org_a uuid; tok text; old text; inv uuid; orgs int;
  make text := 'select public.create_organisation_invitation(%L)';
  seen text := 'select count(*)::text from public.package_trackings';
  accept text := 'select public.accept_organisation_invitation(%L)';
  own text := 'select public.create_own_organisation(%L)';
begin
  perform pg_temp.signup(alice, 'alice@test.local', '{"company_name":"Alice Co"}');
  perform pg_temp.signup(carol, 'carol@test.local', '{"company_name":"Carol Co"}');
  select organisation_id into org_a from public.users where id = alice;
  insert into public.package_trackings (organisation_id, trade_package_id, status) values (org_a, p1, 'INTERESTED');

  -- 1. Creating an invite
  perform pg_temp.as_user(alice);
  old := pg_temp.val(format(make, 'bob@test.local'));
  tok := pg_temp.val(format(make, 'BOB@test.local '));
  perform pg_temp.rec(1, 'admin gets a 64 character token', '64', length(tok)::text);
  perform pg_temp.rec(1, 'only one invite is pending per email', '1', pg_temp.val('select count(*)::text from public.organisation_invitations where revoked_at is null'));
  perform pg_temp.rec(1, 'token hash cannot be read', 'ERR: permission denied%', pg_temp.val('select token_hash::text from public.organisation_invitations limit 1'));
  perform pg_temp.rec(1, 'cannot insert an invite directly', 'permission denied%', pg_temp.try(format('insert into public.organisation_invitations (organisation_id, email, token_hash) values (%L, ''z@test.local'', ''\x00'')', org_a)));
  perform pg_temp.rec(1, 'cannot invite someone already in the company', 'That person is already%', pg_temp.try(format(make, 'alice@test.local')));
  select id into inv from public.organisation_invitations where revoked_at is null;
  perform pg_temp.as_user(carol);
  perform pg_temp.rec(1, 'another company cannot see it', '0', pg_temp.val('select count(*)::text from public.organisation_invitations'));
  perform pg_temp.rec(1, 'another company cannot revoke it', 'That invite is no longer pending.', pg_temp.try(format('select public.revoke_organisation_invitation(%L)', inv)));

  -- 2. Looking it up and using it
  perform pg_temp.as_anon();
  perform pg_temp.rec(2, 'visitor with the link sees the company', 'Alice Co', pg_temp.val(format('select organisation_name from public.get_organisation_invitation(%L)', tok)));
  perform pg_temp.rec(2, 'a replaced link shows nothing', '0', pg_temp.val(format('select count(*)::text from public.get_organisation_invitation(%L)', old)));
  perform pg_temp.rec(2, 'visitor cannot create invites', 'permission denied%', pg_temp.try(format(make, 'z@test.local')));
  perform pg_temp.rec(2, 'visitor cannot list members', 'permission denied%', pg_temp.try('select * from public.list_team_members()'));
  perform pg_temp.as_admin();
  select count(*) into orgs from public.organisations;
  perform pg_temp.rec(2, 'wrong email is refused', 'This invite link is not valid.', pg_temp.signup(x, 'mallory@test.local', jsonb_build_object('invite_token', tok)));
  perform pg_temp.rec(2, 'made-up token is refused, even with a company name', 'This invite link is not valid.', pg_temp.signup(x, 'bob@test.local', '{"invite_token":"nope","company_name":"X"}'));
  perform pg_temp.rec(2, 'replaced token is refused', 'This invite link is not valid.', pg_temp.signup(x, 'bob@test.local', jsonb_build_object('invite_token', old)));
  perform pg_temp.rec(2, 'invited person signs up', 'OK', pg_temp.signup(bob, 'bob@test.local', jsonb_build_object('invite_token', tok, 'company_name', 'Ignored', 'role', 'ADMIN')));
  perform pg_temp.rec(2, 'joined the company as MEMBER', org_a::text || '|MEMBER', (select organisation_id::text || '|' || role::text from public.users where id = bob));
  perform pg_temp.rec(2, 'no new company was created', orgs::text, (select count(*)::text from public.organisations));
  perform pg_temp.rec(2, 'the link cannot be used again', 'This invite link is not valid.', pg_temp.signup(x, 'bob2@test.local', jsonb_build_object('invite_token', tok)));

  -- 3. Expired and revoked links
  perform pg_temp.as_user(alice);
  tok := pg_temp.val(format(make, 'dan@test.local'));
  perform pg_temp.as_admin();
  update public.organisation_invitations set expires_at = now() - interval '1 minute' where email = 'dan@test.local';
  perform pg_temp.rec(3, 'expired link is refused', 'This invite link is not valid.', pg_temp.signup(x, 'dan@test.local', jsonb_build_object('invite_token', tok)));
  perform pg_temp.as_user(alice);
  tok := pg_temp.val(format(make, 'erin@test.local'));
  select id into inv from public.organisation_invitations where email = 'erin@test.local';
  perform pg_temp.rec(3, 'admin revokes', 'OK', pg_temp.try(format('select public.revoke_organisation_invitation(%L)', inv)));
  perform pg_temp.as_admin();
  perform pg_temp.rec(3, 'revoked link is refused', 'This invite link is not valid.', pg_temp.signup(x, 'erin@test.local', jsonb_build_object('invite_token', tok)));

  -- 4. What a member can do
  perform pg_temp.as_user(bob);
  perform pg_temp.rec(4, 'member sees the company''s tracking', '1', pg_temp.val(seen));
  perform pg_temp.rec(4, 'member sees the team', '2', pg_temp.val('select count(*)::text from public.list_team_members()'));
  perform pg_temp.rec(4, 'member cannot invite', 'Only an admin%', pg_temp.try(format(make, 'z@test.local')));
  perform pg_temp.rec(4, 'member sees no invites', '0', pg_temp.val('select count(*)::text from public.organisation_invitations'));
  perform pg_temp.rec(4, 'member cannot remove the admin', 'Only an admin%', pg_temp.try(format('select public.remove_team_member(%L)', alice)));

  -- 5. Removing
  perform pg_temp.as_user(carol);
  perform pg_temp.rec(5, 'another company cannot remove Bob', 'Only a member of your company%', pg_temp.try(format('select public.remove_team_member(%L)', bob)));
  perform pg_temp.rec(5, 'another company sees only itself', '1', pg_temp.val('select count(*)::text from public.list_team_members()'));
  perform pg_temp.as_user(alice);
  perform pg_temp.rec(5, 'admin cannot remove themselves', 'Only a member of your company%', pg_temp.try(format('select public.remove_team_member(%L)', alice)));
  perform pg_temp.rec(5, 'admin removes Bob', 'OK', pg_temp.try(format('select public.remove_team_member(%L)', bob)));
  perform pg_temp.as_user(bob);
  perform pg_temp.rec(5, 'removed member sees no tracking', '0', pg_temp.val(seen));
  perform pg_temp.rec(5, 'removed member sees no team', '0', pg_temp.val('select count(*)::text from public.list_team_members()'));
  perform pg_temp.rec(5, 'removed member cannot add tracking', 'organisation_id must be a SUBCONTRACTOR%', pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values (%L, %L, ''INTERESTED'')', org_a, '40000000-0000-4000-8000-000000000002')));

  -- 6. Coming back: a login with no company accepts a new invite
  perform pg_temp.as_user(alice);
  tok := pg_temp.val(format(make, 'bob@test.local'));
  old := pg_temp.val(format(make, 'mallory@test.local'));
  perform pg_temp.as_anon();
  perform pg_temp.rec(6, 'visitor cannot accept', 'permission denied%', pg_temp.try(format(accept, tok)));
  perform pg_temp.as_user(carol);
  perform pg_temp.rec(6, 'someone with a company cannot be moved', 'You already belong to a company.', pg_temp.try(format(accept, tok)));
  perform pg_temp.as_user(bob);
  perform pg_temp.rec(6, 'another person''s invite is refused', 'This invite link is not valid.', pg_temp.try(format(accept, old)));
  perform pg_temp.rec(6, 'removed member accepts a new invite', 'OK', pg_temp.try(format(accept, tok)));
  perform pg_temp.rec(6, 'sees the company''s tracking again', '1', pg_temp.val(seen));
  perform pg_temp.as_admin();
  perform pg_temp.rec(6, 'is a MEMBER', org_a::text || '|MEMBER', (select organisation_id::text || '|' || role::text from public.users where id = bob));
  delete from public.users where id = bob;
  perform pg_temp.as_user(bob);
  perform pg_temp.rec(6, 'a used link cannot be accepted again', 'This invite link is not valid.', pg_temp.try(format(accept, tok)));

  -- 7. Starting a new company instead (Bob has no company again here)
  perform pg_temp.as_anon();
  perform pg_temp.rec(7, 'visitor cannot create a company', 'permission denied%', pg_temp.try(format(own, 'X')));
  perform pg_temp.as_user(carol);
  perform pg_temp.rec(7, 'someone with a company cannot create another', 'You already belong to a company.', pg_temp.try(format(own, 'Second Co')));
  perform pg_temp.as_user(bob);
  perform pg_temp.rec(7, 'a blank name is refused', 'Enter a company name%', pg_temp.try(format(own, '   ')));
  perform pg_temp.rec(7, 'removed member creates a company', 'OK', pg_temp.try(format(own, ' Bob Co ')));
  perform pg_temp.rec(7, 'sees none of the old company''s tracking', '0', pg_temp.val(seen));
  perform pg_temp.rec(7, 'only once', 'You already belong to a company.', pg_temp.try(format(own, 'Again')));
  perform pg_temp.as_admin();
  perform pg_temp.rec(7, 'is the ADMIN of a SUBCONTRACTOR company', 'Bob Co|SUBCONTRACTOR|ADMIN', (select o.name || '|' || o.type::text || '|' || u.role::text from public.users u join public.organisations o on o.id = u.organisation_id where u.id = bob));
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
