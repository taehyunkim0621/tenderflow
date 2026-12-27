-- Saving a draft and submitting it were separate requests, so a colleague's change could
-- slip in between: you could submit THEIR amount, or be told "saved" when nothing was.
--
-- save_quote does both in one transaction. The caller says which version of the draft it
-- was looking at (its updated_at, or null for "there was no draft"); if that is no longer
-- the current one, nothing is changed.

alter table public.quotes add column updated_at timestamptz not null default now();

create trigger quotes_set_updated_at before update on public.quotes
  for each row execute function public.set_updated_at();

create function public.save_quote(
  p_trade_package_id uuid,
  p_amount           numeric,
  p_notes            text,
  p_submit           boolean,
  p_seen_updated_at  timestamptz
)
returns void
language plpgsql
security definer      -- needed to lock a QUOTED tracking row, so every rule is checked here
set search_path = ''
as $$
declare
  v_org_id          uuid;
  v_tracking_status public.package_tracking_status;
  v_draft           public.quotes;
begin
  select u.organisation_id into v_org_id
  from public.users u
  where u.id = auth.uid();
  if v_org_id is null then
    raise exception 'You are not signed in.';
  end if;

  -- Wait our turn for this package (the same first lock as submit_quote and withdraw_quote).
  select t.status into v_tracking_status
  from public.package_trackings t
  where t.organisation_id = v_org_id and t.trade_package_id = p_trade_package_id
  for update;

  if not public.package_accepts_responses(p_trade_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;
  if v_tracking_status is null or v_tracking_status not in ('QUOTING', 'QUOTED') then
    raise exception 'Start quoting this package before preparing a quote.';
  end if;

  select * into v_draft
  from public.quotes q
  where q.organisation_id = v_org_id
    and q.trade_package_id = p_trade_package_id
    and q.status = 'DRAFT'
  for update;

  -- "is distinct from" is "<>" that also copes with null (no draft).
  if v_draft.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this draft. Reload the page to see it.';
  end if;

  if v_draft.id is null then
    insert into public.quotes (organisation_id, trade_package_id, amount, notes)
    values (v_org_id, p_trade_package_id, p_amount, p_notes)
    returning * into v_draft;
  else
    update public.quotes set amount = p_amount, notes = p_notes
    where id = v_draft.id;
  end if;

  if p_submit then
    perform public.submit_quote(v_draft.id);
  end if;
end;
$$;

revoke all on function public.save_quote(uuid, numeric, text, boolean, timestamptz) from public, anon;
grant execute on function public.save_quote(uuid, numeric, text, boolean, timestamptz) to authenticated;
