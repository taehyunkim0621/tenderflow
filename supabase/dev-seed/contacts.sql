-- DEVELOPMENT SEED (not a migration): fictional head contractor contacts.
--
--   npx supabase db query -f supabase/dev-seed/contacts.sql      (local database)
--
-- Needs migrations up to 20261223140000_create_contacts and the seeded catalogue.
-- Safe to run twice: existing contacts are left alone, and a tender or package that
-- already has a contact keeps it. Phone numbers are from the range set aside for fiction.

do $$
declare
  apex      uuid := '10000000-0000-4000-8000-000000000001';
  birch     uuid := '10000000-0000-4000-8000-000000000002';
  harbour   uuid := '10000000-0000-4000-8000-000000000003';
  priya     uuid := '50000000-0000-4000-8000-000000000001';
  marcus    uuid := '50000000-0000-4000-8000-000000000002';
  dana      uuid := '50000000-0000-4000-8000-000000000003';
  tom       uuid := '50000000-0000-4000-8000-000000000004';
begin
  insert into public.contacts (id, organisation_id, name, job_title, email, phone) values
    (priya,  apex,    'Priya Raman',    'Senior Estimator',       'priya.raman@example.com',    '0491 570 006'),
    (marcus, apex,    'Marcus Webb',    'Services Coordinator',   'marcus.webb@example.com',    '0491 570 156'),
    (dana,   birch,   'Dana Kovac',     'Contracts Administrator','dana.kovac@example.com',     '0491 570 157'),
    (tom,    harbour, 'Tom Nguyen',     'Estimator',              'tom.nguyen@example.com',     null)
  on conflict (id) do nothing;

  -- Every tender gets its head contractor's main contact.
  update public.tenders set contact_id =
    case head_contractor_id when apex then priya when birch then dana when harbour then tom end
  where contact_id is null and head_contractor_id in (apex, birch, harbour);

  -- One package with a different contact: Docklands (Apex) electrical.
  update public.trade_packages set contact_id = marcus
  where id = '40000000-0000-4000-8000-000000000001' and contact_id is null;
end;
$$;
