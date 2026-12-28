-- Iteration 2, feature 7 (part 2): a subcontractor attaches files to a draft quote.
-- See docs/iteration-2/07-quote-review.md
--
-- Same shape as tender documents: the database chooses the path, the browser uploads straight
-- to Storage, our server checks the contents, and only then is the file recorded.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select 'quote-attachments', 'quote-attachments', false, b.file_size_limit, b.allowed_mime_types
from storage.buckets b where b.id = 'tender-documents'
on conflict (id) do nothing;

create table public.quote_attachments (
  id           uuid primary key default gen_random_uuid(),
  quote_id     uuid not null references public.quotes (id) on delete cascade,
  file_name    text not null check (char_length(btrim(file_name)) between 1 and 255),
  content_type text not null,
  size_bytes   bigint not null,
  storage_path text not null unique,
  uploaded_at  timestamptz not null default now()
);
create index quote_attachments_quote_idx on public.quote_attachments (quote_id);

-- Uploads that have started but are not recorded yet.
create table public.quote_uploads (
  id           uuid primary key default gen_random_uuid(),
  quote_id     uuid not null references public.quotes (id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(btrim(file_name)) between 1 and 255),
  created_at   timestamptz not null default now(),
  constraint quote_uploads_accepted_type check (public.file_type_for(file_name) is not null)
);
create index quote_uploads_quote_idx on public.quote_uploads (quote_id);

-- Readable by the company that owns the quote; written only by the functions below.
alter table public.quote_attachments enable row level security;
alter table public.quote_uploads enable row level security;
revoke all on public.quote_attachments, public.quote_uploads from anon, authenticated;
grant select on public.quote_attachments, public.quote_uploads to authenticated;
-- "exists (select from quotes)" runs under the quotes policy, so it means "a quote of ours".
create policy "organisation reads its own attachments" on public.quote_attachments
  for select to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_attachments.quote_id));
create policy "organisation reads its own uploads" on public.quote_uploads
  for select to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_uploads.quote_id));

-- Storage: upload only to a path you have started; read only your own recorded files.
-- No update or delete policy: only our server removes files.
create policy "subcontractors upload an attachment they have started"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'quote-attachments'
    and exists (select 1 from public.quote_uploads u where u.storage_path = objects.name));
create policy "subcontractors read their own attachments"
  on storage.objects for select to authenticated
  using (bucket_id = 'quote-attachments'
    and exists (select 1 from public.quote_attachments a where a.storage_path = objects.name));

-- The server's fingerprint lookup now covers both buckets (paths are unique random ids).
create or replace function public.stored_file_etag(p_path text)
returns text language sql stable security definer set search_path = '' as $$
  select o.metadata ->> 'eTag' from storage.objects o
  where o.bucket_id in ('tender-documents', 'quote-attachments') and o.name = p_path;
$$;

-- The same gate as for tender documents (it reads file_name, content_type, storage_path).
create trigger quote_attachments_require_checked_file
  before insert on public.quote_attachments
  for each row execute function public.require_checked_file();

-- The caller's own draft, locked, on a package still taking quotes. Used by the functions
-- below only. The tracking row is locked first, the same order as saving a quote, so
-- attaching and submitting take turns.
create function public.lock_own_open_draft(p_quote_id uuid)
returns public.quotes language plpgsql security definer set search_path = '' as $$
declare
  v_org   uuid;
  v_quote public.quotes;
begin
  select u.organisation_id into v_org from public.users u where u.id = auth.uid();
  perform 1 from public.package_trackings t
  join public.quotes q using (organisation_id, trade_package_id)
  where q.id = p_quote_id and q.organisation_id = v_org
  for update of t;
  select * into v_quote from public.quotes q
  where q.id = p_quote_id and q.organisation_id = v_org
  for update;
  if not found then
    raise exception 'Quote not found.';
  end if;
  if v_quote.status <> 'DRAFT' then
    raise exception 'Files can only be changed on a draft. Submit a revised quote instead.';
  end if;
  if not public.package_accepts_responses(v_quote.trade_package_id) then
    raise exception 'This package is no longer open for responses.';
  end if;
  return v_quote;
end;
$$;

create function public.start_quote_upload(p_quote_id uuid, p_file_name text)
returns table (upload_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_quote public.quotes := public.lock_own_open_draft(p_quote_id);
  v_path  text := v_quote.organisation_id || '/' || gen_random_uuid();
begin
  if public.file_type_for(p_file_name) is null then
    raise exception 'That file type is not accepted. Use PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx).';
  end if;
  if (select count(*) from public.quote_attachments a where a.quote_id = v_quote.id) >= 5 then
    raise exception 'A quote can have at most 5 files.';
  end if;
  return query
    insert into public.quote_uploads as u (quote_id, storage_path, file_name)
    values (v_quote.id, v_path, btrim(p_file_name))
    returning u.id, u.storage_path;
end;
$$;

create function public.finish_quote_upload(p_upload_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_upload public.quote_uploads;
  v_quote  public.quotes;
  v_file   jsonb;
begin
  select * into v_upload from public.quote_uploads u where u.id = p_upload_id;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;
  v_quote := public.lock_own_open_draft(v_upload.quote_id);   -- also checks it is ours
  delete from public.quote_uploads u where u.id = p_upload_id;
  if not found then
    raise exception 'Upload not found. Try again.';
  end if;
  if (select count(*) from public.quote_attachments a where a.quote_id = v_quote.id) >= 5 then
    raise exception 'A quote can have at most 5 files.';
  end if;

  select o.metadata into v_file from storage.objects o
  where o.bucket_id = 'quote-attachments' and o.name = v_upload.storage_path;
  if not found then
    raise exception 'The file did not arrive. Try again.';
  end if;

  insert into public.quote_attachments (quote_id, file_name, content_type, size_bytes, storage_path)
  values (v_quote.id, v_upload.file_name, v_file ->> 'mimetype', (v_file ->> 'size')::bigint,
          v_upload.storage_path);
  -- Moves the draft's version on, so a colleague's older page cannot submit it unseen.
  update public.quotes set updated_at = now() where id = v_quote.id;
end;
$$;

-- Returns the stored file's path, for the server to delete.
create function public.remove_quote_attachment(p_attachment_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_quote_id uuid;
  v_quote    public.quotes;
  v_path     text;
begin
  select a.quote_id into v_quote_id from public.quote_attachments a where a.id = p_attachment_id;
  if not found then
    raise exception 'File not found.';
  end if;
  v_quote := public.lock_own_open_draft(v_quote_id);
  delete from public.quote_attachments a where a.id = p_attachment_id returning a.storage_path into v_path;
  update public.quotes set updated_at = now() where id = v_quote.id;
  return v_path;
end;
$$;

revoke all on function public.lock_own_open_draft(uuid) from public, anon, authenticated;
revoke all on function public.start_quote_upload(uuid, text), public.finish_quote_upload(uuid),
  public.remove_quote_attachment(uuid) from public, anon, authenticated;
grant execute on function public.start_quote_upload(uuid, text), public.finish_quote_upload(uuid),
  public.remove_quote_attachment(uuid) to authenticated;
