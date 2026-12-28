-- Iteration 2, feature 4 (part 3): one document can belong to several trade packages.
-- See docs/iteration-2/04-documents.md
--
-- Before: documents.trade_package_id, so at most one package.
-- After:  a "join table" with one row per (document, package) pair. No rows for a
--         document means it applies to the whole tender.

-- ---------------------------------------------------------------------------
-- 1. The join table
-- ---------------------------------------------------------------------------
-- Lets the join table require that the document and the package belong to the SAME tender.
alter table public.documents
  add constraint documents_tender_and_id_unique unique (tender_id, id);

create table public.document_packages (
  tender_id        uuid not null,
  document_id      uuid not null,
  trade_package_id uuid not null,
  primary key (document_id, trade_package_id),
  foreign key (tender_id, document_id)
    references public.documents (tender_id, id) on delete cascade,
  -- Removing a package just unassigns it; the document stays.
  foreign key (tender_id, trade_package_id)
    references public.trade_packages (tender_id, id) on delete cascade
);
create index document_packages_package_idx on public.document_packages (tender_id, trade_package_id);
create index document_packages_document_idx on public.document_packages (tender_id, document_id);

alter table public.document_packages enable row level security;
revoke all on public.document_packages from anon, authenticated;
grant select on public.document_packages to authenticated;
create policy "read assignments of visible documents"
  on public.document_packages for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_packages.document_id));

-- Move the existing assignments across.
insert into public.document_packages (tender_id, document_id, trade_package_id)
select tender_id, id, trade_package_id from public.documents where trade_package_id is not null;
update public.documents set trade_package_id = null where trade_package_id is not null;
-- The column is no longer used. It is dropped in a later migration, once no deployed
-- version of the app still asks for it.

-- A version for the edit form, so one colleague cannot silently overwrite another.
alter table public.documents add column updated_at timestamptz not null default now();
create trigger documents_set_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Choosing packages when uploading
-- ---------------------------------------------------------------------------
alter table public.document_uploads add column package_ids uuid[] not null default '{}';

drop function public.start_document_upload(uuid, text, public.document_category, text, text, text, text);
create function public.start_document_upload(
  p_tender_id uuid, p_title text, p_category public.document_category, p_label text,
  p_file_name text, p_document_number text default null, p_note text default null,
  p_package_ids uuid[] default '{}'
)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tender public.tenders := public.require_own_draft(p_tender_id);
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

-- As before, plus: a new document is assigned to the packages chosen at the start.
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

-- ---------------------------------------------------------------------------
-- 3. Changing a document's details and packages afterwards
-- ---------------------------------------------------------------------------
create function public.edit_document(
  p_tender_id uuid, p_document_id uuid, p_title text, p_category public.document_category,
  p_document_number text, p_package_ids uuid[], p_seen_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender   public.tenders := public.require_own_draft(p_tender_id);
  v_document public.documents;
begin
  select * into v_document from public.documents d
  where d.id = p_document_id and d.tender_id = v_tender.id;
  if not found then
    raise exception 'Document not found.';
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

revoke all on function
  public.start_document_upload(uuid, text, public.document_category, text, text, text, text, uuid[]),
  public.edit_document(uuid, uuid, text, public.document_category, text, uuid[], timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.start_document_upload(uuid, text, public.document_category, text, text, text, text, uuid[]),
  public.edit_document(uuid, uuid, text, public.document_category, text, uuid[], timestamptz)
  to authenticated;
