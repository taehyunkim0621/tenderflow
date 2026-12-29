-- Iteration 3, feature 3 (part 2): a head contractor's own documents (insurances, licences,
-- plans). See docs/iteration-3/03-company-documents.md
--
--   organisations ──< company_documents ── may replace one older company_documents row
--
-- Uploading works as for tender documents: start_company_upload chooses the path, the browser
-- sends the file there, our server checks it, finish_company_upload records it.
-- "Expired" and "expiring soon" are not stored: they are worked out from expiry_date.

create type public.company_document_type as enum (
  'PUBLIC_LIABILITY', 'WORKERS_COMPENSATION', 'CONTRACT_WORKS', 'MOTOR_VEHICLE',
  'BUILDER_LICENCE', 'SAFETY_PLAN', 'OTHER'
);

create table public.company_documents (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id) on delete cascade,
  document_type    public.company_document_type not null,
  name             text not null check (char_length(btrim(name)) between 1 and 200),
  reference_number text check (char_length(reference_number) <= 50),   -- policy or licence
  insurer          text check (char_length(insurer) <= 200),
  name_insured     text check (char_length(name_insured) <= 200),
  sum_insured      numeric(14,2) check (sum_insured > 0),
  expiry_date      date,
  -- The older document this one renews. Unique, so nothing is renewed twice.
  replaces_id      uuid unique check (replaces_id <> id),
  storage_path     text not null unique,
  file_name        text not null,
  content_type     text not null,
  size_bytes       bigint not null check (size_bytes > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default clock_timestamp(),
  unique (organisation_id, id),
  -- Both columns, so a company can only replace its OWN document.
  foreign key (organisation_id, replaces_id)
    references public.company_documents (organisation_id, id)
);
create index company_documents_organisation_idx on public.company_documents (organisation_id);

-- Uploads that have started but not finished.
create table public.company_document_uploads (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id) on delete cascade,
  storage_path     text not null unique,
  file_name        text not null check (char_length(btrim(file_name)) between 1 and 255
                                        and public.file_type_for(file_name) is not null),
  document_type    public.company_document_type not null,
  name             text not null check (char_length(btrim(name)) between 1 and 200),
  reference_number text check (char_length(reference_number) <= 50),
  insurer          text check (char_length(insurer) <= 200),
  name_insured     text check (char_length(name_insured) <= 200),
  sum_insured      numeric(14,2) check (sum_insured > 0),
  expiry_date      date,
  replaces_id      uuid,
  created_at       timestamptz not null default now()
);

alter table public.company_documents        enable row level security;
alter table public.company_document_uploads enable row level security;
revoke all on public.company_documents, public.company_document_uploads from anon, authenticated;
grant select on public.company_documents, public.company_document_uploads to authenticated;
create policy "head contractors read their own company documents"
  on public.company_documents for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own company uploads"
  on public.company_document_uploads for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));

-- A file may only be recorded if the server checked those exact contents (the same gate as
-- tender documents and quote attachments).
create trigger company_documents_require_checked_file
  before insert on public.company_documents
  for each row execute function public.require_checked_file();

create or replace function public.stored_file_etag(p_path text)
returns text language sql stable security definer set search_path = '' as $$
  select o.metadata ->> 'eTag' from storage.objects o
  where o.bucket_id in ('tender-documents', 'quote-attachments', 'company-documents')
    and o.name = p_path;
$$;

-- ---------------------------------------------------------------------------
-- The files: their own PRIVATE bucket, so no rule about tender files can expose them.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'company-documents', 'company-documents', false, b.file_size_limit, b.allowed_mime_types
from storage.buckets b where b.id = 'tender-documents'
on conflict (id) do nothing;

-- The sub-selects are filtered by the table policies above, so only your own company's.
create policy "upload a company file that was started"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'company-documents' and exists (
    select 1 from public.company_document_uploads u where u.storage_path = objects.name));
create policy "read own company files"
  on storage.objects for select to authenticated
  using (bucket_id = 'company-documents' and (
    exists (select 1 from public.company_documents d where d.storage_path = objects.name)
    or exists (select 1 from public.document_file_removals f where f.storage_path = objects.name)));
