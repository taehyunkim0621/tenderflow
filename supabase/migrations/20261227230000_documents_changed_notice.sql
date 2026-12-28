-- Subcontractors could go on pricing a drawing that had since been revised or withdrawn.
-- Each package now records when its documents last changed after publishing, and the
-- subcontractor pages show it. See docs/iteration-2/04-documents.md

alter table public.trade_packages add column documents_changed_at timestamptz;

-- Marks the packages a document applies to. None ticked = the whole tender = all of them.
create function public.mark_documents_changed(p_tender_id uuid, p_document_id uuid)
returns void language sql set search_path = '' as $$
  update public.trade_packages p set documents_changed_at = now()
  where p.tender_id = p_tender_id
    and (not exists (select 1 from public.document_packages dp where dp.document_id = p_document_id)
         or exists (select 1 from public.document_packages dp
                    where dp.document_id = p_document_id and dp.trade_package_id = p.id));
$$;
revoke all on function public.mark_documents_changed(uuid, uuid) from public, anon, authenticated;

-- The same functions as before, now calling it.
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

  if v_tender.status <> 'DRAFT' then
    perform public.mark_documents_changed(v_tender.id, v_document);
  end if;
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
  v_moved    boolean;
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

  -- Are different packages ticked from before?
  v_moved := array(select trade_package_id from public.document_packages
                   where document_id = v_document.id order by 1)
             is distinct from
             array(select id from public.trade_packages
                   where tender_id = v_tender.id and id = any (p_package_ids) order by 1);
  -- Packages losing the document are told as well as packages gaining it.
  if v_moved and v_tender.status <> 'DRAFT' then
    perform public.mark_documents_changed(v_tender.id, v_document.id);
  end if;

  update public.documents
  set title = btrim(p_title), category = p_category,
      document_number = nullif(btrim(p_document_number), '')
  where id = v_document.id;

  delete from public.document_packages dp where dp.document_id = v_document.id;
  insert into public.document_packages (tender_id, document_id, trade_package_id)
  select v_tender.id, v_document.id, p.id from public.trade_packages p
  where p.tender_id = v_tender.id and p.id = any (p_package_ids);

  if v_moved and v_tender.status <> 'DRAFT' then
    perform public.mark_documents_changed(v_tender.id, v_document.id);
  end if;
  update public.tenders set updated_at = now() where id = v_tender.id;
end;
$$;

create or replace function public.withdraw_document(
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

  perform public.mark_documents_changed(v_tender.id, p_document_id);

  -- No file left to show means the document itself is withdrawn.
  if not exists (select 1 from public.document_revisions r
                 where r.document_id = p_document_id and r.withdrawn_at is null) then
    update public.documents set withdrawn_at = now() where id = p_document_id;
  else
    update public.documents set updated_at = now() where id = p_document_id;
  end if;
end;
$$;
