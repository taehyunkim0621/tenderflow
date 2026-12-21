import { createClient } from "@/lib/supabase/server";
import type { NotQuotingReason, PackageTracking, PackageTrackingStatus } from "@/types/package-tracking";
import type { TradePackage } from "@/types/trade-package";

// Everything one subcontractor organisation has done or been sent,
// organised so a page can ask quick questions like
// "is this tender saved?" or "what is my status on this package?".
export type SubcontractorActivity = {
  savedTenderIds: Set<string>; // tenders on the watchlist
  invitedPackageIds: Set<string>; // packages the organisation was invited to quote
  trackingByPackageId: Map<string, PackageTracking>; // package id -> status row
};

type TrackingRow = {
  id: string;
  organisation_id: string;
  trade_package_id: string;
  status: PackageTrackingStatus;
  not_quoting_reason: NotQuotingReason | null;
  updated_at: string;
};

// SECURITY: two layers keep one company away from another's pipeline.
//  1. The database: row level security only ever returns rows of the signed-in
//     user's own organisation, whatever we ask for.
//  2. Here: every query also filters by `subcontractorId` (the signed-in
//     organisation, from getCurrentSubcontractorId), so the code says what it means.
export async function getSubcontractorActivity(
  subcontractorId: string,
): Promise<SubcontractorActivity> {
  const supabase = await createClient();

  // Three independent queries, started together and awaited together.
  const [watchlist, invitations, trackings] = await Promise.all([
    supabase
      .from("watchlist_items")
      .select("tender_id")
      .eq("organisation_id", subcontractorId)
      .overrideTypes<{ tender_id: string }[], { merge: false }>(),
    supabase
      .from("package_invitations")
      .select("trade_package_id")
      .eq("organisation_id", subcontractorId)
      .overrideTypes<{ trade_package_id: string }[], { merge: false }>(),
    supabase
      .from("package_trackings")
      .select("id, organisation_id, trade_package_id, status, not_quoting_reason, updated_at")
      .eq("organisation_id", subcontractorId)
      .overrideTypes<TrackingRow[], { merge: false }>(),
  ]);

  const failed = watchlist.error ?? invitations.error ?? trackings.error;
  if (failed) throw new Error(`Could not load your activity: ${failed.message}`);

  return {
    savedTenderIds: new Set((watchlist.data ?? []).map((row) => row.tender_id)),
    invitedPackageIds: new Set((invitations.data ?? []).map((row) => row.trade_package_id)),
    trackingByPackageId: new Map(
      (trackings.data ?? []).map(
        (row) =>
          [
            row.trade_package_id,
            {
              id: row.id,
              subcontractorId: row.organisation_id,
              tradePackageId: row.trade_package_id,
              status: row.status,
              // The database stores "no reason" as null; our type leaves the field out.
              notQuotingReason: row.not_quoting_reason ?? undefined,
              updatedAt: row.updated_at,
            } satisfies PackageTracking,
          ] as const,
      ),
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
