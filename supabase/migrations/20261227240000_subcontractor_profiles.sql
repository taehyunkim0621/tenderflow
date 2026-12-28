-- Iteration 2, feature 5 (part 1): a subcontractor's company profile, later shown in the
-- directory. See docs/iteration-2/05-directory-and-invitations.md

-- One row per company, created the first time an admin saves it.
-- "trade[]" is an ARRAY: a list of trades in one column. Good enough for a short, fixed list.
create table public.subcontractor_profiles (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  trades          public.trade[] not null default '{}',
  states          public.australian_state[] not null default '{}',
  description     text check (description is null or char_length(description) <= 500),
  email           text check (email is null or (char_length(email) <= 320 and email ~ '^[^@\s?&]+@[^@\s?&]+$')),
  phone           text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,30}$'),
  listed          boolean not null default false,   -- in the directory only if the company says so
  updated_at      timestamptz not null default now(),
  constraint listed_profiles_are_searchable
    check (not listed or (cardinality(trades) > 0 and cardinality(states) > 0))
);
create trigger subcontractor_profiles_set_updated_at before update on public.subcontractor_profiles
  for each row execute function public.set_updated_at();

-- A company reads its own profile. Head contractors get NO direct access: the directory will
-- be a function that returns only listed companies.
alter table public.subcontractor_profiles enable row level security;
revoke all on public.subcontractor_profiles from anon, authenticated;
grant select on public.subcontractor_profiles to authenticated;
create policy "companies read their own profile"
  on public.subcontractor_profiles for select to authenticated
  using (organisation_id = (select u.organisation_id from public.users u where u.id = (select auth.uid())));

create function public.save_subcontractor_profile(
  p_trades public.trade[],
  p_states public.australian_state[],
  p_description text,
  p_email text,
  p_phone text,
  p_listed boolean,
  p_seen_updated_at timestamptz   -- null = there was no profile yet
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_admin_organisation();
  v_seen   timestamptz;
  v_trades public.trade[] := array(select distinct unnest(coalesce(p_trades, '{}')));
  v_states public.australian_state[] := array(select distinct unnest(coalesce(p_states, '{}')));
begin
  -- Locking the company makes two saves take turns, even before a profile row exists.
  perform 1 from public.organisations where id = v_org and type = 'SUBCONTRACTOR' for update;
  if not found then
    raise exception 'Only a subcontractor has a directory profile.';
  end if;
  select updated_at into v_seen from public.subcontractor_profiles where organisation_id = v_org;
  if v_seen is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if p_listed and (cardinality(v_trades) = 0 or cardinality(v_states) = 0) then
    raise exception 'Choose at least one trade and one state before listing your company.';
  end if;

  insert into public.subcontractor_profiles
    (organisation_id, trades, states, description, email, phone, listed)
  values (v_org, v_trades, v_states, nullif(btrim(p_description), ''), nullif(btrim(p_email), ''),
          nullif(btrim(p_phone), ''), p_listed)
  on conflict (organisation_id) do update set
    trades = excluded.trades, states = excluded.states, description = excluded.description,
    email = excluded.email, phone = excluded.phone, listed = excluded.listed;
end;
$$;

revoke all on function public.save_subcontractor_profile(public.trade[], public.australian_state[], text, text, text, boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_subcontractor_profile(public.trade[], public.australian_state[], text, text, text, boolean, timestamptz)
  to authenticated;
