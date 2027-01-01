import Link from "next/link";
import {
  categoryLabels,
  formatDate,
  formatValueRange,
  isClosingSoon,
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

  return (
    <article className="rounded-card border border-border bg-surface p-6">
      {/* Phones stack the badges under the name; wider screens put them beside it. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <h2 className="text-lg font-semibold">
            <Link href={`/tenders/${tender.id}`} className="hover:underline">
              {project.name}
            </Link>
          </h2>
          <p className="text-sm text-muted">{headContractor.name}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
          {invited && (
            <Badge className="bg-status-invited-bg text-status-invited-fg">
              Invited by {headContractor.name}
            </Badge>
          )}
          {saved && <Badge className="bg-status-saved-bg text-status-saved-fg">Saved</Badge>}
          {closingSoon && (
            <Badge className="bg-status-closing-bg text-status-closing-fg">Closing soon</Badge>
          )}
          <TenderStatusBadge status={shownTenderStatus(tender, now)} />
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted">Location</dt>
          <dd className="font-medium">
            {project.suburb}, {project.state}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Type</dt>
          <dd className="font-medium">{categoryLabels[project.category]}</dd>
        </div>
        <div>
          <dt className="text-muted">Estimated value</dt>
          <dd className="font-medium">
            {formatValueRange(
              project.estimatedValueMin,
              project.estimatedValueMax,
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Closes</dt>
          <dd className="font-medium">{closingText(tender, now, formatDate)}</dd>
          {tender.extendedAt && tender.status !== "CANCELLED" && (
            <dd className="text-xs font-medium text-status-closing-fg">
              Extended {formatDate(tender.extendedAt)}
            </dd>
          )}
        </div>
      </dl>

      <ul className="mt-4 flex flex-wrap gap-2">
        {tradePackages.map((pkg) => (
          <li
            key={pkg.id}
            className="flex items-center gap-2 rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium"
          >
            {tradeLabels[pkg.trade]}
            <PackageActivityBadge
              invited={activity.invitedPackageIds.has(pkg.id)}
              status={activity.trackingByPackageId.get(pkg.id)?.status}
            />
          </li>
        ))}
      </ul>
    </article>
  );
}
