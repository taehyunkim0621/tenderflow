-- Iteration 3, feature 6 (part 1): a head contractor's private records on subcontractors.
-- See docs/iteration-3/06-subcontractor-records.md
--
--   head contractor ──< company_ratings >── subcontractor    at most one per pair
--   head contractor ──< company_notes   >── subcontractor    many per pair
--
-- History is NOT stored: functions work it out from invitations, tracking, quotes and awards.
-- Subcontractors can read none of this.

create table public.company_ratings (
  head_contractor_id uuid not null references public.organisations (id) on delete cascade,
  subcontractor_id   uuid not null references public.organisations (id) on delete cascade,
  rating             smallint not null check (rating between 1 and 5),
  set_by_user_id     uuid references public.users (id) on delete set null,
  set_at             timestamptz not null default now(),
  primary key (head_contractor_id, subcontractor_id)
);
create index company_ratings_subcontractor_idx on public.company_ratings (subcontractor_id);
create index company_ratings_user_idx on public.company_ratings (set_by_user_id);

create table public.company_notes (
  id                 uuid primary key default gen_random_uuid(),
  head_contractor_id uuid not null references public.organisations (id) on delete cascade,
  subcontractor_id   uuid not null references public.organisations (id) on delete cascade,
  body               text not null check (char_length(btrim(body)) between 1 and 2000),
  author_user_id     uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now()
);
create index company_notes_pair_idx on public.company_notes (head_contractor_id, subcontractor_id);
create index company_notes_subcontractor_idx on public.company_notes (subcontractor_id);
create index company_notes_author_idx on public.company_notes (author_user_id);

-- Only the head contractor who wrote them reads. Writes happen only through the functions.
alter table public.company_ratings enable row level security;
revoke all on public.company_ratings from anon, authenticated;
grant select on public.company_ratings to authenticated;
create policy "head contractors read their own ratings"
  on public.company_ratings for select to authenticated
  using (head_contractor_id = (select public.my_head_contractor_id()));

alter table public.company_notes enable row level security;
revoke all on public.company_notes from anon, authenticated;
grant select on public.company_notes to authenticated;
create policy "head contractors read their own notes"
  on public.company_notes for select to authenticated
  using (head_contractor_id = (select public.my_head_contractor_id()));

-- ---------------------------------------------------------------------------
-- Helpers (nobody can call these directly)
-- ---------------------------------------------------------------------------

-- "Dealings": one row per company per package of this head contractor's published tenders,
-- where the company was invited (and not cancelled) or has responded.
create function public.company_dealings(p_head uuid)
returns table (
  organisation_id uuid, trade_package_id uuid, invited boolean,
  status public.package_tracking_status, not_quoting_reason public.not_quoting_reason,
  last_at timestamptz
)
language sql stable set search_path = '' as $$
  with packages as (
    select p.id from public.trade_packages p
    join public.tenders t on t.id = p.tender_id
    where t.head_contractor_id = p_head and t.status <> 'DRAFT'
  ),
  invited as (
    select i.trade_package_id as package, i.organisation_id as org, i.invited_at
    from public.package_invitations i
    where i.cancelled_at is null and i.trade_package_id in (select id from packages)
  ),
  tracked as (
    select k.trade_package_id as package, k.organisation_id as org,
           k.status, k.not_quoting_reason, k.updated_at
    from public.package_trackings k
    where k.trade_package_id in (select id from packages)
  )
  select org, package, i.package is not null, r.status, r.not_quoting_reason,
         greatest(i.invited_at, r.updated_at)
  from invited i full join tracked r using (package, org)
$$;

create function public.has_accepted_award(p_head uuid, p_company uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.awards a
    join public.quotes q on q.id = a.quote_id
    join public.trade_packages p on p.id = a.trade_package_id
    join public.tenders t on t.id = p.tender_id
    where t.head_contractor_id = p_head and q.organisation_id = p_company
      and a.status = 'AWARDED')
$$;

