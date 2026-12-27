-- DEV TEST (not a migration): contacts, publishing, editing, closing, extending, cancelling.
--
--   podman exec -i supabase_db_tenderflow psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -P pager=off -A -F ' | ' < supabase/dev-tests/tender_lifecycle.sql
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
  hana uuid := '7c7c0000-0000-4000-8000-000000000001';  -- admin, builder A
  mo   uuid := '7c7c0000-0000-4000-8000-000000000002';  -- member, builder A
  ben  uuid := '7c7c0000-0000-4000-8000-000000000003';  -- admin, builder B
  sam  uuid := '7c7c0000-0000-4000-8000-000000000004';  -- subcontractor
  tok text; t uuid; pkg uuid; c uuid;
  d0 timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  make text := 'select public.create_tender(%L, %L, 5000000, p_name => ''Publish Hall'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')';
  pack text := 'select public.save_package(%L, null, %L, ''CONCRETE'', ''scope'', %L)';
  -- A contact save and a publish that send the versions as they are now.
  person text := 'select public.set_tender_contact(%1$L, (select updated_at from public.tenders where id = %1$L), %2$L, %3$L, %4$L)';
  publish text := 'select public.publish_tender(%1$L, (select updated_at from public.tenders where id = %1$L), (select p.updated_at from public.projects p join public.tenders t on t.project_id = p.id where t.id = %1$L), array(select updated_at from public.trade_packages where tender_id = %1$L))';
  old_pub text := 'select public.publish_tender(%L, %L, %L, %L::timestamptz[])';
  seen_t timestamptz; seen_p timestamptz; seen_k timestamptz[];
  status text := 'select status::text from public.tenders where id = %L';
  contacts text := 'select count(*) from public.contacts where email = ''pat@test.local''';
  reword text := 'select public.edit_published_package(%L, %L, %L, %L, %L)';
  marked text := 'select case when content_updated_at is null then ''none'' else ''marked'' end from public.trade_packages where id = %L';
  money text := 'select public.set_tender_budget(%1$L, %2$s, (select updated_at from public.tenders where id = %1$L))';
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

  -- 1. Publishing needs a contact and a package
  perform pg_temp.as_user(mo);
  t := pg_temp.val(format(make, d0, d0 + interval '30 days'))::uuid;
  perform pg_temp.rec(1, 'member cannot publish', 'Only an admin%', pg_temp.try(format(publish, t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'no contact', 'Choose a contact%', pg_temp.try(format(publish, t)));
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(1, 'bad email is refused', '%violates check constraint%', pg_temp.try(format(person, t, null, 'Pat', 'nope')));
  perform pg_temp.rec(1, 'member adds a contact', 'OK', pg_temp.try(format(person, t, null, 'Pat', 'pat@test.local')));
  select contact_id into c from public.tenders where id = t;
  perform pg_temp.rec(1, 'choose an existing contact', 'OK', pg_temp.try(format(person, t, c, null, null)));
  perform pg_temp.rec(1, 'stale contact save', 'Someone in your company%', pg_temp.try(format('select public.set_tender_contact(%L, %L, %L)', t, now() - interval '1 day', c)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(1, 'no package', 'Add at least one%', pg_temp.try(format(publish, t)));

  -- 2. Private while a draft
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(2, 'subcontractor cannot see the draft contact', '0', pg_temp.val(contacts));
  perform pg_temp.rec(2, 'subcontractor cannot publish', 'Only a head contractor%', pg_temp.try(format(old_pub, t, now(), now(), '{}')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(2, 'another builder cannot see the contact', '0', pg_temp.val(contacts));
  perform pg_temp.rec(2, 'another builder cannot publish', 'Tender not found%', pg_temp.try(format(old_pub, t, now(), now(), '{}')));
  perform pg_temp.rec(2, 'another builder cannot set the contact', 'Tender not found%', pg_temp.try(format('select public.set_tender_contact(%L, %L, %L)', t, now(), c)));
  declare other uuid;
  begin
    other := pg_temp.val(format(make, d0, d0 + interval '30 days'))::uuid;
    perform pg_temp.rec(2, 'cannot use another company''s contact', 'Contact not found%', pg_temp.try(format(person, other, c, null, null)));
  end;

  -- 3. A stale page cannot publish (versions taken before a colleague's change)
  perform pg_temp.as_user(mo);
  perform pg_temp.try(format(pack, t, 'Slab', d0 + interval '10 days'));
  perform pg_temp.as_admin();
  select updated_at into seen_t from public.tenders where id = t;
  select p.updated_at into seen_p from public.projects p join public.tenders x on x.project_id = p.id where x.id = t;
  seen_k := array(select updated_at from public.trade_packages where tender_id = t);
  -- now() is fixed inside a transaction, so give the "colleague's" package its own time.
  insert into public.trade_packages (tender_id, name, trade, description, quote_due_at, updated_at)
  values (t, 'Added later', 'CONCRETE', '', now() + interval '5 days', now() + interval '1 second');
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(3, 'a package was added since', 'Someone in your company%', pg_temp.try(format(old_pub, t, seen_t, seen_p, seen_k)));
  perform pg_temp.rec(3, 'still a draft', 'DRAFT', pg_temp.val(format(status, t)));

  -- 4. Publish
  perform pg_temp.rec(4, 'admin publishes', 'OK', pg_temp.try(format(publish, t)));
  perform pg_temp.rec(4, 'it is open', 'OPEN', pg_temp.val(format(status, t)));
  perform pg_temp.rec(4, 'cannot publish twice', 'Only a draft%', pg_temp.try(format(publish, t)));
  perform pg_temp.rec(4, 'cannot delete it any more', 'Only a draft%', pg_temp.try(format('select public.delete_draft_tender(%L)', t)));
  perform pg_temp.rec(4, 'cannot change it as a draft', 'Only a draft%', pg_temp.try(format('select public.delete_package(%L, %L)', t, pkg)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(4, 'subcontractor sees tender, packages and contact', 'OPEN|2|1', pg_temp.val(format('select (select status from public.tenders where id = %1$L) || ''|'' || (select count(*) from public.trade_packages where tender_id = %1$L) || ''|'' || (select count(*) from public.contacts where email = ''pat@test.local'')', t)));
  perform pg_temp.rec(4, 'but not the budget', '0', pg_temp.val(format('select count(*) from public.tender_private_details where tender_id = %L', t)));
  select id into pkg from public.trade_packages where tender_id = t limit 1;
  perform pg_temp.rec(4, 'and can show interest', 'OK', pg_temp.try(format('insert into public.package_trackings (organisation_id, trade_package_id, status) values ((select organisation_id from public.users where id = %L), %L, ''INTERESTED'')', sam, pkg)));
  -- 5. While open: wording, additions, contact and budget only
  perform pg_temp.as_user(mo);
  select id into pkg from public.trade_packages where tender_id = t and name = 'Slab';
  select updated_at into seen_t from public.trade_packages where id = pkg;
  perform pg_temp.rec(5, 'saving unchanged wording', 'OK', pg_temp.try(format(reword, t, pkg, 'Slab', 'scope', seen_t)));
  perform pg_temp.rec(5, 'is not marked updated', 'none', pg_temp.val(format(marked, pkg)));
  perform pg_temp.rec(5, 'member changes the scope', 'OK', pg_temp.try(format(reword, t, pkg, 'Slab', 'New scope', seen_t)));
  perform pg_temp.rec(5, 'is marked updated', 'marked', pg_temp.val(format(marked, pkg)));
  perform pg_temp.rec(5, 'stale wording save', 'Someone in your company%', pg_temp.try(format(reword, t, pkg, 'Old', 'x', seen_t - interval '1 second')));
  perform pg_temp.rec(5, 'trade and due time cannot change', 'This tender is published%', pg_temp.try(format('select public.save_package(%L, %L, ''Slab'', ''ROOFING'', null, %L)', t, pkg, d0 + interval '20 days')));
  perform pg_temp.rec(5, 'dates cannot be edited', 'Only a draft%', pg_temp.try(format('select public.update_draft_tender(%L, %L, %L, 1, now())', t, d0, d0 + interval '30 days')));
  perform pg_temp.rec(5, 'a package can be added', 'OK', pg_temp.try(format(pack, t, 'Extra', d0 + interval '10 days')));
  perform pg_temp.rec(5, 'but not already overdue', 'The quote due time must be in the future%', pg_temp.try(format(pack, t, 'Overdue', d0 + interval '1 minute')));
  perform pg_temp.rec(5, 'contact can change', 'OK', pg_temp.try(format(person, t, null, 'Kim', 'kim@test.local')));
  perform pg_temp.rec(5, 'budget can change', 'OK', pg_temp.try(format(money, t, 7000000)));
  perform pg_temp.rec(5, 'budget saved', '7000000', pg_temp.val(format('select estimated_budget from public.tender_private_details where tender_id = %L', t)));
  perform pg_temp.rec(5, 'stale budget save', 'Someone in your company%', pg_temp.try(format('select public.set_tender_budget(%L, 1, %L)', t, now() - interval '1 day')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(5, 'another builder cannot reword', 'Tender not found%', pg_temp.try(format(reword, t, pkg, 'x', 'x', now())));
  perform pg_temp.rec(5, 'another builder cannot set the budget', 'Tender not found%', pg_temp.try(format('select public.set_tender_budget(%L, 1, now())', t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(5, 'subcontractor cannot reword', 'Only a head contractor%', pg_temp.try(format(reword, t, pkg, 'x', 'x', now())));

  -- 6. A package past its due time keeps its wording
  perform pg_temp.as_admin();
  update public.tenders set opens_at = now() - interval '3 hours' where id = t;
  update public.trade_packages set quote_due_at = now() - interval '2 hours' where id = pkg;
  select updated_at into seen_t from public.trade_packages where id = pkg;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(6, 'past due package is locked', 'Quotes for this package have closed%', pg_temp.try(format(reword, t, pkg, 'Late', 'x', seen_t)));

  -- 7. Nothing changes once the tender has closed
  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = now() - interval '2 hours' where tender_id = t;
  update public.tenders set closes_at = now() - interval '1 hour' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(7, 'no new packages', 'This tender is closed%', pg_temp.try(format(pack, t, 'After', d0 + interval '10 days')));
  perform pg_temp.rec(7, 'no rewording', 'This tender is closed%', pg_temp.try(format(reword, t, pkg, 'x', 'x', seen_t)));
  perform pg_temp.rec(7, 'no contact change', 'This tender is closed%', pg_temp.try(format(person, t, c, null, null)));
  perform pg_temp.rec(7, 'no budget change', 'This tender is closed%', pg_temp.try(format(money, t, 1)));
  perform pg_temp.as_admin();
end $$;

do $$
declare
  hana uuid := '7c7c0000-0000-4000-8000-000000000001';  -- the same people as above
  mo   uuid := '7c7c0000-0000-4000-8000-000000000002';
  ben  uuid := '7c7c0000-0000-4000-8000-000000000003';
  sam  uuid := '7c7c0000-0000-4000-8000-000000000004';
  t uuid; a uuid; b uuid; q uuid;
  opens timestamp := date_trunc('minute', (now() - interval '1 hour') at time zone 'Australia/Melbourne');
  closes timestamp; due timestamp; later timestamp;
  v text := '(select updated_at from public.tenders where id = %1$L)';
  close text; cancel text; extend text;
  state text := 'select status::text from public.tenders where id = %L';
  submit text := 'select public.save_quote(%L, 100, '''', true, null)';
  interest text := 'insert into public.package_trackings (organisation_id, trade_package_id, status) values ((select organisation_id from public.users where id = %L), %L, ''INTERESTED'')';
  tracked text := 'select status::text from public.package_trackings where trade_package_id = %L';
begin
  closes := opens + interval '30 days';
  due := opens + interval '10 days';
  later := opens + interval '40 days';
  close := 'select public.close_tender(%1$L, ' || v || ')';
  cancel := 'select public.cancel_tender(%1$L, ' || v || ')';
  extend := 'select public.extend_tender(%1$L, %2$L, %3$L, ' || v || ', array(select updated_at from public.trade_packages where tender_id = %1$L))';

  perform pg_temp.as_user(hana);
  t := pg_temp.val(format('select public.create_tender(%L, %L, 1, p_name => ''Life Depot'', p_suburb => ''Carlton'', p_state => ''VIC'', p_category => ''CIVIL'')', opens, closes))::uuid;
  perform pg_temp.try(format('select public.save_package(%L, null, ''A'', ''CONCRETE'', '''', %L)', t, due));
  perform pg_temp.try(format('select public.save_package(%L, null, ''B'', ''ROOFING'', '''', %L)', t, due));
  select id into a from public.trade_packages where tender_id = t and name = 'A';
  select id into b from public.trade_packages where tender_id = t and name = 'B';
  perform pg_temp.rec(8, 'a draft cannot be closed', 'Only an open tender%', pg_temp.try(format(close, t)));
  perform pg_temp.rec(8, 'a draft cannot be cancelled', 'Only a published tender%', pg_temp.try(format(cancel, t)));
  perform pg_temp.rec(8, 'a draft cannot be extended', 'Only a published tender%', pg_temp.try(format(extend, t, later, '{}')));
  perform pg_temp.try(format('select public.set_tender_contact(%L, (select updated_at from public.tenders where id = %L), null, ''Pat'', ''p@test.local'')', t, t));
  perform pg_temp.try(format('select public.publish_tender(%1$L, (select updated_at from public.tenders where id = %1$L), (select p.updated_at from public.projects p join public.tenders x on x.project_id = p.id where x.id = %1$L), array(select updated_at from public.trade_packages where tender_id = %1$L))', t));

  -- A subcontractor is part way: a submitted quote on A, interest only in B
  perform pg_temp.as_user(sam);
  perform pg_temp.try(format(interest, sam, a));
  update public.package_trackings set status = 'QUOTING' where trade_package_id = a;
  perform pg_temp.rec(8, 'quote submitted while open', 'OK', pg_temp.try(format(submit, a)));
  select id into q from public.quotes where trade_package_id = a and status = 'SUBMITTED';

  -- 9. Only an admin of the company
  perform pg_temp.as_user(mo);
  perform pg_temp.rec(9, 'member cannot close', 'Only an admin%', pg_temp.try(format(close, t)));
  perform pg_temp.rec(9, 'member cannot cancel', 'Only an admin%', pg_temp.try(format(cancel, t)));
  perform pg_temp.rec(9, 'member cannot extend', 'Only an admin%', pg_temp.try(format(extend, t, later, '{}')));
  perform pg_temp.as_user(ben);
  perform pg_temp.rec(9, 'another builder cannot close', 'Tender not found%', pg_temp.try(format('select public.close_tender(%L, now())', t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(9, 'subcontractor cannot cancel', 'Only a head contractor%', pg_temp.try(format('select public.cancel_tender(%L, now())', t)));
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(9, 'stale close', 'Someone in your company%', pg_temp.try(format('select public.close_tender(%L, %L)', t, now() - interval '1 day')));
  perform pg_temp.rec(9, 'open: nothing moved', 'Move at least one%', pg_temp.try(format(extend, t, closes, '{}')));

  -- 10. Closed early: every response is refused, nothing is deleted
  perform pg_temp.rec(10, 'admin closes', 'OK', pg_temp.try(format(close, t)));
  perform pg_temp.rec(10, 'status', 'CLOSED', pg_temp.val(format(state, t)));
  perform pg_temp.rec(10, 'no editing', 'This tender is closed%', pg_temp.try(format('select public.save_package(%L, null, ''C'', ''ROOFING'', '''', %L)', t, due)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(10, 'no new interest', '%row-level security%', pg_temp.try(format(interest, sam, b)));
  perform pg_temp.rec(10, 'quote refused', 'false', pg_temp.val(format('select (%L = ''OK'')', pg_temp.try(format(submit, a)))));
  perform pg_temp.rec(10, 'no withdrawing', 'false', pg_temp.val(format('select (%L = ''OK'')', pg_temp.try(format('select public.withdraw_quote(%L)', q)))));
  perform pg_temp.rec(10, 'no draft', '%row-level security%', pg_temp.try(format('insert into public.quotes (organisation_id, trade_package_id, amount) values ((select organisation_id from public.users where id = %L), %L, 5)', sam, a)));
  update public.package_trackings set status = 'INTERESTED' where trade_package_id = a;
  perform pg_temp.rec(10, 'tracking unchanged', 'QUOTED', pg_temp.val(format(tracked, a)));
  perform pg_temp.rec(10, 'quote still there', 'SUBMITTED', pg_temp.val(format('select status::text from public.quotes where id = %L', q)));

  -- 11. Extending reopens
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(11, 'reopen with the same dates', 'OK', pg_temp.try(format(extend, t, closes, '{}')));
  perform pg_temp.rec(11, 'open again, not marked extended', 'OPEN|no', pg_temp.val(format('select status || ''|'' || case when extended_at is null then ''no'' else ''yes'' end from public.tenders where id = %L', t)));
  perform pg_temp.rec(11, 'closing cannot move earlier', 'The closing time can only%', pg_temp.try(format(extend, t, closes - interval '1 day', '{}')));
  perform pg_temp.rec(11, 'due cannot move earlier', 'A quote due time can only%', pg_temp.try(format(extend, t, later, json_build_object(a, due - interval '1 day'))));
  perform pg_temp.rec(11, 'due cannot pass closing', 'A package cannot be due%', pg_temp.try(format(extend, t, closes, json_build_object(a, later))));
  perform pg_temp.rec(11, 'refused extend changed nothing', closes::text, pg_temp.val(format('select (closes_at at time zone ''Australia/Melbourne'')::text from public.tenders where id = %L', t)));
  -- B's due time passes, then only A and the closing time are extended
  perform pg_temp.as_admin();
  update public.tenders set opens_at = now() - interval '3 hours' where id = t;
  update public.trade_packages set quote_due_at = date_trunc('minute', now()) - interval '1 hour' where id = b;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(11, 'extend A and closing', 'OK', pg_temp.try(format(extend, t, later, json_build_object(a, due + interval '5 days'))));
  perform pg_temp.rec(11, 'marked extended', 'yes', pg_temp.val(format('select case when extended_at is null then ''no'' else ''yes'' end from public.tenders where id = %L', t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(11, 'B stays closed', '%row-level security%', pg_temp.try(format(interest, sam, b)));
  perform pg_temp.rec(11, 'A takes responses again', 'OK', pg_temp.try(format('select public.withdraw_quote(%L)', q)));

  -- 12. A closing time that simply passed can be extended too
  perform pg_temp.as_admin();
  update public.trade_packages set quote_due_at = date_trunc('minute', now()) - interval '1 hour' where tender_id = t;
  update public.tenders set closes_at = date_trunc('minute', now()) - interval '30 minutes' where id = t;
  perform pg_temp.as_user(hana);
  perform pg_temp.rec(12, 'cannot close what has closed', 'Only an open tender%', pg_temp.try(format(close, t)));
  perform pg_temp.rec(12, 'extend into the past', 'The closing time must be in the future%', pg_temp.try(format(extend, t, date_trunc('minute', (now() - interval '5 minutes') at time zone 'Australia/Melbourne'), '{}')));
  perform pg_temp.rec(12, 'extend after it passed', 'OK', pg_temp.try(format(extend, t, later, '{}')));

  -- 13. Cancel is final
  perform pg_temp.rec(13, 'admin cancels', 'OK', pg_temp.try(format(cancel, t)));
  perform pg_temp.rec(13, 'status', 'CANCELLED', pg_temp.val(format(state, t)));
  perform pg_temp.rec(13, 'cannot extend', 'Only a published tender%', pg_temp.try(format(extend, t, later, '{}')));
  perform pg_temp.rec(13, 'cannot cancel again', 'Only a published tender%', pg_temp.try(format(cancel, t)));
  perform pg_temp.as_user(sam);
  perform pg_temp.rec(13, 'no responses', '%row-level security%', pg_temp.try(format(interest, sam, b)));
  perform pg_temp.rec(13, 'subcontractor still sees it', 'CANCELLED', pg_temp.val(format(state, t)));
  perform pg_temp.as_admin();
end $$;

select n, test, pass, case when pass then '' else 'expected: ' || expected || '  got: ' || actual end as problem from res order by n, ctid;

rollback;
