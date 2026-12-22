import type { PackageTrackingStatus } from "@/types/package-tracking";

// The ONLY forward moves a subcontractor can make on a package they are tracking.
// Key = where the package is now. Value = the next status, and the button label.
//
//   INTERESTED --Start quoting--> QUOTING
//
// QUOTING -> QUOTED is deliberately not here: it happens when a quote is submitted
// (the submit_quote database function), so "Quoted" always has a quote behind it.
//
// The page reads this to choose the button; the server action reads it to
// refuse any other jump (e.g. INTERESTED straight to QUOTED).
export const FORWARD_STEPS = {
  INTERESTED: { to: "QUOTING", label: "Start quoting" },
} as const satisfies Partial<
  Record<PackageTrackingStatus, { to: PackageTrackingStatus; label: string }>
>;

export type StepTarget = (typeof FORWARD_STEPS)[keyof typeof FORWARD_STEPS]["to"];

// Which status must the package be in, to move to `target`?
// Returns undefined when `target` is not a status you can step to.
export function statusBefore(target: unknown): PackageTrackingStatus | undefined {
  for (const [from, step] of Object.entries(FORWARD_STEPS)) {
    if (step.to === target) return from as PackageTrackingStatus;
  }
  return undefined;
}
