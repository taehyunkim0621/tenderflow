-- Iteration 2, feature 7 (part 1): a head contractor reads submitted quotes.
-- See docs/iteration-2/07-quote-review.md

-- When a quote was withdrawn, so an older quote that becomes current can say so.
alter table public.quotes add column withdrawn_at timestamptz;
-- For existing rows the last change WAS the withdrawal (a withdrawn quote cannot be edited).
update public.quotes set withdrawn_at = updated_at where status = 'WITHDRAWN';

-- A trigger, so withdraw_quote does not have to be rewritten.
create function public.set_quote_withdrawn_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'WITHDRAWN' and old.status <> 'WITHDRAWN' then
    new.withdrawn_at := now();
  end if;
  return new;
end;
$$;
create trigger quotes_set_withdrawn_at before update on public.quotes
  for each row execute function public.set_quote_withdrawn_at();

-- The only way a head contractor reads quotes. They have no access to the table, which also
-- holds drafts and internal notes: only the columns listed here ever reach them.
create function public.list_package_quotes(p_tender_id uuid)
returns table (
  trade_package_id uuid,
  organisation_id uuid,
  company_name text,
  quote_id uuid,
  status public.quote_status,   -- SUBMITTED or WITHDRAWN, never DRAFT
  amount numeric,
  submitted_at timestamptz,
  withdrawn_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    select q.trade_package_id, q.organisation_id, o.name, q.id, q.status, q.amount,
           q.submitted_at, q.withdrawn_at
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
