-- "My price still stands": a subcontractor confirms a submitted quote after an addendum,
-- without sending it again. The amount and files do not change.

-- Empty = never confirmed. It covers every addendum issued up to that moment, so a later
-- addendum asks again. (Users may only write amount and notes, so not this column.)
alter table public.quotes add column confirmed_at timestamptz;

-- p_addendum_ids = the addenda the page showed, so one issued since is not covered unseen.
create function public.confirm_quote(p_quote_id uuid, p_addendum_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org_id   uuid;
  v_status   public.package_tracking_status;
  v_quote    public.quotes;
  v_tender   uuid;
begin
  select u.organisation_id into v_org_id from public.users u where u.id = auth.uid();
  if v_org_id is null then
    raise exception 'You are not signed in.';
  end if;
  select * into v_quote from public.quotes q
  where q.id = p_quote_id and q.organisation_id = v_org_id;
  if not found then
    raise exception 'Quote not found.';
  end if;

  -- The same first lock as the other quote functions.
  select t.status into v_status from public.package_trackings t
  where t.organisation_id = v_org_id and t.trade_package_id = v_quote.trade_package_id
  for update;
  -- Holds off an addendum being issued until this is saved.
  select t.id into v_tender from public.tenders t
  join public.trade_packages p on p.tender_id = t.id
  where p.id = v_quote.trade_package_id
  for share of t;
  select * into v_quote from public.quotes q where q.id = p_quote_id for update;

  if not public.package_accepts_responses(v_quote.trade_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;
  if v_status is null or v_status not in ('QUOTING', 'QUOTED') then
    raise exception 'Set this package back to Quoting first.';
  end if;
  if v_quote.status <> 'SUBMITTED' or exists (
    select 1 from public.quotes q
    where q.organisation_id = v_org_id and q.trade_package_id = v_quote.trade_package_id
      and q.status = 'SUBMITTED' and q.submitted_at > v_quote.submitted_at) then
    raise exception 'Only your current quote can be confirmed.';
  end if;
  if exists (
    select 1 from public.addenda a
    where a.tender_id = v_tender and a.issued_at > v_quote.submitted_at
      and (not exists (select 1 from public.addendum_packages ap where ap.addendum_id = a.id)
           or exists (select 1 from public.addendum_packages ap
                      where ap.addendum_id = a.id
                        and ap.trade_package_id = v_quote.trade_package_id))
      and a.id <> all (coalesce(p_addendum_ids, '{}'))) then
    raise exception 'Another addendum has been issued. Reload the page and read it first.';
  end if;

  update public.quotes set confirmed_at = now() where id = v_quote.id;
end;
$$;
revoke all on function public.confirm_quote(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.confirm_quote(uuid, uuid[]) to authenticated;

-- The head contractor's list now says when a quote was confirmed (more columns: recreate).
drop function public.list_package_quotes(uuid);
create function public.list_package_quotes(p_tender_id uuid)
returns table (
  trade_package_id uuid, organisation_id uuid, company_name text, quote_id uuid,
  status public.quote_status, amount numeric, submitted_at timestamptz,
  withdrawn_at timestamptz, attachments jsonb, confirmed_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    select q.trade_package_id, q.organisation_id, o.name, q.id, q.status, q.amount,
           q.submitted_at, q.withdrawn_at,
           coalesce((select jsonb_agg(jsonb_build_object(
                       'id', a.id, 'fileName', a.file_name, 'sizeBytes', a.size_bytes)
                       order by a.uploaded_at)
                     from public.quote_attachments a where a.quote_id = q.id), '[]'),
           q.confirmed_at
    from public.quotes q
    join public.trade_packages p on p.id = q.trade_package_id
    join public.tenders t on t.id = p.tender_id
    join public.organisations o on o.id = q.organisation_id
    where t.id = p_tender_id and t.head_contractor_id = v_org and t.status <> 'DRAFT'
      and q.status <> 'DRAFT'
    order by q.submitted_at desc;
end;
$$;
revoke all on function public.list_package_quotes(uuid) from public, anon, authenticated;
grant execute on function public.list_package_quotes(uuid) to authenticated;
