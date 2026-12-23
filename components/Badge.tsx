import type { ReactNode } from "react";

// The rounded "pill" used for statuses and flags. The caller chooses the colours.
export function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>{children}</span>
  );
}
