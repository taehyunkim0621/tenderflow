-- Two colleagues editing the same draft: the later save silently overwrote the earlier one.
--
-- Fix (the same idea as save_quote): each record remembers when it last changed. A form
-- sends back the time it was showing, and the save is refused if the record has moved on.

-- ---------------------------------------------------------------------------
-- 1. "Last changed" on everything a head contractor can edit
-- ---------------------------------------------------------------------------
alter table public.projects add column updated_at timestamptz not null default now();
create trigger projects_set_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
alter table public.tenders add column updated_at timestamptz not null default now();
create trigger tenders_set_updated_at before update on public.tenders
  for each row execute function public.set_updated_at();
alter table public.trade_packages add column updated_at timestamptz not null default now();
create trigger trade_packages_set_updated_at before update on public.trade_packages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. The three "edit" functions now take the version the caller saw.
--    A different parameter list makes a different function, so drop the old ones.
-- ---------------------------------------------------------------------------
drop function public.update_draft_tender(uuid, timestamp, timestamp, bigint);
drop function public.update_project(uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint);
drop function public.save_package(uuid, uuid, text, public.trade, text, timestamp);

create function public.update_draft_tender(
  p_tender_id uuid, p_opens timestamp, p_closes timestamp, p_budget bigint,
  p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_own_draft(p_tender_id);
  v_opens  timestamptz := p_opens at time zone 'Australia/Melbourne';
  v_closes timestamptz := p_closes at time zone 'Australia/Melbourne';
begin
  -- v_tender is locked, so nobody can save between this check and ours.
  if v_tender.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if v_opens is null or v_closes is null or v_closes <= v_opens then
    raise exception 'The tender must close after it opens.';
  end if;
  -- An unchanged closing time is allowed even if it has passed.
  if v_closes <> v_tender.closes_at and v_closes <= now() then
    raise exception 'The closing time must be in the future.';
  end if;
  if exists (select 1 from public.trade_packages
             where tender_id = v_tender.id and quote_due_at <= v_opens) then
    raise exception 'A package is due before that opening time. Change the package first.';
  end if;

  -- (A trigger refuses a closing time earlier than a package's due time.)
  update public.tenders set opens_at = v_opens, closes_at = v_closes where id = v_tender.id;

  insert into public.tender_private_details (tender_id, estimated_budget)
  values (v_tender.id, p_budget)
  on conflict (tender_id) do update set estimated_budget = excluded.estimated_budget;
end;
$$;

create function public.update_project(
  p_project_id uuid, p_name text, p_description text, p_suburb text,
  p_state public.australian_state, p_category public.project_category,
  p_value_min bigint, p_value_max bigint, p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_seen timestamptz;
begin
  select updated_at into v_seen from public.projects
  where id = p_project_id and created_by_organisation_id = v_org
  for update;
  if not found then
    raise exception 'Only the company that created this project can edit it.';
  end if;
  if v_seen is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if exists (select 1 from public.tenders where project_id = p_project_id and status <> 'DRAFT') then
    raise exception 'This project has a published tender, so its details are locked.';
  end if;

  update public.projects
  set name = btrim(p_name), description = coalesce(btrim(p_description), ''),
      suburb = btrim(p_suburb), state = p_state, category = p_category,
      estimated_value_min = p_value_min, estimated_value_max = p_value_max
  where id = p_project_id;
end;
$$;

create function public.save_package(
  p_tender_id uuid, p_package_id uuid, p_name text, p_trade public.trade,
  p_description text, p_quote_due timestamp,
  p_seen_updated_at timestamptz default null   -- only needed when changing a package
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_own_draft(p_tender_id);
  v_due    timestamptz := p_quote_due at time zone 'Australia/Melbourne';
begin
  if v_due is null or v_due <= v_tender.opens_at then
    raise exception 'Quotes must be due after the tender opens.';
  end if;

  -- (A trigger refuses a due time after the tender closes.)
  if p_package_id is null then
    insert into public.trade_packages (tender_id, name, trade, description, quote_due_at)
    values (v_tender.id, btrim(p_name), p_trade, coalesce(btrim(p_description), ''), v_due);
  else
    if exists (select 1 from public.trade_packages
               where id = p_package_id and tender_id = v_tender.id
                 and updated_at is distinct from p_seen_updated_at) then
      raise exception 'Someone in your company changed this. Reload the page to see it.';
    end if;
    update public.trade_packages
    set name = btrim(p_name), trade = p_trade,
        description = coalesce(btrim(p_description), ''), quote_due_at = v_due
    where id = p_package_id and tender_id = v_tender.id;
    if not found then
      raise exception 'Trade package not found.';
    end if;
  end if;
end;
$$;

revoke all on function
  public.update_draft_tender(uuid, timestamp, timestamp, bigint, timestamptz),
  public.update_project(uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint, timestamptz),
  public.save_package(uuid, uuid, text, public.trade, text, timestamp, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.update_draft_tender(uuid, timestamp, timestamp, bigint, timestamptz),
  public.update_project(uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint, timestamptz),
  public.save_package(uuid, uuid, text, public.trade, text, timestamp, timestamptz)
  to authenticated;
