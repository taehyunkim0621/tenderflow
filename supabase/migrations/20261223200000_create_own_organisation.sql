-- Lets someone who has a login but no company (they were removed) start their own.
--
-- This is the second half of signup (see handle_new_user): a new SUBCONTRACTOR company
-- with the caller as its ADMIN. Anyone who already belongs to a company is refused.

create function public.create_own_organisation(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(p_name);
  v_org  uuid;
begin
  if v_user is null then
    raise exception 'You are not signed in.';
  end if;
  if exists (select 1 from public.users where id = v_user) then
    raise exception 'You already belong to a company.';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 200 then
    raise exception 'Enter a company name of up to 200 characters.';
  end if;

  -- The type is fixed here, never taken from the request.
  insert into public.organisations (name, type)
  values (v_name, 'SUBCONTRACTOR')
  returning id into v_org;
  -- users.id is the primary key, so two clicks at once cannot create two companies:
  -- the second fails here and its new organisation is rolled back with it.
  insert into public.users (id, organisation_id, role) values (v_user, v_org, 'ADMIN');
end;
$$;

revoke all on function public.create_own_organisation(text) from public, anon;
grant execute on function public.create_own_organisation(text) to authenticated;
