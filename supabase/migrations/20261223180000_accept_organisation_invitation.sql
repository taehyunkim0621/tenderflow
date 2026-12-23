-- Lets someone who already has a login, but no company (they were removed), accept an invite.
--
-- A new person joins through the signup trigger. That only runs when a login is created, so
-- without this a removed member could never come back with the same email.
-- A login still belongs to at most ONE company: nobody who has one can be moved.

create function public.accept_organisation_invitation(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user       uuid := auth.uid();
  v_email      text;
  v_invitation public.organisation_invitations;
begin
  if v_user is null then
    raise exception 'You are not signed in.';
  end if;
  if exists (select 1 from public.users where id = v_user) then
    raise exception 'You already belong to a company.';
  end if;
  -- The email of the login itself, never one sent by the browser.
  select lower(email) into v_email from auth.users where id = v_user;

  select * into v_invitation
  from public.organisation_invitations i
  where i.token_hash = sha256(convert_to(p_token, 'UTF8'))
  for update;

  if not found
     or v_invitation.accepted_at is not null
     or v_invitation.revoked_at is not null
     or v_invitation.expires_at <= now()
     or v_invitation.email is distinct from v_email then
    raise exception 'This invite link is not valid.';
  end if;

  insert into public.users (id, organisation_id, role)
  values (v_user, v_invitation.organisation_id, 'MEMBER');
  update public.organisation_invitations
  set accepted_at = now(), accepted_by = v_user
  where id = v_invitation.id;
end;
$$;

revoke all on function public.accept_organisation_invitation(text) from public, anon;
grant execute on function public.accept_organisation_invitation(text) to authenticated;
