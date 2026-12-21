import { tradePackages } from "@/lib/mock/trade-packages";
import { getSubcontractorActivity } from "@/lib/subcontractor-activity";
import { getTenderById, type TenderWithDetails } from "@/lib/tenders";
import type { PackageTracking, PackageTrackingStatus } from "@/types/package-tracking";
import type { TradePackage } from "@/types/trade-package";

// What "My Tenders" groups rows by: the tracking statuses, plus "CLOSED".
export const MY_TENDER_BUCKETS = [
  "INTERESTED",
  "QUOTING",
  "QUOTED",
  "NOT_QUOTING",
  "CLOSED",
] as const;

export type MyTenderBucket = (typeof MY_TENDER_BUCKETS)[number];

// One row of the My Tenders table: one tracked package.
export type MyTenderRow = {
  tracking: PackageTracking;
  tradePackage: TradePackage;
  tender: TenderWithDetails;
  bucket: MyTenderBucket;
};

// "Closed" is worked out, never stored. If you were still only interested in
// (or preparing) a package and its tender is no longer open, you missed it.
// Quoted and Not quoting are results you reached, so they stay as they are.
function bucketFor(
  status: PackageTrackingStatus,
  tenderStatus: TenderWithDetails["status"],
): MyTenderBucket {
  const stillInProgress = status === "INTERESTED" || status === "QUOTING";
  return stillInProgress && tenderStatus !== "OPEN" ? "CLOSED" : status;
}

// Every package this organisation tracks, with its tender and project.
// SECURITY: rows come from getSubcontractorActivity(subcontractorId), which
// only returns this organisation's own tracking.
export async function getMyTenders(subcontractorId: string): Promise<MyTenderRow[]> {
  const activity = await getSubcontractorActivity(subcontractorId);

  const rows = await Promise.all(
    [...activity.trackingByPackageId.values()].map(async (tracking) => {
      const tradePackage = tradePackages.find((p) => p.id === tracking.tradePackageId);
      if (!tradePackage) {
        throw new Error(`Tracking ${tracking.id} points at a missing package`);
      }

      // getTenderById hides drafts, so a draft never shows up here.
      const tender = await getTenderById(tradePackage.tenderId);
      if (!tender) return undefined;

      return {
        tracking,
        tradePackage,
        tender,
        bucket: bucketFor(tracking.status, tender.status),
      };
    }),
  );

  const found = rows.filter((row) => row !== undefined);

  // Open tenders first, soonest quote due at the top; finished ones after, newest first.
  const due = (row: MyTenderRow) => new Date(row.tradePackage.quoteDueAt).getTime();
  const isOpen = (row: MyTenderRow) => row.tender.status === "OPEN";
  return found.sort((a, b) => {
    if (isOpen(a) !== isOpen(b)) return isOpen(a) ? -1 : 1;
    return isOpen(a) ? due(a) - due(b) : due(b) - due(a);
  });
}

// How many rows fall in each bucket, for the summary tiles.
export function countByBucket(rows: MyTenderRow[]): Record<MyTenderBucket, number> {
  const counts: Record<MyTenderBucket, number> = {
    INTERESTED: 0,
    QUOTING: 0,
    QUOTED: 0,
    NOT_QUOTING: 0,
    CLOSED: 0,
  };
  for (const row of rows) counts[row.bucket] += 1;
  return counts;
}
