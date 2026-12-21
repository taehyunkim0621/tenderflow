-- Migration 1: organisations, users, signup trigger, row level security
--
-- auth.users  : Supabase's own table; it holds the login identity (email, password hash)
-- users       : TenderFlow's profile for each person (which company, what role)
-- organisations: the company a user belongs to
--
-- One organisation has many users. Each user belongs to exactly one organisation.

-- ---------------------------------------------------------------------------
-- 1. Fixed lists (enums)
-- ---------------------------------------------------------------------------
create type public.organisation_type as enum ('HEAD_CONTRACTOR', 'SUBCONTRACTOR');
create type public.user_role as enum ('ADMIN', 'MEMBER');

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table public.organisations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null
             constraint organisations_name_length check (char_length(trim(name)) between 1 and 200),
  type       public.organisation_type not null,
  created_at timestamptz not null default now()
);

create table public.users (
  -- Same id as the login identity in auth.users. If that login is deleted,
  -- this profile is deleted with it.
  id              uuid primary key references auth.users (id) on delete cascade,
  -- An organisation that still has users cannot be deleted.
  organisation_id uuid not null references public.organisations (id) on delete restrict,
  role            public.user_role not null default 'MEMBER',
  created_at      timestamptz not null default now()
);

-- Postgres does not index foreign keys automatically. We will often ask
-- "which users belong to this organisation?", so index the column.
create index users_organisation_id_idx on public.users (organisation_id);

-- ---------------------------------------------------------------------------
-- 3. Signup trigger: every new login gets a new SUBCONTRACTOR organisation
--    and a users row that makes them its ADMIN.
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_organisation_id uuid;
  company_name        text;
begin
  -- The signup form sends the company name as metadata. Metadata is typed by
  -- the visitor, so it is untrusted: we only ever use it as a company NAME.
  company_name := nullif(trim(new.raw_user_meta_data ->> 'company_name'), '');

  if company_name is null then
    raise exception 'company_name is required to sign up';
  end if;

  -- The type is fixed here, never taken from the request, so nobody can
  -- sign up as a head contractor.
  insert into public.organisations (name, type)
  values (company_name, 'SUBCONTRACTOR')
  returning id into new_organisation_id;

  insert into public.users (id, organisation_id, role)
  values (new.id, new_organisation_id, 'ADMIN');

  return new;
end;
$$;

-- This function is only meant to be fired by the trigger below, not called
-- by people through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 4. Security: two locks on every table
--    Lock 1, GRANT: which kinds of action a role may attempt at all.
--    Lock 2, RLS:   which individual rows that role may touch.
-- ---------------------------------------------------------------------------
alter table public.organisations enable row level security;
alter table public.users         enable row level security;

-- Supabase hands new tables to the API roles by default, so remove that
-- first and then give back only what we want: read-only, signed-in users only.
revoke all on public.organisations from anon, authenticated;
revoke all on public.users         from anon, authenticated;

grant select on public.organisations to authenticated;
grant select on public.users         to authenticated;

-- No insert / update / delete is granted and no policy allows one, so the
-- API cannot change these tables. Only the signup trigger creates rows.
-- (This also means a user cannot promote themselves to ADMIN or switch company.)

-- A signed-in user can read their own profile row, and nobody else's.
create policy "users can read their own row"
  on public.users
  for select
  to authenticated
  using (id = (select auth.uid()));

-- A signed-in user can read every head contractor (tender cards need their
-- names) and their own organisation, but not other subcontractors.
create policy "users can read head contractors and their own organisation"
  on public.organisations
  for select
  to authenticated
  using (
    type = 'HEAD_CONTRACTOR'
    or id = (select organisation_id from public.users where id = (select auth.uid()))
  );
