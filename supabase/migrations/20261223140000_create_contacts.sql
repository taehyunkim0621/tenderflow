-- Contacts: a person at a head contractor that subcontractors can ask about a tender.
--
-- A contact is NOT a user: they do not log in. One contact can look after many tenders and
-- packages, so tenders and trade_packages each point at a contact (no join table needed).
--
--   tenders.contact_id         the main contact (optional)
--   trade_packages.contact_id  only when a package has a different one (optional)

-- ---------------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------------
create table public.contacts (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete restrict,
  name            text not null check (char_length(btrim(name)) between 1 and 200),
  job_title       text check (job_title is null or char_length(btrim(job_title)) between 1 and 100),
  email           text not null check (char_length(email) <= 320 and email ~ '^[^@\s?&]+@[^@\s?&]+$'),
  phone           text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,30}$'),
  created_at      timestamptz not null default now(),

  -- Lets tenders point at (their head contractor, contact) as a pair. See below.
  constraint contacts_organisation_and_id_unique unique (organisation_id, id)
);

-- ---------------------------------------------------------------------------
-- 2. Who the contact is for
-- ---------------------------------------------------------------------------
alter table public.tenders
  add column contact_id uuid,
  -- The contact must work for THIS tender's head contractor. Skipped when contact_id is empty.
  add constraint tenders_contact_works_for_head_contractor
    foreign key (head_contractor_id, contact_id)
    references public.contacts (organisation_id, id)
    on delete restrict;

alter table public.trade_packages
  add column contact_id uuid references public.contacts (id) on delete restrict;

create index tenders_contact_idx        on public.tenders (head_contractor_id, contact_id);
create index trade_packages_contact_idx on public.trade_packages (contact_id);

-- ---------------------------------------------------------------------------
-- 3. Rules a foreign key cannot express (they need to look at another table)
-- ---------------------------------------------------------------------------
-- Contacts belong to head contractors, and never move to a different company
-- (a person who changes employer gets a new contact row).
create function public.check_contact_organisation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.organisation_id <> old.organisation_id then
    raise exception 'A contact cannot move to another organisation';
  end if;
  if not exists (
    select 1 from public.organisations
    where id = new.organisation_id and type = 'HEAD_CONTRACTOR'
  ) then
    raise exception 'Contacts must belong to a HEAD_CONTRACTOR organisation';
  end if;
  return new;
end;
$$;

create trigger contacts_check_organisation
  before insert or update of organisation_id on public.contacts
  for each row execute function public.check_contact_organisation();

-- A package's contact must work for the head contractor of the package's tender.
create function public.check_package_contact()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.contact_id is not null and not exists (
    select 1
    from public.tenders t
    join public.contacts c on c.organisation_id = t.head_contractor_id
    where t.id = new.tender_id and c.id = new.contact_id
  ) then
    raise exception 'The package contact must work for the tender''s head contractor';
  end if;
  return new;
end;
$$;

create trigger trade_packages_check_contact
  before insert or update of contact_id, tender_id on public.trade_packages
  for each row execute function public.check_package_contact();

-- ...and the same rule must hold if a tender is handed to another head contractor.
create function public.check_tender_package_contacts()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1
    from public.trade_packages p
    join public.contacts c on c.id = p.contact_id
    where p.tender_id = new.id and c.organisation_id <> new.head_contractor_id
  ) then
    raise exception 'A package contact works for a different head contractor';
  end if;
  return new;
end;
$$;

create trigger tenders_check_package_contacts
  before update of head_contractor_id on public.tenders
  for each row execute function public.check_tender_package_contacts();

-- ---------------------------------------------------------------------------
-- 4. Security: signed-in users can read; nobody can write through the API
-- ---------------------------------------------------------------------------
alter table public.contacts enable row level security;
revoke all on public.contacts from anon, authenticated;
grant select on public.contacts to authenticated;

create policy "signed-in users can read contacts"
  on public.contacts for select to authenticated
  using (true);
