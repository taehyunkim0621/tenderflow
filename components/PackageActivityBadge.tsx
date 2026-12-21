import type { PackageTrackingStatus } from "@/types/package-tracking";

export const trackingStyles: Record<
  PackageTrackingStatus,
  { label: string; className: string }
> = {
  INTERESTED: {
    label: "Interested",
    className: "bg-status-interested-bg text-status-interested-fg",
  },
  QUOTING: {
    label: "Quoting",
    className: "bg-status-quoting-bg text-status-quoting-fg",
  },
  QUOTED: {
    label: "Quoted",
    className: "bg-status-quoted-bg text-status-quoted-fg",
  },
  NOT_QUOTING: {
    label: "Not quoting",
    className: "bg-status-not-quoting-bg text-status-not-quoting-fg",
  },
};

type PackageActivityBadgeProps = {
  invited: boolean; // was the organisation invited to quote this package?
  status?: PackageTrackingStatus; // its tracking status, if it has one
};

// Shows where the organisation is with ONE package:
//   has a tracking status -> that status
//   invited, no response   -> "Invited"
//   neither                -> nothing ("not reviewed")
export function PackageActivityBadge({ invited, status }: PackageActivityBadgeProps) {
  let label: string;
  let className: string;

  if (status) {
    ({ label, className } = trackingStyles[status]);
  } else if (invited) {
    label = "Invited";
    className = "bg-status-invited-bg text-status-invited-fg";
  } else {
    return null; // rendering null shows nothing
  }

  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${className}`}>
      {label}
    </span>
  );
}
