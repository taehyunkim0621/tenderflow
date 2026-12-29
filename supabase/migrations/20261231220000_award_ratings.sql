-- Iteration 3, feature 6: rate each awarded package, instead of one rating per company.
-- See docs/iteration-3/06-subcontractor-records.md
--
--   awards ──0..1── award_ratings       a company's score is the average, worked out
--
-- company_ratings was never released, so it is dropped rather than converted.

drop function public.set_company_rating(uuid, integer, integer);
drop function public.list_my_subcontractors();
drop function public.get_company_record(uuid);
drop function public.list_company_history(uuid);
drop function public.has_accepted_award(uuid, uuid);
drop table public.company_ratings;

create table public.award_ratings (
  -- The primary key: at most one rating per award.
  award_id       uuid primary key references public.awards (id) on delete cascade,
  rating         smallint not null check (rating between 1 and 5),
  set_by_user_id uuid references public.users (id) on delete set null,
  set_at         timestamptz not null default now()
);
create index award_ratings_user_idx on public.award_ratings (set_by_user_id);

-- Only the head contractor who made the award reads. Writes go through the function below.
alter table public.award_ratings enable row level security;
revoke all on public.award_ratings from anon, authenticated;
grant select on public.award_ratings to authenticated;
create policy "head contractors read their own award ratings"
  on public.award_ratings for select to authenticated
  using (exists (
    select 1 from public.awards a
    join public.trade_packages p on p.id = a.trade_package_id
    join public.tenders t on t.id = p.tender_id
    where a.id = award_ratings.award_id
      and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

-- Average over accepted awards only, so a withdrawn award stops counting.
create function public.company_score(p_head uuid, p_company uuid)
returns table (average numeric, rated bigint)
language sql stable set search_path = '' as $$
  select round(avg(g.rating), 1), count(*)
  from public.award_ratings g
  join public.awards a on a.id = g.award_id
  join public.quotes q on q.id = a.quote_id
  join public.trade_packages p on p.id = a.trade_package_id
  join public.tenders t on t.id = p.tender_id
  where t.head_contractor_id = p_head and q.organisation_id = p_company
    and a.status = 'AWARDED'
$$;

create or replace function public.require_company_page(p_company uuid)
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
                   where n.head_contractor_id = v_org and n.subcontractor_id = o.id))) then
    raise exception 'Company not found.';
  end if;
  return v_org;
end;
$$;

create function public.list_my_subcontractors()
returns table (
  organisation_id uuid, name text, trades text[], states text[], rating numeric, rated bigint,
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
           r.average, coalesce(r.rated, 0), c.packages,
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
    left join lateral public.company_score(v_org, o.id) r on true
    order by lower(o.name), o.id;
end;
$$;

create function public.get_company_record(p_company uuid)
returns table (
  name text, trades text[], states text[], description text, email text, phone text,
  rating numeric, rated bigint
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
           r.average, coalesce(r.rated, 0)
    from public.organisations o
    left join public.subcontractor_profiles s on s.organisation_id = o.id
    cross join lateral (
      select coalesce(s.listed, false)
        or exists (select 1 from public.company_dealings(v_org) d where d.organisation_id = o.id)
        as shown
    ) v
    left join lateral public.company_score(v_org, o.id) r on true
    where o.id = p_company;
end;
$$;

create function public.list_company_history(p_company uuid)
returns table (
  tender_id uuid, project_name text, trade_package_id uuid, package_name text,
  invited boolean, status public.package_tracking_status,
  not_quoting_reason public.not_quoting_reason,
  quoted boolean, amount numeric, result text, last_at timestamptz,
  award_id uuid, rating smallint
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
           d.last_at,
           -- Only an accepted award can be rated.
           case when own.status = 'AWARDED' then own.id end,
           case when own.status = 'AWARDED' then g.rating end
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
      select a.id, a.status from public.awards a
      join public.quotes x on x.id = a.quote_id
      where a.trade_package_id = p.id and x.organisation_id = p_company
      order by a.status in ('AWAITING_ACCEPTANCE', 'AWARDED') desc, a.awarded_at desc
      limit 1
    ) own on true
    left join public.award_ratings g on g.award_id = own.id
    where d.organisation_id = p_company
    order by d.last_at desc, p.name;
end;
$$;

-- p_rating null = clear. p_seen = the rating the page was showing (null = none).
create function public.set_award_rating(
  p_award_id uuid, p_rating integer, p_seen integer default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_status public.award_status;
begin
  -- Locks the award, so two people rating it take turns and it cannot be withdrawn meanwhile.
  select a.status into v_status from public.awards a
  join public.trade_packages p on p.id = a.trade_package_id
  join public.tenders t on t.id = p.tender_id
  where a.id = p_award_id and t.head_contractor_id = v_org
  for update of a;
  if not found then
    raise exception 'Award not found.';
  end if;
  if (select g.rating from public.award_ratings g where g.award_id = p_award_id)
     is distinct from p_seen then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  if p_rating is null then
    delete from public.award_ratings where award_id = p_award_id;
    return;
  end if;
  if p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5.';
  end if;
  if v_status <> 'AWARDED' then
    raise exception 'Only an accepted award can be rated.';
  end if;

  insert into public.award_ratings (award_id, rating, set_by_user_id)
  values (p_award_id, p_rating, auth.uid())
  on conflict (award_id) do update set
    rating = excluded.rating, set_by_user_id = excluded.set_by_user_id, set_at = now();
end;
$$;

-- "create or replace" above kept require_company_page's permissions.
revoke all on function
  public.company_score(uuid, uuid),
  public.list_my_subcontractors(),
  public.get_company_record(uuid),
  public.list_company_history(uuid),
  public.set_award_rating(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function
  public.list_my_subcontractors(),
  public.get_company_record(uuid),
  public.list_company_history(uuid),
  public.set_award_rating(uuid, integer, integer)
  to authenticated;
