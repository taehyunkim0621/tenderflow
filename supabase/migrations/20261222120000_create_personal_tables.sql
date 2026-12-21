-- Migration 4: what each SUBCONTRACTOR ORGANISATION does with the catalogue
--
--   watchlist_items      "we saved this tender"                      (per tender)
--   package_invitations  "a head contractor invited us to this package"  (per package)
--   package_trackings    "our stage on this package": interested / quoting / quoted / not quoting
--
-- These belong to an ORGANISATION, not to one user: colleagues at the same company share
-- one pipeline. "Not reviewed" is simply the absence of a tracking row.

-- ---------------------------------------------------------------------------
-- 1. Fixed lists (same values as types/package-tracking.ts)
-- ---------------------------------------------------------------------------
create type public.package_tracking_status as enum
  ('INTERESTED', 'QUOTING', 'QUOTED', 'NOT_QUOTING');

create type public.not_quoting_reason as enum
  ('TOO_BUSY', 'OUTSIDE_SERVICE_AREA', 'NOT_OUR_TRADE',
   'INSUFFICIENT_TIME', 'PROJECT_NOT_SUITABLE', 'OTHER');

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table public.watchlist_items (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id) on delete cascade,
  tender_id        uuid not null references public.tenders (id) on delete restrict,
  saved_at         timestamptz not null default now(),
  -- An organisation can save a tender only once. Un-saving deletes the row.
  constraint watchlist_one_per_org_and_tender unique (organisation_id, tender_id)
);

create table public.package_invitations (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id) on delete cascade,
  trade_package_id uuid not null references public.trade_packages (id) on delete restrict,
  invited_at       timestamptz not null default now(),
  constraint invitations_one_per_org_and_package unique (organisation_id, trade_package_id)
);

create table public.package_trackings (
  id                 uuid primary key default gen_random_uuid(),
  organisation_id    uuid not null references public.organisations (id) on delete cascade,
  trade_package_id   uuid not null references public.trade_packages (id) on delete restrict,
  status             public.package_tracking_status not null,
  not_quoting_reason public.not_quoting_reason,
  updated_at         timestamptz not null default now(),
  constraint trackings_one_per_org_and_package unique (organisation_id, trade_package_id),
  -- A reason only makes sense when the status is NOT_QUOTING (and even then it is optional).
  constraint trackings_reason_only_when_not_quoting
    check (not_quoting_reason is null or status = 'NOT_QUOTING')
);

-- The unique constraints above already index (organisation_id, ...). These cover the other
-- direction ("who tracks this package?") and the foreign keys.
create index watchlist_items_tender_id_idx         on public.watchlist_items (tender_id);
create index package_invitations_package_id_idx    on public.package_invitations (trade_package_id);
create index package_trackings_package_id_idx      on public.package_trackings (trade_package_id);

-- Only SUBCONTRACTOR organisations may own this data (a CHECK cannot look at another table).
create function public.check_organisation_is_subcontractor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organisations
    where id = new.organisation_id and type = 'SUBCONTRACTOR'
  ) then
    raise exception 'organisation_id must be a SUBCONTRACTOR organisation';
  end if;
  return new;
end;
$$;

create trigger watchlist_check_org before insert or update of organisation_id on public.watchlist_items
  for each row execute function public.check_organisation_is_subcontractor();
create trigger invitations_check_org before insert or update of organisation_id on public.package_invitations
  for each row execute function public.check_organisation_is_subcontractor();
create trigger trackings_check_org before insert or update of organisation_id on public.package_trackings
  for each row execute function public.check_organisation_is_subcontractor();

-- updated_at is set by the database, so a browser cannot claim a different time.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trackings_set_updated_at before update on public.package_trackings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Row level security
-- ---------------------------------------------------------------------------
alter table public.watchlist_items     enable row level security;
alter table public.package_invitations enable row level security;
alter table public.package_trackings   enable row level security;

-- Lock 1 (GRANT). Start from nothing, then allow only what the app needs.
revoke all on public.watchlist_items, public.package_invitations, public.package_trackings
  from anon, authenticated;

grant select on public.watchlist_items, public.package_invitations, public.package_trackings
  to authenticated;
-- Save / un-save a tender. The columns listed are the ONLY ones the browser may set.
grant insert (organisation_id, tender_id) on public.watchlist_items to authenticated;
grant delete on public.watchlist_items to authenticated;
-- Show interest / change stage / go back to "not reviewed". After the row exists, the only
-- columns that may change are status and reason (never the organisation or the package).
grant insert (organisation_id, trade_package_id, status, not_quoting_reason)
  on public.package_trackings to authenticated;
grant update (status, not_quoting_reason) on public.package_trackings to authenticated;
grant delete on public.package_trackings to authenticated;
-- package_invitations: read-only. Invitations are sent by head contractors (a later feature).

-- Lock 2 (policies): which ROWS. "My organisation" = the organisation_id on the caller's
-- own row in public.users (a row they are allowed to read).
create policy "organisation reads its own watchlist"
  on public.watchlist_items for select to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create policy "organisation saves tenders for itself"
  on public.watchlist_items for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    -- The tender must be one the caller can see (so drafts cannot be probed by id).
    and exists (select 1 from public.tenders t where t.id = tender_id)
  );

create policy "organisation removes its own saved tenders"
  on public.watchlist_items for delete to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create policy "organisation reads its own invitations"
  on public.package_invitations for select to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create policy "organisation reads its own tracking"
  on public.package_trackings for select to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create policy "organisation tracks packages for itself"
  on public.package_trackings for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and exists (select 1 from public.trade_packages p where p.id = trade_package_id)
  );

create policy "organisation updates its own tracking"
  on public.package_trackings for update to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())))
  with check (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create policy "organisation removes its own tracking"
  on public.package_trackings for delete to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));
