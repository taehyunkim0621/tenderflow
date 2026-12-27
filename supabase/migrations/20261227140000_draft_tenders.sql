-- Iteration 2, feature 2: head contractors prepare DRAFT tenders.
-- See docs/iteration-2/02-draft-tenders.md
--
-- Reading is controlled by row level security. Writing goes ONLY through the functions below:
-- the browser is given no insert / update / delete on these tables, so every rule lives in one
-- place and multi-step saves happen in one transaction.

-- ---------------------------------------------------------------------------
-- 1. Who owns a project, and the private part of a tender
-- ---------------------------------------------------------------------------
alter table public.projects
  add column created_by_organisation_id uuid references public.organisations (id) on delete restrict;
create index projects_created_by_idx on public.projects (created_by_organisation_id);

-- Existing (sample) projects go to the head contractor whose tender on them opens first.
update public.projects p
set created_by_organisation_id = (
  select t.head_contractor_id from public.tenders t
  where t.project_id = p.id
  order by t.opens_at, t.id
  limit 1
);

-- Subcontractors can read every column of a published tender row, so anything private needs
-- its own table with its own rules.
create table public.tender_private_details (
  tender_id          uuid primary key references public.tenders (id) on delete cascade,
  estimated_budget   bigint check (estimated_budget >= 0),   -- whole dollars; optional
  created_by_user_id uuid references public.users (id) on delete set null
);
create index tender_private_details_user_idx on public.tender_private_details (created_by_user_id);

-- ---------------------------------------------------------------------------
-- 2. Reading
-- ---------------------------------------------------------------------------
-- The caller's company if it is a head contractor, else null (and null matches no row).
create function public.my_head_contractor_id()
returns uuid language sql stable set search_path = '' as $$
  select o.id
  from public.users u
  join public.organisations o on o.id = u.organisation_id
  where u.id = auth.uid() and o.type = 'HEAD_CONTRACTOR';
$$;

-- Policies are combined with "or": this ADDS own drafts to "everyone reads published tenders".
-- The existing package and document policies look through tenders, so they follow.
create policy "head contractors read their own tenders"
  on public.tenders for select to authenticated
  using (head_contractor_id = (select public.my_head_contractor_id()));

create policy "head contractors read projects they created"
  on public.projects for select to authenticated
  using (created_by_organisation_id = (select public.my_head_contractor_id()));

