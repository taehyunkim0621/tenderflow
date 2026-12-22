-- Quotes: the price submissions (and drafts) an organisation prepares for one trade package.
--
--   package_trackings  "where are we with this package?"   one row per organisation + package
--   quotes             "what did we actually send?"        many rows per organisation + package
--
-- Rule this migration protects:  tracking status QUOTED  <=>  at least one SUBMITTED quote exists.
-- Submitting and withdrawing run through two functions so the quote and the tracking row
-- always change together, in one transaction.

-- ---------------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------------
create type public.quote_status as enum ('DRAFT', 'SUBMITTED', 'WITHDRAWN');

create table public.quotes (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  trade_package_id uuid not null,
  status           public.quote_status not null default 'DRAFT',
  amount           numeric(14, 2),   -- optional; numeric (not float) keeps cents exact
  notes            text,             -- optional, internal only
  submitted_at     timestamptz,      -- empty while DRAFT
  created_at       timestamptz not null default now(),

  -- A quote only exists for a package this organisation is tracking. This points at the
  -- same two columns that package_trackings already keeps unique, and it means a tracking
  -- row that still has quotes cannot be deleted (history is kept).
  constraint quotes_need_a_tracking_row
    foreign key (organisation_id, trade_package_id)
    references public.package_trackings (organisation_id, trade_package_id)
    on delete restrict,

  constraint quotes_amount_not_negative check (amount is null or amount >= 0),
  constraint quotes_notes_length        check (notes is null or char_length(notes) <= 2000),
  -- A draft has no submitted time; a submitted or withdrawn quote does.
  constraint quotes_submitted_at_matches_status check ((status = 'DRAFT') = (submitted_at is null))
);

-- At most ONE draft per organisation and package. Any number of SUBMITTED quotes is fine,
-- which is what allows revised quotes.
create unique index quotes_one_draft_per_org_and_package
  on public.quotes (organisation_id, trade_package_id)
  where status = 'DRAFT';

-- Lists "our quotes for this package" and covers the foreign key above.
create index quotes_org_and_package_idx on public.quotes (organisation_id, trade_package_id);
create index quotes_package_idx on public.quotes (trade_package_id);

-- ---------------------------------------------------------------------------
-- 2. "Can this package still take responses?"  (same rule as canRespondToPackage in lib/tenders.ts)
-- ---------------------------------------------------------------------------
create function public.package_accepts_responses(p_trade_package_id uuid)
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
      and t.closes_at > now()
      and p.quote_due_at > now()
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Row level security for quotes
-- ---------------------------------------------------------------------------
alter table public.quotes enable row level security;

-- Lock 1 (GRANT): the browser can read quotes, create and edit DRAFTS, and discard drafts.
-- It can never set status or submitted_at: only submit_quote / withdraw_quote do that.
revoke all on public.quotes from anon, authenticated;
grant select on public.quotes to authenticated;
grant insert (organisation_id, trade_package_id, amount, notes) on public.quotes to authenticated;
grant update (amount, notes) on public.quotes to authenticated;
grant delete on public.quotes to authenticated;

-- Lock 2 (policies): which rows.
create policy "organisation reads its own quotes"
  on public.quotes for select to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create policy "organisation creates drafts for itself"
  on public.quotes for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and public.package_accepts_responses(trade_package_id)
  );

create policy "organisation edits its own drafts"
  on public.quotes for update to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and status = 'DRAFT'
    and public.package_accepts_responses(trade_package_id)
  )
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
  );

create policy "organisation discards its own drafts"
  on public.quotes for delete to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and status = 'DRAFT'
  );

-- ---------------------------------------------------------------------------
-- 4. Protect the rule "QUOTED means a submitted quote exists"
--    Until now the browser could set any status. From now on only the functions below
--    (which bypass these policies) can move a tracking row to or from QUOTED.
-- ---------------------------------------------------------------------------
drop policy "organisation tracks packages for itself" on public.package_trackings;
create policy "organisation tracks packages for itself"
  on public.package_trackings for insert to authenticated
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and exists (select 1 from public.trade_packages p where p.id = trade_package_id)
    and status <> 'QUOTED'
  );

