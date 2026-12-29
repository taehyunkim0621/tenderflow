import type { Outcome, PackageResultInfo } from "@/lib/results";
import { createClient } from "@/lib/supabase/server";
import { getSubcontractorActivity } from "@/lib/subcontractor-activity";
import {
  canRespondToPackage,
  getTenderById,
  isNotYetOpen,
  isTenderOpen,
  type TenderWithDetails,
} from "@/lib/tenders";
import type { PackageTrackingStatus } from "@/types/package-tracking";
import type { TradePackage } from "@/types/trade-package";

// What "My Tenders" groups rows by: the tracking statuses, plus groups that are worked out
// and never stored: "INVITED", "CLOSED" and the three for what the builder decided.
export const MY_TENDER_BUCKETS = [
  "INVITED",
  "INTERESTED",
  "QUOTING",
  "QUOTED",
  "OFFERED",
  "AWARDED",
  "NOT_AWARDED",
  "NOT_QUOTING",
  "CLOSED",
] as const;

export type MyTenderBucket = (typeof MY_TENDER_BUCKETS)[number];

// One row of the My Tenders table: one package we are tracking or were invited to.
export type MyTenderRow = {
  tradePackage: TradePackage;
  tender: TenderWithDetails;
  bucket: MyTenderBucket;
  outcome?: Outcome; // set once there is news from the builder
};

const outcomeBuckets: Record<Outcome, MyTenderBucket> = {
  AWAITING_ACCEPTANCE: "OFFERED",
  AWARDED: "AWARDED",
  DECLINED: "NOT_AWARDED",
  AWARD_WITHDRAWN: "NOT_AWARDED",
  NOT_SELECTED: "NOT_AWARDED",
  TENDER_LOST: "NOT_AWARDED",
};

// "Invited" and "Closed" are worked out, never stored. No status means we were invited
// and have not responded. If you had not responded, or were still only interested in
// (or preparing) a package and it can no longer take responses (tender not open, or the
// tender or quote due time has passed), you missed it.
// Quoted and Not quoting are results you reached, so they stay as they are.
function bucketFor(
  status: PackageTrackingStatus | undefined,
  tender: TenderWithDetails,
  tradePackage: TradePackage,
): MyTenderBucket {
  const finished = status === "QUOTED" || status === "NOT_QUOTING";
  const missed =
    !canRespondToPackage(tender, tradePackage) && !isNotYetOpen(tender, Date.now());
  if (!finished && missed) return "CLOSED";
  return status ?? "INVITED"; // "??" means: if there is no status, use this instead
}

// Every package this organisation tracks or was invited to, with its tender and project.
// SECURITY: rows come from getSubcontractorActivity(subcontractorId), which
// only returns this organisation's own tracking and invitations.
export async function getMyTenders(
  subcontractorId: string,
  results: Map<string, PackageResultInfo>, // by package id, from getMyResults()
): Promise<MyTenderRow[]> {
  const activity = await getSubcontractorActivity(subcontractorId);
  // A Set drops duplicates: a package can be both invited and tracked.
  const packageIds = [
    ...new Set([...activity.invitedPackageIds, ...activity.trackingByPackageId.keys()]),
  ];
  if (packageIds.length === 0) return [];

  // We only have package ids, so first find which tender each package is in.
  const supabase = await createClient();
  const { data: packageRows, error } = await supabase
    .from("trade_packages")
    .select("id, tender_id")
    .in("id", packageIds)
    .overrideTypes<{ id: string; tender_id: string }[], { merge: false }>();
  if (error) throw new Error(`Could not load your packages: ${error.message}`);
  const tenderIdByPackageId = new Map(packageRows.map((p) => [p.id, p.tender_id]));

  // Load each tender once (several packages can share a tender).
  const tenderIds = [...new Set(tenderIdByPackageId.values())];
  const tenders = new Map(
    (await Promise.all(tenderIds.map((id) => getTenderById(id))))
      .filter((tender) => tender !== undefined)
      .map((tender) => [tender.id, tender] as const),
  );

  const rows = packageIds.map((packageId) => {
    const tender = tenders.get(tenderIdByPackageId.get(packageId) ?? "");
    // No tender: not visible to us (for example a draft), so it is left out.
    if (!tender) return undefined;
    const tradePackage = tender.tradePackages.find((p) => p.id === packageId);
    if (!tradePackage) return undefined;
    const status = activity.trackingByPackageId.get(packageId)?.status;
    const outcome = results.get(packageId)?.outcome;
    // News from the builder decides the group. Otherwise it is how far we got.
    const bucket = outcome ? outcomeBuckets[outcome] : bucketFor(status, tender, tradePackage);
    return { tradePackage, tender, bucket, outcome };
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
    INVITED: 0,
    INTERESTED: 0,
    QUOTING: 0,
    QUOTED: 0,
    OFFERED: 0,
    AWARDED: 0,
    NOT_AWARDED: 0,
    NOT_QUOTING: 0,
    CLOSED: 0,
  };
  for (const row of rows) counts[row.bucket] += 1;
  return counts;
}
