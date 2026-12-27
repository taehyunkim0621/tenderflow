-- Iteration 2, feature 1: head contractor accounts.
-- See docs/iteration-2/01-head-contractor-accounts.md

-- ---------------------------------------------------------------------------
-- 1. Invites and member removal work for admins of BOTH kinds of company
-- ---------------------------------------------------------------------------
create or replace function public.require_admin_organisation()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select u.organisation_id into v_org
  from public.users u
  where u.id = auth.uid() and u.role = 'ADMIN';
  if v_org is null then
    raise exception 'Only an admin of your company can do that.';
  end if;
  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Approving a head contractor, run BY THE OWNER once the business is checked
--
--    The person signs up as normal (which makes an empty subcontractor company); this
--    moves their account to a head contractor company and deletes the empty one.
--    Give EITHER a new company name OR an existing head contractor that has no users:
--
--      select public.make_head_contractor('jo@builder.example', p_company_name => 'Jo Builders');
--      select public.make_head_contractor('jo@builder.example', p_existing_company => '1000...');
-- ---------------------------------------------------------------------------
create function public.make_head_contractor(
  p_email            text,
  p_company_name     text default null,
  p_existing_company uuid default null
)
returns uuid          -- the head contractor company's id
language plpgsql
set search_path = ''
as $$
declare
  v_user   uuid;
  v_old    public.organisations;
  v_target uuid := p_existing_company;
begin
  if (p_company_name is null) = (p_existing_company is null) then
    raise exception 'Give either a new company name or an existing company, not both.';
  end if;

  select u.id into v_user
  from auth.users a
  join public.users u on u.id = a.id
  where lower(a.email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'No TenderFlow account with a company has that email.';
  end if;

  -- "for update" stops anything new being attached to the old company while we check it.
  select o.* into v_old
  from public.organisations o
  join public.users u on u.organisation_id = o.id
  where u.id = v_user
  for update of o;

  if v_old.type <> 'SUBCONTRACTOR' then
    raise exception 'That account already belongs to a head contractor.';
  end if;
  if exists (select 1 from public.users where organisation_id = v_old.id and id <> v_user) then
    raise exception 'That company has other members.';
  end if;
  if exists (select 1 from public.watchlist_items where organisation_id = v_old.id)
     or exists (select 1 from public.package_trackings where organisation_id = v_old.id)
     or exists (select 1 from public.package_invitations where organisation_id = v_old.id) then
    -- (quotes always have a tracking row, so this covers them too)
    raise exception 'That company already has subcontractor activity. Use a fresh account.';
  end if;

  if p_existing_company is null then
    insert into public.organisations (name, type)
    values (btrim(p_company_name), 'HEAD_CONTRACTOR')
    returning id into v_target;
  else
    perform 1 from public.organisations
    where id = v_target and type = 'HEAD_CONTRACTOR'
    for update;
    if not found then
      raise exception 'That is not a head contractor company.';
    end if;
    if exists (select 1 from public.users where organisation_id = v_target) then
      raise exception 'That company already has users. Its admin can invite this person.';
    end if;
  end if;

  update public.users set organisation_id = v_target, role = 'ADMIN' where id = v_user;
  delete from public.organisations where id = v_old.id;
  return v_target;
end;
$$;

-- Nobody who comes through the API may run this, not even with the secret key.
revoke all on function public.make_head_contractor(text, text, uuid)
  from public, anon, authenticated, service_role;
