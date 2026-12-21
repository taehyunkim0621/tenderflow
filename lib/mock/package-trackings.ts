import type { PackageTracking } from "@/types/package-tracking";

// Rule: each (subcontractorId, tradePackageId) pair may appear only once.
// A package with NO row here is "not reviewed" for that subcontractor.
export const packageTrackings: PackageTracking[] = [
  // Bright Spark Electrical
  {
    id: "track-brightspark-docklands-apex-electrical",
    subcontractorId: "org-brightspark",
    tradePackageId: "pkg-docklands-apex-electrical",
    status: "INTERESTED", // found on the noticeboard, not invited
    updatedAt: "2026-12-06T09:20:00+11:00",
  },
  {
    id: "track-brightspark-docklands-birch-electrical",
    subcontractorId: "org-brightspark",
    tradePackageId: "pkg-docklands-birch-electrical",
    status: "QUOTING", // came from an invitation, then accepted
    updatedAt: "2026-11-28T16:05:00+11:00",
  },
  {
    id: "track-brightspark-northgate-apex-electrical",
    subcontractorId: "org-brightspark",
    tradePackageId: "pkg-northgate-apex-electrical",
    status: "QUOTED", // the tender has since closed
    updatedAt: "2026-12-07T15:40:00+11:00",
  },
  {
    id: "track-brightspark-westfield-birch-electrical",
    subcontractorId: "org-brightspark",
    tradePackageId: "pkg-westfield-birch-electrical",
    status: "NOT_QUOTING",
    notQuotingReason: "TOO_BUSY",
    updatedAt: "2026-12-09T12:10:00+11:00",
  },

  {
    id: "track-brightspark-riverbend-apex-electrical",
    subcontractorId: "org-brightspark",
    tradePackageId: "pkg-riverbend-apex-electrical",
    status: "INTERESTED", // then the head contractor cancelled this tender
    updatedAt: "2026-11-15T13:30:00+11:00",
  },

  // Southern Cross Plumbing
  {
    id: "track-southerncross-riverbend-harbourline-plumbing",
    subcontractorId: "org-southerncross",
    tradePackageId: "pkg-riverbend-harbourline-plumbing",
    status: "INTERESTED",
    updatedAt: "2026-12-13T10:00:00+11:00",
  },
];
