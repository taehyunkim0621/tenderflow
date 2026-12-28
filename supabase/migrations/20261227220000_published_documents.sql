-- Iteration 2, feature 4 (part 4): documents on published tenders, and withdrawing.
-- See docs/iteration-2/04-documents.md
--
--   Open tender:       add documents and revisions, edit details and packages, withdraw.
--   Closed tender:     withdraw only.
--   Cancelled tender:  nothing.
--   Deleting stays for drafts only: a published file is a record of what was sent.

-- ---------------------------------------------------------------------------
-- 1. Withdrawn: kept, but no longer shown to subcontractors
--    "withdrawn_at" on a revision hides that file; on a document it hides the whole thing.
-- ---------------------------------------------------------------------------
alter table public.documents          add column withdrawn_at timestamptz;
alter table public.document_revisions add column withdrawn_at timestamptz;

-- The storage policy reads document_revisions through this, so hidden revisions also
-- mean unreachable files.
drop policy "signed-in users can read documents of published tenders" on public.documents;
create policy "read documents of visible tenders"
  on public.documents for select to authenticated
  using (exists (
    select 1 from public.tenders t
    where t.id = documents.tender_id
      and (documents.withdrawn_at is null
           or t.head_contractor_id = (select public.my_head_contractor_id()))
  ));

drop policy "signed-in users can read revisions of visible documents" on public.document_revisions;
create policy "read revisions of visible documents"
  on public.document_revisions for select to authenticated
  using (exists (
    select 1 from public.documents d
    join public.tenders t on t.id = d.tender_id
    where d.id = document_revisions.document_id
      and (document_revisions.withdrawn_at is null
           or t.head_contractor_id = (select public.my_head_contractor_id()))
  ));

-- ---------------------------------------------------------------------------
-- 2. Uploading to an open tender
--    Storage accepts a file only where the policy below can see a started upload.
-- ---------------------------------------------------------------------------
drop policy "head contractors read uploads to their own drafts" on public.document_uploads;
create policy "head contractors read uploads to tenders they can edit"
  on public.document_uploads for select to authenticated
  using (exists (
    select 1 from public.tenders t
    where t.id = tender_id
      and (t.status = 'DRAFT' or (t.status = 'OPEN' and t.closes_at > now()))
      and t.head_contractor_id = (select public.my_head_contractor_id())
  ));

-- The same functions as before. What changed: "require_own_draft" became
-- "require_editable_tender", and withdrawn documents are refused.
create or replace function public.start_document_upload(
  p_tender_id uuid, p_title text, p_category public.document_category, p_label text,
  p_file_name text, p_document_number text default null, p_note text default null,
  p_package_ids uuid[] default '{}'
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_editable_tender(p_tender_id);
  v_id     uuid := gen_random_uuid();
  v_path   text := v_tender.id::text || '/' || gen_random_uuid()::text;
begin
  if exists (select 1 from unnest(p_package_ids) as wanted
             where not exists (select 1 from public.trade_packages p
                               where p.id = wanted and p.tender_id = v_tender.id)) then
    raise exception 'Trade package not found.';
  end if;

  delete from public.document_uploads u
  where u.tender_id = v_tender.id and u.created_at < now() - interval '1 day';

  insert into public.document_uploads
    (id, tender_id, storage_path, title, document_number, category, label, file_name, note, package_ids)
  values (v_id, v_tender.id, v_path, btrim(p_title), nullif(btrim(p_document_number), ''),
          p_category, btrim(p_label), btrim(p_file_name), nullif(btrim(p_note), ''),
          coalesce(p_package_ids, '{}'));
  return query select v_id, v_path;
end;
$$;

create or replace function public.start_revision_upload(
  p_tender_id uuid, p_document_id uuid, p_label text, p_file_name text, p_note text default null
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_editable_tender(p_tender_id);
  v_document public.documents;
  v_id       uuid := gen_random_uuid();
  v_path     text := v_tender.id::text || '/' || gen_random_uuid()::text;
begin
  select * into v_document from public.documents d
  where d.id = p_document_id and d.tender_id = v_tender.id;
  if not found then
    raise exception 'Document not found.';
  end if;
  if v_document.withdrawn_at is not null then
    raise exception 'This document was withdrawn. Upload it as a new document.';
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

create or replace function public.finish_document_upload(p_tender_id uuid, p_upload_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_editable_tender(p_tender_id);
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
  -- It may have been withdrawn while the file was on its way.
  if exists (select 1 from public.documents d where d.id = v_document and d.withdrawn_at is not null) then
    raise exception 'This document was withdrawn. Upload it as a new document.';
  end if;
  if v_document is null then
    insert into public.documents (tender_id, title, document_number, category)
    values (v_tender.id, v_upload.title, v_upload.document_number, v_upload.category)
    returning id into v_document;

    -- A package removed while the file was on its way is simply skipped.
    insert into public.document_packages (tender_id, document_id, trade_package_id)
    select v_tender.id, v_document, p.id from public.trade_packages p
    where p.tender_id = v_tender.id and p.id = any (v_upload.package_ids);
  end if;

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

create or replace function public.edit_document(
  p_tender_id uuid, p_document_id uuid, p_title text, p_category public.document_category,
  p_document_number text, p_package_ids uuid[], p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_editable_tender(p_tender_id);
  v_document public.documents;
begin
  select * into v_document from public.documents d
  where d.id = p_document_id and d.tender_id = v_tender.id;
  if not found then
    raise exception 'Document not found.';
  end if;
  if v_document.withdrawn_at is not null then
    raise exception 'A withdrawn document cannot be changed.';
  end if;
  if v_document.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if exists (select 1 from unnest(p_package_ids) as wanted
             where not exists (select 1 from public.trade_packages p
                               where p.id = wanted and p.tender_id = v_tender.id)) then
    raise exception 'Trade package not found.';
  end if;

  update public.documents
  set title = btrim(p_title), category = p_category,
      document_number = nullif(btrim(p_document_number), '')
  where id = v_document.id;

  delete from public.document_packages dp where dp.document_id = v_document.id;
  insert into public.document_packages (tender_id, document_id, trade_package_id)
  select v_tender.id, v_document.id, p.id from public.trade_packages p
  where p.tender_id = v_tender.id and p.id = any (p_package_ids);

  update public.tenders set updated_at = now() where id = v_tender.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Withdraw: one revision, or (no revision given) the whole document. No undo.
-- ---------------------------------------------------------------------------
create function public.withdraw_document(
  p_tender_id uuid, p_document_id uuid, p_revision_id uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_tender public.tenders;
begin
  perform public.require_admin_organisation();
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if v_tender.status not in ('OPEN', 'CLOSED') then
    raise exception 'Documents can only be withdrawn from a published tender that is not cancelled.';
  end if;
  if not exists (select 1 from public.documents d
                 where d.id = p_document_id and d.tender_id = v_tender.id) then
    raise exception 'Document not found.';
  end if;

  update public.document_revisions r set withdrawn_at = now()
  where r.document_id = p_document_id and r.withdrawn_at is null
    and (p_revision_id is null or r.id = p_revision_id);
  if not found then
    raise exception 'There is nothing left to withdraw there.';
  end if;

  -- No file left to show means the document itself is withdrawn.
  if not exists (select 1 from public.document_revisions r
                 where r.document_id = p_document_id and r.withdrawn_at is null) then
    update public.documents set withdrawn_at = now() where id = p_document_id;
  else
    update public.documents set updated_at = now() where id = p_document_id;
  end if;
end;
$$;

revoke all on function public.withdraw_document(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.withdraw_document(uuid, uuid, uuid) to authenticated;
