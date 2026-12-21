import type { Project } from "@/types/project";

export const projects: Project[] = [
  {
    id: "proj-docklands-tower",
    name: "Docklands Tower",
    description:
      "32-storey commercial office tower with ground-floor retail and three basement car park levels.",
    suburb: "Docklands",
    state: "VIC",
    category: "COMMERCIAL",
    estimatedValueMin: 180_000_000,
    estimatedValueMax: 220_000_000,
  },
  {
    id: "proj-riverbend-apartments",
    name: "Riverbend Apartments",
    description:
      "Two 12-storey residential buildings with 240 apartments and a shared podium.",
    suburb: "Newstead",
    state: "QLD",
    category: "APARTMENTS",
    estimatedValueMin: 90_000_000,
    estimatedValueMax: 110_000_000,
  },
  {
    id: "proj-westfield-primary",
    name: "Westfield Primary School Upgrade",
    description:
      "New two-storey learning block, refurbished library and upgraded sports courts.",
    suburb: "Campbelltown",
    state: "NSW",
    category: "EDUCATION",
    estimatedValueMin: 12_000_000,
    estimatedValueMax: 15_000_000,
  },
  {
    id: "proj-northgate-hospital",
    name: "Northgate Hospital Expansion",
    description:
      "New emergency department and 60-bed inpatient ward, built beside the operating hospital.",
    suburb: "Joondalup",
    state: "WA",
    category: "HEALTH",
    estimatedValueMin: 140_000_000,
    estimatedValueMax: 170_000_000,
  },
  {
    id: "proj-tullamarine-warehouse",
    name: "Tullamarine Distribution Centre",
    description:
      "28,000 sqm cold-storage warehouse with offices and a heavy-vehicle hardstand.",
    suburb: "Tullamarine",
    state: "VIC",
    category: "INDUSTRIAL",
    // No value published: estimatedValueMin and estimatedValueMax are left out.
  },
  {
    id: "proj-gawler-bridge",
    name: "Gawler River Bridge Replacement",
    description:
      "Replacement of the existing road bridge with a two-lane bridge and shared path.",
    suburb: "Gawler",
    state: "SA",
    category: "CIVIL",
    estimatedValueMin: 25_000_000,
    // Only a minimum is published here, so estimatedValueMax is left out.
  },
];
