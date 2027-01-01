-- Google sign-in gives no company name, so an account may now be made without a company. The
-- app sends such a person to /no-company, where create_own_organisation makes one. Anyone
-- without a company could already do that, so this allows nothing new.
-- See docs/iteration-3/11-google-sign-in.md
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
    return new;   -- no company yet
  end if;

  insert into public.organisations (name, type)
  values (company_name, 'SUBCONTRACTOR')
  returning id into new_organisation_id;
  insert into public.users (id, organisation_id, role)
  values (new.id, new_organisation_id, 'ADMIN');
  return new;
end;
$$;
