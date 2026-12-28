-- Iteration 2, feature 5 (part 3): a head contractor invites subcontractors to a package.
-- See docs/iteration-2/05-directory-and-invitations.md

-- Which colleague sent it. Empty for the sample invitations.
alter table public.package_invitations
  add column invited_by_user_id uuid references public.users (id) on delete set null;
create index package_invitations_invited_by_idx on public.package_invitations (invited_by_user_id);

-- Returns how many NEW invitations were made (companies already invited are skipped).
create function public.invite_to_package(
  p_tender_id uuid, p_package_id uuid, p_organisation_ids uuid[]
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_tender public.tenders;
  v_count  integer;
begin
  -- "for update": the tender cannot be closed or cancelled while we invite.
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = v_org
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if not (v_tender.status = 'OPEN' and v_tender.closes_at > now()) then
    raise exception 'Invitations can only be sent while the tender is published and not closed.';
  end if;
  if not exists (select 1 from public.trade_packages p
                 where p.id = p_package_id and p.tender_id = v_tender.id and p.quote_due_at > now()) then
    raise exception 'This package is no longer taking quotes.';
  end if;
  if coalesce(cardinality(p_organisation_ids), 0) not between 1 and 50 then
    raise exception 'Choose between 1 and 50 companies.';
  end if;
  -- Only companies that put themselves in the directory, not any id someone sends.
  if exists (select 1 from unnest(p_organisation_ids) as wanted
             where not exists (select 1 from public.subcontractor_profiles s
                               where s.organisation_id = wanted and s.listed)) then
    raise exception 'One of those companies is no longer listed. Reload the page.';
  end if;

  insert into public.package_invitations (organisation_id, trade_package_id, invited_by_user_id)
  select distinct wanted, p_package_id, auth.uid() from unnest(p_organisation_ids) as wanted
  on conflict (organisation_id, trade_package_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Who has been invited to the packages of one of your own tenders. Head contractors cannot
-- read package_invitations directly.
create function public.list_package_invitations(p_tender_id uuid)
returns table (trade_package_id uuid, organisation_id uuid, company_name text, invited_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    select i.trade_package_id, i.organisation_id, o.name, i.invited_at
    from public.package_invitations i
    join public.trade_packages p on p.id = i.trade_package_id
    join public.tenders t on t.id = p.tender_id
    join public.organisations o on o.id = i.organisation_id
    where t.id = p_tender_id and t.head_contractor_id = v_org
    order by lower(o.name);
end;
$$;

revoke all on function public.invite_to_package(uuid, uuid, uuid[]), public.list_package_invitations(uuid)
  from public, anon, authenticated;
grant execute on function public.invite_to_package(uuid, uuid, uuid[]), public.list_package_invitations(uuid)
  to authenticated;
