-- Iteration 3, feature 5 (part 1): the tender's result, and awarding packages.
-- See docs/iteration-3/05-outcome-and-award.md
--
--   tenders        ──0..1── tender_results            won or lost
--   trade_packages ──< awards >── quotes              history: at most one LIVE award per package
--
-- Subcontractors cannot read either table. list_my_results() hands each company its own
-- results only, so the private reason and other companies' prices never leave the database.

create type public.tender_outcome as enum ('WON', 'LOST');
create type public.award_status as enum
  ('AWAITING_ACCEPTANCE', 'AWARDED', 'DECLINED', 'WITHDRAWN');

create table public.tender_results (
  -- The primary key: at most one result per tender.
  tender_id           uuid primary key references public.tenders (id) on delete restrict,
  result              public.tender_outcome not null,
  recorded_by_user_id uuid references public.users (id) on delete set null,
  recorded_at         timestamptz not null default now(),
  -- When "Tell them" was pressed. Only a lost tender has that button.
  notified_at         timestamptz,
  constraint tender_results_only_lost_is_told check (notified_at is null or result = 'LOST')
);
create index tender_results_user_idx on public.tender_results (recorded_by_user_id);

create table public.awards (
  id                   uuid primary key default gen_random_uuid(),
  trade_package_id     uuid not null references public.trade_packages (id) on delete restrict,
  quote_id             uuid not null,
  -- The price at the moment of awarding.
  amount               numeric(14,2) not null check (amount >= 0),
  status               public.award_status not null,
  private_reason       text check (char_length(private_reason) <= 500),
  awarded_by_user_id   uuid references public.users (id) on delete set null,
  awarded_at           timestamptz not null default now(),
  -- Filled when the company accepts or declines.
  responded_by_user_id uuid references public.users (id) on delete set null,
  responded_at         timestamptz,
  withdrawn_by_user_id uuid references public.users (id) on delete set null,
  withdrawn_at         timestamptz,
  -- The quote must be a quote FOR THIS PACKAGE.
  foreign key (trade_package_id, quote_id)
    references public.quotes (trade_package_id, id) on delete restrict,
  constraint awards_withdrawn_has_a_time
    check ((status = 'WITHDRAWN') = (withdrawn_at is not null))
);
-- A "partial" unique index: the rule applies only to the rows matching "where".
create unique index awards_one_live_per_package on public.awards (trade_package_id)
  where status in ('AWAITING_ACCEPTANCE', 'AWARDED');
create index awards_quote_idx on public.awards (trade_package_id, quote_id);
create index awards_awarded_by_idx on public.awards (awarded_by_user_id);
create index awards_responded_by_idx on public.awards (responded_by_user_id);
create index awards_withdrawn_by_idx on public.awards (withdrawn_by_user_id);

