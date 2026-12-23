-- Tracking can only change while the package still takes responses.
--
-- Until now only the app checked the closing times. Supabase's API can be called directly
-- by any signed-in user, so the rule has to live in the database too. Quotes already work
-- this way; this adds the same check (package_accepts_responses) to package_trackings.
--
-- Not affected: submit_quote / withdraw_quote (they check this themselves and bypass these
-- policies) and seed scripts run as the database owner.

drop policy "organisation tracks packages for itself" on public.package_trackings;
create policy "organisation tracks packages for itself"
  on public.package_trackings for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)   -- also means the package exists
    and status <> 'QUOTED'
  );

drop policy "organisation updates its own tracking" on public.package_trackings;
create policy "organisation updates its own tracking"
  on public.package_trackings for update to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
    and status <> 'QUOTED'
  )
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
    and status <> 'QUOTED'
  );

drop policy "organisation removes its own tracking" on public.package_trackings;
create policy "organisation removes its own tracking"
  on public.package_trackings for delete to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
  );
