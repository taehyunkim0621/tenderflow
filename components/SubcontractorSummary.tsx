import { SummaryBoxes } from "@/components/SummaryBoxes";
import { formatDate, timeLeft } from "@/lib/format";
import type { SubcontractorActivity } from "@/lib/subcontractor-activity";
import { canRespondToPackage, type TenderWithDetails } from "@/lib/tenders";
import type { Addendum } from "@/types/addendum";

// Where YOUR company stands on a tender, in four boxes.
export function SubcontractorSummary({ tender, now, activity, addenda }: {
  tender: TenderWithDetails;
  now: number;
  activity: SubcontractorActivity;
  addenda: Addendum[]; // issued ones, newest first
}) {
  const status = (id: string) => activity.trackingByPackageId.get(id)?.status;
  // "Yours" = you were invited to it or have responded, and have not turned it down.
  const yours = tender.tradePackages.filter(
    (pkg) => (activity.invitedPackageIds.has(pkg.id) || status(pkg.id)) && status(pkg.id) !== "NOT_QUOTING",
  );
  const quoted = yours.filter((pkg) => status(pkg.id) === "QUOTED").length;

  // The soonest due date still to act on: among yours, or any package if you have none yet.
  const next = (yours.length > 0 ? yours : tender.tradePackages)
    .filter((pkg) => status(pkg.id) !== "QUOTED" && status(pkg.id) !== "NOT_QUOTING" && canRespondToPackage(tender, pkg))
    .sort((a, b) => Date.parse(a.quoteDueAt) - Date.parse(b.quoteDueAt))[0];

  const closed = tender.status !== "OPEN" || Date.parse(tender.closesAt) <= now;
  const total = tender.tradePackages.length;

  return (
    <SummaryBoxes
      boxes={[
        {
          label: closed ? "Closing" : "Closes in",
          value: tender.status === "CANCELLED" ? "Cancelled" : closed ? "Closed" : timeLeft(tender.closesAt, now),
          // A tender closed early still has its later planned date, which would mislead.
          note: tender.status === "CANCELLED" || (closed && Date.parse(tender.closesAt) > now) ? "" : formatDate(tender.closesAt),
        },
        {
          label: "Your next due date",
          value: next ? timeLeft(next.quoteDueAt, now) : "None",
          note: next ? `${next.name}, ${formatDate(next.quoteDueAt)}` : "nothing to send",
        },
        yours.length > 0
          ? { label: "Your packages", value: `${quoted} of ${yours.length}`, note: "quoted" }
          : { label: "Trade packages", value: total, note: "none chosen yet" },
        {
          label: "Addenda",
          value: addenda.length,
          note: addenda.length > 0 ? `latest ${formatDate(addenda[0].issuedAt!)}` : "no changes issued",
        },
      ]}
    />
  );
}