-- Only the tender's own company reads. Writes happen only through the functions below.
alter table public.tender_results enable row level security;
revoke all on public.tender_results from anon, authenticated;
grant select on public.tender_results to authenticated;
create policy "head contractors read their own results"
  on public.tender_results for select to authenticated
  using (exists (
    select 1 from public.tenders t
    where t.id = tender_results.tender_id
      and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

alter table public.awards enable row level security;
revoke all on public.awards from anon, authenticated;
grant select on public.awards to authenticated;
create policy "head contractors read their own awards"
  on public.awards for select to authenticated
  using (exists (
    select 1 from public.trade_packages p
    join public.tenders t on t.id = p.tender_id
    where p.id = awards.trade_package_id
      and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

-- ---------------------------------------------------------------------------
-- A tender with a result stays closed: no extending (which reopens) and no cancelling.
-- A trigger, so that it holds however the tender is changed.
-- ---------------------------------------------------------------------------
create function public.keep_tender_with_result_closed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tender_results r where r.tender_id = old.id) then
    raise exception 'This tender has a recorded result, so it cannot be extended or cancelled.';
  end if;
  return new;
end;
$$;
create trigger tenders_keep_closed_once_decided
  before update of status, closes_at on public.tenders
  for each row
  when (old.status is distinct from new.status or old.closes_at is distinct from new.closes_at)
  execute function public.keep_tender_with_result_closed();

-- ---------------------------------------------------------------------------
-- Head contractor
-- ---------------------------------------------------------------------------

-- The caller must be an admin and the tender their own, closed and not cancelled.
-- The tender stays locked until the transaction ends, so two admins take turns.
create function public.require_decidable_tender(p_tender_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders;
begin
  perform public.require_admin_organisation();
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if not (v_tender.status = 'CLOSED'
          or (v_tender.status = 'OPEN' and v_tender.closes_at <= now())) then
    raise exception 'A result can only be recorded on a closed tender that is not cancelled.';
  end if;
  return v_tender;
end;
$$;

-- Has any company heard anything? From then on the result is fixed.
create function public.tender_result_is_told(p_tender_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.tender_results r
                 where r.tender_id = p_tender_id and r.notified_at is not null)
      or exists (select 1 from public.awards a
                 join public.trade_packages p on p.id = a.trade_package_id
                 where p.tender_id = p_tender_id)
$$;

-- p_result null = remove the result. p_seen = the result the page was showing (null = none).
create function public.set_tender_result(
  p_tender_id uuid, p_result public.tender_outcome, p_seen public.tender_outcome default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_decidable_tender(p_tender_id);
begin
  if (select r.result from public.tender_results r where r.tender_id = v_tender.id)
     is distinct from p_seen then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if p_result is not distinct from p_seen then
    return;
  end if;
  if public.tender_result_is_told(v_tender.id) then
    raise exception 'Companies have already been told, so the result cannot be changed.';
  end if;

  if p_result is null then
    delete from public.tender_results where tender_id = v_tender.id;
  else
    insert into public.tender_results (tender_id, result, recorded_by_user_id)
    values (v_tender.id, p_result, auth.uid())
    on conflict (tender_id) do update set
      result = excluded.result, recorded_by_user_id = excluded.recorded_by_user_id,
      recorded_at = now();
  end if;
end;
$$;

-- p_amount is only for a quote with no amount of its own (sent as files).
create function public.award_package(
  p_trade_package_id uuid, p_quote_id uuid, p_amount numeric default null,
  p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders;
  v_quote  public.quotes;
  v_status public.award_status := 'AWARDED';
  v_id     uuid;
begin
  v_tender := public.require_decidable_tender(
    (select p.tender_id from public.trade_packages p where p.id = p_trade_package_id));

  if not exists (select 1 from public.tender_results r
                 where r.tender_id = v_tender.id and r.result = 'WON') then
    raise exception 'Record that you won the tender first.';
  end if;
  if exists (select 1 from public.awards a
             where a.trade_package_id = p_trade_package_id
               and a.status in ('AWAITING_ACCEPTANCE', 'AWARDED')) then
    raise exception 'This package has already been awarded. Reload the page.';
  end if;

  select * into v_quote from public.quotes q
  where q.id = p_quote_id and q.trade_package_id = p_trade_package_id and q.status <> 'DRAFT';
  if not found then
    raise exception 'Quote not found.';
  end if;
  if v_quote.status <> 'SUBMITTED' or exists (
    select 1 from public.quotes q
    where q.organisation_id = v_quote.organisation_id
      and q.trade_package_id = p_trade_package_id
      and q.status = 'SUBMITTED' and q.submitted_at > v_quote.submitted_at) then
    raise exception 'That quote has been replaced or withdrawn. Reload the page.';
  end if;
  if v_quote.amount is null and (p_amount is null or p_amount <= 0) then
    raise exception 'This quote has no amount. Type the price from its files.';
  end if;

  -- An addendum for this package, issued after the company last stood by its price.
  if exists (
    select 1 from public.addenda a
    where a.tender_id = v_tender.id
      -- greatest() ignores an empty confirmed_at.
      and a.issued_at > greatest(v_quote.submitted_at, v_quote.confirmed_at)
      and (not exists (select 1 from public.addendum_packages ap where ap.addendum_id = a.id)
           or exists (select 1 from public.addendum_packages ap
                      where ap.addendum_id = a.id
                        and ap.trade_package_id = p_trade_package_id))) then
    v_status := 'AWAITING_ACCEPTANCE';
  end if;

  insert into public.awards
    (trade_package_id, quote_id, amount, status, private_reason, awarded_by_user_id)
  values (p_trade_package_id, p_quote_id, coalesce(v_quote.amount, p_amount), v_status,
          nullif(btrim(p_reason), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create function public.withdraw_award(p_award_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders;
begin
  v_tender := public.require_decidable_tender(
    (select p.tender_id from public.awards a
     join public.trade_packages p on p.id = a.trade_package_id
     where a.id = p_award_id));

  update public.awards
  set status = 'WITHDRAWN', withdrawn_at = now(), withdrawn_by_user_id = auth.uid()
  where id = p_award_id and status in ('AWAITING_ACCEPTANCE', 'AWARDED');
  if not found then
    raise exception 'That award is no longer current. Reload the page.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Subcontractor
-- ---------------------------------------------------------------------------

-- Any member of the company that quoted can accept (true) or decline (false).
create function public.respond_to_award(p_award_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender uuid;
begin
  select p.tender_id into v_tender
  from public.awards a
  join public.quotes q on q.id = a.quote_id
  join public.users u on u.organisation_id = q.organisation_id
  join public.trade_packages p on p.id = a.trade_package_id
  where a.id = p_award_id and u.id = auth.uid();
  if not found then
    raise exception 'Award not found.';
  end if;
  if p_accept is null then
    raise exception 'Choose accept or decline.';
  end if;

  -- The same lock as withdraw_award, so accepting and withdrawing take turns.
  perform 1 from public.tenders t where t.id = v_tender for update;

  update public.awards
  set status = case when p_accept then 'AWARDED' else 'DECLINED' end::public.award_status,
      responded_at = now(), responded_by_user_id = auth.uid()
  where id = p_award_id and status = 'AWAITING_ACCEPTANCE';
  if not found then
    raise exception 'This award is no longer waiting for an answer. Reload the page.';
  end if;
end;
$$;

-- One row per package where the caller's company has something to be told.
-- Nothing to tell = no row, and the page keeps showing "Quoted".
--
--   outcome: AWAITING_ACCEPTANCE, AWARDED, DECLINED, AWARD_WITHDRAWN,
--            NOT_SELECTED, TENDER_LOST
create function public.list_my_results()
returns table (
  tender_id uuid, trade_package_id uuid, outcome text, award_id uuid, amount numeric
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct q.trade_package_id, q.organisation_id
    from public.quotes q
    join public.users u on u.organisation_id = q.organisation_id
    where u.id = auth.uid() and q.status = 'SUBMITTED'
  ),
  results as (
    select p.tender_id, m.trade_package_id, own.id as award_id, own.amount,
           case
             -- Their own award history comes first.
             when own.status = 'WITHDRAWN' then 'AWARD_WITHDRAWN'
             when own.status is not null then own.status::text
             -- Only an ACCEPTED award: while another company decides, say nothing.
             when exists (select 1 from public.awards a
                          where a.trade_package_id = m.trade_package_id
                            and a.status = 'AWARDED') then 'NOT_SELECTED'
             when r.result = 'LOST' and r.notified_at is not null then 'TENDER_LOST'
           end as outcome
    from mine m
    join public.trade_packages p on p.id = m.trade_package_id
    left join public.tender_results r on r.tender_id = p.tender_id
    -- "lateral": run this small query once for each row on the left.
    left join lateral (
      select a.id, a.amount, a.status
      from public.awards a
      join public.quotes q on q.id = a.quote_id
      where a.trade_package_id = m.trade_package_id
        and q.organisation_id = m.organisation_id
      order by a.status in ('AWAITING_ACCEPTANCE', 'AWARDED') desc, a.awarded_at desc
      limit 1
    ) own on true
  )
  select tender_id, trade_package_id, outcome, award_id, amount
  from results where outcome is not null
$$;

revoke all on function
  public.keep_tender_with_result_closed(),
  public.require_decidable_tender(uuid),
  public.tender_result_is_told(uuid),
  public.set_tender_result(uuid, public.tender_outcome, public.tender_outcome),
  public.award_package(uuid, uuid, numeric, text),
  public.withdraw_award(uuid),
  public.respond_to_award(uuid, boolean),
  public.list_my_results()
  from public, anon, authenticated;
grant execute on function
  public.set_tender_result(uuid, public.tender_outcome, public.tender_outcome),
  public.award_package(uuid, uuid, numeric, text),
  public.withdraw_award(uuid),
  public.respond_to_award(uuid, boolean),
  public.list_my_results()
  to authenticated;
