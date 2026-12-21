import type { Tender } from "@/types/tender";

// Rule: each (projectId, headContractorId) pair may appear only once.
export const tenders: Tender[] = [
  // Two head contractors tendering the SAME project
  {
    id: "tender-docklands-apex",
    projectId: "proj-docklands-tower",
    headContractorId: "org-apex",
    status: "OPEN",
    opensAt: "2026-12-01T09:00:00+11:00",
    closesAt: "2027-01-22T17:00:00+11:00",
  },
  {
    id: "tender-docklands-birch",
    projectId: "proj-docklands-tower",
    headContractorId: "org-birch",
    status: "OPEN",
    opensAt: "2026-11-24T09:00:00+11:00",
    closesAt: "2026-12-23T17:00:00+11:00", // closes in two days: "closing soon"
  },

  // More open tenders
  {
    id: "tender-riverbend-harbourline",
    projectId: "proj-riverbend-apartments",
    headContractorId: "org-harbourline",
    status: "OPEN",
    opensAt: "2026-12-10T09:00:00+11:00",
    closesAt: "2027-02-05T17:00:00+11:00",
  },
  {
    id: "tender-westfield-birch",
    projectId: "proj-westfield-primary",
    headContractorId: "org-birch",
    status: "OPEN",
    opensAt: "2026-12-07T09:00:00+11:00",
    closesAt: "2027-01-14T17:00:00+11:00",
  },

  // Every other status
  {
    id: "tender-northgate-apex",
    projectId: "proj-northgate-hospital",
    headContractorId: "org-apex",
    status: "CLOSED",
    opensAt: "2026-10-26T09:00:00+11:00",
    closesAt: "2026-12-10T17:00:00+11:00",
  },
  {
    id: "tender-tullamarine-harbourline",
    projectId: "proj-tullamarine-warehouse",
    headContractorId: "org-harbourline",
    status: "AWARDED",
    opensAt: "2026-09-28T09:00:00+10:00",
    closesAt: "2026-11-20T17:00:00+11:00",
  },
  {
    id: "tender-gawler-apex",
    projectId: "proj-gawler-bridge",
    headContractorId: "org-apex",
    status: "DRAFT",
    opensAt: "2027-01-12T09:00:00+11:00",
    closesAt: "2027-03-01T17:00:00+11:00",
  },
  {
    id: "tender-riverbend-apex",
    projectId: "proj-riverbend-apartments",
    headContractorId: "org-apex",
    status: "CANCELLED",
    opensAt: "2026-11-10T09:00:00+11:00",
    closesAt: "2027-01-30T17:00:00+11:00",
  },
];