create policy "remove company files waiting to be removed"
  on storage.objects for delete to authenticated
  using (bucket_id = 'company-documents' and exists (
    select 1 from public.document_file_removals f where f.storage_path = objects.name));

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
-- p_replaces_id set = a renewal. It keeps the old document's type.
create function public.start_company_upload(
  p_document_type public.company_document_type, p_name text, p_file_name text,
  p_reference_number text default null, p_insurer text default null,
  p_name_insured text default null, p_sum_insured numeric default null,
  p_expiry_date date default null, p_replaces_id uuid default null
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_type public.company_document_type := p_document_type;
  v_id   uuid := gen_random_uuid();
  -- The browser has no say in the path: the company's folder and a random id.
  v_path text := v_org::text || '/' || gen_random_uuid()::text;
begin
  if p_replaces_id is not null then
    select d.document_type into v_type from public.company_documents d
    where d.id = p_replaces_id and d.organisation_id = v_org;
    if not found then
      raise exception 'Document not found.';
    end if;
    if exists (select 1 from public.company_documents d where d.replaces_id = p_replaces_id) then
      raise exception 'That document has already been renewed. Reload the page.';
    end if;
  end if;
  if public.file_type_for(p_file_name) is null then
    raise exception 'That file type is not accepted. Use PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx).';
  end if;

  -- Forget attempts that were never finished.
  delete from public.company_document_uploads u
  where u.organisation_id = v_org and u.created_at < now() - interval '1 day';

  insert into public.company_document_uploads
    (id, organisation_id, storage_path, file_name, document_type, name, reference_number,
     insurer, name_insured, sum_insured, expiry_date, replaces_id)
  values (v_id, v_org, v_path, btrim(p_file_name), v_type, btrim(p_name),
    nullif(btrim(p_reference_number), ''), nullif(btrim(p_insurer), ''),
    nullif(btrim(p_name_insured), ''), p_sum_insured, p_expiry_date, p_replaces_id);
  return query select v_id, v_path;
end;
$$;

create function public.finish_company_upload(p_upload_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_upload public.company_document_uploads;
  v_file   jsonb;
begin
  delete from public.company_document_uploads u
  where u.id = p_upload_id and u.organisation_id = v_org
  returning * into v_upload;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;

  select o.metadata into v_file from storage.objects o
  where o.bucket_id = 'company-documents' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  begin
    insert into public.company_documents
      (organisation_id, document_type, name, reference_number, insurer, name_insured,
       sum_insured, expiry_date, replaces_id, storage_path, file_name, content_type, size_bytes)
    values (v_org, v_upload.document_type, v_upload.name, v_upload.reference_number,
      v_upload.insurer, v_upload.name_insured, v_upload.sum_insured, v_upload.expiry_date,
      v_upload.replaces_id, v_upload.storage_path, v_upload.file_name, v_file ->> 'mimetype',
      (v_file ->> 'size')::bigint);
  exception
    when unique_violation then
      raise exception 'That document has already been renewed. Reload the page.';
    when foreign_key_violation then
      raise exception 'The document being renewed was removed. Reload the page.';
  end;
end;
$$;

-- Correct the details. The type and the file stay: a new certificate is a renewal.
create function public.edit_company_document(
  p_document_id uuid, p_name text, p_reference_number text, p_insurer text,
  p_name_insured text, p_sum_insured numeric, p_expiry_date date,
  p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  if not exists (select 1 from public.company_documents d
                 where d.id = p_document_id and d.organisation_id = v_org) then
    raise exception 'Document not found.';
  end if;
  update public.company_documents set
    name = btrim(p_name), reference_number = nullif(btrim(p_reference_number), ''),
    insurer = nullif(btrim(p_insurer), ''), name_insured = nullif(btrim(p_name_insured), ''),
    sum_insured = p_sum_insured, expiry_date = p_expiry_date, updated_at = clock_timestamp()
  where id = p_document_id and updated_at = p_seen_updated_at;
  if not found then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
end;
$$;

-- For one added by mistake. Returns the file to remove from storage.
create function public.delete_company_document(p_document_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_path text;
begin
  begin
    delete from public.company_documents d
    where d.id = p_document_id and d.organisation_id = v_org
    returning d.storage_path into v_path;
  exception when foreign_key_violation then
    raise exception 'A newer version replaces this one. Remove the newer one first.';
  end;
  if v_path is null then
    raise exception 'Document not found.';
  end if;
  insert into public.document_file_removals (storage_path, organisation_id) values (v_path, v_org);
  return array[v_path];
end;
$$;

revoke all on function
  public.start_company_upload(public.company_document_type, text, text, text, text, text, numeric, date, uuid),
  public.finish_company_upload(uuid),
  public.edit_company_document(uuid, text, text, text, text, numeric, date, timestamptz),
  public.delete_company_document(uuid)
  from public, anon, authenticated;
grant execute on function
  public.start_company_upload(public.company_document_type, text, text, text, text, text, numeric, date, uuid),
  public.finish_company_upload(uuid),
  public.edit_company_document(uuid, text, text, text, text, numeric, date, timestamptz),
  public.delete_company_document(uuid)
  to authenticated;
