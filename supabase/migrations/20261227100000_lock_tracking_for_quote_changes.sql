-- Fixes two race conditions between submit_quote and withdraw_quote.
--
-- Both functions decide what the tracking status should be by looking at OTHER quotes, but
-- each only locked its own quote. Two colleagues acting at once could not see each other's
-- unsaved change, leaving "Quoted" with nothing submitted, or "Quoting" with a live quote.
--
-- Fix: both functions first lock the ONE tracking row for that organisation and package
-- ("for update" = others must wait here until this transaction finishes). So changes to a
-- package's quotes happen one at a time. Both take locks in the same order (tracking row,
-- then quote), which also means they can never wait on each other forever (a deadlock).

create or replace function public.submit_quote(p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id          uuid;
  v_package_id      uuid;
  v_quote           public.quotes;
  v_tracking_status public.package_tracking_status;
begin
  select u.organisation_id into v_org_id
  from public.users u
  where u.id = auth.uid();
  if v_org_id is null then
    raise exception 'You are not signed in.';
  end if;

  -- Which package is it for? (No lock yet. A quote never moves to another package.)
  select q.trade_package_id into v_package_id
  from public.quotes q
  where q.id = p_quote_id and q.organisation_id = v_org_id;
  if not found then
    raise exception 'Quote not found.';
  end if;

  -- Wait our turn for this package.
  select t.status into v_tracking_status
  from public.package_trackings t
  where t.organisation_id = v_org_id and t.trade_package_id = v_package_id
  for update;

  -- Read the quote only now, so we see anything the previous turn saved.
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
  if not public.package_accepts_responses(v_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;
  if v_tracking_status is null or v_tracking_status not in ('QUOTING', 'QUOTED') then
    raise exception 'Start quoting before submitting a quote.';
  end if;

  update public.quotes
  set status = 'SUBMITTED', submitted_at = now()
  where id = v_quote.id;

  if v_tracking_status = 'QUOTING' then
    update public.package_trackings
    set status = 'QUOTED'
    where organisation_id = v_org_id and trade_package_id = v_package_id;
  end if;
end;
$$;

create or replace function public.withdraw_quote(p_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id     uuid;
  v_package_id uuid;
  v_quote      public.quotes;
begin
  select u.organisation_id into v_org_id
  from public.users u
  where u.id = auth.uid();
  if v_org_id is null then
    raise exception 'You are not signed in.';
  end if;

  select q.trade_package_id into v_package_id
  from public.quotes q
  where q.id = p_quote_id and q.organisation_id = v_org_id;
  if not found then
    raise exception 'Quote not found.';
  end if;

  -- Wait our turn for this package.
  perform 1
  from public.package_trackings t
  where t.organisation_id = v_org_id and t.trade_package_id = v_package_id
  for update;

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
  if not public.package_accepts_responses(v_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;

  update public.quotes
  set status = 'WITHDRAWN'
  where id = v_quote.id;

  if not exists (
    select 1 from public.quotes q
    where q.organisation_id = v_org_id
      and q.trade_package_id = v_package_id
      and q.status = 'SUBMITTED'
  ) then
    update public.package_trackings
    set status = 'QUOTING'
    where organisation_id = v_org_id
      and trade_package_id = v_package_id
      and status = 'QUOTED';
  end if;
end;
$$;

-- "create or replace" keeps who may run these functions, so no new grants are needed.
