import type { PackageInvitation } from "@/types/package-invitation";

// Rule: each (subcontractorId, tradePackageId) pair may appear only once.
// The inviting head contractor is not stored: it is the package's tender's head contractor.
export const packageInvitations: PackageInvitation[] = [
  // Invited and has not responded yet (no PackageTracking row for it)
  {
    id: "inv-brightspark-riverbend-electrical",
    tradePackageId: "pkg-riverbend-harbourline-electrical",
    subcontractorId: "org-brightspark",
    invitedAt: "2026-12-18T11:00:00+11:00",
  },

  // Invited, then accepted: this one will also get a QUOTING tracking row
  {
    id: "inv-brightspark-docklands-birch-electrical",
    tradePackageId: "pkg-docklands-birch-electrical",
    subcontractorId: "org-brightspark",
    invitedAt: "2026-11-26T09:45:00+11:00",
  },
];
