import type { TenderStatus } from "@/types/tender";

// Each status gets a label and a colour pair from the design tokens.
// (These tokens are named after the subcontractor workflow, but we only
// borrow their colours here.)
const statusStyles: Record<TenderStatus, { label: string; className: string }> = {
  DRAFT: {
    label: "Draft",
    className: "bg-status-not-quoting-bg text-status-not-quoting-fg",
  },
  OPEN: {
    label: "Open",
    className: "bg-status-interested-bg text-status-interested-fg",
  },
  CLOSED: {
    label: "Closed",
    className: "bg-status-not-quoting-bg text-status-not-quoting-fg",
  },
  AWARDED: {
    label: "Awarded",
    className: "bg-status-invited-bg text-status-invited-fg",
  },
  CANCELLED: {
    label: "Cancelled",
    className: "bg-status-closing-bg text-status-closing-fg",
  },
};

export function TenderStatusBadge({ status }: { status: TenderStatus }) {
  const { label, className } = statusStyles[status];
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>
      {label}
    </span>
  );
}
