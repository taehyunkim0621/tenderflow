-- Iteration 2, feature 3 (part 3): close early, extend (which also reopens) and cancel.
-- See docs/iteration-2/03-tender-lifecycle.md
--
-- Subcontractor responses need no change: package_accepts_responses() already requires an
-- OPEN tender whose times have not passed.

-- When a closing or due time was last moved later, for subcontractors to see.
alter table public.tenders add column extended_at timestamptz;

-- The caller must be an admin and the tender their own. Locked until the transaction ends.
-- Also refuses a page that is out of date.
create function public.require_admin_of_tender(p_tender_id uuid, p_seen_updated_at timestamptz)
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
  if v_tender.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  return v_tender;
end;
$$;

create function public.close_tender(p_tender_id uuid, p_seen_updated_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_admin_of_tender(p_tender_id, p_seen_updated_at);
begin
  if not (v_tender.status = 'OPEN' and v_tender.closes_at > now()) then
    raise exception 'Only an open tender can be closed.';
  end if;
  update public.tenders set status = 'CLOSED' where id = v_tender.id;
end;
$$;

-- p_closes and the values in p_dues are Melbourne clock time. p_dues looks like
-- {"<package id>": "2027-02-01T17:00", ...}; packages left out keep their due time.
create function public.extend_tender(
  p_tender_id uuid,
  p_closes timestamp,
  p_dues jsonb,
  p_seen_tender timestamptz,
  p_seen_packages timestamptz[]
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender    public.tenders := public.require_admin_of_tender(p_tender_id, p_seen_tender);
  v_package   public.trade_packages;
  v_closes    timestamptz := p_closes at time zone 'Australia/Melbourne';
  v_wanted    timestamp;
  v_reopening boolean;
  v_moved     boolean := false;
begin
  if v_tender.status not in ('OPEN', 'CLOSED') then
    raise exception 'Only a published tender that has not been cancelled can be extended.';
  end if;
  if array(select updated_at from public.trade_packages where tender_id = v_tender.id order by 1)
     is distinct from array(select unnest(p_seen_packages) order by 1) then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  v_reopening := v_tender.status = 'CLOSED' or v_tender.closes_at <= now();

  -- The form works in whole minutes. The same minute means "unchanged".
  if p_closes = date_trunc('minute', v_tender.closes_at at time zone 'Australia/Melbourne') then
    v_closes := v_tender.closes_at;
  end if;
  if v_closes is null or v_closes < v_tender.closes_at then
    raise exception 'The closing time can only move later.';
  end if;
  if v_closes <= now() then
    raise exception 'The closing time must be in the future.';
  end if;
  v_moved := v_closes > v_tender.closes_at;
  update public.tenders set status = 'OPEN', closes_at = v_closes where id = v_tender.id;

  for v_package in
    select * from public.trade_packages where tender_id = v_tender.id
  loop
    v_wanted := (p_dues ->> v_package.id::text)::timestamp;
    continue when v_wanted is null
      or v_wanted = date_trunc('minute', v_package.quote_due_at at time zone 'Australia/Melbourne');

    if v_wanted at time zone 'Australia/Melbourne' < v_package.quote_due_at then
      raise exception 'A quote due time can only move later.';
    end if;
    if v_wanted at time zone 'Australia/Melbourne' <= now() then
      raise exception 'A new quote due time must be in the future.';
    end if;
    -- (A trigger refuses a due time after the tender closes.)
    update public.trade_packages
    set quote_due_at = v_wanted at time zone 'Australia/Melbourne'
    where id = v_package.id;
    v_moved := true;
  end loop;

  -- Raising an error undoes the updates above too.
  if not v_moved and not v_reopening then
    raise exception 'Move at least one time later.';
  end if;
  if v_moved then
    update public.tenders set extended_at = now() where id = v_tender.id;
  end if;
end;
$$;

create function public.cancel_tender(p_tender_id uuid, p_seen_updated_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_admin_of_tender(p_tender_id, p_seen_updated_at);
begin
  if v_tender.status not in ('OPEN', 'CLOSED') then
    raise exception 'Only a published tender can be cancelled.';
  end if;
  update public.tenders set status = 'CANCELLED' where id = v_tender.id;
end;
$$;

revoke all on function
  public.require_admin_of_tender(uuid, timestamptz),
  public.close_tender(uuid, timestamptz),
  public.extend_tender(uuid, timestamp, jsonb, timestamptz, timestamptz[]),
  public.cancel_tender(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.close_tender(uuid, timestamptz),
  public.extend_tender(uuid, timestamp, jsonb, timestamptz, timestamptz[]),
  public.cancel_tender(uuid, timestamptz)
  to authenticated;
