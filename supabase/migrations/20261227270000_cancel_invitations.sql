-- Iteration 2, feature 5 (part 4): sent invitations can be listed and cancelled.
-- See docs/iteration-2/05-directory-and-invitations.md

-- Empty = the invitation stands. Kept when cancelled, as a record of who was asked.
alter table public.package_invitations add column cancelled_at timestamptz;

-- A cancelled invitation is invisible to the company. Everything that asks "am I invited?"
-- reads this table as that company, including the rule that lets an invited company
-- decline, so this one change covers them all.
drop policy "organisation reads its own invitations" on public.package_invitations;
create policy "organisation reads its own invitations"
  on public.package_invitations for select to authenticated
  using (
    cancelled_at is null
    and organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid()))
  );

-- As before, except that inviting a company again revives a cancelled invitation.
create or replace function public.invite_to_package(
  p_tender_id uuid, p_package_id uuid, p_organisation_ids uuid[]
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_tender public.tenders;
  v_count  integer;
begin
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
  if exists (select 1 from unnest(p_organisation_ids) as wanted
             where not exists (select 1 from public.subcontractor_profiles s
                               where s.organisation_id = wanted and s.listed)) then
    raise exception 'One of those companies is no longer listed. Reload the page.';
  end if;

  insert into public.package_invitations as i (organisation_id, trade_package_id, invited_by_user_id)
  select distinct wanted, p_package_id, auth.uid() from unnest(p_organisation_ids) as wanted
  on conflict (organisation_id, trade_package_id) do update
    set cancelled_at = null, invited_at = now(), invited_by_user_id = auth.uid()
    where i.cancelled_at is not null;   -- a standing invitation is left alone
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.cancel_invitation(
  p_tender_id uuid, p_package_id uuid, p_organisation_id uuid
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_tender public.tenders;
begin
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = v_org
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if not (v_tender.status = 'OPEN' and v_tender.closes_at > now()) then
    raise exception 'Invitations can only be cancelled while the tender is open.';
  end if;
  update public.package_invitations i set cancelled_at = now()
  from public.trade_packages p
  where p.id = i.trade_package_id and p.tender_id = v_tender.id
    and i.trade_package_id = p_package_id and i.organisation_id = p_organisation_id
    and i.cancelled_at is null;
  if not found then
    raise exception 'That invitation was already cancelled.';
  end if;
end;
$$;

-- More columns than before, so the function has to be dropped and made again.
drop function public.list_package_invitations(uuid);
create function public.list_package_invitations(p_tender_id uuid)
returns table (
  trade_package_id uuid, organisation_id uuid, company_name text,
  invited_at timestamptz, invited_by_user_id uuid, cancelled_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    select i.trade_package_id, i.organisation_id, o.name, i.invited_at, i.invited_by_user_id, i.cancelled_at
    from public.package_invitations i
    join public.trade_packages p on p.id = i.trade_package_id
    join public.tenders t on t.id = p.tender_id
    join public.organisations o on o.id = i.organisation_id
    where t.id = p_tender_id and t.head_contractor_id = v_org
    order by (i.cancelled_at is not null), lower(o.name);
end;
$$;

revoke all on function public.cancel_invitation(uuid, uuid, uuid), public.list_package_invitations(uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_invitation(uuid, uuid, uuid), public.list_package_invitations(uuid)
  to authenticated;
