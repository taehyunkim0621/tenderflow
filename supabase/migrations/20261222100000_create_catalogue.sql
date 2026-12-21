-- Migration 2: the tender catalogue (projects, tenders, trade packages)
--
-- This is the PUBLIC MARKET data every logged-in user may browse. It contains nothing
-- personal: "saved", "interested", "quoting" etc. come later and belong to each organisation.
--
--   organisations (head contractor)      project
--             \                           /
--              \-------- tender ---------/        one tender = one head contractor's
--                          |                      opportunity on one project
--                    trade_packages               scopes of work inside that tender

-- ---------------------------------------------------------------------------
-- 1. Fixed lists (enums). Same values as the TypeScript types in types/.
-- ---------------------------------------------------------------------------
create type public.australian_state as enum
  ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT');

create type public.project_category as enum
  ('COMMERCIAL', 'APARTMENTS', 'EDUCATION', 'HEALTH', 'INDUSTRIAL', 'CIVIL');

create type public.tender_status as enum
  ('DRAFT', 'OPEN', 'CLOSED', 'AWARDED', 'CANCELLED');

create type public.trade as enum
  ('ELECTRICAL', 'PLUMBING', 'CONCRETE', 'CARPENTRY', 'HVAC',
   'PAINTING', 'ROOFING', 'STEELWORK', 'EARTHWORKS');

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

-- The real construction job. It exists once, however many head contractors tender it.
create table public.projects (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(btrim(name)) between 1 and 200),
  description          text not null default '',
  suburb               text not null check (char_length(btrim(suburb)) between 1 and 100),
  state                public.australian_state not null,
  category             public.project_category not null,
  -- Whole Australian dollars. NULL = the project does not publish a value.
  estimated_value_min  bigint check (estimated_value_min >= 0),
  estimated_value_max  bigint check (estimated_value_max >= 0),
  created_at           timestamptz not null default now(),
  -- A range may not run backwards. (If either side is NULL the check passes.)
  constraint projects_value_range_ok check (estimated_value_min <= estimated_value_max)
);

-- One head contractor's opportunity on one project.
create table public.tenders (
  id                  uuid primary key default gen_random_uuid(),
  project_id          uuid not null references public.projects (id) on delete restrict,
  head_contractor_id  uuid not null references public.organisations (id) on delete restrict,
  status              public.tender_status not null default 'DRAFT',
  opens_at            timestamptz not null,
  closes_at           timestamptz not null,
  created_at          timestamptz not null default now(),
  constraint tenders_closes_after_opens check (closes_at > opens_at),
  -- A head contractor can only tender a given project once.
  constraint tenders_one_per_project_and_head_contractor unique (project_id, head_contractor_id)
);

-- One scope of work inside a tender, e.g. "Hydraulics and Plumbing Services".
create table public.trade_packages (
  id             uuid primary key default gen_random_uuid(),
  tender_id      uuid not null references public.tenders (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 200),
  trade          public.trade not null,
  description    text not null default '',
  quote_due_at   timestamptz not null,
  created_at     timestamptz not null default now()
);

-- Foreign keys are not indexed automatically. These make "all packages of a tender" and
-- "all tenders of a head contractor" fast. (project_id is already covered by the unique
-- constraint above, which starts with project_id.)
create index tenders_head_contractor_id_idx on public.tenders (head_contractor_id);
create index trade_packages_tender_id_idx   on public.trade_packages (tender_id);

-- A tender must be run by a HEAD_CONTRACTOR organisation. A CHECK cannot look at another
-- table, so a small trigger enforces it.
create function public.check_tender_head_contractor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organisations
    where id = new.head_contractor_id and type = 'HEAD_CONTRACTOR'
  ) then
    raise exception 'a tender must belong to a HEAD_CONTRACTOR organisation';
  end if;
  return new;
end;
$$;

create trigger tenders_check_head_contractor
  before insert or update of head_contractor_id on public.tenders
  for each row execute function public.check_tender_head_contractor();

-- ---------------------------------------------------------------------------
-- 3. Row level security: two locks, as in migration 1
-- ---------------------------------------------------------------------------
alter table public.projects       enable row level security;
alter table public.tenders        enable row level security;
alter table public.trade_packages enable row level security;

-- Lock 1 (GRANT): start from nothing, then allow logged-in users to READ only.
-- No INSERT/UPDATE/DELETE is granted to anyone, so the browser can never write here.
revoke all on public.projects, public.tenders, public.trade_packages from anon, authenticated;
grant select on public.projects, public.tenders, public.trade_packages to authenticated;

-- Lock 2 (policies): which ROWS a logged-in user may read.
-- Drafts are a head contractor's work in progress, so they are hidden from everyone for now.
create policy "signed-in users can read published tenders"
  on public.tenders for select to authenticated
  using (status <> 'DRAFT');

-- The sub-selects below are themselves filtered by the tenders policy above,
-- so a project or package is visible only through a tender that is visible.
create policy "signed-in users can read projects that have a published tender"
  on public.projects for select to authenticated
  using (exists (select 1 from public.tenders t where t.project_id = projects.id));

create policy "signed-in users can read packages of published tenders"
  on public.trade_packages for select to authenticated
  using (exists (select 1 from public.tenders t where t.id = trade_packages.tender_id));
