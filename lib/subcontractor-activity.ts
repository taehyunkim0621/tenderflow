import { packageInvitations } from "@/lib/mock/package-invitations";
import { packageTrackings } from "@/lib/mock/package-trackings";
import { watchlistItems } from "@/lib/mock/watchlist-items";
import type { PackageTracking } from "@/types/package-tracking";
import type { TradePackage } from "@/types/trade-package";

// Everything one subcontractor organisation has done or been sent,
// organised so a page can ask quick questions like
// "is this tender saved?" or "what is my status on this package?".
export type SubcontractorActivity = {
  savedTenderIds: Set<string>; // tenders on the watchlist
  invitedPackageIds: Set<string>; // packages the organisation was invited to quote
  trackingByPackageId: Map<string, PackageTracking>; // package id -> status row
};

// SECURITY: this is the only place that reads these three lists, and it
// always filters by `subcontractorId`. One company must never see another's
// pipeline, so callers pass in the id of the signed-in organisation.
export async function getSubcontractorActivity(
  subcontractorId: string,
): Promise<SubcontractorActivity> {
  return {
    savedTenderIds: new Set(
      watchlistItems
        .filter((item) => item.subcontractorId === subcontractorId)
        .map((item) => item.tenderId),
    ),
    invitedPackageIds: new Set(
      packageInvitations
        .filter((invitation) => invitation.subcontractorId === subcontractorId)
        .map((invitation) => invitation.tradePackageId),
    ),
    trackingByPackageId: new Map(
      packageTrackings
        .filter((tracking) => tracking.subcontractorId === subcontractorId)
        .map((tracking) => [tracking.tradePackageId, tracking] as const),
    ),
  };
}

// "Invited to the tender" means invited to at least one of its packages.
export function isInvitedToAnyPackage(
  tradePackages: TradePackage[],
  activity: SubcontractorActivity,
): boolean {
  return tradePackages.some((pkg) => activity.invitedPackageIds.has(pkg.id));
}
