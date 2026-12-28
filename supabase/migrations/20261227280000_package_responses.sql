-- Iteration 2, feature 6: a head contractor sees who responded to their packages.
-- See docs/iteration-2/06-responses.md
--
-- One row per company per package that was invited (and not cancelled) or has a tracking row.
-- Head contractors still have no access to the tracking or quote tables: only what is
-- selected here ever reaches them. No quote is read.
create function public.list_package_responses(p_tender_id uuid)
returns table (
  trade_package_id uuid,
  organisation_id uuid,
  company_name text,
  status public.package_tracking_status,   -- null = invited, no response yet
  invited boolean,
  status_changed_at timestamptz,
  not_quoting_reason public.not_quoting_reason,
  email text,                              -- directory contact details, only if listed
  phone text
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    with packages as (
      select p.id from public.trade_packages p
      join public.tenders t on t.id = p.tender_id
      where t.id = p_tender_id and t.head_contractor_id = v_org and t.status <> 'DRAFT'
    ),
    invited as (
      select i.trade_package_id as package, i.organisation_id as org
      from public.package_invitations i
      where i.cancelled_at is null and i.trade_package_id in (select id from packages)
    ),
    tracked as (
      select k.trade_package_id as package, k.organisation_id as org,
             k.status, k.updated_at, k.not_quoting_reason
      from public.package_trackings k
      where k.trade_package_id in (select id from packages)
    )
    -- "full join": companies on either side, each appearing once.
    select package, org, o.name, r.status, i.org is not null, r.updated_at,
           r.not_quoting_reason, s.email, s.phone
    from invited i
    full join tracked r using (package, org)
    join public.organisations o on o.id = org
    left join public.subcontractor_profiles s on s.organisation_id = org and s.listed
    order by lower(o.name);
end;
$$;

revoke all on function public.list_package_responses(uuid) from public, anon, authenticated;
grant execute on function public.list_package_responses(uuid) to authenticated;
