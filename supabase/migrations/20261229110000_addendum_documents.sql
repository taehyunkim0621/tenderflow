-- Iteration 2, feature 8 (part 2): files arrive on a published tender through an addendum.
-- See docs/iteration-2/08-addenda-and-notifications.md
--
--   Draft tender:  uploads work as before (no addendum).
--   Open tender:   uploads go into the tender's DRAFT addendum, hidden until it is issued.

-- ---------------------------------------------------------------------------
-- 1. Which addendum a file arrived in. Empty = not through an addendum.
-- ---------------------------------------------------------------------------
alter table public.documents          add column addendum_id uuid;
alter table public.document_revisions add column addendum_id uuid references public.addenda (id);
alter table public.document_uploads
  add column addendum_id uuid references public.addenda (id) on delete cascade;
-- The document and its addendum must belong to the same tender.
alter table public.documents add constraint documents_addendum_same_tender
  foreign key (tender_id, addendum_id) references public.addenda (tender_id, id);
create index documents_addendum_idx          on public.documents (addendum_id);
create index document_revisions_addendum_idx on public.document_revisions (addendum_id);
create index document_uploads_addendum_idx   on public.document_uploads (addendum_id);

-- ---------------------------------------------------------------------------
-- 2. Privacy. The sub-select on addenda is filtered by that table's own policy, so for
--    everyone but the owning company it only finds ISSUED addenda. Storage and
--    document_packages look through these two tables, so they follow.
-- ---------------------------------------------------------------------------
drop policy "read documents of visible tenders" on public.documents;
create policy "read documents of visible tenders"
  on public.documents for select to authenticated
  using (
    (documents.addendum_id is null
     or exists (select 1 from public.addenda a where a.id = documents.addendum_id))
    and exists (
      select 1 from public.tenders t
      where t.id = documents.tender_id
        and (documents.withdrawn_at is null
             or t.head_contractor_id = (select public.my_head_contractor_id()))
    )
  );

