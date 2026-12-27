-- Rules that until now only the app followed. Anyone signed in can call Supabase's API
-- directly, so a rule is only real if the database enforces it.

-- ---------------------------------------------------------------------------
-- 1. A tender takes no responses before it opens
--    (same rule as isTenderOpen in lib/tenders.ts)
-- ---------------------------------------------------------------------------
create or replace function public.package_accepts_responses(p_trade_package_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.trade_packages p
    join public.tenders t on t.id = p.tender_id
    where p.id = p_trade_package_id
      and t.status = 'OPEN'
      and t.opens_at <= now()
      and t.closes_at > now()
      and p.quote_due_at > now()
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Where a tracking row may start: Interested, or Not quoting if invited
-- ---------------------------------------------------------------------------
drop policy "organisation tracks packages for itself" on public.package_trackings;
create policy "organisation tracks packages for itself"
  on public.package_trackings for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
    and (
      status = 'INTERESTED'
      or (
        status = 'NOT_QUOTING'
        and exists (
          select 1 from public.package_invitations i
          where i.organisation_id = package_trackings.organisation_id
            and i.trade_package_id = package_trackings.trade_package_id
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. How it may move. A policy cannot compare the old row with the new one,
--    so this needs a trigger (code the database runs before saving the change).
-- ---------------------------------------------------------------------------
create function public.check_tracking_status_move()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> old.status and (old.status::text || ' > ' || new.status::text) not in (
    'INTERESTED > QUOTING',
    'INTERESTED > NOT_QUOTING',
    'QUOTING > INTERESTED',
    'NOT_QUOTING > INTERESTED',
    'QUOTING > QUOTED',   -- submit_quote only (the update policy blocks the API)
    'QUOTED > QUOTING'    -- withdraw_quote only
  ) then
    raise exception 'A package cannot move from % to %', old.status, new.status;
  end if;
  return new;
end;
$$;

create trigger trackings_check_status_move
  before update of status on public.package_trackings
  for each row execute function public.check_tracking_status_move();

-- Only a row that has not got as far as quoting may be removed.
drop policy "organisation removes its own tracking" on public.package_trackings;
create policy "organisation removes its own tracking"
  on public.package_trackings for delete to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
    and status in ('INTERESTED', 'NOT_QUOTING')
  );

-- ---------------------------------------------------------------------------
-- 4. Drafts: only while Quoting or Quoted, and no changes once closed
-- ---------------------------------------------------------------------------
drop policy "organisation creates drafts for itself" on public.quotes;
create policy "organisation creates drafts for itself"
  on public.quotes for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
    and exists (
      select 1 from public.package_trackings t
      where t.organisation_id = quotes.organisation_id
        and t.trade_package_id = quotes.trade_package_id
        and t.status in ('QUOTING', 'QUOTED')
    )
  );

drop policy "organisation edits its own drafts" on public.quotes;
create policy "organisation edits its own drafts"
  on public.quotes for update to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and status = 'DRAFT'
    and public.package_accepts_responses(trade_package_id)
    and exists (
      select 1 from public.package_trackings t
      where t.organisation_id = quotes.organisation_id
        and t.trade_package_id = quotes.trade_package_id
        and t.status in ('QUOTING', 'QUOTED')
    )
  )
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
  );

drop policy "organisation discards its own drafts" on public.quotes;
create policy "organisation discards its own drafts"
  on public.quotes for delete to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and status = 'DRAFT'
    and public.package_accepts_responses(trade_package_id)
  );

-- ---------------------------------------------------------------------------
-- 5. A package is never due after its tender closes. A CHECK cannot look at
--    another table, so one trigger on each side.
--    (Only new changes are checked; existing rows are left as they are.)
-- ---------------------------------------------------------------------------
create function public.check_package_due_before_close()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.tenders t
    where t.id = new.tender_id and new.quote_due_at > t.closes_at
  ) then
    raise exception 'A package cannot be due after its tender closes';
  end if;
  return new;
end;
$$;

create trigger trade_packages_check_due
  before insert or update of quote_due_at, tender_id on public.trade_packages
  for each row execute function public.check_package_due_before_close();

create function public.check_tender_close_after_packages()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.trade_packages p
    where p.tender_id = new.id and p.quote_due_at > new.closes_at
  ) then
    raise exception 'A tender cannot close before one of its packages is due';
  end if;
  return new;
end;
$$;

create trigger tenders_check_close
  before update of closes_at on public.tenders
  for each row execute function public.check_tender_close_after_packages();
