-- Invite links: colleagues join an existing company, and admins can remove members.
--
-- Not to be confused with package_invitations (a head contractor asking for a quote).
--
-- The link holds a random secret. Only its SHA-256 hash is stored, so reading the table
-- cannot rebuild a link. A link works once, for one email address, for 7 days.
-- Nothing here is written directly by the browser: every change goes through a function
-- that checks who is calling.

create table public.organisation_invitations (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  email           text not null check (email = lower(btrim(email)) and char_length(email) <= 320),
  token_hash      bytea not null unique,
  invited_by      uuid references public.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '7 days',
  accepted_at     timestamptz,
  accepted_by     uuid references public.users (id) on delete set null,
  revoked_at      timestamptz,
  constraint invitation_not_both_used_and_revoked check (accepted_at is null or revoked_at is null)
);

-- At most one unused, uncancelled invite per company and email.
create unique index organisation_invitations_one_pending
  on public.organisation_invitations (organisation_id, email)
  where accepted_at is null and revoked_at is null;
create index organisation_invitations_invited_by_idx  on public.organisation_invitations (invited_by);
create index organisation_invitations_accepted_by_idx on public.organisation_invitations (accepted_by);

alter table public.organisation_invitations enable row level security;
revoke all on public.organisation_invitations from anon, authenticated;
-- Note: token_hash is not in the list, so it cannot be read through the API.
grant select (id, organisation_id, email, created_at, expires_at, accepted_at, revoked_at)
  on public.organisation_invitations to authenticated;

create policy "admins read their organisation's invitations"
  on public.organisation_invitations for select to authenticated
  using (organisation_id = (
    select u.organisation_id from public.users u
    where u.id = (select auth.uid()) and u.role = 'ADMIN'
  ));

-- The caller's organisation, only if they are its ADMIN. Used by the functions below.
create function public.require_admin_organisation()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select u.organisation_id into v_org
  from public.users u
  join public.organisations o on o.id = u.organisation_id
  where u.id = auth.uid() and u.role = 'ADMIN' and o.type = 'SUBCONTRACTOR';
  if v_org is null then
    raise exception 'Only an admin of your company can do that.';
  end if;
  return v_org;
end;
$$;

-- Returns the secret token. This is the only time it exists in readable form.
create function public.create_organisation_invitation(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_org   uuid := public.require_admin_organisation();
  v_email text := lower(btrim(p_email));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+$' or char_length(v_email) > 320 then
    raise exception 'Enter a valid email address.';
  end if;
  if exists (
    select 1 from public.users u join auth.users a on a.id = u.id
    where u.organisation_id = v_org and lower(a.email) = v_email
  ) then
    raise exception 'That person is already in your company.';
  end if;

  -- A new link replaces any earlier unused one for the same person.
  update public.organisation_invitations set revoked_at = now()
  where organisation_id = v_org and email = v_email and accepted_at is null and revoked_at is null;

  insert into public.organisation_invitations (organisation_id, email, token_hash, invited_by)
  values (v_org, v_email, sha256(convert_to(v_token, 'UTF8')), auth.uid());
  return v_token;
end;
$$;

create function public.revoke_organisation_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_admin_organisation();
begin
  update public.organisation_invitations set revoked_at = now()
  where id = p_invitation_id and organisation_id = v_org
    and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'That invite is no longer pending.';
  end if;
end;
$$;

-- For the signup page, before the visitor has an account: whoever holds a working link
-- may see which company and email it is for. No rows = the link does not work.
create function public.get_organisation_invitation(p_token text)
returns table (organisation_name text, email text)
language sql stable security definer set search_path = '' as $$
  select o.name, i.email
  from public.organisation_invitations i
  join public.organisations o on o.id = i.organisation_id
  where i.token_hash = sha256(convert_to(p_token, 'UTF8'))
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

-- The callers' colleagues. (Each user can only read their own row of public.users.)
create function public.list_team_members()
returns table (user_id uuid, email text, role public.user_role, is_you boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, a.email::text, u.role, u.id = auth.uid()
  from public.users u
  join auth.users a on a.id = u.id
  where u.organisation_id = (select organisation_id from public.users where id = auth.uid())
  order by u.created_at, a.email;
$$;

-- Deleting the users row is what takes away access: every rule about company data looks
-- the caller's organisation up there. The login itself is left in place.
create function public.remove_team_member(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_admin_organisation();
begin
  delete from public.users
  where id = p_user_id and organisation_id = v_org and role = 'MEMBER';  -- never an admin
  if not found then
    raise exception 'Only a member of your company can be removed.';
  end if;
end;
$$;

-- Signup: same as before, plus the invite branch.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  new_organisation_id uuid;
  company_name        text;
  invite_token        text;
  invitation          public.organisation_invitations;
begin
  -- Both values come from the visitor, so they are untrusted.
  invite_token := nullif(new.raw_user_meta_data ->> 'invite_token', '');

  if invite_token is not null then
    -- "for update" locks the row, so one link cannot be used twice at the same moment.
    select * into invitation
    from public.organisation_invitations i
    where i.token_hash = sha256(convert_to(invite_token, 'UTF8'))
    for update;

    -- A bad invite stops the signup. It must not quietly create a new company instead.
    if not found
       or invitation.accepted_at is not null
       or invitation.revoked_at is not null
       or invitation.expires_at <= now()
       or invitation.email <> lower(new.email) then
      raise exception 'This invite link is not valid.';
    end if;

    -- Company from the invitation, role fixed: nothing is taken from the request.
    insert into public.users (id, organisation_id, role)
    values (new.id, invitation.organisation_id, 'MEMBER');
    update public.organisation_invitations
    set accepted_at = now(), accepted_by = new.id
    where id = invitation.id;
    return new;
  end if;

  company_name := nullif(trim(new.raw_user_meta_data ->> 'company_name'), '');
  if company_name is null then
    raise exception 'company_name is required to sign up';
  end if;

  insert into public.organisations (name, type)
  values (company_name, 'SUBCONTRACTOR')
  returning id into new_organisation_id;
  insert into public.users (id, organisation_id, role)
  values (new.id, new_organisation_id, 'ADMIN');
  return new;
end;
$$;

-- By default every role may run a new function, so remove that and give back what is needed.
revoke all on function public.require_admin_organisation()           from public, anon, authenticated;
revoke all on function public.create_organisation_invitation(text)   from public, anon;
revoke all on function public.revoke_organisation_invitation(uuid)   from public, anon;
revoke all on function public.get_organisation_invitation(text)      from public;
revoke all on function public.list_team_members()                    from public, anon;
revoke all on function public.remove_team_member(uuid)               from public, anon;
grant execute on function public.create_organisation_invitation(text) to authenticated;
grant execute on function public.revoke_organisation_invitation(uuid) to authenticated;
grant execute on function public.get_organisation_invitation(text)    to anon, authenticated;
grant execute on function public.list_team_members()                  to authenticated;
grant execute on function public.remove_team_member(uuid)             to authenticated;
