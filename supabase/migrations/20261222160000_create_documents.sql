-- Documents: the drawings, specifications, addenda etc. attached to a tender or one of its packages.
--
--   documents          the stable thing:  "Architectural Drawing, A101"
--   document_revisions each uploaded version of it: A, B, C ... (the file itself lives in Storage)
--
-- Subcontractors only READ these. Head contractors will upload them in a later feature, so for now
-- nobody can write through the API: rows and files are added by the owner/service role (dev seed).
-- Files are in a PRIVATE bucket; the app hands out short-lived signed links after checking access.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create type public.document_category as enum
  ('DRAWING', 'SPECIFICATION', 'SCHEDULE', 'ADDENDUM', 'SCOPE_OF_WORKS', 'TENDER_FORM', 'OTHER');

-- To point a document at "this tender AND this package" the database must be able to check the
-- package really belongs to that tender. A foreign key can only target a unique pair, so make
-- (tender_id, id) unique. (id is already the primary key, so this never rejects anything new.)
alter table public.trade_packages
  add constraint trade_packages_tender_and_id_unique unique (tender_id, id);

create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  tender_id        uuid not null references public.tenders (id) on delete restrict,
  -- Empty = the document applies to the whole tender. Set = it belongs to one package.
  trade_package_id uuid,
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  -- The head contractor's own reference, e.g. "A101". Optional.
  document_number  text check (document_number is null or char_length(btrim(document_number)) between 1 and 50),
  category         public.document_category not null,
  created_at       timestamptz not null default now(),

  -- The package must belong to the SAME tender. When trade_package_id is empty the check is
  -- skipped (that is how Postgres treats a foreign key with a missing part), which is what we want.
  constraint documents_package_in_same_tender
    foreign key (tender_id, trade_package_id)
    references public.trade_packages (tender_id, id)
    on delete restrict
);

create index documents_tender_id_idx on public.documents (tender_id);
create index documents_trade_package_id_idx on public.documents (trade_package_id);

create table public.document_revisions (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references public.documents (id) on delete restrict,
  -- 1, 2, 3 ... used for ordering. The CURRENT revision is the one with the highest sequence.
  sequence     integer not null check (sequence >= 1),
  -- What the head contractor calls it: "A", "B", "C", "P1", "Rev 2" ...
  label        text not null check (char_length(btrim(label)) between 1 and 20),
  file_name    text not null check (char_length(btrim(file_name)) between 1 and 255),
  content_type text not null check (content_type in (
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )),
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 52428800), -- 50 MB
  -- Where the file is in the 'tender-documents' bucket. Unique: one file per revision.
  storage_path text not null unique
                 check (char_length(storage_path) between 1 and 500
                        and storage_path !~ '^/' and storage_path !~ '\.\.'),
  note         text check (note is null or char_length(note) <= 500), -- "Updated fire alarm layout"
  uploaded_at  timestamptz not null default now(),

  -- A document has one revision per number and one per label. These two also index
  -- "all revisions of this document".
  constraint revisions_one_per_sequence unique (document_id, sequence),
  constraint revisions_one_per_label    unique (document_id, label)
);

-- ---------------------------------------------------------------------------
-- 2. Row level security: read-only for signed-in users
-- ---------------------------------------------------------------------------
alter table public.documents          enable row level security;
alter table public.document_revisions enable row level security;

revoke all on public.documents, public.document_revisions from anon, authenticated;
grant select on public.documents, public.document_revisions to authenticated;
-- No insert / update / delete is granted and no policy allows one. A published revision is a
-- record: a correction is a NEW revision, never an edit.

-- The sub-selects are themselves filtered by the tenders policy, so documents of a DRAFT tender
-- stay hidden (the same trick as trade_packages).
create policy "signed-in users can read documents of published tenders"
  on public.documents for select to authenticated
  using (exists (select 1 from public.tenders t where t.id = documents.tender_id));

create policy "signed-in users can read revisions of visible documents"
  on public.document_revisions for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_revisions.document_id));

-- ---------------------------------------------------------------------------
-- 3. The private file bucket
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tender-documents', 'tender-documents',
  false,                    -- private: no public URLs
  52428800,                 -- 50 MB
  array[
    'application/pdf', 'image/png', 'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

-- A signed-in user may fetch (or ask for a signed link to) a file ONLY if a revision that they are
-- allowed to see points at it. So a file that no visible revision mentions cannot be reached, and
-- nothing in this bucket is writable through the API.
create policy "signed-in users read files of visible document revisions"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'tender-documents'
    and exists (select 1 from public.document_revisions r where r.storage_path = name)
  );
