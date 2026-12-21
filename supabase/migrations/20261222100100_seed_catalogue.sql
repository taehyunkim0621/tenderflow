-- Migration 3: sample catalogue data (fictional), generated from lib/mock/*.ts
--
-- Kept separate from migration 2 so the STRUCTURE and the SAMPLE DATA can be changed
-- independently. Ids are fixed (not random) so the data can be re-created identically:
--   1xxxxxxx = head contractor organisations   2xxxxxxx = projects
--   3xxxxxxx = tenders                         4xxxxxxx = trade packages
-- The SUBCONTRACTOR organisations from the mock data are NOT created here: real
-- subcontractors get their organisation when they sign up.

insert into public.organisations (id, name, type) values
  ('10000000-0000-4000-8000-000000000001', 'Apex Constructions', 'HEAD_CONTRACTOR'),
  ('10000000-0000-4000-8000-000000000002', 'Birch Builders', 'HEAD_CONTRACTOR'),
  ('10000000-0000-4000-8000-000000000003', 'Harbourline Group', 'HEAD_CONTRACTOR');

insert into public.projects (id, name, description, suburb, state, category, estimated_value_min, estimated_value_max) values
  ('20000000-0000-4000-8000-000000000001', 'Docklands Tower', '32-storey commercial office tower with ground-floor retail and three basement car park levels.', 'Docklands', 'VIC', 'COMMERCIAL', 180000000, 220000000),
  ('20000000-0000-4000-8000-000000000002', 'Riverbend Apartments', 'Two 12-storey residential buildings with 240 apartments and a shared podium.', 'Newstead', 'QLD', 'APARTMENTS', 90000000, 110000000),
  ('20000000-0000-4000-8000-000000000003', 'Westfield Primary School Upgrade', 'New two-storey learning block, refurbished library and upgraded sports courts.', 'Campbelltown', 'NSW', 'EDUCATION', 12000000, 15000000),
  ('20000000-0000-4000-8000-000000000004', 'Northgate Hospital Expansion', 'New emergency department and 60-bed inpatient ward, built beside the operating hospital.', 'Joondalup', 'WA', 'HEALTH', 140000000, 170000000),
  ('20000000-0000-4000-8000-000000000005', 'Tullamarine Distribution Centre', '28,000 sqm cold-storage warehouse with offices and a heavy-vehicle hardstand.', 'Tullamarine', 'VIC', 'INDUSTRIAL', null, null),
  ('20000000-0000-4000-8000-000000000006', 'Gawler River Bridge Replacement', 'Replacement of the existing road bridge with a two-lane bridge and shared path.', 'Gawler', 'SA', 'CIVIL', 25000000, null);

insert into public.tenders (id, project_id, head_contractor_id, status, opens_at, closes_at) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'OPEN', '2026-12-01T09:00:00+11:00', '2027-01-22T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'OPEN', '2026-11-24T09:00:00+11:00', '2026-12-23T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'OPEN', '2026-12-10T09:00:00+11:00', '2027-02-05T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'OPEN', '2026-12-07T09:00:00+11:00', '2027-01-14T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'CLOSED', '2026-10-26T09:00:00+11:00', '2026-12-10T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003', 'AWARDED', '2026-09-28T09:00:00+10:00', '2026-11-20T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'DRAFT', '2027-01-12T09:00:00+11:00', '2027-03-01T17:00:00+11:00'),
  ('30000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'CANCELLED', '2026-11-10T09:00:00+11:00', '2027-01-30T17:00:00+11:00');

insert into public.trade_packages (id, tender_id, name, trade, description, quote_due_at) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Base Build and Tenancy Electrical', 'ELECTRICAL', 'Main switchboards, risers, lighting and power to all office floors and retail tenancies.', '2027-01-15T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'Hydraulics and Plumbing Services', 'PLUMBING', 'Water supply, sanitary drainage, stormwater and fire hydrant connections.', '2027-01-15T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001', 'Concrete Frame and Slabs', 'CONCRETE', 'Supply and place reinforced concrete columns, core walls and suspended slabs.', '2027-01-20T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001', 'Mechanical Ventilation and Air Conditioning', 'HVAC', 'Chillers, air handling units, ductwork and controls for all floors.', '2027-01-20T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000002', 'Electrical Services', 'ELECTRICAL', 'Complete electrical installation including fire alarm interface.', '2026-12-22T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000002', 'HVAC Services', 'HVAC', 'Supply and installation of all mechanical services.', '2026-12-22T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000003', 'Apartment Electrical and Communications', 'ELECTRICAL', 'Power, lighting, data and intercom for 240 apartments and common areas.', '2027-01-29T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000008', '30000000-0000-4000-8000-000000000003', 'Wet Areas and Hydraulics', 'PLUMBING', 'Bathroom, kitchen and laundry plumbing for both buildings.', '2027-01-29T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000003', 'Roofing and Waterproofing', 'ROOFING', 'Metal roofing, podium waterproofing and balcony membranes.', '2027-02-03T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000004', 'Electrical and Data, Learning Block', 'ELECTRICAL', 'Power, lighting, data cabling and classroom AV outlets.', '2027-01-12T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000004', 'Internal and External Painting', 'PAINTING', 'Painting of new building and refurbished library.', '2027-01-12T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000004', 'Joinery and Fit-out', 'CARPENTRY', 'Classroom joinery, doors, shelving and library fit-out.', '2027-01-13T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000013', '30000000-0000-4000-8000-000000000005', 'Hospital Electrical and Emergency Power', 'ELECTRICAL', 'Essential power, generators, UPS and lighting for the new wing.', '2026-12-08T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000014', '30000000-0000-4000-8000-000000000005', 'HVAC and Medical Air', 'HVAC', 'Air conditioning, theatre-grade filtration and medical air systems.', '2026-12-08T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000015', '30000000-0000-4000-8000-000000000006', 'Tilt Panels and Warehouse Slab', 'CONCRETE', 'Precast tilt-up wall panels and the heavy-duty warehouse floor.', '2026-11-18T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000016', '30000000-0000-4000-8000-000000000006', 'Structural Steel and Roof Frame', 'STEELWORK', 'Portal frames, purlins and roof bracing.', '2026-11-18T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000017', '30000000-0000-4000-8000-000000000007', 'Bulk Earthworks and Approaches', 'EARTHWORKS', 'Excavation, embankments and road approaches either side of the river.', '2027-02-22T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000018', '30000000-0000-4000-8000-000000000007', 'Bridge Piers and Deck', 'CONCRETE', 'Piles, piers, abutments and precast deck beams.', '2027-02-22T17:00:00+11:00'),
  ('40000000-0000-4000-8000-000000000019', '30000000-0000-4000-8000-000000000008', 'Electrical Services', 'ELECTRICAL', 'Complete electrical installation for both buildings.', '2027-01-25T17:00:00+11:00');
