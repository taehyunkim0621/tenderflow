-- Iteration 2, feature 8 (part 1): addenda. A head contractor's numbered, formal notice of a
-- change to an open tender. See docs/iteration-2/08-addenda-and-notifications.md
--
--   tender ── addenda ── addendum_packages ── trade_packages
--
-- A draft has no number and no issued_at. Issuing fills in both, once, and nothing changes
-- after that.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table public.addenda (
  id          uuid primary key default gen_random_uuid(),
  tender_id   uuid not null references public.tenders (id) on delete restrict,
  number      integer check (number > 0),
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null check (char_length(btrim(description)) between 1 and 5000),
  issued_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Draft (both empty) or issued (both filled), never half.
  constraint addenda_number_when_issued check ((number is null) = (issued_at is null)),
  constraint addenda_number_unique unique (tender_id, number),
  -- Lets the join table require the addendum and the package to share a tender.
  constraint addenda_tender_and_id_unique unique (tender_id, id)
);
-- A "partial" unique index only counts the rows matching its "where": one DRAFT per tender,
-- any number of issued addenda.
create unique index addenda_one_draft_per_tender on public.addenda (tender_id)
  where issued_at is null;
create trigger addenda_set_updated_at before update on public.addenda
  for each row execute function public.set_updated_at();

-- No rows for an addendum means it applies to the whole tender (as with documents).
create table public.addendum_packages (
  tender_id        uuid not null,
  addendum_id      uuid not null,
  trade_package_id uuid not null,
  primary key (addendum_id, trade_package_id),
  foreign key (tender_id, addendum_id)
    references public.addenda (tender_id, id) on delete cascade,
  foreign key (tender_id, trade_package_id)
    references public.trade_packages (tender_id, id) on delete restrict
);
create index addendum_packages_package_idx
  on public.addendum_packages (tender_id, trade_package_id);

-- ---------------------------------------------------------------------------
-- 2. Who can read. Nobody gets insert/update/delete: writes go through the functions.
-- ---------------------------------------------------------------------------
alter table public.addenda           enable row level security;
alter table public.addendum_packages enable row level security;
revoke all on public.addenda, public.addendum_packages from anon, authenticated;
grant select on public.addenda, public.addendum_packages to authenticated;

create policy "read issued addenda, and own drafts"
  on public.addenda for select to authenticated
  using (exists (
    select 1 from public.tenders t
    where t.id = addenda.tender_id
      and (addenda.issued_at is not null
           or t.head_contractor_id = (select public.my_head_contractor_id()))
  ));

create policy "read packages of visible addenda"
  on public.addendum_packages for select to authenticated
  using (exists (select 1 from public.addenda a where a.id = addendum_packages.addendum_id));

-- ---------------------------------------------------------------------------
-- 3. Writing
-- ---------------------------------------------------------------------------
-- The caller's own tender, locked until the transaction ends, if it is open right now.
create function public.require_open_tender(p_tender_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders := public.require_editable_tender(p_tender_id);
begin
  if v_tender.status <> 'OPEN' then
    raise exception 'Addenda are only for published tenders.';
  end if;
  return v_tender;
end;
$$;

-- Start a draft (p_addendum_id null) or change the existing one. Returns its id.
create function public.save_addendum(
  p_tender_id uuid, p_title text, p_description text, p_package_ids uuid[] default '{}',
  p_addendum_id uuid default null, p_seen_updated_at timestamptz default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_open_tender(p_tender_id);
  v_addendum public.addenda;
  v_id       uuid := p_addendum_id;
begin
  if exists (select 1 from unnest(p_package_ids) as wanted
             where not exists (select 1 from public.trade_packages p
                               where p.id = wanted and p.tender_id = v_tender.id)) then
    raise exception 'Trade package not found.';
  end if;

  if v_id is null then
    -- The tender is locked, so a colleague cannot start one between this check and ours.
    if exists (select 1 from public.addenda a
               where a.tender_id = v_tender.id and a.issued_at is null) then
      raise exception 'This tender already has a draft addendum. Reload the page to see it.';
    end if;
    insert into public.addenda (tender_id, title, description)
    values (v_tender.id, btrim(p_title), btrim(p_description))
    returning id into v_id;
  else
    select * into v_addendum from public.addenda a
    where a.id = v_id and a.tender_id = v_tender.id;
    if not found then
      raise exception 'Addendum not found.';
    end if;
    if v_addendum.issued_at is not null then
      raise exception 'An issued addendum cannot be changed.';
    end if;
    if v_addendum.updated_at is distinct from p_seen_updated_at then
      raise exception 'Someone in your company changed this. Reload the page to see it.';
    end if;
    update public.addenda set title = btrim(p_title), description = btrim(p_description)
    where id = v_id;
  end if;

  delete from public.addendum_packages ap where ap.addendum_id = v_id;
  insert into public.addendum_packages (tender_id, addendum_id, trade_package_id)
  select v_tender.id, v_id, p.id from public.trade_packages p
  where p.tender_id = v_tender.id and p.id = any (p_package_ids);
  return v_id;
end;
$$;

create function public.discard_addendum(p_tender_id uuid, p_addendum_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders;
begin
  -- Not "require_open_tender": a draft left behind on a closed tender can still be removed.
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  delete from public.addenda a
  where a.id = p_addendum_id and a.tender_id = v_tender.id and a.issued_at is null;
  if not found then
    raise exception 'Draft addendum not found.';
  end if;
end;
$$;

create function public.issue_addendum(
  p_tender_id uuid, p_addendum_id uuid, p_seen_updated_at timestamptz
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders;
  v_addendum public.addenda;
  v_number   integer;
begin
  perform public.require_admin_organisation();
  v_tender := public.require_open_tender(p_tender_id);

  select * into v_addendum from public.addenda a
  where a.id = p_addendum_id and a.tender_id = v_tender.id;
  if not found then
    raise exception 'Addendum not found.';
  end if;
  if v_addendum.issued_at is not null then
    raise exception 'This addendum has already been issued.';
  end if;
  -- Issue exactly what the admin was looking at.
  if v_addendum.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  -- Nobody could revise a quote for a package whose due time has passed.
  if exists (select 1 from public.addendum_packages ap
             join public.trade_packages p on p.id = ap.trade_package_id
             where ap.addendum_id = v_addendum.id and p.quote_due_at <= now()) then
    raise exception 'Quotes have closed for a package in this addendum. Untick it to issue.';
  end if;

  -- The tender is locked, so two addenda cannot take the same number.
  select coalesce(max(a.number), 0) + 1 into v_number
  from public.addenda a where a.tender_id = v_tender.id;

  update public.addenda set number = v_number, issued_at = now() where id = v_addendum.id;
  return v_number;
end;
$$;

revoke all on function
  public.require_open_tender(uuid),
  public.save_addendum(uuid, text, text, uuid[], uuid, timestamptz),
  public.discard_addendum(uuid, uuid),
  public.issue_addendum(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.save_addendum(uuid, text, text, uuid[], uuid, timestamptz),
  public.discard_addendum(uuid, uuid),
  public.issue_addendum(uuid, uuid, timestamptz)
  to authenticated;
