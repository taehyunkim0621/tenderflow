-- Iteration 3, feature 5: database messages use the words on screen ("outcome",
-- "successful"). Only the messages change. "create or replace" keeps who may run them.

create or replace function public.keep_tender_with_result_closed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tender_results r where r.tender_id = old.id) then
    raise exception 'This tender has a recorded outcome, so it cannot be extended or cancelled.';
  end if;
  return new;
end;
$$;

create or replace function public.require_decidable_tender(p_tender_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders;
begin
  perform public.require_admin_organisation();
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if not (v_tender.status = 'CLOSED'
          or (v_tender.status = 'OPEN' and v_tender.closes_at <= now())) then
    raise exception 'An outcome can only be recorded on a closed tender that is not cancelled.';
  end if;
  return v_tender;
end;
$$;

create or replace function public.set_tender_result(
  p_tender_id uuid, p_result public.tender_outcome, p_seen public.tender_outcome default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_decidable_tender(p_tender_id);
begin
  if (select r.result from public.tender_results r where r.tender_id = v_tender.id)
     is distinct from p_seen then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if p_result is not distinct from p_seen then
    return;
  end if;
  if public.tender_result_is_told(v_tender.id) then
    raise exception 'Companies have already been told, so the outcome cannot be changed.';
  end if;

  if p_result is null then
    delete from public.tender_results where tender_id = v_tender.id;
  else
    insert into public.tender_results (tender_id, result, recorded_by_user_id)
    values (v_tender.id, p_result, auth.uid())
    on conflict (tender_id) do update set
      result = excluded.result, recorded_by_user_id = excluded.recorded_by_user_id,
      recorded_at = now();
  end if;
end;
$$;

create or replace function public.award_package(
  p_trade_package_id uuid, p_quote_id uuid, p_amount numeric default null,
  p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders;
  v_quote  public.quotes;
  v_status public.award_status := 'AWARDED';
  v_id     uuid;
begin
  v_tender := public.require_decidable_tender(
    (select p.tender_id from public.trade_packages p where p.id = p_trade_package_id));

  if not exists (select 1 from public.tender_results r
                 where r.tender_id = v_tender.id and r.result = 'WON') then
    raise exception 'Record a successful outcome first.';
  end if;
  if exists (select 1 from public.awards a
             where a.trade_package_id = p_trade_package_id
               and a.status in ('AWAITING_ACCEPTANCE', 'AWARDED')) then
    raise exception 'This package has already been awarded. Reload the page.';
  end if;

  select * into v_quote from public.quotes q
  where q.id = p_quote_id and q.trade_package_id = p_trade_package_id and q.status <> 'DRAFT';
  if not found then
    raise exception 'Quote not found.';
  end if;
  if v_quote.status <> 'SUBMITTED' or exists (
    select 1 from public.quotes q
    where q.organisation_id = v_quote.organisation_id
      and q.trade_package_id = p_trade_package_id
      and q.status = 'SUBMITTED' and q.submitted_at > v_quote.submitted_at) then
    raise exception 'That quote has been replaced or withdrawn. Reload the page.';
  end if;
  if v_quote.amount is null and (p_amount is null or p_amount <= 0) then
    raise exception 'This quote has no amount. Type the price from its files.';
  end if;

  -- An addendum for this package, issued after the company last stood by its price.
  if exists (
    select 1 from public.addenda a
    where a.tender_id = v_tender.id
      -- greatest() ignores an empty confirmed_at.
      and a.issued_at > greatest(v_quote.submitted_at, v_quote.confirmed_at)
      and (not exists (select 1 from public.addendum_packages ap where ap.addendum_id = a.id)
           or exists (select 1 from public.addendum_packages ap
                      where ap.addendum_id = a.id
                        and ap.trade_package_id = p_trade_package_id))) then
    v_status := 'AWAITING_ACCEPTANCE';
  end if;

  insert into public.awards
    (trade_package_id, quote_id, amount, status, private_reason, awarded_by_user_id)
  values (p_trade_package_id, p_quote_id, coalesce(v_quote.amount, p_amount), v_status,
          nullif(btrim(p_reason), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
