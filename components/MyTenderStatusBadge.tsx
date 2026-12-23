import { trackingStyles } from "@/components/PackageActivityBadge";
import { myTenderBucketLabels } from "@/lib/format";
import type { MyTenderBucket } from "@/lib/my-tenders";

// Colour pairs: the four tracking statuses are reused; "Invited" and "Closed" are not
// tracking statuses, so they are listed here.
const otherClassNames = {
  INVITED: "bg-status-invited-bg text-status-invited-fg",
  CLOSED: "bg-status-not-quoting-bg text-status-not-quoting-fg",
};

export function MyTenderStatusBadge({ bucket }: { bucket: MyTenderBucket }) {
  const className =
    bucket === "INVITED" || bucket === "CLOSED"
      ? otherClassNames[bucket]
      : trackingStyles[bucket].className;

  return (
    <span
      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${className}`}
    >
      {myTenderBucketLabels[bucket]}
    </span>
  );
}
