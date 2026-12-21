import Link from "next/link";
import {
  categoryLabels,
  formatDate,
  formatValueRange,
  isClosingSoon,
  tradeLabels,
} from "@/lib/format";
import type { TenderWithDetails } from "@/lib/tenders";

type TenderCardProps = {
  tender: TenderWithDetails;
  now: number; // the current time in milliseconds, passed in by the page
};

export function TenderCard({ tender, now }: TenderCardProps) {
  const { project, headContractor, tradePackages } = tender;
  const closingSoon = isClosingSoon(tender.closesAt, now);

  return (
    <article className="rounded-card border border-border bg-surface p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">
            <Link href={`/tenders/${tender.id}`} className="hover:underline">
              {project.name}
            </Link>
          </h2>
          <p className="text-sm text-muted">{headContractor.name}</p>
        </div>
        {closingSoon && (
          <span className="shrink-0 rounded-full bg-status-closing-bg px-3 py-1 text-xs font-semibold text-status-closing-fg">
            Closing soon
          </span>
        )}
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
          <dd className="font-medium">{formatDate(tender.closesAt)}</dd>
        </div>
      </dl>

      <ul className="mt-4 flex flex-wrap gap-2">
        {tradePackages.map((pkg) => (
          <li
            key={pkg.id}
            className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium"
          >
            {tradeLabels[pkg.trade]}
          </li>
        ))}
      </ul>
    </article>
  );
}
