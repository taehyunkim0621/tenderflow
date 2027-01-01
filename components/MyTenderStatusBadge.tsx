import { trackingStyles } from "@/components/PackageActivityBadge";
import { myTenderBucketLabels } from "@/lib/format";
import type { MyTenderBucket } from "@/lib/my-tenders";
import { outcomeLabels, type Outcome } from "@/lib/results";

// Colour pairs: the four tracking statuses are reused; "Invited" and "Closed" are not
// tracking statuses, so they are listed here, as are the builder's decisions.
const otherClassNames = {
  INVITED: "bg-status-invited-bg text-status-invited-fg",
  CLOSED: "bg-status-not-quoting-bg text-status-not-quoting-fg",
  OFFERED: "bg-status-closing-bg text-status-closing-fg",
  AWARDED: "bg-primary text-primary-foreground",
  NOT_AWARDED: "bg-status-not-quoting-bg text-status-not-quoting-fg",
};

export function MyTenderStatusBadge({ bucket, outcome }: {
  bucket: MyTenderBucket;
  outcome?: Outcome;
}) {
  // "in" asks: is this bucket one of the keys of the object?
  const className =
    bucket in otherClassNames
      ? otherClassNames[bucket as keyof typeof otherClassNames]
      : trackingStyles[bucket as keyof typeof trackingStyles].className;
  // "Not awarded" covers several cases, so the row says which one.
  const label = bucket === "NOT_AWARDED" && outcome ? outcomeLabels[outcome] : myTenderBucketLabels[bucket];

  return (
    <span
      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${className}`}
    >
      {label}
    </span>
  );
}