-- The caller's head contractor, if this company has a page for them: listed in the
-- directory, dealt with, or already rated or noted. Otherwise stop.
create function public.require_company_page(p_company uuid)
returns uuid language plpgsql stable set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  if not exists (
    select 1 from public.organisations o
    where o.id = p_company and o.type = 'SUBCONTRACTOR'
      and (exists (select 1 from public.subcontractor_profiles s
                   where s.organisation_id = o.id and s.listed)
        or exists (select 1 from public.company_dealings(v_org) d where d.organisation_id = o.id)
        or exists (select 1 from public.company_notes n
                   where n.head_contractor_id = v_org and n.subcontractor_id = o.id)
        or exists (select 1 from public.company_ratings r
                   where r.head_contractor_id = v_org and r.subcontractor_id = o.id))) then
    raise exception 'Company not found.';
  end if;
  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

create function public.list_my_subcontractors()
returns table (
  organisation_id uuid, name text, trades text[], states text[], rating smallint,
  packages bigint, awards bigint, last_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    with companies as (
      select d.organisation_id as id, count(*) as packages, max(d.last_at) as last_at
      from public.company_dealings(v_org) d
      group by d.organisation_id
    )
    select o.id, o.name, coalesce(s.trades::text[], '{}'), coalesce(s.states::text[], '{}'),
           r.rating, c.packages,
           (select count(*) from public.awards a
            join public.quotes q on q.id = a.quote_id
            join public.trade_packages p on p.id = a.trade_package_id
            join public.tenders t on t.id = p.tender_id
            where t.head_contractor_id = v_org and q.organisation_id = o.id
              and a.status = 'AWARDED'),
           c.last_at
    from companies c
    join public.organisations o on o.id = c.id
    left join public.subcontractor_profiles s on s.organisation_id = o.id
    left join public.company_ratings r
      on r.head_contractor_id = v_org and r.subcontractor_id = o.id
    order by lower(o.name), o.id;
end;
$$;

-- One company's details and our rating of it.
create function public.get_company_record(p_company uuid)
returns table (
  name text, trades text[], states text[], description text, email text, phone text,
  rating smallint, rated_at timestamptz, rated_by text, can_rate boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_company_page(p_company);
begin
  return query
    select o.name, coalesce(s.trades::text[], '{}'), coalesce(s.states::text[], '{}'),
           -- Profile details: for listed companies, and ones that have dealt with us.
           case when v.shown then s.description end,
           case when v.shown then s.email end,
           case when v.shown then s.phone end,
           r.rating, r.set_at, u.email::text,
           public.has_accepted_award(v_org, o.id)
    from public.organisations o
    left join public.subcontractor_profiles s on s.organisation_id = o.id
    cross join lateral (
      select coalesce(s.listed, false)
        or exists (select 1 from public.company_dealings(v_org) d where d.organisation_id = o.id)
        as shown
    ) v
    left join public.company_ratings r
      on r.head_contractor_id = v_org and r.subcontractor_id = o.id
    left join auth.users u on u.id = r.set_by_user_id
    where o.id = p_company;
end;
$$;

-- What happened with this company, package by package. Their drafts never appear.
--   result: AWARDED, AWAITING_ACCEPTANCE, DECLINED, WITHDRAWN, NOT_SELECTED, or null
create function public.list_company_history(p_company uuid)
returns table (
  tender_id uuid, project_name text, trade_package_id uuid, package_name text,
  invited boolean, status public.package_tracking_status,
  not_quoting_reason public.not_quoting_reason,
  quoted boolean, amount numeric, result text, last_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_company_page(p_company);
begin
  return query
    select t.id, j.name, p.id, p.name, d.invited, d.status, d.not_quoting_reason,
           q.id is not null, q.amount,
           case
             when own.status is not null then own.status::text
             when q.id is not null and exists (
               select 1 from public.awards a
               where a.trade_package_id = p.id and a.status = 'AWARDED') then 'NOT_SELECTED'
           end,
           d.last_at
    from public.company_dealings(v_org) d
    join public.trade_packages p on p.id = d.trade_package_id
    join public.tenders t on t.id = p.tender_id
    join public.projects j on j.id = t.project_id
    left join lateral (
      select x.id, x.amount from public.quotes x
      where x.organisation_id = p_company and x.trade_package_id = p.id
        and x.status = 'SUBMITTED'
      order by x.submitted_at desc limit 1
    ) q on true
    left join lateral (
      select a.status from public.awards a
      join public.quotes x on x.id = a.quote_id
      where a.trade_package_id = p.id and x.organisation_id = p_company
      order by a.status in ('AWAITING_ACCEPTANCE', 'AWARDED') desc, a.awarded_at desc
      limit 1
    ) own on true
    where d.organisation_id = p_company
    order by d.last_at desc, p.name;
end;
$$;

create function public.list_company_notes(p_company uuid)
returns table (id uuid, body text, author text, created_at timestamptz, can_delete boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_company_page(p_company);
begin
  return query
    select n.id, n.body, u.email::text, n.created_at,
           coalesce(n.author_user_id = auth.uid(), false)
             or exists (select 1 from public.users m
                        where m.id = auth.uid() and m.role = 'ADMIN')
    from public.company_notes n
    left join auth.users u on u.id = n.author_user_id
    where n.head_contractor_id = v_org and n.subcontractor_id = p_company
    order by n.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------

-- p_rating null = clear. p_seen = the rating the page was showing (null = none).
create function public.set_company_rating(
  p_company uuid, p_rating integer, p_seen integer default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_company_page(p_company);
begin
  -- One change at a time for this pair, including the very first rating.
  perform pg_advisory_xact_lock(hashtextextended(v_org::text || p_company::text, 0));
  if (select r.rating from public.company_ratings r
      where r.head_contractor_id = v_org and r.subcontractor_id = p_company)
     is distinct from p_seen then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  if p_rating is null then
    delete from public.company_ratings
    where head_contractor_id = v_org and subcontractor_id = p_company;
    return;
  end if;
  if p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5.';
  end if;
  if not public.has_accepted_award(v_org, p_company) then
    raise exception 'You can rate a company once it has accepted an award from you.';
  end if;

  insert into public.company_ratings
    (head_contractor_id, subcontractor_id, rating, set_by_user_id)
  values (v_org, p_company, p_rating, auth.uid())
  on conflict (head_contractor_id, subcontractor_id) do update set
    rating = excluded.rating, set_by_user_id = excluded.set_by_user_id, set_at = now();
end;
$$;

create function public.add_company_note(p_company uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_company_page(p_company);
begin
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 2000 then
    raise exception 'Write a note of up to 2000 characters.';
  end if;
  insert into public.company_notes (head_contractor_id, subcontractor_id, body, author_user_id)
  values (v_org, p_company, btrim(p_body), auth.uid());
end;
$$;

create function public.delete_company_note(p_note_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_note public.company_notes;
begin
  select * into v_note from public.company_notes n
  where n.id = p_note_id and n.head_contractor_id = v_org;
  if not found then
    raise exception 'Note not found.';
  end if;
  if v_note.author_user_id is distinct from auth.uid() and not exists (
    select 1 from public.users u where u.id = auth.uid() and u.role = 'ADMIN') then
    raise exception 'Only the author or an admin can delete a note.';
  end if;
  delete from public.company_notes where id = v_note.id;
end;
$$;

revoke all on function
  public.company_dealings(uuid),
  public.has_accepted_award(uuid, uuid),
  public.require_company_page(uuid),
  public.list_my_subcontractors(),
  public.get_company_record(uuid),
  public.list_company_history(uuid),
  public.list_company_notes(uuid),
  public.set_company_rating(uuid, integer, integer),
  public.add_company_note(uuid, text),
  public.delete_company_note(uuid)
  from public, anon, authenticated;
grant execute on function
  public.list_my_subcontractors(),
  public.get_company_record(uuid),
  public.list_company_history(uuid),
  public.list_company_notes(uuid),
  public.set_company_rating(uuid, integer, integer),
  public.add_company_note(uuid, text),
  public.delete_company_note(uuid)
  to authenticated;
