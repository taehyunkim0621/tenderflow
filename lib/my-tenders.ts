import { createClient } from "@/lib/supabase/server";
import { getSubcontractorActivity } from "@/lib/subcontractor-activity";
import {
  canRespondToPackage,
  getTenderById,
  isTenderOpen,
  type TenderWithDetails,
} from "@/lib/tenders";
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
// (or preparing) a package and it can no longer take responses (tender not open, or the
// tender or quote due time has passed), you missed it.
// Quoted and Not quoting are results you reached, so they stay as they are.
function bucketFor(
  status: PackageTrackingStatus,
  tender: TenderWithDetails,
  tradePackage: TradePackage,
): MyTenderBucket {
  const stillInProgress = status === "INTERESTED" || status === "QUOTING";
  return stillInProgress && !canRespondToPackage(tender, tradePackage) ? "CLOSED" : status;
}

// Every package this organisation tracks, with its tender and project.
// SECURITY: rows come from getSubcontractorActivity(subcontractorId), which
// only returns this organisation's own tracking.
export async function getMyTenders(subcontractorId: string): Promise<MyTenderRow[]> {
  const activity = await getSubcontractorActivity(subcontractorId);
  const trackings = [...activity.trackingByPackageId.values()];
  if (trackings.length === 0) return [];

  // A tracking row only knows its package id, so first find which tender each package is in.
  const supabase = await createClient();
  const { data: packageRows, error } = await supabase
    .from("trade_packages")
    .select("id, tender_id")
    .in(
      "id",
      trackings.map((t) => t.tradePackageId),
    )
    .overrideTypes<{ id: string; tender_id: string }[], { merge: false }>();
  if (error) throw new Error(`Could not load your tracked packages: ${error.message}`);
  const tenderIdByPackageId = new Map(packageRows.map((p) => [p.id, p.tender_id]));

  // Load each tender once (several tracked packages can share a tender).
  const tenderIds = [...new Set(tenderIdByPackageId.values())];
  const tenders = new Map(
    (await Promise.all(tenderIds.map((id) => getTenderById(id))))
      .filter((tender) => tender !== undefined)
      .map((tender) => [tender.id, tender] as const),
  );

  const rows = trackings.map((tracking) => {
    const tender = tenders.get(tenderIdByPackageId.get(tracking.tradePackageId) ?? "");
    // No tender: not visible to us (for example a draft), so it is left out.
    if (!tender) return undefined;
    const tradePackage = tender.tradePackages.find((p) => p.id === tracking.tradePackageId);
    if (!tradePackage) return undefined;
    return { tracking, tradePackage, tender, bucket: bucketFor(tracking.status, tender, tradePackage) };
  });

  const found = rows.filter((row) => row !== undefined);

  // Packages still taking responses first, soonest quote due at the top; finished ones after, newest first.
  const due = (row: MyTenderRow) => new Date(row.tradePackage.quoteDueAt).getTime();
  const isOpen = (row: MyTenderRow) => canRespondToPackage(row.tender, row.tradePackage);
  return found.sort((a, b) => {
    if (isOpen(a) !== isOpen(b)) return isOpen(a) ? -1 : 1;
    return isOpen(a) ? due(a) - due(b) : due(b) - due(a);
  });
}

// The tenders on the watchlist: still open ones first, closing soonest at the top;
// then finished ones, most recently closed first.
export async function getSavedTenders(
  savedTenderIds: Set<string>,
  now: number,
): Promise<TenderWithDetails[]> {
  const loaded = await Promise.all([...savedTenderIds].map((id) => getTenderById(id)));
  // undefined = not visible to us any more (for example moved back to draft).
  const tenders = loaded.filter((tender) => tender !== undefined);

  const closes = (tender: TenderWithDetails) => new Date(tender.closesAt).getTime();
  return tenders.sort((a, b) => {
    const aOpen = isTenderOpen(a, now);
    if (aOpen !== isTenderOpen(b, now)) return aOpen ? -1 : 1;
    return aOpen ? closes(a) - closes(b) : closes(b) - closes(a);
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
