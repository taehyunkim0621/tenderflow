-- Iteration 3, feature 4 (step 1): past projects, and a head contractor's logo and colour.
-- See docs/iteration-3/04-submission-pack.md
--
--   organisations ──0..1── company_profiles (+ brand_colour)
--                 ──0..1── company_logos
--                 ──<      past_projects

-- ---------------------------------------------------------------------------
-- Past projects: finished construction jobs, typed in by the company.
-- ---------------------------------------------------------------------------
create table public.past_projects (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 200),
  client          text check (char_length(client) <= 200),
  location        text check (char_length(location) <= 200),
  value           numeric(14, 2) check (value >= 0),
  year_completed  int check (year_completed between 1900 and 2100),
  description     text check (char_length(description) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default clock_timestamp()
);
create index past_projects_organisation_idx on public.past_projects (organisation_id);

-- ---------------------------------------------------------------------------
-- Brand colour. Null = the template's own colour.
-- ---------------------------------------------------------------------------
alter table public.company_profiles
  add column brand_colour text check (brand_colour ~ '^#[0-9a-f]{6}$');

-- ---------------------------------------------------------------------------
-- The logo. Its own table, with the same file columns as every other stored file, so the
-- same "has our server checked it?" trigger covers it.
-- ---------------------------------------------------------------------------
create table public.company_logos (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  storage_path    text not null unique,
  file_name       text not null,
  content_type    text not null check (content_type in ('image/png', 'image/jpeg')),
  size_bytes      bigint not null check (size_bytes > 0),
  created_at      timestamptz not null default now()
);

-- Uploads that have started but not finished.
create table public.company_logo_uploads (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  storage_path    text not null unique,
  file_name       text not null check (char_length(btrim(file_name)) between 1 and 255
    and public.file_type_for(file_name) in ('image/png', 'image/jpeg') is true),
  created_at      timestamptz not null default now()
);

-- Only the owning company reads. Writes happen only through the functions below.
alter table public.past_projects        enable row level security;
alter table public.company_logos        enable row level security;
alter table public.company_logo_uploads enable row level security;
revoke all on public.past_projects, public.company_logos, public.company_logo_uploads
  from anon, authenticated;
grant select on public.past_projects, public.company_logos, public.company_logo_uploads
  to authenticated;
create policy "head contractors read their own past projects"
  on public.past_projects for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own logo"
  on public.company_logos for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own logo uploads"
  on public.company_logo_uploads for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));

create trigger company_logos_require_checked_file
  before insert on public.company_logos
  for each row execute function public.require_checked_file();

create or replace function public.stored_file_etag(p_path text)
returns text language sql stable security definer set search_path = '' as $$
  select o.metadata ->> 'eTag' from storage.objects o
  where o.bucket_id in ('tender-documents', 'quote-attachments', 'company-documents',
                        'company-logos')
    and o.name = p_path;
$$;

-- ---------------------------------------------------------------------------
-- Logo files: a PRIVATE bucket, PNG or JPEG, up to 2 MB. No SVG (it can contain scripts).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-logos', 'company-logos', false, 2097152, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy "upload a logo that was started"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'company-logos' and exists (
    select 1 from public.company_logo_uploads u where u.storage_path = objects.name));
create policy "read own logo file"
  on storage.objects for select to authenticated
  using (bucket_id = 'company-logos' and (
    exists (select 1 from public.company_logos l where l.storage_path = objects.name)
    or exists (select 1 from public.document_file_removals f where f.storage_path = objects.name)));
