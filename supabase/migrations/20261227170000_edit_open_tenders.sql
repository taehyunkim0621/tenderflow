-- Iteration 2, feature 3 (part 2): what can still change while a tender is open.
-- See docs/iteration-2/03-tender-lifecycle.md
--
--   Can change:  contact, private budget, a package's name and scope; packages can be added.
--   Locked:      opening time, trade, project details; packages cannot be removed.
--   (Moving closing and due times later is "extend", a later step.)

-- When a published package's name or scope was last changed, for subcontractors to see.
-- ("updated_at" cannot be used: it moves on any change at all.)
alter table public.trade_packages add column content_updated_at timestamptz;

-- The caller's own tender, locked until the transaction ends, if it can still be edited:
-- a draft, or published and not yet closed.
create function public.require_editable_tender(p_tender_id uuid)
returns public.tenders language plpgsql set search_path = '' as $$
declare v_tender public.tenders;
begin
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if not (v_tender.status = 'DRAFT'
          or (v_tender.status = 'OPEN' and v_tender.closes_at > now())) then
    raise exception 'This tender is closed, so it cannot be changed.';
  end if;
  return v_tender;
end;
$$;

-- "create or replace" keeps the existing permissions. Only the first line of the body and,
-- in save_package, the two rules for published tenders are new.
create or replace function public.set_tender_contact(
  p_tender_id uuid,
  p_seen_updated_at timestamptz,
  p_contact_id uuid default null,
  p_name text default null,
  p_email text default null,
  p_job_title text default null,
  p_phone text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender  public.tenders := public.require_editable_tender(p_tender_id);
  v_contact uuid := p_contact_id;
begin
  if v_tender.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  if v_contact is null then
    insert into public.contacts (organisation_id, name, email, job_title, phone)
    values (v_tender.head_contractor_id, btrim(p_name), btrim(p_email),
            nullif(btrim(p_job_title), ''), nullif(btrim(p_phone), ''))
    returning id into v_contact;
  elsif not exists (select 1 from public.contacts
                    where id = v_contact and organisation_id = v_tender.head_contractor_id) then
    raise exception 'Contact not found.';
  end if;

  update public.tenders set contact_id = v_contact where id = v_tender.id;
end;
$$;

create or replace function public.save_package(
  p_tender_id uuid, p_package_id uuid, p_name text, p_trade public.trade,
  p_description text, p_quote_due timestamp,
  p_seen_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_editable_tender(p_tender_id);
  v_due    timestamptz := p_quote_due at time zone 'Australia/Melbourne';
begin
  if v_tender.status <> 'DRAFT' then
    if p_package_id is not null then
      raise exception 'This tender is published: only a package''s name and scope can change.';
    end if;
    if v_due <= now() then
      raise exception 'The quote due time must be in the future.';
    end if;
  end if;
  if v_due is null or v_due <= v_tender.opens_at then
    raise exception 'Quotes must be due after the tender opens.';
  end if;

  -- (A trigger refuses a due time after the tender closes.)
  if p_package_id is null then
    insert into public.trade_packages (tender_id, name, trade, description, quote_due_at)
    values (v_tender.id, btrim(p_name), p_trade, coalesce(btrim(p_description), ''), v_due);
  else
    if exists (select 1 from public.trade_packages
               where id = p_package_id and tender_id = v_tender.id
                 and updated_at is distinct from p_seen_updated_at) then
      raise exception 'Someone in your company changed this. Reload the page to see it.';
    end if;
    update public.trade_packages
    set name = btrim(p_name), trade = p_trade,
        description = coalesce(btrim(p_description), ''), quote_due_at = v_due
    where id = p_package_id and tender_id = v_tender.id;
    if not found then
      raise exception 'Trade package not found.';
    end if;
  end if;
end;
$$;

-- A published package: name and scope only.
create function public.edit_published_package(
  p_tender_id uuid, p_package_id uuid, p_name text, p_description text,
  p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender  public.tenders := public.require_editable_tender(p_tender_id);
  v_package public.trade_packages;
begin
  if v_tender.status = 'DRAFT' then
    raise exception 'This tender has not been published.';
  end if;
  select * into v_package from public.trade_packages
  where id = p_package_id and tender_id = v_tender.id;
  if not found then
    raise exception 'Trade package not found.';
  end if;
  if v_package.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  -- Nobody can respond any more, so the wording they priced must stay.
  if v_package.quote_due_at <= now() then
    raise exception 'Quotes for this package have closed, so it cannot be changed.';
  end if;
  -- Saving without changing anything must not mark the package "Updated".
  if v_package.name = btrim(p_name)
     and v_package.description = coalesce(btrim(p_description), '') then
    return;
  end if;

  update public.trade_packages
  set name = btrim(p_name), description = coalesce(btrim(p_description), ''),
      content_updated_at = now()
  where id = p_package_id;
end;
$$;

-- The budget of a published tender (a draft saves it together with its dates).
create function public.set_tender_budget(
  p_tender_id uuid, p_budget bigint, p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_editable_tender(p_tender_id);
begin
  if v_tender.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  insert into public.tender_private_details (tender_id, estimated_budget)
  values (v_tender.id, p_budget)
  on conflict (tender_id) do update set estimated_budget = excluded.estimated_budget;
  -- Moves the tender's version on (the trigger sets the real value).
  update public.tenders set updated_at = now() where id = v_tender.id;
end;
$$;

revoke all on function
  public.require_editable_tender(uuid),
  public.edit_published_package(uuid, uuid, text, text, timestamptz),
  public.set_tender_budget(uuid, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.edit_published_package(uuid, uuid, text, text, timestamptz),
  public.set_tender_budget(uuid, bigint, timestamptz)
  to authenticated;
