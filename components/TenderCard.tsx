import Link from "next/link";
import {
  categoryLabels,
  formatDate,
  formatValueRange,
  isClosingSoon,
  timeLeft,
  tradeLabels,
} from "@/lib/format";
import {
  isInvitedToAnyPackage,
  type SubcontractorActivity,
} from "@/lib/subcontractor-activity";
import { Badge } from "@/components/Badge";
import { PackageActivityBadge } from "@/components/PackageActivityBadge";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import { closingText, shownTenderStatus, type TenderWithDetails } from "@/lib/tenders";

type TenderCardProps = {
  tender: TenderWithDetails;
  now: number; // the current time in milliseconds, passed in by the page
  activity: SubcontractorActivity; // what the signed-in organisation has done
};

export function TenderCard({ tender, now, activity }: TenderCardProps) {
  const { project, headContractor, tradePackages } = tender;
  // A cancelled or awarded tender is never "closing soon", whatever its date says.
  const closingSoon = tender.status === "OPEN" && isClosingSoon(tender.closesAt, now);
  const saved = activity.savedTenderIds.has(tender.id);
  const invited = isInvitedToAnyPackage(tradePackages, activity);

  const shownStatus = shownTenderStatus(tender, now);

  return (
    // Phones stack the time left under the facts; wider screens put it on the right.
    <article className="flex flex-col gap-3 rounded-card border border-border bg-surface px-5 py-4 sm:flex-row sm:justify-between sm:gap-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">
            <Link href={`/tenders/${tender.id}`} className="hover:underline">
              {project.name}
            </Link>
          </h2>
          {invited && (
            <Badge className="bg-status-invited-bg text-status-invited-fg">Invited</Badge>
          )}
          {saved && <Badge className="bg-status-saved-bg text-status-saved-fg">Saved</Badge>}
        </div>
        <p className="text-sm text-muted">
          {headContractor.name} · {project.suburb}, {project.state} · {categoryLabels[project.category]} ·{" "}
          {formatValueRange(project.estimatedValueMin, project.estimatedValueMax)}
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {tradePackages.map((pkg) => (
            <li
              key={pkg.id}
              className="flex items-center gap-2 rounded-md bg-surface-muted px-2.5 py-0.5 text-xs font-medium"
            >
              {tradeLabels[pkg.trade]}
              <PackageActivityBadge
                invited={activity.invitedPackageIds.has(pkg.id)}
                status={activity.trackingByPackageId.get(pkg.id)?.status}
              />
            </li>
          ))}
        </ul>
      </div>

      <div className="shrink-0 text-sm sm:text-right">
        {shownStatus === "OPEN" ? (
          <>
            <p className={`text-xl font-bold ${closingSoon ? "text-status-closing-fg" : ""}`}>
              {timeLeft(tender.closesAt, now)} left
            </p>
            <p className="text-muted">closes {formatDate(tender.closesAt)}</p>
          </>
        ) : (
          <>
            <TenderStatusBadge status={shownStatus} />
            <p className="mt-1 text-muted">{closingText(tender, now, formatDate)}</p>
          </>
        )}
        {tender.extendedAt && tender.status !== "CANCELLED" && (
          <p className="text-xs font-medium text-status-closing-fg">
            Extended {formatDate(tender.extendedAt)}
          </p>
        )}
      </div>
    </article>
  );
}
