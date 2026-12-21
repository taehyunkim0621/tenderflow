import type { TradePackage } from "@/types/trade-package";

export const tradePackages: TradePackage[] = [
  // Docklands Tower, Apex: one tender with four packages
  {
    id: "pkg-docklands-apex-electrical",
    tenderId: "tender-docklands-apex",
    name: "Base Build and Tenancy Electrical",
    trade: "ELECTRICAL",
    description:
      "Main switchboards, risers, lighting and power to all office floors and retail tenancies.",
    quoteDueAt: "2027-01-15T17:00:00+11:00",
  },
  {
    id: "pkg-docklands-apex-plumbing",
    tenderId: "tender-docklands-apex",
    name: "Hydraulics and Plumbing Services",
    trade: "PLUMBING",
    description:
      "Water supply, sanitary drainage, stormwater and fire hydrant connections.",
    quoteDueAt: "2027-01-15T17:00:00+11:00",
  },
  {
    id: "pkg-docklands-apex-concrete",
    tenderId: "tender-docklands-apex",
    name: "Concrete Frame and Slabs",
    trade: "CONCRETE",
    description:
      "Supply and place reinforced concrete columns, core walls and suspended slabs.",
    quoteDueAt: "2027-01-20T17:00:00+11:00",
  },
  {
    id: "pkg-docklands-apex-hvac",
    tenderId: "tender-docklands-apex",
    name: "Mechanical Ventilation and Air Conditioning",
    trade: "HVAC",
    description:
      "Chillers, air handling units, ductwork and controls for all floors.",
    quoteDueAt: "2027-01-20T17:00:00+11:00",
  },

  // Docklands Tower, Birch: same project, different head contractor, different packages
  {
    id: "pkg-docklands-birch-electrical",
    tenderId: "tender-docklands-birch",
    name: "Electrical Services",
    trade: "ELECTRICAL",
    description: "Complete electrical installation including fire alarm interface.",
    quoteDueAt: "2026-12-22T17:00:00+11:00",
  },
  {
    id: "pkg-docklands-birch-hvac",
    tenderId: "tender-docklands-birch",
    name: "HVAC Services",
    trade: "HVAC",
    description: "Supply and installation of all mechanical services.",
    quoteDueAt: "2026-12-22T17:00:00+11:00",
  },

  // Riverbend Apartments, Harbourline
  {
    id: "pkg-riverbend-harbourline-electrical",
    tenderId: "tender-riverbend-harbourline",
    name: "Apartment Electrical and Communications",
    trade: "ELECTRICAL",
    description:
      "Power, lighting, data and intercom for 240 apartments and common areas.",
    quoteDueAt: "2027-01-29T17:00:00+11:00",
  },
  {
    id: "pkg-riverbend-harbourline-plumbing",
    tenderId: "tender-riverbend-harbourline",
    name: "Wet Areas and Hydraulics",
    trade: "PLUMBING",
    description: "Bathroom, kitchen and laundry plumbing for both buildings.",
    quoteDueAt: "2027-01-29T17:00:00+11:00",
  },
  {
    id: "pkg-riverbend-harbourline-roofing",
    tenderId: "tender-riverbend-harbourline",
    name: "Roofing and Waterproofing",
    trade: "ROOFING",
    description: "Metal roofing, podium waterproofing and balcony membranes.",
    quoteDueAt: "2027-02-03T17:00:00+11:00",
  },

  // Westfield Primary School, Birch
  {
    id: "pkg-westfield-birch-electrical",
    tenderId: "tender-westfield-birch",
    name: "Electrical and Data, Learning Block",
    trade: "ELECTRICAL",
    description: "Power, lighting, data cabling and classroom AV outlets.",
    quoteDueAt: "2027-01-12T17:00:00+11:00",
  },
  {
    id: "pkg-westfield-birch-painting",
    tenderId: "tender-westfield-birch",
    name: "Internal and External Painting",
    trade: "PAINTING",
    description: "Painting of new building and refurbished library.",
    quoteDueAt: "2027-01-12T17:00:00+11:00",
  },
  {
    id: "pkg-westfield-birch-carpentry",
    tenderId: "tender-westfield-birch",
    name: "Joinery and Fit-out",
    trade: "CARPENTRY",
    description: "Classroom joinery, doors, shelving and library fit-out.",
    quoteDueAt: "2027-01-13T17:00:00+11:00",
  },

  // Northgate Hospital, Apex (tender already CLOSED)
  {
    id: "pkg-northgate-apex-electrical",
    tenderId: "tender-northgate-apex",
    name: "Hospital Electrical and Emergency Power",
    trade: "ELECTRICAL",
    description: "Essential power, generators, UPS and lighting for the new wing.",
    quoteDueAt: "2026-12-08T17:00:00+11:00",
  },
  {
    id: "pkg-northgate-apex-hvac",
    tenderId: "tender-northgate-apex",
    name: "HVAC and Medical Air",
    trade: "HVAC",
    description: "Air conditioning, theatre-grade filtration and medical air systems.",
    quoteDueAt: "2026-12-08T17:00:00+11:00",
  },

  // Tullamarine Distribution Centre, Harbourline (tender AWARDED)
  {
    id: "pkg-tullamarine-harbourline-concrete",
    tenderId: "tender-tullamarine-harbourline",
    name: "Tilt Panels and Warehouse Slab",
    trade: "CONCRETE",
    description: "Precast tilt-up wall panels and the heavy-duty warehouse floor.",
    quoteDueAt: "2026-11-18T17:00:00+11:00",
  },
  {
    id: "pkg-tullamarine-harbourline-steelwork",
    tenderId: "tender-tullamarine-harbourline",
    name: "Structural Steel and Roof Frame",
    trade: "STEELWORK",
    description: "Portal frames, purlins and roof bracing.",
    quoteDueAt: "2026-11-18T17:00:00+11:00",
  },

  // Gawler River Bridge, Apex (tender is a DRAFT)
  {
    id: "pkg-gawler-apex-earthworks",
    tenderId: "tender-gawler-apex",
    name: "Bulk Earthworks and Approaches",
    trade: "EARTHWORKS",
    description: "Excavation, embankments and road approaches either side of the river.",
    quoteDueAt: "2027-02-22T17:00:00+11:00",
  },
  {
    id: "pkg-gawler-apex-concrete",
    tenderId: "tender-gawler-apex",
    name: "Bridge Piers and Deck",
    trade: "CONCRETE",
    description: "Piles, piers, abutments and precast deck beams.",
    quoteDueAt: "2027-02-22T17:00:00+11:00",
  },

  // Riverbend Apartments, Apex (tender CANCELLED)
  {
    id: "pkg-riverbend-apex-electrical",
    tenderId: "tender-riverbend-apex",
    name: "Electrical Services",
    trade: "ELECTRICAL",
    description: "Complete electrical installation for both buildings.",
    quoteDueAt: "2027-01-25T17:00:00+11:00",
  },
];