drop policy "read revisions of visible documents" on public.document_revisions;
create policy "read revisions of visible documents"
  on public.document_revisions for select to authenticated
  using (
    (document_revisions.addendum_id is null
     or exists (select 1 from public.addenda a where a.id = document_revisions.addendum_id))
    and exists (
      select 1 from public.documents d
      join public.tenders t on t.id = d.tender_id
      where d.id = document_revisions.document_id
        and (document_revisions.withdrawn_at is null
             or t.head_contractor_id = (select public.my_head_contractor_id()))
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------
-- Where a new upload belongs: nowhere for a draft tender, else the draft addendum.
create function public.upload_addendum_id(p_tender public.tenders)
returns uuid language plpgsql stable set search_path = '' as $$
declare v_id uuid;
begin
  if p_tender.status = 'DRAFT' then
    return null;
  end if;
  select a.id into v_id from public.addenda a
  where a.tender_id = p_tender.id and a.issued_at is null;
  if v_id is null then
    raise exception 'This tender is published. Save a draft addendum, then add the file to it.';
  end if;
  return v_id;
end;
$$;

create function public.is_draft_addendum(p_addendum_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.addenda a
                 where a.id = p_addendum_id and a.issued_at is null);
$$;

-- ---------------------------------------------------------------------------
-- 4. Uploading
-- ---------------------------------------------------------------------------
create or replace function public.start_document_upload(
  p_tender_id uuid, p_title text, p_category public.document_category, p_label text,
  p_file_name text, p_document_number text default null, p_note text default null,
  p_package_ids uuid[] default '{}'
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_editable_tender(p_tender_id);
  v_addendum uuid := public.upload_addendum_id(v_tender);
  v_id       uuid := gen_random_uuid();
  v_path     text := v_tender.id::text || '/' || gen_random_uuid()::text;
begin
  if exists (select 1 from unnest(p_package_ids) as wanted
             where not exists (select 1 from public.trade_packages p
                               where p.id = wanted and p.tender_id = v_tender.id)) then
    raise exception 'Trade package not found.';
  end if;

  delete from public.document_uploads u
  where u.tender_id = v_tender.id and u.created_at < now() - interval '1 day';

  insert into public.document_uploads
    (id, tender_id, addendum_id, storage_path, title, document_number, category, label,
     file_name, note, package_ids)
  values (v_id, v_tender.id, v_addendum, v_path, btrim(p_title),
          nullif(btrim(p_document_number), ''), p_category, btrim(p_label), btrim(p_file_name),
          nullif(btrim(p_note), ''), coalesce(p_package_ids, '{}'));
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
  v_addendum uuid := public.upload_addendum_id(v_tender);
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
  if exists (select 1 from public.document_revisions r
             where r.document_id = v_document.id and r.addendum_id = v_addendum) then
    raise exception 'This document already has a file waiting in the draft addendum. Remove it first.';
  end if;
  if exists (select 1 from public.document_revisions r
             where r.document_id = v_document.id and r.label = btrim(p_label)) then
    raise exception 'This document already has a revision with that name.';
  end if;

  insert into public.document_uploads
    (id, tender_id, addendum_id, document_id, storage_path, title, document_number, category,
     label, file_name, note)
  values (v_id, v_tender.id, v_addendum, v_document.id, v_path, v_document.title,
          v_document.document_number, v_document.category, btrim(p_label), btrim(p_file_name),
          nullif(btrim(p_note), ''));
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
  -- The addendum may have been issued, or the tender published, while the file was on its way.
  if v_tender.status <> 'DRAFT' and not public.is_draft_addendum(v_upload.addendum_id) then
    raise exception 'The addendum changed while the file was uploading. Try again.';
  end if;

  select o.metadata into v_file from storage.objects o
  where o.bucket_id = 'tender-documents' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  v_document := v_upload.document_id;
  if exists (select 1 from public.documents d where d.id = v_document and d.withdrawn_at is not null) then
    raise exception 'This document was withdrawn. Upload it as a new document.';
  end if;
  -- Two uploads started before either finished.
  if exists (select 1 from public.document_revisions r
             where r.document_id = v_document and r.addendum_id = v_upload.addendum_id) then
    raise exception 'This document already has a file waiting in the draft addendum. Remove it first.';
  end if;
  if v_document is null then
    insert into public.documents (tender_id, addendum_id, title, document_number, category)
    values (v_tender.id, v_upload.addendum_id, v_upload.title, v_upload.document_number,
            v_upload.category)
    returning id into v_document;

    insert into public.document_packages (tender_id, document_id, trade_package_id)
    select v_tender.id, v_document, p.id from public.trade_packages p
    where p.tender_id = v_tender.id and p.id = any (v_upload.package_ids);
  end if;

  select coalesce(max(r.sequence), 0) + 1 into v_sequence
  from public.document_revisions r where r.document_id = v_document;

  begin
    insert into public.document_revisions
      (document_id, addendum_id, sequence, label, file_name, content_type, size_bytes,
       storage_path, note)
    values (v_document, v_upload.addendum_id, v_sequence, v_upload.label, v_upload.file_name,
            v_file ->> 'mimetype', (v_file ->> 'size')::bigint, v_upload.storage_path,
            v_upload.note);
  exception when unique_violation then
    raise exception 'This document already has a revision with that name.';
  end;

  -- Moves the draft's version on, so an admin cannot issue a file they have not seen.
  update public.addenda set updated_at = now() where id = v_upload.addendum_id;
  update public.tenders set updated_at = now() where id = v_tender.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Editing and withdrawing: still immediate, but aware of files waiting in a draft
-- ---------------------------------------------------------------------------
create or replace function public.edit_document(
  p_tender_id uuid, p_document_id uuid, p_title text, p_category public.document_category,
  p_document_number text, p_package_ids uuid[], p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_editable_tender(p_tender_id);
  v_document public.documents;
  v_tell     boolean;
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

  -- Subcontractors are told only if they can already see it AND its packages change.
  v_tell := v_tender.status <> 'DRAFT'
    and not public.is_draft_addendum(v_document.addendum_id)
    and array(select trade_package_id from public.document_packages
              where document_id = v_document.id order by 1)
        is distinct from
        array(select id from public.trade_packages
              where tender_id = v_tender.id and id = any (p_package_ids) order by 1);
  -- Packages losing the document are told as well as packages gaining it.
  if v_tell then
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

  if v_tell then
    perform public.mark_documents_changed(v_tender.id, v_document.id);
  end if;
  -- A draft addendum holding a file of this document has changed too.
  update public.addenda a set updated_at = now()
  where a.tender_id = v_tender.id and a.issued_at is null
    and exists (select 1 from public.document_revisions r
                where r.document_id = v_document.id and r.addendum_id = a.id);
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
                 where d.id = p_document_id and d.tender_id = v_tender.id
                   and not public.is_draft_addendum(d.addendum_id)) then
    raise exception 'Document not found.';
  end if;
  if p_revision_id is null and exists (
    select 1 from public.document_revisions r
    where r.document_id = p_document_id and public.is_draft_addendum(r.addendum_id)) then
    raise exception 'A new revision is waiting in the draft addendum. Remove it there first, or withdraw one revision.';
  end if;

  update public.document_revisions r set withdrawn_at = now()
  where r.document_id = p_document_id and r.withdrawn_at is null
    and not public.is_draft_addendum(r.addendum_id)
    and (p_revision_id is null or r.id = p_revision_id);
  if not found then
    raise exception 'There is nothing left to withdraw there.';
  end if;

  perform public.mark_documents_changed(v_tender.id, p_document_id);

  -- No file left, now or waiting, means the document itself is withdrawn.
  if not exists (select 1 from public.document_revisions r
                 where r.document_id = p_document_id and r.withdrawn_at is null) then
    update public.documents set withdrawn_at = now() where id = p_document_id;
  else
    update public.documents set updated_at = now() where id = p_document_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Removing files from a draft, and discarding it
--    As with documents, these return the stored files for the app to delete.
-- ---------------------------------------------------------------------------
create function public.remove_addendum_file(p_tender_id uuid, p_revision_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders;
  v_revision public.document_revisions;
begin
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  select r.* into v_revision from public.document_revisions r
  join public.documents d on d.id = r.document_id
  where r.id = p_revision_id and d.tender_id = v_tender.id
    and public.is_draft_addendum(r.addendum_id);
  if not found then
    raise exception 'That file is not in the draft addendum.';
  end if;

  insert into public.document_file_removals (storage_path, organisation_id)
  values (v_revision.storage_path, v_tender.head_contractor_id)
  on conflict (storage_path) do nothing;
  delete from public.document_revisions r where r.id = v_revision.id;
  -- A document that only existed for this draft goes with its file.
  delete from public.documents d
  where d.id = v_revision.document_id and d.addendum_id = v_revision.addendum_id;

  update public.addenda set updated_at = now() where id = v_revision.addendum_id;
  return array[v_revision.storage_path];
end;
$$;

drop function public.discard_addendum(uuid, uuid); -- it now returns something
create function public.discard_addendum(p_tender_id uuid, p_addendum_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders;
  v_paths  text[];
begin
  select * into v_tender from public.tenders
  where id = p_tender_id and head_contractor_id = public.require_head_contractor()
  for update;
  if not found then
    raise exception 'Tender not found.';
  end if;
  if not exists (select 1 from public.addenda a
                 where a.id = p_addendum_id and a.tender_id = v_tender.id
                   and a.issued_at is null) then
    raise exception 'Draft addendum not found.';
  end if;

  v_paths := array(
    select r.storage_path from public.document_revisions r where r.addendum_id = p_addendum_id
    union
    select u.storage_path from public.document_uploads u where u.addendum_id = p_addendum_id);
  insert into public.document_file_removals (storage_path, organisation_id)
  select path, v_tender.head_contractor_id from unnest(v_paths) as path
  on conflict (storage_path) do nothing;

  delete from public.document_revisions r where r.addendum_id = p_addendum_id;
  delete from public.documents d where d.addendum_id = p_addendum_id;
  delete from public.addenda a where a.id = p_addendum_id; -- unfinished uploads go with it
  return v_paths;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Issuing: as before, plus the file rule and the "documents changed" marks
-- ---------------------------------------------------------------------------
create or replace function public.issue_addendum(
  p_tender_id uuid, p_addendum_id uuid, p_seen_updated_at timestamptz
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders;
  v_addendum public.addenda;
  v_number   integer;
  v_title    text;
begin
  perform public.require_admin_organisation();
  v_tender := public.require_open_tender(p_tender_id);

  select * into v_addendum from public.addenda a
  where a.id = p_addendum_id and a.tender_id = v_tender.id;
  if not found then
    raise exception 'Addendum not found.';
  end if;
  if v_addendum.issued_at is not null then
    raise exception 'This addendum has already been issued.';
  end if;
  if v_addendum.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if exists (select 1 from public.addendum_packages ap
             join public.trade_packages p on p.id = ap.trade_package_id
             where ap.addendum_id = v_addendum.id and p.quote_due_at <= now()) then
    raise exception 'Quotes have closed for a package in this addendum. Untick it to issue.';
  end if;

  -- Everyone a file applies to must be covered by the addendum, or they are not told.
  -- (Only matters when the addendum names packages; otherwise it covers everyone.)
  if exists (select 1 from public.addendum_packages ap where ap.addendum_id = v_addendum.id) then
    select d.title into v_title
    from public.document_revisions r
    join public.documents d on d.id = r.document_id
    where r.addendum_id = v_addendum.id
      and (not exists (select 1 from public.document_packages dp where dp.document_id = d.id)
           or exists (select 1 from public.document_packages dp
                      where dp.document_id = d.id
                        and dp.trade_package_id not in (
                          select ap.trade_package_id from public.addendum_packages ap
                          where ap.addendum_id = v_addendum.id)))
    limit 1;
    if found then
      raise exception '"%" applies to more packages than this addendum. Tick them on the addendum, or apply it to the whole tender.', v_title;
    end if;
  end if;

  select coalesce(max(a.number), 0) + 1 into v_number
  from public.addenda a where a.tender_id = v_tender.id;

  update public.addenda set number = v_number, issued_at = now() where id = v_addendum.id;
  perform public.mark_documents_changed(v_tender.id, r.document_id)
  from public.document_revisions r where r.addendum_id = v_addendum.id;
  return v_number;
end;
$$;

revoke all on function
  public.upload_addendum_id(public.tenders),
  public.is_draft_addendum(uuid),
  public.remove_addendum_file(uuid, uuid),
  public.discard_addendum(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.remove_addendum_file(uuid, uuid),
  public.discard_addendum(uuid, uuid)
  to authenticated;
