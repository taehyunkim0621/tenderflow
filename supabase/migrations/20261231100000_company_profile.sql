-- Iteration 3, feature 3 (part 1): a head contractor's company profile and key people.
-- See docs/iteration-3/03-company-documents.md
--
--   organisations ──0..1── company_profiles
--                 ──<      key_people

-- The organisation id IS the primary key, so a company can have at most one profile.
-- A separate table, not columns on organisations: subcontractors can see a company's name,
-- but never these details.
create table public.company_profiles (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  -- Every field is optional. ABN and ACN are stored as digits only.
  abn        text check (abn ~ '^[0-9]{11}$'),
  acn        text check (acn ~ '^[0-9]{9}$'),
  address    text check (char_length(address) <= 500),
  phone      text check (phone ~ '^\+?[0-9 ()-]{6,30}$'),
  email      text check (char_length(email) <= 320 and email ~ '^[^@\s?&]+@[^@\s?&]+$'),
  directors  text check (char_length(directors) <= 500),
  signatory  text check (char_length(signatory) <= 200),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.key_people (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 200),
  position        text not null check (char_length(btrim(position)) between 1 and 100),
  qualifications  text check (char_length(qualifications) <= 1000),
  experience      text check (char_length(experience) <= 3000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default clock_timestamp()
);
create index key_people_organisation_idx on public.key_people (organisation_id);

-- Only the owning company reads. Writes happen only through the functions below.
alter table public.company_profiles enable row level security;
alter table public.key_people       enable row level security;
revoke all on public.company_profiles, public.key_people from anon, authenticated;
grant select on public.company_profiles, public.key_people to authenticated;
create policy "head contractors read their own profile"
  on public.company_profiles for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own key people"
  on public.key_people for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));

-- p_seen_updated_at is what the form was loaded with (null = there was no profile), so a
-- teammate's newer changes are not silently overwritten. Empty text is stored as null.
create function public.save_company_profile(
  p_abn text, p_acn text, p_address text, p_phone text, p_email text, p_directors text,
  p_signatory text, p_seen_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  -- Two first saves at once: the second waits here, then sees the first one's profile.
  perform 1 from public.organisations o where o.id = v_org for update;
  if (select p.updated_at from public.company_profiles p where p.organisation_id = v_org)
     is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  insert into public.company_profiles as p
    (organisation_id, abn, acn, address, phone, email, directors, signatory)
  values (v_org,
    nullif(regexp_replace(p_abn, '\s', '', 'g'), ''),
    nullif(regexp_replace(p_acn, '\s', '', 'g'), ''),
    nullif(btrim(p_address), ''), nullif(btrim(p_phone), ''), nullif(btrim(p_email), ''),
    nullif(btrim(p_directors), ''), nullif(btrim(p_signatory), ''))
  on conflict (organisation_id) do update set
    abn = excluded.abn, acn = excluded.acn, address = excluded.address,
    phone = excluded.phone, email = excluded.email, directors = excluded.directors,
    signatory = excluded.signatory, updated_at = clock_timestamp();
end;
$$;

-- Add a person (p_person_id null) or change one.
create function public.save_key_person(
  p_name text, p_position text, p_qualifications text default null,
  p_experience text default null, p_person_id uuid default null,
  p_seen_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  if p_person_id is null then
    insert into public.key_people (organisation_id, name, position, qualifications, experience)
    values (v_org, btrim(p_name), btrim(p_position),
            nullif(btrim(p_qualifications), ''), nullif(btrim(p_experience), ''));
    return;
  end if;
  if not exists (select 1 from public.key_people k
                 where k.id = p_person_id and k.organisation_id = v_org) then
    raise exception 'Person not found.';
  end if;
  update public.key_people set
    name = btrim(p_name), position = btrim(p_position),
    qualifications = nullif(btrim(p_qualifications), ''),
    experience = nullif(btrim(p_experience), ''), updated_at = clock_timestamp()
  where id = p_person_id and updated_at = p_seen_updated_at;
  if not found then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
end;
$$;

create function public.delete_key_person(p_person_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  delete from public.key_people k where k.id = p_person_id and k.organisation_id = v_org;
  if not found then
    raise exception 'Person not found.';
  end if;
end;
$$;

revoke all on function
  public.save_company_profile(text, text, text, text, text, text, text, timestamptz),
  public.save_key_person(text, text, text, text, uuid, timestamptz),
  public.delete_key_person(uuid)
  from public, anon, authenticated;
grant execute on function
  public.save_company_profile(text, text, text, text, text, text, text, timestamptz),
  public.save_key_person(text, text, text, text, uuid, timestamptz),
  public.delete_key_person(uuid)
  to authenticated;
