-- Iteration 3, feature 4 (step 2): the choices made for one tender's proposal.
-- See docs/iteration-3/04-proposal.md
--
--   tenders ──0..1── proposals ──< proposal_people    >── key_people
--                                ──< proposal_projects  >── past_projects
--                                ──< proposal_documents >── company_documents
--
-- The client is kept here and not on the project, because subcontractors can see projects.

create table public.proposals (
  tender_id                 uuid primary key references public.tenders (id) on delete cascade,
  organisation_id           uuid not null references public.organisations (id) on delete cascade,
  client_name               text not null default '' check (char_length(client_name) <= 200),
  client_contact            text not null default '' check (char_length(client_contact) <= 200),
  client_address            text not null default '' check (char_length(client_address) <= 500),
  template                  text not null default 'CLASSIC' check (template in ('CLASSIC')),
  -- The sections to include, in order. The cover page is always first, so it is not listed.
  sections                  text[] not null check (sections <@ array[
    'COVER_LETTER', 'PRICE', 'TEAM', 'PAST_PROJECTS', 'APPROACH', 'SUBCONTRACTORS', 'INSURANCES']),
  proposal_date             date,   -- empty = the day the PDF is created
  validity_days             int not null default 90 check (validity_days between 1 and 365),
  show_subcontractor_values boolean not null default false,
  cover_letter              text not null default '' check (char_length(cover_letter) <= 5000),
  approach                  text not null default '' check (char_length(approach) <= 10000),
  job_notes                 text not null default '' check (char_length(job_notes) <= 5000),
  updated_at                timestamptz not null default clock_timestamp(),
  -- So the join tables can point at both columns.
  unique (tender_id, organisation_id)
);

alter table public.key_people    add unique (organisation_id, id);
alter table public.past_projects add unique (organisation_id, id);

-- The join tables: one row per tick. organisation_id is in BOTH foreign keys, so a
-- proposal can only link to its own company's things.
create table public.proposal_people (
  tender_id       uuid not null,
  organisation_id uuid not null,
  person_id       uuid not null,
  primary key (tender_id, person_id),
  foreign key (tender_id, organisation_id)
    references public.proposals (tender_id, organisation_id) on delete cascade,
  foreign key (organisation_id, person_id)
    references public.key_people (organisation_id, id) on delete cascade
);

create table public.proposal_projects (
  tender_id       uuid not null,
  organisation_id uuid not null,
  project_id      uuid not null,   -- a past project
  primary key (tender_id, project_id),
  foreign key (tender_id, organisation_id)
    references public.proposals (tender_id, organisation_id) on delete cascade,
  foreign key (organisation_id, project_id)
    references public.past_projects (organisation_id, id) on delete cascade
);

create table public.proposal_documents (
  tender_id       uuid not null,
  organisation_id uuid not null,
  document_id     uuid not null,
  primary key (tender_id, document_id),
  foreign key (tender_id, organisation_id)
    references public.proposals (tender_id, organisation_id) on delete cascade,
  -- No cascade: a document in a proposal cannot be removed.
  foreign key (organisation_id, document_id)
    references public.company_documents (organisation_id, id)
);
create index proposal_people_person_idx     on public.proposal_people (person_id);
create index proposal_projects_project_idx  on public.proposal_projects (project_id);
create index proposal_documents_document_idx on public.proposal_documents (document_id);

-- Only the owning company reads. Writes happen only through the function below.
alter table public.proposals          enable row level security;
alter table public.proposal_people    enable row level security;
alter table public.proposal_projects  enable row level security;
alter table public.proposal_documents enable row level security;
revoke all on public.proposals, public.proposal_people, public.proposal_projects,
  public.proposal_documents from anon, authenticated;
grant select on public.proposals, public.proposal_people, public.proposal_projects,
  public.proposal_documents to authenticated;
create policy "head contractors read their own proposals"
  on public.proposals for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own proposal people"
  on public.proposal_people for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own proposal projects"
  on public.proposal_projects for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));
create policy "head contractors read their own proposal documents"
  on public.proposal_documents for select to authenticated
  using (organisation_id = (select public.my_head_contractor_id()));

