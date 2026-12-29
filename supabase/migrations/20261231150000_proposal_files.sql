-- Iteration 3, feature 4 (step 3): files for one proposal, such as a construction program or
-- the client's signed form. See docs/iteration-3/04-proposal.md
--
--   tenders ──< proposal_files ──< proposal_file_uploads (in progress)
--
-- A line can exist before its file: then it is "missing". Nothing else records that.
-- These hang off the tender, not the proposals row, so they can be added before the proposal
-- itself has been saved.

create table public.proposal_files (
  id              uuid primary key default gen_random_uuid(),
  tender_id       uuid not null references public.tenders (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  storage_path    text unique,
  file_name       text,
  content_type    text,
  size_bytes      bigint check (size_bytes > 0),
  created_at      timestamptz not null default clock_timestamp(),   -- their order
  -- A file is either fully recorded or not there at all.
  check (num_nonnulls(storage_path, file_name, content_type, size_bytes) in (0, 4))
);
create index proposal_files_tender_idx on public.proposal_files (tender_id);

-- Uploads that have started but not finished.
create table public.proposal_file_uploads (
  id              uuid primary key default gen_random_uuid(),
  file_id         uuid not null references public.proposal_files (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  storage_path    text not null unique,
  file_name       text not null check (char_length(btrim(file_name)) between 1 and 255
                                       and public.file_type_for(file_name) is not null),
  created_at      timestamptz not null default now()
);

-- Only the owning company reads. Writes happen only through the functions below.
alter table public.proposal_files        enable row level security;
alter table public.proposal_file_uploads enable row level security;
revoke all on public.proposal_files, public.proposal_file_uploads from anon, authenticated;
grant select on public.proposal_files, public.proposal_file_uploads to authenticated;
create policy "head contractors read their own proposal files"
  on public.proposal_files for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own proposal uploads"
  on public.proposal_file_uploads for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));

-- The same file check as everywhere else. A file arrives by UPDATE here, so it covers both.
create trigger proposal_files_require_checked_file
  before insert or update of storage_path, file_name, content_type on public.proposal_files
  for each row when (new.storage_path is not null)
  execute function public.require_checked_file();

create or replace function public.stored_file_etag(p_path text)
returns text language sql stable security definer set search_path = '' as $$
  select o.metadata ->> 'eTag' from storage.objects o
  where o.bucket_id in ('tender-documents', 'quote-attachments', 'company-documents',
                        'company-logos', 'proposal-files')
    and o.name = p_path;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'proposal-files', 'proposal-files', false, b.file_size_limit, b.allowed_mime_types
from storage.buckets b where b.id = 'tender-documents'
on conflict (id) do nothing;

create policy "upload a proposal file that was started"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'proposal-files' and exists (
    select 1 from public.proposal_file_uploads u where u.storage_path = objects.name));
create policy "read own proposal files"
  on storage.objects for select to authenticated
  using (bucket_id = 'proposal-files' and (
    exists (select 1 from public.proposal_files f where f.storage_path = objects.name)
    or exists (select 1 from public.document_file_removals r where r.storage_path = objects.name)));
create policy "remove proposal files waiting to be removed"
  on storage.objects for delete to authenticated
  using (bucket_id = 'proposal-files' and exists (
    select 1 from public.document_file_removals r where r.storage_path = objects.name));

-- ---------------------------------------------------------------------------
-- Functions. All use the same rule as a bid: your own published tender, not cancelled.
-- ---------------------------------------------------------------------------

-- The caller's own line, with its tender locked.
create function public.require_own_proposal_file(p_file_id uuid)
returns public.proposal_files language plpgsql set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_file public.proposal_files;
begin
  select * into v_file from public.proposal_files f
  where f.id = p_file_id and f.organisation_id = v_org;
  if not found then
    raise exception 'File not found.';
  end if;
  perform public.require_biddable_tender(v_file.tender_id);
  -- Read again: it may have changed while we waited for the lock.
  select * into v_file from public.proposal_files f where f.id = p_file_id;
  if not found then
    raise exception 'File not found.';
  end if;
  return v_file;
end;
$$;

create function public.add_proposal_file(p_tender_id uuid, p_title text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders := public.require_biddable_tender(p_tender_id);
begin
  insert into public.proposal_files (tender_id, organisation_id, title)
  values (v_tender.id, v_tender.head_contractor_id, btrim(p_title));
end;
$$;

-- Returns the file to remove from storage, if it had one.
create function public.delete_proposal_file(p_file_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare v_file public.proposal_files := public.require_own_proposal_file(p_file_id);
begin
  delete from public.proposal_files f where f.id = v_file.id;
  if v_file.storage_path is null then
    return '{}';
  end if;
  insert into public.document_file_removals (storage_path, organisation_id)
  values (v_file.storage_path, v_file.organisation_id);
  return array[v_file.storage_path];
end;
$$;

create function public.start_proposal_upload(p_file_id uuid, p_file_name text)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_file public.proposal_files := public.require_own_proposal_file(p_file_id);
  v_id   uuid := gen_random_uuid();
  v_path text := v_file.organisation_id::text || '/' || gen_random_uuid()::text;
begin
  if public.file_type_for(p_file_name) is null then
    raise exception 'That file type is not accepted. Use PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx).';
  end if;
  delete from public.proposal_file_uploads u
  where u.organisation_id = v_file.organisation_id and u.created_at < now() - interval '1 day';
  insert into public.proposal_file_uploads (id, file_id, organisation_id, storage_path, file_name)
  values (v_id, v_file.id, v_file.organisation_id, v_path, btrim(p_file_name));
  return query select v_id, v_path;
end;
$$;

-- Puts the new file on the line. Returns the file it replaced, if any.
create function public.finish_proposal_upload(p_upload_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := public.require_head_contractor();
  v_upload public.proposal_file_uploads;
  v_file   public.proposal_files;
  v_object jsonb;
begin
  select * into v_upload from public.proposal_file_uploads u
  where u.id = p_upload_id and u.organisation_id = v_org;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;
  v_file := public.require_own_proposal_file(v_upload.file_id);
  delete from public.proposal_file_uploads u where u.id = p_upload_id;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;

  select o.metadata into v_object from storage.objects o
  where o.bucket_id = 'proposal-files' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  update public.proposal_files set
    storage_path = v_upload.storage_path, file_name = v_upload.file_name,
    content_type = v_object ->> 'mimetype', size_bytes = (v_object ->> 'size')::bigint
  where id = v_file.id;

  if v_file.storage_path is null then
    return '{}';
  end if;
  insert into public.document_file_removals (storage_path, organisation_id)
  values (v_file.storage_path, v_org);
  return array[v_file.storage_path];
end;
$$;

revoke all on function
  public.require_own_proposal_file(uuid),
  public.add_proposal_file(uuid, text),
  public.delete_proposal_file(uuid),
  public.start_proposal_upload(uuid, text),
  public.finish_proposal_upload(uuid)
  from public, anon, authenticated;
grant execute on function
  public.add_proposal_file(uuid, text),
  public.delete_proposal_file(uuid),
  public.start_proposal_upload(uuid, text),
  public.finish_proposal_upload(uuid)
  to authenticated;