alter table public.tender_private_details enable row level security;
revoke all on public.tender_private_details from anon, authenticated;
grant select on public.tender_private_details to authenticated;
create policy "head contractors read their own private tender details"
  on public.tender_private_details for select to authenticated
  using (exists (
    select 1 from public.tenders t
    where t.id = tender_id and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

-- ---------------------------------------------------------------------------
-- 3. Writing
--    Times arrive as Melbourne clock time with no zone ("2027-02-01 17:00");
--    "at time zone" turns that into an exact moment, daylight saving included.
-- ---------------------------------------------------------------------------
-- The caller's head contractor company, or stop.
create function public.require_head_contractor()
returns uuid language plpgsql stable set search_path = '' as $$
declare v_org uuid := public.my_head_contractor_id();
begin
  if v_org is null then
    raise exception 'Only a head contractor can do that.';
  end if;
  return v_org;
end;
$$;

-- The caller's own DRAFT tender, locked until the transaction ends, or stop.
create function public.require_own_draft(p_tender_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders;
begin
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if v_tender.status <> 'DRAFT' then
    raise exception 'Only a draft tender can be changed.';
  end if;
  return v_tender;
end;
$$;

-- A new tender on an existing project (p_project_id), or on a new one (p_project_id null).
create function public.create_tender(
  p_opens         timestamp,
  p_closes        timestamp,
  p_budget        bigint default null,
  p_project_id    uuid default null,
  p_name          text default null,
  p_description   text default null,
  p_suburb        text default null,
  p_state         public.australian_state default null,
  p_category      public.project_category default null,
  p_value_min     bigint default null,
  p_value_max     bigint default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_org     uuid := public.require_head_contractor();
  v_project uuid := p_project_id;
  v_tender  uuid;
  v_opens   timestamptz := p_opens at time zone 'Australia/Melbourne';
  v_closes  timestamptz := p_closes at time zone 'Australia/Melbourne';
begin
  if v_opens is null or v_closes is null or v_closes <= v_opens then
    raise exception 'The tender must close after it opens.';
  end if;
  if v_closes <= now() then
    raise exception 'The closing time must be in the future.';
  end if;

  if v_project is null then
    insert into public.projects (name, description, suburb, state, category,
      estimated_value_min, estimated_value_max, created_by_organisation_id)
    values (btrim(p_name), coalesce(btrim(p_description), ''), btrim(p_suburb), p_state,
      p_category, p_value_min, p_value_max, v_org)
    returning id into v_project;
  elsif not exists (
    -- Only your own project, or one already public. Never another builder's private one.
    select 1 from public.projects p
    where p.id = v_project
      and (p.created_by_organisation_id = v_org
           or exists (select 1 from public.tenders t where t.project_id = p.id and t.status <> 'DRAFT'))
  ) then
    raise exception 'Project not found.';
  end if;

  begin
    insert into public.tenders (project_id, head_contractor_id, status, opens_at, closes_at)
    values (v_project, v_org, 'DRAFT', v_opens, v_closes)
    returning id into v_tender;
  exception when unique_violation then
    raise exception 'Your company already has a tender for this project.';
  end;

  insert into public.tender_private_details (tender_id, estimated_budget, created_by_user_id)
  values (v_tender, p_budget, auth.uid());
  return v_tender;
end;
$$;

create function public.update_draft_tender(
  p_tender_id uuid, p_opens timestamp, p_closes timestamp, p_budget bigint
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_own_draft(p_tender_id);
  v_opens  timestamptz := p_opens at time zone 'Australia/Melbourne';
  v_closes timestamptz := p_closes at time zone 'Australia/Melbourne';
begin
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

create function public.delete_draft_tender(p_tender_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin_organisation();
  perform public.require_own_draft(p_tender_id);
  -- Packages and private details are removed with it ("on delete cascade").
  delete from public.tenders where id = p_tender_id;
exception when foreign_key_violation then
  raise exception 'This tender has documents or other records, so it cannot be deleted.';
end;
$$;

create function public.update_project(
  p_project_id uuid, p_name text, p_description text, p_suburb text,
  p_state public.australian_state, p_category public.project_category,
  p_value_min bigint, p_value_max bigint
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  perform 1 from public.projects
  where id = p_project_id and created_by_organisation_id = v_org
  for update;
  if not found then
    raise exception 'Only the company that created this project can edit it.';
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

-- Add a package (p_package_id null) or change one.
create function public.save_package(
  p_tender_id uuid, p_package_id uuid, p_name text, p_trade public.trade,
  p_description text, p_quote_due timestamp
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

create function public.delete_package(p_tender_id uuid, p_package_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_own_draft(p_tender_id);
  delete from public.trade_packages where id = p_package_id and tender_id = p_tender_id;
  if not found then
    raise exception 'Trade package not found.';
  end if;
exception when foreign_key_violation then
  raise exception 'This package has documents or other records, so it cannot be deleted.';
end;
$$;

-- By default every role may run a new function: remove that, give back what is needed.
revoke all on function
  public.my_head_contractor_id(),
  public.require_head_contractor(),
  public.require_own_draft(uuid),
  public.create_tender(timestamp, timestamp, bigint, uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint),
  public.update_draft_tender(uuid, timestamp, timestamp, bigint),
  public.delete_draft_tender(uuid),
  public.update_project(uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint),
  public.save_package(uuid, uuid, text, public.trade, text, timestamp),
  public.delete_package(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.my_head_contractor_id(),   -- the read policies call it as the signed-in user
  public.create_tender(timestamp, timestamp, bigint, uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint),
  public.update_draft_tender(uuid, timestamp, timestamp, bigint),
  public.delete_draft_tender(uuid),
  public.update_project(uuid, text, text, text, public.australian_state, public.project_category, bigint, bigint),
  public.save_package(uuid, uuid, text, public.trade, text, timestamp),
  public.delete_package(uuid, uuid)
  to authenticated;
