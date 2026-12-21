import type { Organisation } from "@/types/organisation";

export const organisations: Organisation[] = [
  // Head contractors (they run tenders)
  { id: "org-apex", name: "Apex Constructions", type: "HEAD_CONTRACTOR" },
  { id: "org-birch", name: "Birch Builders", type: "HEAD_CONTRACTOR" },
  { id: "org-harbourline", name: "Harbourline Group", type: "HEAD_CONTRACTOR" },

  // Subcontractors (they quote on tenders)
  { id: "org-brightspark", name: "Bright Spark Electrical", type: "SUBCONTRACTOR" },
  { id: "org-southerncross", name: "Southern Cross Plumbing", type: "SUBCONTRACTOR" },
];
