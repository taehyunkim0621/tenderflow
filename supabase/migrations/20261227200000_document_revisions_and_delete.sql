-- Iteration 2, feature 4 (part 2): new revisions, and deleting from drafts.
-- See docs/iteration-2/04-documents.md

-- ---------------------------------------------------------------------------
-- 1. An upload can now be a new revision of an existing document
-- ---------------------------------------------------------------------------
alter table public.document_uploads
  add column document_id uuid references public.documents (id) on delete cascade;
create index document_uploads_document_idx on public.document_uploads (document_id);

create function public.start_revision_upload(
  p_tender_id uuid, p_document_id uuid, p_label text, p_file_name text, p_note text default null
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_own_draft(p_tender_id);
  v_document public.documents;
  v_id       uuid := gen_random_uuid();
  v_path     text := v_tender.id::text || '/' || gen_random_uuid()::text;
begin
  select * into v_document from public.documents d
  where d.id = p_document_id and d.tender_id = v_tender.id;
  if not found then
    raise exception 'Document not found.';
  end if;
  -- Said now, so the file is not sent for nothing. A unique constraint also guards it.
  if exists (select 1 from public.document_revisions r
             where r.document_id = v_document.id and r.label = btrim(p_label)) then
    raise exception 'This document already has a revision with that name.';
  end if;

  insert into public.document_uploads
    (id, tender_id, document_id, storage_path, title, document_number, category, label, file_name, note)
  values (v_id, v_tender.id, v_document.id, v_path, v_document.title, v_document.document_number,
          v_document.category, btrim(p_label), btrim(p_file_name), nullif(btrim(p_note), ''));
  return query select v_id, v_path;
end;
$$;

-- As before, plus: add to the existing document when there is one.
create or replace function public.finish_document_upload(p_tender_id uuid, p_upload_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_own_draft(p_tender_id);
  v_upload   public.document_uploads;
  v_file     jsonb;
  v_document uuid;
  v_sequence integer;
begin
  delete from public.document_uploads u
  where u.id = p_upload_id and u.tender_id = v_tender.id
  returning * into v_upload;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;

  select o.metadata into v_file from storage.objects o
  where o.bucket_id = 'tender-documents' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  v_document := v_upload.document_id;
  if v_document is null then
    insert into public.documents (tender_id, title, document_number, category)
    values (v_tender.id, v_upload.title, v_upload.document_number, v_upload.category)
    returning id into v_document;
  end if;

  -- The tender is locked, so two revisions cannot take the same number.
  select coalesce(max(r.sequence), 0) + 1 into v_sequence
  from public.document_revisions r where r.document_id = v_document;

  begin
    insert into public.document_revisions
      (document_id, sequence, label, file_name, content_type, size_bytes, storage_path, note)
    values (v_document, v_sequence, v_upload.label, v_upload.file_name, v_file ->> 'mimetype',
            (v_file ->> 'size')::bigint, v_upload.storage_path, v_upload.note);
  exception when unique_violation then
    raise exception 'This document already has a revision with that name.';
  end;

  update public.tenders set updated_at = now() where id = v_tender.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Removing files
--    SQL cannot delete the stored file itself, only the Storage service can. So the
--    delete functions list the files that are no longer wanted, and Storage lets the
--    company remove exactly those.
-- ---------------------------------------------------------------------------
create table public.document_file_removals (
  storage_path    text primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  created_at      timestamptz not null default now()
);
create index document_file_removals_org_idx on public.document_file_removals (organisation_id);

alter table public.document_file_removals enable row level security;
revoke all on public.document_file_removals from anon, authenticated;
grant select on public.document_file_removals to authenticated;
create policy "head contractors read their own file removals"
  on public.document_file_removals for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));

-- Storage must be able to see a file in order to remove it.
create policy "head contractors find files waiting to be removed"
  on storage.objects for select to authenticated
  using (bucket_id = 'tender-documents'
         and exists (select 1 from public.document_file_removals f where f.storage_path = objects.name));
create policy "head contractors remove files waiting to be removed"
  on storage.objects for delete to authenticated
  using (bucket_id = 'tender-documents'
         and exists (select 1 from public.document_file_removals f where f.storage_path = objects.name));

-- Delete one document and all its revisions from a draft. Returns the files to remove.
create function public.delete_document(p_tender_id uuid, p_document_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_own_draft(p_tender_id);
  v_paths  text[];
begin
  if not exists (select 1 from public.documents d
                 where d.id = p_document_id and d.tender_id = v_tender.id) then
    raise exception 'Document not found.';
  end if;

  v_paths := array(
    select r.storage_path from public.document_revisions r where r.document_id = p_document_id
    union
    select u.storage_path from public.document_uploads u where u.document_id = p_document_id);
  insert into public.document_file_removals (storage_path, organisation_id)
  select path, v_tender.head_contractor_id from unnest(v_paths) as path;

  delete from public.document_revisions r where r.document_id = p_document_id;
  delete from public.documents d where d.id = p_document_id;   -- unfinished uploads go with it
  update public.tenders set updated_at = now() where id = v_tender.id;
  return v_paths;
end;
$$;

-- Deleting a draft tender now takes its documents with it, and returns their files.
drop function public.delete_draft_tender(uuid);
create function public.delete_draft_tender(p_tender_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders;
  v_paths  text[];
begin
  perform public.require_admin_organisation();
  v_tender := public.require_own_draft(p_tender_id);

  v_paths := array(
    select r.storage_path from public.document_revisions r
    join public.documents d on d.id = r.document_id where d.tender_id = v_tender.id
    union
    select u.storage_path from public.document_uploads u where u.tender_id = v_tender.id);
  insert into public.document_file_removals (storage_path, organisation_id)
  select path, v_tender.head_contractor_id from unnest(v_paths) as path;

  delete from public.document_revisions r using public.documents d
  where d.id = r.document_id and d.tender_id = v_tender.id;
  delete from public.documents d where d.tender_id = v_tender.id;
  delete from public.tenders where id = v_tender.id;
  return v_paths;
exception when foreign_key_violation then
  raise exception 'This tender has other records, so it cannot be deleted.';
end;
$$;

revoke all on function
  public.start_revision_upload(uuid, uuid, text, text, text),
  public.delete_document(uuid, uuid),
  public.delete_draft_tender(uuid)
  from public, anon, authenticated;
grant execute on function
  public.start_revision_upload(uuid, uuid, text, text, text),
  public.delete_document(uuid, uuid),
  public.delete_draft_tender(uuid)
  to authenticated;
