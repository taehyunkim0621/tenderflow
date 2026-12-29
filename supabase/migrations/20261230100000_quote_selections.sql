-- Iteration 3, feature 1 (part 1): the quote a head contractor prices into their bid.
-- See docs/iteration-3/01-quote-selection.md
--
--   trade_packages ──0..1── quote_selections ──1── quotes
--
-- A separate table, not a column on quotes: subcontractors can read their own quote rows and
-- must never learn whether they were selected.

-- Lets a selection require that its quote is a quote FOR ITS PACKAGE.
alter table public.quotes
  add constraint quotes_package_and_id_unique unique (trade_package_id, id);

create table public.quote_selections (
  -- The primary key: at most one selection per package.
  trade_package_id    uuid primary key references public.trade_packages (id) on delete cascade,
  quote_id            uuid not null,
  -- Only for a quote with no amount of its own (sent as files).
  amount              numeric(14,2) check (amount > 0),
  reason              text check (char_length(reason) <= 500),
  selected_by_user_id uuid references public.users (id) on delete set null,
  selected_at         timestamptz not null default now(),
  foreign key (trade_package_id, quote_id)
    references public.quotes (trade_package_id, id) on delete cascade
);
create index quote_selections_quote_idx on public.quote_selections (trade_package_id, quote_id);
create index quote_selections_user_idx  on public.quote_selections (selected_by_user_id);

-- Only the tender's own company reads. Writes happen only through the functions below.
alter table public.quote_selections enable row level security;
revoke all on public.quote_selections from anon, authenticated;
grant select on public.quote_selections to authenticated;
create policy "head contractors read their own selections"
  on public.quote_selections for select to authenticated
  using (exists (
    select 1 from public.trade_packages p
    join public.tenders t on t.id = p.tender_id
    where p.id = quote_selections.trade_package_id
      and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

-- The caller's own tender for this package, locked, if quotes may be selected on it.
create function public.require_selectable_tender(p_trade_package_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders;
begin
  select t.* into v_tender from public.tenders t
  join public.trade_packages p on p.tender_id = t.id
  where p.id = p_trade_package_id and t.head_contractor_id = public.require_head_contractor()
  for update of t;
  if not found then
    raise exception 'Trade package not found.';
  end if;
  -- Closed is fine: that is when most choosing happens.
  if v_tender.status not in ('OPEN', 'CLOSED') then
    raise exception 'Quotes can only be selected on a published tender that is not cancelled.';
  end if;
  return v_tender;
end;
$$;

-- p_seen_quote_id = the selection the page was showing (null = none), so one colleague
-- cannot silently replace another's choice.
create function public.select_quote(
  p_trade_package_id uuid, p_quote_id uuid, p_amount numeric default null,
  p_reason text default null, p_seen_quote_id uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_selectable_tender(p_trade_package_id);
  v_quote  public.quotes;
begin
  if (select s.quote_id from public.quote_selections s
      where s.trade_package_id = p_trade_package_id) is distinct from p_seen_quote_id then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  -- "for share" holds off a withdrawal until this is saved.
  select * into v_quote from public.quotes q
  where q.id = p_quote_id and q.trade_package_id = p_trade_package_id and q.status <> 'DRAFT'
  for share;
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
  if v_quote.amount is null and p_amount is null then
    raise exception 'This quote has no amount. Type the price from its files.';
  end if;

  insert into public.quote_selections
    (trade_package_id, quote_id, amount, reason, selected_by_user_id)
  values (p_trade_package_id, p_quote_id,
          case when v_quote.amount is null then p_amount end,  -- never overrides the quote's
          nullif(btrim(p_reason), ''), auth.uid())
  on conflict (trade_package_id) do update set
    quote_id = excluded.quote_id, amount = excluded.amount, reason = excluded.reason,
    selected_by_user_id = excluded.selected_by_user_id, selected_at = now();
end;
$$;

create function public.clear_selection(p_trade_package_id uuid, p_seen_quote_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_selectable_tender(p_trade_package_id);
begin
  delete from public.quote_selections s
  where s.trade_package_id = p_trade_package_id and s.quote_id = p_seen_quote_id;
  if not found then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
end;
$$;

revoke all on function
  public.require_selectable_tender(uuid),
  public.select_quote(uuid, uuid, numeric, text, uuid),
  public.clear_selection(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.select_quote(uuid, uuid, numeric, text, uuid),
  public.clear_selection(uuid, uuid)
  to authenticated;
