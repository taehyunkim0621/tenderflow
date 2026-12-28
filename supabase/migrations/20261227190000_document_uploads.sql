-- Iteration 2, feature 4 (part 1): a head contractor uploads documents to a draft tender.
-- See docs/iteration-2/04-documents.md
--
-- An upload has three steps, because the file and its record live in different places:
--   1. start_document_upload   checks the caller and details, and CHOOSES the file path
--   2. the browser sends the file straight to Storage, into that path
--   3. finish_document_upload  checks the file arrived, then creates the document

-- ---------------------------------------------------------------------------
-- 1. Uploads that have started but not finished
-- ---------------------------------------------------------------------------
create table public.document_uploads (
  id              uuid primary key default gen_random_uuid(),
  tender_id       uuid not null references public.tenders (id) on delete cascade,
  storage_path    text not null unique,
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  document_number text check (document_number is null or char_length(document_number) <= 50),
  category        public.document_category not null,
  label           text not null check (char_length(btrim(label)) between 1 and 20),
  file_name       text not null check (char_length(btrim(file_name)) between 1 and 255),
  note            text check (note is null or char_length(note) <= 500),
  created_at      timestamptz not null default now()
);
create index document_uploads_tender_idx on public.document_uploads (tender_id);

alter table public.document_uploads enable row level security;
revoke all on public.document_uploads from anon, authenticated;
grant select on public.document_uploads to authenticated;
create policy "head contractors read uploads to their own drafts"
  on public.document_uploads for select to authenticated
  using (exists (
    select 1 from public.tenders t
    where t.id = tender_id and t.status = 'DRAFT'
      and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

-- ---------------------------------------------------------------------------
-- 2. Storage: a file may only be added where an upload was started
--    (The sub-select is filtered by the policy above, so only your own company's.)
--    There is no update or delete policy: a stored file cannot be replaced.
-- ---------------------------------------------------------------------------
create policy "head contractors upload a file they have started"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tender-documents'
    and exists (select 1 from public.document_uploads u where u.storage_path = objects.name)
  );

-- ---------------------------------------------------------------------------
-- 3. Start and finish
-- ---------------------------------------------------------------------------
create function public.start_document_upload(
  p_tender_id uuid, p_title text, p_category public.document_category, p_label text,
  p_file_name text, p_document_number text default null, p_note text default null
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_own_draft(p_tender_id);
  v_id     uuid := gen_random_uuid();
  -- The browser has no say in the path: the tender's folder and a random id.
  v_path   text := v_tender.id::text || '/' || gen_random_uuid()::text;
begin
  -- Forget attempts that were never finished.
  delete from public.document_uploads u
  where u.tender_id = v_tender.id and u.created_at < now() - interval '1 day';

  insert into public.document_uploads
    (id, tender_id, storage_path, title, document_number, category, label, file_name, note)
  values (v_id, v_tender.id, v_path, btrim(p_title), nullif(btrim(p_document_number), ''),
          p_category, btrim(p_label), btrim(p_file_name), nullif(btrim(p_note), ''));
  return query select v_id, v_path;
end;
$$;

create function public.finish_document_upload(p_tender_id uuid, p_upload_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_own_draft(p_tender_id);
  v_upload   public.document_uploads;
  v_file     jsonb;
  v_document uuid;
begin
  -- Taking the row away first means an upload can be finished only once.
  -- (If anything below fails, the deletion is undone too.)
  delete from public.document_uploads u
  where u.id = p_upload_id and u.tender_id = v_tender.id
  returning * into v_upload;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;

  -- What Storage itself recorded about the file: more trustworthy than the browser.
  select o.metadata into v_file from storage.objects o
  where o.bucket_id = 'tender-documents' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  insert into public.documents (tender_id, title, document_number, category)
  values (v_tender.id, v_upload.title, v_upload.document_number, v_upload.category)
  returning id into v_document;

  insert into public.document_revisions
    (document_id, sequence, label, file_name, content_type, size_bytes, storage_path, note)
  values (v_document, 1, v_upload.label, v_upload.file_name, v_file ->> 'mimetype',
          (v_file ->> 'size')::bigint, v_upload.storage_path, v_upload.note);

  -- Moves the tender's version on, so a page loaded before this file cannot publish it unseen.
  update public.tenders set updated_at = now() where id = v_tender.id;
end;
$$;

revoke all on function
  public.start_document_upload(uuid, text, public.document_category, text, text, text, text),
  public.finish_document_upload(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.start_document_upload(uuid, text, public.document_category, text, text, text, text),
  public.finish_document_upload(uuid, uuid)
  to authenticated;
