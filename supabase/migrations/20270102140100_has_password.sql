-- A Google-only account has no password to change, so the account page needs to know. The
-- app cannot read auth.users, so this answers one yes/no about the caller only.
create function public.has_password()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.encrypted_password <> '' from auth.users u where u.id = auth.uid()), false)
$$;

revoke all on function public.has_password() from public, anon;
grant execute on function public.has_password() to authenticated;
