import { trackingStyles } from "@/components/PackageActivityBadge";
import { myTenderBucketLabels } from "@/lib/format";
import type { MyTenderBucket } from "@/lib/my-tenders";

// Colour pairs: the four tracking statuses are reused; "Closed" is neutral grey.
const closedClassName = "bg-status-not-quoting-bg text-status-not-quoting-fg";

export function MyTenderStatusBadge({ bucket }: { bucket: MyTenderBucket }) {
  const className =
    bucket === "CLOSED" ? closedClassName : trackingStyles[bucket].className;

  return (
    <span
      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${className}`}
    >
      {myTenderBucketLabels[bucket]}
    </span>
  );
}
