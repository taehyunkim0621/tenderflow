-- Iteration 3, feature 6: each rating can carry a written review.
-- See docs/iteration-3/06-subcontractor-records.md

alter table public.award_ratings
  add column comment text check (char_length(comment) <= 1000);

drop function public.set_award_rating(uuid, integer, integer);
-- More columns than before, so the function has to be dropped and made again.
drop function public.list_company_history(uuid);

create function public.list_company_history(p_company uuid)
returns table (
  tender_id uuid, project_name text, trade_package_id uuid, package_name text,
  invited boolean, status public.package_tracking_status,
  not_quoting_reason public.not_quoting_reason,
  quoted boolean, amount numeric, result text, last_at timestamptz,
  award_id uuid, rating smallint, review text, reviewed_at timestamptz, reviewed_by text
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
           case when own.status = 'AWARDED' then g.rating end,
           case when own.status = 'AWARDED' then g.comment end,
           case when own.status = 'AWARDED' then g.set_at end,
           case when own.status = 'AWARDED' then u.email::text end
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
    left join auth.users u on u.id = g.set_by_user_id
    where d.organisation_id = p_company
    order by d.last_at desc, p.name;
end;
$$;

-- p_rating null = delete the review. p_seen_at = when the review on the page was saved
-- (null = there was none), so a colleague's words are not overwritten unseen.
create function public.set_award_review(
  p_award_id uuid, p_rating integer, p_comment text default null,
  p_seen_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_status public.award_status;
begin
  -- Locks the award, so two people reviewing take turns and it cannot be withdrawn meanwhile.
  select a.status into v_status from public.awards a
  join public.trade_packages p on p.id = a.trade_package_id
  join public.tenders t on t.id = p.tender_id
  where a.id = p_award_id and t.head_contractor_id = v_org
  for update of a;
  if not found then
    raise exception 'Award not found.';
  end if;
  if (select g.set_at from public.award_ratings g where g.award_id = p_award_id)
     is distinct from p_seen_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  if p_rating is null then
    delete from public.award_ratings where award_id = p_award_id;
    return;
  end if;
  if p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5.';
  end if;
  if char_length(btrim(p_comment)) > 1000 then
    raise exception 'Keep the review to 1000 characters.';
  end if;
  if v_status <> 'AWARDED' then
    raise exception 'Only an accepted award can be rated.';
  end if;

  insert into public.award_ratings (award_id, rating, comment, set_by_user_id)
  values (p_award_id, p_rating, nullif(btrim(p_comment), ''), auth.uid())
  on conflict (award_id) do update set
    rating = excluded.rating, comment = excluded.comment,
    set_by_user_id = excluded.set_by_user_id, set_at = now();
end;
$$;

revoke all on function
  public.list_company_history(uuid),
  public.set_award_review(uuid, integer, text, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.list_company_history(uuid),
  public.set_award_review(uuid, integer, text, timestamptz)
  to authenticated;