drop policy "organisation updates its own tracking" on public.package_trackings;
create policy "organisation updates its own tracking"
  on public.package_trackings for update to authenticated
  using (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and status <> 'QUOTED'          -- cannot change a QUOTED row directly
  )
  with check (
    organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
    and status <> 'QUOTED'          -- cannot set a row to QUOTED directly
  );

-- ---------------------------------------------------------------------------
-- 5. submit_quote: DRAFT -> SUBMITTED, and the tracking row to QUOTED, in ONE transaction
-- ---------------------------------------------------------------------------
create function public.submit_quote(p_quote_id uuid)
returns void
language plpgsql
security definer          -- runs with the owner's rights, so it may set status (the browser cannot)
set search_path = ''      -- so no one can slip in a look-alike table; every name below is spelled out
as $$
declare
  v_org_id          uuid;
  v_quote           public.quotes;
  v_tracking_status public.package_tracking_status;
begin
  -- Who is calling? Their organisation, from their login. Never from an argument.
  select u.organisation_id into v_org_id
  from public.users u
  where u.id = auth.uid();
  if v_org_id is null then
    raise exception 'You are not signed in.';
  end if;

  -- Find THEIR quote and lock it, so two clicks cannot run this at the same time.
  select * into v_quote
  from public.quotes q
  where q.id = p_quote_id and q.organisation_id = v_org_id
  for update;
  if not found then
    raise exception 'Quote not found.';
  end if;

  if v_quote.status <> 'DRAFT' then
    raise exception 'Only a draft quote can be submitted.';
  end if;
  if not public.package_accepts_responses(v_quote.trade_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;

  -- Lock the tracking row too, then check it is at a stage where quoting makes sense.
  select t.status into v_tracking_status
  from public.package_trackings t
  where t.organisation_id = v_org_id and t.trade_package_id = v_quote.trade_package_id
  for update;
  if v_tracking_status is null or v_tracking_status not in ('QUOTING', 'QUOTED') then
    raise exception 'Start quoting before submitting a quote.';
  end if;

  update public.quotes
  set status = 'SUBMITTED', submitted_at = now()
  where id = v_quote.id;

  -- First submitted quote: QUOTING -> QUOTED. A later revision leaves it at QUOTED.
  if v_tracking_status = 'QUOTING' then
    update public.package_trackings
    set status = 'QUOTED'
    where organisation_id = v_org_id and trade_package_id = v_quote.trade_package_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. withdraw_quote: SUBMITTED -> WITHDRAWN; if it was the last submitted one, back to QUOTING
-- ---------------------------------------------------------------------------
create function public.withdraw_quote(p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_quote  public.quotes;
begin
  select u.organisation_id into v_org_id
  from public.users u
  where u.id = auth.uid();
  if v_org_id is null then
    raise exception 'You are not signed in.';
  end if;

  select * into v_quote
  from public.quotes q
  where q.id = p_quote_id and q.organisation_id = v_org_id
  for update;
  if not found then
    raise exception 'Quote not found.';
  end if;

  if v_quote.status <> 'SUBMITTED' then
    raise exception 'Only a submitted quote can be withdrawn.';
  end if;
  if not public.package_accepts_responses(v_quote.trade_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;

  update public.quotes
  set status = 'WITHDRAWN'
  where id = v_quote.id;

  -- Is any other submitted quote left for this organisation and package?
  if not exists (
    select 1 from public.quotes q
    where q.organisation_id = v_org_id
      and q.trade_package_id = v_quote.trade_package_id
      and q.status = 'SUBMITTED'
  ) then
    update public.package_trackings
    set status = 'QUOTING'
    where organisation_id = v_org_id
      and trade_package_id = v_quote.trade_package_id
      and status = 'QUOTED';
  end if;
end;
$$;

-- By default every role may run a new function. Allow only signed-in users.
revoke all on function public.submit_quote(uuid)   from public, anon;
revoke all on function public.withdraw_quote(uuid) from public, anon;
grant execute on function public.submit_quote(uuid)   to authenticated;
grant execute on function public.withdraw_quote(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Backfill: every tracking row already QUOTED gets one SUBMITTED quote (no amount),
--    dated when the row was last updated, so the rule holds from day one.
-- ---------------------------------------------------------------------------
insert into public.quotes (organisation_id, trade_package_id, status, submitted_at)
select t.organisation_id, t.trade_package_id, 'SUBMITTED', t.updated_at
from public.package_trackings t
where t.status = 'QUOTED';