create policy "remove logo files waiting to be removed"
  on storage.objects for delete to authenticated
  using (bucket_id = 'company-logos' and exists (
    select 1 from public.document_file_removals f where f.storage_path = objects.name));

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
-- Add a past project (p_project_id null) or change one.
create function public.save_past_project(
  p_name text, p_client text default null, p_location text default null,
  p_value numeric default null, p_year_completed int default null,
  p_description text default null, p_project_id uuid default null,
  p_seen_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  if p_year_completed > extract(year from now() at time zone 'Australia/Melbourne') then
    raise exception 'A past project cannot be completed in a future year.';
  end if;
  if p_project_id is null then
    insert into public.past_projects
      (organisation_id, name, client, location, value, year_completed, description)
    values (v_org, btrim(p_name), nullif(btrim(p_client), ''), nullif(btrim(p_location), ''),
      p_value, p_year_completed, nullif(btrim(p_description), ''));
    return;
  end if;
  if not exists (select 1 from public.past_projects p
                 where p.id = p_project_id and p.organisation_id = v_org) then
    raise exception 'Project not found.';
  end if;
  update public.past_projects set
    name = btrim(p_name), client = nullif(btrim(p_client), ''),
    location = nullif(btrim(p_location), ''), value = p_value,
    year_completed = p_year_completed, description = nullif(btrim(p_description), ''),
    updated_at = clock_timestamp()
  where id = p_project_id and updated_at = p_seen_updated_at;
  if not found then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
end;
$$;

create function public.delete_past_project(p_project_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  delete from public.past_projects p where p.id = p_project_id and p.organisation_id = v_org;
  if not found then
    raise exception 'Project not found.';
  end if;
end;
$$;

-- Null or empty clears it. It leaves the profile's updated_at alone, so picking a colour
-- does not make an open profile form look out of date.
create function public.save_brand_colour(p_colour text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  insert into public.company_profiles (organisation_id, brand_colour)
  values (v_org, nullif(lower(btrim(p_colour)), ''))
  on conflict (organisation_id) do update set brand_colour = excluded.brand_colour;
end;
$$;

create function public.start_logo_upload(p_file_name text)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_id   uuid := gen_random_uuid();
  v_path text := v_org::text || '/' || gen_random_uuid()::text;
begin
  if public.file_type_for(p_file_name) in ('image/png', 'image/jpeg') is not true then
    raise exception 'A logo must be a PNG or JPEG image.';
  end if;
  delete from public.company_logo_uploads u
  where u.organisation_id = v_org and u.created_at < now() - interval '1 day';
  insert into public.company_logo_uploads (id, organisation_id, storage_path, file_name)
  values (v_id, v_org, v_path, btrim(p_file_name));
  return query select v_id, v_path;
end;
$$;

-- Records the new logo. Returns the replaced file, if any, to remove from storage.
create function public.finish_logo_upload(p_upload_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_upload public.company_logo_uploads;
  v_file   jsonb;
  v_old    text;
begin
  -- Two uploads finishing at once: the second waits, then replaces the first.
  perform 1 from public.organisations o where o.id = v_org for update;
  delete from public.company_logo_uploads u
  where u.id = p_upload_id and u.organisation_id = v_org
  returning * into v_upload;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;

  select o.metadata into v_file from storage.objects o
  where o.bucket_id = 'company-logos' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  delete from public.company_logos l where l.organisation_id = v_org
  returning l.storage_path into v_old;
  insert into public.company_logos
    (organisation_id, storage_path, file_name, content_type, size_bytes)
  values (v_org, v_upload.storage_path, v_upload.file_name, v_file ->> 'mimetype',
    (v_file ->> 'size')::bigint);

  if v_old is null then
    return '{}';
  end if;
  insert into public.document_file_removals (storage_path, organisation_id) values (v_old, v_org);
  return array[v_old];
end;
$$;

create function public.delete_company_logo()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_path text;
begin
  delete from public.company_logos l where l.organisation_id = v_org
  returning l.storage_path into v_path;
  if v_path is null then
    raise exception 'There is no logo to remove.';
  end if;
  insert into public.document_file_removals (storage_path, organisation_id) values (v_path, v_org);
  return array[v_path];
end;
$$;

revoke all on function
  public.save_past_project(text, text, text, numeric, int, text, uuid, timestamptz),
  public.delete_past_project(uuid),
  public.save_brand_colour(text),
  public.start_logo_upload(text),
  public.finish_logo_upload(uuid),
  public.delete_company_logo()
  from public, anon, authenticated;
grant execute on function
  public.save_past_project(text, text, text, numeric, int, text, uuid, timestamptz),
  public.delete_past_project(uuid),
  public.save_brand_colour(text),
  public.start_logo_upload(text),
  public.finish_logo_upload(uuid),
  public.delete_company_logo()
  to authenticated;
