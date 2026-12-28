-- Uploaded files must be of an accepted type, INSIDE as well as by name.
--
-- Storage only checks the type an upload claims. So our server now reads the file, and the
-- database records an upload by a user only if the server passed that exact file.

-- 1. What the server has checked. Only the server's secret key can write here (through the
--    functions below), so a user calling the API directly cannot skip the check.
create table public.checked_files (
  storage_path text primary key,
  etag         text not null,   -- fingerprint of the content that was checked
  checked_at   timestamptz not null default now()
);
alter table public.checked_files enable row level security;
revoke all on public.checked_files from anon, authenticated;

create function public.stored_file_etag(p_path text)
returns text language sql stable security definer set search_path = '' as $$
  select o.metadata ->> 'eTag' from storage.objects o
  where o.bucket_id = 'tender-documents' and o.name = p_path;
$$;

create function public.record_checked_file(p_path text, p_etag text)
returns void language sql security definer set search_path = '' as $$
  insert into public.checked_files (storage_path, etag) values (p_path, p_etag)
  on conflict (storage_path) do update set etag = excluded.etag, checked_at = now();
$$;

revoke all on function public.stored_file_etag(text), public.record_checked_file(text, text)
  from public, anon, authenticated;
grant execute on function public.stored_file_etag(text), public.record_checked_file(text, text)
  to service_role;

-- 2. The accepted types, by the ending of the file name.
create function public.file_type_for(p_file_name text)
returns text language sql immutable set search_path = '' as $$
  select case lower(substring(btrim(p_file_name) from '\.([^.]+)$'))
    when 'pdf'  then 'application/pdf'
    when 'png'  then 'image/png'
    when 'jpg'  then 'image/jpeg'
    when 'jpeg' then 'image/jpeg'
    when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  end;
$$;

-- "not valid": applies to new uploads, without judging rows that already exist.
alter table public.document_uploads
  add constraint document_uploads_accepted_type
  check (public.file_type_for(file_name) is not null) not valid;

-- 3. The gate. A trigger, so it covers every function that adds a revision, now and later.
create function public.require_checked_file()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;   -- sample data and administration, not a user
  end if;
  if public.file_type_for(new.file_name) is distinct from new.content_type then
    raise exception 'That file type is not accepted. Use PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx).';
  end if;
  if not exists (select 1 from public.checked_files c
                 where c.storage_path = new.storage_path
                   and c.etag = public.stored_file_etag(new.storage_path)) then
    raise exception 'The file has not passed the file check. Upload it again.';
  end if;
  return new;
end;
$$;

create trigger document_revisions_require_checked_file
  before insert on public.document_revisions
  for each row execute function public.require_checked_file();