-- Saves the form and every tick together: if any part fails, nothing changes.
-- p_seen_updated_at is what the page was loaded with (null = never saved).
create function public.save_proposal(
  p_tender_id uuid, p_client_name text, p_client_contact text, p_client_address text,
  p_sections text[], p_proposal_date date, p_validity_days int, p_show_values boolean,
  p_cover_letter text, p_approach text, p_job_notes text,
  p_person_ids uuid[], p_project_ids uuid[], p_document_ids uuid[],
  p_seen_updated_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
-- Same rule as a bid: your own published tender, not cancelled. This also locks the tender,
-- so two saves happen one after the other.
declare v_tender public.tenders := public.require_biddable_tender(p_tender_id);
begin
  if (select s.updated_at from public.proposals s where s.tender_id = v_tender.id)
     is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if (select count(*) <> count(distinct x) from unnest(p_sections) x) then
    raise exception 'A section is listed twice.';
  end if;

  insert into public.proposals
    (tender_id, organisation_id, client_name, client_contact, client_address, sections,
     proposal_date, validity_days, show_subcontractor_values, cover_letter, approach, job_notes)
  values (v_tender.id, v_tender.head_contractor_id,
    coalesce(btrim(p_client_name), ''), coalesce(btrim(p_client_contact), ''),
    coalesce(btrim(p_client_address), ''), coalesce(p_sections, '{}'),
    p_proposal_date, coalesce(p_validity_days, 90), coalesce(p_show_values, false),
    coalesce(btrim(p_cover_letter), ''), coalesce(btrim(p_approach), ''),
    coalesce(btrim(p_job_notes), ''))
  on conflict (tender_id) do update set
    client_name = excluded.client_name, client_contact = excluded.client_contact,
    client_address = excluded.client_address, sections = excluded.sections,
    proposal_date = excluded.proposal_date, validity_days = excluded.validity_days,
    show_subcontractor_values = excluded.show_subcontractor_values,
    cover_letter = excluded.cover_letter, approach = excluded.approach,
    job_notes = excluded.job_notes, updated_at = clock_timestamp();

  delete from public.proposal_people    where tender_id = v_tender.id;
  delete from public.proposal_projects  where tender_id = v_tender.id;
  delete from public.proposal_documents where tender_id = v_tender.id;
  begin
    insert into public.proposal_people (tender_id, organisation_id, person_id)
    select distinct v_tender.id, v_tender.head_contractor_id, x from unnest(p_person_ids) x;
    insert into public.proposal_projects (tender_id, organisation_id, project_id)
    select distinct v_tender.id, v_tender.head_contractor_id, x from unnest(p_project_ids) x;
    insert into public.proposal_documents (tender_id, organisation_id, document_id)
    select distinct v_tender.id, v_tender.head_contractor_id, x from unnest(p_document_ids) x;
  exception when foreign_key_violation then
    raise exception 'Something you ticked was removed. Reload the page.';
  end;
end;
$$;

revoke all on function public.save_proposal(uuid, text, text, text, text[], date, int,
  boolean, text, text, text, uuid[], uuid[], uuid[], timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_proposal(uuid, text, text, text, text[], date, int,
  boolean, text, text, text, uuid[], uuid[], uuid[], timestamptz)
  to authenticated;

-- Changed: a document ticked in a proposal cannot be removed, and the message says where.
-- A cancelled tender cannot be edited, so its ticks do not hold a document for ever.
create or replace function public.delete_company_document(p_document_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_org  uuid := public.require_head_contractor();
  v_path text;
  v_used text;
begin
  delete from public.proposal_documents s
  using public.tenders t
  where t.id = s.tender_id and t.status = 'CANCELLED'
    and s.document_id = p_document_id and s.organisation_id = v_org;

  select p.name into v_used
  from public.proposal_documents s
  join public.tenders t on t.id = s.tender_id
  join public.projects p on p.id = t.project_id
  where s.document_id = p_document_id and s.organisation_id = v_org
  limit 1;
  if found then
    raise exception 'This document is in the proposal for %. Untick it there first.', v_used;
  end if;

  if exists (select 1 from public.company_documents d
             where d.replaces_id = p_document_id and d.organisation_id = v_org) then
    raise exception 'A newer version replaces this one. Remove the newer one first.';
  end if;

  begin
    delete from public.company_documents d
    where d.id = p_document_id and d.organisation_id = v_org
    returning d.storage_path into v_path;
  exception when foreign_key_violation then
    -- Someone renewed or ticked it a moment ago.
    raise exception 'This document has just been used. Reload the page.';
  end;
  if v_path is null then
    raise exception 'Document not found.';
  end if;
  insert into public.document_file_removals (storage_path, organisation_id) values (v_path, v_org);
  return array[v_path];
end;
$$;
