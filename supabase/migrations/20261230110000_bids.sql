-- Iteration 3, feature 2 (part 1): a head contractor's bid. Margin, other costs and the text
-- for the client submission. See docs/iteration-3/02-bid-summary.md
--
--   tenders ──0..1── bids ──< bid_other_costs
--
-- Totals are not stored: they are worked out from these and quote_selections.

create table public.bids (
  tender_id      uuid primary key references public.tenders (id) on delete cascade,
  -- Added to the total cost. Empty = not decided yet.
  margin_percent numeric(5,2) check (margin_percent between 0 and 100),
  inclusions     text not null default '' check (char_length(inclusions) <= 5000),
  exclusions     text not null default '' check (char_length(exclusions) <= 5000),
  notes          text not null default '' check (char_length(notes) <= 5000),
  -- When the margin and text were last saved (empty = never). Adding a cost creates the
  -- row without touching this, so it does not make an open form look out of date.
  saved_at       timestamptz
);

create table public.bid_other_costs (
  id          uuid primary key default gen_random_uuid(),
  tender_id   uuid not null references public.bids (tender_id) on delete cascade,
  description text not null check (char_length(btrim(description)) between 1 and 200),
  amount      numeric(14,2) not null check (amount > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default clock_timestamp()
);
create index bid_other_costs_tender_idx on public.bid_other_costs (tender_id);

-- Only the tender's own company reads. Writes happen only through the functions below.
alter table public.bids           enable row level security;
alter table public.bid_other_costs enable row level security;
revoke all on public.bids, public.bid_other_costs from anon, authenticated;
grant select on public.bids, public.bid_other_costs to authenticated;
create policy "head contractors read their own bids"
  on public.bids for select to authenticated
  using (exists (select 1 from public.tenders t
                 where t.id = bids.tender_id
                   and t.head_contractor_id = (select public.my_head_contractor_id())));
-- Looks through bids, so the rule above applies to the lines too.
create policy "read cost lines of visible bids"
  on public.bid_other_costs for select to authenticated
  using (exists (select 1 from public.bids b where b.tender_id = bid_other_costs.tender_id));

-- The caller's own tender, locked, if it can be bid on.
create function public.require_biddable_tender(p_tender_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders;
begin
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if v_tender.status not in ('OPEN', 'CLOSED') then
    raise exception 'A bid can only be prepared for a published tender that is not cancelled.';
  end if;
  return v_tender;
end;
$$;

create function public.save_bid(
  p_tender_id uuid, p_margin_percent numeric, p_inclusions text, p_exclusions text,
  p_notes text, p_seen_saved_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_biddable_tender(p_tender_id);
begin
  if (select b.saved_at from public.bids b where b.tender_id = v_tender.id)
     is distinct from p_seen_saved_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  insert into public.bids (tender_id, margin_percent, inclusions, exclusions, notes, saved_at)
  values (v_tender.id, p_margin_percent, coalesce(btrim(p_inclusions), ''),
          coalesce(btrim(p_exclusions), ''), coalesce(btrim(p_notes), ''), clock_timestamp())
  on conflict (tender_id) do update set
    margin_percent = excluded.margin_percent, inclusions = excluded.inclusions,
    exclusions = excluded.exclusions, notes = excluded.notes, saved_at = excluded.saved_at;
end;
$$;

-- Add a line (p_cost_id null) or change one.
create function public.save_other_cost(
  p_tender_id uuid, p_description text, p_amount numeric,
  p_cost_id uuid default null, p_seen_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_biddable_tender(p_tender_id);
begin
  if p_cost_id is null then
    insert into public.bids (tender_id) values (v_tender.id) on conflict (tender_id) do nothing;
    insert into public.bid_other_costs (tender_id, description, amount)
    values (v_tender.id, btrim(p_description), p_amount);
    return;
  end if;
  if not exists (select 1 from public.bid_other_costs l
                 where l.id = p_cost_id and l.tender_id = v_tender.id) then
    raise exception 'Cost not found.';
  end if;
  update public.bid_other_costs
  set description = btrim(p_description), amount = p_amount, updated_at = clock_timestamp()
  where id = p_cost_id and updated_at = p_seen_updated_at;
  if not found then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
end;
$$;

create function public.delete_other_cost(p_tender_id uuid, p_cost_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_biddable_tender(p_tender_id);
begin
  delete from public.bid_other_costs l where l.id = p_cost_id and l.tender_id = v_tender.id;
  if not found then
    raise exception 'Cost not found.';
  end if;
end;
$$;

revoke all on function
  public.require_biddable_tender(uuid),
  public.save_bid(uuid, numeric, text, text, text, timestamptz),
  public.save_other_cost(uuid, text, numeric, uuid, timestamptz),
  public.delete_other_cost(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.save_bid(uuid, numeric, text, text, text, timestamptz),
  public.save_other_cost(uuid, text, numeric, uuid, timestamptz),
  public.delete_other_cost(uuid, uuid)
  to authenticated;
