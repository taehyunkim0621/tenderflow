-- DEVELOPMENT SEED (not a migration): personal activity for the development account's organisation.
--
-- Run by hand, only against a development database:
--   npx supabase db query --remote -f supabase/dev-seed/personal_activity.sql
--
-- What it does: finds the organisation of the dev login (by e-mail), then gives THAT
-- organisation the activity from the old mock data (the "Bright Spark" rows), so every
-- state shows up in the app: Saved, Invited, Interested, Quoting, Quoted, Not quoting,
-- and a Closed one (interested in a cancelled tender).
--
-- Safe to run twice: existing rows are left alone (ON CONFLICT DO NOTHING), so it never
-- overwrites changes you made in the app. It deletes nothing. It stops with an error if
-- the account is missing or its organisation is not a SUBCONTRACTOR, and it is one
-- transaction: either every row is added or none.
--
-- It relies on the catalogue ids from migration 3 (seed_catalogue).

do $$
declare
  dev_email text := 'tf-auth-test-48bb6cf7@example.com';   -- <- the ONLY thing that picks the target
  org_id    uuid;
  org_type  public.organisation_type;
  n_watch int; n_inv int; n_track int;
begin
  select u.organisation_id, o.type into org_id, org_type
  from auth.users a
  join public.users u on u.id = a.id
  join public.organisations o on o.id = u.organisation_id
  where a.email = dev_email;

  if org_id is null then
    raise exception 'No TenderFlow user found for %', dev_email;
  end if;
  if org_type <> 'SUBCONTRACTOR' then
    raise exception 'The organisation of % is a %, expected SUBCONTRACTOR', dev_email, org_type;
  end if;

  -- Saved tenders
  insert into public.watchlist_items (organisation_id, tender_id, saved_at) values
    (org_id, '30000000-0000-4000-8000-000000000001', '2026-12-05T10:30:00+11:00') -- docklands-apex
  on conflict (organisation_id, tender_id) do nothing;
  get diagnostics n_watch = row_count;

  -- Invitations (in real life a head contractor sends these; there is no screen for it yet)
  insert into public.package_invitations (organisation_id, trade_package_id, invited_at) values
    (org_id, '40000000-0000-4000-8000-000000000007', '2026-12-18T11:00:00+11:00'), -- riverbend-harbourline-electrical
    (org_id, '40000000-0000-4000-8000-000000000005', '2026-11-26T09:45:00+11:00') -- docklands-birch-electrical
  on conflict (organisation_id, trade_package_id) do nothing;
  get diagnostics n_inv = row_count;

  -- Where the organisation is up to on each package
  insert into public.package_trackings (organisation_id, trade_package_id, status, not_quoting_reason, updated_at) values
    (org_id, '40000000-0000-4000-8000-000000000001', 'INTERESTED', null, '2026-12-06T09:20:00+11:00'), -- docklands-apex-electrical: INTERESTED
    (org_id, '40000000-0000-4000-8000-000000000005', 'QUOTING', null, '2026-11-28T16:05:00+11:00'), -- docklands-birch-electrical: QUOTING
    (org_id, '40000000-0000-4000-8000-000000000013', 'QUOTED', null, '2026-12-07T15:40:00+11:00'), -- northgate-apex-electrical: QUOTED
    (org_id, '40000000-0000-4000-8000-000000000010', 'NOT_QUOTING', 'TOO_BUSY', '2026-12-09T12:10:00+11:00'), -- westfield-birch-electrical: NOT_QUOTING
    (org_id, '40000000-0000-4000-8000-000000000019', 'INTERESTED', null, '2026-11-15T13:30:00+11:00') -- riverbend-apex-electrical: INTERESTED
  on conflict (organisation_id, trade_package_id) do nothing;
  get diagnostics n_track = row_count;

  raise notice 'Dev seed for organisation %: % saved tender(s), % invitation(s), % tracking row(s) added', org_id, n_watch, n_inv, n_track;
end;
$$;
